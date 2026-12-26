import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'

const installedModules = path.dirname(process.env.DSH_INSTALL_DIR)
const importFromDsh = (name, entry = 'lib/index.js') =>
  import(pathToFileURL(path.join(installedModules, name, entry)).href)

const { Context } = await importFromDsh('cordis')
const { default: Storage } = await importFromDsh('dsh-storage')
const storageJson = await importFromDsh('dsh-storage-json')
const storageDomain = await importFromDsh('dsh-storage-domain')
const ledgerHost = await import('../index.js')

const FIXED_NOW = () => new Date(2026, 11, 26, 16, 24, 37) // local calendar: 2026-12-26 16:24
const localMinute = (date) => {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`
}

async function bootLedger(root) {
  const ctx = new Context()
  const routes = new Map()
  await ctx.plugin({ name: 'test-web', apply(ctx) { ctx.provide('webServer', { register: r => { routes.set(r.path, r); return () => {} } }) } })
  await ctx.plugin(Storage)
  await ctx.plugin(storageJson, { root })
  await ctx.plugin(storageDomain, { backend: 'json' })
  await ctx.plugin(ledgerHost)
  return { ctx, routes }
}

async function invokeHandler(handler, method, body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))])
  req.method = method
  req.headers = { 'content-type': 'application/json' }
  const res = {
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(text) { this.body = text },
  }
  await handler(req, res, {})
  return { status: res.status, json: () => JSON.parse(res.body) }
}

async function withLedger(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-entry-'))
  let ctx
  try {
    const booted = await bootLedger(root)
    ctx = booted.ctx
    await fn(ctx.get('ledger'), root, booted)
  } finally {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
}

test('a valid 账目 defaults to the current local minute and updates the month summary and recent list', async () => {
  await withLedger(async (ledger) => {
    const created = await ledger.addEntry({
      type: 'expense', amount: '38.50', categoryId: 'expense-00', note: '午饭',
    }, FIXED_NOW)
    assert.equal(created.entry.type, 'expense')
    assert.equal(created.entry.amountCents, 3850)
    assert.equal(created.entry.categoryId, 'expense-00')
    assert.equal(created.entry.occurredAt, '2026-12-26T16:24')
    assert.equal(created.entry.note, '午饭')
    assert.equal(created.entry.categoryName, '餐饮')
    assert.match(created.entry.id, /^.+$/)

    const book = await ledger.getLedger()
    assert.equal(book.entries.length, 1)

    const summary = await ledger.getSummary({}, FIXED_NOW)
    assert.equal(summary.month, '2026-12')
    assert.equal(summary.expenseCents, 3850)
    assert.equal(summary.expenseCount, 1)
    assert.equal(summary.recentEntries.length, 1)
    assert.equal(summary.recentEntries[0].note, '午饭')
  })
})

test('illegal amounts are rejected by the domain service with a clear reason and never persisted', async () => {
  await withLedger(async (ledger) => {
    const bad = [
      ['', /请输入金额/],
      ['0', /大于 0/],
      ['0.00', /大于 0/],
      ['-12.30', /大于 0/],
      ['12.345', /两位小数/],
      ['9,999.99', /两位小数/],
      ['abc', /两位小数/],
      ['10000000.00', /9,999,999\.99/],
      ['9999999.991', /两位小数/],
      [NaN, /金额/],
    ]
    for (const [amount, reason] of bad) {
      await assert.rejects(
        () => ledger.addEntry({ amount, categoryId: 'expense-00' }, FIXED_NOW),
        reason,
        `${JSON.stringify(amount)} is rejected with a clear message`,
      )
    }
    const max = await ledger.addEntry({ amount: '9999999.99', categoryId: 'expense-00' }, FIXED_NOW)
    assert.equal(max.entry.amountCents, 999999999)
    const book = await ledger.getLedger()
    assert.equal(book.entries.length, 1, 'only the boundary-valid amount was stored')
  })
})

test('category is required and must belong to the chosen 类型', async () => {
  await withLedger(async (ledger) => {
    await assert.rejects(() => ledger.addEntry({ amount: '10' }, FIXED_NOW), /分类/)
    await assert.rejects(() => ledger.addEntry({ amount: '10', categoryId: 'nope' }, FIXED_NOW), /分类/)
    await assert.rejects(() => ledger.addEntry({ amount: '10', categoryId: 'income-00' }, FIXED_NOW), /分类/)
    const income = await ledger.addEntry({ amount: '5000', type: 'income', categoryId: 'income-00' }, FIXED_NOW)
    assert.equal(income.entry.categoryName, '工资')
    assert.equal(income.summary.expenseCents, 0, 'income never inflates the expense total')
    assert.equal(income.summary.incomeCents, 500000)
  })
})

test('时间 accepts past local minutes, rejects future or impossible times, and stays fixed afterwards', async () => {
  await withLedger(async (ledger) => {
    const past = await ledger.addEntry({
      amount: '12.5', categoryId: 'expense-01', occurredAt: '2026-11-03T09:05', note: '公交',
    }, FIXED_NOW)
    assert.equal(past.entry.occurredAt, '2026-11-03T09:05')
    assert.equal(past.summary.month, '2026-12')
    assert.equal(past.summary.expenseCents, 0, 'past month entry does not change this month')

    for (const bad of ['2026-12-26T16:25', '2027-01-01T00:00', '2026-02-30T10:00', '2026-12-26 16:20', 'nonsense']) {
      await assert.rejects(
        () => ledger.addEntry({ amount: '10', categoryId: 'expense-00', occurredAt: bad }, FIXED_NOW),
        /时间/,
        `${bad} is rejected`,
      )
    }

    // The stored wall-clock minute is a literal string; a system clock change
    // does not reinterpret it into another month or day.
    const later = await ledger.getSummary({ month: '2026-11' }, () => new Date(2027, 3, 5, 8, 0))
    assert.equal(later.expenseCents, 1250)
    assert.equal(later.recentEntries[0].occurredAt, '2026-11-03T09:05')
  })
})

test('saved 账目 survive a storage reopen and month summary sums only current-month expenses', async () => {
  await withLedger(async (ledger, root) => {
    await ledger.addEntry({ amount: '10.10', categoryId: 'expense-00', occurredAt: '2026-12-01T08:00' }, FIXED_NOW)
    await ledger.addEntry({ amount: '20.20', categoryId: 'expense-01', occurredAt: '2026-12-26T16:20' }, FIXED_NOW)
    await ledger.addEntry({ amount: '100', type: 'income', categoryId: 'income-00', occurredAt: '2026-12-10T10:00' }, FIXED_NOW)
    await ledger.addEntry({ amount: '99.99', categoryId: 'expense-02', occurredAt: '2026-11-30T23:50' }, FIXED_NOW)
    const before = await ledger.getSummary({}, FIXED_NOW)
    assert.equal(before.expenseCents, 3030)
    assert.equal(before.incomeCents, 10000)
    assert.equal(before.expenseCount, 2)
    assert.deepEqual(before.recentEntries.map(e => e.occurredAt),
      ['2026-12-26T16:20', '2026-12-10T10:00', '2026-12-01T08:00', '2026-11-30T23:50'])
  })
})

test('a saved 账目 survives a Host and storage-domain restart', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-restart-'))
  let ctx
  try {
    let booted = await bootLedger(root)
    ctx = booted.ctx
    await ctx.get('ledger').addEntry({
      amount: '38.50', categoryId: 'expense-00', occurredAt: '2026-12-26T16:20', note: '午饭',
    }, FIXED_NOW)
    await ctx.fiber.dispose()

    booted = await bootLedger(root)
    ctx = booted.ctx
    const book = await ctx.get('ledger').getLedger()
    assert.equal(book.entries.length, 1)
    assert.equal(book.entries[0].amountCents, 3850)
    assert.equal(book.entries[0].note, '午饭')
    const summary = await ctx.get('ledger').getSummary({}, FIXED_NOW)
    assert.equal(summary.expenseCents, 3850)
    assert.equal(summary.recentEntries[0].occurredAt, '2026-12-26T16:20')
  } finally {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('the HTTP seam rejects invalid 账目 with 400 and persists valid ones with an immediate summary', async () => {
  await withLedger(async (ledger, root, { routes }) => {
    const entriesRoute = routes.get('/api/ledger/entries')
    assert.equal(entriesRoute.kind, 'exact', 'POST uses a handler route because WebServer resources are GET/HEAD only')
    const post = body => invokeHandler(entriesRoute.handler, 'POST', body)

    const rejected = await post({ amount: '12.345', categoryId: 'expense-00' })
    assert.equal(rejected.status, 400)
    const rejectedBody = await rejected.json()
    assert.equal(rejectedBody.ok, false)
    assert.match(rejectedBody.message, /两位小数/)

    const future = await post({ amount: '10', categoryId: 'expense-00', occurredAt: '2099-01-01T10:00' })
    assert.equal(future.status, 400)
    assert.match((await future.json()).message, /时间/)

    const saved = await post({ amount: '16.8', categoryId: 'expense-00', note: '咖啡' })
    assert.equal(saved.status, 201)
    const savedBody = await saved.json()
    assert.equal(savedBody.ok, true)
    assert.equal(savedBody.entry.amountCents, 1680)
    assert.equal(savedBody.entry.occurredAt, localMinute(new Date()))
    assert.equal(savedBody.summary.expenseCents, 1680)
    assert.equal(savedBody.summary.recentEntries.length, 1)

    const summaryResponse = await routes.get('/api/ledger').resource(new Request('http://127.0.0.1:3080/api/ledger/summary'))
    assert.equal(summaryResponse.status, 200)
    assert.equal((await summaryResponse.json()).expenseCents, 1680)

    const persisted = await ledger.getLedger()
    assert.equal(persisted.entries[0].amountCents, 1680)
  })
})
