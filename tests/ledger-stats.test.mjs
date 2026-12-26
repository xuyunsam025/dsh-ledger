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

async function withLedger(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-stats-'))
  let ctx
  try {
    const booted = await bootLedger(root)
    ctx = booted.ctx
    await fn(ctx.get('ledger'), booted)
  } finally {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
}

test('月度统计按类型分开：分类归组、排行、占比与每日序列都由整数分账目精确汇总', async () => {
  await withLedger(async (ledger) => {
    const rows = [
      { type: 'expense', amount: '10.00', categoryId: 'expense-00', occurredAt: '2026-12-01T08:00' },
      { type: 'expense', amount: '20.00', categoryId: 'expense-00', occurredAt: '2026-12-03T09:00' },
      { type: 'expense', amount: '20.00', categoryId: 'expense-01', occurredAt: '2026-12-03T10:00' },
      { type: 'expense', amount: '50.00', categoryId: 'expense-02', occurredAt: '2026-12-15T11:00' },
      { type: 'income', amount: '100.00', categoryId: 'income-00', occurredAt: '2026-12-05T10:00' },
      { type: 'income', amount: '0.50', categoryId: 'income-03', occurredAt: '2026-12-20T10:00' },
      { type: 'expense', amount: '99.99', categoryId: 'expense-00', occurredAt: '2026-11-30T23:50' },
      { type: 'income', amount: '88.88', categoryId: 'income-00', occurredAt: '2026-09-09T09:00' },
    ]
    for (const row of rows) await ledger.addEntry(row, FIXED_NOW)

    const expense = await ledger.getStats({ month: '2026-12', type: 'expense' }, FIXED_NOW)
    assert.equal(expense.month, '2026-12')
    assert.equal(expense.type, 'expense')
    assert.equal(expense.expenseCents, 10000, 'only December expenses are summed')
    assert.equal(expense.incomeCents, 10050, 'income is reported separately and never mixed into expense')
    assert.equal(expense.expenseCount, 4)
    assert.equal(expense.incomeCount, 2)
    assert.equal(expense.totalCents, 10000, 'selected-type total is expense only')
    assert.equal(expense.count, 4)
    assert.deepEqual(expense.categories.map(item => [item.name, item.amountCents, item.count, item.shareBps]), [
      ['购物', 5000, 1, 5000],
      ['餐饮', 3000, 2, 3000],
      ['交通', 2000, 1, 2000],
    ], 'categories are grouped and ranked by exact cents; shares are hundredths of a percent')
    assert.equal(expense.categories.reduce((sum, item) => sum + item.amountCents, 0), expense.totalCents)
    assert.equal(expense.daily.length, 31, 'December has one daily value for every calendar day')
    assert.deepEqual(expense.daily[0], { date: '2026-12-01', day: 1, amountCents: 1000, count: 1 })
    assert.deepEqual(expense.daily[2], { date: '2026-12-03', day: 3, amountCents: 4000, count: 2 })
    assert.deepEqual(expense.daily[14], { date: '2026-12-15', day: 15, amountCents: 5000, count: 1 })
    assert.equal(expense.daily.reduce((sum, item) => sum + item.amountCents, 0), expense.totalCents)
    assert.equal(expense.daily.filter(item => item.amountCents === 0).length, 28, 'quiet days stay visible as zero bars')

    const income = await ledger.getStats({ month: '2026-12', type: 'income' }, FIXED_NOW)
    assert.equal(income.type, 'income')
    assert.equal(income.expenseCents, 10000)
    assert.equal(income.incomeCents, 10050)
    assert.equal(income.totalCents, 10050)
    assert.equal(income.count, 2)
    assert.deepEqual(income.categories.map(item => [item.name, item.amountCents, item.count, item.shareBps]), [
      ['工资', 10000, 1, 9950],
      ['红包', 50, 1, 50],
    ])
    assert.deepEqual(income.daily[4], { date: '2026-12-05', day: 5, amountCents: 10000, count: 1 })
    assert.equal(income.daily.reduce((sum, item) => sum + item.amountCents, 0), income.totalCents)

    const zeroExpense = await ledger.getStats({ month: '2026-09', type: 'expense' }, FIXED_NOW)
    assert.equal(zeroExpense.expenseCents, 0)
    assert.equal(zeroExpense.incomeCents, 8888, 'a month with only income still has an honest zero expense total')
    assert.equal(zeroExpense.totalCents, 0)
    assert.equal(zeroExpense.count, 0)
    assert.deepEqual(zeroExpense.categories, [])
    assert.equal(zeroExpense.daily.length, 30)
    assert.ok(zeroExpense.daily.every(item => item.amountCents === 0 && item.count === 0))

    const empty = await ledger.getStats({ month: '2026-10' }, FIXED_NOW)
    assert.equal(empty.type, 'expense', 'type defaults to expense without mixing income')
    assert.equal(empty.expenseCents, 0)
    assert.equal(empty.incomeCents, 0)
    assert.equal(empty.entryCount, 0)
    assert.deepEqual(empty.categories, [])
    assert.equal(empty.daily.length, 31)
    assert.ok(empty.daily.every(item => item.amountCents === 0))

    for (const month of ['2026-13', '2026-00', '2026/12', 'nonsense', 202612]) {
      await assert.rejects(() => ledger.getStats({ month }, FIXED_NOW), /月份格式不正确/)
    }
    await assert.rejects(
      () => ledger.getStats({ month: '2026-12', type: 'transfer' }, FIXED_NOW),
      /类型只能是支出或收入/,
    )
  })
})

test('分类改名或删除迁移后，月度总额、每日数值与统计口径保持不变', async () => {
  await withLedger(async (ledger) => {
    const rows = [
      { type: 'expense', amount: '12.50', categoryId: 'expense-01', occurredAt: '2026-12-02T09:00' },
      { type: 'expense', amount: '7.50', categoryId: 'expense-01', occurredAt: '2026-12-02T12:00' },
      { type: 'expense', amount: '30.00', categoryId: 'expense-00', occurredAt: '2026-12-03T09:00' },
      { type: 'income', amount: '100.00', categoryId: 'income-00', occurredAt: '2026-12-05T09:00' },
    ]
    for (const row of rows) await ledger.addEntry(row, FIXED_NOW)

    const before = await ledger.getStats({ month: '2026-12', type: 'expense' }, FIXED_NOW)
    assert.equal(before.expenseCents, 5000)
    assert.equal(before.count, 3)
    assert.deepEqual(before.categories.map(item => [item.name, item.amountCents, item.count, item.shareBps]), [
      ['餐饮', 3000, 1, 6000],
      ['交通', 2000, 2, 4000],
    ])
    const incomeBefore = await ledger.getStats({ month: '2026-12', type: 'income' }, FIXED_NOW)
    assert.equal(incomeBefore.totalCents, 10000)

    const renamed = await ledger.updateCategory('expense-01', { name: '出行' })
    assert.equal(renamed.category.name, '出行')
    const afterRename = await ledger.getStats({ month: '2026-12', type: 'expense' }, FIXED_NOW)
    assert.equal(afterRename.expenseCents, before.expenseCents)
    assert.equal(afterRename.incomeCents, before.incomeCents)
    assert.equal(afterRename.count, before.count)
    assert.deepEqual(afterRename.daily, before.daily, 'renaming a category never moves an entry between days')
    assert.deepEqual(afterRename.categories.map(item => [item.name, item.amountCents, item.shareBps]), [
      ['餐饮', 3000, 6000],
      ['出行', 2000, 4000],
    ])
    const incomeAfterRename = await ledger.getStats({ month: '2026-12', type: 'income' }, FIXED_NOW)
    assert.deepEqual(incomeAfterRename, incomeBefore, 'the independent income statistics are untouched')

    const deleted = await ledger.deleteCategory('expense-01')
    assert.equal(deleted.migratedCount, 2)
    const afterDelete = await ledger.getStats({ month: '2026-12', type: 'expense' }, FIXED_NOW)
    assert.equal(afterDelete.expenseCents, before.expenseCents, 'migration to 其他 keeps the monthly total intact')
    assert.equal(afterDelete.incomeCents, before.incomeCents)
    assert.equal(afterDelete.count, before.count)
    assert.equal(afterDelete.entryCount, before.entryCount)
    assert.deepEqual(afterDelete.daily, before.daily, 'migration to 其他 keeps every daily value intact')
    assert.deepEqual(afterDelete.categories.map(item => [item.name, item.amountCents, item.count, item.shareBps]), [
      ['餐饮', 3000, 1, 6000],
      ['其他', 2000, 2, 4000],
    ], 'the deleted category merges into the protected 其他 group without mixing types')
    assert.equal(afterDelete.categories.reduce((sum, item) => sum + item.amountCents, 0), before.expenseCents)
    assert.equal((await ledger.getStats({ month: '2026-12', type: 'income' }, FIXED_NOW)).totalCents, 10000)
  })
})

test('占比按整数分四舍五入到 0.01%，同额排行按账本分类顺序保持稳定', async () => {
  await withLedger(async (ledger) => {
    await ledger.addEntry({ amount: '0.02', categoryId: 'expense-01', occurredAt: '2026-07-01T09:00' }, FIXED_NOW)
    await ledger.addEntry({ amount: '0.62', categoryId: 'expense-00', occurredAt: '2026-07-02T09:00' }, FIXED_NOW)
    const rounded = await ledger.getStats({ month: '2026-07', type: 'expense' }, FIXED_NOW)
    assert.equal(rounded.expenseCents, 64)
    assert.deepEqual(rounded.categories.map(item => [item.categoryId, item.amountCents, item.shareBps]), [
      ['expense-00', 62, 9688],
      ['expense-01', 2, 313],
    ], 'exact 62/64 and 2/64 shares round half up in integer hundredths of a percent')

    await ledger.addEntry({ amount: '5.00', categoryId: 'expense-01', occurredAt: '2026-06-01T09:00' }, FIXED_NOW)
    await ledger.addEntry({ amount: '5.00', categoryId: 'expense-00', occurredAt: '2026-06-02T09:00' }, FIXED_NOW)
    const tied = await ledger.getStats({ month: '2026-06', type: 'expense' }, FIXED_NOW)
    assert.deepEqual(tied.categories.map(item => [item.categoryId, item.amountCents, item.shareBps]), [
      ['expense-00', 500, 5000],
      ['expense-01', 500, 5000],
    ], 'equal amounts fall back to the book category order, not entry insertion order')
  })
})

test('统计 HTTP 接缝返回同一月度统计，并以明确原因拒绝非法月份或类型', async () => {
  await withLedger(async (ledger, { routes }) => {
    await ledger.addEntry({ amount: '12.50', categoryId: 'expense-00', occurredAt: '2026-12-01T08:00' }, FIXED_NOW)
    await ledger.addEntry({ type: 'income', amount: '100', categoryId: 'income-00', occurredAt: '2026-12-05T10:00' }, FIXED_NOW)
    await ledger.addEntry({ amount: '88.88', categoryId: 'expense-01', occurredAt: '2026-11-30T23:59' }, FIXED_NOW)

    const resource = routes.get('/api/ledger')
    assert.equal(resource.kind, 'prefix')
    const read = query => resource.resource(new Request(`http://127.0.0.1:3080/api/ledger/stats?${query}`))

    const expenseResponse = await read('month=2026-12&type=expense')
    assert.equal(expenseResponse.status, 200)
    const expense = await expenseResponse.json()
    assert.equal(expense.ok, true)
    assert.equal(expense.month, '2026-12')
    assert.equal(expense.type, 'expense')
    assert.equal(expense.expenseCents, 1250)
    assert.equal(expense.incomeCents, 10000)
    assert.equal(expense.totalCents, 1250)
    assert.deepEqual(expense.categories.map(item => [item.name, item.amountCents, item.shareBps]), [['餐饮', 1250, 10000]])
    assert.equal(expense.daily.length, 31)
    assert.equal(expense.daily[0].amountCents, 1250)

    const income = await (await read('month=2026-12&type=income')).json()
    assert.equal(income.type, 'income')
    assert.equal(income.totalCents, 10000)
    assert.deepEqual(income.categories.map(item => [item.name, item.amountCents]), [['工资', 10000]])

    const defaults = await (await read('month=2026-12')).json()
    assert.equal(defaults.type, 'expense', 'omitted type defaults to expense without mixing income')
    assert.equal(defaults.totalCents, 1250)

    const badMonth = await read('month=2026-13')
    assert.equal(badMonth.status, 400)
    assert.match((await badMonth.json()).message, /月份格式不正确/)

    const badType = await read('month=2026-12&type=transfer')
    assert.equal(badType.status, 400)
    assert.match((await badType.json()).message, /类型只能是支出或收入/)
  })
})
