import { mountBoard } from './ui/board.ts'
import { BOARD_TITLE } from './ui/title.ts'

function start(): void {
  document.title = BOARD_TITLE
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  mountBoard(root, { surface: 'panel' })
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true })
} else {
  start()
}
