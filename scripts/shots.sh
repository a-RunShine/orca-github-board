#!/bin/sh
# Reproduce docs/shots/ from the plugin's synthetic demo data.
#
#   scripts/shots.sh            all shots
#   scripts/shots.sh rail       only names containing "rail"
#
# The dev plugin must be approved once:
#   orca plugin dev load . --approve <fingerprint>
#
# `board.setUiState` writes storage but does not update an already-open panel,
# so every shot starts from a fresh panel: unload, load, set state, shoot twice.
# The second shot is the one that must succeed; the first warms the page.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
ORCA=${ORCA_CLI_COMMAND:-orca}
KEY=local.github-board
FILTER=${1:-}

cd "$ROOT"

if ! command -v "$ORCA" >/dev/null 2>&1; then
  echo "orca CLI not found; set ORCA_CLI_COMMAND or install Orca" >&2
  exit 1
fi

match() {
  [ -z "$FILTER" ] && return 0
  case "$1" in *"$FILTER"*) return 0 ;; esac
  return 1
}

request() {
  "$ORCA" plugin dev request . "$1" --data "$2" >/dev/null 2>&1 || true
}

reset_demo() {
  demo=$1
  [ -n "$demo" ] || demo='{"on":true}'
  "$ORCA" plugin dev unload "$ROOT" >/dev/null 2>&1 || true
  "$ORCA" plugin dev load "$ROOT" >/dev/null
  request board.setDemo "$demo"
}

shot_panel() {
  name=$1
  width=$2
  state=$3
  demo=${4:-'{"on":true}'}
  match "$name" || return 0
  reset_demo "$demo"
  request board.setUiState "$state"
  "$ORCA" plugin shot "$KEY" --panel board --width "$width" --out "docs/shots/$name" --json >/dev/null 2>&1 || true
  if ! "$ORCA" plugin shot "$KEY" --panel board --width "$width" --out "docs/shots/$name" --json >/dev/null 2>&1; then
    echo "shot $name failed" >&2
    return 1
  fi
  echo "shot $name"
}

shot_editor() {
  name=$1
  width=$2
  height=$3
  state=$4
  match "$name" || return 0
  reset_demo '{"on":true}'
  request board.setUiState "$state"
  mkdir -p .orca
  [ -f .orca/board.ghboard ] || printf '{"orcaGithubBoard":1}\n' > .orca/board.ghboard
  "$ORCA" plugin open "$KEY" --editor .orca/board.ghboard >/dev/null 2>&1 || true
  # The editor shot captures the first paint; give board.get time to answer.
  sleep 8
  if ! "$ORCA" plugin shot "$KEY" --editor .orca/board.ghboard --width "$width" --height "$height" --out "docs/shots/$name" --json >/dev/null 2>&1; then
    echo "shot $name failed" >&2
    return 1
  fi
  echo "shot $name"
}

TREE='{"view":"issue","issueLayout":"tree","issueLines":false,"issueRail":false,"issuePinned":null}'
FOCUS='{"view":"issue","issueLayout":"focus","focus":{"issue":108}}'
LINES='{"view":"issue","issueLayout":"tree","issueLines":true,"issueRail":false,"issuePinned":null}'
PINNED='{"view":"issue","issueLayout":"tree","issueLines":true,"issueRail":false,"issuePinned":106}'
RAIL='{"view":"issue","issueLayout":"tree","issueLines":false,"issueRail":true,"issuePinned":null}'
RAIL_ACTIVE='{"view":"issue","issueLayout":"tree","issueLines":true,"issueRail":true,"issuePinned":106}'
ORDER='{"view":"issue","issueLayout":"order"}'
PR_TREE='{"view":"pr","prLayout":"tree"}'
PR_FOCUS='{"view":"pr","prLayout":"focus","focus":{"pr":202}}'

shot_panel issues-tree-wide.png 1200 "$TREE"
shot_panel issues-tree-narrow.png 380 "$TREE"
shot_panel issues-tree-panel-500.png 500 "$TREE"
shot_panel issues-focus-wide.png 1200 "$FOCUS"
shot_panel issues-focus-narrow.png 380 "$FOCUS"
shot_panel issues-lines-wide.png 1200 "$LINES"
shot_panel issues-lines-pinned-wide.png 1200 "$PINNED"
shot_panel issues-rail-wide.png 1200 "$RAIL"
shot_panel issues-rail-active-wide.png 1200 "$RAIL_ACTIVE"
shot_panel issues-rail-narrow.png 380 "$RAIL"
shot_panel issues-order-narrow.png 380 "$ORDER"
shot_panel pr-tree-wide.png 1200 "$PR_TREE"
shot_panel pr-tree-narrow.png 380 "$PR_TREE"
shot_panel pr-focus-wide.png 1200 "$PR_FOCUS"
shot_panel pr-focus-narrow.png 380 "$PR_FOCUS"
shot_panel empty.png 1200 "$TREE" '{"on":true,"variant":"empty"}'
shot_panel stale.png 1200 "$TREE" '{"on":true,"variant":"stale"}'
shot_editor issues-order-wide.png 1200 1500 "$ORDER"

# The cycle detail is a crop of the tall execution-order shot.
if match issues-order-cycle.png && python3 -c 'import PIL' >/dev/null 2>&1; then
  python3 - <<'PY'
from PIL import Image
im = Image.open('docs/shots/issues-order-wide.png')
im.crop((0, 900, im.width, 1430)).save('docs/shots/issues-order-cycle.png')
print('shot issues-order-cycle.png')
PY
fi
