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

async function invokeHandler(handler, method, body, requestUrl = 'http://127.0.0.1:3080/api/ledger/category') {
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
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-category-'))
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

test('新增自定义分类可立即用于记账，支出与收入两套分类互不影响且可同名共存', async () => {
  await withLedger(async (ledger) => {
    const before = await ledger.getLedger()
    const builtIns = before.categories
    assert.equal(builtIns.length, 16)
    assert.ok(builtIns.every(category => category.icon && /^#[0-9a-f]{6}$/.test(category.color)))
    assert.deepEqual(builtIns.filter(category => category.system).map(category => [category.type, category.name]), [
      ['expense', '其他'], ['income', '其他'],
    ])

    const expense = await ledger.addCategory({ type: 'expense', name: '咖啡', icon: 'leaf', color: '#AA7B55' })
    assert.equal(expense.category.type, 'expense')
    assert.equal(expense.category.name, '咖啡')
    assert.equal(expense.category.icon, 'leaf')
    assert.equal(expense.category.color, '#aa7b55')
    assert.equal(expense.category.system, false)
    assert.ok(expense.category.id.length > 0)

    const income = await ledger.addCategory({ type: 'income', name: '咖啡', icon: 'star', color: '#728c72' })
    assert.notEqual(income.category.id, expense.category.id, 'same name is allowed across 支出 and 收入')
    assert.equal((await ledger.getLedger()).categories.length, 18)

    const saved = await ledger.addEntry({
      type: 'expense', amount: '28', categoryId: expense.category.id, note: '拿铁',
    }, FIXED_NOW)
    assert.equal(saved.entry.categoryName, '咖啡')
    assert.equal(saved.entry.categoryIcon, 'leaf')
    assert.equal(saved.entry.categoryColor, '#aa7b55')
    const summary = await ledger.getSummary({}, FIXED_NOW)
    assert.equal(summary.expenseCents, 2800)
    assert.equal((await ledger.getLedger()).categories.filter(c => c.type === 'income').length, 7,
      'adding an expense category never touches the income set')
  })
})

test('分类名称限 1–8 个字且同类型不重名，非法名称、图标与颜色都被拒且不落盘', async () => {
  await withLedger(async (ledger) => {
    const baseline = await ledger.getLedger()
    const badInputs = [
      [{ type: 'expense', name: '', icon: 'leaf', color: '#728c72' }, /1–8/],
      [{ type: 'expense', name: '   ', icon: 'leaf', color: '#728c72' }, /1–8/],
      [{ type: 'expense', name: '一二三四五六七八九', icon: 'leaf', color: '#728c72' }, /1–8/],
      [{ type: 'expense', name: '餐饮', icon: 'leaf', color: '#728c72' }, /已经有「餐饮」/],
      [{ type: 'expense', name: '其他', icon: 'leaf', color: '#728c72' }, /已经有「其他」/],
      [{ type: 'expense', name: '咖啡', icon: 'nope', color: '#728c72' }, /图标/],
      [{ type: 'expense', name: '咖啡', icon: 'leaf', color: 'blue' }, /颜色/],
      [{ type: 'expense', name: '咖啡', icon: 'leaf', color: '#728c7' }, /颜色/],
      [{ type: 'expense', name: '咖啡', icon: 'leaf', color: '#ffffff' }, /颜色太浅或太深/],
      [{ type: 'expense', name: '咖啡', icon: 'leaf', color: '#000000' }, /颜色太浅或太深/],
      [{ type: 'expense', name: '咖啡', icon: 'leaf', color: '#123456' }, /颜色太浅或太深/],
      [{ type: 'expense', name: '咖啡', icon: 'leaf', color: '#aa7b55', system: true }, /系统保底/],
      [{ type: 'other', name: '咖啡', icon: 'leaf', color: '#728c72' }, /类型/],
      [{ type: 'expense', name: 123, icon: 'leaf', color: '#728c72' }, /1–8/],
    ]
    for (const [input, reason] of badInputs) {
      await assert.rejects(() => ledger.addCategory(input), reason)
    }
    assert.deepEqual(await ledger.getLedger(), baseline, 'rejected categories never enter the ledger')
  })
})

test('每类的系统保底「其他」不能改名、更换外观或删除', async () => {
  await withLedger(async (ledger) => {
    const baseline = await ledger.getLedger()
    for (const system of baseline.categories.filter(category => category.system)) {
      await assert.rejects(() => ledger.updateCategory(system.id, { name: '杂项' }), /保底分类/)
      await assert.rejects(() => ledger.updateCategory(system.id, { icon: 'star', color: '#112233' }), /保底分类/)
      await assert.rejects(() => ledger.deleteCategory(system.id), /保底分类/)
    }
    assert.deepEqual(await ledger.getLedger(), baseline)
  })
})

test('分类改名与更换图标颜色后旧账展示新外观，账目总数、汇总与明细金额不变', async () => {
  await withLedger(async (ledger) => {
    const lunch = await ledger.addEntry({ amount: '38.50', categoryId: 'expense-00', note: '午饭' }, FIXED_NOW)
    const bus = await ledger.addEntry({ amount: '3', categoryId: 'expense-01', note: '公交', occurredAt: '2026-12-20T08:00' }, FIXED_NOW)
    const summaryBefore = await ledger.getSummary({}, FIXED_NOW)
    const detailsBefore = await ledger.getDetails({ month: '2026-12' }, FIXED_NOW)

    const renamed = await ledger.updateCategory('expense-01', { name: '出行', icon: 'star', color: '#69858e' })
    assert.equal(renamed.category.name, '出行')
    assert.equal(renamed.category.id, 'expense-01', 'renaming never changes the category identity')
    const book = await ledger.getLedger()
    assert.equal(book.entries.length, 2)
    assert.equal(book.entries.find(entry => entry.id === bus.entry.id).categoryId, 'expense-01',
      'past 账目 keep pointing at the same category')

    const summaryAfter = await ledger.getSummary({}, FIXED_NOW)
    const detailsAfter = await ledger.getDetails({ month: '2026-12' }, FIXED_NOW)
    assert.deepEqual([summaryAfter.expenseCents, summaryAfter.incomeCents, summaryAfter.entryCount],
      [summaryBefore.expenseCents, summaryBefore.incomeCents, summaryBefore.entryCount])
    assert.equal(detailsAfter.expenseCents, detailsBefore.expenseCents)
    assert.equal(detailsAfter.entryCount, detailsBefore.entryCount)
    const migrated = detailsAfter.days.flatMap(day => day.entries).find(entry => entry.id === bus.entry.id)
    assert.equal(migrated.categoryName, '出行')
    assert.equal(migrated.categoryIcon, 'star')
    assert.equal(migrated.categoryColor, '#69858e')
    assert.equal((await ledger.getSummary({}, FIXED_NOW)).recentEntries.find(entry => entry.id === lunch.entry.id).categoryName, '餐饮')

    await assert.rejects(() => ledger.updateCategory('expense-01', { name: '餐饮' }), /已经有「餐饮」/)
    await assert.rejects(() => ledger.updateCategory('expense-01', { name: '一二三四五六七八九' }), /1–8/)
    await assert.rejects(() => ledger.updateCategory('expense-01', { type: 'income' }), /所属类型.*不能修改/)
    await assert.rejects(() => ledger.updateCategory('expense-01', { system: true }), /保底属性/)
    await assert.rejects(() => ledger.updateCategory('expense-01', { color: '#ffffff' }), /颜色太浅或太深/)
    assert.equal((await ledger.getLedger()).categories.find(c => c.id === 'expense-01').name, '出行',
      'a rejected rename leaves the previous name untouched')
    assert.equal((await ledger.getLedger()).categories.find(c => c.id === 'expense-01').type, 'expense',
      'type and system flags cannot be smuggled through an update')
    const crossType = await ledger.updateCategory('expense-01', { name: '工资' })
    assert.equal(crossType.category.name, '工资', 'names may repeat across different 类型')
  })
})

test('删除已使用分类时旧账整体迁到同类型「其他」，账目保留、总数与总额不变，另一套分类不受影响', async () => {
  await withLedger(async (ledger) => {
    const shopping = await ledger.addEntry({ amount: '99.90', categoryId: 'expense-02', note: '外套', occurredAt: '2026-12-02T10:00' }, FIXED_NOW)
    const snack = await ledger.addEntry({ amount: '5.50', categoryId: 'expense-02', note: '薯片', occurredAt: '2026-12-26T15:00' }, FIXED_NOW)
    const food = await ledger.addEntry({ amount: '20', categoryId: 'expense-00', note: '早饭' }, FIXED_NOW)
    const salary = await ledger.addEntry({ type: 'income', amount: '500', categoryId: 'income-00', note: '工资' }, FIXED_NOW)
    const before = await ledger.getLedger()
    const summaryBefore = await ledger.getSummary({}, FIXED_NOW)
    const detailsBefore = await ledger.getDetails({ month: '2026-12' }, FIXED_NOW)

    const deleted = await ledger.deleteCategory('expense-02')
    assert.equal(deleted.migratedCount, 2)
    assert.equal(deleted.category.id, 'expense-02')

    const after = await ledger.getLedger()
    assert.equal(after.categories.length, before.categories.length - 1)
    assert.equal(after.categories.some(category => category.id === 'expense-02'), false)
    assert.equal(after.categories.filter(category => category.type === 'income').length, before.categories.filter(category => category.type === 'income').length)
    assert.equal(after.entries.length, before.entries.length)
    const target = after.categories.find(category => category.type === 'expense' && category.system)
    assert.equal(target.name, '其他')
    for (const id of [shopping.entry.id, snack.entry.id]) {
      const original = before.entries.find(entry => entry.id === id)
      const migrated = after.entries.find(entry => entry.id === id)
      assert.deepEqual({ ...migrated, categoryId: original.categoryId }, original,
        'amount, 类型, 时间, 备注 and id are preserved; only the category reference moves')
      assert.equal(migrated.categoryId, target.id)
    }
    assert.equal(after.entries.find(entry => entry.id === food.entry.id).categoryId, 'expense-00')
    assert.equal(after.entries.find(entry => entry.id === salary.entry.id).categoryId, 'income-00')

    const summaryAfter = await ledger.getSummary({}, FIXED_NOW)
    assert.deepEqual([summaryAfter.expenseCents, summaryAfter.incomeCents, summaryAfter.expenseCount, summaryAfter.incomeCount, summaryAfter.entryCount],
      [summaryBefore.expenseCents, summaryBefore.incomeCents, summaryBefore.expenseCount, summaryBefore.incomeCount, summaryBefore.entryCount])
    const detailsAfter = await ledger.getDetails({ month: '2026-12' }, FIXED_NOW)
    assert.equal(detailsAfter.expenseCents, detailsBefore.expenseCents)
    assert.equal(detailsAfter.incomeCents, detailsBefore.incomeCents)
    assert.equal(detailsAfter.entryCount, detailsBefore.entryCount)
    const otherEntries = detailsAfter.days.flatMap(day => day.entries).filter(entry => entry.categoryName === '其他')
    assert.deepEqual(otherEntries.map(entry => entry.amountCents).sort((a, b) => a - b), [550, 9990])
    assert.equal((await ledger.getDetails({ month: '2026-12', categoryId: target.id }, FIXED_NOW)).entryCount, 2,
      '总额与分类归属一致：迁入的旧账可按「其他」筛到')
    assert.equal((await ledger.getDetails({ month: '2026-12', categoryId: 'expense-02' }, FIXED_NOW)).entryCount, 0)

    await assert.rejects(() => ledger.addEntry({ amount: '1', categoryId: 'expense-02' }, FIXED_NOW), /分类/)
    await assert.rejects(() => ledger.deleteCategory('expense-02'), /找不到这个分类/)

    const unused = await ledger.addCategory({ type: 'income', name: '临时', icon: 'leaf', color: '#778c73' })
    const removed = await ledger.deleteCategory(unused.category.id)
    assert.equal(removed.migratedCount, 0)
    assert.equal((await ledger.getLedger()).categories.some(category => category.id === unused.category.id), false)
  })
})

test('分类管理的 HTTP 接缝：新增、改名、删除迁移与非法输入原因', async () => {
  await withLedger(async (ledger, { routes }) => {
    const route = routes.get('/api/ledger/category')
    assert.equal(route.kind, 'exact')
    const post = body => invokeHandler(route.handler, 'POST', body)
    assert.equal((await invokeHandler(route.handler, 'GET')).status, 405)
    assert.equal((await post({ action: 'unknown' })).status, 400)

    const added = await post({ action: 'add', type: 'expense', name: '咖啡', icon: 'leaf', color: '#aa7b55' })
    assert.equal(added.status, 201)
    const addedBody = await added.json()
    assert.equal(addedBody.ok, true)
    assert.equal(addedBody.category.name, '咖啡')
    assert.equal(addedBody.ledger.categories.some(category => category.id === addedBody.category.id), true)
    const id = addedBody.category.id

    const duplicate = await post({ action: 'add', type: 'expense', name: '咖啡', icon: 'leaf', color: '#aa7b55' })
    assert.equal(duplicate.status, 400)
    assert.match((await duplicate.json()).message, /已经有「咖啡」/)

    const tooLong = await post({ action: 'add', type: 'expense', name: '一二三四五六七八九', icon: 'leaf', color: '#aa7b55' })
    assert.equal(tooLong.status, 400)
    assert.match((await tooLong.json()).message, /1–8/)

    const protectedRename = await post({ action: 'update', id: 'expense-09', name: '杂项' })
    assert.equal(protectedRename.status, 400)
    assert.match((await protectedRename.json()).message, /保底分类/)
    const protectedDelete = await post({ action: 'delete', id: 'income-05' })
    assert.equal(protectedDelete.status, 400)

    const renamed = await post({ action: 'update', id, name: '饮品', icon: 'star', color: '#69858e' })
    assert.equal(renamed.status, 200)
    assert.equal((await renamed.json()).category.name, '饮品')

    await ledger.addEntry({ amount: '18', categoryId: id, note: '拿铁' }, FIXED_NOW)
    const removed = await post({ action: 'delete', id })
    assert.equal(removed.status, 200)
    const removedBody = await removed.json()
    assert.equal(removedBody.migratedCount, 1)
    assert.equal(removedBody.ledger.entries[0].categoryId, 'expense-09')
    assert.equal(removedBody.ledger.categories.some(category => category.id === id), false)

    const missing = await post({ action: 'delete', id })
    assert.equal(missing.status, 404)
    assert.match((await missing.json()).message, /找不到这个分类/)
  })
})
