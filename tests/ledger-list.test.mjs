import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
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

async function withFilledLedger(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-list-'))
  let ctx
  try {
    const booted = await bootLedger(root)
    ctx = booted.ctx
    const ledger = ctx.get('ledger')
    const rows = [
      { type: 'expense', amount: '10.10', categoryId: 'expense-00', occurredAt: '2026-12-01T08:15', note: '早餐' },
      { type: 'expense', amount: '20.20', categoryId: 'expense-01', occurredAt: '2026-12-01T12:30', note: '打车' },
      { type: 'income', amount: '100', categoryId: 'income-00', occurredAt: '2026-12-10T10:00', note: '工资' },
      { type: 'expense', amount: '5.50', categoryId: 'expense-00', occurredAt: '2026-12-10T19:45', note: '晚餐' },
      { type: 'expense', amount: '38.50', categoryId: 'expense-00', occurredAt: '2026-12-26T16:20', note: '午饭' },
      { type: 'income', amount: '12', categoryId: 'income-03', occurredAt: '2026-12-26T16:21', note: '红包' },
      { type: 'expense', amount: '99.99', categoryId: 'expense-02', occurredAt: '2026-11-30T23:50', note: '礼品' },
    ]
    for (const row of rows) await ledger.addEntry(row, FIXED_NOW)
    await fn(ledger, booted)
  } finally {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
}

test('明细按月回看、按本地日历天倒序分组，每天支出与收入分开小计且分类外观随账目带出', async () => {
  await withFilledLedger(async (ledger) => {
    const details = await ledger.getDetails({ month: '2026-12' }, FIXED_NOW)
    assert.equal(details.month, '2026-12')
    assert.equal(details.categoryId, '')
    assert.deepEqual(details.days.map(day => day.date), ['2026-12-26', '2026-12-10', '2026-12-01'])
    assert.equal(details.monthEntryCount, 6, 'month boundary excludes 2026-11-30 23:50')
    assert.equal(details.expenseCents, 7430)
    assert.equal(details.incomeCents, 11200)
    assert.equal(details.entryCount, 6)

    const [day26, day10, day01] = details.days
    assert.deepEqual([day26.expenseCents, day26.incomeCents, day26.expenseCount, day26.incomeCount], [3850, 1200, 1, 1])
    assert.deepEqual(day26.entries.map(e => e.note), ['红包', '午饭'], 'entries within a day are newest first')
    assert.deepEqual([day10.expenseCents, day10.incomeCents, day10.expenseCount, day10.incomeCount], [550, 10000, 1, 1])
    assert.deepEqual([day01.expenseCents, day01.incomeCents, day01.expenseCount, day01.incomeCount], [3030, 0, 2, 0])
    assert.deepEqual(day01.entries.map(e => e.note), ['打车', '早餐'])

    const lunch = day26.entries.find(e => e.note === '午饭')
    assert.equal(lunch.categoryName, '餐饮')
    assert.equal(lunch.categoryIcon, 'bowl')
    assert.equal(lunch.categoryColor, '#b97453')
    assert.equal(lunch.occurredAt, '2026-12-26T16:20')

    // Historical months stay readable and the stored local wall-clock minute
    // never gets reinterpreted when the system clock moves on.
    const november = await ledger.getDetails({ month: '2026-11' }, () => new Date(2027, 3, 5, 8, 0))
    assert.deepEqual(november.days.map(day => day.date), ['2026-11-30'])
    assert.equal(november.days[0].expenseCents, 9999)
    assert.equal(november.days[0].incomeCents, 0)
    assert.equal(november.monthEntryCount, 1)

    const empty = await ledger.getDetails({ month: '2026-10' }, FIXED_NOW)
    assert.deepEqual(empty.days, [])
    assert.equal(empty.monthEntryCount, 0)
    assert.equal(empty.expenseCents, 0)
    assert.equal(empty.incomeCents, 0)

    const defaults = await ledger.getDetails({}, FIXED_NOW)
    assert.equal(defaults.month, '2026-12', 'omitted month defaults to the current local month')
    assert.equal(defaults.monthEntryCount, 6)
  })
})

test('按分类筛选后只保留该分类账目，并按筛选后的集合重算每天小计与月度合计', async () => {
  await withFilledLedger(async (ledger) => {
    const food = await ledger.getDetails({ month: '2026-12', categoryId: 'expense-00' }, FIXED_NOW)
    assert.equal(food.categoryId, 'expense-00')
    assert.equal(food.categoryName, '餐饮')
    assert.equal(food.monthEntryCount, 6, 'the month itself is unchanged by the filter')
    assert.equal(food.entryCount, 3)
    assert.equal(food.expenseCents, 5410)
    assert.equal(food.incomeCents, 0, 'filtering an expense category never shows income subtotals')
    assert.deepEqual(food.days.map(day => [day.date, day.expenseCents, day.incomeCents, day.entries.length]), [
      ['2026-12-26', 3850, 0, 1],
      ['2026-12-10', 550, 0, 1],
      ['2026-12-01', 1010, 0, 1],
    ])

    const salary = await ledger.getDetails({ month: '2026-12', categoryId: 'income-00' }, FIXED_NOW)
    assert.deepEqual(salary.days.map(day => [day.date, day.expenseCents, day.incomeCents]), [['2026-12-10', 0, 10000]])
    assert.equal(salary.expenseCents, 0)
    assert.equal(salary.incomeCents, 10000)

    const unknown = await ledger.getDetails({ month: '2026-12', categoryId: 'nope' }, FIXED_NOW)
    assert.deepEqual(unknown.days, [])
    assert.equal(unknown.entryCount, 0)
    assert.equal(unknown.monthEntryCount, 6)
  })
})

test('明细 HTTP 接缝按查询参数返回同一分组与筛选结果', async () => {
  await withFilledLedger(async (ledger, { routes }) => {
    const resource = routes.get('/api/ledger')
    assert.equal(resource.kind, 'prefix')
    const read = query => resource.resource(new Request(`http://127.0.0.1:3080/api/ledger/details?${query}`))

    const response = await read('month=2026-12')
    assert.equal(response.status, 200)
    const details = await response.json()
    assert.equal(details.ok, true)
    assert.equal(details.month, '2026-12')
    assert.equal(details.expenseCents, 7430)
    assert.equal(details.incomeCents, 11200)
    assert.deepEqual(details.days.map(day => day.date), ['2026-12-26', '2026-12-10', '2026-12-01'])

    const filtered = await (await read('month=2026-12&categoryId=expense-00')).json()
    assert.equal(filtered.expenseCents, 5410)
    assert.equal(filtered.incomeCents, 0)
    assert.deepEqual(filtered.days.map(day => day.date), ['2026-12-26', '2026-12-10', '2026-12-01'])
  })
})

test('非法月份在领域服务与 HTTP 接缝都返回明确原因，不静默替换为本月', async () => {
  await withFilledLedger(async (ledger, { routes }) => {
    for (const month of ['2026-13', '2026-00', '2026/12', 'nonsense', 202612]) {
      await assert.rejects(() => ledger.getDetails({ month }, FIXED_NOW), /月份格式不正确/)
    }
    const response = await routes.get('/api/ledger').resource(
      new Request('http://127.0.0.1:3080/api/ledger/details?month=2026-13'))
    assert.equal(response.status, 400)
    assert.match((await response.json()).message, /月份格式不正确/)
  })
})
