/** The frame itself paints no text color; every surface sets this explicitly. */
export const FOREGROUND = 'var(--orca-foreground, #1f2328)'
const BACKGROUND = 'var(--orca-background, #ffffff)'

export const STYLES = `
  html, body, #app {
    height: 100%;
    margin: 0;
  }

  html, body {
    color: ${FOREGROUND};
    background: ${BACKGROUND};
  }

  .ghb-root {
    box-sizing: border-box;
    height: 100%;
    display: flex;
    flex-direction: column;
    color: ${FOREGROUND};
    background: ${BACKGROUND};
    font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
      "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  }

  .ghb-header {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    padding: 12px 14px;
    border-bottom: 1px solid var(--orca-border, #e3e6ea);
  }

  .ghb-heading {
    min-width: 0;
    flex: 1;
  }

  .ghb-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-subtitle {
    margin: 1px 0 0;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-repo {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 2px 8px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 999px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: ${FOREGROUND};
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-badge {
    padding: 1px 7px;
    border-radius: 999px;
    border: 1px solid rgba(191, 133, 0, 0.45);
    color: #9a6700;
    background: rgba(191, 133, 0, 0.1);
    font-size: 11px;
  }

  .ghb-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 20px 16px 28px;
  }

  .ghb-placeholder {
    max-width: 440px;
    margin: 7vh auto 0;
    text-align: center;
  }

  .ghb-mark {
    width: 42px;
    height: 42px;
    margin: 0 auto 14px;
    display: grid;
    place-items: center;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 12px;
    color: var(--orca-muted-foreground, #6b7280);
    font-size: 16px;
    font-weight: 600;
  }

  .ghb-empty-title {
    margin: 0 0 6px;
    font-size: 15px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-empty-text {
    margin: 0;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-status {
    margin: 0;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-error {
    max-width: 480px;
    margin: 0 auto;
    padding: 12px 14px;
    border: 1px solid rgba(207, 34, 46, 0.35);
    border-radius: 8px;
    background: rgba(207, 34, 46, 0.06);
  }

  .ghb-error-title {
    margin: 0 0 4px;
    font-size: 14px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-error-text {
    margin: 0;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-counts {
    margin: 0 0 14px;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-section-title {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-list {
    display: flex;
    flex-direction: column;
    margin-bottom: 18px;
  }

  .ghb-row {
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    padding: 6px 4px;
    border: 0;
    border-bottom: 1px solid var(--orca-border, #e3e6ea);
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .ghb-row:hover {
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-row-number {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-row-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-row-state {
    flex: none;
    padding: 0 6px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 999px;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-row-people {
    flex: none;
    max-width: 32%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-root[data-surface="panel"] .ghb-row-people {
    display: none;
  }

  .ghb-root[data-surface="panel"] .ghb-header {
    padding: 10px 10px;
    gap: 8px;
  }

  .ghb-root[data-surface="panel"] .ghb-subtitle {
    display: none;
  }

  .ghb-root[data-surface="panel"] .ghb-body {
    padding: 16px 10px 24px;
  }
`

/** Paints the frame background/foreground and installs the inline stylesheet. */
export function installFrameStyles(doc: Document = document): () => void {
  const style = doc.createElement('style')
  style.textContent = STYLES
  doc.head.append(style)

  doc.documentElement.style.color = FOREGROUND
  doc.body.style.color = FOREGROUND
  doc.body.style.background = BACKGROUND

  return () => style.remove()
}

/** Keeps the frame's html class in step with the Orca theme. */
export function followTheme(): () => void {
  const apply = (colorScheme: 'light' | 'dark'): void => {
    const html = document.documentElement
    html.classList.remove('light', 'dark')
    html.classList.add(colorScheme)
  }
  const subscription = orca.on('theme', (payload) => apply(payload.colorScheme))
  return () => subscription.dispose()
}
