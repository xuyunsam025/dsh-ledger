// Domain value and validation vocabulary. No DSH or UI imports belong here.
import { randomUUID } from 'node:crypto'

/** The two independent category collections, in display order. */
export const CATEGORY_KINDS = ['expense', 'income']

/** Built-in suggestions. Every ledger starts with these and zero 账目. */
export const BUILT_IN_CATEGORIES = [
  { type: 'expense', name: '餐饮', icon: 'bowl', color: '#b97453' },
  { type: 'expense', name: '交通', icon: 'bus', color: '#728b95' },
  { type: 'expense', name: '购物', icon: 'bag', color: '#ae786e' },
  { type: 'expense', name: '日用', icon: 'soap', color: '#7d9273' },
  { type: 'expense', name: '居住', icon: 'home', color: '#94806e' },
  { type: 'expense', name: '娱乐', icon: 'play', color: '#a17d97' },
  { type: 'expense', name: '医疗', icon: 'cross', color: '#bb736f' },
  { type: 'expense', name: '学习', icon: 'book', color: '#69858e' },
  { type: 'expense', name: '人情', icon: 'gift', color: '#b67e65' },
  { type: 'expense', name: '其他', icon: 'more', color: '#8c8378' },
  { type: 'income', name: '工资', icon: 'briefcase', color: '#728c72' },
  { type: 'income', name: '奖金', icon: 'star', color: '#aa8a5d' },
  { type: 'income', name: '兼职', icon: 'pen', color: '#748a9b' },
  { type: 'income', name: '红包', icon: 'gift', color: '#b57565' },
  { type: 'income', name: '理财', icon: 'leaf', color: '#778c73' },
  { type: 'income', name: '其他', icon: 'more', color: '#8c8378' },
]

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string'
const isKind = value => value === 'expense' || value === 'income'
/** Display names for the two types, shared by CSV export and validation messages. */
const KIND_LABELS = { expense: '支出', income: '收入' }

/** Single-entry ceiling: 9,999,999.99 元. All arithmetic is integer cents. */
export const MAX_AMOUNT_CENTS = 999999999

/** How long a deleted 账目 can be restored, in milliseconds (~5 seconds). */
export const UNDO_WINDOW_MS = 5_000

/** Short-lived, non-persisted pending deletion: a single-use, expiring undo window. */
export const UNDO_SCOPE_VERSION = 1

/** A domain rejection with a reason safe to show to the bookkeeper. */
export class LedgerError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'LedgerError'
    this.code = code
    this.status = status
  }
}

/** Parse a yuan amount into integer cents; reject anything ambiguous or out of range. */
export function parseAmountToCents(input) {
  const raw = typeof input === 'number' && Number.isFinite(input) ? String(input) : isText(input) ? input.trim() : ''
  if (raw.length === 0) throw new LedgerError('amount-required', '请输入金额。')
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new LedgerError('invalid-amount', '金额必须是大于 0 的数字，最多保留两位小数。')
  }
  const [whole, fraction = ''] = raw.split('.')
  const cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2))
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new LedgerError('invalid-amount', '金额必须严格大于 0。')
  }
  if (cents > MAX_AMOUNT_CENTS) {
    throw new LedgerError('amount-too-large', '单笔金额不能超过 9,999,999.99 元。')
  }
  return cents
}

const pad = value => String(value).padStart(2, '0')

/** Format a Date as its local calendar minute, with no timezone reinterpretation. */
export function formatLocalMinute(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const MINUTE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

/**
 * True for a literal calendar minute whose date really exists, independent of
 * the reader's timezone and DST rules. Used for stored/imported values, which
 * are never reinterpreted after recording (a minute in another zone's DST gap
 * is still a legitimate recorded wall-clock minute).
 */
function isCalendarMinute(value) {
  const parts = MINUTE_PATTERN.exec(value)
  if (!parts) return false
  const [, y, m, d, hh, mm] = parts.map(Number)
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return false
  const check = new Date(Date.UTC(y, m - 1, d))
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d
}

/** True only for a minute that exists on this machine's local calendar (recording-time rule). */
function isLocalMinute(value) {
  const parts = MINUTE_PATTERN.exec(value)
  if (!parts) return false
  const [, y, m, d, hh, mm] = parts.map(Number)
  const check = new Date(0)
  check.setFullYear(y, m - 1, d)
  check.setHours(hh, mm, 0, 0)
  return check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d &&
    check.getHours() === hh && check.getMinutes() === mm
}

/** Validate a local wall-clock minute; blanks default to the supplied clock's minute. */
export function parseLocalMinute(value, now = new Date()) {
  const current = formatLocalMinute(now)
  if (value === undefined || value === null || value === '') return current
  if (!isText(value)) throw new LedgerError('invalid-time', '时间格式不正确，请使用 YYYY-MM-DDTHH:mm。')
  const trimmed = value.trim()
  if (!MINUTE_PATTERN.test(trimmed)) {
    throw new LedgerError('invalid-time', '时间格式不正确，请使用 YYYY-MM-DDTHH:mm。')
  }
  if (!isLocalMinute(trimmed)) throw new LedgerError('invalid-time', '时间不是有效的本地日历时刻。')
  if (trimmed > current) throw new LedgerError('future-time', '时间不能晚于当前时刻。')
  return trimmed
}

/** Build and validate one new 账目 against the book's categories. */
export function createEntry(book, input, now = new Date(), id = '') {
  if (!isRecord(input)) throw new LedgerError('invalid-entry', '请填写金额与分类。')
  const type = input.type === undefined || input.type === null || input.type === '' ? 'expense' : input.type
  if (!isKind(type)) throw new LedgerError('invalid-type', '类型只能是支出或收入。')
  const amountCents = parseAmountToCents(input.amount)
  const categoryId = isText(input.categoryId) ? input.categoryId.trim() : ''
  const category = book.categories.find(item => item.id === categoryId)
  if (!category) throw new LedgerError('category-required', '请选择一个分类。')
  if (category.type !== type) throw new LedgerError('category-mismatch', '所选分类不属于当前类型。')
  const occurredAt = parseLocalMinute(input.occurredAt, now)
  const note = input.note === undefined || input.note === null ? '' : input.note
  if (!isText(note)) throw new LedgerError('invalid-note', '备注必须是文字。')
  return {
    id,
    type,
    amountCents,
    categoryId,
    occurredAt,
    note: note.trim(),
  }
}

/** Replace one existing 账目 in place, validating every field with the same rules as 快记. */
export function updateEntry(book, id, input, now = new Date()) {
  const index = book.entries.findIndex(entry => entry.id === id)
  if (index < 0) throw new LedgerError('entry-not-found', '找不到这笔账目，可能已被删除。', 404)
  const current = book.entries[index]
  if (!isRecord(input)) throw new LedgerError('invalid-entry', '请填写金额与分类。')
  const merged = {
    type: input.type === undefined ? current.type : input.type,
    amount: input.amount === undefined ? input.amount : input.amount,
    categoryId: input.categoryId === undefined ? input.categoryId : input.categoryId,
    occurredAt: input.occurredAt === undefined ? current.occurredAt : input.occurredAt,
    note: input.note === undefined ? current.note : input.note,
  }
  const next = { ...createEntry(book, merged, now), id: current.id }
  const entries = [...book.entries]
  entries[index] = next
  return { ...book, entries }
}

/**
 * Remove one 账目 immediately and return an opaque, single-use undo token.
 * The deleted 账目 lives only in this short-lived token, never in the book or a
 * recycle bin; the Host consumes the token once within the undo window.
 */
export function deleteEntry(book, id, now = new Date()) {
  const index = book.entries.findIndex(entry => entry.id === id)
  if (index < 0) throw new LedgerError('entry-not-found', '找不到这笔账目，可能已被删除。', 404)
  const entry = book.entries[index]
  const payload = {
    version: UNDO_SCOPE_VERSION,
    index,
    entry,
    deletedAt: now.getTime(),
    nonce: randomUUID(),
  }
  const token = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  return { book: { ...book, entries: book.entries.filter(item => item.id !== id) }, entry, token }
}

/** Restore a 账目 from its single-use token within the undo window, at its original position. */
export function restoreEntry(book, token, now = new Date()) {
  if (!isText(token) || token.trim() === '') {
    throw new LedgerError('invalid-undo', '撤销令牌无效，无法恢复这笔账目。')
  }
  let payload
  try {
    payload = JSON.parse(Buffer.from(token.trim(), 'base64url').toString('utf8'))
  } catch {
    throw new LedgerError('invalid-undo', '撤销令牌无效，无法恢复这笔账目。')
  }
  const entry = isRecord(payload) ? payload.entry : undefined
  if (payload?.version !== UNDO_SCOPE_VERSION || !isRecord(entry) ||
      !isText(entry.id) || !isText(entry.occurredAt) ||
      !isKind(entry.type) || !Number.isSafeInteger(entry.amountCents) || entry.amountCents <= 0 ||
      !isText(entry.categoryId) || !isText(entry.note) ||
      !Number.isSafeInteger(payload.index) || payload.index < 0 ||
      !Number.isFinite(payload.deletedAt) || !isText(payload.nonce)) {
    throw new LedgerError('invalid-undo', '撤销令牌无效，无法恢复这笔账目。')
  }
  if (now.getTime() > payload.deletedAt + UNDO_WINDOW_MS) {
    throw new LedgerError('undo-expired', '撤销时间已过，这笔账目已永久删除。')
  }
  if (book.entries.some(item => item.id === entry.id)) {
    throw new LedgerError('undo-conflict', '这笔账目已经恢复过了。')
  }
  const category = book.categories.find(item => item.id === entry.categoryId)
  if (!category || category.type !== entry.type) {
    throw new LedgerError('invalid-undo', '撤销令牌无效，无法恢复这笔账目。')
  }
  const entries = [...book.entries]
  entries.splice(Math.min(payload.index, entries.length), 0, { ...entry })
  return { book: { ...book, entries }, entry: { ...entry } }
}

/** Appearance used when a stored 账目 references no current 分类. */
const FALLBACK_CATEGORY_APPEARANCE = Object.freeze({ name: '其他', icon: 'more', color: '#8c8378' })

/** Attach the category's current appearance for display without changing stored 账目. */
export function hydrateEntry(entry, categories) {
  const category = categories.find(item => item.id === entry.categoryId)
  return {
    ...entry,
    categoryName: category?.name ?? FALLBACK_CATEGORY_APPEARANCE.name,
    categoryIcon: category?.icon ?? FALLBACK_CATEGORY_APPEARANCE.icon,
    categoryColor: category?.color ?? FALLBACK_CATEGORY_APPEARANCE.color,
  }
}

/** Normalize a YYYY-MM month against the local calendar; fall back to current month. */
export function normalizeMonth(month, now = new Date()) {
  const parts = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(isText(month) ? month.trim() : '')
  return parts ? `${parts[1]}-${parts[2]}` : formatLocalMinute(now).slice(0, 7)
}

/** Require a valid YYYY-MM month when the caller supplies one; default to the current local month. */
export function requireMonth(month, now = new Date()) {
  if (month === undefined || month === null || (isText(month) && month.trim() === '')) {
    return formatLocalMinute(now).slice(0, 7)
  }
  const parts = isText(month) ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month.trim()) : null
  if (!parts) throw new LedgerError('invalid-month', '月份格式不正确，请使用 YYYY-MM。')
  return `${parts[1]}-${parts[2]}`
}

/** One month's 账目, selected by their literal local-calendar month prefix. */
function entriesInMonth(entries, month) {
  const prefix = `${month}-`
  return entries.filter(entry => entry.occurredAt.startsWith(prefix))
}

/** Sum 支出/收入 totals and counts for any set of 账目, always in integer cents. */
function tallyEntries(entries) {
  let expenseCents = 0
  let incomeCents = 0
  let expenseCount = 0
  let incomeCount = 0
  for (const entry of entries) {
    if (entry.type === 'expense') {
      expenseCents += entry.amountCents
      expenseCount += 1
    } else {
      incomeCents += entry.amountCents
      incomeCount += 1
    }
  }
  return { expenseCents, incomeCents, expenseCount, incomeCount }
}

/** Home-page summary: current-month totals plus the most recent 账目, in reverse order. */
export function homeSummary(book, month, now = new Date()) {
  const selectedMonth = normalizeMonth(month, now)
  const monthEntries = entriesInMonth(book.entries, selectedMonth)
  const { expenseCents, incomeCents, expenseCount, incomeCount } = tallyEntries(monthEntries)
  const recentEntries = [...book.entries]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id))
    .slice(0, 5)
    .map(entry => hydrateEntry(entry, book.categories))
  return {
    month: selectedMonth,
    expenseCents,
    incomeCents,
    expenseCount,
    incomeCount,
    entryCount: book.entries.length,
    recentEntries,
  }
}

/**
 * 明细 view: one month's 账目 grouped by their literal local calendar day,
 * newest day first, with separate 支出/收入 subtotals and an optional 分类 filter.
 * Totals are always derived from the included 账目, never from stored caches.
 */
export function monthlyDetails(book, { month, categoryId } = {}, now = new Date()) {
  const selectedMonth = requireMonth(month, now)
  const filterId = isText(categoryId) ? categoryId.trim() : ''
  const filterCategory = filterId ? book.categories.find(item => item.id === filterId) : undefined
  const monthEntries = entriesInMonth(book.entries, selectedMonth)
  const included = filterId ? monthEntries.filter(entry => entry.categoryId === filterId) : monthEntries

  const byDay = new Map()
  for (const entry of included) {
    const date = entry.occurredAt.slice(0, 10)
    if (!byDay.has(date)) byDay.set(date, [])
    byDay.get(date).push(entry)
  }

  let expenseCents = 0
  let incomeCents = 0
  let expenseCount = 0
  let incomeCount = 0
  const days = [...byDay.keys()].sort((a, b) => b.localeCompare(a)).map(date => {
    const items = byDay.get(date)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id))
    const day = { date, expenseCents: 0, incomeCents: 0, expenseCount: 0, incomeCount: 0, entries: [] }
    for (const entry of items) {
      if (entry.type === 'expense') {
        day.expenseCents += entry.amountCents
        day.expenseCount += 1
      } else {
        day.incomeCents += entry.amountCents
        day.incomeCount += 1
      }
      day.entries.push(hydrateEntry(entry, book.categories))
    }
    expenseCents += day.expenseCents
    incomeCents += day.incomeCents
    expenseCount += day.expenseCount
    incomeCount += day.incomeCount
    return day
  })

  return {
    month: selectedMonth,
    categoryId: filterId,
    categoryName: filterCategory?.name ?? '',
    monthEntryCount: monthEntries.length,
    expenseCents,
    incomeCents,
    expenseCount,
    incomeCount,
    entryCount: included.length,
    days,
  }
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** Calendar length of one already-validated YYYY-MM month, independent of timezone. */
function monthLength(year, month) {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return month === 2 && leap ? 29 : DAYS_IN_MONTH[month - 1]
}

/**
 * One category's share in hundredths of a percent (10000 = 100.00%).
 * Integer half-up rounding keeps every displayed percentage reproducible by hand.
 */
function shareBasisPoints(amountCents, totalCents) {
  if (totalCents <= 0) return 0
  const amount = BigInt(amountCents)
  const total = BigInt(totalCents)
  return Number((amount * 10000n + total / 2n) / total)
}

/**
 * 统计 view: one month's exact cent-level totals for 支出 and 收入 separately,
 * plus category groups, a full daily series and ranking for the selected type.
 * Everything is derived from the month's 账目 on every call; nothing is cached,
 * so renaming or deleting a category cannot change any total.
 */
export function monthlyStats(book, { month, type = 'expense' } = {}, now = new Date()) {
  const selectedMonth = requireMonth(month, now)
  if (!isKind(type)) throw new LedgerError('invalid-type', '类型只能是支出或收入。')
  const monthEntries = entriesInMonth(book.entries, selectedMonth)
  const { expenseCents, incomeCents, expenseCount, incomeCount } = tallyEntries(monthEntries)
  const selectedEntries = monthEntries.filter(entry => entry.type === type)
  const totalCents = type === 'expense' ? expenseCents : incomeCents
  const count = type === 'expense' ? expenseCount : incomeCount

  const categoryOrder = new Map(book.categories.map((category, index) => [category.id, index]))
  const grouped = new Map()
  for (const entry of selectedEntries) {
    let group = grouped.get(entry.categoryId)
    if (!group) {
      const category = book.categories.find(item => item.id === entry.categoryId)
      group = {
        categoryId: entry.categoryId,
        name: category?.name ?? FALLBACK_CATEGORY_APPEARANCE.name,
        icon: category?.icon ?? FALLBACK_CATEGORY_APPEARANCE.icon,
        color: category?.color ?? FALLBACK_CATEGORY_APPEARANCE.color,
        amountCents: 0,
        count: 0,
        order: categoryOrder.get(entry.categoryId) ?? Number.MAX_SAFE_INTEGER,
      }
      grouped.set(entry.categoryId, group)
    }
    group.amountCents += entry.amountCents
    group.count += 1
  }
  const categories = [...grouped.values()]
    .sort((a, b) => b.amountCents - a.amountCents || a.order - b.order || a.categoryId.localeCompare(b.categoryId))
    .map(({ order, ...category }) => ({
      ...category,
      shareBps: shareBasisPoints(category.amountCents, totalCents),
    }))

  const [year, monthNumber] = selectedMonth.split('-').map(Number)
  const byDay = new Map()
  for (const entry of selectedEntries) {
    const day = Number(entry.occurredAt.slice(8, 10))
    const current = byDay.get(day) ?? { amountCents: 0, count: 0 }
    current.amountCents += entry.amountCents
    current.count += 1
    byDay.set(day, current)
  }
  const daily = Array.from({ length: monthLength(year, monthNumber) }, (_, index) => {
    const day = index + 1
    const totals = byDay.get(day)
    return {
      date: `${selectedMonth}-${pad(day)}`,
      day,
      amountCents: totals?.amountCents ?? 0,
      count: totals?.count ?? 0,
    }
  })

  return {
    month: selectedMonth,
    type,
    expenseCents,
    incomeCents,
    expenseCount,
    incomeCount,
    entryCount: monthEntries.length,
    totalCents,
    count,
    categories,
    daily,
  }
}

/**
 * Validate one stored ledger. This is the `parse` contract used by the
 * installed storage domain at its durable boundary. A bad record throws;
 * a fresh medium is served its declared initial value without calling parse.
 */
export function parseLedger(raw) {
  const invalid = reason => { throw new TypeError(`Invalid ledger record: ${reason}`) }
  if (!isRecord(raw)) invalid('expected an object')
  if (raw.version !== 1) invalid('unsupported version')
  if (!isText(raw.initializedAt) || raw.initializedAt.length === 0) invalid('missing initialization time')
  if (!Array.isArray(raw.entries)) invalid('entries must be an array')
  if (!Array.isArray(raw.categories) || raw.categories.length === 0) invalid('categories must be a non-empty array')
  if (raw.snapshot !== null && raw.snapshot !== undefined) {
    if (!isRecord(raw.snapshot) || !isText(raw.snapshot.savedAt)) invalid('snapshot must carry a saved time')
    try { sanitizeBookContent(raw.snapshot) } catch (cause) { invalid(`snapshot: ${cause.message}`) }
  }
  for (const entry of raw.entries) {
    if (!isRecord(entry) || !isText(entry.id) || !isKind(entry.type)) invalid('entry identity or type')
    if (!Number.isInteger(entry.amountCents) || entry.amountCents <= 0) invalid('entry amount')
    if (!isText(entry.categoryId) || !isText(entry.occurredAt) || !isText(entry.note)) invalid('entry fields')
  }
  const ids = new Set()
  for (const category of raw.categories) {
    if (!isRecord(category) || !isText(category.id) || ids.has(category.id)) invalid('category identity')
    if (!isKind(category.type) || !isText(category.name) || !isText(category.icon)) invalid('category fields')
    if (!isText(category.color) || !/^#[0-9a-fA-F]{6}$/.test(category.color) || typeof category.system !== 'boolean') {
      invalid('category appearance')
    }
    ids.add(category.id)
  }
  return raw
}

/** A minimal Schema implementing the storage domain's parse boundary. */
export const ledgerSchema = {
  parse: parseLedger,
  safeParse(value) {
    try { return { success: true, data: parseLedger(value) } }
    catch (error) { return { success: false, error } }
  },
}

/** Fresh built-ins with identities that are stable for one book. */
export function builtInCategories() {
  const counters = { expense: 0, income: 0 }
  return BUILT_IN_CATEGORIES.map(category => ({
    ...category,
    id: `${category.type}-${String(counters[category.type]++).padStart(2, '0')}`,
    system: category.name === '其他',
  }))
}

/** Icons a 分类 may use. Kept in sync with the client's Glyph paths. */
export const CATEGORY_ICONS = [
  'bowl', 'bus', 'bag', 'soap', 'home', 'play', 'cross', 'book', 'gift', 'more',
  'briefcase', 'star', 'pen', 'leaf',
]

/** A 分类 name is 1–8 characters after trimming outer whitespace. */
export const CATEGORY_NAME_MAX = 8

function parseCategoryName(name) {
  if (!isText(name)) throw new LedgerError('invalid-category-name', '分类名称需为 1–8 个字。')
  const trimmed = name.trim()
  const length = [...trimmed].length
  if (length < 1 || length > CATEGORY_NAME_MAX) {
    throw new LedgerError('invalid-category-name', '分类名称需为 1–8 个字。')
  }
  return trimmed
}

function parseCategoryIcon(icon) {
  if (!isText(icon) || !CATEGORY_ICONS.includes(icon)) {
    throw new LedgerError('invalid-category-icon', '请选择一个可用的分类图标。')
  }
  return icon
}

function parseCategoryColor(color) {
  if (!isText(color) || !/^#[0-9a-fA-F]{6}$/.test(color)) {
    throw new LedgerError('invalid-category-color', '颜色必须是 #RRGGBB 格式。')
  }
  const normalized = color.toLowerCase()
  const channels = [1, 3, 5].map(start => parseInt(normalized.slice(start, start + 2), 16) / 255)
  const lightness = (Math.max(...channels) + Math.min(...channels)) / 2
  // The glyph sits in paper colour on this fill; keep custom colours mid-toned
  // so they stay distinguishable on the warm paper in both themes.
  if (lightness < 0.3 || lightness > 0.7) {
    throw new LedgerError('invalid-category-color', '颜色太浅或太深，请选择在纸面上清晰可辨的中等深浅颜色。')
  }
  return normalized
}

function assertUniqueCategoryName(book, type, name, excludeId = '') {
  const clash = book.categories.some(category =>
    category.type === type && category.id !== excludeId && category.name === name)
  if (clash) throw new LedgerError('category-name-taken', `「${KIND_LABELS[type]}」里已经有「${name}」了，换个名字吧。`)
}

/** The protected 其他 for one 类型, where deleted 分类' 账目 land. */
function fallbackCategory(book, type) {
  const other = book.categories.find(category => category.type === type && category.system)
  if (!other) throw new LedgerError('fallback-missing', '这个类型缺少保底分类「其他」，无法完成操作。', 500)
  return other
}

/** Look up one editable (non-system) 分类; protects the 保底「其他」 from every mutation. */
function customCategory(book, id) {
  const index = book.categories.findIndex(category => category.id === id)
  if (index < 0) throw new LedgerError('category-not-found', '找不到这个分类。', 404)
  const current = book.categories[index]
  if (current.system) {
    throw new LedgerError('category-protected', '「其他」是保底分类，不能改名、修改外观或删除。')
  }
  return { index, current }
}

/** Add one custom 分类 to either the 支出 or the 收入 collection. */
export function createCategory(book, input) {
  if (!isRecord(input)) throw new LedgerError('invalid-category', '请填写分类名称、图标与颜色。')
  if (!isKind(input.type)) throw new LedgerError('invalid-type', '类型只能是支出或收入。')
  if (input.system === true) throw new LedgerError('category-protected', '不能手动创建系统保底分类。')
  const name = parseCategoryName(input.name)
  assertUniqueCategoryName(book, input.type, name)
  const icon = parseCategoryIcon(input.icon)
  const color = parseCategoryColor(input.color)
  const category = { id: `cat-${randomUUID()}`, type: input.type, name, icon, color, system: false }
  return { book: { ...book, categories: [...book.categories, category] }, category }
}

/** Rename or restyle one custom 分类; past 账目 follow it because they store only its id. */
export function updateCategory(book, id, input) {
  const { index, current } = customCategory(book, id)
  if (!isRecord(input)) throw new LedgerError('invalid-category', '请填写分类名称、图标与颜色。')
  if (input.type !== undefined && input.type !== current.type) {
    throw new LedgerError('category-type-fixed', '分类所属类型创建后不能修改。')
  }
  if (input.system !== undefined && input.system !== false) {
    throw new LedgerError('category-protected', '不能修改分类的保底属性。')
  }
  const name = input.name === undefined ? current.name : parseCategoryName(input.name)
  assertUniqueCategoryName(book, current.type, name, id)
  const icon = input.icon === undefined ? current.icon : parseCategoryIcon(input.icon)
  const color = input.color === undefined ? current.color : parseCategoryColor(input.color)
  const category = { ...current, name, icon, color }
  const categories = [...book.categories]
  categories[index] = category
  return { book: { ...book, categories }, category }
}

/**
 * Delete one custom 分类 and move every 账目 that referenced it to the
 * protected 其他 of the same 类型 in the same durable write. Amounts, 类型,
 * 时间, 备注 and ids are untouched, so counts and totals stay identical.
 */
export function deleteCategory(book, id) {
  const { current } = customCategory(book, id)
  const other = fallbackCategory(book, current.type)
  let migratedCount = 0
  const entries = book.entries.map(entry => {
    if (entry.categoryId !== id) return entry
    migratedCount += 1
    return { ...entry, categoryId: other.id }
  })
  const categories = book.categories.filter(category => category.id !== id)
  return { book: { ...book, entries, categories }, category: current, migratedCount }
}

/** Build the durable value for a brand-new, empty ledger. */
export function initialLedgerValue(initializedAt = '') {
  return {
    version: 1,
    initializedAt,
    entries: [],
    categories: builtInCategories(),
    snapshot: null,
  }
}

/** A defensive application copy: bookkeeping metadata stays on the Host. */
export function copyLedger(book) {
  return {
    entries: book.entries.map(entry => ({ ...entry })),
    categories: book.categories.map(category => ({ ...category })),
  }
}

/** File-name friendly local timestamp, e.g. 2026-12-26-1624. */
function fileStamp(date) {
  return formatLocalMinute(date).replace('T', '-').replace(':', '')
}

/** Export file names carry the local export minute so repeated exports never clash silently. */
export function csvFilename(date = new Date()) {
  return `ledger-${fileStamp(date)}.csv`
}

/**
 * One RFC 4180 field: quote when it contains a comma, quote, CR or LF and
 * double any embedded quote. Everything else is written literally.
 */
function csvField(value) {
  const text = value ?? ''
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * Text cells that start like a spreadsheet formula get a leading apostrophe so
 * Excel/WPS keeps them as text instead of evaluating them. CSV is a reading
 * format only; the stored 分类名 and 备注 are never changed by this.
 */
function csvText(value) {
  const text = value ?? ''
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
}

/** Exact two-decimal yuan text from integer cents, with no grouping separators. */
function plainYuan(cents) {
  return `${Math.floor(cents / 100)}.${pad(cents % 100)}`
}

export const CSV_COLUMNS = ['日期时间', '类型', '金额（元）', '分类', '备注']

/**
 * 给人看的 CSV（UTF-8 带 BOM）: fixed columns in time order, literal local
 * minutes, integer-cent amounts as plain two-decimal numbers, current 分类名.
 */
export function exportCsv(book) {
  const names = new Map(book.categories.map(category => [category.id, category.name]))
  const entries = [...book.entries]
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))
  const rows = [CSV_COLUMNS.join(',')]
  for (const entry of entries) {
    rows.push([
      entry.occurredAt.replace('T', ' '),
      KIND_LABELS[entry.type],
      plainYuan(entry.amountCents),
      csvText(names.get(entry.categoryId) ?? '其他'),
      csvText(entry.note),
    ].map(csvField).join(','))
  }
  return '\uFEFF' + rows.join('\r\n') + '\r\n'
}

/** Dedicated 完整备份 format identity. Bump the version when its shape or rules change. */
export const BACKUP_FORMAT = 'dsh-ledger-backup'
export const BACKUP_VERSION = 1

/** 账本级设置: this version is single-currency CNY only. */
export const LEDGER_SETTINGS = Object.freeze({ currency: 'CNY' })

/**
 * Largest backup we can both download and send back for restore (the size of
 * the `{ text }` request envelope). Export refuses to produce anything larger,
 * so every downloaded 完整备份 stays restorable through the same plugin.
 */
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024

/** 完整备份 file name carrying the local export minute. */
export function backupFilename(date = new Date()) {
  return `ledger-backup-${fileStamp(date)}.json`
}

/**
 * Validate a plain book-shaped value (a backup's ledger or the local snapshot)
 * and return fresh, normalized copies. Only known fields survive so a malformed
 * or hand-edited file can never smuggle extra shape into the durable ledger.
 */
function sanitizeBookContent(raw) {
  const fail = reason => { throw new Error(reason) }
  if (!isRecord(raw)) fail('缺少账本内容')
  if (!Array.isArray(raw.entries)) fail('账目列表缺失或格式不正确')
  if (!Array.isArray(raw.categories) || raw.categories.length === 0) fail('分类列表缺失或格式不正确')

  const categoryIds = new Set()
  const namesByType = { expense: new Set(), income: new Set() }
  const systemByType = { expense: 0, income: 0 }
  const categories = []
  for (const item of raw.categories) {
    if (!isRecord(item)) fail('分类记录格式不正确')
    if (!isText(item.id) || item.id.length === 0 || categoryIds.has(item.id)) fail('分类标识缺失或重复')
    if (!isKind(item.type)) fail('分类类型不正确')
    let name, icon, color
    try {
      name = parseCategoryName(item.name)
      icon = parseCategoryIcon(item.icon)
      color = parseCategoryColor(item.color)
    } catch (cause) { fail(cause.message) }
    if (typeof item.system !== 'boolean') fail('分类保底标记不正确')
    if (namesByType[item.type].has(name)) {
      fail(`「${KIND_LABELS[item.type]}」里出现了重名分类`)
    }
    namesByType[item.type].add(name)
    if (item.system) {
      if (name !== '其他') fail('保底分类必须是「其他」')
      systemByType[item.type] += 1
    }
    categoryIds.add(item.id)
    categories.push({ id: item.id, type: item.type, name, icon, color, system: item.system })
  }
  for (const type of CATEGORY_KINDS) {
    if (systemByType[type] !== 1) {
      fail(`「${KIND_LABELS[type]}」必须且只能有一个保底分类「其他」`)
    }
  }

  const categoryById = new Map(categories.map(category => [category.id, category]))
  const entryIds = new Set()
  const entries = []
  for (const item of raw.entries) {
    if (!isRecord(item)) fail('账目记录格式不正确')
    if (!isText(item.id) || item.id.length === 0 || entryIds.has(item.id)) fail('账目标识缺失或重复')
    if (!isKind(item.type)) fail('账目类型不正确')
    if (!Number.isSafeInteger(item.amountCents) || item.amountCents <= 0 || item.amountCents > MAX_AMOUNT_CENTS) {
      fail('账目金额不正确')
    }
    const category = categoryById.get(item.categoryId)
    if (!category) fail('账目引用了不存在的分类')
    if (category.type !== item.type) fail('账目类型与分类不一致')
    if (!isText(item.occurredAt) || !isCalendarMinute(item.occurredAt)) fail('账目时间格式不正确')
    if (!isText(item.note)) fail('账目备注不正确')
    entryIds.add(item.id)
    entries.push({
      id: item.id, type: item.type, amountCents: item.amountCents,
      categoryId: item.categoryId, occurredAt: item.occurredAt, note: item.note,
    })
  }
  return { entries, categories }
}

/** The complete, restorable backup document: 账目 + both 分类 sets + 设置. */
export function exportBackup(book, now = new Date()) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    ledger: {
      settings: { ...LEDGER_SETTINGS },
      entries: book.entries.map(entry => ({
        id: entry.id, type: entry.type, amountCents: entry.amountCents,
        categoryId: entry.categoryId, occurredAt: entry.occurredAt, note: entry.note,
      })),
      categories: book.categories.map(category => ({
        id: category.id, type: category.type, name: category.name,
        icon: category.icon, color: category.color, system: category.system,
      })),
    },
  }
}

/** Pretty-printed backup text so the file stays human-inspectable as well as restorable. */
export function serializeBackup(book, now = new Date()) {
  return JSON.stringify(exportBackup(book, now), null, 2) + '\n'
}

/**
 * Strictly validate a 完整备份 file (text or parsed value) and return its
 * normalized book content. Format identity and version mismatch are refused
 * before any content is considered; incompatible settings are refused, never
 * silently dropped.
 */
export function parseBackup(input) {
  let value = input
  if (isText(input)) {
    try { value = JSON.parse(input) } catch {
      throw new LedgerError('invalid-backup', '备份文件无法读取：不是有效的 JSON 文件。')
    }
  }
  if (!isRecord(value) || value.format !== BACKUP_FORMAT) {
    throw new LedgerError('invalid-backup', '这不是记账本的完整备份文件（缺少正确的格式标识）。')
  }
  if (typeof value.version !== 'number' || !Number.isInteger(value.version)) {
    throw new LedgerError('invalid-backup', '备份文件缺少有效的版本号。')
  }
  if (value.version !== BACKUP_VERSION) {
    throw new LedgerError('unsupported-backup-version', `备份文件版本不兼容：当前账本支持版本 ${BACKUP_VERSION}，这个文件是版本 ${value.version}。`)
  }
  if (!isRecord(value.ledger)) throw new LedgerError('invalid-backup', '备份文件缺少账本内容。')
  const settings = value.ledger.settings
  if (!isRecord(settings) || Object.keys(settings).length !== 1 || settings.currency !== LEDGER_SETTINGS.currency) {
    throw new LedgerError('invalid-backup', '备份文件的设置与当前版本不兼容（仅支持人民币 CNY）。')
  }
  if (value.exportedAt !== undefined && !isText(value.exportedAt)) {
    throw new LedgerError('invalid-backup', '备份文件的导出时间格式不正确。')
  }
  let book
  try { book = sanitizeBookContent(value.ledger) } catch (cause) {
    throw new LedgerError('invalid-backup', `备份文件内容无效：${cause.message}。`)
  }
  return {
    exportedAt: value.exportedAt ?? '',
    settings: { currency: LEDGER_SETTINGS.currency },
    entries: book.entries,
    categories: book.categories,
  }
}

/** Summarize one book for a full preview: newest-first hydrated 账目 and both 分类 sets. */
export function describeBook(book) {
  const { expenseCents, incomeCents, expenseCount, incomeCount } = tallyEntries(book.entries)
  const entries = [...book.entries]
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id))
    .map(entry => hydrateEntry(entry, book.categories))
  const categories = {
    expense: book.categories.filter(category => category.type === 'expense').map(category => ({ ...category })),
    income: book.categories.filter(category => category.type === 'income').map(category => ({ ...category })),
  }
  return { entryCount: book.entries.length, expenseCount, incomeCount, expenseCents, incomeCents, categories, entries }
}

/** Validate a backup and describe everything that would replace the current ledger. Never mutates. */
export function previewBackup(input) {
  const backup = parseBackup(input)
  return { exportedAt: backup.exportedAt, settings: { ...backup.settings }, ...describeBook(backup) }
}

/**
 * Overwrite the current book with a backup. The replaced book becomes the one
 * and only 覆盖前快照 atomically in the same write; there is no merge.
 */
function snapshotOf(book, now) {
  return {
    savedAt: now.toISOString(),
    entries: book.entries.map(entry => ({ ...entry })),
    categories: book.categories.map(category => ({ ...category })),
  }
}

/** Overwrite the current book with a backup; the replaced book becomes the 覆盖前快照. */
export function restoreBackup(book, input, now = new Date()) {
  const backup = parseBackup(input)
  const snapshot = snapshotOf(book, now)
  return {
    book: { ...book, entries: backup.entries, categories: backup.categories, snapshot },
    snapshot,
  }
}

function snapshotContent(snapshot) {
  if (!isRecord(snapshot) || !isText(snapshot.savedAt)) {
    throw new LedgerError('invalid-snapshot', '覆盖前快照已损坏，无法读取。', 500)
  }
  try { return sanitizeBookContent(snapshot) } catch (cause) {
    throw new LedgerError('invalid-snapshot', `覆盖前快照已损坏：${cause.message}。`, 500)
  }
}

/** Describe the latest 覆盖前快照 for 设置, or null when no overwrite has happened yet. */
export function snapshotPreview(book) {
  if (!book.snapshot) return null
  return { savedAt: book.snapshot.savedAt, ...describeBook(snapshotContent(book.snapshot)) }
}

/**
 * Manually restore the 覆盖前快照. The current book is first saved as the new
 * 覆盖前快照 in the same write, so this overwrite is reversible too: the
 * current book and the snapshot trade places.
 */
export function restoreSnapshot(book, now = new Date()) {
  if (!book.snapshot) throw new LedgerError('snapshot-missing', '还没有覆盖前快照可以恢复。', 404)
  const saved = snapshotContent(book.snapshot)
  const snapshot = snapshotOf(book, now)
  return {
    book: { ...book, entries: saved.entries, categories: saved.categories, snapshot },
  }
}
