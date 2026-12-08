import { mountBoard } from './ui/board.ts'

function start(): void {
  document.title = 'I wanna see the issues!'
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
