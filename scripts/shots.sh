#!/bin/sh
# Reproduce docs/shots/ from the plugin's synthetic demo data.
#
#   scripts/shots.sh            all shots
#   scripts/shots.sh rail       only names containing "rail"
#
# The dev plugin must be approved once:
#   orca plugin dev load . --approve <fingerprint>
#
# `board.setUiState` writes storage but an already-open page never re-reads it,
# so every shot writes the state first, then reloads the editor tab and only
# then captures. See the comments on `shot_board`.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
ORCA=${ORCA_CLI_COMMAND:-orca}
KEY=$(jq -r '.publisher + "." + .id' "$ROOT/orca-plugin.json")
FILTER=${1:-}
WEBP_QUALITY=${WEBP_QUALITY:-82}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cd "$ROOT"

if ! command -v "$ORCA" >/dev/null 2>&1; then
  echo "orca CLI not found; set ORCA_CLI_COMMAND or install Orca" >&2
  exit 1
fi

if ! command -v cwebp >/dev/null 2>&1; then
  echo "cwebp not found; install webp (brew install webp)" >&2
  exit 1
fi

# The per-shot state requests go to a running worker, so make sure one exists
# before the first shot (a no-op when the folder is already loaded).
"$ORCA" plugin dev load "$ROOT" >/dev/null 2>&1 || true
sleep 0.5

match() {
  [ -z "$FILTER" ] && return 0
  case "$1" in *"$FILTER"*) return 0 ;; esac
  return 1
}

# `dev load` returns before the worker answers, so a request right after it can
# still land on a cold plugin. Retry until the handler responds.
request() {
  tries=0
  while :; do
    if out=$("$ORCA" plugin dev request . "$1" --data "$2" 2>/dev/null) &&
      printf '%s' "$out" | jq -e '.ok == true' >/dev/null 2>&1; then
      return 0
    fi
    tries=$((tries + 1))
    if [ "$tries" -ge 20 ]; then
      echo "request $1 failed" >&2
      return 1
    fi
    sleep 0.5
  done
}

# The board reads its layout once, when the page mounts, so a shot must reload
# the page after writing the state. Touch a source file and reload the dev
# plugin: the open editor tab reloads and reads the fresh storage.
#
# Shots capture the editor rather than the panel. An editor page is opened once
# and reloaded in place; panel pages accumulate across remounts until the host
# refuses the plugin's requests ("too many panel requests") and the board paints
# its error card instead of the view.
shot_settled() {
  python3 - "$1" <<'PY'
import sys, warnings
from PIL import Image
warnings.filterwarnings('ignore')
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
# A failed shot is either the host's pink error card or the blank loading state.
# The card sits at this fixed spot; tinted rows elsewhere in the view do not.
box = (int(w * 0.305), int(h * 0.14), int(w * 0.69), int(h * 0.27))
card = list(im.crop(box).getdata())
pink = sum(1 for r, g, b in card if r > 248 and 235 < g < 250 and 235 < b < 250 and r - b > 3)
body = im.crop((0, 120, w, min(h, 860)))
ink = sum(1 for r, g, b in body.getdata() if r < 200 or g < 200 or b < 200)
sys.exit(0 if pink / len(card) < 0.30 and ink > 3000 else 1)
PY
}

OPENED=0
shot_board() {
  name=$1
  width=$2
  height=$3
  state=$4
  demo=${5:-'{"on":true}'}
  match "$name" || return 0
  request board.setDemo "$demo"
  request board.setUiState "$state"
  mkdir -p .orca
  [ -f .orca/board.ghboard ] || printf '{"orcaGithubBoard":1}\n' > .orca/board.ghboard
  touch src/editor.ts
  "$ORCA" plugin dev reload "$ROOT" >/dev/null 2>&1 || true
  # The reload restarts the worker; start it with a direct request so the
  # reloaded page's own board.get does not wait on a cold process.
  tries=0
  until "$ORCA" plugin dev request "$ROOT" board.get --data '{}' >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge 5 ]; then break; fi
    sleep 1
  done
  if [ "$OPENED" -eq 0 ]; then
    "$ORCA" plugin open "$KEY" --editor .orca/board.ghboard >/dev/null 2>&1 || true
    OPENED=1
  fi
  # The reload reopens the page; board.get answers after that, so let it settle.
  sleep 4
  raw="$TMP/$name.png"
  tries=0
  while :; do
    "$ORCA" plugin shot "$KEY" --editor .orca/board.ghboard --width "$width" --height "$height" --out "$raw" --json >/dev/null 2>&1 || true
    if [ -f "$raw" ] && shot_settled "$raw"; then
      break
    fi
    tries=$((tries + 1))
    if [ "$tries" -ge 3 ]; then
      echo "shot $name failed" >&2
      return 1
    fi
    sleep 3
  done
  cwebp -quiet -q "$WEBP_QUALITY" -metadata none "$raw" -o "docs/shots/$name"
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

shot_board issues-tree-wide.webp 1200 889 "$TREE"
shot_board issues-tree-narrow.webp 380 889 "$TREE"
shot_board issues-tree-panel-500.webp 500 889 "$TREE"
shot_board issues-focus-wide.webp 1200 889 "$FOCUS"
shot_board issues-focus-narrow.webp 380 889 "$FOCUS"
shot_board issues-lines-wide.webp 1200 889 "$LINES"
shot_board issues-lines-pinned-wide.webp 1200 889 "$PINNED"
shot_board issues-rail-wide.webp 1200 889 "$RAIL"
shot_board issues-rail-active-wide.webp 1200 889 "$RAIL_ACTIVE"
shot_board issues-rail-narrow.webp 380 889 "$RAIL"
shot_board issues-order-narrow.webp 380 889 "$ORDER"
shot_board pr-tree-wide.webp 1200 889 "$PR_TREE"
shot_board pr-tree-narrow.webp 380 889 "$PR_TREE"
shot_board pr-focus-wide.webp 1200 889 "$PR_FOCUS"
shot_board pr-focus-narrow.webp 380 889 "$PR_FOCUS"
shot_board empty.webp 1200 889 "$TREE" '{"on":true,"variant":"empty"}'
shot_board stale.webp 1200 889 "$TREE" '{"on":true,"variant":"stale"}'
shot_board issues-order-wide.webp 1200 1500 "$ORDER"

# The cycle detail is a crop of the tall execution-order shot.
if match issues-order-cycle.webp && python3 -c 'import PIL' >/dev/null 2>&1; then
  WEBP_QUALITY=$WEBP_QUALITY python3 - <<'PY'
import os
from PIL import Image
quality = int(os.environ.get('WEBP_QUALITY', '82'))
im = Image.open('docs/shots/issues-order-wide.webp')
im.crop((0, 900, im.width, 1430)).save('docs/shots/issues-order-cycle.webp', quality=quality, method=6)
print('shot issues-order-cycle.webp')
PY
fi
