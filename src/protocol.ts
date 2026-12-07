import type { BoardResult } from './worker/model.ts'

export {}

declare module 'orca' {
  interface PluginRequests {
    'board.get': {
      input: { includeClosed?: boolean; refresh?: boolean; demo?: boolean }
      output: BoardResult
    }
    'board.setDemo': { input: { on: boolean }; output: { ok: true } }
    'board.setRepoOverride': { input: { repo: string }; output: { ok: true } }
    'board.listRepos': {
      output: {
        repos: { owner: string; name: string; path: string; displayName: string }[]
      }
    }
  }
}
