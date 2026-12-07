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

  .ghb-refresh {
    flex: none;
    padding: 3px 10px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.08);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-refresh:hover:not(:disabled) {
    background: rgba(127, 127, 127, 0.16);
  }

  .ghb-refresh:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .ghb-stale {
    margin: 0 0 14px;
    padding: 8px 10px;
    border: 1px solid rgba(191, 133, 0, 0.45);
    border-radius: 8px;
    background: rgba(191, 133, 0, 0.08);
  }

  .ghb-stale-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .ghb-stale-badge {
    flex: none;
    padding: 1px 7px;
    border-radius: 999px;
    background: rgba(191, 133, 0, 0.18);
    color: #9a6700;
    font-size: 11px;
  }

  .ghb-stale-text {
    flex: 1;
    min-width: 0;
    font-size: 12px;
  }

  .ghb-stale-time {
    margin: 4px 0 0;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-retry {
    flex: none;
    padding: 2px 10px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 6px;
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-retry:hover {
    background: rgba(127, 127, 127, 0.12);
  }

  .ghb-error .ghb-retry {
    margin-top: 8px;
  }

  .ghb-error-wait {
    margin: 6px 0 0;
    font-size: 12px;
    color: #9a6700;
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

  /* --- PR dependency tree (T5) --- */

  .ghb-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
    cursor: pointer;
    user-select: none;
  }

  .ghb-toggle input {
    margin: 0;
  }

  .ghb-pr-view {
    --ghb-stack: #7a5fa8;
    --ghb-soft: #8a93a0;
    margin: 0 0 18px;
  }

  .ghb-pr-tree {
    position: relative;
  }

  .ghb-pr-groups {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .ghb-pr-group {
    border: 1px solid var(--orca-border, #e3e6ea);
    border-radius: 8px;
    overflow: hidden;
  }

  .ghb-pr-group-head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    background: rgba(127, 127, 127, 0.06);
    border-bottom: 1px solid var(--orca-border, #e3e6ea);
  }

  .ghb-pr-group-kind {
    flex: none;
    padding: 0 6px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 999px;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-group[data-kind="stack"] .ghb-pr-group-kind {
    color: var(--ghb-stack);
    border-color: rgba(122, 95, 168, 0.45);
  }

  .ghb-pr-group-title {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-pr-group-meta {
    flex: none;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-rows {
    display: flex;
    flex-direction: column;
  }

  .ghb-pr-group[data-kind="stack"] .ghb-pr-rows {
    margin-left: 8px;
    border-left: 2px solid rgba(122, 95, 168, 0.3);
  }

  .ghb-pr-group--multi .ghb-pr-rows {
    margin-left: 8px;
    border-left: 2px dashed rgba(138, 147, 160, 0.55);
  }

  .ghb-pr-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 6px calc(8px + var(--ghb-depth, 0) * 18px);
    border-bottom: 1px solid var(--orca-border, #e3e6ea);
    cursor: pointer;
  }

  .ghb-pr-row:last-child {
    border-bottom: 0;
  }

  .ghb-pr-row:hover {
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-pr-row:focus-visible {
    outline: 2px solid var(--ghb-stack);
    outline-offset: -2px;
  }

  .ghb-pr-number {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-pr-state,
  .ghb-pr-review {
    flex: none;
    padding: 0 6px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 999px;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
    white-space: nowrap;
  }

  .ghb-pr-state[data-value="open"],
  .ghb-pr-review[data-value="approved"] {
    color: #3f7f5a;
    border-color: rgba(63, 127, 90, 0.4);
  }

  .ghb-pr-state[data-value="review"],
  .ghb-pr-review[data-value="pending"] {
    color: #9a6700;
    border-color: rgba(154, 103, 0, 0.4);
  }

  .ghb-pr-state[data-value="merged"] {
    color: var(--ghb-stack);
    border-color: rgba(122, 95, 168, 0.45);
  }

  .ghb-pr-state[data-value="closed"],
  .ghb-pr-review[data-value="changes_requested"] {
    color: #b4573a;
    border-color: rgba(180, 87, 58, 0.4);
  }

  .ghb-pr-review[data-value="none"] {
    color: var(--orca-muted-foreground, #6b7280);
    opacity: 0.8;
  }

  .ghb-pr-person {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 28%;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-avatar {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--ghb-avatar, #8a93a0);
    color: #ffffff;
    font-size: 9px;
    font-weight: 600;
  }

  .ghb-pr-person-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-pr-chips {
    flex: none;
    display: inline-flex;
    gap: 4px;
    max-width: 42%;
    overflow: hidden;
  }

  .ghb-pr-chip {
    padding: 0 6px;
    border: 1px solid rgba(63, 127, 90, 0.35);
    border-radius: 999px;
    background: rgba(63, 127, 90, 0.08);
    color: #3f7f5a;
    font: inherit;
    font-size: 10.5px;
    white-space: nowrap;
  }

  button.ghb-pr-chip {
    cursor: pointer;
  }

  button.ghb-pr-chip:hover {
    background: rgba(63, 127, 90, 0.16);
  }

  .ghb-pr-chip--cross {
    border-style: dashed;
    border-color: rgba(138, 147, 160, 0.55);
    background: transparent;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-lines {
    position: absolute;
    inset: 0;
    overflow: visible;
    pointer-events: none;
  }

  .ghb-pr-line--stack {
    stroke: var(--ghb-stack);
    stroke-width: 1.5;
  }

  .ghb-pr-line--soft {
    stroke: var(--ghb-soft);
    stroke-width: 1.2;
    stroke-dasharray: 4 3;
  }

  .ghb-pr-empty {
    max-width: 420px;
    margin: 5vh auto 0;
    text-align: center;
  }

  .ghb-pr-empty-title {
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-pr-empty-text {
    margin: 0;
    color: var(--orca-muted-foreground, #6b7280);
  }

  @media (min-width: 481px) {
    .ghb-pr-groups {
      padding-right: 22px;
    }
  }

  @media (max-width: 480px) {
    .ghb-pr-review,
    .ghb-pr-person {
      display: none;
    }

    .ghb-pr-chips {
      max-width: 48%;
    }
  }

  .ghb-root[data-surface="panel"] .ghb-pr-person {
    display: none;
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
