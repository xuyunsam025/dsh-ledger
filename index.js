import { randomUUID } from 'node:crypto'
import { backupFilename, copyLedger, createCategory, createEntry, csvFilename, deleteCategory, deleteEntry, exportCsv as renderCsv, homeSummary, hydrateEntry, initialLedgerValue, LedgerError, ledgerSchema, MAX_BACKUP_BYTES, monthlyDetails, monthlyStats, previewBackup as previewBackupDocument, restoreBackup as restoreBackupBook, restoreEntry, restoreSnapshot as restoreSnapshotBook, serializeBackup, snapshotPreview, UNDO_WINDOW_MS, updateCategory, updateEntry } from './domain.js'

export const name = 'ledger'
export const inject = ['storageDomain', 'webServer']

const DOMAIN_NAME = 'ledger'
const ROUTE_PREFIX = '/api/ledger'
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
const MAX_JSON_BYTES = 64 * 1024

function errorResponse(cause, res) {
  if (cause instanceof LedgerError) {
    sendJson(res, cause.status, { ok: false, code: cause.code, message: cause.message })
    return true
  }
  return false
}

function jsonHandler(fn, maxBytes = MAX_JSON_BYTES, tooLargeMessage = '请求内容过大。') {
  return async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, code: 'method-not-allowed', message: '请使用 POST 提交。' })
      return
    }
    try {
      const result = await fn(await readJsonBody(req, maxBytes, tooLargeMessage))
      sendJson(res, result.status, { ok: true, ...result.payload })
    } catch (cause) {
      if (!errorResponse(cause, res)) throw cause
    }
  }
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string'

function error(status, code, message) {
  return new Response(JSON.stringify({ ok: false, code, message }), {
    status,
    headers: JSON_HEADERS,
  })
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: JSON_HEADERS,
  })
}

/** A same-origin authenticated download that is never cached and never rendered inline. */
function fileResponse(content, contentType, filename) {
  return new Response(content, {
    status: 200,
    headers: {
      'content-type': contentType,
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    },
  })
}

/** Answer a node:http handler exchange with JSON. */
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    ...JSON_HEADERS,
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** Read and parse a bounded JSON request body for a handler route. */
async function readJsonBody(req, maxBytes = MAX_JSON_BYTES, tooLargeMessage = '请求内容过大。') {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) throw new LedgerError('invalid-json', tooLargeMessage, 413)
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { throw new LedgerError('invalid-json', '请求格式不正确，请重试。') }
}

/** The Host-only storage domain declaration. */
export function ledgerDomain(now = () => new Date().toISOString()) {
  return {
    name: DOMAIN_NAME,
    version: 1,
    global: {
      initial: initialLedgerValue(now()),
      schema: ledgerSchema,
    },
    tables: {},
  }
}

/**
 * Host half: opens a schema-validated local ledger and exposes it through a
 * narrow authenticated same-origin API. Every write is durable before its
 * method resolves. Bookkeeping never enters the Session event log.
 */
export async function apply(ctx) {
  const domain = await ctx.storageDomain.open(ledgerDomain())
  ctx.effect(() => () => domain.close())

  /** Persist a restored book and return the single payload the UI and API apply. */
  const commitRestored = async (book, at) => {
    await domain.global.set(book)
    return {
      ledger: copyLedger(book),
      snapshot: snapshotPreview(book),
      summary: homeSummary(book, undefined, at),
    }
  }

  // One domain seam for all future bookkeeping callers. Read methods return
  // copies; UI code never sees the durable object itself.
  const ledger = {
    async getLedger() {
      return copyLedger(domain.global.get())
    },
    async addEntry(input, now = () => new Date()) {
      const current = domain.global.get()
      const entry = createEntry(current, input, now(), randomUUID())
      const updated = { ...current, entries: [...current.entries, entry] }
      await domain.global.set(updated)
      return {
        entry: hydrateEntry(entry, updated.categories),
        summary: homeSummary(updated, undefined, now()),
      }
    },
    async updateEntry(id, input, now = () => new Date()) {
      const updated = updateEntry(domain.global.get(), id, input, now())
      await domain.global.set(updated)
      const entry = updated.entries.find(item => item.id === id)
      return {
        entry: hydrateEntry(entry, updated.categories),
        summary: homeSummary(updated, undefined, now()),
      }
    },
    async deleteEntry(id, now = () => new Date()) {
      const result = deleteEntry(domain.global.get(), id, now())
      await domain.global.set(result.book)
      const { deletedAt, ...entry } = result.entry
      return {
        entry: hydrateEntry(entry, result.book.categories),
        token: result.token,
        expiresAt: now().getTime() + UNDO_WINDOW_MS,
        summary: homeSummary(result.book, undefined, now()),
      }
    },
    async restoreEntry(token, now = () => new Date()) {
      const result = restoreEntry(domain.global.get(), token, now())
      await domain.global.set(result.book)
      return {
        entry: hydrateEntry(result.entry, result.book.categories),
        summary: homeSummary(result.book, undefined, now()),
      }
    },
    async getSummary({ month } = {}, now = () => new Date()) {
      return homeSummary(domain.global.get(), month, now())
    },
    async getDetails({ month, categoryId } = {}, now = () => new Date()) {
      return monthlyDetails(domain.global.get(), { month, categoryId }, now())
    },
    async getStats({ month, type } = {}, now = () => new Date()) {
      return monthlyStats(domain.global.get(), { month, type }, now())
    },
    async exportCsv(now = () => new Date()) {
      // CSV is for reading in a spreadsheet, never for restoring.
      return { filename: csvFilename(now()), content: renderCsv(domain.global.get()) }
    },
    async exportBackup(now = () => new Date()) {
      const at = now()
      const content = serializeBackup(domain.global.get(), at)
      // Stay within the same `{ text }` envelope the restore routes accept, so
      // every backup this plugin downloads can also be imported again.
      if (Buffer.byteLength(JSON.stringify({ text: content }), 'utf8') > MAX_BACKUP_BYTES) {
        throw new LedgerError('backup-too-large', '账本数据过大，超过完整备份可恢复的大小上限（64 MB），无法导出完整备份。', 413)
      }
      return { filename: backupFilename(at), content }
    },
    async previewBackup(text) {
      // Validation + preview only: nothing is written until restoreBackup is called.
      return previewBackupDocument(text)
    },
    async getSnapshot() {
      return snapshotPreview(domain.global.get())
    },
    async restoreBackup(text, now = () => new Date()) {
      const at = now()
      return commitRestored(restoreBackupBook(domain.global.get(), text, at).book, at)
    },
    async restoreSnapshot(now = () => new Date()) {
      const at = now()
      return commitRestored(restoreSnapshotBook(domain.global.get(), at).book, at)
    },
    async addCategory(input) {
      const result = createCategory(domain.global.get(), input)
      await domain.global.set(result.book)
      return { ledger: copyLedger(result.book), category: { ...result.category } }
    },
    async updateCategory(id, input) {
      const result = updateCategory(domain.global.get(), id, input)
      await domain.global.set(result.book)
      return { ledger: copyLedger(result.book), category: { ...result.category } }
    },
    async deleteCategory(id) {
      const result = deleteCategory(domain.global.get(), id)
      await domain.global.set(result.book)
      return {
        ledger: copyLedger(result.book),
        category: { ...result.category },
        migratedCount: result.migratedCount,
      }
    },
  }
  ctx.provide('ledger', ledger)

  // DSH WebServer defaults this route to a live authenticated Peer and checks
  // same-origin request trust before dispatch. Disposal removes the route.
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    resource: async (request) => {
      try {
        const url = new URL(request.url, 'http://localhost')
        const { pathname } = url
        if (request.method === 'GET' && pathname === `${ROUTE_PREFIX}/ledger`) {
          return json({ ok: true, ...await ledger.getLedger() })
        }
        if (request.method === 'GET' && pathname === `${ROUTE_PREFIX}/summary`) {
          const month = url.searchParams.get('month') || undefined
          return json({ ok: true, ...await ledger.getSummary({ month }) })
        }
        if (request.method === 'GET' && pathname === `${ROUTE_PREFIX}/details`) {
          return json({ ok: true, ...await ledger.getDetails({
            month: url.searchParams.get('month') || undefined,
            categoryId: url.searchParams.get('categoryId') || undefined,
          }) })
        }
        if (request.method === 'GET' && pathname === `${ROUTE_PREFIX}/stats`) {
          return json({ ok: true, ...await ledger.getStats({
            month: url.searchParams.get('month') || undefined,
            type: url.searchParams.get('type') || undefined,
          }) })
        }
        if (request.method === 'GET' && pathname === `${ROUTE_PREFIX}/export/csv`) {
          const file = await ledger.exportCsv()
          return fileResponse(file.content, 'text/csv; charset=utf-8', file.filename)
        }
        if (request.method === 'GET' && pathname === `${ROUTE_PREFIX}/export/backup`) {
          const file = await ledger.exportBackup()
          return fileResponse(file.content, 'application/json; charset=utf-8', file.filename)
        }
        if (request.method === 'GET' && pathname === `${ROUTE_PREFIX}/snapshot`) {
          return json({ ok: true, snapshot: await ledger.getSnapshot() })
        }
        return error(404, 'not-found', '没有这个账本接口。')
      } catch (cause) {
        if (cause instanceof LedgerError) return error(cause.status, cause.code, cause.message)
        throw cause
      }
    },
  }))

  // DSH WebServer `resource` routes answer GET/HEAD only; writes go through an
  // exact `handler` route, still under the same authenticated Peer admission.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/entries`,
    handler: jsonHandler(async (body) => {
      if (isRecord(body) && body.action === 'delete') {
        return { status: 200, payload: await ledger.deleteEntry(body.id) }
      }
      if (isRecord(body) && body.action === 'restore') {
        return { status: 200, payload: await ledger.restoreEntry(body.token) }
      }
      return { status: 201, payload: await ledger.addEntry(body) }
    }),
  }))

  // Editing one existing 账目 by its stable identity. WebServer exact routes
  // match literal pathnames, so the id arrives in the POST body alongside the
  // complete edited fields; all validation happens in the Host domain service.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/entry/update`,
    handler: jsonHandler(async (body) => {
      const id = isRecord(body) && isText(body.id) ? body.id : ''
      const { id: entryId, ...patch } = isRecord(body) ? body : {}
      return { status: 200, payload: await ledger.updateEntry(id, patch) }
    }),
  }))

  // 分类管理: one exact route, one action per call. Adding a custom 分类,
  // renaming/restyling it, or deleting it and migrating its 账目 in one write.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/category`,
    handler: jsonHandler(async (body) => {
      const action = isRecord(body) ? body.action : ''
      if (action === 'add') {
        return { status: 201, payload: await ledger.addCategory(body) }
      }
      if (action === 'update') {
        return { status: 200, payload: await ledger.updateCategory(body.id, body) }
      }
      if (action === 'delete') {
        return { status: 200, payload: await ledger.deleteCategory(body.id) }
      }
      throw new LedgerError('invalid-category', '请指定分类操作：新增、修改或删除。')
    }),
  }))

  // 完整备份恢复: preview validates and describes the file without writing;
  // apply re-validates the same file text and overwrites atomically.
  /** A backup arrives as file text inside `{ text }`; reject an empty selection early. */
  const requireBackupText = (body) => {
    const text = isRecord(body) && isText(body.text) ? body.text : ''
    if (text === '') throw new LedgerError('invalid-backup', '请选择一个完整备份文件。')
    return text
  }
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/restore/preview`,
    handler: jsonHandler(async (body) => ({
      status: 200,
      payload: { preview: await ledger.previewBackup(requireBackupText(body)) },
    }), MAX_BACKUP_BYTES, '备份文件过大，无法导入。'),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/restore/apply`,
    handler: jsonHandler(async (body) => ({
      status: 200,
      payload: await ledger.restoreBackup(requireBackupText(body)),
    }), MAX_BACKUP_BYTES, '备份文件过大，无法导入。'),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: `${ROUTE_PREFIX}/snapshot/restore`,
    handler: jsonHandler(async () => ({ status: 200, payload: await ledger.restoreSnapshot() })),
  }))
}
