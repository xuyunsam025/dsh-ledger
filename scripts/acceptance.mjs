#!/usr/bin/env node
// Run the full ledger acceptance journey in an isolated DSH_HOME, then stop
// and restart the actual DSH Web process and verify the ledger survived.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { entryUrlFromLog } from '../tests/acceptance-helpers.mjs'

const ledgerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const installDir = process.env.DSH_INSTALL_DIR
assert.ok(installDir, 'DSH_INSTALL_DIR must point at the installed @deepseek-ai/dsh package')
const dshBin = path.join(installDir, 'lib', 'bin.js')
await fs.access(dshBin)

const artifacts = path.resolve(process.env.LEDGER_ARTIFACT_DIR || path.join(ledgerDir, 'docs', 'verification'))
await fs.mkdir(artifacts, { recursive: true })

const profileName = 'acceptance'
const tempHome = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-ledger-acceptance-'))
let activeServer

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

function waitForExit(child, timeoutMs) {
  return new Promise(resolve => {
    if (child.exitCode !== null) {
      resolve(true)
      return
    }
    let timer
    const onExit = () => {
      clearTimeout(timer)
      resolve(true)
    }
    timer = setTimeout(() => {
      child.off('exit', onExit)
      resolve(false)
    }, timeoutMs)
    child.once('exit', onExit)
  })
}

async function createProfile() {
  const profileDir = path.join(tempHome, 'profiles', profileName)
  await fs.mkdir(path.join(profileDir, 'node_modules', '@shediaoguodaxia'), { recursive: true })
  const manifest = {
    name: `dsh-profile-${profileName}`,
    private: true,
    dependencies: {
      '@shediaoguodaxia/dsh-ledger': `link:${ledgerDir.replaceAll('\\', '/')}`,
    },
    dsh: {
      profile: {
        bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@shediaoguodaxia/dsh-ledger'],
      },
    },
  }
  await fs.writeFile(path.join(profileDir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  await fs.writeFile(path.join(profileDir, 'cordis.patch.yml'), '[]\n')
  await fs.writeFile(
    path.join(profileDir, 'pnpm-workspace.yaml'),
    'packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n',
  )
  await fs.symlink(
    ledgerDir,
    path.join(profileDir, 'node_modules', '@shediaoguodaxia', 'dsh-ledger'),
    process.platform === 'win32' ? 'junction' : 'dir',
  )
}

async function waitForEntry(logPath, child) {
  const deadline = Date.now() + 90_000
  let output = ''
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      output = await fs.readFile(logPath, 'utf8').catch(() => '')
      throw new Error(`DSH exited before printing an entry URL (code ${child.exitCode}):\n${output.slice(-6000)}`)
    }
    output = await fs.readFile(logPath, 'utf8').catch(() => '')
    const entryUrl = entryUrlFromLog(output)
    if (entryUrl) return entryUrl
    await delay(150)
  }
  throw new Error(`timed out waiting for a DSH entry URL; log:\n${output.slice(-6000)}`)
}

async function startServer(stage) {
  const logPath = path.join(tempHome, `${stage}.log`)
  const fd = fsSync.openSync(logPath, 'w')
  const child = spawn(
    process.execPath,
    [dshBin, '--profile', profileName, '--no-open', '--port', '0'],
    {
      cwd: ledgerDir,
      env: { ...process.env, DSH_HOME: tempHome },
      stdio: ['ignore', fd, fd],
      windowsHide: true,
    },
  )
  fsSync.closeSync(fd)
  const server = { child, logPath }
  activeServer = server
  const entryUrl = await waitForEntry(logPath, child)
  console.log(`[acceptance] ${stage}: DSH started at ${new URL(entryUrl).origin}`)
  server.entryUrl = entryUrl
  return server
}

async function stopServer(server) {
  if (!server || server.child.exitCode !== null) return
  const { child } = server
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
  } else {
    child.kill('SIGTERM')
  }
  if (!(await waitForExit(child, 8_000))) {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
    } else {
      child.kill('SIGKILL')
    }
    await waitForExit(child, 3_000)
  }
  if (child.exitCode === null) throw new Error(`DSH test process ${child.pid} did not exit`)
  if (activeServer === server) activeServer = undefined
}

function runTest(file, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--test', '--test-isolation=none', path.join(ledgerDir, 'tests', file)],
      {
        cwd: ledgerDir,
        env: { ...process.env, ...env },
        stdio: 'inherit',
      },
    )
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`${file} failed (${signal ?? `exit ${code}`})`))
    })
  })
}

let exitCode = 0
try {
  await createProfile()
  const first = await startServer('first-run')
  await runTest('ui.spec.mjs', {
    LEDGER_VERIFY_ENTRY_LOG: first.logPath,
    LEDGER_ARTIFACT_DIR: artifacts,
  })
  await stopServer(first)

  const second = await startServer('restart')
  await runTest('restart.spec.mjs', {
    LEDGER_VERIFY_ENTRY_LOG: second.logPath,
    LEDGER_ARTIFACT_DIR: artifacts,
  })
  await stopServer(second)
  console.log('[acceptance] main E2E and real DSH restart verification passed.')
} catch (error) {
  exitCode = 1
  console.error(error)
} finally {
  if (activeServer) {
    await stopServer(activeServer).catch(error => {
      exitCode = 1
      console.error(error)
    })
  }
  if (process.env.LEDGER_KEEP_TMP === '1') console.log(`[acceptance] kept isolated DSH_HOME at ${tempHome}`)
  else await fs.rm(tempHome, { recursive: true, force: true }).catch(() => {})
}
process.exitCode = exitCode
