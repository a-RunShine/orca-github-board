/** The frame itself paints no text color; every surface sets this explicitly. */
export const FOREGROUND = 'var(--orca-foreground, #1f2328)'
const BACKGROUND = 'var(--orca-background, #ffffff)'

export const STYLES = `
  /* The card/row padding must sit inside the width; with the default content-box
     the padded body grew 20px wider than its column and clipped the row tails. */
  *, *::before, *::after {
    box-sizing: border-box;
  }

  html, body, #app {
    height: 100%;
    margin: 0;
  }

  html, body {
    color: ${FOREGROUND};
    background: ${BACKGROUND};
  }

  .ghb-root {
    max-width: 100%;
    /* Every colour resolves through these; the dark block below overrides the ink,
       surfaces and accents while the --orca-* variables keep following Orca. */
    --ghb-muted: var(--orca-muted-foreground, #6b7280);
    --ghb-faint: var(--orca-muted-foreground, #9b978e);
    --ghb-line: var(--orca-border, #d0d7de);
    --ghb-line-soft: var(--orca-border, #e3e6ea);
    /* Execution-order rules: strong enough to start a wave, soft enough to fade out. */
    --ghb-rule: #d7dee6;
    --ghb-rule-soft: #e8ecf0;
    --ghb-surface: var(--orca-background, #ffffff);
    --ghb-soft-line: #8a93a0;
    --ghb-soft-border: rgba(138, 147, 160, 0.55);
    --ghb-danger: #b4573a;
    --ghb-danger-bg: rgba(180, 87, 58, 0.08);
    --ghb-danger-border: rgba(180, 87, 58, 0.4);
    --ghb-error: #cf222e;
    --ghb-error-bg: rgba(207, 34, 46, 0.06);
    --ghb-error-border: rgba(207, 34, 46, 0.35);
    --ghb-warn: #9a6700;
    --ghb-warn-bg: rgba(191, 133, 0, 0.1);
    --ghb-warn-bg-soft: rgba(191, 133, 0, 0.08);
    --ghb-warn-bg-strong: rgba(191, 133, 0, 0.18);
    --ghb-warn-border: rgba(191, 133, 0, 0.45);
    --ghb-ok: #1a7f37;
    --ghb-ok-strong: #3f7f5a;
    --ghb-ok-bg: rgba(26, 127, 55, 0.08);
    --ghb-ok-border: rgba(26, 127, 55, 0.4);
    --ghb-ok-bg-soft: rgba(63, 127, 90, 0.08);
    --ghb-ok-bg-hover: rgba(63, 127, 90, 0.16);
    --ghb-ok-border-soft: rgba(63, 127, 90, 0.35);
    --ghb-closed: #8250df;
    --ghb-closed-bg: rgba(130, 80, 223, 0.08);
    --ghb-closed-border: rgba(130, 80, 223, 0.35);
    --ghb-soft: #a7863e;
    --ghb-stack: #7a5fa8;
    --ghb-stack-border: rgba(122, 95, 168, 0.45);
    --ghb-stack-border-soft: rgba(122, 95, 168, 0.3);
    --ghb-pr-ink: #6a538f;
    --ghb-pr-bg: #f2eef8;
    --ghb-pr-border: #e2d8ef;
    --ghb-pr-bg-merged: #f0ecf7;
    --ghb-pr-border-closed: #e3e0d9;
    --ghb-pr-bg-closed: #f1f0ec;
    --ghb-pr-hover-border: #b9a6d6;
    --ghb-accent: #2f5a7d;
    --ghb-accent-2: #4a6c88;
    --ghb-accent-3: #3c6b93;
    --ghb-accent-bg: rgba(60, 107, 147, 0.08);
    --ghb-accent-bg-chip: rgba(60, 107, 147, 0.1);
    --ghb-accent-bg-strong: rgba(60, 107, 147, 0.12);
    --ghb-accent-bg-hover: rgba(60, 107, 147, 0.18);
    --ghb-accent-border: rgba(60, 107, 147, 0.35);
    --ghb-accent-border-soft: rgba(60, 107, 147, 0.3);
    --ghb-ring: #8aa6bd;
    --ghb-minimap-edge: #cbc8c0;
    --ghb-minimap-node: #a9a59b;
    --ghb-shadow: rgba(36, 58, 78, 0.08);
    /* Branch-chain colours for the dependency rail; never used by row states. */
    --ghb-chain-1: #3c6b93;
    --ghb-chain-2: #8a5a12;
    --ghb-chain-3: #3f7f5a;
    --ghb-chain-4: #7a5fa8;
    --ghb-chain-5: #b4573a;
    --ghb-chain-6: #2f7f86;
    --ghb-chain-7: #8a6a3c;
    --ghb-chain-8: #5b6b8a;

    box-sizing: border-box;
    height: 100%;
    display: flex;
    flex-direction: column;
    color: ${FOREGROUND};
    background: ${BACKGROUND};
    font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
      "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  }

  html.dark,
  html.dark body {
    color: var(--orca-foreground, #e6e6e6);
    background: var(--orca-background, #1e1f22);
    color-scheme: dark;
  }

  html.dark .ghb-root {
    --ghb-muted: var(--orca-muted-foreground, #a6abb3);
    --ghb-faint: var(--orca-muted-foreground, #8b9098);
    --ghb-line: var(--orca-border, #3b3f45);
    --ghb-line-soft: var(--orca-border, #33373c);
    --ghb-rule: #454b53;
    --ghb-rule-soft: #363b42;
    --ghb-surface: var(--orca-background, #1e1f22);
    --ghb-soft-line: #8b9098;
    --ghb-soft-border: rgba(160, 164, 172, 0.5);
    --ghb-danger: #e08a70;
    --ghb-danger-bg: rgba(224, 138, 112, 0.14);
    --ghb-danger-border: rgba(224, 138, 112, 0.5);
    --ghb-error: #f08a8a;
    --ghb-error-bg: rgba(240, 138, 138, 0.1);
    --ghb-error-border: rgba(240, 138, 138, 0.45);
    --ghb-warn: #d9b45e;
    --ghb-warn-bg: rgba(217, 180, 94, 0.14);
    --ghb-warn-bg-soft: rgba(217, 180, 94, 0.1);
    --ghb-warn-bg-strong: rgba(217, 180, 94, 0.2);
    --ghb-warn-border: rgba(217, 180, 94, 0.5);
    --ghb-ok: #7ec699;
    --ghb-ok-strong: #7ec699;
    --ghb-ok-bg: rgba(126, 198, 153, 0.12);
    --ghb-ok-border: rgba(126, 198, 153, 0.45);
    --ghb-ok-bg-soft: rgba(126, 198, 153, 0.12);
    --ghb-ok-bg-hover: rgba(126, 198, 153, 0.2);
    --ghb-ok-border-soft: rgba(126, 198, 153, 0.4);
    --ghb-closed: #c0a8f0;
    --ghb-closed-bg: rgba(192, 168, 240, 0.12);
    --ghb-closed-border: rgba(192, 168, 240, 0.45);
    --ghb-soft: #d0b06a;
    --ghb-stack: #b9a6e6;
    --ghb-stack-border: rgba(185, 166, 230, 0.5);
    --ghb-stack-border-soft: rgba(185, 166, 230, 0.35);
    --ghb-pr-ink: #c9b8ea;
    --ghb-pr-bg: rgba(185, 166, 230, 0.14);
    --ghb-pr-border: rgba(185, 166, 230, 0.45);
    --ghb-pr-bg-merged: rgba(185, 166, 230, 0.12);
    --ghb-pr-border-closed: rgba(160, 164, 172, 0.4);
    --ghb-pr-bg-closed: rgba(160, 164, 172, 0.1);
    --ghb-pr-hover-border: #d3c4f2;
    --ghb-accent: #9cc0e0;
    --ghb-accent-2: #8fb4d6;
    --ghb-accent-3: #8fb4d6;
    --ghb-accent-bg: rgba(143, 180, 214, 0.12);
    --ghb-accent-bg-chip: rgba(143, 180, 214, 0.16);
    --ghb-accent-bg-strong: rgba(143, 180, 214, 0.18);
    --ghb-accent-bg-hover: rgba(143, 180, 214, 0.26);
    --ghb-accent-border: rgba(143, 180, 214, 0.5);
    --ghb-accent-border-soft: rgba(143, 180, 214, 0.4);
    --ghb-ring: #8fb4d6;
    --ghb-minimap-edge: #4b5057;
    --ghb-minimap-node: #8b9098;
    --ghb-shadow: rgba(0, 0, 0, 0.35);
    /* Lighter chain colours so the rail stays legible on a dark surface. */
    --ghb-chain-1: #8fb4d6;
    --ghb-chain-2: #d9b45e;
    --ghb-chain-3: #7ec699;
    --ghb-chain-4: #b9a6e6;
    --ghb-chain-5: #e08a70;
    --ghb-chain-6: #7fc4c9;
    --ghb-chain-7: #d0b06a;
    --ghb-chain-8: #a8b6cf;
    background: var(--orca-background, #1e1f22);
  }

  .ghb-header {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    padding: 12px 14px;
    border-bottom: 1px solid var(--ghb-line-soft);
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
    color: var(--ghb-muted);
  }

  .ghb-repo {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 2px 8px;
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: ${FOREGROUND};
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-badge {
    padding: 1px 7px;
    border-radius: 999px;
    border: 1px solid var(--ghb-warn-border);
    color: var(--ghb-warn);
    background: var(--ghb-warn-bg);
    font-size: 11px;
  }

  .ghb-pinned {
    padding: 1px 7px;
    border-radius: 999px;
    border: 1px solid var(--ghb-line);
    color: var(--ghb-muted);
    background: rgba(127, 127, 127, 0.08);
    font-size: 11px;
    white-space: nowrap;
  }

  .ghb-follow {
    flex: none;
    padding: 2px 8px;
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-follow:hover:not(:disabled) {
    background: rgba(127, 127, 127, 0.16);
  }

  .ghb-follow:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .ghb-refresh {
    flex: none;
    padding: 3px 10px;
    border: 1px solid var(--ghb-line);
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
    border: 1px solid var(--ghb-line);
    border-radius: 7px;
    background: rgba(127, 127, 127, 0.07);
  }

  .ghb-seg[hidden] {
    display: none;
  }

  .ghb-seg-btn {
    padding: 2px 9px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ghb-muted);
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

  .ghb-feature-filter {
    max-width: 180px;
    padding: 3px 8px;
    border: 1px solid var(--ghb-line);
    border-radius: 7px;
    background: var(--ghb-surface);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-feature-filter[hidden] {
    display: none;
  }

  /* 顶部快搜与已关闭范围（#50）：本地筛选控件，摆在开关组之后、刷新之前。
     快搜可收缩、范围下拉限宽，340px 窄栏换行也不出现横向滚动。 */
  .ghb-header {
    min-width: 0;
    overflow-x: clip;
  }

  .ghb-search {
    display: inline-flex;
    align-items: center;
    gap: 0;
    flex: 1 1 140px;
    min-width: 0;
    max-width: 220px;
    border: 1px solid var(--ghb-line);
    border-radius: 7px;
    background: var(--ghb-surface);
  }

  .ghb-search-input {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    max-width: none;
    padding: 3px 4px 3px 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
  }

  .ghb-search-input:focus {
    outline: none;
  }

  .ghb-search:focus-within {
    border-color: var(--ghb-accent-border);
  }

  .ghb-search-clear {
    flex: none;
    padding: 2px 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ghb-muted);
    font: inherit;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
  }

  .ghb-search-clear:hover {
    color: ${FOREGROUND};
  }

  .ghb-closed-range-wrap {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    min-width: 0;
    max-width: 100%;
    font-size: 11px;
    color: var(--ghb-muted);
    cursor: pointer;
    user-select: none;
  }

  .ghb-closed-range {
    min-width: 0;
    max-width: 132px;
    padding: 3px 6px;
    border: 1px solid var(--ghb-line);
    border-radius: 7px;
    background: var(--ghb-surface);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  /* 窄侧栏（面板约 340–420px）：快搜占满一行可收缩，下拉与刷新换到下一行。 */
  .ghb-root[data-surface="panel"] .ghb-search {
    flex: 1 1 120px;
    max-width: 100%;
  }

  .ghb-root[data-surface="panel"] .ghb-closed-range {
    max-width: 118px;
  }

  .ghb-filter-empty {
    max-width: 440px;
    margin: 5vh auto 0;
    padding: 24px 16px;
    border: 1px dashed var(--ghb-line);
    border-radius: 10px;
    text-align: center;
  }

  .ghb-filter-empty-title {
    margin: 0 0 6px;
    font-size: 14px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-filter-empty-text {
    margin: 0 0 12px;
    color: var(--ghb-muted);
  }

  .ghb-filter-empty-clear {
    padding: 3px 12px;
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.08);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  .ghb-filter-empty-clear:hover {
    background: rgba(127, 127, 127, 0.16);
  }

  /* 已关闭的 issue 行与波次行一致：降透明度，开放条目保持突出。 */
  .ghb-issue-row[data-state="closed"] {
    opacity: 0.62;
  }

  .ghb-jump-notice {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin: 0 0 12px;
    padding: 8px 10px;
    border: 1px solid var(--ghb-line);
    border-left: 3px solid var(--ghb-danger);
    border-radius: 8px;
    background: var(--ghb-danger-bg);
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
    border: 1px solid var(--ghb-line);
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
    border: 1px solid var(--ghb-warn-border);
    border-left: 3px solid var(--ghb-warn);
    border-radius: 8px;
    background: var(--ghb-warn-bg-soft);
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
    background: var(--ghb-warn-bg-strong);
    color: var(--ghb-warn);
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
    color: var(--ghb-muted);
  }

  .ghb-retry {
    flex: none;
    padding: 2px 10px;
    border: 1px solid var(--ghb-line);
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
    color: var(--ghb-warn);
  }

  .ghb-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overflow-x: hidden;
    padding: 20px 16px 28px;
  }

  .ghb-placeholder {
    max-width: 440px;
    margin: 7vh auto 0;
    padding: 24px 16px;
    border: 1px dashed var(--ghb-line);
    border-radius: 10px;
    text-align: center;
  }

  .ghb-mark {
    width: 42px;
    height: 42px;
    margin: 0 auto 14px;
    display: grid;
    place-items: center;
    border: 1px solid var(--ghb-line);
    border-radius: 12px;
    color: var(--ghb-muted);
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
    color: var(--ghb-muted);
  }

  .ghb-status {
    margin: 0;
    color: var(--ghb-muted);
  }

  .ghb-error {
    max-width: 480px;
    margin: 0 auto;
    padding: 12px 14px;
    border: 1px solid var(--ghb-error-border);
    border-left: 3px solid var(--ghb-error);
    border-radius: 8px;
    background: var(--ghb-error-bg);
  }

  .ghb-error-title {
    margin: 0 0 4px;
    font-size: 14px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-error-text {
    margin: 0;
    color: var(--ghb-muted);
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
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: var(--ghb-surface);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 12px;
  }

  .ghb-field-hint {
    flex: 1 1 100%;
    margin: 0;
    font-size: 11px;
    color: var(--ghb-muted);
  }

  .ghb-action {
    flex: none;
    padding: 5px 10px;
    border: 1px solid var(--ghb-line);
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
    color: var(--ghb-muted);
  }

  .ghb-section-title {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--ghb-muted);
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
    border-bottom: 1px solid var(--ghb-line-soft);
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
    color: var(--ghb-muted);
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
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-size: 11px;
    color: var(--ghb-muted);
  }

  .ghb-row-people {
    flex: none;
    max-width: 32%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    color: var(--ghb-muted);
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

  /* A narrow column gives the title its own line instead of squeezing it character by character. */
  .ghb-root[data-surface="panel"] .ghb-heading {
    flex: 1 1 100%;
  }

  /* Below the wide-page threshold labels move to their own line under the
     title, so both the title and the tail chips keep their full text. The
     qualifier is the frame width, so the panel and the editor flip together. */
  .ghb-issue-label-line {
    display: none;
  }

  .ghb-issue-label-line .ghb-issue-labels {
    max-width: 100%;
    flex-wrap: wrap;
  }

  @media (max-width: 899px) {
    .ghb-issue-title-line .ghb-issue-labels {
      display: none;
    }

    .ghb-issue-label-line {
      display: block;
    }
  }

  @media (max-width: 640px) {
    .ghb-root[data-surface="panel"] .ghb-issue-people,
    .ghb-root[data-surface="panel"] .ghb-issue-progress {
      display: none;
    }
  }

  @media (max-width: 480px) {
    .ghb-heading {
      flex: 1 1 100%;
    }

    .ghb-switches {
      width: 100%;
    }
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
    color: var(--ghb-muted);
  }

  .ghb-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    cursor: pointer;
    user-select: none;
    color: var(--ghb-muted);
  }

  .ghb-toggle-input {
    margin: 0;
    accent-color: var(--ghb-ok-strong);
  }

  /* The toggles keep inline-flex when shown; hidden must still win below 900px. */
  .ghb-lines-toggle[hidden],
  .ghb-rail-toggle[hidden] {
    display: none;
  }

  .ghb-tree {
    position: relative;
  }

  .ghb-tree-content {
    position: relative;
  }

  .ghb-issue-group {
    position: relative;
    z-index: 5;
    border: 1px solid var(--ghb-line-soft);
    border-radius: 8px;
    margin-bottom: 12px;
    background: var(--ghb-surface);
  }

  .ghb-issue-group-head {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 8px 12px;
    background: rgba(127, 127, 127, 0.06);
    border-bottom: 1px solid var(--ghb-line-soft);
  }

  .ghb-issue-group-head.ghb-group-root {
    padding: 7px 12px 7px 12px;
    border-radius: 8px 8px 0 0;
  }

  .ghb-group-marker {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--ghb-muted);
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
    color: var(--ghb-muted);
  }

  .ghb-group-doc-btn {
    flex: none;
    padding: 2px 7px;
    border: 1px solid var(--ghb-line);
    border-radius: 5px;
    background: transparent;
    color: var(--ghb-muted);
    font: inherit;
    font-size: 10.5px;
    line-height: 1.4;
    cursor: pointer;
    transition: color 0.12s, border-color 0.12s, background 0.12s;
  }

  .ghb-group-doc-btn:hover {
    color: ${FOREGROUND};
    border-color: var(--ghb-muted);
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-group-doc-btn:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: 1px;
  }

  .ghb-group-empty {
    padding: 10px 14px;
    font-size: 11.5px;
    color: var(--ghb-muted);
  }

  .ghb-issue-row {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    min-height: 30px;
    padding: 6px 14px 6px calc(12px + var(--depth, 0) * 16px);
    border-bottom: 1px solid var(--ghb-line-soft);
    cursor: pointer;
    transition: background 0.12s, opacity 0.12s;
  }

  .ghb-issue-group-rows .ghb-issue-row:last-child {
    border-bottom: 0;
    border-radius: 0 0 8px 8px;
  }

  .ghb-issue-row:hover {
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-issue-row:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: -2px;
  }

  /* The title and its relation chips share the flexible middle column, so the
     chips wrap under the title instead of pushing the row wider. */
  .ghb-issue-main {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ghb-issue-title-line {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  /* Local relation spotlight: the active row, its direct neighbours, and the rest. */
  .ghb-issue-row[data-active="true"] {
    background: var(--ghb-accent-bg);
  }

  .ghb-issue-row[data-related="true"][data-relation="in"] {
    background: var(--ghb-danger-bg);
    box-shadow: inset 3px 0 0 var(--ghb-danger);
  }

  .ghb-issue-row[data-related="true"][data-relation="out"] {
    background: var(--ghb-accent-bg);
    box-shadow: inset 3px 0 0 var(--ghb-accent);
  }

  .ghb-issue-row[data-related="true"][data-relation="duplicate"],
  .ghb-issue-row[data-related="true"][data-relation="related"] {
    background: rgba(127, 127, 127, 0.1);
    box-shadow: inset 3px 0 0 var(--ghb-soft);
  }

  .ghb-issue-row[data-dim="true"] {
    opacity: 0.45;
  }

  .ghb-issue-row.ghb-flash {
    animation: ghb-issue-flash 1.1s ease;
  }

  @keyframes ghb-issue-flash {
    0%,
    35% {
      background: var(--ghb-warn-bg-strong);
    }
  }

  .ghb-issue-number {
    flex: none;
    min-width: 36px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--ghb-muted);
  }

  .ghb-issue-title {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-issue-labels {
    flex: 0 1 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 10px;
    overflow: hidden;
    max-width: 32%;
  }

  /* Labels are read-only metadata: a dot and a name, not another bordered chip.
     This keeps them distinct from the clickable relation chips next to them. */
  .ghb-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 120px;
    height: 16px;
    padding: 0;
    border: 0;
    background: none;
    font-size: 10px;
    font-weight: 400;
    color: var(--ghb-muted);
  }

  .ghb-label-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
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
    color: var(--ghb-muted);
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
    color: var(--ghb-ok);
    border-color: var(--ghb-ok-border);
    background: var(--ghb-ok-bg);
  }

  .ghb-state-in_review {
    color: var(--ghb-warn);
    border-color: var(--ghb-warn-border);
    background: var(--ghb-warn-bg);
  }

  .ghb-state-closed {
    color: var(--ghb-closed);
    border-color: var(--ghb-closed-border);
    background: var(--ghb-closed-bg);
  }

  .ghb-issue-people {
    flex: none;
    max-width: 24%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 10.5px;
    font-weight: 400;
    color: var(--ghb-muted);
  }

  .ghb-issue-progress {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 9.5px;
    font-weight: 400;
    color: var(--ghb-muted);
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
    background: var(--ghb-ok-strong);
  }

  /* The tail keeps its chips' full width; the title column gives way first.
     Without flex none a crowded row squeezes the tail to a sliver and the
     last chip is clipped to its first character (seen in the right sidebar). */
  .ghb-issue-tail {
    flex: none;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 4px;
    min-width: 0;
    max-width: 46%;
    overflow: hidden;
  }

  .ghb-pr-chip {
    display: inline-flex;
    flex: none;
    align-items: center;
    height: 17px;
    padding: 0 5px;
    border: 1px solid var(--ghb-pr-border);
    border-radius: 4px;
    background: var(--ghb-pr-bg);
    color: var(--ghb-pr-ink);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 400;
    white-space: nowrap;
    cursor: pointer;
  }

  .ghb-pr-chip.ghb-pr-merged {
    background: var(--ghb-pr-bg-merged);
  }

  .ghb-pr-chip.ghb-pr-closed {
    border-color: var(--ghb-pr-border-closed);
    background: var(--ghb-pr-bg-closed);
    color: var(--ghb-faint);
  }

  .ghb-pr-chip:hover {
    border-color: var(--ghb-pr-hover-border);
  }

  /* An over-long owner/repo#N shrinks with an ellipsis instead of running past the row. */
  .ghb-cross-chip {
    display: inline-block;
    max-width: 100%;
    height: 17px;
    padding: 0 5px;
    overflow: hidden;
    border: 1px dashed var(--ghb-line);
    border-radius: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    line-height: 15px;
    font-weight: 400;
    color: var(--ghb-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Inline relations: red points at blockers, blue at blocked issues, grey at
     duplicate / related. Cross-repository chips are dashed and monospace. */
  .ghb-issue-rel {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px;
    min-width: 0;
  }

  .ghb-rel-chip {
    display: inline-flex;
    flex: none;
    align-items: center;
    max-width: 100%;
    height: 16px;
    padding: 0 5px;
    border: 1px solid;
    border-radius: 4px;
    font-family: inherit;
    font-size: 9.5px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
  }

  .ghb-rel-chip:hover {
    filter: brightness(0.96);
    text-decoration: underline;
  }

  .ghb-rel-chip:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: 1px;
  }

  .ghb-rel-in {
    color: var(--ghb-danger);
    border-color: var(--ghb-danger-border);
    background: var(--ghb-danger-bg);
  }

  .ghb-rel-out {
    color: var(--ghb-accent);
    border-color: var(--ghb-accent-border);
    background: var(--ghb-accent-bg-chip);
  }

  .ghb-rel-soft {
    color: var(--ghb-muted);
    border-color: var(--ghb-line);
    background: transparent;
  }

  .ghb-rel-cross {
    overflow: hidden;
    border-style: dashed;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    text-overflow: ellipsis;
  }

  .ghb-issue-empty {
    margin: 8px 0;
    padding: 24px 16px;
    border: 1px dashed var(--ghb-line);
    border-radius: 8px;
    text-align: center;
  }

  .ghb-issue-legend {
    margin: 0;
    font-size: 10px;
    color: var(--ghb-muted);
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-people {
    display: none;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-row {
    padding-right: 8px;
    gap: 6px;
  }

  /* A 380px column keeps the number, title, status and relation chips; labels,
     assignees, progress and the per-row focus shortcut give way. */
  .ghb-issue-view[data-narrow="true"] .ghb-issue-progress,
  .ghb-issue-view[data-narrow="true"] .ghb-focus-btn {
    display: none;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-tail {
    max-width: 50%;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-number {
    min-width: 30px;
  }

  /* At 380px the chips wrap inside the flexible middle column and shrink one step. */
  .ghb-issue-view[data-narrow="true"] .ghb-rel-chip {
    height: 15px;
    padding: 0 4px;
    font-size: 9px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-issue-title-line {
    gap: 5px;
  }

  /* Wide-page relation lines (B): the left gutter exists only while the toggle is
     on and the page is wide, so the default tree keeps its width. */
  .ghb-issue-view[data-lines="true"][data-wide="true"] .ghb-issue-row,
  .ghb-issue-view[data-lines="true"][data-wide="true"] .ghb-issue-group-head {
    padding-left: calc(76px + var(--depth, 0) * 16px);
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

  .ghb-line-edge {
    fill: none;
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  .ghb-line-in {
    stroke: var(--ghb-danger);
  }

  .ghb-line-out {
    stroke: var(--ghb-accent);
  }

  .ghb-line-arrow-in {
    fill: var(--ghb-danger);
  }

  .ghb-line-arrow-out {
    fill: var(--ghb-accent);
  }

  .ghb-line-badge rect {
    stroke-width: 1;
  }

  .ghb-line-badge text {
    font: 600 8.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .ghb-line-badge-in rect {
    fill: var(--ghb-surface);
    stroke: var(--ghb-danger-border);
  }

  .ghb-line-badge-in text {
    fill: var(--ghb-danger);
  }

  .ghb-line-badge-out rect {
    fill: var(--ghb-surface);
    stroke: var(--ghb-accent-border);
  }

  .ghb-line-badge-out text {
    fill: var(--ghb-accent);
  }

  .ghb-line-badge-self rect {
    fill: var(--ghb-surface);
    stroke: var(--ghb-line);
  }

  .ghb-line-badge-self text {
    fill: var(--ghb-muted);
  }

  /* The wide-only pin belongs to the row's end; narrow columns never show it. */
  .ghb-pin-btn {
    display: none;
    flex: none;
    align-items: center;
    height: 18px;
    padding: 0 6px;
    border: 1px solid var(--ghb-line);
    border-radius: 4px;
    background: transparent;
    color: var(--ghb-muted);
    font: inherit;
    font-size: 9.5px;
    white-space: nowrap;
    cursor: pointer;
  }

  .ghb-issue-view[data-wide="true"] .ghb-pin-btn {
    display: inline-flex;
  }

  .ghb-pin-btn:hover {
    border-color: var(--ghb-accent-border);
    color: var(--ghb-accent);
  }

  .ghb-pin-btn[aria-pressed="true"] {
    border-color: var(--ghb-accent-border);
    background: var(--ghb-accent-bg);
    color: var(--ghb-accent);
  }

  .ghb-pin-btn:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: 1px;
  }

  .ghb-issue-row[data-pinned="true"] {
    outline: 1.5px solid var(--ghb-accent);
    outline-offset: -1.5px;
  }

  /* --- Dependency rail (C): wide-page right-hand overview --- */

  /* Reserve the rail's column so titles never run under it; narrow pages keep
     their full width because both flags must be true. */
  .ghb-issue-view[data-rail="true"][data-wide="true"] .ghb-tree-content {
    padding-right: 160px;
  }

  .ghb-rail {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    width: 150px;
    border-left: 1px solid var(--ghb-line-soft);
    background: linear-gradient(90deg, rgba(127, 127, 127, 0.035), rgba(127, 127, 127, 0) 26px);
    pointer-events: none;
  }

  .ghb-rail[hidden] {
    display: none;
  }

  /* Until the width check runs the wide flag is absent, so the rail stays hidden. */
  .ghb-issue-view:not([data-wide="true"]) .ghb-rail {
    display: none;
  }

  .ghb-rail-svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  .ghb-rail-spine {
    stroke: var(--ghb-line);
    stroke-width: 1;
    opacity: 0.55;
  }

  .ghb-rail-node {
    fill: var(--ghb-surface);
    stroke-width: 1.6;
  }

  .ghb-rail-node-plain {
    stroke: var(--ghb-faint);
    stroke-width: 1;
  }

  .ghb-rail-node.ghb-rail-hot {
    stroke-width: 2.6;
  }

  .ghb-rail-label {
    font: 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    text-anchor: end;
    dominant-baseline: central;
  }

  .ghb-rail-edge {
    fill: none;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.9;
  }

  .ghb-rail-edge.ghb-rail-hot {
    stroke-width: 2.6;
    opacity: 1;
  }

  .ghb-rail-edge.ghb-rail-dim {
    opacity: 0.15;
  }

  .ghb-rail-arrow {
    stroke: none;
  }

  .ghb-rail-chain-1 { stroke: var(--ghb-chain-1); }
  .ghb-rail-chain-2 { stroke: var(--ghb-chain-2); }
  .ghb-rail-chain-3 { stroke: var(--ghb-chain-3); }
  .ghb-rail-chain-4 { stroke: var(--ghb-chain-4); }
  .ghb-rail-chain-5 { stroke: var(--ghb-chain-5); }
  .ghb-rail-chain-6 { stroke: var(--ghb-chain-6); }
  .ghb-rail-chain-7 { stroke: var(--ghb-chain-7); }
  .ghb-rail-chain-8 { stroke: var(--ghb-chain-8); }

  /* --- Issue execution order (waves) ---
     Each wave steps one indent further right than the previous one, so sequence
     reads from position; the numbered circle sits on the wave's own left edge
     and steps with it (ADR-0009). Indents cap so long chains and narrow columns
     keep titles readable: wide 18px/step up to 72px, narrow 12px/step up to 36px. */
  .ghb-wave-view {
    margin-bottom: 18px;
  }

  .ghb-wave-groups {
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .ghb-wave-group-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 0 0 10px;
    cursor: pointer;
    border-radius: 6px;
  }

  .ghb-wave-group-head:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: 2px;
  }

  /* 分组折叠箭头统一 22px 宽：span 与 button 两种形态跨分组对齐，
     button 保留 24px 高保证窄栏可点。 */
  .ghb-group-chevron {
    flex: none;
    width: 22px;
    text-align: center;
    font-size: 10px;
    color: var(--ghb-muted);
  }

  button.ghb-group-chevron {
    min-width: 22px;
    width: 22px;
    min-height: 24px;
    padding: 2px 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--ghb-muted);
    font: inherit;
    font-size: 10px;
    cursor: pointer;
  }

  button.ghb-group-chevron:hover {
    background: rgba(127, 127, 127, 0.16);
    color: ${FOREGROUND};
  }

  button.ghb-group-chevron:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: 1px;
  }

  .ghb-issue-group-head {
    cursor: pointer;
  }

  .ghb-issue-group-head:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: -2px;
  }

  .ghb-issue-group-head.ghb-group-root {
    cursor: default;
  }

  .ghb-issue-group-head.ghb-group-root:focus-visible {
    outline-offset: -2px;
  }

  .ghb-wave-summary {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--ghb-faint);
  }

  .ghb-wave-list {
    position: relative;
    padding-left: 34px;
  }

  .ghb-wave {
    position: relative;
    min-width: 0;
    /* Stepped indent: raw step comes from --wave-step, capped here. */
    margin-left: min(calc(var(--wave-step, 0) * 18px), 72px);
    padding: 16px 0 6px;
  }

  /* Grows out of the numbered circle, then fades so it never reads as a table row. */
  .ghb-wave::before {
    content: "";
    position: absolute;
    left: -16px;
    right: 0;
    top: 7px;
    height: 1px;
    pointer-events: none;
    background: linear-gradient(
      90deg,
      var(--ghb-rule) 0%,
      var(--ghb-rule-soft) 58%,
      rgba(0, 0, 0, 0) 100%
    );
  }

  .ghb-wave-num {
    position: absolute;
    left: -34px;
    top: 0;
    width: 18px;
    height: 18px;
    border: 1px solid var(--ghb-rule);
    border-radius: 50%;
    background: var(--ghb-surface);
    color: var(--ghb-accent-3);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 600;
    line-height: 16px;
    text-align: center;
  }

  .ghb-wave[data-cycle="true"] .ghb-wave-num {
    color: var(--ghb-warn);
    border-color: var(--ghb-warn-border);
  }

  .ghb-wave-hint {
    margin: 0 0 6px;
    padding: 4px 8px;
    border-left: 3px solid var(--ghb-warn);
    border-radius: 0 5px 5px 0;
    background: var(--ghb-warn-bg-soft);
    color: var(--ghb-warn);
    font-size: 10.5px;
  }

  .ghb-wave-rows {
    display: flex;
    flex-direction: column;
  }

  .ghb-wave-row {
    display: flex;
    align-items: baseline;
    gap: 9px;
    min-width: 0;
    padding: 5px 8px;
    margin: 0 -8px;
    border-radius: 6px;
    cursor: pointer;
    transition: background 0.12s, opacity 0.12s;
  }

  .ghb-wave-row + .ghb-wave-row {
    margin-top: 2px;
  }

  .ghb-wave-row:hover {
    background: rgba(127, 127, 127, 0.08);
  }

  .ghb-wave-row:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: -2px;
  }

  /* Closed issues stay visible with "显示已关闭" but read as finished. */
  .ghb-wave-row[data-state="closed"] {
    opacity: 0.62;
  }

  .ghb-wave-main {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  /* Labels and the external-block chip share one line under the title; labels
     wrap instead of truncating, because a hidden label reads as "no label". */
  .ghb-wave-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 10px;
    min-width: 0;
  }

  .ghb-wave-meta .ghb-issue-labels {
    max-width: 100%;
    overflow: visible;
  }

  .ghb-wave-row .ghb-issue-number {
    min-width: 34px;
  }

  /* 380px: the gutter tightens and the step shrinks; labels, people and the shortcut give way. */
  .ghb-issue-view[data-narrow="true"] .ghb-wave-list {
    padding-left: 28px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-wave {
    margin-left: min(calc(var(--wave-step, 0) * 12px), 36px);
    padding: 14px 0 4px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-wave::before {
    left: -12px;
    top: 6px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-wave-num {
    left: -28px;
    width: 16px;
    height: 16px;
    font-size: 9px;
    line-height: 14px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-wave-row {
    gap: 6px;
    padding: 5px 6px;
    margin: 0 -6px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-wave-row .ghb-issue-number {
    min-width: 28px;
  }

  .ghb-issue-view[data-narrow="true"] .ghb-wave-main {
    gap: 2px;
  }

  /* --- PR dependency tree (T5) --- */

  .ghb-pr-view {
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
    border: 1px solid var(--ghb-line-soft);
    border-radius: 8px;
    overflow: hidden;
  }

  .ghb-pr-group-head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    background: rgba(127, 127, 127, 0.06);
    border-bottom: 1px solid var(--ghb-line-soft);
  }

  .ghb-pr-group-kind {
    flex: none;
    padding: 0 6px;
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-size: 10px;
    color: var(--ghb-muted);
  }

  .ghb-pr-group[data-kind="stack"] .ghb-pr-group-kind {
    color: var(--ghb-stack);
    border-color: var(--ghb-stack-border);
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
    color: var(--ghb-muted);
  }

  .ghb-pr-rows {
    display: flex;
    flex-direction: column;
  }

  .ghb-pr-group[data-kind="stack"] .ghb-pr-rows {
    margin-left: 8px;
    border-left: 2px solid var(--ghb-stack-border-soft);
  }

  .ghb-pr-group--multi .ghb-pr-rows {
    margin-left: 8px;
    border-left: 2px dashed var(--ghb-soft-border);
  }

  .ghb-pr-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 6px 8px 6px calc(8px + var(--ghb-depth, 0) * 18px);
    border-bottom: 1px solid var(--ghb-line-soft);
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
    color: var(--ghb-muted);
  }

  .ghb-pr-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Stack / same-issue cue that survives the narrow panel where the SVG lines stop. */
  .ghb-pr-rel {
    flex: none;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--ghb-accent-bg-chip);
    color: var(--ghb-accent-2);
    font-size: 10px;
    white-space: nowrap;
  }

  .ghb-pr-state,
  .ghb-pr-review {
    flex: none;
    padding: 0 6px;
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-size: 11px;
    color: var(--ghb-muted);
    white-space: nowrap;
  }

  .ghb-pr-state[data-value="open"],
  .ghb-pr-review[data-value="approved"] {
    color: var(--ghb-ok-strong);
    border-color: var(--ghb-ok-border);
  }

  .ghb-pr-state[data-value="review"],
  .ghb-pr-review[data-value="pending"] {
    color: var(--ghb-warn);
    border-color: var(--ghb-warn-border);
  }

  .ghb-pr-state[data-value="merged"] {
    color: var(--ghb-stack);
    border-color: var(--ghb-stack-border);
  }

  .ghb-pr-state[data-value="closed"],
  .ghb-pr-review[data-value="changes_requested"] {
    color: var(--ghb-danger);
    border-color: var(--ghb-danger-border);
  }

  .ghb-pr-review[data-value="none"] {
    color: var(--ghb-muted);
    opacity: 0.8;
  }

  .ghb-pr-person {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 28%;
    font-size: 11px;
    color: var(--ghb-muted);
  }

  .ghb-pr-avatar {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--ghb-avatar, var(--ghb-soft-line));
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
    flex: 0 1 auto;
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px 4px;
    min-width: 0;
    max-width: 42%;
    overflow: hidden;
  }

  .ghb-pr-chip {
    padding: 0 6px;
    border: 1px solid var(--ghb-ok-border-soft);
    border-radius: 999px;
    background: var(--ghb-ok-bg-soft);
    color: var(--ghb-ok-strong);
    font: inherit;
    font-size: 10.5px;
    white-space: nowrap;
  }

  button.ghb-pr-chip {
    cursor: pointer;
  }

  button.ghb-pr-chip:hover {
    background: var(--ghb-ok-bg-hover);
  }

  .ghb-pr-chip--cross {
    display: inline-block;
    max-width: 100%;
    overflow: hidden;
    border-style: dashed;
    border-color: var(--ghb-soft-border);
    background: transparent;
    color: var(--ghb-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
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
    stroke: var(--ghb-soft-line);
    stroke-width: 1.2;
    stroke-dasharray: 4 3;
  }

  .ghb-pr-empty {
    max-width: 420px;
    margin: 5vh auto 0;
    padding: 24px 16px;
    border: 1px dashed var(--ghb-line);
    border-radius: 10px;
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
    color: var(--ghb-muted);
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

    .ghb-pr-row {
      gap: 6px;
    }

    .ghb-pr-chips {
      max-width: 50%;
    }

    .ghb-pr-group-head {
      gap: 6px;
    }
  }

  .ghb-root[data-surface="panel"] .ghb-pr-person {
    display: none;
  }

  .ghb-pr-focus-btn {
    flex: none;
    padding: 0 7px;
    border: 1px solid var(--ghb-accent-border);
    border-radius: 999px;
    background: var(--ghb-accent-bg);
    color: var(--ghb-accent-2);
    font: inherit;
    font-size: 10.5px;
    cursor: pointer;
  }

  .ghb-pr-focus-btn:hover {
    background: var(--ghb-accent-bg-hover);
  }

  /* --- PR focus (T6) --- */

  .ghb-pr-view .ghb-focus {
    --ghb-focus-accent: var(--ghb-accent-2);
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
    color: var(--ghb-muted);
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
    background: var(--ghb-accent-bg-strong);
    color: var(--ghb-accent);
    font-weight: 600;
  }

  .ghb-pr-view .ghb-crumb-sep {
    flex: none;
    color: var(--ghb-faint);
    font-size: 10px;
  }

  .ghb-pr-view .ghb-focus-reset {
    flex: none;
    margin-left: auto;
    padding: 2px 6px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--ghb-muted);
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
    color: var(--ghb-muted);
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
    border: 1px solid var(--ghb-line-soft);
    border-radius: 7px;
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-node:hover {
    border-color: var(--ghb-accent-border);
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
    color: var(--ghb-muted);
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
    color: var(--ghb-muted);
  }

  .ghb-pr-view .ghb-focus-col-empty {
    padding: 8px 2px;
    border: 1px dashed var(--ghb-line-soft);
    border-radius: 7px;
    font-size: 11px;
    color: var(--ghb-faint);
    text-align: center;
  }

  .ghb-pr-view .ghb-focus-center {
    padding: 13px 14px;
    border: 1px solid var(--ghb-accent-border);
    border-radius: 8px;
    background: rgba(127, 127, 127, 0.04);
    box-shadow: 0 4px 16px var(--ghb-shadow);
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
    color: var(--ghb-muted);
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
    border-top: 1px solid var(--ghb-line-soft);
    font-size: 10.5px;
    color: var(--ghb-muted);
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
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-size: 10px;
    color: var(--ghb-muted);
    white-space: nowrap;
  }

  .ghb-pr-view .ghb-focus-state[data-value="open"],
  .ghb-pr-view .ghb-focus-state[data-value="approved"] {
    color: var(--ghb-ok-strong);
    border-color: var(--ghb-ok-border);
  }

  .ghb-pr-view .ghb-focus-state[data-value="review"],
  .ghb-pr-view .ghb-focus-state[data-value="pending"] {
    color: var(--ghb-warn);
    border-color: var(--ghb-warn-border);
  }

  .ghb-pr-view .ghb-focus-state[data-value="merged"] {
    color: var(--ghb-focus-accent);
    border-color: var(--ghb-accent-border);
  }

  .ghb-pr-view .ghb-focus-state[data-value="closed"],
  .ghb-pr-view .ghb-focus-state[data-value="changes_requested"] {
    color: var(--ghb-danger);
    border-color: var(--ghb-danger-border);
  }

  .ghb-pr-view .ghb-focus-state[data-value="draft"],
  .ghb-pr-view .ghb-focus-state[data-value="none"] {
    color: var(--ghb-muted);
  }

  .ghb-pr-view .ghb-focus-tail {
    margin-top: 14px;
    padding-top: 10px;
    border-top: 1px solid var(--ghb-line-soft);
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
    border: 1px solid var(--ghb-ok-border-soft);
    border-radius: 7px;
    background: rgba(63, 127, 90, 0.06);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    text-align: left;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-tail-chip:hover {
    background: var(--ghb-ok-bg-hover);
  }

  .ghb-pr-view .ghb-focus-tail-number {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    color: var(--ghb-ok-strong);
  }

  .ghb-pr-view .ghb-focus-tail-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ghb-pr-view .ghb-focus-tail-kind {
    flex: none;
    font-size: 9.5px;
    color: var(--ghb-muted);
  }

  .ghb-pr-view .ghb-focus-minimap {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 14px;
    padding: 8px 2px 2px;
    border-top: 1px solid var(--ghb-line-soft);
  }

  .ghb-pr-view .ghb-focus-minimap-label {
    flex: none;
    width: 66px;
    font-size: 10px;
    line-height: 1.5;
    color: var(--ghb-muted);
  }

  .ghb-pr-view .ghb-focus-minimap-label b {
    display: block;
    color: var(--ghb-muted);
    font-size: 10.5px;
    font-weight: 600;
  }

  .ghb-pr-view .ghb-focus-minimap svg {
    flex: 1;
    min-width: 0;
    height: 84px;
  }

  .ghb-pr-view .ghb-focus-mm-edge {
    stroke: var(--ghb-minimap-edge);
    stroke-width: 1;
  }

  .ghb-pr-view .ghb-focus-mm-edge--same_issue {
    stroke: var(--ghb-stack);
    stroke-dasharray: 3 3;
  }

  .ghb-pr-view .ghb-focus-mm-node {
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-mm-node text {
    pointer-events: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 7px;
    fill: var(--ghb-muted);
  }

  .ghb-pr-view .ghb-focus-mm-dot {
    fill: transparent;
    stroke: var(--ghb-minimap-node);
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
    stroke: var(--ghb-ring);
    stroke-width: 1.4;
    opacity: 0.9;
  }

  .ghb-pr-view .ghb-focus-empty {
    padding: 22px 14px;
    border: 1px dashed var(--ghb-line);
    border-radius: 9px;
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
    color: var(--ghb-muted);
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
    border: 1px solid var(--ghb-line-soft);
    border-radius: 7px;
    background: transparent;
    color: ${FOREGROUND};
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .ghb-pr-view .ghb-focus-pick:hover {
    border-color: var(--ghb-accent-border);
    background: rgba(127, 127, 127, 0.05);
  }

  .ghb-pr-view .ghb-focus-pick-number {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--ghb-muted);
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
    border: 1px solid var(--ghb-accent-border);
    border-radius: 4px;
    background: var(--ghb-accent-bg);
    color: var(--ghb-accent);
    font: inherit;
    font-size: 9.5px;
    white-space: nowrap;
    cursor: pointer;
  }

  .ghb-focus-btn:hover {
    background: var(--ghb-accent-bg-hover);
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
    color: var(--ghb-muted);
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
    color: var(--ghb-muted);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-crumb:hover {
    background: rgba(127, 127, 127, 0.1);
    color: ${FOREGROUND};
  }

  .ghb-issue-focus .ghb-crumb.here {
    border-color: var(--ghb-accent-border-soft);
    background: var(--ghb-accent-bg-strong);
    color: var(--ghb-accent);
    font-weight: 600;
  }

  .ghb-issue-focus .ghb-crumb-sep {
    color: var(--ghb-faint);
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
    color: var(--ghb-muted);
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
    border: 1px solid var(--ghb-line-soft);
    border-radius: 7px;
    background: var(--ghb-surface);
    cursor: pointer;
    transition: border-color 0.12s, box-shadow 0.12s;
  }

  .ghb-issue-focus .ghb-focus-node:hover {
    border-color: var(--ghb-accent-border);
    box-shadow: 0 2px 7px var(--ghb-shadow);
  }

  .ghb-issue-focus .ghb-focus-node:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: -2px;
  }

  .ghb-issue-focus .ghb-focus-node-tag {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-bottom: 3px;
    padding-right: 38px;
    font-size: 9.5px;
    color: var(--ghb-muted);
  }

  .ghb-issue-focus .ghb-focus-num {
    padding: 0 4px;
    border-radius: 4px;
    background: var(--ghb-accent-bg-chip);
    color: var(--ghb-accent-2);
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
    color: var(--ghb-muted);
  }

  .ghb-issue-focus .ghb-focus-people {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Card clicks move the focus; opening GitHub is this explicit action. */
  .ghb-issue-focus .ghb-focus-open {
    margin-left: auto;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ghb-accent-2);
    font: inherit;
    font-size: 10px;
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-focus-open:hover {
    text-decoration: underline;
  }

  .ghb-issue-focus .ghb-focus-card > .ghb-focus-open {
    display: inline-block;
    margin: 8px 0 0;
  }

  .ghb-issue-focus .ghb-focus-move {
    position: absolute;
    top: 6px;
    right: 6px;
    padding: 0 5px;
    height: 18px;
    border: 1px solid var(--ghb-accent-border);
    border-radius: 4px;
    background: var(--ghb-accent-bg);
    color: var(--ghb-accent);
    font: inherit;
    font-size: 9.5px;
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-focus-move:hover {
    background: var(--ghb-accent-bg-hover);
  }

  .ghb-issue-focus .ghb-focus-empty {
    margin: 0;
    padding: 8px 2px;
    border: 1px dashed var(--ghb-line-soft);
    border-radius: 7px;
    text-align: center;
    font-size: 11px;
    color: var(--ghb-faint);
  }

  .ghb-issue-focus .ghb-focus-card {
    padding: 13px 14px;
    border: 1px solid var(--ghb-accent-border);
    border-radius: 8px;
    background: var(--ghb-surface);
    box-shadow: 0 4px 16px var(--ghb-shadow);
    cursor: pointer;
  }

  .ghb-issue-focus .ghb-focus-card:focus-visible {
    outline: 2px solid var(--ghb-accent-3);
    outline-offset: 2px;
  }

  .ghb-issue-focus .ghb-focus-card-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
    font-size: 10px;
    color: var(--ghb-muted);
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
    border-top: 1px solid var(--ghb-line-soft);
    font-size: 10.5px;
    color: var(--ghb-muted);
  }

  .ghb-issue-focus .ghb-focus-hint {
    margin: 8px 0 0;
    font-size: 9.5px;
    color: var(--ghb-faint);
  }

  .ghb-issue-focus .ghb-focus-tail {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding-top: 10px;
    border-top: 1px solid var(--ghb-line-soft);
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
    padding: 24px 16px;
    border: 1px dashed var(--ghb-line);
    border-radius: 10px;
    text-align: center;
  }

  .ghb-issue-focus .ghb-minimap {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 12px;
    border-top: 1px solid var(--ghb-line-soft);
    background: rgba(127, 127, 127, 0.05);
  }

  .ghb-issue-focus .ghb-minimap-label {
    flex: none;
    width: 66px;
    font-size: 10px;
    line-height: 1.5;
    color: var(--ghb-faint);
  }

  .ghb-issue-focus .ghb-minimap-label b {
    display: block;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--ghb-muted);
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
    fill: var(--ghb-surface);
    stroke: var(--ghb-minimap-node);
    stroke-width: 1.2;
  }

  .ghb-issue-focus .ghb-mm-node:hover circle {
    stroke: var(--ghb-accent-3);
    stroke-width: 1.8;
  }

  .ghb-issue-focus .ghb-mm-node text {
    fill: var(--ghb-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 5.6px;
    pointer-events: none;
  }

  .ghb-issue-focus .ghb-mm-node.focus circle {
    fill: var(--orca-foreground, #2b2a24);
    stroke: var(--orca-foreground, #2b2a24);
  }

  .ghb-issue-focus .ghb-mm-node.focus text {
    fill: var(--ghb-surface);
  }

  .ghb-issue-focus .ghb-mm-node .ghb-mm-ring {
    fill: none;
    stroke: var(--ghb-ring);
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

  /* In a column the 220px flex-basis would become the card's height. */
  .ghb-issue-focus[data-narrow="true"] .ghb-focus-tail-list .ghb-focus-node {
    flex: 0 0 auto;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-focus-card-labels,
  .ghb-issue-focus[data-narrow="true"] .ghb-focus-people {
    display: none;
  }

  .ghb-issue-focus[data-narrow="true"] .ghb-minimap-label {
    width: 54px;
    font-size: 9px;
  }

  /* --- Issue 详情抽屉 (read-only skeleton) --- */

  .ghb-drawer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(15, 23, 32, 0.32);
  }

  .ghb-drawer-backdrop[hidden] {
    display: none;
  }

  .ghb-drawer {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    width: min(560px, 92%);
    border-left: 1px solid var(--ghb-line);
    background: var(--ghb-surface);
    box-shadow: -8px 0 28px var(--ghb-shadow);
  }

  .ghb-drawer[hidden] {
    display: none;
  }

  .ghb-drawer-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--ghb-line-soft);
    flex-shrink: 0;
  }

  .ghb-drawer-title {
    flex: 1 1 100%;
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 14px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-drawer-meta {
    flex: 1 1 auto;
    min-width: 0;
  }

  .ghb-drawer-labels {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 3px 10px;
  }

  .ghb-drawer-no-labels {
    font-size: 11px;
    color: var(--ghb-muted);
  }

  .ghb-drawer-actions {
    display: flex;
    gap: 6px;
    margin-left: auto;
  }

  .ghb-drawer-refresh,
  .ghb-drawer-open,
  .ghb-drawer-close {
    padding: 3px 10px;
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.08);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-drawer-refresh:hover:not(:disabled),
  .ghb-drawer-open:hover,
  .ghb-drawer-close:hover {
    background: rgba(127, 127, 127, 0.16);
  }

  .ghb-drawer-refresh:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .ghb-drawer-body {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: auto;
    overflow-x: hidden;
    padding: 14px 16px 24px;
  }

  .ghb-drawer-status {
    flex: 1 1 100%;
    margin: 0;
    font-size: 11px;
    color: var(--ghb-muted);
  }

  .ghb-drawer-status[hidden] {
    display: none;
  }

  .ghb-drawer-state {
    margin: 0 0 10px;
    font-size: 11px;
    color: var(--ghb-muted);
  }

  .ghb-drawer-section {
    margin-bottom: 16px;
  }

  .ghb-drawer-section-title {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--ghb-muted);
  }

  .ghb-drawer-loading,
  .ghb-drawer-empty {
    margin: 0;
    font-size: 12px;
    color: var(--ghb-muted);
  }

  .ghb-drawer-error {
    margin: 0 0 6px;
    padding: 8px 10px;
    border: 1px solid var(--ghb-error-border);
    border-radius: 8px;
    background: var(--ghb-error-bg);
    color: var(--ghb-error);
    font-size: 12px;
  }

  .ghb-drawer-hint {
    margin: 0;
    font-size: 11px;
    color: var(--ghb-muted);
  }

  .ghb-drawer-comment {
    margin-bottom: 10px;
    padding: 8px 10px;
    border: 1px solid var(--ghb-line-soft);
    border-radius: 8px;
  }

  .ghb-drawer-comment-head {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 6px;
  }

  .ghb-drawer-comment-author {
    font-size: 12px;
    font-weight: 600;
  }

  .ghb-drawer-comment-time {
    font-size: 10px;
    color: var(--ghb-muted);
  }

  /* --- PR 详情抽屉 Variant B 双栏分屏工作台 --- */

  /* The panel surface is a narrow sidebar: the drawer covers it edge to edge. */
  .ghb-drawer[data-surface="panel"] {
    width: 100%;
    border-left: 0;
  }

  /* Wide editor surfaces get the two-column workbench with room for diffs. */
  .ghb-drawer[data-layout="wide"] {
    width: min(880px, 96%);
  }

  .ghb-drawer-branch {
    flex: 1 1 100%;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: var(--ghb-accent-2);
  }

  .ghb-drawer-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .ghb-drawer-badges[hidden] {
    display: none;
  }

  .ghb-drawer-pr-state,
  .ghb-drawer-review {
    padding: 0 7px;
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-size: 10.5px;
    white-space: nowrap;
  }

  .ghb-drawer-pr-state[data-value="open"] {
    color: var(--ghb-ok-strong);
    border-color: var(--ghb-ok-border);
  }

  .ghb-drawer-pr-state[data-value="merged"] {
    color: var(--ghb-stack);
    border-color: var(--ghb-stack-border);
  }

  .ghb-drawer-pr-state[data-value="closed"] {
    color: var(--ghb-danger);
    border-color: var(--ghb-danger-border);
  }

  .ghb-drawer-review[data-value="approved"] {
    color: var(--ghb-ok-strong);
    border-color: var(--ghb-ok-border);
  }

  .ghb-drawer-review[data-value="pending"] {
    color: var(--ghb-warn);
    border-color: var(--ghb-warn-border);
  }

  .ghb-drawer-review[data-value="changes_requested"] {
    color: var(--ghb-danger);
    border-color: var(--ghb-danger-border);
  }

  .ghb-drawer-review[data-value="none"] {
    color: var(--ghb-muted);
    opacity: 0.85;
  }

  .ghb-drawer-meta-line {
    margin: 0 0 8px;
    font-size: 11.5px;
    color: var(--ghb-muted);
  }

  .ghb-drawer-tabs {
    display: none;
    gap: 4px;
    padding: 8px 14px 0;
    flex-shrink: 0;
  }

  .ghb-drawer[data-layout="narrow"] .ghb-drawer-tabs {
    display: flex;
  }

  .ghb-drawer-tab {
    padding: 3px 12px;
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: transparent;
    color: var(--ghb-muted);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-drawer-tab[aria-selected="true"] {
    background: var(--ghb-accent-bg);
    border-color: var(--ghb-accent-border);
    color: var(--ghb-accent);
    font-weight: 600;
  }

  .ghb-drawer-tab[hidden] {
    display: none;
  }

  .ghb-drawer-workbench {
    min-width: 0;
    max-width: 100%;
  }

  .ghb-drawer[data-layout="wide"] .ghb-drawer-workbench {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr);
    gap: 16px;
    align-items: start;
  }

  .ghb-drawer-main,
  .ghb-drawer-side {
    min-width: 0;
    max-width: 100%;
  }

  /* The right column stays within reach while a long body or diff scrolls. */
  .ghb-drawer[data-layout="wide"] .ghb-drawer-side {
    position: sticky;
    top: 0;
    max-height: calc(100vh - 120px);
    overflow: auto;
    overflow-x: hidden;
  }

  /* Narrow panels read one column at a time; the tabs choose which one. */
  .ghb-drawer[data-layout="narrow"] .ghb-drawer-body[data-tab="body"] .ghb-drawer-side,
  .ghb-drawer[data-layout="narrow"] .ghb-drawer-body[data-tab="discussion"] .ghb-drawer-main {
    display: none;
  }

  .ghb-drawer[data-layout="narrow"] .ghb-drawer-body[data-tab="files"] .ghb-drawer-side,
  .ghb-drawer[data-layout="narrow"]
    .ghb-drawer-body[data-tab="files"]
    .ghb-drawer-main
    .ghb-drawer-section:not(.ghb-drawer-files) {
    display: none;
  }

  .ghb-drawer[data-layout="narrow"] .ghb-drawer-workbench {
    display: block;
  }

  .ghb-drawer-review-state {
    flex: none;
    padding: 0 6px;
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-size: 10px;
    color: var(--ghb-muted);
    white-space: nowrap;
  }

  /* --- 抽屉评论与 PR 评审写操作 --- */

  .ghb-comment-input,
  .ghb-review-body {
    width: 100%;
    min-height: 64px;
    padding: 8px 10px;
    border: 1px solid var(--ghb-line);
    border-radius: 8px;
    background: var(--ghb-surface);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 12px;
    resize: vertical;
  }

  .ghb-comment-input:focus,
  .ghb-review-body:focus {
    outline: 2px solid var(--ghb-ring);
    outline-offset: 0;
    border-color: var(--ghb-accent-border);
  }

  .ghb-comment-actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 8px;
  }

  .ghb-comment-submit,
  .ghb-review-submit {
    padding: 4px 14px;
    border: 1px solid var(--ghb-accent-border);
    border-radius: 6px;
    background: var(--ghb-accent-bg);
    color: var(--ghb-accent);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  .ghb-comment-submit:hover:not(:disabled),
  .ghb-review-submit:hover:not(:disabled) {
    background: var(--ghb-accent-bg-hover);
  }

  .ghb-comment-submit:disabled,
  .ghb-review-submit:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .ghb-review-form {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .ghb-review-options {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
  }

  .ghb-review-choice {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    cursor: pointer;
  }

  .ghb-review-choice-disabled {
    color: var(--ghb-muted);
    cursor: not-allowed;
  }

  .ghb-review-blocked {
    margin: 0;
    padding: 6px 8px;
    border: 1px solid var(--ghb-warn-border);
    border-radius: 8px;
    background: var(--ghb-warn-bg-soft);
    color: var(--ghb-warn);
    font-size: 11px;
  }

  .ghb-mutation-error {
    margin-top: 8px;
    padding: 8px 10px;
    border: 1px solid var(--ghb-error-border);
    border-radius: 8px;
    background: var(--ghb-error-bg);
  }

  .ghb-mutation-error[hidden] {
    display: none;
  }

  .ghb-mutation-error-text {
    margin: 0 0 6px;
    color: var(--ghb-error);
    font-size: 12px;
  }

  .ghb-mutation-error-hint {
    margin: 0 0 8px;
    color: var(--ghb-muted);
    font-size: 11px;
  }

  .ghb-mutation-open {
    padding: 3px 10px;
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.08);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-mutation-open:hover {
    background: rgba(127, 127, 127, 0.16);
  }

  /* --- 抽屉 Markdown --- */

  .ghb-drawer-md .ghb-md-heading {
    margin: 10px 0 6px;
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-drawer-md h1.ghb-md-heading { font-size: 15px; }
  .ghb-drawer-md h2.ghb-md-heading { font-size: 14px; }
  .ghb-drawer-md h3.ghb-md-heading,
  .ghb-drawer-md h4.ghb-md-heading,
  .ghb-drawer-md h5.ghb-md-heading,
  .ghb-drawer-md h6.ghb-md-heading { font-size: 13px; }

  .ghb-drawer-md .ghb-md-text {
    margin: 0 0 8px;
    font-size: 12.5px;
    line-height: 1.6;
    word-break: break-word;
  }

  .ghb-drawer-md .ghb-md-empty {
    margin: 0;
    font-size: 12px;
    color: var(--ghb-muted);
  }

  .ghb-drawer-md .ghb-md-list {
    margin: 0 0 8px;
    padding-left: 20px;
    font-size: 12.5px;
    line-height: 1.6;
  }

  .ghb-drawer-md .ghb-md-list .ghb-md-list {
    margin: 3px 0 3px;
  }

  .ghb-drawer-md .ghb-md-item {
    margin: 2px 0;
    word-break: break-word;
  }

  .ghb-drawer-md .ghb-md-task-item {
    list-style: none;
    margin-left: -16px;
  }

  .ghb-drawer-md .ghb-md-checkbox {
    margin-right: 6px;
    accent-color: var(--ghb-ok-strong);
  }

  .ghb-drawer-md .ghb-md-strong {
    font-weight: 600;
    color: ${FOREGROUND};
  }

  .ghb-drawer-md .ghb-md-em {
    font-style: italic;
  }

  .ghb-drawer-md .ghb-md-del {
    text-decoration: line-through;
    color: var(--ghb-muted);
  }

  .ghb-drawer-md .ghb-md-hr {
    margin: 12px 0;
    border: 0;
    border-top: 1px solid var(--ghb-line-soft);
  }

  .ghb-drawer-md .ghb-md-quote {
    margin: 0 0 8px;
    padding: 4px 10px;
    border-left: 3px solid var(--ghb-line);
    background: rgba(127, 127, 127, 0.05);
    border-radius: 0 4px 4px 0;
    color: var(--ghb-muted);
  }

  .ghb-drawer-md .ghb-md-quote > :last-child {
    margin-bottom: 0;
  }

  .ghb-drawer-md .ghb-md-table-wrap {
    margin: 0 0 10px;
    overflow-x: auto;
    border: 1px solid var(--ghb-line-soft);
    border-radius: 6px;
  }

  .ghb-drawer-md .ghb-md-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    line-height: 1.5;
  }

  .ghb-drawer-md .ghb-md-th,
  .ghb-drawer-md .ghb-md-td {
    padding: 6px 10px;
    border-bottom: 1px solid var(--ghb-line-soft);
    border-right: 1px solid var(--ghb-line-soft);
    text-align: left;
    vertical-align: top;
    word-break: break-word;
  }

  .ghb-drawer-md .ghb-md-th:last-child,
  .ghb-drawer-md .ghb-md-td:last-child {
    border-right: 0;
  }

  .ghb-drawer-md .ghb-md-table tbody tr:last-child .ghb-md-td {
    border-bottom: 0;
  }

  .ghb-drawer-md .ghb-md-th {
    font-weight: 600;
    color: ${FOREGROUND};
    background: rgba(127, 127, 127, 0.08);
    white-space: nowrap;
  }

  .ghb-drawer-md .ghb-md-table tbody tr:nth-child(even) {
    background: rgba(127, 127, 127, 0.03);
  }

  .ghb-drawer-md .ghb-md-img {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 6px 0;
    border-radius: 6px;
    border: 1px solid var(--ghb-line-soft);
  }

  .ghb-drawer-md .ghb-md-code {
    margin: 0 0 8px;
    padding: 8px 10px;
    overflow: auto;
    border: 1px solid var(--ghb-line-soft);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.08);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    line-height: 1.5;
    white-space: pre;
  }

  .ghb-drawer-md .ghb-md-inline-code {
    padding: 1px 4px;
    border-radius: 4px;
    background: rgba(127, 127, 127, 0.14);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
  }

  .ghb-drawer-md .ghb-md-link {
    color: var(--ghb-accent-3);
    text-decoration: underline;
    word-break: break-all;
  }

  /* --- 抽屉顶部局部关系图与跳转历史（#51，可视化 1 跳图替代扁平 chips） --- */

  .ghb-drawer-relations {
    flex: 1 1 100%;
    min-width: 0;
    padding-top: 4px;
    flex-shrink: 0;
  }

  .ghb-drawer-relations[hidden] {
    display: none;
  }

  .ghb-drawer-graph-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }

  .ghb-drawer-graph-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    font-weight: 600;
    color: var(--ghb-muted);
  }

  .ghb-drawer-graph-toggle {
    flex: none;
    padding: 2px 8px;
    border: 1px solid var(--ghb-line);
    border-radius: 5px;
    background: transparent;
    color: var(--ghb-muted);
    font: inherit;
    font-size: 10.5px;
    cursor: pointer;
  }

  .ghb-drawer-graph-toggle:hover {
    border-color: var(--ghb-accent-border);
    color: var(--ghb-accent);
  }

  .ghb-drawer-graph-body {
    max-height: 176px;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    padding: 8px 10px;
    border: 1px solid var(--ghb-line-soft);
    border-radius: 8px;
    background: rgba(127, 127, 127, 0.04);
  }

  .ghb-drawer-graph-body[hidden] {
    display: none;
  }

  /* 所属父级：层级归属单独一条，不再混进执行顺序的上游被阻堆里。 */
  .ghb-head-top {
    flex: 1 1 100%;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-width: 0;
  }

  .ghb-head-top .ghb-refresh {
    margin-left: auto;
  }

  .ghb-head-filter {
    flex: 1 1 100%;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-width: 0;
  }

  .ghb-head-filter .ghb-search {
    flex: 1 1 160px;
    max-width: 340px;
  }

  .ghb-head-filter .ghb-search-input {
    width: 100%;
  }

  .ghb-drawer-graph-parent,
  .ghb-drawer-graph-pr {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;
    margin-bottom: 8px;
    padding: 4px 8px;
    border: 1px solid var(--ghb-line-soft);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.06);
  }

  .ghb-drawer-graph-parent-label {
    flex: none;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--ghb-muted);
  }

  .ghb-drawer-graph-parent .ghb-drawer-graph-node-wrap {
    flex: 1 1 auto;
    min-width: 120px;
    width: auto;
  }

  /* 父级用中性描边区别于被阻的红色；已关闭节点降透明度 + 删除线 + ✓。 */
  .ghb-drawer-graph-node--parent.ghb-rel-in {
    color: var(--ghb-accent);
    border-color: var(--ghb-accent-border);
    background: var(--ghb-accent-bg-chip);
  }

  .ghb-drawer-graph-node--pr {
    color: var(--ghb-pr-ink);
    border-color: var(--ghb-pr-border);
    background: var(--ghb-pr-bg);
  }

  .ghb-drawer-graph-node--soft {
    border-style: dashed;
  }

  .ghb-drawer-graph-node--closed {
    opacity: 0.62;
  }

  .ghb-drawer-graph-node--closed .ghb-drawer-graph-node-tag {
    text-decoration: line-through;
  }

  .ghb-drawer-graph-node-done {
    flex: none;
    font-weight: 700;
  }

  .ghb-drawer-graph-stage {
    position: relative;
    display: flex;
    align-items: center;
    gap: 28px;
    min-width: 100%;
    width: max-content;
    min-height: 44px;
  }

  .ghb-drawer-graph-stage[data-sides="up"] .ghb-drawer-graph-col--down,
  .ghb-drawer-graph-stage[data-sides="down"] .ghb-drawer-graph-col--up {
    display: none;
  }

  .ghb-drawer-graph-col {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 5px;
    flex: 1 0 185px;
    max-width: 300px;
    min-width: 185px;
  }

  .ghb-drawer-graph-col--center {
    flex: none;
    min-width: 0;
    max-width: none;
    align-items: center;
    justify-content: center;
  }

  .ghb-drawer-graph-node-wrap {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    width: 100%;
  }

  .ghb-drawer-graph-node-wrap > .ghb-drawer-graph-node {
    flex: 1 1 auto;
    min-width: 0;
  }

  .ghb-drawer-graph-expand {
    flex: none;
    height: 22px;
    padding: 0 6px;
    border: 1px solid var(--ghb-accent-border);
    border-radius: 999px;
    background: var(--ghb-accent-bg);
    color: var(--ghb-accent);
    font: inherit;
    font-size: 10px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
  }

  .ghb-drawer-graph-expand:hover {
    filter: brightness(1.08);
  }

  .ghb-drawer-graph-expand[data-expanded="true"] {
    background: transparent;
    color: var(--ghb-muted);
    border-color: var(--ghb-line);
  }

  .ghb-drawer-graph-col-head {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--ghb-faint);
  }

  .ghb-drawer-graph-empty {
    font-size: 10.5px;
    color: var(--ghb-faint);
  }

  .ghb-drawer-graph-node {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    height: auto;
    min-height: 24px;
    padding: 3px 8px;
    text-align: left;
  }

  .ghb-drawer-graph-node-tag {
    flex: none;
    font-weight: 600;
    white-space: nowrap;
  }

  .ghb-drawer-graph-node-text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0.88;
    font-weight: 400;
  }

  .ghb-drawer-graph-node--center {
    padding: 6px 12px;
    border: 2px solid var(--ghb-accent-border);
    border-radius: 8px;
    background: var(--ghb-accent-bg);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 140px;
  }

  .ghb-drawer-graph-edges {
    position: absolute;
    inset: 0;
    z-index: 0;
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
  }

  .ghb-drawer-graph-edge {
    fill: none;
    stroke-width: 1.5;
    stroke-linecap: round;
  }

  .ghb-drawer-graph-edge--hard {
    stroke: var(--ghb-accent);
  }

  .ghb-drawer-graph-edge--soft {
    stroke: var(--ghb-soft-line);
    stroke-dasharray: 4 3;
  }

  .ghb-drawer-graph-dot--hard {
    fill: var(--ghb-accent);
  }

  .ghb-drawer-graph-dot--soft {
    fill: var(--ghb-soft-line);
  }

  .ghb-drawer-rel-chip {
    max-width: 100%;
  }

  .ghb-drawer-rel-external {
    display: inline-flex;
    flex: none;
    align-items: center;
    max-width: 100%;
    height: 16px;
    padding: 0 5px;
    overflow: hidden;
    border: 1px dashed var(--ghb-line);
    border-radius: 4px;
    background: transparent;
    color: var(--ghb-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    line-height: 1;
    white-space: nowrap;
    text-overflow: ellipsis;
    cursor: pointer;
  }

  .ghb-drawer-rel-external:hover {
    text-decoration: underline;
  }

  .ghb-drawer-rel-more {
    flex: none;
    height: 16px;
    padding: 0 6px;
    border: 1px solid var(--ghb-line);
    border-radius: 4px;
    background: rgba(127, 127, 127, 0.08);
    color: var(--ghb-muted);
    font: inherit;
    font-size: 9.5px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
  }

  .ghb-drawer-rel-more:hover {
    background: rgba(127, 127, 127, 0.16);
  }

  .ghb-drawer-back,
  .ghb-drawer-forward {
    padding: 3px 10px;
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: rgba(127, 127, 127, 0.08);
    color: ${FOREGROUND};
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-drawer-back:hover:not(:disabled),
  .ghb-drawer-forward:hover:not(:disabled) {
    background: rgba(127, 127, 127, 0.16);
  }

  .ghb-drawer-back:disabled,
  .ghb-drawer-forward:disabled {
    cursor: default;
    opacity: 0.45;
  }

  /* --- PR 改动文件与 Diff (#44) --- */

  .ghb-files-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .ghb-file {
    border: 1px solid var(--ghb-line-soft);
    border-radius: 8px;
    overflow: hidden;
  }

  .ghb-file-head {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 7px 10px;
    background: rgba(127, 127, 127, 0.06);
    border-bottom: 1px solid var(--ghb-line-soft);
  }

  .ghb-file-name {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    font-weight: 600;
  }

  .ghb-file-status {
    flex: none;
    padding: 0 6px;
    border: 1px solid var(--ghb-line);
    border-radius: 999px;
    font-size: 10px;
    color: var(--ghb-muted);
    white-space: nowrap;
  }

  .ghb-file-status[data-status="added"] {
    color: var(--ghb-ok-strong);
    border-color: var(--ghb-ok-border);
  }

  .ghb-file-status[data-status="removed"] {
    color: var(--ghb-danger);
    border-color: var(--ghb-danger-border);
  }

  .ghb-file-status[data-status="renamed"] {
    color: var(--ghb-accent);
    border-color: var(--ghb-accent-border);
  }

  .ghb-file-stats {
    flex: none;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--ghb-muted);
    white-space: nowrap;
  }

  .ghb-file-hint {
    flex: 1 1 100%;
    font-size: 10.5px;
    color: var(--ghb-muted);
  }

  .ghb-file-toggle,
  .ghb-file-external,
  .ghb-files-more,
  .ghb-inline-open {
    flex: none;
    padding: 2px 9px;
    border: 1px solid var(--ghb-line);
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }

  .ghb-file-toggle:hover,
  .ghb-file-external:hover,
  .ghb-files-more:hover,
  .ghb-inline-open:hover {
    background: rgba(127, 127, 127, 0.12);
  }

  .ghb-file-toggle:disabled,
  .ghb-files-more:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .ghb-file[data-collapsed="true"] .ghb-file-diff {
    display: none;
  }

  .ghb-file-diff {
    overflow-x: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    line-height: 1.55;
  }

  .ghb-diff-line {
    display: flex;
    min-width: max-content;
  }

  .ghb-diff-hunk {
    padding: 2px 10px;
    background: rgba(60, 107, 147, 0.1);
    color: var(--ghb-accent-2);
  }

  .ghb-diff-noeol {
    padding: 2px 10px;
    color: var(--ghb-muted);
    font-style: italic;
  }

  .ghb-diff-no {
    flex: none;
    width: 36px;
    padding: 0 8px 0 0;
    text-align: right;
    color: var(--ghb-faint);
    user-select: none;
  }

  .ghb-diff-text {
    flex: 1;
    padding-right: 10px;
    white-space: pre;
  }

  .ghb-diff-add {
    background: var(--ghb-ok-bg);
  }

  .ghb-diff-add .ghb-diff-text {
    color: var(--ghb-ok-strong);
  }

  .ghb-diff-del {
    background: var(--ghb-error-bg);
  }

  .ghb-diff-del .ghb-diff-text {
    color: var(--ghb-danger);
  }

  .ghb-file-comments {
    padding: 8px 10px 4px;
    border-top: 1px dashed var(--ghb-line);
  }

  .ghb-file-comments-title {
    margin: 0 0 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--ghb-muted);
  }

  .ghb-inline-comment {
    margin-bottom: 8px;
    padding: 7px 9px;
    border: 1px solid var(--ghb-line-soft);
    border-left: 3px solid var(--ghb-accent);
    border-radius: 6px;
  }

  .ghb-inline-comment-head {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
    margin-bottom: 5px;
  }

  .ghb-inline-badge {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    font-weight: 600;
    color: var(--ghb-accent);
  }

  .ghb-files-more-wrap {
    margin-top: 10px;
  }

  .ghb-files-more-wrap:empty {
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
  // The background stays with the stylesheet so the dark fallback can follow the theme.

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
