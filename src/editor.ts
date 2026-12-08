import { mountBoard } from './ui/board.ts'
import { BOARD_TITLE } from './ui/title.ts'

async function start(): Promise<void> {
  document.title = BOARD_TITLE
  // One handshake so Orca registers this tab; the pointer file's content is ignored and never written.
  try {
    await orca.document?.get()
  } catch {
    // The tab is already open; a failed handshake should not hide the board.
  }
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  mountBoard(root, { surface: 'editor' })
}

function boot(): void {
  void start()
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true })
} else {
  boot()
}
