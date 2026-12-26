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

async function invokeHandler(handler, method, body, requestUrl = 'http://127.0.0.1:3080/api/ledger/entries') {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = requestUrl
  req.headers = { 'content-type': 'application/json' }
  const res = {
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(text) { this.body = text },
  }
  await handler(req, res, {})
  return { status: res.status, json: () => JSON.parse(res.body) }
}

async function withLedger(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-edit-'))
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

test('编辑任一字段保留账目身份与集合顺序，并按新字段重算汇总与明细', async () => {
  await withLedger(async (ledger) => {
    const first = await ledger.addEntry({
      type: 'expense', amount: '38.50', categoryId: 'expense-00', occurredAt: '2026-12-10T12:00', note: '午饭',
    }, FIXED_NOW)
    const second = await ledger.addEntry({
      type: 'income', amount: '100', categoryId: 'income-00', occurredAt: '2026-12-26T10:00', note: '工资',
    }, FIXED_NOW)
    const id = first.entry.id

    const edited = await ledger.updateEntry(id, {
      type: 'income', amount: '200.05', categoryId: 'income-03', occurredAt: '2026-12-26T15:30', note: '红包',
    }, FIXED_NOW)
    assert.equal(edited.entry.id, id, '账目身份保持稳定')
    assert.equal(edited.entry.type, 'income')
    assert.equal(edited.entry.amountCents, 20005)
    assert.equal(edited.entry.categoryId, 'income-03')
    assert.equal(edited.entry.categoryName, '红包')
    assert.equal(edited.entry.occurredAt, '2026-12-26T15:30')
    assert.equal(edited.entry.note, '红包')

    const book = await ledger.getLedger()
    assert.deepEqual(book.entries.map(e => e.id), [id, second.entry.id], '集合顺序保持稳定')
    assert.equal(book.entries[0].amountCents, 20005)

    const summary = await ledger.getSummary({}, FIXED_NOW)
    assert.equal(summary.expenseCents, 0)
    assert.equal(summary.incomeCents, 30005)
    assert.equal(summary.expenseCount, 0)
    assert.equal(summary.incomeCount, 2)

    const details = await ledger.getDetails({ month: '2026-12' }, FIXED_NOW)
    assert.deepEqual(details.days.map(day => [day.date, day.expenseCents, day.incomeCents]), [
      ['2026-12-26', 0, 30005],
    ])
    assert.deepEqual(details.days[0].entries.map(e => e.note), ['红包', '工资'])
  })
})

test('编辑同样受金额、分类必填、类型匹配、时间等全部领域规则校验，非法编辑不改动账本', async () => {
  await withLedger(async (ledger) => {
    const created = await ledger.addEntry({
      type: 'expense', amount: '38.50', categoryId: 'expense-00', note: '午饭',
    }, FIXED_NOW)
    const id = created.entry.id
    const original = (await ledger.getLedger()).entries[0]

    for (const patch of [
      { amount: '0' },
      { amount: '-1' },
      { amount: '12.345' },
      { amount: '10000000' },
      { categoryId: '' },
      { categoryId: 'nope' },
      { type: 'income', categoryId: 'expense-00' },
      { type: 'other', amount: '10' },
      { occurredAt: '2099-01-01T10:00' },
      { occurredAt: '2026-02-30T10:00' },
      { note: 123 },
    ]) {
      await assert.rejects(() => ledger.updateEntry(id, patch, FIXED_NOW))
    }
    assert.deepEqual((await ledger.getLedger()).entries[0], original, 'rejected edits never mutate the stored 账目')
    await assert.rejects(() => ledger.updateEntry('missing-id', { amount: '10' }, FIXED_NOW), /找不到/)
  })
})

test('删除立即生效，撤销后完整恢复；撤销窗口过后永久删除且不设回收站', async () => {
  let clock = new Date(2026, 11, 26, 16, 24, 37)
  await withLedger(async (ledger) => {
    const created = await ledger.addEntry({
      type: 'expense', amount: '38.50', categoryId: 'expense-00', occurredAt: '2026-12-10T12:00', note: '午饭',
    }, () => clock)
    const id = created.entry.id

    const deleted = await ledger.deleteEntry(id, () => clock)
    assert.deepEqual(deleted.entry, created.entry, '撤销令牌携带完整账目')
    assert.equal((await ledger.getLedger()).entries.length, 0, '删除立即生效')
    assert.equal((await ledger.getSummary({}, () => clock)).expenseCents, 0)

    const restored = await ledger.restoreEntry(deleted.token, () => clock)
    assert.deepEqual(restored.entry, created.entry, '撤销后金额、类型、分类、时间与备注完整恢复')
    assert.equal((await ledger.getLedger()).entries.length, 1)
    assert.equal((await ledger.getSummary({}, () => clock)).expenseCents, 3850)
    await assert.rejects(() => ledger.restoreEntry(deleted.token, () => clock), /已经恢复过|撤销令牌无效/,
      'an undo token is single-use and cannot be replayed')

    const secondDelete = await ledger.deleteEntry(id, () => clock)
    clock = new Date(clock.getTime() + 6_000)
    await assert.rejects(() => ledger.restoreEntry(secondDelete.token, () => clock), /撤销时间已过/)
    assert.equal((await ledger.getLedger()).entries.length, 0)
    assert.equal(Object.keys((await ledger.getLedger()).snapshot ?? {}).length, 0,
      'no recycle bin is kept after the undo window expires')
    await assert.rejects(() => ledger.restoreEntry('invalid-token', () => clock), /撤销/)
  })
})

test('撤销后账目回到原来的集合位置，非法令牌与篡改令牌都被拒绝', async () => {
  await withLedger(async (ledger) => {
    const first = await ledger.addEntry({ amount: '10', categoryId: 'expense-00', occurredAt: '2026-12-20T09:00' }, FIXED_NOW)
    const second = await ledger.addEntry({ amount: '20', categoryId: 'expense-00', occurredAt: '2026-12-01T09:00' }, FIXED_NOW)
    const third = await ledger.addEntry({ amount: '30', categoryId: 'expense-00', occurredAt: '2026-12-26T09:00' }, FIXED_NOW)

    const deleted = await ledger.deleteEntry(second.entry.id, FIXED_NOW)
    assert.deepEqual((await ledger.getLedger()).entries.map(e => e.id), [first.entry.id, third.entry.id])
    const restored = await ledger.restoreEntry(deleted.token, FIXED_NOW)
    assert.deepEqual(restored.entry, second.entry)
    assert.deepEqual((await ledger.getLedger()).entries.map(e => e.id), [first.entry.id, second.entry.id, third.entry.id],
      'undo restores the exact original collection position')

    const tampered = Buffer.from(JSON.stringify({
      version: 1, index: 0, entry: { ...first.entry, amountCents: 999999 },
      deletedAt: Date.now(), nonce: 'x',
    }), 'utf8').toString('base64url')
    await assert.rejects(() => ledger.restoreEntry(tampered, FIXED_NOW), /已经恢复过/)
  })
})

test('改与删的 HTTP 接缝由认证路由提供，非法请求返回明确原因', async () => {
  await withLedger(async (ledger, root, { routes }) => {
    const entriesRoute = routes.get('/api/ledger/entries')
    assert.equal(entriesRoute.kind, 'exact')
    const post = body => invokeHandler(entriesRoute.handler, 'POST', body)
    const saved = await post({ type: 'expense', amount: '38.50', categoryId: 'expense-00', note: '午饭' })
    assert.equal(saved.status, 201)
    const id = (await saved.json()).entry.id

    const editRoute = routes.get('/api/ledger/entry/update')
    assert.equal(editRoute.kind, 'exact')
    const patchEdit = body => invokeHandler(editRoute.handler, 'PATCH', body)
    const postEdit = body => invokeHandler(editRoute.handler, 'POST', body)
    assert.equal((await invokeHandler(editRoute.handler, 'GET')).status, 405)
    assert.equal((await patchEdit({ id, amount: '12.345' })).status, 405, 'only POST is accepted for edits')
    assert.equal((await postEdit({ id, amount: '12.345' })).status, 400)
    const badEdit = await postEdit({ id, amount: '12.345' })
    assert.match((await badEdit.json()).message, /两位小数/)
    const edited = await postEdit({ id, type: 'expense', amount: '40', categoryId: 'expense-01', note: '打车' })
    assert.equal(edited.status, 200)
    assert.equal((await edited.json()).entry.amountCents, 4000)

    const undone = await post({ action: 'delete', id })
    assert.equal(undone.status, 200)
    assert.equal((await undone.json()).entry.amountCents, 4000)
    assert.ok((await undone.json()).expiresAt > Date.now())
    const badRestore = await post({ action: 'restore', token: 'bad-token' })
    assert.equal(badRestore.status, 400)
    assert.match((await badRestore.json()).message, /撤销令牌无效/)
    const restored = await post({ action: 'restore', token: (await undone.json()).token })
    assert.equal(restored.status, 200)
    assert.equal((await restored.json()).entry.id, id)
    assert.equal((await ledger.getLedger()).entries.length, 1)
  })
})
