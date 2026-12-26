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

async function bootLedger(root) {
  const ctx = new Context()
  await ctx.plugin({ name: 'test-web', apply(ctx) { ctx.provide('webServer', { register: () => () => {} }) } })
  await ctx.plugin(Storage)
  await ctx.plugin(storageJson, { root })
  await ctx.plugin(storageDomain, { backend: 'json' })
  await ctx.plugin(ledgerHost)
  return ctx
}

test('fresh ledger is empty and provides both built-in category sets with protected Others', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-domain-'))
  let ctx
  t.after(async () => {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  ctx = await bootLedger(root)
  const ledger = ctx.get('ledger')
  assert.ok(ledger, 'the Host registers the ledger domain service')
  const book = await ledger.getLedger()

  assert.deepEqual(book.entries, [])
  assert.deepEqual(
    book.categories.filter(c => c.type === 'expense').map(c => c.name),
    ['餐饮', '交通', '购物', '日用', '居住', '娱乐', '医疗', '学习', '人情', '其他'],
  )
  assert.deepEqual(
    book.categories.filter(c => c.type === 'income').map(c => c.name),
    ['工资', '奖金', '兼职', '红包', '理财', '其他'],
  )
  assert.equal(new Set(book.categories.map(c => c.id)).size, 16)
  for (const category of book.categories) {
    assert.ok(category.icon.length > 0, `${category.name} has an icon`)
    assert.match(category.color, /^#[0-9a-fA-F]{6}$/, `${category.name} has a color`)
    assert.equal(category.system, category.name === '其他')
  }
  for (const type of ['expense', 'income']) {
    assert.equal(book.categories.filter(c => c.type === type && c.name === '其他' && c.system).length, 1)
  }
})

test('ledger persists in the DSH storage domain and reopens without invented entries', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-reopen-'))
  let ctx
  t.after(async () => {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })

  // Write an explicit whole-book record through the same installed storage
  // domain, close it, then open the public ledger service on the same medium.
  ctx = new Context()
  await ctx.plugin({ name: 'test-web', apply(ctx) { ctx.provide('webServer', { register: () => () => {} }) } })
  await ctx.plugin(Storage)
  await ctx.plugin(storageJson, { root })
  await ctx.plugin(storageDomain, { backend: 'json' })
  const domain = await ctx.storageDomain.open(ledgerHost.ledgerDomain(() => '2026-12-26T02:00:00.000Z'))
  const empty = domain.global.get()
  assert.equal(empty.entries.length, 0)
  await domain.global.set({
    ...empty,
    entries: [{ id: 'real-entry', type: 'expense', amountCents: 1250, categoryId: 'expense-00', occurredAt: '2026-12-26T09:15', note: '午饭' }],
  })
  await domain.close()
  await ctx.plugin(ledgerHost)
  const reopened = await ctx.get('ledger').getLedger()
  assert.equal(reopened.entries.length, 1)
  assert.equal(reopened.entries[0].amountCents, 1250)
  assert.equal(reopened.entries[0].note, '午饭')
  assert.equal(reopened.categories.length, 16)
})

test('the Host HTTP seam exposes an empty ledger and returns a clear 404 for unknown paths', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-http-'))
  let ctx
  const routes = new Map()
  t.after(async () => {
    if (ctx !== undefined) await ctx.fiber.dispose()
    await fs.rm(root, { recursive: true, force: true })
  })
  ctx = new Context()
  await ctx.plugin({ name: 'test-web', apply(ctx) { ctx.provide('webServer', { register: r => { routes.set(r.path, r); return () => {} } }) } })
  await ctx.plugin(Storage)
  await ctx.plugin(storageJson, { root })
  await ctx.plugin(storageDomain, { backend: 'json' })
  await ctx.plugin(ledgerHost)
  const route = routes.get('/api/ledger')
  assert.equal(route.auth, undefined, 'omitting auth selects the host default: authenticated Peer')
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, '/api/ledger')
  const response = await route.resource(new Request('http://127.0.0.1:3080/api/ledger/ledger'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { ok: true, entries: [], categories: (await ctx.get('ledger').getLedger()).categories })
  assert.equal((await route.resource(new Request('http://127.0.0.1:3080/api/ledger/missing'))).status, 404)
})
