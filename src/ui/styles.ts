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

  /* --- actionable error states (T9) --- */

  .ghb-error-actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 12px;
  }

  .ghb-error-wait {
    margin: 0;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-token-form,
  .ghb-allow-gh,
  .ghb-repo-picker {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ghb-input,
  .ghb-select {
    flex: 1 1 180px;
    min-width: 0;
    box-sizing: border-box;
    padding: 5px 8px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 6px;
    background: var(--orca-background, #ffffff);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 12px;
  }

  .ghb-field-hint {
    flex: 1 1 100%;
    margin: 0;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-action {
    flex: none;
    padding: 5px 10px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.08);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  .ghb-action:hover {
    background: rgba(127, 127, 127, 0.16);
  }

  .ghb-action:disabled {
    cursor: default;
    opacity: 0.55;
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

  /* --- Issue dependency tree --- */
  .ghb-issue-view {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .ghb-issue-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    cursor: pointer;
    user-select: none;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-toggle-input {
    margin: 0;
    accent-color: #3f7f5a;
  }

  .ghb-tree {
    position: relative;
  }

  .ghb-tree-content {
    position: relative;
  }

  .ghb-tree-layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 6;
    overflow: visible;
  }

  .ghb-issue-group {
    position: relative;
    z-index: 5;
    border: 1px solid var(--orca-border, #e3e6ea);
    border-radius: 8px;
    margin-bottom: 12px;
    background: var(--orca-background, #ffffff);
  }

  .ghb-issue-group-head {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 8px 12px;
    background: rgba(127, 127, 127, 0.06);
    border-bottom: 1px solid var(--orca-border, #e3e6ea);
  }

  .ghb-issue-group-head.ghb-group-root {
    padding: 7px 12px 7px 12px;
    border-radius: 8px 8px 0 0;
  }

  .ghb-group-marker {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-group-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    font-weight: 600;
  }

  .ghb-group-count {
    flex: none;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-row {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 30px;
    padding: 6px 14px 6px calc(12px + var(--depth, 0) * 16px);
    border-bottom: 1px solid var(--orca-border, #e9ecef);
    cursor: pointer;
  }

  .ghb-issue-group-rows .ghb-issue-row:last-child {
    border-bottom: 0;
    border-radius: 0 0 8px 8px;
  }

  .ghb-issue-row:hover {
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-issue-row:focus-visible {
    outline: 2px solid #3c6b93;
    outline-offset: -2px;
  }

  .ghb-issue-number {
    flex: none;
    min-width: 36px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-title {
    flex: 1 1 auto;
    min-width: 60px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-issue-labels {
    flex: 0 1 auto;
    display: flex;
    gap: 3px;
    overflow: hidden;
    max-width: 32%;
  }

  .ghb-label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 16px;
    padding: 0 5px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 999px;
    font-size: 9.5px;
    font-weight: 400;
    color: var(--orca-muted-foreground, #6b7280);
    white-space: nowrap;
  }

  .ghb-label-dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }

  .ghb-label-more {
    font-size: 9.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-work-state {
    flex: none;
    padding: 0 7px;
    border: 1px solid;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 500;
    white-space: nowrap;
  }

  .ghb-state-todo {
    color: #6b7280;
    border-color: #d0d7de;
  }

  .ghb-state-in_progress {
    color: #1a7f37;
    border-color: rgba(26, 127, 55, 0.4);
    background: rgba(26, 127, 55, 0.08);
  }

  .ghb-state-in_review {
    color: #9a6700;
    border-color: rgba(191, 133, 0, 0.45);
    background: rgba(191, 133, 0, 0.1);
  }

  .ghb-state-closed {
    color: #8250df;
    border-color: rgba(130, 80, 223, 0.35);
    background: rgba(130, 80, 223, 0.08);
  }

  .ghb-issue-people {
    flex: none;
    max-width: 24%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 10.5px;
    font-weight: 400;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-progress {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 9.5px;
    font-weight: 400;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-progress-bar {
    width: 42px;
    height: 4px;
    border-radius: 3px;
    background: rgba(127, 127, 127, 0.22);
    overflow: hidden;
  }

  .ghb-progress-bar i {
    display: block;
    height: 100%;
    background: #3f7f5a;
  }

  .ghb-issue-tail {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .ghb-pr-chip {
    display: inline-flex;
    align-items: center;
    height: 17px;
    padding: 0 5px;
    border: 1px solid #e2d8ef;
    border-radius: 4px;
    background: #f2eef8;
    color: #6a538f;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 400;
    cursor: pointer;
  }

  .ghb-pr-chip.ghb-pr-merged {
    background: #f0ecf7;
  }

  .ghb-pr-chip.ghb-pr-closed {
    border-color: #e3e0d9;
    background: #f1f0ec;
    color: #8a8780;
  }

  .ghb-pr-chip:hover {
    border-color: #b9a6d6;
  }

  .ghb-cross-chip {
    display: inline-flex;
    align-items: center;
    height: 17px;
    padding: 0 5px;
    border: 1px dashed var(--orca-border, #c9c4bb);
    border-radius: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 400;
    color: var(--orca-muted-foreground, #6b7280);
    white-space: nowrap;
  }

  .ghb-issue-empty {
    padding: 14px 4px;
  }

  .ghb-issue-legend {
    margin: 0;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-edge-blocks {
    stroke: #b4573a;
    stroke-width: 1.4;
  }

  .ghb-edge-soft {
    stroke: #a7863e;
    stroke-width: 1.1;
    stroke-dasharray: 4 3;
  }

  .ghb-arrow-head {
    fill: #b4573a;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-labels,
  .ghb-issue-view[data-narrow="true"] .ghb-issue-people {
    display: none;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-row {
    padding-right: 8px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-progress .ghb-progress-bar {
    display: none;
  }

  /* --- PR dependency tree (T5) --- */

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
