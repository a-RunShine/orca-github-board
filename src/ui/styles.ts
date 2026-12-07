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

  .ghb-switches {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .ghb-seg {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 7px;
    background: rgba(127, 127, 127, 0.07);
  }

  .ghb-seg-btn {
    padding: 2px 9px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--orca-muted-foreground, #6b7280);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    white-space: nowrap;
  }

  .ghb-seg-btn:hover {
    color: var(--orca-foreground, #1f2328);
  }

  .ghb-seg-btn[aria-pressed="true"] {
    background: rgba(127, 127, 127, 0.22);
    color: var(--orca-foreground, #1f2328);
    font-weight: 600;
  }

  .ghb-jump-notice {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin: 0 0 12px;
    padding: 8px 10px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-left: 3px solid #b4573a;
    border-radius: 8px;
    background: rgba(180, 87, 58, 0.08);
    font-size: 12px;
  }

  .ghb-notice-text {
    flex: 1;
    min-width: 0;
  }

  .ghb-notice-open,
  .ghb-notice-dismiss {
    flex: none;
    padding: 2px 9px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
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

  /* The view / layout switches stay visible in the narrow panel, on their own row. */
  .ghb-root[data-surface="panel"] .ghb-switches {
    order: 3;
    width: 100%;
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

  .ghb-pr-focus-btn {
    flex: none;
    padding: 0 7px;
    border: 1px solid rgba(74, 108, 136, 0.4);
    border-radius: 999px;
    background: rgba(74, 108, 136, 0.08);
    color: #4a6c88;
    font: inherit;
    font-size: 10.5px;
    cursor: pointer;
  }

  .ghb-pr-focus-btn:hover {
    background: rgba(74, 108, 136, 0.18);
  }

  /* --- PR focus (T6) --- */

  .ghb-pr-view .ghb-focus {
    --ghb-focus-accent: #4a6c88;
    display: flex;
    flex-direction: column;
    margin: 0 0 18px;
  }

  .ghb-pr-view .ghb-focus-crumbs {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 2px 10px;
    overflow-x: auto;
    white-space: nowrap;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-crumb {
    flex: none;
    padding: 2px 6px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-crumb:hover {
    background: rgba(127, 127, 127, 0.1);
    color: ${FOREGROUND};
  }

  .ghb-pr-view .ghb-crumb--here {
    background: rgba(74, 108, 136, 0.14);
    color: #2f5a7d;
    font-weight: 600;
  }

  .ghb-pr-view .ghb-crumb-sep {
    flex: none;
    color: #c0bcb3;
    font-size: 10px;
  }

  .ghb-pr-view .ghb-focus-reset {
    flex: none;
    margin-left: auto;
    padding: 2px 6px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--orca-muted-foreground, #6b7280);
    font: inherit;
    font-size: 10.5px;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-reset:hover {
    color: ${FOREGROUND};
    background: rgba(127, 127, 127, 0.1);
  }

  .ghb-pr-view .ghb-focus-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(240px, 1.12fr) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  .ghb-pr-view .ghb-focus-col {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .ghb-pr-view .ghb-focus-col-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 2px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--orca-muted-foreground, #6b7280);
    text-transform: uppercase;
  }

  .ghb-pr-view .ghb-focus-count {
    padding: 0 5px;
    border-radius: 999px;
    background: rgba(127, 127, 127, 0.12);
    font-size: 9px;
    letter-spacing: 0;
  }

  .ghb-pr-view .ghb-focus-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .ghb-pr-view .ghb-focus-node {
    display: block;
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid var(--orca-border, #e3e6ea);
    border-radius: 7px;
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-node:hover {
    border-color: #b9c7d5;
    background: rgba(127, 127, 127, 0.05);
  }

  .ghb-pr-view .ghb-focus-node:focus-visible {
    outline: 2px solid var(--ghb-focus-accent);
    outline-offset: -2px;
  }

  .ghb-pr-view .ghb-focus-node-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 3px;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-node-number {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .ghb-pr-view .ghb-focus-node-title {
    font-size: 12px;
    line-height: 1.35;
  }

  .ghb-pr-view .ghb-focus-node-meta {
    margin-top: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-col-empty {
    padding: 8px 2px;
    border: 1px dashed var(--orca-border, #e0ddd6);
    border-radius: 7px;
    font-size: 11px;
    color: var(--orca-muted-foreground, #b3afa6);
    text-align: center;
  }

  .ghb-pr-view .ghb-focus-center {
    padding: 13px 14px;
    border: 1px solid #9db6cb;
    border-radius: 8px;
    background: rgba(127, 127, 127, 0.04);
    box-shadow: 0 4px 16px rgba(36, 58, 78, 0.08);
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-center:focus-visible {
    outline: 2px solid var(--ghb-focus-accent);
    outline-offset: 2px;
  }

  .ghb-pr-view .ghb-focus-center-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-center-number {
    padding: 2px 6px;
    border-radius: 5px;
    background: rgba(74, 108, 136, 0.12);
    color: var(--ghb-focus-accent);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    font-weight: 600;
  }

  .ghb-pr-view .ghb-focus-center-title {
    margin: 0 0 8px;
    font-size: 15px;
    font-weight: 650;
    line-height: 1.4;
    color: ${FOREGROUND};
  }

  .ghb-pr-view .ghb-focus-center-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 9px;
    padding-top: 8px;
    border-top: 1px solid var(--orca-border, #e3e6ea);
    font-size: 10.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-branch {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
  }

  .ghb-pr-view .ghb-focus-open {
    margin-left: auto;
    color: var(--ghb-focus-accent);
    text-decoration: none;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-open:hover {
    text-decoration: underline;
  }

  .ghb-pr-view .ghb-focus-state {
    padding: 0 6px;
    border: 1px solid var(--orca-border, #d0d7de);
    border-radius: 999px;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
    white-space: nowrap;
  }

  .ghb-pr-view .ghb-focus-state[data-value="open"],
  .ghb-pr-view .ghb-focus-state[data-value="approved"] {
    color: #3f7f5a;
    border-color: rgba(63, 127, 90, 0.4);
  }

  .ghb-pr-view .ghb-focus-state[data-value="review"],
  .ghb-pr-view .ghb-focus-state[data-value="pending"] {
    color: #9a6700;
    border-color: rgba(154, 103, 0, 0.4);
  }

  .ghb-pr-view .ghb-focus-state[data-value="merged"] {
    color: var(--ghb-focus-accent);
    border-color: rgba(74, 108, 136, 0.4);
  }

  .ghb-pr-view .ghb-focus-state[data-value="closed"],
  .ghb-pr-view .ghb-focus-state[data-value="changes_requested"] {
    color: #b4573a;
    border-color: rgba(180, 87, 58, 0.4);
  }

  .ghb-pr-view .ghb-focus-state[data-value="draft"],
  .ghb-pr-view .ghb-focus-state[data-value="none"] {
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-tail {
    margin-top: 14px;
    padding-top: 10px;
    border-top: 1px solid var(--orca-border, #e3e6ea);
  }

  .ghb-pr-view .ghb-focus-tail-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 7px;
  }

  .ghb-pr-view .ghb-focus-tail-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    padding: 3px 8px;
    border: 1px solid rgba(63, 127, 90, 0.35);
    border-radius: 7px;
    background: rgba(63, 127, 90, 0.06);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    text-align: left;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-tail-chip:hover {
    background: rgba(63, 127, 90, 0.14);
  }

  .ghb-pr-view .ghb-focus-tail-number {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    color: #3f7f5a;
  }

  .ghb-pr-view .ghb-focus-tail-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-pr-view .ghb-focus-tail-kind {
    flex: none;
    font-size: 9.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-minimap {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 14px;
    padding: 8px 2px 2px;
    border-top: 1px solid var(--orca-border, #e3e6ea);
  }

  .ghb-pr-view .ghb-focus-minimap-label {
    flex: none;
    width: 66px;
    font-size: 10px;
    line-height: 1.5;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-minimap-label b {
    display: block;
    color: var(--orca-muted-foreground, #6b7280);
    font-size: 10.5px;
    font-weight: 600;
  }

  .ghb-pr-view .ghb-focus-minimap svg {
    flex: 1;
    min-width: 0;
    height: 84px;
  }

  .ghb-pr-view .ghb-focus-mm-edge {
    stroke: #cbc8c0;
    stroke-width: 1;
  }

  .ghb-pr-view .ghb-focus-mm-edge--same_issue {
    stroke: #b9a6d6;
    stroke-dasharray: 3 3;
  }

  .ghb-pr-view .ghb-focus-mm-node {
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-mm-node text {
    pointer-events: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 7px;
    fill: var(--orca-muted-foreground, #7d7a71);
  }

  .ghb-pr-view .ghb-focus-mm-dot {
    fill: transparent;
    stroke: #a9a59b;
    stroke-width: 1.2;
  }

  .ghb-pr-view .ghb-focus-mm-node:hover .ghb-focus-mm-dot {
    stroke: var(--ghb-focus-accent);
    stroke-width: 1.8;
  }

  .ghb-pr-view .ghb-focus-mm-node--here .ghb-focus-mm-dot {
    fill: ${FOREGROUND};
    stroke: ${FOREGROUND};
  }

  .ghb-pr-view .ghb-focus-mm-node--here text {
    fill: ${FOREGROUND};
    font-weight: 600;
  }

  .ghb-pr-view .ghb-focus-mm-ring {
    fill: none;
    stroke: #8aa6bd;
    stroke-width: 1.4;
    opacity: 0.9;
  }

  .ghb-pr-view .ghb-focus-empty {
    padding: 22px 6px;
    text-align: center;
  }

  .ghb-pr-view .ghb-focus-empty-title {
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-pr-view .ghb-focus-empty-text {
    margin: 0;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-picks {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 480px;
    margin: 12px auto 0;
    text-align: left;
  }

  .ghb-pr-view .ghb-focus-pick {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    border: 1px solid var(--orca-border, #e3e6ea);
    border-radius: 7px;
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-pick:hover {
    border-color: #b9c7d5;
    background: rgba(127, 127, 127, 0.05);
  }

  .ghb-pr-view .ghb-focus-pick-number {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-pr-view .ghb-focus-pick-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-pr-view .ghb-focus[data-narrow="true"] .ghb-focus-main {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  @media (max-width: 480px) {
    .ghb-pr-view .ghb-focus-main {
      grid-template-columns: 1fr;
      gap: 12px;
    }

    .ghb-pr-view .ghb-focus-center-meta {
      gap: 6px;
    }
  }

  /* --- Issue focus layout (T4) --- */

  .ghb-focus-btn {
    flex: none;
    padding: 0 6px;
    height: 18px;
    border: 1px solid rgba(60, 107, 147, 0.35);
    border-radius: 4px;
    background: rgba(60, 107, 147, 0.08);
    color: #2f5a7d;
    font: inherit;
    font-size: 9.5px;
    white-space: nowrap;
    cursor: pointer;
  }

  .ghb-focus-btn:hover {
    background: rgba(60, 107, 147, 0.18);
  }

  .ghb-issue-focus {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-bottom: 18px;
  }

  .ghb-issue-focus .ghb-focus-crumbs {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    font-size: 11px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-focus .ghb-focus-back:disabled {
    cursor: default;
    opacity: 0.45;
  }

  .ghb-issue-focus .ghb-focus-trail {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    white-space: nowrap;
  }

  .ghb-issue-focus .ghb-crumb {
    padding: 1px 6px;
    border: 1px solid transparent;
    border-radius: 5px;
    background: transparent;
    color: #5b5850;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-crumb:hover {
    background: rgba(127, 127, 127, 0.1);
    color: ${FOREGROUND};
  }

  .ghb-issue-focus .ghb-crumb.here {
    border-color: rgba(60, 107, 147, 0.3);
    background: rgba(60, 107, 147, 0.12);
    color: #2f5a7d;
    font-weight: 600;
  }

  .ghb-issue-focus .ghb-crumb-sep {
    color: #b0aca3;
    font-size: 10px;
  }

  .ghb-issue-focus .ghb-focus-exit {
    margin-left: auto;
  }

  .ghb-issue-focus .ghb-focus-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(250px, 1.12fr) minmax(0, 1fr);
    gap: 18px;
    align-items: start;
  }

  .ghb-issue-focus .ghb-focus-col {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .ghb-issue-focus .ghb-focus-col-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 2px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-focus .ghb-focus-count {
    padding: 0 5px;
    border-radius: 999px;
    background: rgba(127, 127, 127, 0.12);
    font-size: 9px;
    font-weight: 400;
    letter-spacing: 0;
  }

  .ghb-issue-focus .ghb-focus-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .ghb-issue-focus .ghb-focus-node {
    position: relative;
    padding: 7px 9px;
    border: 1px solid var(--orca-border, #e3e6ea);
    border-radius: 7px;
    background: var(--orca-background, #ffffff);
    cursor: pointer;
    transition: border-color 0.12s, box-shadow 0.12s;
  }

  .ghb-issue-focus .ghb-focus-node:hover {
    border-color: #b9c7d5;
    box-shadow: 0 2px 7px rgba(0, 0, 0, 0.06);
  }

  .ghb-issue-focus .ghb-focus-node:focus-visible {
    outline: 2px solid #3c6b93;
    outline-offset: -2px;
  }

  .ghb-issue-focus .ghb-focus-node-tag {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-bottom: 3px;
    padding-right: 38px;
    font-size: 9.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-focus .ghb-focus-num {
    padding: 0 4px;
    border-radius: 4px;
    background: rgba(60, 107, 147, 0.1);
    color: #4a6c88;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    font-weight: 600;
  }

  .ghb-issue-focus .ghb-focus-node-title {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 12px;
    line-height: 1.35;
    color: ${FOREGROUND};
  }

  .ghb-issue-focus .ghb-focus-node-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 5px;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-focus .ghb-focus-people {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-issue-focus .ghb-focus-move {
    position: absolute;
    top: 6px;
    right: 6px;
    padding: 0 5px;
    height: 18px;
    border: 1px solid rgba(60, 107, 147, 0.35);
    border-radius: 4px;
    background: rgba(60, 107, 147, 0.08);
    color: #2f5a7d;
    font: inherit;
    font-size: 9.5px;
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-focus-move:hover {
    background: rgba(60, 107, 147, 0.18);
  }

  .ghb-issue-focus .ghb-focus-empty {
    margin: 0;
    padding: 8px 2px;
    border: 1px dashed var(--orca-border, #e0ddd6);
    border-radius: 7px;
    text-align: center;
    font-size: 11px;
    color: var(--orca-muted-foreground, #9b978e);
  }

  .ghb-issue-focus .ghb-focus-card {
    padding: 13px 14px;
    border: 1px solid #9db6cb;
    border-radius: 8px;
    background: var(--orca-background, #ffffff);
    box-shadow: 0 4px 16px rgba(36, 58, 78, 0.1);
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-focus-card:focus-visible {
    outline: 2px solid #3c6b93;
    outline-offset: 2px;
  }

  .ghb-issue-focus .ghb-focus-card-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
    font-size: 10px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-focus .ghb-focus-card-title {
    margin: 0 0 7px;
    font-size: 15px;
    line-height: 1.4;
    font-weight: 650;
    color: ${FOREGROUND};
  }

  .ghb-issue-focus .ghb-focus-card-labels {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 8px;
  }

  .ghb-issue-focus .ghb-focus-card-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px;
    padding-top: 8px;
    border-top: 1px solid var(--orca-border, #f1efea);
    font-size: 10.5px;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-focus .ghb-focus-hint {
    margin: 8px 0 0;
    font-size: 9.5px;
    color: var(--orca-muted-foreground, #9b978e);
  }

  .ghb-issue-focus .ghb-focus-tail {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-top: 10px;
    border-top: 1px solid var(--orca-border, #e3e6ea);
  }

  .ghb-issue-focus .ghb-focus-tail-list {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }

  .ghb-issue-focus .ghb-focus-tail-list .ghb-focus-node {
    flex: 1 1 220px;
    min-width: 0;
  }

  .ghb-issue-focus .ghb-focus-empty-view {
    max-width: 420px;
    margin: 5vh auto 0;
    text-align: center;
  }

  .ghb-issue-focus .ghb-minimap {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 12px;
    border-top: 1px solid var(--orca-border, #e3e6ea);
    background: rgba(127, 127, 127, 0.05);
  }

  .ghb-issue-focus .ghb-minimap-label {
    flex: none;
    width: 66px;
    font-size: 10px;
    line-height: 1.5;
    color: var(--orca-muted-foreground, #9b978e);
  }

  .ghb-issue-focus .ghb-minimap-label b {
    display: block;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--orca-muted-foreground, #6b7280);
  }

  .ghb-issue-focus .ghb-minimap-svg {
    flex: 1;
    min-width: 0;
    height: 92px;
  }

  .ghb-issue-focus .ghb-mm-edge {
    fill: none;
    stroke: rgba(127, 127, 127, 0.35);
    stroke-width: 1;
  }

  .ghb-issue-focus .ghb-mm-edge--blocks {
    stroke: rgba(180, 87, 58, 0.45);
  }

  .ghb-issue-focus .ghb-mm-node {
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-mm-node circle {
    fill: var(--orca-background, #ffffff);
    stroke: #a9a59b;
    stroke-width: 1.2;
  }

  .ghb-issue-focus .ghb-mm-node:hover circle {
    stroke: #3c6b93;
    stroke-width: 1.8;
  }

  .ghb-issue-focus .ghb-mm-node text {
    fill: var(--orca-muted-foreground, #7d7a71);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 5.6px;
    pointer-events: none;
  }

  .ghb-issue-focus .ghb-mm-node.focus circle {
    fill: var(--orca-foreground, #2b2a24);
    stroke: var(--orca-foreground, #2b2a24);
  }

  .ghb-issue-focus .ghb-mm-node.focus text {
    fill: var(--orca-background, #ffffff);
  }

  .ghb-issue-focus .ghb-mm-node .ghb-mm-ring {
    fill: none;
    stroke: #8aa6bd;
    stroke-width: 1.4;
    opacity: 0.9;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-focus-main {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-focus-col[data-side="up"] {
    order: 1;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-focus-col[data-side="center"] {
    order: 2;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-focus-col[data-side="down"] {
    order: 3;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-focus-tail-list {
    flex-direction: column;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-focus-card-labels,
  .ghb-issue-focus[data-narrow="true"] .ghb-focus-people {
    display: none;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-minimap-label {
    width: 54px;
    font-size: 9px;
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
