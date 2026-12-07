import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import type { BoardError } from './model.ts'

export type AuthResult = { ok: true; token: string } | { ok: false; error: BoardError }

/** Injection point for tests; production reads the local gh CLI. */
export type AuthDeps = { execGhToken?: () => Promise<string | null> }

const GH_TIMEOUT_MS = 10_000

/**
 * Resolves a token in the agreed order: the dedicated setting, then the encrypted
 * secret, then — only when the person allowed it — the local gh CLI.
 */
export async function resolveToken(
  orca: OrcaWorkerApi,
  deps: AuthDeps = {}
): Promise<AuthResult> {
  const fromSetting = await readSettingToken(orca)
  if (fromSetting) return { ok: true, token: fromSetting }

  const fromSecret = await readSecret(orca)
  if (fromSecret) return { ok: true, token: fromSecret }

  if (await readAllowGhToken(orca)) {
    const fromGh = await (deps.execGhToken ?? readGhToken)()
    if (fromGh) return { ok: true, token: fromGh }
  }

  return {
    ok: false,
    error: {
      code: 'no_token',
      message: '没有可用的 GitHub token。在设置里填写，或允许读取本机 gh 的 token。'
    }
  }
}

async function readSettingToken(orca: OrcaWorkerApi): Promise<string | null> {
  try {
    const value = await orca.settings.get('githubToken')
    return typeof value === 'string' && value.trim() ? value.trim() : null
  } catch {
    return null
  }
}

async function readSecret(orca: OrcaWorkerApi): Promise<string | null> {
  try {
    const value = await orca.secrets.get('githubToken')
    return typeof value === 'string' && value.trim() ? value.trim() : null
  } catch {
    return null
  }
}

async function readAllowGhToken(orca: OrcaWorkerApi): Promise<boolean> {
  try {
    return (await orca.settings.get('allowGhToken')) === true
  } catch {
    return false
  }
}

/** Runs `gh auth token`; resolves null on any failure and never logs the output. */
function readGhToken(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'gh',
      ['auth', 'token'],
      { timeout: GH_TIMEOUT_MS, windowsHide: true, maxBuffer: 64 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve(null)
          return
        }
        const token = stdout.trim()
        resolve(token || null)
      }
    )
  })
}
