// Real browser verification. Run against a running DSH Web server with the
// bundle enabled. Supply its own entry log and artifact directory; this test
// never reads a user's browser profile, cookies, or credentials.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { parseCsv } from './csv-helper.mjs'
import { hostSnapshot, requireEntryUrl, trackOffOriginRequests, watchHostOverlays } from './acceptance-helpers.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const entryLog = process.env.LEDGER_VERIFY_ENTRY_LOG
const artifacts = process.env.LEDGER_ARTIFACT_DIR
assert.ok(entryLog, 'LEDGER_VERIFY_ENTRY_LOG points to the DSH process entry log for tests')
assert.ok(artifacts, 'LEDGER_ARTIFACT_DIR is where screenshots and evidence are stored')
const logText = await fs.readFile(entryLog, 'utf8')
const entryUrl = requireEntryUrl(logText, 'the DSH test process prints an entry URL')
const origin = new URL(entryUrl).origin
await fs.mkdir(artifacts, { recursive: true })

function contrast(foreground, background) {
  const rgb = color => {
    const numbers = color.match(/[\d.]+/g).slice(0, 3).map(Number)
    const values = color.startsWith('color(') ? numbers.map(value => value * 255) : numbers
    return values.map(value => {
    const s = value / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  }
  const luminance = color => { const [r, g, b] = rgb(color); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const a = luminance(foreground), b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

test('ledger entry, quick entry, four pages, theme, edit/delete, categories, backup/restore, statistics and refresh survive', { timeout: 300_000 }, async (t) => {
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

  // The entry URL belongs to the isolated DSH test process. It stays in
  // memory and is never printed or persisted in screenshots.
  await page.goto(entryUrl, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  assert.equal(await page.locator('iframe').count(), 0, 'no iframe anywhere in this fresh application')

  const entry = page.getByRole('button', { name: '账本', exact: true })
  await entry.waitFor({ state: 'visible', timeout: 25_000 })
  // A fresh verification profile may show DSH's own first-run or sign-in
  // overlays at any moment. Dismiss only those host dialogs for this test
  // browser; they are not part of the ledger UI.
  const stopOverlayWatcher = watchHostOverlays(page)
  t.after(() => stopOverlayWatcher())

  // Regression: the snapshot is auxiliary. If that one route is missing (as
  // it was on a stale Host during the live incident), Quick Entry, the book
  // and its categories must still load; Settings reports the snapshot failure
  // separately and can recover through Retry.
  let snapshotUnavailable = true
  await page.route('**/api/ledger/snapshot', async route => {
    if (snapshotUnavailable) {
      await route.fulfill({
        status: 404,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ ok: false, code: 'not-found', message: '没有这个账本接口。' }),
      })
    } else await route.continue()
  })
  const ledgerResponsePromise = page.waitForResponse(response => new URL(response.url()).pathname === '/api/ledger/ledger')
  await entry.click()
  const root = page.locator('[data-ledger-root]')
  await root.waitFor({ state: 'visible' })
  const ledgerResponse = await ledgerResponsePromise
  assert.equal(ledgerResponse.status(), 200)
  const book = await ledgerResponse.json()
  assert.equal(book.ok, true)
  assert.deepEqual(book.entries, [])
  assert.equal(book.categories.length, 16)
  const quickSmoke = page.locator('[data-ledger-view="quick"]')
  await quickSmoke.locator('.ldg-pick').first().waitFor({ state: 'visible' })
  assert.equal(await quickSmoke.locator('.ldg-pick').count(), 10, 'categories still load when snapshot is unavailable')
  assert.equal(await quickSmoke.getByRole('button', { name: '记一笔', exact: true }).isEnabled(), true,
    'Quick Entry stays enabled when the auxiliary snapshot read fails')
  assert.equal(await root.locator('.ldg-api-msg').count(), 0, 'snapshot failure does not show a book load error')
  await page.getByRole('tab', { name: /设置/ }).click()
  const settingsSmoke = page.locator('[data-ledger-view="settings"]')
  const snapshotError = settingsSmoke.locator('[data-snapshot-load-error]')
  await snapshotError.waitFor({ state: 'visible' })
  assert.match(await snapshotError.innerText(), /覆盖前快照/, 'the snapshot card states what failed')
  assert.equal(await settingsSmoke.locator('[data-snapshot-empty]').count(), 0, 'a failed read is not shown as no snapshot')
  snapshotUnavailable = false
  await page.unroute('**/api/ledger/snapshot')
  await settingsSmoke.locator('[data-snapshot-retry]').click()
  await settingsSmoke.locator('[data-snapshot-empty]').waitFor({ state: 'visible' })
  assert.equal(await snapshotError.count(), 0, 'Retry clears the snapshot error once the route recovers')

  assert.equal(await page.locator('iframe').count(), 0, 'ledger is not embedded in an iframe')
  assert.equal(await root.locator('iframe').count(), 0)
  const panel = await root.evaluate(element => {
    const host = element.closest('[data-global-panel]')
    return { key: host?.getAttribute('data-global-panel'), width: element.getBoundingClientRect().width }
  })
  assert.equal(panel.key, 'true', 'ledger occupies the host main slot as its own page marker')
  assert.ok(panel.width > 700, 'ledger receives the main area instead of a narrow chat column')

  const tabs = page.getByRole('tab')
  assert.equal(await tabs.count(), 4)
  const expected = [
    ['快记', 'quick', '先不急着落笔'],
    ['明细', 'details', '这个月的纸页还是空白'],
    ['统计', 'stats', '还没有可供统计的账目'],
    ['设置', 'settings', '分类管理'],
  ]
  for (const [label, view, heading] of expected) {
    const tab = page.getByRole('tab', { name: new RegExp(label) })
    await tab.click()
    assert.equal(await tab.getAttribute('aria-selected'), 'true')
    const region = page.getByRole('tabpanel')
    assert.equal(await region.count(), 1)
    assert.equal(await region.getAttribute('data-ledger-view'), view)
    if (view === 'settings') assert.equal(await region.getByRole('heading', { name: heading, exact: true }).count(), 1)
    else assert.equal(await region.locator('h3').textContent(), heading)
    assert.ok(await region.isVisible())
  }

  // Real Host categories reach both columns; nothing is storefront sample data.
  const expenseList = page.locator('[data-category-kind="expense"] li[data-category]')
  const incomeList = page.locator('[data-category-kind="income"] li[data-category]')
  assert.equal(await expenseList.count(), 10)
  assert.equal(await incomeList.count(), 6)
  assert.deepEqual(await expenseList.allTextContents(),
    ['餐饮', '交通', '购物', '日用', '居住', '娱乐', '医疗', '学习', '人情', '其他'])
  assert.deepEqual(await incomeList.allTextContents(),
    ['工资', '奖金', '兼职', '红包', '理财', '其他'])
  assert.equal(await page.locator('li[data-category="其他"]').count(), 2)
  assert.match(await page.locator('footer').innerText(), /空白账本/)

  // Keyboard tabs follow the standard tablist pattern.
  await page.getByRole('tab', { name: /快记/ }).focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.getByRole('tab', { name: /明细/ }).getAttribute('aria-selected'), 'true')
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'ledger-tab-details')
  await page.getByRole('tab', { name: /快记/ }).click()

  // A category can be added directly from Quick Entry for the currently
  // selected 类型, and it is selected for the next entry without leaving the form.
  const quickForCategory = page.locator('[data-ledger-view="quick"]')
  await quickForCategory.locator('[data-quick-cat-add-toggle]').click()
  const quickCategoryForm = quickForCategory.locator('[data-category-form="add"]')
  await quickCategoryForm.waitFor({ state: 'visible' })
  assert.equal(await quickCategoryForm.getAttribute('aria-label'), '新增支出分类')
  await quickCategoryForm.getByLabel('分类名称（1–8 个字）').fill('一二三四五六七八九')
  const overlongQuickCategory = page.waitForResponse(r =>
    new URL(r.url()).pathname === '/api/ledger/category' && r.request().method() === 'POST')
  await quickCategoryForm.getByRole('button', { name: '新增分类', exact: true }).click()
  assert.equal((await overlongQuickCategory).status(), 400)
  await quickCategoryForm.getByRole('alert').filter({ hasText: '1–8 个字' }).waitFor({ state: 'visible' })
  assert.equal(await quickForCategory.locator('[data-quick-cat-add-toggle]').getAttribute('aria-expanded'), 'true',
    'a rejected name keeps the Quick Entry category form open')
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-quick-cat-form-wrap] .ldg-cat-form-actions button')
    return button && !button.disabled
  })
  const quickCategoryName = quickCategoryForm.getByLabel('分类名称（1–8 个字）')
  await quickCategoryName.click()
  await quickCategoryName.press('Control+A')
  await quickCategoryName.pressSequentially('奶茶')
  assert.equal(await quickCategoryName.inputValue(), '奶茶')
  await quickCategoryForm.locator('[data-icon="gift"]').click()
  await quickCategoryForm.locator('[data-color="#aa8a5d"]').click()
  const quickCategoryResponse = page.waitForResponse(r =>
    new URL(r.url()).pathname === '/api/ledger/category' && r.request().method() === 'POST')
  await quickCategoryForm.getByRole('button', { name: '新增分类', exact: true }).click()
  const quickCategoryResult = await quickCategoryResponse
  assert.equal(quickCategoryResult.status(), 201,
    `${quickCategoryResult.request().postData()} → ${await quickCategoryResult.text()}`)
  const milkTeaPick = quickForCategory.getByRole('button', { name: '奶茶', exact: true })
  await milkTeaPick.waitFor({ state: 'visible' })
  assert.equal(await milkTeaPick.getAttribute('aria-pressed'), 'true', 'the new category is selected immediately')
  assert.match(await quickForCategory.locator('[data-quick-cat-notice]').textContent(), /已新增分类「奶茶」/)
  assert.equal(await quickForCategory.locator('.ldg-pick').count(), 11)
  assert.equal(await page.locator('li[data-category="奶茶"]').count(), 1, 'the sidebar category list updates too')

  // Remove the temporary category through Settings so later baseline counts stay intact.
  await page.getByRole('tab', { name: /设置/ }).click()
  const quickCategorySettings = page.locator('[data-ledger-view="settings"]')
  const quickMilkTeaRow = quickCategorySettings.locator('[data-manage-category="奶茶"]')
  await quickMilkTeaRow.waitFor({ state: 'visible' })
  await quickMilkTeaRow.locator('[data-cat-delete]').click()
  const removeMilkTea = page.waitForResponse(r =>
    new URL(r.url()).pathname === '/api/ledger/category' && r.request().method() === 'POST')
  await quickCategorySettings.locator('[data-cat-confirm] [data-cat-confirm-yes]').click()
  assert.equal((await removeMilkTea).status(), 200)
  await quickCategorySettings.locator('[data-manage-category="奶茶"]').waitFor({ state: 'detached' })
  await page.getByRole('tab', { name: /快记/ }).click()
  await quickForCategory.getByRole('button', { name: '记一笔', exact: true }).waitFor({ state: 'visible' })

  const colorsNow = () => root.evaluate(element => {
    const pageStyle = getComputedStyle(element)
    const headingStyle = getComputedStyle(element.querySelector('h1'))
    return { color: headingStyle.color, background: pageStyle.backgroundColor }
  })
  const light = await colorsNow()
  assert.ok(await page.getByRole('heading', { name: '一页账', exact: true }).isVisible())
  await root.screenshot({ path: path.join(artifacts, 'ledger-light-empty.png') })
  assert.ok(contrast(light.color, light.background) >= 7, 'light body text has high contrast on the paper background')

  // The host switches the active palette; the same CSS aliases follow it.
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(() => document.body.hasAttribute('data-ds-dark-theme'), null, { timeout: 5_000 })
  const dark = await colorsNow()
  assert.notEqual(dark.background, light.background, 'paper follows the host dark palette')
  assert.notEqual(dark.color, light.color, 'ink follows the host dark palette')
  assert.ok(contrast(dark.color, dark.background) >= 7, 'dark body text has high contrast')
  await root.screenshot({ path: path.join(artifacts, 'ledger-dark-empty.png') })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForFunction(() => !document.body.hasAttribute('data-ds-dark-theme'), null, { timeout: 5_000 })

  // Reload the real page. The sidebar and page come back, and the last chosen
  // page is preserved in session storage, not in business data.
  await page.getByRole('tab', { name: /设置/ }).click()
  await page.reload({ waitUntil: 'domcontentloaded' })
  const restored = page.locator('[data-ledger-root]')
  await restored.waitFor({ state: 'visible', timeout: 20_000 })
  await page.getByRole('button', { name: '账本', exact: true }).waitFor({ state: 'visible' })
  assert.equal(await page.getByRole('tab', { name: /设置/ }).getAttribute('aria-selected'), 'true')
  assert.equal(await restored.getByRole('tabpanel').getAttribute('data-ledger-view'), 'settings')
  assert.equal(await page.locator('[data-ledger-view="settings"] #ledger-settings-title').textContent(), '分类管理')
  assert.equal(await page.locator('iframe').count(), 0)

  // Small host center columns should not clip the book horizontally.
  await page.setViewportSize({ width: 720, height: 860 })
  await page.getByRole('tab', { name: /快记/ }).click()
  await page.waitForTimeout(180)
  const narrow = await root.evaluate(element => ({ clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }))
  assert.ok(narrow.scrollWidth <= narrow.clientWidth + 1, `no horizontal clipping: ${JSON.stringify(narrow)}`)
  const emptyBox = await page.getByRole('tabpanel').boundingBox()
  const categoryBox = await page.getByRole('region', { name: '支出分类', exact: true }).boundingBox()
  assert.ok(emptyBox && categoryBox && categoryBox.y >= emptyBox.y + emptyBox.height - 1,
    'the categories card stacks below the main content when narrow')

  // Issue 02: quick entry, validation, immediate month summary and persistence.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(180)
  const quickPanel = page.locator('[data-ledger-view="quick"]')
  const amountInput = quickPanel.getByRole('textbox', { name: '金额' })
  const submit = quickPanel.getByRole('button', { name: '记一笔', exact: true })
  const alert = quickPanel.getByRole('alert')
  const entryPost = () => page.waitForResponse(r => new URL(r.url()).pathname === '/api/ledger/entries' && r.request().method() === 'POST')
  assert.equal(await quickPanel.getByText('¥0.00', { exact: true }).count(), 1, 'empty month starts at ¥0.00')
  assert.equal(await quickPanel.getByRole('heading', { name: '先不急着落笔' }).count(), 1)

  // Illegal amounts are rejected server-side with a clear, visible reason.
  for (const [badAmount, reason] of [
    ['0', /大于 0/],
    ['-12.30', /大于 0/],
    ['12.345', /两位小数/],
  ]) {
    await amountInput.fill(badAmount)
    const rejected = entryPost()
    await submit.click()
    assert.equal((await rejected).status(), 400, `${badAmount} is rejected by the Host`)
    await page.waitForFunction(
      source => new RegExp(source).test(document.querySelector('[data-ledger-view="quick"] [role="alert"]')?.textContent ?? ''),
      reason.source,
    )
    assert.match(await alert.textContent(), reason, `${badAmount} shows a clear reason`)
    assert.equal(await quickPanel.getByRole('heading', { name: '先不急着落笔' }).count(), 1,
      `${badAmount} did not create a 账目`)
  }

  // Future time is rejected; expanding time/note keeps them optional otherwise.
  await quickPanel.getByRole('button', { name: '时间 · 备注（选填）' }).click()
  await amountInput.fill('20')
  await quickPanel.getByLabel('时间（不能晚于当前时刻）').fill('2099-01-01T10:00')
  await submit.click()
  await page.waitForFunction(() => /时间/.test(document.querySelector('[data-ledger-view="quick"] [role="alert"]')?.textContent ?? ''))
  assert.match(await alert.textContent(), /时间不能晚于当前时刻/)

  const pastMinute = await page.evaluate(() => {
    const d = new Date(Date.now() - 60_000)
    const p = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
  })
  await quickPanel.getByLabel('时间（不能晚于当前时刻）').fill(pastMinute)
  await quickPanel.getByLabel('备注（选填）').fill('午饭')
  await amountInput.fill('38.50')
  await quickPanel.getByRole('button', { name: '餐饮', exact: true }).click()
  const savedPost = entryPost()
  await submit.click()
  const postResponse = await savedPost
  assert.equal(postResponse.status(), 201)
  await quickPanel.getByText('¥38.50', { exact: true }).waitFor({ state: 'visible' })
  assert.equal(await alert.count(), 0, 'the error clears on a successful save')
  assert.equal(await amountInput.inputValue(), '', 'the form resets for the next entry')
  assert.equal(await quickPanel.getByRole('button', { name: '时间 · 备注（选填）' }).count(), 1,
    'optional fields collapse again after saving')
  assert.equal(await quickPanel.getByText('¥38.50', { exact: true }).count(), 1, '本月支出概要 updates immediately')
  const firstItem = quickPanel.getByRole('listitem').filter({ hasText: '午饭' })
  assert.equal(await firstItem.count(), 1)
  assert.match(await firstItem.textContent(), /餐饮.*午饭.*−¥38\.50/s)

  // Income is one switch away and never inflates the expense summary.
  await quickPanel.getByRole('button', { name: '收入', exact: true }).click()
  await quickPanel.getByRole('button', { name: '工资', exact: true }).click()
  await amountInput.fill('100')
  const incomePost = entryPost()
  await submit.click()
  assert.equal((await incomePost).status(), 201)
  await page.waitForFunction(() => document.querySelectorAll('[data-ledger-view="quick"] li[data-entry-id]').length === 2)
  assert.equal(await quickPanel.getByText('¥38.50', { exact: true }).count(), 1, 'income does not change the expense total')
  assert.equal(await quickPanel.getByText('本月收入 ¥100.00').count(), 1)
  const incomeItem = quickPanel.getByRole('listitem').filter({ hasText: '工资' })
  assert.match(await incomeItem.textContent(), /\+¥100\.00/)
  assert.match(await page.locator('footer').innerText(), /已记 2 笔/)
  await incomeItem.scrollIntoViewIfNeeded()
  await root.screenshot({ path: path.join(artifacts, 'ledger-quick-entry.png') })

  // Reloading the real page reads the persisted 账目 from the Host storage domain.
  await page.reload({ waitUntil: 'domcontentloaded' })
  const persistedRoot = page.locator('[data-ledger-root]')
  await persistedRoot.waitFor({ state: 'visible', timeout: 20_000 })
  await persistedRoot.locator('[data-ledger-view="quick"] li[data-entry-id]').first().waitFor({ state: 'visible' })
  const persistedQuick = persistedRoot.locator('[data-ledger-view="quick"]')
  assert.equal(await persistedQuick.getByText('¥38.50', { exact: true }).count(), 1)
  assert.equal(await persistedQuick.getByText('本月收入 ¥100.00').count(), 1)
  assert.equal(await persistedQuick.locator('li[data-entry-id]').count(), 2)

  // Issue 03: 明细 month switching, day grouping, separate subtotals, category filter.
  const localStamp = date => {
    const p = n => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
  }
  const now = new Date()
  const today = localStamp(now)
  const thisMonth = today.slice(0, 7)
  const detailsTab = persistedRoot.getByRole('tab', { name: /明细/ })
  await detailsTab.click()
  const detailsPanel = persistedRoot.locator('[data-ledger-view="details"]')
  await detailsPanel.waitFor({ state: 'visible' })
  const monthInput = detailsPanel.getByLabel('选择月份')
  await monthInput.waitFor({ state: 'visible' })
  assert.equal(await monthInput.inputValue(), thisMonth, '明细 defaults to the current month')
  assert.equal(await detailsPanel.getByRole('button', { name: '下一月' }).isDisabled(), true,
    'no future month is offered')
  await detailsPanel.locator('[data-day]').first().waitFor({ state: 'visible' })
  assert.deepEqual(await detailsPanel.locator('[data-day]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-day'))), [today])
  const todayGroup = detailsPanel.locator(`[data-day="${today}"]`)
  assert.equal(await todayGroup.locator('[data-subtotal="expense"]').textContent(), '支出 ¥38.50')
  assert.equal(await todayGroup.locator('[data-subtotal="income"]').textContent(), '收入 ¥100.00')
  assert.equal(await todayGroup.locator('li[data-entry-id]').count(), 2)
  assert.equal(await todayGroup.getByText('餐饮', { exact: true }).count(), 1)
  assert.equal(await todayGroup.getByText('工资', { exact: true }).count(), 1)
  // The icon colour shown in 明细 matches the quick-entry grid without relying on CSS class names.
  const iconBackground = element => element.evaluate(node => {
    const dot = [...node.querySelectorAll('span')].find(el => el.querySelector('svg') && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)')
    return dot ? getComputedStyle(dot).backgroundColor : ''
  })
  const quickFoodButton = quickPanel.locator('button[aria-pressed]').filter({ hasText: '餐饮' }).first()
  const quickFoodColor = await iconBackground(quickFoodButton)
  const detailsFoodColor = await iconBackground(todayGroup.locator('li[data-entry-id]').filter({ hasText: '餐饮' }))
  assert.ok(quickFoodColor && quickFoodColor === detailsFoodColor,
    `明细 uses the same 分类 colour as the quick-entry grid: ${quickFoodColor} vs ${detailsFoodColor}`)
  assert.equal(await detailsPanel.locator('[data-filter-kind="expense"]').getByRole('button', { name: '其他', exact: true }).count(), 1)
  assert.equal(await detailsPanel.locator('[data-filter-kind="income"]').getByRole('button', { name: '其他', exact: true }).count(), 1,
    '支出与收入两套分类分开呈现，两个「其他」不会混淆')

  // Filtering recomputes every day subtotal from the filtered 账目 only.
  await detailsPanel.getByRole('button', { name: '餐饮', exact: true }).click()
  await detailsPanel.waitForFunction(() => document.querySelector('[data-ledger-view="details"] [data-subtotal="income"]')?.textContent === '收入 ¥0.00')
  assert.equal(await todayGroup.locator('[data-subtotal="expense"]').textContent(), '支出 ¥38.50')
  assert.equal(await todayGroup.locator('li[data-entry-id]').count(), 1)
  assert.equal(await todayGroup.getByText('午饭', { exact: true }).count(), 1)
  assert.equal(await todayGroup.getByText('工资', { exact: true }).count(), 0)

  await detailsPanel.getByRole('button', { name: '全部', exact: true }).click()
  await detailsPanel.getByRole('button', { name: '工资', exact: true }).click()
  await detailsPanel.waitForFunction(() => document.querySelector('[data-ledger-view="details"] [data-subtotal="expense"]')?.textContent === '支出 ¥0.00')
  assert.equal(await todayGroup.locator('[data-subtotal="income"]').textContent(), '收入 ¥100.00')
  assert.equal(await todayGroup.locator('li[data-entry-id]').count(), 1)

  await detailsPanel.getByRole('button', { name: '全部', exact: true }).click()
  await detailsPanel.getByRole('button', { name: '上一月' }).click()
  await detailsPanel.getByRole('heading', { name: '这个月的纸页还是空白' }).waitFor({ state: 'visible' })
  assert.equal(await detailsPanel.locator('[data-day]').count(), 0, 'an empty month is distinct from a load failure')
  assert.equal(await detailsPanel.getByText('没能读到本机账本。请稍后再试，或确认账本插件已启用。').count(), 0,
    'the honest empty state is not a load-error message')
  await detailsPanel.getByRole('button', { name: '下一月' }).click()
  await todayGroup.waitFor({ state: 'visible' })
  assert.equal(await todayGroup.locator('li[data-entry-id]').count(), 2)
  await monthInput.fill('2025-01')
  await detailsPanel.getByRole('heading', { name: '这个月的纸页还是空白' }).waitFor({ state: 'visible' })
  await monthInput.fill(thisMonth)
  await todayGroup.waitFor({ state: 'visible' })
  await detailsPanel.screenshot({ path: path.join(artifacts, 'ledger-details.png') })
  await persistedRoot.getByRole('tab', { name: /快记/ }).click()
  await persistedRoot.locator('[data-ledger-view="quick"]').waitFor({ state: 'visible' })

  // The business endpoint requires the live browser Peer, not a public route.
  // A new 账目 saved on 快记 is immediately visible on 明细 without a reload.
  const quickTab = persistedRoot.getByRole('tab', { name: /快记/ })
  await quickTab.click()
  const quickAfter = persistedRoot.locator('[data-ledger-view="quick"]')
  await quickAfter.waitFor({ state: 'visible' })
  const dinnerPost = entryPost()
  await quickAfter.getByLabel('金额').fill('7.25')
  await quickAfter.getByRole('button', { name: '餐饮', exact: true }).click()
  await quickAfter.getByRole('button', { name: '记一笔' }).click()
  assert.equal((await dinnerPost).status(), 201)
  await detailsTab.click()
  await detailsPanel.waitFor({ state: 'visible' })
  await todayGroup.waitFor({ state: 'visible' })
  await detailsPanel.waitForFunction(() => document.querySelector('[data-ledger-view="details"] [data-subtotal="expense"]')?.textContent === '支出 ¥45.75')
  assert.equal(await todayGroup.locator('li[data-entry-id]').count(), 3)
  assert.equal(await todayGroup.getByText('−¥7.25').count(), 1)

  // Issue 04: click an entry to edit every field; invalid edits show the Host reason.
  const lunchRow = todayGroup.locator('li[data-entry-id]').filter({ hasText: '午饭' })
  await lunchRow.locator('.ldg-recent-main').click()
  const editPanel = detailsPanel.locator('[data-edit-form]')
  await editPanel.waitFor({ state: 'visible' })
  await editPanel.getByLabel('金额').fill('12.345')
  await editPanel.getByRole('button', { name: '保存修改' }).click()
  const editAlert = editPanel.getByRole('alert')
  await editAlert.waitFor({ state: 'visible' })
  assert.match(await editAlert.textContent(), /两位小数/)
  assert.equal(await detailsPanel.locator('[data-edit-form]').count(), 1, 'invalid edit keeps the form open')
  await editPanel.getByLabel('金额').fill('42')
  await editPanel.getByRole('button', { name: '收入', exact: true }).click()
  await editPanel.getByRole('button', { name: '奖金', exact: true }).click()
  await editPanel.getByLabel('时间（不能晚于当前时刻）').fill(pastMinute)
  await editPanel.getByLabel('备注（选填）').fill('午饭改记奖金')
  const editPost = page.waitForResponse(response => response.url().includes('/api/ledger/entry/update') && response.request().method() === 'POST', { timeout: 10_000 })
  await editPanel.getByRole('button', { name: '保存修改' }).click()
  const editResponse = await editPost
  if (editResponse.status() !== 200) throw new Error(`edit failed: ${editResponse.status()} ${await editResponse.text()}`)
  const alertText = await editAlert.count() ? await editAlert.textContent() : ''
  assert.equal(alertText, '', 'valid edit shows no error')
  await detailsPanel.waitForFunction(() => document.querySelector('[data-ledger-view="details"] [data-subtotal="expense"]')?.textContent === '支出 ¥7.25')
  assert.equal(await detailsPanel.locator('[data-subtotal="income"]').textContent(), '收入 ¥142.00')
  assert.equal(await todayGroup.locator('li[data-entry-id]').count(), 3, 'edited entry keeps its identity')
  assert.equal(await todayGroup.getByText('午饭改记奖金').count(), 1)
  assert.equal(await todayGroup.getByText('+¥42.00').count(), 1)

  // Delete immediately, undo within 5 seconds, then delete again and let the bar expire.
  const editedRow = todayGroup.locator('li[data-entry-id]').filter({ hasText: '午饭改记奖金' })
  const editedId = await editedRow.getAttribute('data-entry-id')
  const deletePost = entryPost()
  await editedRow.getByRole('button', { name: '删除' }).click()
  assert.equal((await deletePost).status(), 200)
  await detailsPanel.waitForFunction(() => document.querySelector('[data-ledger-view="details"] [data-subtotal="income"]')?.textContent === '收入 ¥100.00')
  assert.equal(await todayGroup.locator(`li[data-entry-id="${editedId}"]`).count(), 0)
  const undoBar = detailsPanel.getByRole('status').filter({ hasText: '已删除一笔' })
  await undoBar.waitFor({ state: 'visible' })
  const restorePost = entryPost()
  await undoBar.getByRole('button', { name: '撤销' }).click()
  assert.equal((await restorePost).status(), 200)
  await todayGroup.locator(`li[data-entry-id="${editedId}"]`).waitFor({ state: 'visible' })
  assert.equal(await detailsPanel.locator('[data-subtotal="income"]').textContent(), '收入 ¥142.00')
  assert.equal(await todayGroup.getByText('午饭改记奖金').count(), 1)

  const secondDelete = entryPost()
  await todayGroup.locator(`li[data-entry-id="${editedId}"]`).getByRole('button', { name: '删除' }).click()
  assert.equal((await secondDelete).status(), 200)
  await undoBar.waitFor({ state: 'visible' })
  await undoBar.waitFor({ state: 'hidden', timeout: 10_000 })
  assert.equal(await todayGroup.locator(`li[data-entry-id="${editedId}"]`).count(), 0)
  await page.reload({ waitUntil: 'domcontentloaded' })
  const afterReload = page.locator('[data-ledger-root]')
  await afterReload.waitFor({ state: 'visible', timeout: 20_000 })
  await afterReload.getByRole('tab', { name: /明细/ }).click()
  await afterReload.locator('[data-ledger-view="details"] [data-day]').first().waitFor({ state: 'visible' })
  assert.equal(await afterReload.locator(`li[data-entry-id="${editedId}"]`).count(), 0,
    'expired deletion is permanent after reload')

  await quickTab.click()
  await quickAfter.waitFor({ state: 'visible' })

  // Issue 05: settings 分类管理 — rename, restyle, add in independent sets, protected 其他, delete with migration.
  const categoryAction = async (run) => {
    const responsePromise = page.waitForResponse(response =>
      response.url().endsWith('/api/ledger/category') && response.request().method() === 'POST')
    await run()
    return responsePromise
  }
  const quickAdd = async (amount, categoryName) => {
    await quickTab.click()
    await quickAfter.waitFor({ state: 'visible' })
    const saved = entryPost()
    await quickAfter.getByLabel('金额').fill(amount)
    await quickAfter.getByRole('button', { name: categoryName, exact: true }).click()
    await quickAfter.getByRole('button', { name: '记一笔' }).click()
    assert.equal((await saved).status(), 201)
  }
  await quickAdd('12.50', '交通')
  await quickAfter.getByRole('listitem').filter({ hasText: '¥12.50' }).waitFor({ state: 'visible' })

  const settingsTab = persistedRoot.getByRole('tab', { name: /设置/ })
  await settingsTab.click()
  const settingsPanel = persistedRoot.locator('[data-ledger-view="settings"]')
  await settingsPanel.waitFor({ state: 'visible' })
  await settingsPanel.getByRole('heading', { name: '分类管理' }).waitFor({ state: 'visible' })
  assert.equal(await settingsPanel.locator('[data-manage-category]').count(), 10, 'the 支出 set starts with ten built-in categories')

  // The system 「其他」 is protected: no edit or delete controls, only the 保底 badge.
  const protectedRow = settingsPanel.locator('[data-manage-category="其他"]')
  assert.equal(await protectedRow.getByText('保底', { exact: true }).count(), 1)
  assert.equal(await protectedRow.getByRole('button', { name: '编辑', exact: true }).count(), 0)
  assert.equal(await protectedRow.getByRole('button', { name: '删除', exact: true }).count(), 0)

  // Rename 交通 → 出行 and restyle it; past 账目 keep the same totals and show the new appearance.
  const transportRow = settingsPanel.locator('[data-manage-category="交通"]')
  await transportRow.getByRole('button', { name: '编辑', exact: true }).click()
  const editCategoryForm = settingsPanel.locator('[data-category-form="edit"]')
  await editCategoryForm.waitFor({ state: 'visible' })
  await editCategoryForm.getByLabel('分类名称（1–8 个字）').fill('出行')
  await editCategoryForm.locator('[data-icon="star"]').click()
  await editCategoryForm.locator('[data-color="#a17d97"]').click()
  const renamedResponse = await categoryAction(() => editCategoryForm.getByRole('button', { name: '保存分类', exact: true }).click())
  assert.equal(renamedResponse.status(), 200)
  await settingsPanel.locator('[data-manage-category="出行"]').waitFor({ state: 'visible' })
  assert.equal(await settingsPanel.locator('[data-manage-category="交通"]').count(), 0)
  assert.match(await settingsPanel.getByRole('status').filter({ hasText: '已保存分类' }).textContent(), /已保存分类「出行」/)

  // Names must be 1–8 characters and unique within the same 类型; errors come from the Host.
  const travelRow = settingsPanel.locator('[data-manage-category="出行"]')
  await travelRow.getByRole('button', { name: '编辑', exact: true }).click()
  await editCategoryForm.waitFor({ state: 'visible' })
  await editCategoryForm.getByLabel('分类名称（1–8 个字）').fill('一二三四五六七八九')
  const tooLongResponse = await categoryAction(() => editCategoryForm.getByRole('button', { name: '保存分类', exact: true }).click())
  assert.equal(tooLongResponse.status(), 400)
  await editCategoryForm.getByRole('alert').waitFor({ state: 'visible' })
  assert.match(await editCategoryForm.getByRole('alert').textContent(), /1–8 个字/)
  await editCategoryForm.getByLabel('分类名称（1–8 个字）').fill('餐饮')
  const duplicateNameResponse = await categoryAction(() => editCategoryForm.getByRole('button', { name: '保存分类', exact: true }).click())
  assert.equal(duplicateNameResponse.status(), 400)
  await editCategoryForm.getByRole('alert').filter({ hasText: '已经有「餐饮」' }).waitFor({ state: 'visible' })
  await editCategoryForm.getByRole('button', { name: '取消', exact: true }).click()
  await editCategoryForm.waitFor({ state: 'detached' })
  assert.equal(await settingsPanel.locator('[data-manage-category="出行"]').count(), 1, 'a rejected rename keeps the old name')

  // Add a custom 支出 category with chosen icon and colour.
  const openAdd = async () => {
    await settingsPanel.locator('[data-cat-add-toggle]').click()
    const form = settingsPanel.locator('[data-category-form="add"]')
    await form.waitFor({ state: 'visible' })
    return form
  }
  const addForm = await openAdd()
  await addForm.getByLabel('分类名称（1–8 个字）').fill('咖啡')
  await addForm.locator('[data-icon="gift"]').click()
  await addForm.locator('[data-color="#aa8a5d"]').click()
  const addedResponse = await categoryAction(() => addForm.getByRole('button', { name: '新增分类', exact: true }).click())
  assert.equal(addedResponse.status(), 201)
  const coffeeRow = settingsPanel.locator('[data-manage-category="咖啡"]')
  await coffeeRow.waitFor({ state: 'visible' })
  const coffeeId = await coffeeRow.getAttribute('data-category-id')
  assert.match(await settingsPanel.getByRole('status').filter({ hasText: '已新增分类' }).textContent(), /已新增分类「咖啡」/)

  // A duplicate in the same 类型 is refused by the Host and the form stays open.
  const duplicateAddForm = await openAdd()
  await duplicateAddForm.getByLabel('分类名称（1–8 个字）').fill('咖啡')
  const duplicateAddResponse = await categoryAction(() => duplicateAddForm.getByRole('button', { name: '新增分类', exact: true }).click())
  assert.equal(duplicateAddResponse.status(), 400)
  await duplicateAddForm.getByRole('alert').filter({ hasText: '已经有「咖啡」' }).waitFor({ state: 'visible' })
  await duplicateAddForm.getByRole('button', { name: '取消', exact: true }).click()

  // The same name is allowed in the independent 收入 set.
  await settingsPanel.getByRole('button', { name: '收入', exact: true }).click()
  await settingsPanel.locator('[data-category-list="income"]').waitFor({ state: 'visible' })
  assert.equal(await settingsPanel.locator('[data-manage-category="咖啡"]').count(), 0, '收入 does not contain the 支出 咖啡')
  const incomeAddForm = await openAdd()
  await incomeAddForm.getByLabel('分类名称（1–8 个字）').fill('咖啡')
  await incomeAddForm.locator('[data-icon="star"]').click()
  const incomeAddResponse = await categoryAction(() => incomeAddForm.getByRole('button', { name: '新增分类', exact: true }).click())
  assert.equal(incomeAddResponse.status(), 201)
  await settingsPanel.locator('[data-category-list="income"] [data-manage-category="咖啡"]').waitFor({ state: 'visible' })
  await settingsPanel.getByRole('button', { name: '支出', exact: true }).click()
  await settingsPanel.locator('[data-category-list="expense"]').waitFor({ state: 'visible' })

  // Record one 账目 under the custom 咖啡, then delete the category and confirm migration.
  await quickAdd('20', '咖啡')
  await quickAfter.getByRole('listitem').filter({ hasText: '−¥20.00' }).waitFor({ state: 'visible' })
  const expenseSummaryBefore = await quickAfter.locator('.ldg-summary-figure').textContent()
  assert.equal(expenseSummaryBefore, '¥39.75')
  assert.equal(await quickAfter.getByRole('listitem').filter({ hasText: '¥12.50' }).getByText('出行', { exact: true }).count(), 1,
    'the renamed category shows its new name on past 账目')
  await settingsTab.click()
  await settingsPanel.waitFor({ state: 'visible' })
  const usedCoffeeRow = settingsPanel.locator(`[data-category-id="${coffeeId}"]`)
  assert.match(await usedCoffeeRow.textContent(), /咖啡.*1 笔账目/s)
  await usedCoffeeRow.getByRole('button', { name: '删除', exact: true }).click()
  const confirmBox = settingsPanel.locator(`[data-cat-confirm="${coffeeId}"]`)
  await confirmBox.waitFor({ state: 'visible' })
  assert.match(await confirmBox.textContent(), /1 笔旧账会归到/)
  assert.match(await confirmBox.textContent(), /其他/)
  assert.match(await confirmBox.textContent(), /总数与总额不变/)
  await settingsPanel.screenshot({ path: path.join(artifacts, 'ledger-category-settings.png') })
  const deleteCategoryResponse = await categoryAction(() => confirmBox.locator('[data-cat-confirm-yes]').click())
  assert.equal(deleteCategoryResponse.status(), 200)
  await settingsPanel.locator(`[data-category-id="${coffeeId}"]`).waitFor({ state: 'detached' })
  assert.equal(await settingsPanel.locator('[data-manage-category="咖啡"]').count(), 0, 'expense 咖啡 is gone')
  assert.match(await settingsPanel.getByRole('status').filter({ hasText: '已删除' }).textContent(), /已删除「咖啡」，1 笔旧账已归到「其他」/)

  // Totals and counts survive the migration; the old 账目 now shows 「其他」.
  await quickTab.click()
  await quickAfter.waitFor({ state: 'visible' })
  assert.equal(await quickAfter.locator('.ldg-summary-figure').textContent(), '¥39.75', 'expense total unchanged after migration')
  assert.equal(await quickAfter.getByText('本月收入 ¥100.00').count(), 1, 'income total unchanged')
  assert.match(await page.locator('footer').innerText(), /已记 4 笔/, 'entry count unchanged')
  const migratedRow = quickAfter.getByRole('listitem').filter({ hasText: '−¥20.00' })
  assert.ok((await migratedRow.textContent()).startsWith('其他'), `migrated row now belongs to 其他: ${await migratedRow.textContent()}`)
  await detailsTab.click()
  await detailsPanel.waitFor({ state: 'visible' })
  await todayGroup.waitFor({ state: 'visible' })
  await detailsPanel.waitForFunction(() => document.querySelector('[data-ledger-view="details"] [data-subtotal="expense"]')?.textContent === '支出 ¥39.75')
  assert.equal(await detailsPanel.locator('[data-subtotal="income"]').textContent(), '收入 ¥100.00')
  assert.equal(await todayGroup.getByText('出行', { exact: true }).count(), 1)
  assert.equal(await detailsPanel.locator('[data-filter-kind="expense"] [data-filter-category="expense-01"]').textContent(), '出行')
  assert.equal(await detailsPanel.locator('[data-filter-kind="income"]').getByRole('button', { name: '咖啡', exact: true }).count(), 1,
    '收入 keeps its own 咖啡 category')

  // Category changes survive a reload.
  await page.reload({ waitUntil: 'domcontentloaded' })
  const categoriesAfterReload = page.locator('[data-ledger-root]')
  await categoriesAfterReload.waitFor({ state: 'visible', timeout: 20_000 })
  await categoriesAfterReload.getByRole('tabpanel').first().waitFor({ state: 'visible' })
  await categoriesAfterReload.getByRole('tab', { name: /快记/ }).click()
  const quickReloaded = categoriesAfterReload.locator('[data-ledger-view="quick"]')
  await quickReloaded.locator('.ldg-summary-figure').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelector('[data-ledger-view="quick"] .ldg-summary-figure')?.textContent === '¥39.75')
  assert.equal(await quickReloaded.locator('.ldg-summary-figure').textContent(), '¥39.75')
  await categoriesAfterReload.getByRole('tab', { name: /设置/ }).click()
  const settingsAfterReload = categoriesAfterReload.locator('[data-ledger-view="settings"]')
  await settingsAfterReload.waitFor({ state: 'visible' })
  assert.equal(await settingsAfterReload.locator('[data-manage-category="出行"]').count(), 1)
  assert.equal(await settingsAfterReload.locator('[data-manage-category="咖啡"]').count(), 0)
  await settingsAfterReload.getByRole('button', { name: '收入', exact: true }).click()
  await settingsAfterReload.locator('[data-category-list="income"] [data-manage-category="咖啡"]').waitFor({ state: 'visible' })

  // Issue 06: CSV export, complete backup, preview-then-overwrite restore and pre-overwrite snapshot.
  const hostBook = () => page.evaluate(async () => {
    const response = await fetch('/api/ledger/ledger', { credentials: 'same-origin', headers: { accept: 'application/json' } })
    return response.json()
  })
  const quickReloadedAgain = categoriesAfterReload.locator('[data-ledger-view="quick"]')
  await categoriesAfterReload.getByRole('tab', { name: /快记/ }).click()
  await quickReloadedAgain.waitFor({ state: 'visible' })
  // One more entry with a comma and quotes in its note, typed through the real quick-entry form.
  await quickReloadedAgain.getByRole('button', { name: '时间 · 备注（选填）' }).click()
  await quickReloadedAgain.getByLabel('金额').fill('1.20')
  await quickReloadedAgain.getByRole('button', { name: '餐饮', exact: true }).click()
  await quickReloadedAgain.getByLabel('备注（选填）').fill('奶茶, "半糖"')
  const notePost = entryPost()
  await quickReloadedAgain.getByRole('button', { name: '记一笔' }).click()
  assert.equal((await notePost).status(), 201)
  await page.waitForFunction(() => document.querySelector('[data-ledger-view="quick"] .ldg-summary-figure')?.textContent === '¥40.95')
  assert.match(await page.locator('footer').innerText(), /已记 5 笔/)

  await settingsTab.click()
  await settingsAfterReload.waitFor({ state: 'visible' })
  const backupSection = settingsAfterReload.locator('[data-backup-section]')
  const restoreSection = settingsAfterReload.locator('[data-restore-section]')
  const snapshotSection = settingsAfterReload.locator('[data-snapshot-section]')
  await backupSection.waitFor({ state: 'visible' })
  assert.equal(await backupSection.getByRole('heading', { name: '备份与恢复', exact: true }).count(), 1)
  assert.equal(await snapshotSection.locator('[data-snapshot-empty]').count(), 1, 'a fresh ledger has no pre-overwrite snapshot yet')

  // Export CSV through the authenticated route and inspect the real downloaded bytes.
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    backupSection.locator('[data-export="csv"]').click(),
  ])
  assert.match(csvDownload.suggestedFilename(), /^ledger-\d{4}-\d{2}-\d{2}-\d{4}\.csv$/)
  const csvPath = path.join(artifacts, 'ledger-export-sample.csv')
  await csvDownload.saveAs(csvPath)
  const csvBytes = await fs.readFile(csvPath)
  assert.deepEqual([...csvBytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'the downloaded CSV starts with real UTF-8 BOM bytes')
  const csvRows = parseCsv(csvBytes.subarray(3).toString('utf8'))
  assert.deepEqual(csvRows[0], ['日期时间', '类型', '金额（元）', '分类', '备注'])
  assert.equal(csvRows.length, 6, 'one header row plus five 账目')
  const milkTeaRow = csvRows.find(row => row[4] === '奶茶, "半糖"')
  assert.ok(milkTeaRow, 'a note with a comma and quotes survives CSV escaping')
  assert.deepEqual(milkTeaRow.slice(1), ['支出', '1.20', '餐饮', '奶茶, "半糖"'])
  assert.match(milkTeaRow[0], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  for (const row of csvRows.slice(1)) assert.match(row[2], /^\d+\.\d{2}$/, 'every amount cell is a plain two-decimal number')
  assert.equal(csvRows.slice(1).reduce((total, row) => total + Number(row[2]), 0).toFixed(2), '140.95',
    'the amount column sums to income 100.00 plus expenses 40.95')
  assert.ok(csvRows.some(row => row[1] === '收入' && row[2] === '100.00' && row[3] === '工资'))
  assert.ok(csvRows.some(row => row[1] === '支出' && row[2] === '12.50' && row[3] === '出行'))
  assert.ok(csvRows.some(row => row[1] === '支出' && row[2] === '20.00' && row[3] === '其他'))
  await backupSection.locator('[data-backup-status]').filter({ hasText: '已导出' }).waitFor({ state: 'visible' })

  // Export the complete backup and compare it field-by-field with what the Host holds.
  const exportedBook = await hostBook()
  assert.equal(exportedBook.entries.length, 5)
  const [backupDownload] = await Promise.all([
    page.waitForEvent('download'),
    backupSection.locator('[data-export="backup"]').click(),
  ])
  assert.match(backupDownload.suggestedFilename(), /^ledger-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/)
  const backupPath = path.join(artifacts, 'ledger-backup-sample.json')
  await backupDownload.saveAs(backupPath)
  const backupText = await fs.readFile(backupPath, 'utf8')
  const backupDoc = JSON.parse(backupText)
  assert.equal(backupDoc.format, 'dsh-ledger-backup')
  assert.equal(backupDoc.version, 1)
  assert.deepEqual(backupDoc.ledger.settings, { currency: 'CNY' })
  assert.deepEqual(backupDoc.ledger.entries, exportedBook.entries, 'the backup carries every 账目 field verbatim')
  assert.deepEqual(backupDoc.ledger.categories, exportedBook.categories, 'the backup carries both 分类 sets with names, icons and colours')
  assert.equal('snapshot' in backupDoc.ledger, false)

  // A wrong version is refused with the Host's clear reason, and no preview is offered.
  const restoreInput = restoreSection.locator('[data-restore-file]')
  await restoreInput.setInputFiles({
    name: 'wrong-version.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...backupDoc, version: 99 })),
  })
  const restoreError = restoreSection.locator('[data-restore-error]')
  await restoreError.waitFor({ state: 'visible' })
  assert.match(await restoreError.textContent(), /版本不兼容/)
  assert.equal(await restoreSection.locator('[data-restore-preview]').count(), 0)
  assert.equal((await hostBook()).entries.length, 5, 'a rejected file changes nothing')

  // Select the real backup: a full preview appears, nothing changes until confirmation.
  await restoreInput.setInputFiles({ name: 'ledger-backup-sample.json', mimeType: 'application/json', buffer: Buffer.from(backupText) })
  const previewBox = restoreSection.locator('[data-restore-preview]')
  await previewBox.waitFor({ state: 'visible' })
  assert.match(await previewBox.textContent(), /覆盖前确认/)
  assert.equal(await previewBox.locator('[data-preview-total="expense"]').textContent(), '支出合计 ¥40.95（4 笔）')
  assert.equal(await previewBox.locator('[data-preview-total="income"]').textContent(), '收入合计 ¥100.00（1 笔）')
  assert.equal(await previewBox.locator('[data-preview-total="entries"]').textContent(), '共 5 笔账目：支出 4 笔、收入 1 笔')
  assert.equal(await previewBox.locator('[data-preview-entries] li[data-entry-id]').count(), 5, 'the preview lists every 账目')
  assert.match(await previewBox.locator('[data-preview-entries]').innerText(), /奶茶, "半糖"/)
  assert.equal(await previewBox.locator('[data-preview-categories="expense"] [data-preview-category]').count(), 10)
  assert.equal(await previewBox.locator('[data-preview-categories="income"] [data-preview-category]').count(), 7)
  assert.equal(await previewBox.locator('[data-preview-categories="income"] [data-preview-category="咖啡"]').count(), 1)
  assert.equal(await previewBox.locator('[data-preview-categories="expense"] [data-preview-category="出行"]').count(), 1)
  assert.equal((await hostBook()).entries.length, 5, 'previewing has not overwritten anything')
  await previewBox.scrollIntoViewIfNeeded()
  await previewBox.screenshot({ path: path.join(artifacts, 'ledger-backup-preview.png') })
  await previewBox.locator('[data-restore-cancel]').click()
  await previewBox.waitFor({ state: 'detached' })
  assert.equal((await hostBook()).entries.length, 5, 'cancel leaves the ledger alone')

  // Clear the ledger by deleting all five 账目 through the real 明细 buttons.
  await categoriesAfterReload.getByRole('tab', { name: /明细/ }).click()
  const clearPanel = categoriesAfterReload.locator('[data-ledger-view="details"]')
  await clearPanel.locator('[data-day]').first().waitFor({ state: 'visible' })
  for (let remaining = 5; remaining > 0; remaining -= 1) {
    const row = clearPanel.locator('li[data-entry-id]').first()
    await row.waitFor({ state: 'visible' })
    const deleted = entryPost()
    await row.getByRole('button', { name: '删除', exact: true }).click()
    assert.equal((await deleted).status(), 200)
    await page.waitForFunction(expected => document.querySelectorAll('[data-ledger-view="details"] li[data-entry-id]').length === expected, remaining - 1)
  }
  await clearPanel.getByRole('heading', { name: '这个月的纸页还是空白' }).waitFor({ state: 'visible' })
  assert.equal((await hostBook()).entries.length, 0)
  await categoriesAfterReload.getByRole('tab', { name: /快记/ }).click()
  await quickReloadedAgain.waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelector('[data-ledger-view="quick"] .ldg-summary-figure')?.textContent === '¥0.00')
  assert.match(await page.locator('footer').innerText(), /空白账本/)

  // Delete the custom 收入「咖啡」 too, so the book before restore differs from the backup in both 账目 and 分类.
  await settingsTab.click()
  await settingsAfterReload.waitFor({ state: 'visible' })
  await settingsAfterReload.getByRole('button', { name: '收入', exact: true }).click()
  await settingsAfterReload.locator('[data-category-list="income"]').waitFor({ state: 'visible' })
  await settingsAfterReload.locator('[data-category-list="income"] [data-manage-category="咖啡"]')
    .getByRole('button', { name: '删除', exact: true }).click()
  const coffeeConfirm = settingsAfterReload.locator('[data-cat-confirm]')
  await coffeeConfirm.waitFor({ state: 'visible' })
  assert.match(await coffeeConfirm.textContent(), /还没有账目/)
  const removeIncomeCoffee = await categoryAction(() => coffeeConfirm.locator('[data-cat-confirm-yes]').click())
  assert.equal(removeIncomeCoffee.status(), 200)
  await settingsAfterReload.locator('[data-category-list="income"] [data-manage-category="咖啡"]').waitFor({ state: 'detached' })

  // A temporary entry after clearing is what the pre-overwrite snapshot must capture.
  await categoriesAfterReload.getByRole('tab', { name: /快记/ }).click()
  await quickReloadedAgain.waitFor({ state: 'visible' })
  await quickReloadedAgain.getByRole('button', { name: '时间 · 备注（选填）' }).click()
  await quickReloadedAgain.getByLabel('金额').fill('3')
  await quickReloadedAgain.getByRole('button', { name: '餐饮', exact: true }).click()
  await quickReloadedAgain.getByLabel('备注（选填）').fill('清空后临时记的')
  const tempPost = entryPost()
  await quickReloadedAgain.getByRole('button', { name: '记一笔' }).click()
  assert.equal((await tempPost).status(), 201)
  await page.waitForFunction(() => document.querySelector('[data-ledger-view="quick"] .ldg-summary-figure')?.textContent === '¥3.00')
  const beforeOverwrite = await hostBook()
  assert.equal(beforeOverwrite.entries.length, 1)
  assert.equal(beforeOverwrite.entries[0].note, '清空后临时记的')
  assert.equal(beforeOverwrite.categories.some(category => category.name === '咖啡' && category.type === 'income'), false)

  // Preview the backup again and choose 「覆盖现有账本」.
  await settingsTab.click()
  await settingsAfterReload.waitFor({ state: 'visible' })
  await restoreInput.setInputFiles({ name: 'ledger-backup-sample.json', mimeType: 'application/json', buffer: Buffer.from(backupText) })
  const previewAgain = restoreSection.locator('[data-restore-preview]')
  await previewAgain.waitFor({ state: 'visible' })
  assert.equal(await previewAgain.locator('[data-preview-total="expense"]').textContent(), '支出合计 ¥40.95（4 笔）')
  const applyPromise = page.waitForResponse(response => response.url().endsWith('/api/ledger/restore/apply') && response.request().method() === 'POST')
  await previewAgain.locator('[data-restore-confirm]').click()
  assert.equal((await applyPromise).status(), 200)
  await previewAgain.waitFor({ state: 'detached' })
  await restoreSection.locator('[data-restore-status]').waitFor({ state: 'visible' })
  assert.match(await restoreSection.locator('[data-restore-status]').textContent(), /已用备份覆盖当前账本/)
  const restoredBook = await hostBook()
  assert.deepEqual(restoredBook.entries, backupDoc.ledger.entries, '导出 → 清空 → 导入后每笔账目的金额、类型、时间、分类、备注逐字段一致')
  assert.deepEqual(restoredBook.categories, backupDoc.ledger.categories, 'both 分类 sets and their appearance come back')

  // Home, 明细 and 设置 all show the restored book immediately.
  await categoriesAfterReload.getByRole('tab', { name: /快记/ }).click()
  await quickReloadedAgain.waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelector('[data-ledger-view="quick"] .ldg-summary-figure')?.textContent === '¥40.95')
  assert.equal(await quickReloadedAgain.getByText('本月收入 ¥100.00').count(), 1)
  assert.match(await page.locator('footer').innerText(), /已记 5 笔/)
  assert.equal(await quickReloadedAgain.getByRole('listitem').filter({ hasText: '奶茶, "半糖"' }).count(), 1)
  await categoriesAfterReload.getByRole('tab', { name: /明细/ }).click()
  await clearPanel.locator('[data-day]').first().waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelector('[data-ledger-view="details"] [data-subtotal="expense"]')?.textContent === '支出 ¥40.95')
  assert.equal(await clearPanel.locator('li[data-entry-id]').count(), 5)
  assert.equal(await clearPanel.locator('[data-subtotal="income"]').textContent(), '收入 ¥100.00')
  assert.equal(await clearPanel.getByText('奶茶, "半糖"', { exact: true }).count(), 1)
  await settingsTab.click()
  await settingsAfterReload.waitFor({ state: 'visible' })
  await settingsAfterReload.getByRole('button', { name: '收入', exact: true }).click()
  await settingsAfterReload.locator('[data-category-list="income"] [data-manage-category="咖啡"]').waitFor({ state: 'visible' })
  await settingsAfterReload.getByRole('button', { name: '支出', exact: true }).click()
  await settingsAfterReload.locator('[data-category-list="expense"] [data-manage-category="出行"]').waitFor({ state: 'visible' })

  // The pre-overwrite snapshot is the 1-entry book that existed just before the overwrite.
  const snapshotInfo = snapshotSection.locator('[data-snapshot-info]')
  await snapshotInfo.waitFor({ state: 'visible' })
  assert.match(await snapshotInfo.textContent(), /保存时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}/)
  assert.equal(await snapshotInfo.locator('.ldg-snapshot-meta').nth(1).textContent(), '共 1 笔账目 · 支出 ¥3.00 · 收入 ¥0.00')
  assert.equal(await snapshotSection.locator('[data-snapshot-empty]').count(), 0)
  await snapshotSection.locator('[data-snapshot-view]').click()
  const snapshotPreview = snapshotSection.locator('[data-snapshot-preview]')
  await snapshotPreview.waitFor({ state: 'visible' })
  assert.match(await snapshotPreview.locator('[data-preview-entries]').innerText(), /清空后临时记的/)
  assert.equal(await snapshotPreview.locator('[data-preview-entries] li[data-entry-id]').count(), 1)
  assert.equal(await snapshotPreview.locator('[data-preview-categories="income"] [data-preview-category="咖啡"]').count(), 0,
    'the snapshot preserves the category set as it was before the overwrite')
  await snapshotSection.scrollIntoViewIfNeeded()
  await snapshotSection.screenshot({ path: path.join(artifacts, 'ledger-snapshot.png') })

  const snapshotViaHttp = await hostSnapshot(page)
  assert.equal(snapshotViaHttp.ok, true)
  assert.equal(snapshotViaHttp.snapshot.entryCount, 1)
  assert.equal(snapshotViaHttp.snapshot.entries[0].note, '清空后临时记的')
  assert.equal(snapshotViaHttp.snapshot.entries[0].amountCents, 300)
  assert.deepEqual(snapshotViaHttp.snapshot.categories.expense.map(category => category.id),
    beforeOverwrite.categories.filter(category => category.type === 'expense').map(category => category.id))
  assert.deepEqual(snapshotViaHttp.snapshot.categories.income.map(category => category.id),
    beforeOverwrite.categories.filter(category => category.type === 'income').map(category => category.id))

  // The restored book and its snapshot both survive a page refresh.
  await page.reload({ waitUntil: 'domcontentloaded' })
  const afterRestoreReload = page.locator('[data-ledger-root]')
  await afterRestoreReload.waitFor({ state: 'visible', timeout: 20_000 })
  await afterRestoreReload.getByRole('tab', { name: /设置/ }).click()
  const settingsAfterRestoreReload = afterRestoreReload.locator('[data-ledger-view="settings"]')
  await settingsAfterRestoreReload.waitFor({ state: 'visible' })
  await settingsAfterRestoreReload.locator('[data-snapshot-info]').waitFor({ state: 'visible' })
  assert.match(await settingsAfterRestoreReload.locator('[data-snapshot-info]').textContent(), /共 1 笔账目 · 支出 ¥3\.00/)
  assert.deepEqual((await hostBook()).entries, backupDoc.ledger.entries, 'the overwritten book is durable across a reload')

  // Manually restore the snapshot: the book becomes the 1-entry temporary book and 收入「咖啡」 stays gone.
  await settingsAfterRestoreReload.locator('[data-snapshot-restore]').click()
  const snapshotConfirmBox = settingsAfterRestoreReload.locator('[data-snapshot-confirm]')
  await snapshotConfirmBox.waitFor({ state: 'visible' })
  assert.match(await snapshotConfirmBox.textContent(), /自动保存为新的覆盖前快照/)
  const snapshotRestorePromise = page.waitForResponse(response =>
    response.url().endsWith('/api/ledger/snapshot/restore') && response.request().method() === 'POST')
  await snapshotConfirmBox.locator('[data-snapshot-confirm-yes]').click()
  assert.equal((await snapshotRestorePromise).status(), 200)
  await snapshotConfirmBox.waitFor({ state: 'detached' })
  await settingsAfterRestoreReload.locator('[data-snapshot-status]').waitFor({ state: 'visible' })
  const afterSnapshotRestore = await hostBook()
  assert.deepEqual(afterSnapshotRestore.entries, beforeOverwrite.entries, 'manual snapshot restore reproduces the pre-overwrite book exactly')
  assert.deepEqual(afterSnapshotRestore.categories, beforeOverwrite.categories)
  await settingsAfterRestoreReload.locator('[data-snapshot-info]').filter({ hasText: '共 5 笔账目' }).waitFor({ state: 'visible' })
  assert.match(await settingsAfterRestoreReload.locator('[data-snapshot-info]').textContent(),
    /共 5 笔账目 · 支出 ¥40\.95 · 收入 ¥100\.00/, 'the book replaced by the snapshot restore becomes the new snapshot')
  await afterRestoreReload.getByRole('tab', { name: /快记/ }).click()
  const quickAfterSnapshot = afterRestoreReload.locator('[data-ledger-view="quick"]')
  await quickAfterSnapshot.waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelector('[data-ledger-view="quick"] .ldg-summary-figure')?.textContent === '¥3.00')
  assert.match(await page.locator('footer').innerText(), /已记 1 笔/)
  assert.equal(await quickAfterSnapshot.getByRole('listitem').filter({ hasText: '清空后临时记的' }).count(), 1)

  // The snapshot-restored book is durable as well.
  await page.reload({ waitUntil: 'domcontentloaded' })
  const finalRoot = page.locator('[data-ledger-root]')
  await finalRoot.waitFor({ state: 'visible', timeout: 20_000 })
  const finalBook = await hostBook()
  assert.deepEqual(finalBook.entries, beforeOverwrite.entries)
  assert.deepEqual(finalBook.categories, beforeOverwrite.categories)
  const finalSnapshot = await hostSnapshot(page)
  assert.equal(finalSnapshot.ok, true)
  assert.equal(finalSnapshot.snapshot.entryCount, 5, 'the swapped-in snapshot survives a reload as well')

  // Issue 07: 统计 — separate monthly totals, category share, ranking, daily trend and month switching.
  const padDay = value => String(value).padStart(2, '0')
  const todayDay = Number(today.slice(8, 10))
  const earlierDayA = todayDay > 1 ? todayDay - 1 : todayDay
  const earlierDayB = todayDay > 2 ? todayDay - 2 : todayDay
  const earlierA = `${thisMonth}-${padDay(earlierDayA)}T09:00`
  const earlierB = `${thisMonth}-${padDay(earlierDayB)}T09:00`
  const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 15, 10, 0)
  const previousMonth = localStamp(previousDate).slice(0, 7)
  const previousStamp = `${previousMonth}-15T10:00`

  const addForStats = async ({ amount, category, type = 'expense', occurredAt }) => {
    await finalRoot.getByRole('tab', { name: /快记/ }).click()
    const panel = finalRoot.locator('[data-ledger-view="quick"]')
    await panel.waitFor({ state: 'visible' })
    await panel.getByRole('button', { name: type === 'income' ? '收入' : '支出', exact: true }).click()
    if (occurredAt) {
      const more = panel.getByRole('button', { name: '时间 · 备注（选填）', exact: true })
      if (await more.count()) await more.click()
      await panel.getByLabel('时间（不能晚于当前时刻）').fill(occurredAt)
      await panel.getByLabel('备注（选填）').fill(`统计数据 ${amount}`)
    }
    await panel.getByLabel('金额').fill(amount)
    await panel.getByRole('button', { name: category, exact: true }).click()
    const saved = entryPost()
    await panel.getByRole('button', { name: '记一笔', exact: true }).click()
    assert.equal((await saved).status(), 201)
    await page.waitForFunction(() => document.querySelector('[data-ledger-view="quick"] input[name="amount"]')?.value === '')
  }

  // The book after the snapshot swap already contains 3.00 餐饮 today; add controlled
  // past days and previous-month income through the real 快记 form.
  await addForStats({ amount: '30', category: '餐饮', occurredAt: earlierA })
  await addForStats({ amount: '20', category: '出行', occurredAt: earlierB })
  await addForStats({ amount: '100', category: '工资', type: 'income' })
  await addForStats({ amount: '200', category: '奖金', type: 'income', occurredAt: previousStamp })

  await finalRoot.getByRole('tab', { name: /统计/ }).click()
  const statsPanel = finalRoot.locator('[data-ledger-view="stats"]')
  await statsPanel.waitFor({ state: 'visible' })
  await statsPanel.locator('[data-stats-charts][data-stats-type="expense"]').waitFor({ state: 'visible' })
  assert.equal(await statsPanel.getByRole('heading', { name: '月度统计', exact: true }).count(), 1)
  assert.equal(await statsPanel.locator('[data-stats-total="expense"] .ldg-stats-total-label').textContent(), '本月支出总额')
  assert.equal(await statsPanel.locator('[data-stats-total="income"] .ldg-stats-total-label').textContent(), '本月收入合计')
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥53.00')
  assert.equal(await statsPanel.locator('[data-stats-count="expense"]').textContent(), '3 笔支出')
  assert.equal(await statsPanel.locator('[data-stats-figure="income"]').textContent(), '¥100.00')
  assert.equal(await statsPanel.locator('[data-stats-count="income"]').textContent(), '1 笔收入',
    'income is totalled separately and never added to the expense headline')

  const shareRows = await statsPanel.locator('[data-stats-share] li[data-share-category]').evaluateAll(nodes => nodes.map(node => ({
    id: node.getAttribute('data-share-category'),
    cents: Number(node.getAttribute('data-share-cents')),
    bps: Number(node.getAttribute('data-share-bps')),
    text: node.innerText,
  })))
  assert.deepEqual(shareRows.map(row => [row.id, row.cents, row.bps]), [
    ['expense-00', 3300, 6226],
    ['expense-01', 2000, 3774],
  ], 'category shares are exact integer-cent groups rounded to 0.01%')
  assert.match(shareRows[0].text, /餐饮/)
  assert.match(shareRows[0].text, /62\.26% · ¥33\.00/)
  assert.match(shareRows[1].text, /出行/)
  assert.match(shareRows[1].text, /37\.74% · ¥20\.00/)

  const rankRows = await statsPanel.locator('[data-stats-ranking] li[data-rank-category]').evaluateAll(nodes => nodes.map(node => ({
    id: node.getAttribute('data-rank-category'),
    cents: Number(node.getAttribute('data-rank-cents')),
    text: node.innerText,
  })))
  assert.deepEqual(rankRows.map(row => [row.id, row.cents]), [['expense-00', 3300], ['expense-01', 2000]],
    'ranking orders categories from highest to lowest exact amount')
  assert.match(rankRows[0].text, /餐饮[\s\S]*2 笔 · 62\.26%[\s\S]*¥33\.00/)
  assert.match(rankRows[1].text, /出行[\s\S]*1 笔 · 37\.74%[\s\S]*¥20\.00/)

  const monthLength = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const trendCells = statsPanel.locator('[data-stats-trend] [data-trend-date]')
  assert.equal(await trendCells.count(), monthLength, 'the daily trend includes every calendar day of the month')
  const expectedDaily = new Map()
  for (const [date, cents] of [[today, 300], [earlierA.slice(0, 10), 3000], [earlierB.slice(0, 10), 2000]]) {
    expectedDaily.set(date, (expectedDaily.get(date) ?? 0) + cents)
  }
  const trendData = await trendCells.evaluateAll(nodes => nodes.map(node => [
    node.getAttribute('data-trend-date'), Number(node.getAttribute('data-trend-cents')),
  ]))
  assert.equal(trendData.reduce((sum, [, cents]) => sum + cents, 0), 5300)
  for (const [date, cents] of expectedDaily) {
    assert.equal(trendData.find(([day]) => day === date)?.[1], cents, `daily total for ${date}`)
  }
  assert.equal(trendData.filter(([, cents]) => cents === 0).length, monthLength - expectedDaily.size,
    'days without expenses stay in the series as zero values')
  const maxDaily = Math.max(...expectedDaily.values())
  const peakText = await statsPanel.locator('[data-stats-peak]').textContent()
  assert.ok(peakText.includes(`¥${(maxDaily / 100).toFixed(2)}`), 'the peak day matches the hand sum for its date')
  assert.ok([...expectedDaily].some(([date, cents]) => cents === maxDaily &&
    peakText.includes(`${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`)),
  'the peak footer names a date whose daily total is that maximum')

  // Switch to income: both headline totals stay separate, while every chart shows only income.
  const incomeStatsResponse = page.waitForResponse(response => response.url().includes('/api/ledger/stats?') &&
    response.url().includes('type=income') && response.request().method() === 'GET')
  await statsPanel.locator('[data-stats-kind="income"]').click()
  assert.equal((await incomeStatsResponse).status(), 200)
  await statsPanel.locator('[data-stats-charts][data-stats-type="income"]').waitFor({ state: 'visible' })
  assert.equal(await statsPanel.getByRole('button', { name: '收入构成', exact: true }).getAttribute('aria-pressed'), 'true')
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥53.00',
    'switching the chart to income does not change the separate expense total')
  assert.equal(await statsPanel.locator('[data-stats-figure="income"]').textContent(), '¥100.00')
  assert.deepEqual(
    await statsPanel.locator('[data-stats-share] li[data-share-category]').evaluateAll(nodes => nodes.map(node =>
      [node.getAttribute('data-share-category'), node.getAttribute('data-share-cents'), node.getAttribute('data-share-bps')])),
    [['income-00', '10000', '10000']],
  )
  assert.deepEqual(
    await statsPanel.locator('[data-stats-ranking] li[data-rank-category]').evaluateAll(nodes => nodes.map(node =>
      [node.getAttribute('data-rank-category'), node.getAttribute('data-rank-cents')])),
    [['income-00', '10000']],
  )
  assert.equal(await statsPanel.locator('[data-stats-trend] [data-trend-cents]').evaluateAll(nodes =>
    nodes.reduce((sum, node) => sum + Number(node.getAttribute('data-trend-cents')), 0)), 10000)
  assert.match(await statsPanel.locator('[data-stats-share]').innerText(), /工资[\s\S]*100\.00% · ¥100\.00/)
  await statsPanel.screenshot({ path: path.join(artifacts, 'ledger-stats-income.png') })

  // Previous month while income is selected: income 200.00, expenses 0.00.
  const statsMonthInput = statsPanel.getByLabel('选择月份')
  const previousMonthResponse = page.waitForResponse(response => response.url().includes('/api/ledger/stats?') &&
    response.url().includes(`month=${previousMonth}`) && response.request().method() === 'GET')
  await statsPanel.getByRole('button', { name: '上一月' }).click()
  assert.equal((await previousMonthResponse).status(), 200)
  await statsPanel.locator('[data-stats-charts][data-stats-type="income"]').waitFor({ state: 'visible' })
  assert.equal(await statsMonthInput.inputValue(), previousMonth)
  assert.equal(await statsPanel.locator('[data-stats-total="expense"] .ldg-stats-total-label').textContent(), '当月支出总额')
  assert.equal(await statsPanel.locator('[data-stats-total="income"] .ldg-stats-total-label').textContent(), '当月收入合计')
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥0.00')
  assert.equal(await statsPanel.locator('[data-stats-count="expense"]').textContent(), '0 笔支出')
  assert.equal(await statsPanel.locator('[data-stats-figure="income"]').textContent(), '¥200.00')
  assert.equal(await statsPanel.locator('[data-stats-count="income"]').textContent(), '1 笔收入')
  assert.deepEqual(
    await statsPanel.locator('[data-stats-share] li[data-share-category]').evaluateAll(nodes => nodes.map(node =>
      [node.getAttribute('data-share-category'), node.getAttribute('data-share-cents'), node.getAttribute('data-share-bps')])),
    [['income-01', '20000', '10000']],
  )

  // The same previous month has entries but no expenses: an intentional zero state, not a chart failure.
  const zeroExpenseResponse = page.waitForResponse(response => response.url().includes('/api/ledger/stats?') &&
    response.url().includes(`month=${previousMonth}`) && response.url().includes('type=expense') &&
    response.request().method() === 'GET')
  await statsPanel.locator('[data-stats-kind="expense"]').click()
  assert.equal((await zeroExpenseResponse).status(), 200)
  const zeroExpenseState = statsPanel.locator('[data-stats-empty="type"]')
  await zeroExpenseState.waitFor({ state: 'visible' })
  assert.equal(await zeroExpenseState.getByRole('heading', { name: '这个月没有支出', exact: true }).count(), 1)
  assert.equal(await statsPanel.locator('[data-stats-charts]').count(), 0)
  assert.equal(await statsPanel.locator('[data-stats-error]').count(), 0, 'zero spending is not presented as a load fault')
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥0.00')
  assert.equal(await statsPanel.locator('[data-stats-figure="income"]').textContent(), '¥200.00')

  // A month with no entries at all gets the honest month-level empty state.
  const emptyMonth = '2025-01'
  const emptyMonthResponse = page.waitForResponse(response => response.url().includes('/api/ledger/stats?') &&
    response.url().includes(`month=${emptyMonth}`) && response.request().method() === 'GET')
  await statsMonthInput.fill(emptyMonth)
  assert.equal((await emptyMonthResponse).status(), 200)
  const emptyMonthState = statsPanel.locator('[data-stats-empty="month"]')
  await emptyMonthState.waitFor({ state: 'visible' })
  assert.equal(await emptyMonthState.getByRole('heading', { name: '还没有可供统计的账目', exact: true }).count(), 1)
  assert.equal(await statsPanel.locator('[data-stats-charts]').count(), 0)
  assert.equal(await statsPanel.locator('[data-stats-error]').count(), 0)
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥0.00')
  assert.equal(await statsPanel.locator('[data-stats-figure="income"]').textContent(), '¥0.00')

  // Return to the populated current month for the evidence screenshot.
  const backToCurrentResponse = page.waitForResponse(response => response.url().includes('/api/ledger/stats?') &&
    response.url().includes(`month=${thisMonth}`) && response.request().method() === 'GET')
  await statsMonthInput.fill(thisMonth)
  assert.equal((await backToCurrentResponse).status(), 200)
  await statsPanel.locator('[data-stats-charts][data-stats-type="expense"]').waitFor({ state: 'visible' })
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥53.00')
  await statsMonthInput.fill('2099-01')
  await page.waitForFunction(expected =>
    document.querySelector('[data-ledger-view="stats"] input[type="month"]')?.value === expected, thisMonth)
  assert.equal(await statsMonthInput.inputValue(), thisMonth, 'a typed future month snaps back instead of leaving a stale label')
  await statsMonthInput.evaluate(element => element.blur())
  await statsPanel.screenshot({ path: path.join(artifacts, 'ledger-stats.png') })

  // Rename and then delete a used category: the statistics page follows the new name,
  // moves old amounts to 其他, and keeps totals, counts and daily values unchanged.
  const statsSettings = finalRoot.locator('[data-ledger-view="settings"]')
  await finalRoot.getByRole('tab', { name: /设置/ }).click()
  await statsSettings.waitFor({ state: 'visible' })
  await statsSettings.locator('[data-manage-category="出行"]').getByRole('button', { name: '编辑', exact: true }).click()
  const statsRenameForm = statsSettings.locator('[data-category-form="edit"]')
  await statsRenameForm.waitFor({ state: 'visible' })
  await statsRenameForm.getByLabel('分类名称（1–8 个字）').fill('交通')
  const statsRenameResponse = await categoryAction(() => statsRenameForm.getByRole('button', { name: '保存分类', exact: true }).click())
  assert.equal(statsRenameResponse.status(), 200)
  await statsSettings.locator('[data-manage-category="交通"]').waitFor({ state: 'visible' })
  await finalRoot.getByRole('tab', { name: /统计/ }).click()
  const renamedShareItem = statsPanel.locator('[data-stats-share] li[data-share-category="expense-01"]')
  await renamedShareItem.filter({ hasText: '交通' }).waitFor({ state: 'visible' })
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥53.00')
  assert.equal(await renamedShareItem.getAttribute('data-share-cents'), '2000')
  assert.equal(await renamedShareItem.getAttribute('data-share-bps'), '3774')

  await finalRoot.getByRole('tab', { name: /设置/ }).click()
  await statsSettings.waitFor({ state: 'visible' })
  await statsSettings.locator('[data-manage-category="交通"]').getByRole('button', { name: '删除', exact: true }).click()
  const statsDeleteConfirm = statsSettings.locator('[data-cat-confirm]')
  await statsDeleteConfirm.waitFor({ state: 'visible' })
  const statsDeleteResponse = await categoryAction(() => statsDeleteConfirm.locator('[data-cat-confirm-yes]').click())
  assert.equal(statsDeleteResponse.status(), 200)
  await statsSettings.locator('[data-manage-category="交通"]').waitFor({ state: 'detached' })
  await finalRoot.getByRole('tab', { name: /统计/ }).click()
  const migratedShareItem = statsPanel.locator('[data-stats-share] li[data-share-category="expense-09"]')
  await migratedShareItem.filter({ hasText: '其他' }).waitFor({ state: 'visible' })
  assert.equal(await statsPanel.locator('[data-stats-share] li[data-share-category="expense-01"]').count(), 0)
  assert.equal(await statsPanel.locator('[data-stats-figure="expense"]').textContent(), '¥53.00')
  assert.equal(await statsPanel.locator('[data-stats-count="expense"]').textContent(), '3 笔支出')
  assert.equal(await migratedShareItem.getAttribute('data-share-cents'), '2000')
  assert.equal(await migratedShareItem.getAttribute('data-share-bps'), '3774')
  const migratedTrendData = await statsPanel.locator('[data-stats-trend] [data-trend-date]').evaluateAll(nodes => nodes.map(node => [
    node.getAttribute('data-trend-date'), Number(node.getAttribute('data-trend-cents')),
  ]))
  assert.deepEqual(migratedTrendData, trendData, 'renaming and deleting a category leaves every daily value unchanged')

  // Issue 08: measure five real quick-entry saves from the amount field through
  // category selection and the Host round-trip to the saved confirmation.
  await finalRoot.getByRole('tab', { name: /快记/ }).click()
  const acceptanceQuick = finalRoot.locator('[data-ledger-view="quick"]')
  await acceptanceQuick.waitFor({ state: 'visible' })
  await acceptanceQuick.getByRole('button', { name: '支出', exact: true }).click()
  const timingSamplesMs = []
  for (const amount of ['1.23', '2.34', '3.45', '4.56', '5.67']) {
    const started = performance.now()
    const quickAmount = acceptanceQuick.getByLabel('金额')
    await quickAmount.click()
    await quickAmount.pressSequentially(amount, { delay: 90 })
    await page.waitForTimeout(350)
    await acceptanceQuick.getByRole('button', { name: '餐饮', exact: true }).click()
    await page.waitForTimeout(350)
    const saved = entryPost()
    await acceptanceQuick.getByRole('button', { name: '记一笔', exact: true }).click()
    assert.equal((await saved).status(), 201)
    await page.waitForFunction(() => {
      const panel = document.querySelector('[data-ledger-view="quick"]')
      return panel?.querySelector('input[name="amount"]')?.value === ''
        && /已记下这一笔/.test(panel?.querySelector('[role="status"]')?.textContent ?? '')
    })
    timingSamplesMs.push(Math.round(performance.now() - started))
  }
  const sortedTimings = [...timingSamplesMs].sort((a, b) => a - b)
  const middle = Math.floor(sortedTimings.length / 2)
  const medianMs = sortedTimings.length % 2 === 0
    ? (sortedTimings[middle - 1] + sortedTimings[middle]) / 2
    : sortedTimings[middle]
  const timingRecord = {
    measuredAt: new Date().toISOString(),
    method: 'Real headless Chromium through Playwright with a simulated conservative human cadence: click the amount field, type digits at 90 ms/character, pause 350 ms, choose 餐饮, pause 350 ms, press 记一笔, then wait for HTTP 201 and the visible saved confirmation. The pauses are synthetic, not a human stopwatch study; elapsed time includes browser UI events and the Host round-trip.',
    samplesMs: timingSamplesMs,
    medianMs,
    thresholdMs: 5000,
    passed: medianMs <= 5000,
  }
  await fs.writeFile(
    path.join(artifacts, 'ledger-quick-entry-timing.json'),
    `${JSON.stringify(timingRecord, null, 2)}\n`,
  )
  assert.ok(medianMs <= 5_000, `median quick-entry time ${medianMs}ms must be ≤ 5s`)

  // Record the exact final book and snapshot. The restart phase runs after the
  // DSH process is stopped and started again on the same isolated DSH_HOME.
  const finalLedgerAfterAcceptance = await hostBook()
  const finalSnapshotAfterAcceptance = await hostSnapshot(page)
  assert.equal(finalSnapshotAfterAcceptance.ok, true)
  await fs.writeFile(
    path.join(artifacts, 'ledger-acceptance-final.json'),
    `${JSON.stringify({
      capturedAt: new Date().toISOString(),
      ledger: finalLedgerAfterAcceptance,
      snapshot: finalSnapshotAfterAcceptance.snapshot,
    }, null, 2)}\n`,
  )

  const anonymous = await fetch(`${origin}/api/ledger/ledger`, { headers: { Accept: 'application/json' } })
  assert.equal(anonymous.status, 401)

  assert.deepEqual(externalRequests, [], 'no request during the ledger journey leaves the local DSH origin')
  assert.deepEqual(pageErrors, [], 'no uncaught page errors')
  assert.equal(consoleErrors.filter(line => /slot entry crashed|dsh-ledger|@shediaoguodaxia\/dsh-ledger|ReferenceError|TypeError/.test(line)).length, 0,
    `no ledger-related console errors: ${consoleErrors.join('\n')}`)
})
