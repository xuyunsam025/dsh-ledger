import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { parseCsv } from './csv-helper.mjs'

const installedModules = path.dirname(process.env.DSH_INSTALL_DIR)
const importFromDsh = (name, entry = 'lib/index.js') =>
  import(pathToFileURL(path.join(installedModules, name, entry)).href)

const { Context } = await importFromDsh('cordis')
const { default: Storage } = await importFromDsh('dsh-storage')
const storageJson = await importFromDsh('dsh-storage-json')
const storageDomain = await importFromDsh('dsh-storage-domain')
const ledgerHost = await import('../index.js')

const FIXED_NOW = () => new Date(2026, 11, 26, 16, 24, 0) // local calendar: 2026-12-26 16:24
const LATER = () => new Date(2026, 11, 26, 16, 30, 0) // local calendar: 2026-12-26 16:30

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

async function invokeHandler(handler, method, body, requestUrl = 'http://127.0.0.1:3080/api/ledger/restore/preview') {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = requestUrl
  req.headers = { 'content-type': 'application/json' }
  const res = {
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(text) { this.body = text },
  }
  await handler(req, res, {})
  return { status: res.status, headers: res.headers, json: () => JSON.parse(res.body) }
}

async function withLedger(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-backup-'))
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

test('CSV 导出带 UTF-8 BOM、固定五列，金额为可求和的两位小数纯数字，备注完整转义且公式样式文字不会被执行', async () => {
  await withLedger(async (ledger) => {
    await ledger.addEntry({ amount: '38.5', categoryId: 'expense-00', note: '午饭, 加辣 "少油"\n第二行', occurredAt: '2026-12-01T12:30' }, FIXED_NOW)
    await ledger.addEntry({ type: 'income', amount: '1234.5', categoryId: 'income-00', note: '工资', occurredAt: '2026-12-05T09:00' }, FIXED_NOW)
    await ledger.addEntry({ amount: '0.01', categoryId: 'expense-01', note: '', occurredAt: '2026-12-03T08:15' }, FIXED_NOW)
    await ledger.updateCategory('expense-01', { name: '出行' })
    await ledger.addEntry({ amount: '2', categoryId: 'expense-01', note: '=1+1', occurredAt: '2026-12-04T10:00' }, FIXED_NOW)

    const { filename, content } = await ledger.exportCsv(FIXED_NOW)
    assert.equal(filename, 'ledger-2026-12-26-1624.csv')
    assert.equal(content.charCodeAt(0), 0xFEFF, 'the file starts with a UTF-8 BOM character')
    assert.ok(content.includes('"午饭, 加辣 ""少油""\n第二行"'), 'raw quotes are doubled inside a quoted field')
    assert.ok(!content.includes('1,234.50'), 'amounts carry no thousands separators')
    assert.ok(content.includes(",'=1+1"), 'a note that looks like a spreadsheet formula gets a leading apostrophe')

    const rows = parseCsv(content.slice(1))
    assert.deepEqual(rows[0], ['日期时间', '类型', '金额（元）', '分类', '备注'])
    assert.equal(rows.length, 5, 'one header row plus one row per 账目')
    assert.deepEqual(rows[1], ['2026-12-01 12:30', '支出', '38.50', '餐饮', '午饭, 加辣 "少油"\n第二行'])
    assert.deepEqual(rows[2], ['2026-12-03 08:15', '支出', '0.01', '出行', ''])
    assert.deepEqual(rows[3], ['2026-12-04 10:00', '支出', '2.00', '出行', "'=1+1"])
    assert.deepEqual(rows[4], ['2026-12-05 09:00', '收入', '1234.50', '工资', '工资'])
    for (const row of rows.slice(1)) {
      assert.match(row[2], /^\d+\.\d{2}$/, 'the amount column is a plain two-decimal number that a spreadsheet can sum')
      assert.ok(['支出', '收入'].includes(row[1]))
    }
    const sum = rows.slice(1).reduce((total, row) => total + Number(row[2]), 0)
    assert.equal(sum.toFixed(2), '1275.01')
    assert.equal((await ledger.getLedger()).entries.length, 4, 'exporting never changes the ledger')
    assert.equal((await ledger.getLedger()).entries.find(entry => entry.note === '=1+1').note, '=1+1',
      'neutralization only touches the CSV view, never the stored 备注')
  })
})

test('完整备份带格式标识、版本号与设置，预览不改账本；清空后覆盖恢复逐笔还原账目与分类', async () => {
  await withLedger(async (ledger) => {
    await ledger.addEntry({ amount: '38.5', categoryId: 'expense-00', note: '午饭, 加辣 "少油"\n第二行', occurredAt: '2026-12-01T12:30' }, FIXED_NOW)
    await ledger.addEntry({ type: 'income', amount: '1234.5', categoryId: 'income-00', note: '工资', occurredAt: '2026-12-05T09:00' }, FIXED_NOW)
    const coffee = await ledger.addCategory({ type: 'expense', name: '咖啡', icon: 'leaf', color: '#aa7b55' })
    await ledger.addEntry({ amount: '20', categoryId: coffee.category.id, note: '拿铁', occurredAt: '2026-12-10T09:05' }, FIXED_NOW)
    await ledger.updateCategory(coffee.category.id, { name: '饮品', icon: 'star', color: '#69858e' })
    const before = await ledger.getLedger()
    const summaryBefore = await ledger.getSummary({}, FIXED_NOW)

    const { filename, content } = await ledger.exportBackup(FIXED_NOW)
    assert.equal(filename, 'ledger-backup-2026-12-26-1624.json')
    const raw = JSON.parse(content)
    assert.equal(raw.format, 'dsh-ledger-backup')
    assert.equal(raw.version, 1)
    assert.equal(raw.exportedAt, FIXED_NOW().toISOString())
    assert.deepEqual(raw.ledger.settings, { currency: 'CNY' })
    assert.deepEqual(raw.ledger.entries, before.entries, 'every 账目 field is exported verbatim and in order')
    assert.deepEqual(raw.ledger.categories, before.categories, 'both 分类 sets keep names, icons, colours and 保底 flags')
    assert.equal('snapshot' in raw.ledger, false, 'the local safety snapshot is never nested in a backup')
    assert.equal(before.categories.length, 17)

    const preview = await ledger.previewBackup(content)
    assert.equal(preview.exportedAt, raw.exportedAt)
    assert.deepEqual(preview.settings, { currency: 'CNY' })
    assert.equal(preview.entryCount, 3)
    assert.equal(preview.expenseCount, 2)
    assert.equal(preview.incomeCount, 1)
    assert.equal(preview.expenseCents, 5850)
    assert.equal(preview.incomeCents, 123450)
    assert.deepEqual(preview.categories.expense.map(category => category.name),
      ['餐饮', '交通', '购物', '日用', '居住', '娱乐', '医疗', '学习', '人情', '其他', '饮品'])
    assert.deepEqual(preview.categories.income.map(category => category.name),
      ['工资', '奖金', '兼职', '红包', '理财', '其他'])
    assert.deepEqual(preview.entries.map(entry => entry.note), ['拿铁', '工资', '午饭, 加辣 "少油"\n第二行'],
      'preview lists newest first')
    const latte = preview.entries[0]
    assert.equal(latte.amountCents, 2000)
    assert.equal(latte.categoryName, '饮品')
    assert.equal(latte.categoryIcon, 'star')
    assert.equal(latte.categoryColor, '#69858e')
    assert.deepEqual(await ledger.getLedger(), before, 'previewing never changes the ledger')

    // Clear the ledger completely: no 账目 and one fewer custom 分类.
    for (const entry of before.entries) await ledger.deleteEntry(entry.id, FIXED_NOW)
    await ledger.deleteCategory(coffee.category.id)
    const cleared = await ledger.getLedger()
    assert.deepEqual(cleared.entries, [])
    assert.equal(cleared.categories.length, 16)

    const restored = await ledger.restoreBackup(content, LATER)
    assert.deepEqual(restored.ledger.entries, before.entries)
    assert.deepEqual(restored.ledger.categories, before.categories)
    assert.deepEqual(await ledger.getLedger(), before, 'overwrite restore reproduces every 账目 and both 分类 sets')
    assert.equal(restored.summary.entryCount, 3)
    assert.equal(restored.summary.expenseCents, summaryBefore.expenseCents)
    assert.equal(restored.summary.incomeCents, summaryBefore.incomeCents)
    assert.equal((await ledger.getSummary({}, LATER)).expenseCents, 5850)

    // Re-export after restore produces the exact same backup document.
    assert.equal((await ledger.exportBackup(FIXED_NOW)).content, content)

    // The pre-overwrite ledger lives on as the one and only snapshot.
    assert.equal(restored.snapshot.savedAt, LATER().toISOString())
    assert.equal(restored.snapshot.entryCount, 0)
    assert.equal(restored.snapshot.expenseCents, 0)
    assert.deepEqual(restored.snapshot.categories.expense.map(category => category.name),
      cleared.categories.filter(category => category.type === 'expense').map(category => category.name))
    const snapshot = await ledger.getSnapshot()
    assert.equal(snapshot.savedAt, LATER().toISOString())
    assert.deepEqual(snapshot.entries, [])
    assert.equal(snapshot.entryCount, 0)
    assert.deepEqual(snapshot.categories.expense.map(category => category.name),
      ['餐饮', '交通', '购物', '日用', '居住', '娱乐', '医疗', '学习', '人情', '其他'])
  })
})

test('格式、版本或内容不合法的备份被拒绝并给出原因，当前账本原样不动', async () => {
  await withLedger(async (ledger) => {
    await ledger.addEntry({ amount: '12.5', categoryId: 'expense-00', note: '测试' }, FIXED_NOW)
    const baseline = await ledger.getLedger()
    const valid = JSON.parse((await ledger.exportBackup(FIXED_NOW)).content)
    const altered = change => {
      const copy = structuredClone(valid)
      change(copy)
      return JSON.stringify(copy)
    }
    const badInputs = [
      ['{ this is not json', /不是有效的 JSON 文件/],
      ['[]', /不是记账本的完整备份文件/],
      ['{}', /不是记账本的完整备份文件/],
      [JSON.stringify({ ...valid, format: 'some-other-format' }), /不是记账本的完整备份文件/],
      [altered(copy => { delete copy.version }), /缺少有效的版本号/],
      [altered(copy => { copy.version = '1' }), /缺少有效的版本号/],
      [altered(copy => { copy.version = 99 }), /版本不兼容/],
      [altered(copy => { delete copy.ledger }), /缺少账本内容/],
      [altered(copy => { copy.ledger.settings = {} }), /设置与当前版本不兼容/],
      [altered(copy => { copy.ledger.settings = { currency: 'USD' } }), /设置与当前版本不兼容/],
      [altered(copy => { copy.ledger.settings = { currency: 'CNY', theme: 'dark' } }), /设置与当前版本不兼容/],
      [altered(copy => { copy.ledger.entries = {} }), /账目列表缺失或格式不正确/],
      [altered(copy => { copy.ledger.categories = [] }), /分类列表缺失或格式不正确/],
      [altered(copy => { copy.ledger.categories[1].id = copy.ledger.categories[0].id }), /分类标识缺失或重复/],
      [altered(copy => { copy.ledger.categories[1].name = '餐饮' }), /重名分类/],
      [altered(copy => { copy.ledger.categories[0].icon = 'nope' }), /图标/],
      [altered(copy => { copy.ledger.categories[0].color = '#ffffff' }), /颜色/],
      [altered(copy => { copy.ledger.categories.find(category => category.system).system = false }), /保底分类/],
      [altered(copy => { copy.ledger.entries.push({ ...copy.ledger.entries[0] }) }), /账目标识缺失或重复/],
      [altered(copy => { copy.ledger.entries[0].amountCents = 0 }), /账目金额不正确/],
      [altered(copy => { copy.ledger.entries[0].amountCents = 1.5 }), /账目金额不正确/],
      [altered(copy => { copy.ledger.entries[0].amountCents = 1000000000 }), /账目金额不正确/],
      [altered(copy => { copy.ledger.entries[0].categoryId = 'missing-category' }), /不存在的分类/],
      [altered(copy => { copy.ledger.entries[0].type = 'income' }), /类型与分类不一致/],
      [altered(copy => { copy.ledger.entries[0].occurredAt = '2026-02-30T10:00' }), /时间格式不正确/],
      [altered(copy => { copy.ledger.entries[0].occurredAt = '2026-12-01' }), /时间格式不正确/],
      [altered(copy => { copy.ledger.entries[0].note = 42 }), /备注/],
    ]
    for (const [text, reason] of badInputs) {
      await assert.rejects(() => ledger.previewBackup(text), reason)
      await assert.rejects(() => ledger.restoreBackup(text, LATER), reason)
    }
    const version = await ledger.restoreBackup(altered(copy => { copy.version = 2 }), LATER).catch(error => error)
    assert.equal(version.code, 'unsupported-backup-version')
    assert.match(version.message, /版本 2/)
    assert.deepEqual(await ledger.getLedger(), baseline, 'no rejected file touched the ledger or its snapshot')
    assert.equal(await ledger.getSnapshot(), null)
  })
})

test('备份里的本地时间按字面日历校验，不随导入机器的时区或夏令时被重新解释', async () => {
  await withLedger(async (ledger) => {
    await ledger.addEntry({ amount: '12', categoryId: 'expense-00', note: '夏令时' }, FIXED_NOW)
    const doc = JSON.parse((await ledger.exportBackup(FIXED_NOW)).content)
    doc.ledger.entries[0].occurredAt = '2026-03-08T02:30'
    const domainUrl = pathToFileURL(path.resolve(import.meta.dirname, '../domain.js')).href
    const script = [
      "import fs from 'node:fs'",
      `const { previewBackup, createEntry } = await import(${JSON.stringify(domainUrl)})`,
      "const doc = JSON.parse(fs.readFileSync(0, 'utf8'))",
      'const preview = previewBackup(doc)',
      "if (preview.entries[0].occurredAt !== '2026-03-08T02:30') process.exit(2)",
      'let rejected = false',
      "try { createEntry(doc.ledger, { amount: '1', categoryId: 'expense-00', occurredAt: '2026-03-08T02:30' }, new Date(2026, 2, 10, 12, 0)) } catch (cause) { rejected = /有效的本地日历时刻/.test(cause.message) }",
      'if (!rejected) process.exit(3)',
      "process.stdout.write('ok')",
    ].join('\n')
    // A child process keeps the timezone switch away from the other tests in this
    // process. In America/New_York, 02:30 on 2026-03-08 is a spring-forward gap.
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, TZ: 'America/New_York' },
      input: JSON.stringify(doc),
      encoding: 'utf8',
    })
    assert.equal(output, 'ok', 'a minute recorded in another zone is valid for backup restore, while recording it here is still refused')
    const restored = await ledger.restoreBackup(JSON.stringify(doc), LATER)
    assert.equal(restored.ledger.entries[0].occurredAt, '2026-03-08T02:30',
      'a wall-clock minute recorded elsewhere survives restore without timezone reinterpretation')
  })
})

test('覆盖只保留最近一份快照，设置页可手动恢复；快照随存储重启仍在，普通记账不会替换它', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-snapshot-'))
  let ctx
  try {
    const first = await bootLedger(root)
    ctx = first.ctx
    let ledger = ctx.get('ledger')
    assert.equal(await ledger.getSnapshot(), null)
    await assert.rejects(() => ledger.restoreSnapshot(FIXED_NOW), /还没有覆盖前快照/)

    await ledger.addEntry({ amount: '10', categoryId: 'expense-00', note: 'A' }, FIXED_NOW)
    await ledger.addEntry({ amount: '20', categoryId: 'expense-01', note: 'B' }, FIXED_NOW)
    const backupOne = (await ledger.exportBackup(FIXED_NOW)).content
    await ledger.addEntry({ amount: '30', categoryId: 'expense-02', note: 'C' }, FIXED_NOW)
    const backupTwo = (await ledger.exportBackup(FIXED_NOW)).content

    const T1 = () => new Date(2026, 11, 26, 16, 40, 0)
    const T2 = () => new Date(2026, 11, 26, 16, 45, 0)
    const T3 = () => new Date(2026, 11, 26, 16, 50, 0)

    await ledger.restoreBackup(backupOne, T1)
    assert.deepEqual((await ledger.getLedger()).entries.map(entry => entry.note), ['A', 'B'])
    let snapshot = await ledger.getSnapshot()
    assert.equal(snapshot.savedAt, T1().toISOString())
    assert.deepEqual(snapshot.entries.map(entry => entry.note).sort(), ['A', 'B', 'C'])

    // Normal bookkeeping after an overwrite never replaces the safety snapshot.
    await ledger.addEntry({ amount: '5', categoryId: 'expense-00', note: 'D' }, FIXED_NOW)
    snapshot = await ledger.getSnapshot()
    assert.equal(snapshot.savedAt, T1().toISOString())
    assert.deepEqual(snapshot.entries.map(entry => entry.note).sort(), ['A', 'B', 'C'])

    const beforeSecondRestore = await ledger.getLedger()
    await ledger.restoreBackup(backupTwo, T2)
    assert.deepEqual((await ledger.getLedger()).entries.map(entry => entry.note).sort(), ['A', 'B', 'C'])
    snapshot = await ledger.getSnapshot()
    assert.equal(snapshot.savedAt, T2().toISOString(), 'only the most recent pre-overwrite snapshot is kept')
    assert.equal(snapshot.entryCount, 3)
    assert.deepEqual(snapshot.entries.map(entry => entry.note).sort(), ['A', 'B', 'D'])
    assert.deepEqual(snapshot.categories.expense.map(category => category.name),
      beforeSecondRestore.categories.filter(category => category.type === 'expense').map(category => category.name))

    // Restart the Host + storage on the same medium: snapshot and current ledger persist.
    await ctx.fiber.dispose()
    ctx = undefined
    const second = await bootLedger(root)
    ctx = second.ctx
    ledger = ctx.get('ledger')
    snapshot = await ledger.getSnapshot()
    assert.equal(snapshot.savedAt, T2().toISOString())
    assert.deepEqual(snapshot.entries.map(entry => entry.note).sort(), ['A', 'B', 'D'])
    assert.deepEqual((await ledger.getLedger()).entries.map(entry => entry.note).sort(), ['A', 'B', 'C'])

    // Manually restoring the snapshot swaps the books: the current book becomes the new snapshot.
    const restored = await ledger.restoreSnapshot(T3)
    assert.deepEqual(restored.ledger.entries, beforeSecondRestore.entries)
    assert.deepEqual(restored.ledger.categories, beforeSecondRestore.categories)
    assert.equal(restored.snapshot.savedAt, T3().toISOString())
    assert.deepEqual(restored.snapshot.entries.map(entry => entry.note).sort(), ['A', 'B', 'C'])
    assert.equal(restored.snapshot.entryCount, 3)
    assert.equal(restored.summary.expenseCents, 3500)
    assert.equal(restored.summary.incomeCents, 0)
    assert.deepEqual(await ledger.getLedger(), beforeSecondRestore)
    assert.deepEqual((await ledger.getSnapshot()).entries.map(entry => entry.note).sort(), ['A', 'B', 'C'],
      'the book replaced by the manual restore becomes the new 覆盖前快照')

    await ledger.addEntry({ amount: '1', categoryId: 'expense-00', note: 'E' }, FIXED_NOW)
    snapshot = await ledger.getSnapshot()
    assert.deepEqual(snapshot.entries.map(entry => entry.note).sort(), ['A', 'B', 'C'],
      'ordinary entries after a manual snapshot restore do not rewrite the snapshot')

    // Restoring again brings back the book that was current a moment ago: nothing is lost.
    const T4 = () => new Date(2026, 11, 26, 17, 0, 0)
    const backAgain = await ledger.restoreSnapshot(T4)
    assert.deepEqual(backAgain.ledger.entries.map(entry => entry.note).sort(), ['A', 'B', 'C'])
    assert.deepEqual(backAgain.snapshot.entries.map(entry => entry.note).sort(), ['A', 'B', 'D', 'E'])
    assert.equal(backAgain.snapshot.savedAt, T4().toISOString())
  } finally {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('导出、恢复预览、覆盖与快照的 HTTP 接缝：附件响应头、BOM 字节、错误原因与写入生效', async () => {
  await withLedger(async (ledger, root, { routes }) => {
    const prefix = routes.get('/api/ledger')
    assert.equal(prefix.kind, 'prefix')
    await ledger.addEntry({ amount: '18.8', categoryId: 'expense-00', note: '面, "小碗"\n加蛋' }, FIXED_NOW)
    await ledger.addEntry({ type: 'income', amount: '200', categoryId: 'income-00', note: '稿费' }, FIXED_NOW)
    const before = await ledger.getLedger()

    const csvResponse = await prefix.resource(new Request('http://127.0.0.1:3080/api/ledger/export/csv'))
    assert.equal(csvResponse.status, 200)
    assert.match(csvResponse.headers.get('content-type'), /^text\/csv; charset=utf-8/)
    assert.match(csvResponse.headers.get('content-disposition'), /^attachment; filename="ledger-\d{4}-\d{2}-\d{2}-\d{4}\.csv"$/)
    assert.equal(csvResponse.headers.get('cache-control'), 'no-store')
    const csvBytes = new Uint8Array(await csvResponse.arrayBuffer())
    assert.deepEqual([...csvBytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'the HTTP download carries real UTF-8 BOM bytes')
    const csvText = new TextDecoder('utf-8').decode(csvBytes.slice(3))
    assert.match(csvText, /^日期时间,类型,金额（元）,分类,备注\r\n/)
    assert.ok(csvText.includes('"面, ""小碗""\n加蛋"'))

    const backupResponse = await prefix.resource(new Request('http://127.0.0.1:3080/api/ledger/export/backup'))
    assert.equal(backupResponse.status, 200)
    assert.match(backupResponse.headers.get('content-type'), /^application\/json/)
    assert.match(backupResponse.headers.get('content-disposition'), /filename="ledger-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json"/)
    const backupText = await backupResponse.text()
    const raw = JSON.parse(backupText)
    assert.equal(raw.format, 'dsh-ledger-backup')
    assert.equal(raw.version, 1)
    assert.deepEqual(raw.ledger.entries, before.entries)

    const snapBefore = await prefix.resource(new Request('http://127.0.0.1:3080/api/ledger/snapshot'))
    assert.deepEqual(await snapBefore.json(), { ok: true, snapshot: null })

    const previewRoute = routes.get('/api/ledger/restore/preview')
    const applyRoute = routes.get('/api/ledger/restore/apply')
    const snapRestoreRoute = routes.get('/api/ledger/snapshot/restore')
    assert.equal(previewRoute.kind, 'exact')
    assert.equal(applyRoute.kind, 'exact')
    assert.equal(snapRestoreRoute.kind, 'exact')
    assert.equal(previewRoute.auth, undefined, 'restore routes keep the authenticated Peer default')

    const previewUrl = 'http://127.0.0.1:3080/api/ledger/restore/preview'
    const previewPost = body => invokeHandler(previewRoute.handler, 'POST', body, previewUrl)
    assert.equal((await invokeHandler(previewRoute.handler, 'GET', undefined, previewUrl)).status, 405)
    const bad = await previewPost({ text: '{oops' })
    assert.equal(bad.status, 400)
    const badBody = await bad.json()
    assert.equal(badBody.ok, false)
    assert.equal(badBody.code, 'invalid-backup')
    assert.match(badBody.message, /不是有效的 JSON/)

    const previewResponse = await previewPost({ text: backupText })
    assert.equal(previewResponse.status, 200)
    const previewBody = await previewResponse.json()
    assert.equal(previewBody.ok, true)
    assert.equal(previewBody.preview.entryCount, 2)
    assert.equal(previewBody.preview.expenseCents, 1880)
    assert.deepEqual(await ledger.getLedger(), before, 'preview leaves storage untouched')

    // Mutate the ledger, then overwrite it through the HTTP route.
    await ledger.deleteEntry(before.entries[0].id, FIXED_NOW)
    assert.equal((await ledger.getLedger()).entries.length, 1)
    const applyResponse = await invokeHandler(applyRoute.handler, 'POST', { text: backupText }, 'http://127.0.0.1:3080/api/ledger/restore/apply')
    assert.equal(applyResponse.status, 200)
    const applied = await applyResponse.json()
    assert.equal(applied.ok, true)
    assert.deepEqual(applied.ledger.entries, before.entries)
    assert.equal(applied.snapshot.entryCount, 1)
    assert.equal(applied.summary.entryCount, 2)

    const snapAfter = await prefix.resource(new Request('http://127.0.0.1:3080/api/ledger/snapshot'))
    const snapAfterBody = await snapAfter.json()
    assert.equal(snapAfterBody.ok, true)
    assert.equal(snapAfterBody.snapshot.entryCount, 1)
    assert.deepEqual(snapAfterBody.snapshot.entries.map(entry => entry.amountCents), [20000])

    const snapshotRestore = await invokeHandler(snapRestoreRoute.handler, 'POST', {}, 'http://127.0.0.1:3080/api/ledger/snapshot/restore')
    assert.equal(snapshotRestore.status, 200)
    const restoredSnap = await snapshotRestore.json()
    assert.equal(restoredSnap.ok, true)
    assert.deepEqual(restoredSnap.ledger.entries.map(entry => entry.amountCents), [20000])
    assert.equal(restoredSnap.snapshot.entryCount, 2, 'the book replaced by the snapshot restore becomes the new snapshot')
    assert.equal((await ledger.getSnapshot()).entryCount, 2)
    assert.equal((await ledger.getLedger()).entries.length, 1)
  })
})
