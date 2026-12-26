// Real DSH process-restart verification. The acceptance runner starts a second
// DSH server on the same isolated DSH_HOME after ui.spec.mjs has finished.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { hostSnapshot, requireEntryUrl, trackOffOriginRequests, watchHostOverlays } from './acceptance-helpers.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const entryLog = process.env.LEDGER_VERIFY_ENTRY_LOG
const artifacts = process.env.LEDGER_ARTIFACT_DIR
assert.ok(entryLog, 'LEDGER_VERIFY_ENTRY_LOG points to the restarted DSH process entry log')
assert.ok(artifacts, 'LEDGER_ARTIFACT_DIR holds the pre-restart book and verification screenshots')
const entryUrl = requireEntryUrl(await fs.readFile(entryLog, 'utf8'), 'the restarted DSH process prints an entry URL')
const origin = new URL(entryUrl).origin
const expected = JSON.parse(await fs.readFile(path.join(artifacts, 'ledger-acceptance-final.json'), 'utf8'))

const formatYuan = cents => {
  const whole = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${whole}.${String(cents % 100).padStart(2, '0')}`
}

test('账本、分类与覆盖前快照在真实 DSH 进程重启后仍然完整', { timeout: 120_000 }, async (t) => {
  const browser = await chromium.launch({ headless: true })
  t.after(() => browser.close())
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
  t.after(() => context.close())
  const page = await context.newPage()
  const pageErrors = []
  const consoleErrors = []
  const externalRequests = trackOffOriginRequests(page, origin)
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })

  await page.goto(entryUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  const entry = page.getByRole('button', { name: '账本', exact: true })
  await entry.waitFor({ state: 'visible', timeout: 25_000 })

  // A fresh browser context can see DSH's own first-run overlays; dismiss only
  // those host dialogs, exactly as the main acceptance phase does.
  const stopOverlayWatcher = watchHostOverlays(page)
  t.after(() => stopOverlayWatcher())

  const ledgerResponsePromise = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/api/ledger/ledger')
  await entry.click()
  const root = page.locator('[data-ledger-root]')
  await root.waitFor({ state: 'visible', timeout: 20_000 })
  const ledgerResponse = await ledgerResponsePromise
  assert.equal(ledgerResponse.status(), 200)
  const book = await ledgerResponse.json()
  assert.equal(book.ok, true)
  assert.deepEqual(book.entries, expected.ledger.entries,
    'restart reproduces every 账目 field exactly, including amount, type, category, time and note')
  assert.deepEqual(book.categories, expected.ledger.categories,
    'restart preserves both 分类 sets and their names, icons and colours')

  const snapshotResponse = await hostSnapshot(page)
  assert.equal(snapshotResponse.ok, true)
  assert.deepEqual(snapshotResponse.snapshot, expected.snapshot,
    'the pre-overwrite snapshot also survives the DSH process restart')

  const now = new Date()
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const expectedExpenseCents = book.entries
    .filter(entry => entry.type === 'expense' && entry.occurredAt.startsWith(currentMonth))
    .reduce((sum, entry) => sum + entry.amountCents, 0)
  const expectedExpenseText = `¥${formatYuan(expectedExpenseCents)}`
  const quick = root.locator('[data-ledger-view="quick"]')
  await quick.waitFor({ state: 'visible' })
  await page.waitForFunction(
    text => document.querySelector('[data-ledger-view="quick"] .ldg-summary-figure')?.textContent === text,
    expectedExpenseText,
  )
  assert.equal(await quick.locator('.ldg-summary-figure').textContent(), expectedExpenseText,
    'the reopened page renders the persisted current-month expense total')
  assert.match(await page.locator('footer').innerText(), new RegExp(`已记 ${book.entries.length} 笔`),
    'all persisted entries are counted after DSH restarts')

  await quick.locator('.ldg-summary-figure').scrollIntoViewIfNeeded()
  await page.waitForTimeout(150)
  await root.screenshot({ path: path.join(artifacts, 'ledger-after-restart.png') })
  assert.deepEqual(externalRequests, [], 'no request while reopening the ledger leaves the local DSH origin')
  assert.deepEqual(pageErrors, [], 'no uncaught page errors after restart')
  assert.equal(
    consoleErrors.filter(line => /slot entry crashed|dsh-ledger|@shediaoguodaxia\/dsh-ledger|ReferenceError|TypeError/.test(line)).length,
    0,
    `no ledger-related console errors after restart: ${consoleErrors.join('\n')}`,
  )
})
