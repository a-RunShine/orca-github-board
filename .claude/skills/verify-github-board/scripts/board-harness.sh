#!/bin/sh
# Verification harness for the "I wanna see the issues!" Orca plugin.
#
# It drives the real plugin through Orca's own CLI: the panel is rendered by
# Orca, the worker answers the same plugin.request bridge the panel uses, and
# screenshots are taken with `orca plugin shot`. No GitHub token or network is
# needed because the harness runs on the plugin's built-in demo fixture.
#
# Subcommands:
#   launch [--approve <fingerprint>]  load the dev plugin, open its panel, seed demo mode
#   doctor                            read-only health/readiness checks (exit 0 = healthy)
#   shoot <name> [width]              remount the panel and capture evidence/<name>.png
#   set-worker <method> <json>        call a worker handler and record its JSON reply
#   evidence-dir                      print the current run's evidence directory
#   cleanup                           reset demo/UI state, unload the plugin if launch loaded it
#
# Environment:
#   ORCA_CLI_COMMAND  orca CLI binary (default: orca)
#   RUN_ID            evidence directory name (default: timestamp)
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../../.." && pwd)
ORCA=${ORCA_CLI_COMMAND:-orca}
KEY=a-runshine.github-board
MANIFEST_VERSION=$(jq -r '.version' "$ROOT/orca-plugin.json")
VERIFY_ROOT="$ROOT/.orca/verify"

die() {
  echo "verify-board: $*" >&2
  exit 1
}

need_tool() {
  command -v "$1" >/dev/null 2>&1 || die "missing required tool: $1"
}

current_evidence() {
  [ -f "$VERIFY_ROOT/.current-run" ] || die "no run yet; run: $0 launch [--approve <fingerprint>]"
  printf '%s/%s\n' "$VERIFY_ROOT" "$(cat "$VERIFY_ROOT/.current-run")"
}

# Wait until the worker answers board.get, retrying while a reloaded worker starts.
warm_worker() {
  tries=0
  while [ "$tries" -lt 30 ]; do
    if out=$("$ORCA" plugin dev request "$ROOT" board.get --data '{}' --json 2>/dev/null) &&
      printf '%s' "$out" | jq -e '.ok == true and .result.result.ok == true' >/dev/null 2>&1; then
      return 0
    fi
    tries=$((tries + 1))
    sleep 0.5
  done
  return 1
}

# Remount the panel so it reads the state just written to plugin storage.
remount_panel() {
  touch "$ROOT/src/editor.ts"
  "$ORCA" plugin dev reload "$ROOT" >/dev/null 2>&1 || true
  sleep 1
  warm_worker || die "worker did not answer board.get after reload"
}

# A failed capture is the loading page (almost no ink in the body) or Orca's
# pink error card. Mirrors scripts/shots.sh's shot_settled.
shot_settled() {
  python3 - "$1" <<'PY'
import sys, warnings
from PIL import Image
warnings.filterwarnings('ignore')
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
box = (int(w * 0.305), int(h * 0.14), int(w * 0.69), int(h * 0.27))
card = list(im.crop(box).getdata())
pink = sum(1 for r, g, b in card if r > 248 and 235 < g < 250 and 235 < b < 250 and r - b > 3)
body = im.crop((0, min(110, h // 4), w, min(h, 900)))
ink = sum(1 for r, g, b in body.getdata() if r < 200 or g < 200 or b < 200)
sys.exit(0 if pink / len(card) < 0.30 and ink > 1200 else 1)
PY
}

cmd_launch() {
  need_tool "$ORCA"
  need_tool jq
  need_tool python3
  python3 -c 'import PIL' >/dev/null 2>&1 || die "python3 Pillow is required (used by scripts/shots.sh too)"
  approve=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --approve)
        [ $# -ge 2 ] || die "--approve needs a fingerprint"
        approve=$2
        shift 2
        ;;
      *)
        die "unknown launch argument: $1"
        ;;
    esac
  done

  RUN_ID=${RUN_ID:-$(date +%Y%m%d-%H%M%S)}
  mkdir -p "$VERIFY_ROOT" "$VERIFY_ROOT/$RUN_ID"
  printf '%s\n' "$RUN_ID" >"$VERIFY_ROOT/.current-run"
  EVIDENCE="$VERIFY_ROOT/$RUN_ID"

  existing=$("$ORCA" plugin list --json 2>/dev/null |
    jq -r --arg key "$KEY" '.result.plugins[]? | select(.pluginKey == $key and .isDev == true) | .status' |
    head -n 1)
  loaded_by_run=false
  if [ -z "$existing" ]; then
    loaded_by_run=true
  fi
  jq -n --arg runId "$RUN_ID" --argjson loadedByRun "$loaded_by_run" \
    --arg preexisting "$existing" --arg version "$MANIFEST_VERSION" \
    '{runId: $runId, loadedByRun: $loadedByRun, preexistingStatus: $preexisting, manifestVersion: $version}' \
    >"$EVIDENCE/session.json"

  tmp=$(mktemp)
  trap 'rm -f "$tmp"' EXIT

  load_once() {
    if [ -n "$approve" ]; then
      "$ORCA" plugin dev load "$ROOT" --approve "$approve" --json >"$tmp" 2>&1 || true
    else
      "$ORCA" plugin dev load "$ROOT" --json >"$tmp" 2>&1 || true
    fi
  }

  load_once
  if ! jq -e '.ok == true' "$tmp" >/dev/null 2>&1; then
    code=$(jq -r '.error.code // empty' "$tmp" 2>/dev/null || true)
    if [ "$code" = "approval_required" ] || [ "$code" = "approval_stale" ]; then
      fingerprint=$(jq -r '.error.data.approvalFingerprint // .error.data.fingerprint // empty' "$tmp" 2>/dev/null || true)
      if [ -z "$approve" ] && [ -n "$fingerprint" ]; then
        echo "verify-board: Orca requires approval for this plugin build (fingerprint $fingerprint)." >&2
        echo "verify-board: review the access list, then re-run:" >&2
        echo "  $0 launch --approve $fingerprint" >&2
        exit 3
      fi
      die "plugin approval failed: $(jq -r '.error.message // .' "$tmp" 2>/dev/null || cat "$tmp")"
    fi
    die "plugin dev load failed: $(jq -r '.error.message // .' "$tmp" 2>/dev/null || cat "$tmp")"
  fi
  cp "$tmp" "$EVIDENCE/launch-load.json"

  "$ORCA" plugin open "$KEY" --panel board --json >"$EVIDENCE/launch-open.json" 2>&1 ||
    die "could not open the board panel; see $EVIDENCE/launch-open.json"

  # Seed deterministic offline state: demo fixture on, repo override cleared,
  # default Issue dependency-tree view. This is the board's documented harness.
  warm_worker || die "worker did not answer board.get; see: orca plugin logs $KEY"
  "$ORCA" plugin dev request "$ROOT" board.setRepoOverride --data '{"repo":""}' --json >>"$EVIDENCE/launch-state.json" 2>&1 ||
    die "board.setRepoOverride failed"
  "$ORCA" plugin dev request "$ROOT" board.setDemo --data '{"on":true}' --json >>"$EVIDENCE/launch-state.json" 2>&1 ||
    die "board.setDemo failed"
  "$ORCA" plugin dev request "$ROOT" board.setUiState \
    --data '{"view":"issue","issueLayout":"tree","prLayout":"tree","issueLines":false,"issueRail":false,"issuePinned":null}' \
    --json >>"$EVIDENCE/launch-state.json" 2>&1 || die "board.setUiState failed"

  remount_panel
  echo "launched $KEY $MANIFEST_VERSION"
  echo "evidence: $EVIDENCE"
}

cmd_doctor() {
  need_tool "$ORCA"
  need_tool jq
  fail=0
  say_ok() { printf 'ok   - %s\n' "$1"; }
  say_bad() { printf 'FAIL - %s\n' "$1"; fail=1; }

  version=$("$ORCA" --version 2>/dev/null | head -n 1 || true)
  [ -n "$version" ] && say_ok "orca CLI answers ($version)" || say_bad "orca CLI not reachable"

  list=$("$ORCA" plugin list --json 2>/dev/null || true)
  row=$(printf '%s' "$list" | jq -c --arg key "$KEY" '.result.plugins[]? | select(.pluginKey == $key)' | head -n 1)
  if [ -z "$row" ] || [ "$row" = "null" ]; then
    say_bad "plugin $KEY is not registered on this Orca host"
  else
    echo "$row" | jq -e '.isDev == true' >/dev/null 2>&1 &&
      say_ok "dev plugin loaded" || say_bad "plugin $KEY is not a loaded development folder"
    echo "$row" | jq -e '.status == "running" or .status == "idle"' >/dev/null 2>&1 &&
      say_ok "status is $(echo "$row" | jq -r .status)" || say_bad "plugin status is $(echo "$row" | jq -r .status) (expected running or idle)"
    listed_version=$(echo "$row" | jq -r .version)
    [ "$listed_version" = "$MANIFEST_VERSION" ] &&
      say_ok "version $listed_version matches orca-plugin.json" ||
      say_bad "loaded version $listed_version != manifest $MANIFEST_VERSION"
  fi

  inspect=$("$ORCA" plugin inspect "$ROOT" --json 2>/dev/null || true)
  printf '%s' "$inspect" | jq -e '.result.valid == true' >/dev/null 2>&1 &&
    say_ok "manifest validates" || say_bad "manifest validation failed"

  worker=$("$ORCA" plugin dev request "$ROOT" board.get --data '{}' --json 2>/dev/null || true)
  if printf '%s' "$worker" | jq -e '
    .ok == true and .result.result.ok == true and
    .result.result.model.demo == true and
    .result.result.model.repo.owner == "example-org" and
    .result.result.model.repo.name == "waypoint" and
    (.result.result.model.issues | length) > 0 and
    (.result.result.model.prs | length) > 0 and
    (.result.result.model.edges | length) > 0
  ' >/dev/null 2>&1; then
    issues=$(printf '%s' "$worker" | jq -r '.result.result.model.issues | length')
    prs=$(printf '%s' "$worker" | jq -r '.result.result.model.prs | length')
    edges=$(printf '%s' "$worker" | jq -r '.result.result.model.edges | length')
    say_ok "worker answers board.get with demo fixture ($issues issues, $prs PRs, $edges edges)"
  else
    say_bad "worker board.get did not return the expected demo fixture (run: $0 launch)"
  fi

  if out=$("$ORCA" plugin test "$ROOT" 2>&1); then
    say_ok "orca plugin test passed"
  else
    say_bad "orca plugin test failed"
    printf '%s\n' "$out" | tail -n 20 >&2
  fi

  if out=$("$ORCA" plugin check "$ROOT" 2>&1); then
    say_ok "orca plugin check passed"
  else
    say_bad "orca plugin check failed"
    printf '%s\n' "$out" | tail -n 20 >&2
  fi

  [ "$fail" -eq 0 ] && echo "doctor: healthy" || echo "doctor: NOT healthy"
  return "$fail"
}

cmd_shoot() {
  [ $# -ge 1 ] || die "usage: $0 shoot <name> [width]"
  name=$1
  width=${2:-1200}
  EVIDENCE=$(current_evidence)
  need_tool "$ORCA"
  need_tool jq
  need_tool python3
  python3 -c 'import PIL' >/dev/null 2>&1 || die "python3 Pillow is required (used by scripts/shots.sh too)"

  remount_panel
  sleep 2

  raw="$EVIDENCE/$name.png"
  json="$EVIDENCE/$name.json"
  tries=0
  while :; do
    if "$ORCA" plugin shot "$KEY" --panel board --width "$width" --out "$raw" --json >"$json" 2>&1; then
      if jq -e '.ok == true and (.result.errors | length) == 0' "$json" >/dev/null 2>&1 && shot_settled "$raw"; then
        echo "shot $name -> $raw"
        return 0
      fi
    fi
    tries=$((tries + 1))
    if [ "$tries" -ge 6 ]; then
      echo "verify-board: shot $name failed; see $json" >&2
      [ -f "$json" ] && cat "$json" >&2
      return 1
    fi
    sleep 2
  done
}

cmd_set_worker() {
  [ $# -ge 2 ] || die "usage: $0 set-worker <method> <json>"
  EVIDENCE=$(current_evidence)
  method=$1
  data=$2
  need_tool "$ORCA"
  need_tool jq
  out=$("$ORCA" plugin dev request "$ROOT" "$method" --data "$data" --json 2>&1) ||
    die "worker request $method failed: $out"
  printf '%s\n' "$out" >"$EVIDENCE/$method.json"
  printf '%s\n' "$out" | jq -c '.result.result // .'
}

cmd_cleanup() {
  EVIDENCE=$(current_evidence)
  need_tool "$ORCA"
  need_tool jq
  log="$EVIDENCE/cleanup.log"
  : >"$log"

  # Reset the deterministic state the harness seeded. Evidence stays on disk.
  if "$ORCA" plugin dev request "$ROOT" board.setDemo --data '{"on":false}' --json >>"$log" 2>&1; then
    echo "reset demo mode off" >>"$log"
  else
    echo "note: worker not reachable; demo storage not reset" >>"$log"
  fi
  "$ORCA" plugin dev request "$ROOT" board.setUiState \
    --data '{"view":"issue","issueLayout":"tree","prLayout":"tree","issueLines":false,"issueRail":false,"issuePinned":null}' \
    --json >>"$log" 2>&1 || true
  "$ORCA" plugin dev request "$ROOT" board.setRepoOverride --data '{"repo":""}' --json >>"$log" 2>&1 || true

  loaded_by_run=$(jq -r '.loadedByRun' "$EVIDENCE/session.json" 2>/dev/null || echo false)
  if [ "$loaded_by_run" = "true" ]; then
    "$ORCA" plugin dev unload "$ROOT" --json >>"$log" 2>&1 || true
    echo "unloaded dev plugin loaded by this run" >>"$log"
  else
    echo "left pre-existing dev plugin loaded" >>"$log"
  fi

  # Verification scaffolding generated by dev load; the evidence folder is kept.
  rm -rf "$ROOT/.orca/types"
  rm -f "$ROOT/.orca/board.ghboard"
  echo "kept evidence: $EVIDENCE" >>"$log"

  [ -d "$EVIDENCE" ] || die "cleanup removed the evidence directory"
  echo "cleaned up; evidence kept at $EVIDENCE"
}

cmd=${1:-}
[ -n "$cmd" ] || die "usage: $0 {launch|doctor|shoot|set-worker|evidence-dir|cleanup} ..."
shift || true
case "$cmd" in
  launch) cmd_launch "$@" ;;
  doctor) cmd_doctor "$@" ;;
  shoot) cmd_shoot "$@" ;;
  set-worker) cmd_set_worker "$@" ;;
  evidence-dir) current_evidence ;;
  cleanup) cmd_cleanup "$@" ;;
  *) die "unknown command: $cmd" ;;
esac
