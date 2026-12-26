// Shared support for the real-browser acceptance phases.
import assert from 'node:assert/strict'

export function entryUrlFromLog(logText) {
  return logText.match(/^dsh web: (https?:\/\/\S+)/m)?.[1]
}

export function requireEntryUrl(logText, message) {
  const entryUrl = entryUrlFromLog(logText)
  assert.ok(entryUrl, message)
  return entryUrl
}

/** Record HTTP(S) or WebSocket requests that leave the local DSH origin. */
export function trackOffOriginRequests(page, origin) {
  const externalRequests = []
  const httpOrigin = new URL(origin).origin
  const allowed = {
    'http:': httpOrigin,
    'https:': httpOrigin,
    'ws:': httpOrigin.replace(/^http/, 'ws'),
    'wss:': httpOrigin.replace(/^http/, 'ws'),
  }
  page.on('request', request => {
    const url = new URL(request.url())
    const expected = allowed[url.protocol]
    if (expected !== undefined && url.origin !== expected) externalRequests.push(request.url())
  })
  return externalRequests
}

/** Dismiss only DSH's own first-run overlays while a test drives the ledger. */
export function watchHostOverlays(page) {
  let running = true
  const loop = (async () => {
    while (running && !page.isClosed()) {
      try {
        for (const name of ['继续', '关闭']) {
          const button = page.getByRole('button', { name, exact: true })
          if (await button.isVisible()) await button.click({ timeout: 2_000 }).catch(() => {})
        }
      } catch { /* navigation or teardown in progress */ }
      if (!running || page.isClosed()) break
      await page.waitForTimeout(250).catch(() => {})
    }
  })()
  return async () => {
    running = false
    await loop.catch(() => {})
  }
}

export function hostSnapshot(page) {
  return page.evaluate(async () => {
    const response = await fetch('/api/ledger/snapshot', {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
    })
    return response.json()
  })
}
