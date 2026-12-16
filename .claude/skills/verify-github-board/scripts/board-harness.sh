#!/bin/sh
# Verification harness for the "I wanna see the issues!" Orca plugin.
#
# It drives the real plugin through Orca's own CLI: the panel/editor is rendered
# by Orca, the worker answers the same plugin.request bridge the UI uses, and
# screenshots are taken with `orca plugin shot`. No GitHub token or network is
# needed because the harness runs on the plugin's built-in demo fixture.
#
# Subcommands:
#   launch [--approve <fingerprint>]  load dev plugin, open panel, seed demo state, snapshot preexisting files
#   doctor                            read-only health/readiness checks (exit 0 = healthy)
#   shoot <name> [width] [--editor] [--height <px>] [--no-remount]
#                                     capture evidence/<name>.png (remounts the page unless --no-remount)
#   set-worker <method> <json>        call a worker handler and record its JSON reply
#   create-local-fixture              create the disposable .scratch/verify-ghb fixture recorded for cleanup
#   evidence-dir                      print the current run's evidence directory
#   cleanup                           restore baseline state, remove only files this run created, keep evidence
#
# Environment:
#   ORCA_CLI_COMMAND  orca CLI binary (default: orca)
#   RUN_ID            evidence directory name (default: timestamp)
#   TEST_OWNER, TEST_NAME, TEST_NUMBER
#                     required, matching write targets for board.addComment / board.submitPrReview;
#                     the current repository is always refused
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../../.." && pwd)
ORCA=${ORCA_CLI_COMMAND:-orca}
KEY=a-runshine.github-board
MANIFEST_VERSION=$(jq -r '.version' "$ROOT/orca-plugin.json")
VERIFY_ROOT="$ROOT/.orca/verify"
DEFAULT_UI_STATE='{"view":"issue","issueLayout":"tree","prLayout":"tree","issueLines":false,"issueRail":false,"issuePinned":null}'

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
      printf '%s' "$out" | jq -e '.ok == true and .result.name == "board.get"' >/dev/null 2>&1; then
      return 0
    fi
    tries=$((tries + 1))
    sleep 0.5
  done
  return 1
}

# Remount the page so it reads the state just written to plugin storage.
remount_panel() {
  touch "$ROOT/src/editor.ts"
  if ! out=$("$ORCA" plugin dev reload "$ROOT" --json 2>&1); then
    die "dev reload failed: $out"
  fi
  sleep 1
  warm_worker || die "worker did not answer board.get after reload"
}

# A failed capture is the loading page (too little foreground ink in the body)
# or Orca's pink host error card. The body crop matches scripts/shots.sh, and
# "ink" is measured relative to the page's own background so dark themes work.
shot_settled() {
  python3 - "$1" <<'PY'
import sys, warnings
from collections import Counter
from PIL import Image
warnings.filterwarnings('ignore')
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
body = im.crop((0, min(120, h // 4), w, min(h, 860)))
pixels = list(body.getdata())
if not pixels:
    sys.exit(1)
bg = Counter(pixels).most_common(1)[0][0]
ink = sum(
    1
    for r, g, b in pixels
    if max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2])) > 30
)
# The host's pink error card is a light-theme surface; dark themes are covered
# by the relative foreground check plus the shot JSON's empty `errors` list.
box = (int(w * 0.305), int(h * 0.14), int(w * 0.69), int(h * 0.27))
card = list(im.crop(box).getdata())
card_ok = True
if sum(bg) > 600 and card:
    pink = sum(
        1 for r, g, b in card if r > 248 and 235 < g < 250 and 235 < b < 250 and r - b > 3
    )
    card_ok = pink / len(card) < 0.30
sys.exit(0 if card_ok and ink > 3000 else 1)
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

  # Snapshot whether the verification scaffolding already existed before the
  # dev plugin is loaded, so cleanup only deletes files this run created.
  types_existed=false
  [ -e "$ROOT/.orca/types" ] && types_existed=true
  pointer_existed=false
  [ -e "$ROOT/.orca/board.ghboard" ] && pointer_existed=true

  existing=$("$ORCA" plugin list --json 2>/dev/null |
    jq -r --arg key "$KEY" '.result.plugins[]? | select(.pluginKey == $key and .isDev == true) | .status' |
    head -n 1)
  loaded_by_run=false
  if [ -z "$existing" ]; then
    loaded_by_run=true
  fi
  jq -n --arg runId "$RUN_ID" --argjson loadedByRun "$loaded_by_run" \
    --arg preexisting "$existing" --arg version "$MANIFEST_VERSION" \
    --argjson typesExisted "$types_existed" --argjson pointerExisted "$pointer_existed" \
    '{runId: $runId, loadedByRun: $loadedByRun, preexistingStatus: $preexisting,
      manifestVersion: $version, typesExisted: $typesExisted, pointerExisted: $pointerExisted}' \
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
    --data "$DEFAULT_UI_STATE" \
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
    (.result.result.model.stale // false) == false and
    (.result.result.model.empty // false) == false and
    (.result.result.model.lastError // null) == null and
    .result.result.model.repo.owner == "example-org" and
    .result.result.model.repo.name == "waypoint" and
    (.result.result.model.issues | length) == 13 and
    (.result.result.model.prs | length) == 6 and
    (.result.result.model.edges | length) == 20
  ' >/dev/null 2>&1; then
    issues=$(printf '%s' "$worker" | jq -r '.result.result.model.issues | length')
    prs=$(printf '%s' "$worker" | jq -r '.result.result.model.prs | length')
    edges=$(printf '%s' "$worker" | jq -r '.result.result.model.edges | length')
    say_ok "worker answers board.get with default demo fixture ($issues issues, $prs PRs, $edges edges)"
  else
    say_bad "worker board.get did not return the default demo fixture (run: $0 launch)"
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

ensure_editor_pointer() {
  if [ -e "$ROOT/.orca/board.ghboard" ] && [ ! -f "$ROOT/.orca/board.ghboard" ]; then
    die ".orca/board.ghboard exists but is not a regular file"
  fi
  if [ ! -f "$ROOT/.orca/board.ghboard" ]; then
    mkdir -p "$ROOT/.orca"
    printf '{"orcaGithubBoard":1}\n' >"$ROOT/.orca/board.ghboard"
  fi
}

cmd_shoot() {
  name=""
  width=1200
  width_set=false
  height=""
  use_editor=false
  no_remount=false
  while [ $# -gt 0 ]; do
    case "$1" in
      --editor)
        use_editor=true
        shift
        ;;
      --no-remount)
        no_remount=true
        shift
        ;;
      --height)
        [ $# -ge 2 ] || die "--height needs a pixel value"
        height=$2
        shift 2
        ;;
      --width)
        [ $# -ge 2 ] || die "--width needs a pixel value"
        width=$2
        width_set=true
        shift 2
        ;;
      -*)
        die "unknown shoot argument: $1"
        ;;
      *)
        if [ -z "$name" ]; then
          name=$1
        elif [ "$width_set" = false ]; then
          width=$1
          width_set=true
        else
          die "unexpected shoot argument: $1"
        fi
        shift
        ;;
    esac
  done
  [ -n "$name" ] || die "usage: $0 shoot <name> [width] [--editor] [--height <px>] [--no-remount]"
  EVIDENCE=$(current_evidence)
  need_tool "$ORCA"
  need_tool jq
  need_tool python3
  python3 -c 'import PIL' >/dev/null 2>&1 || die "python3 Pillow is required (used by scripts/shots.sh too)"

  if [ "$use_editor" = true ]; then
    ensure_editor_pointer
  fi
  if [ "$no_remount" = false ]; then
    remount_panel
    if [ "$use_editor" = true ]; then
      if ! "$ORCA" plugin open "$KEY" --editor .orca/board.ghboard --json >"$EVIDENCE/shoot-open-editor.json" 2>&1; then
        cat "$EVIDENCE/shoot-open-editor.json" >&2 || true
        die "could not open the board editor page"
      fi
    fi
  else
    warm_worker || die "worker did not answer board.get; cannot capture --no-remount"
  fi
  sleep 2

  raw="$EVIDENCE/$name.png"
  json="$EVIDENCE/$name.json"
  tries=0
  while :; do
    if [ "$use_editor" = true ]; then
      if [ -n "$height" ]; then
        "$ORCA" plugin shot "$KEY" --editor .orca/board.ghboard --width "$width" --height "$height" --out "$raw" --json >"$json" 2>&1 || true
      else
        "$ORCA" plugin shot "$KEY" --editor .orca/board.ghboard --width "$width" --out "$raw" --json >"$json" 2>&1 || true
      fi
    else
      "$ORCA" plugin shot "$KEY" --panel board --width "$width" --out "$raw" --json >"$json" 2>&1 || true
    fi
    if jq -e '.ok == true and (.result.errors | length) == 0' "$json" >/dev/null 2>&1 && shot_settled "$raw"; then
      echo "shot $name -> $raw"
      return 0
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

# Refuse missing, mismatched or production write targets before the request can
# reach the worker (whose owner/name fallback would resolve to this workspace).
validate_mutation_target() {
  method=$1
  data=$2
  case "$method" in
    board.addComment|board.submitPrReview) ;;
    *) return 0 ;;
  esac

  [ -n "${TEST_OWNER:-}" ] || die "refusing $method: TEST_OWNER is empty; writes are only allowed on a disposable test repository"
  [ -n "${TEST_NAME:-}" ] || die "refusing $method: TEST_NAME is empty; writes are only allowed on a disposable test repository"
  [ -n "${TEST_NUMBER:-}" ] || die "refusing $method: TEST_NUMBER is empty; writes are only allowed on a disposable test issue/PR"
  case "$TEST_NUMBER" in
    *[!0-9]*) die "refusing $method: TEST_NUMBER must be a positive integer, got: $TEST_NUMBER" ;;
  esac
  [ "$TEST_NUMBER" -gt 0 ] || die "refusing $method: TEST_NUMBER must be a positive integer, got: $TEST_NUMBER"

  printf '%s' "$data" | jq -e 'type == "object"' >/dev/null 2>&1 ||
    die "refusing $method: payload must be a JSON object"

  payload_owner=$(printf '%s' "$data" | jq -r 'if (.owner | type) == "string" then .owner else "" end')
  payload_name=$(printf '%s' "$data" | jq -r 'if (.name | type) == "string" then .name else "" end')
  payload_number=$(printf '%s' "$data" | jq -r 'if (.number | type) == "number" then (.number | tostring) else "" end')

  [ -n "$payload_owner" ] || die "refusing $method: payload.owner is empty"
  [ -n "$payload_name" ] || die "refusing $method: payload.name is empty"
  [ -n "$payload_number" ] || die "refusing $method: payload.number is missing; writes need an explicit issue/PR number"

  owner_lc=$(printf '%s' "$payload_owner" | tr '[:upper:]' '[:lower:]')
  name_lc=$(printf '%s' "$payload_name" | tr '[:upper:]' '[:lower:]')
  env_owner_lc=$(printf '%s' "$TEST_OWNER" | tr '[:upper:]' '[:lower:]')
  env_name_lc=$(printf '%s' "$TEST_NAME" | tr '[:upper:]' '[:lower:]')
  [ "$owner_lc" = "$env_owner_lc" ] && [ "$name_lc" = "$env_name_lc" ] ||
    die "refusing $method: payload repo ${payload_owner}/${payload_name} does not match TEST_OWNER/TEST_NAME (${TEST_OWNER}/${TEST_NAME})"
  [ "$payload_number" = "$TEST_NUMBER" ] ||
    die "refusing $method: payload.number ${payload_number} does not match TEST_NUMBER (${TEST_NUMBER})"

  target_lc="${owner_lc}/${name_lc}"
  if [ "$target_lc" = "a-runshine/orca-github-board" ]; then
    die "refusing $method: ${payload_owner}/${payload_name} is the maintainer repository, never a write target"
  fi
  origin_repo=$(git -C "$ROOT" remote get-url origin 2>/dev/null |
    sed -E 's#^git@github.com:##; s#^https://github.com/##; s#\.git$##' |
    tr '[:upper:]' '[:lower:]' || true)
  if [ -n "$origin_repo" ] && [ "$target_lc" = "$origin_repo" ]; then
    die "refusing $method: ${payload_owner}/${payload_name} is the current workspace repository, never a write target"
  fi

  echo "verify-board: write target checked: ${payload_owner}/${payload_name}#${payload_number} ($method)" >&2
  printf '%s %s/%s#%s %s\n' "$method" "$payload_owner" "$payload_name" "$payload_number" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >>"$EVIDENCE/mutation-target.log"
}

cmd_set_worker() {
  [ $# -ge 2 ] || die "usage: $0 set-worker <method> <json>"
  EVIDENCE=$(current_evidence)
  method=$1
  data=$2
  need_tool "$ORCA"
  need_tool jq
  validate_mutation_target "$method" "$data"
  out=$("$ORCA" plugin dev request "$ROOT" "$method" --data "$data" --json 2>&1) ||
    die "worker request $method failed: $out"
  printf '%s\n' "$out" >"$EVIDENCE/$method.json"
  if [ "$method" = "board.setDataSource" ]; then
    : >"$EVIDENCE/.datasource-touched"
  fi
  printf '%s\n' "$out" | jq -c '.result.result // .'
}

cmd_create_local_fixture() {
  [ $# -eq 0 ] || die "usage: $0 create-local-fixture"
  EVIDENCE=$(current_evidence)
  need_tool jq
  fixture_rel=".scratch/verify-ghb"
  fixture_abs="$ROOT/$fixture_rel"
  if [ -e "$fixture_abs" ]; then
    die "refusing to overwrite existing $fixture_rel; remove it manually if it is not the recorded fixture"
  fi
  if [ -f "$EVIDENCE/local-fixture.json" ]; then
    die "this run already recorded a local fixture; see $EVIDENCE/local-fixture.json"
  fi
  scratch_existed=false
  [ -e "$ROOT/.scratch" ] && scratch_existed=true
  mkdir -p "$fixture_abs/issues"
  cat >"$fixture_abs/issues/01-base.md" <<'EOF'
# 01: 验证基线

Status: ready-for-agent
Type: task

- [x] 准备
- [ ] 验证
EOF
  cat >"$fixture_abs/issues/02-next.md" <<'EOF'
# 02: 验证阻塞

Status: claimed
Blocked by: #01
EOF
  cat >"$fixture_abs/spec.md" <<'EOF'
# 验证规格
EOF
  jq -n --arg dir "$fixture_rel" --argjson scratchExisted "$scratch_existed" \
    '{fixtureDir: $dir, scratchExisted: $scratchExisted}' >"$EVIDENCE/local-fixture.json"
  echo "created $fixture_rel (recorded for cleanup in $EVIDENCE/local-fixture.json)"
}

cmd_cleanup() {
  EVIDENCE=$(current_evidence)
  need_tool "$ORCA"
  need_tool jq
  log="$EVIDENCE/cleanup.log"
  : >"$log"
  incomplete=0
  mark_fail() {
    echo "FAIL: $*" >>"$log"
    incomplete=1
  }

  request_ok() {
    label=$1
    method=$2
    data=$3
    if out=$("$ORCA" plugin dev request "$ROOT" "$method" --data "$data" --json 2>&1); then
      printf '%s\n' "$out" >>"$log"
      if printf '%s' "$out" | jq -e '.ok == true and (.result.result.ok // false) == true' >/dev/null 2>&1; then
        echo "$label ok" >>"$log"
        return 0
      fi
      mark_fail "$label returned not ok"
      return 1
    fi
    printf '%s\n' "$out" >>"$log"
    mark_fail "$label failed"
    return 1
  }

  # Reset the deterministic state the harness seeded. Original user settings
  # are not snapshotted; docs explain what launch/cleanup overwrite.
  request_ok "reset demo mode off" board.setDemo '{"on":false}' || true
  request_ok "reset UI state to default" board.setUiState "$DEFAULT_UI_STATE" || true
  request_ok "clear repo override" board.setRepoOverride '{"repo":""}' || true

  fixture_file="$EVIDENCE/local-fixture.json"
  datasource_touched=false
  [ -f "$EVIDENCE/.datasource-touched" ] && datasource_touched=true
  [ -f "$fixture_file" ] && datasource_touched=true
  datasource_ok=true
  if [ "$datasource_touched" = true ]; then
    request_ok "restore data source to github" board.setDataSource '{"source":"github"}' || datasource_ok=false
  fi

  # Remove the local fixture only when this run recorded creating it.
  if [ -f "$fixture_file" ]; then
    fixture_rel=$(jq -r '.fixtureDir // empty' "$fixture_file" 2>/dev/null || true)
    scratch_existed=$(jq -r 'if has("scratchExisted") then .scratchExisted else "unknown" end' "$fixture_file" 2>/dev/null || echo unknown)
    if [ "$fixture_rel" = ".scratch/verify-ghb" ]; then
      if [ "$datasource_ok" = true ]; then
        rm -rf "$ROOT/.scratch/verify-ghb"
        if [ "$scratch_existed" = "false" ]; then
          rmdir "$ROOT/.scratch" 2>/dev/null || true
          echo "removed .scratch/verify-ghb and the empty .scratch created by this run" >>"$log"
        else
          echo "removed .scratch/verify-ghb created by this run (kept pre-existing .scratch)" >>"$log"
        fi
      else
        mark_fail "kept .scratch/verify-ghb because restoring the github data source failed"
      fi
    else
      mark_fail "local fixture record has an unexpected path; left it untouched"
    fi
  fi

  loaded_by_run=$(jq -r 'if has("loadedByRun") then .loadedByRun else "unknown" end' "$EVIDENCE/session.json" 2>/dev/null || echo unknown)
  if [ "$loaded_by_run" = "true" ]; then
    if out=$("$ORCA" plugin dev unload "$ROOT" --json 2>&1); then
      printf '%s\n' "$out" >>"$log"
      listed_after=$("$ORCA" plugin list --json 2>/dev/null || true)
      if printf '%s' "$out" | jq -e '.ok == true' >/dev/null 2>&1 &&
        printf '%s' "$listed_after" | jq -e --arg key "$KEY" '.result.plugins[]? | select(.pluginKey == $key and .isDev == true)' >/dev/null 2>&1; then
        mark_fail "dev unload reported ok but the development plugin is still listed"
      elif printf '%s' "$out" | jq -e '.ok == true' >/dev/null 2>&1; then
        echo "unloaded dev plugin loaded by this run" >>"$log"
      else
        mark_fail "dev unload returned not ok"
      fi
    else
      printf '%s\n' "$out" >>"$log"
      mark_fail "dev unload failed"
    fi
  elif [ "$loaded_by_run" = "false" ]; then
    echo "left pre-existing dev plugin loaded" >>"$log"
  else
    mark_fail "session.json has no loadedByRun record; left dev plugin state untouched"
  fi

  # Verification scaffolding generated by this run; the evidence folder is kept.
  types_existed=$(jq -r 'if has("typesExisted") then .typesExisted else "unknown" end' "$EVIDENCE/session.json" 2>/dev/null || echo unknown)
  if [ "$types_existed" = "false" ]; then
    rm -rf "$ROOT/.orca/types"
    echo "removed .orca/types created by this run" >>"$log"
  elif [ "$types_existed" = "true" ]; then
    echo "kept pre-existing .orca/types" >>"$log"
  else
    echo "left .orca/types untouched (session.json has no pre-launch record)" >>"$log"
  fi

  pointer_existed=$(jq -r 'if has("pointerExisted") then .pointerExisted else "unknown" end' "$EVIDENCE/session.json" 2>/dev/null || echo unknown)
  if [ "$pointer_existed" = "false" ]; then
    rm -f "$ROOT/.orca/board.ghboard"
    echo "removed .orca/board.ghboard created by this run" >>"$log"
  elif [ "$pointer_existed" = "true" ]; then
    echo "kept pre-existing .orca/board.ghboard" >>"$log"
  else
    echo "left .orca/board.ghboard untouched (session.json has no pre-launch record)" >>"$log"
  fi
  echo "kept evidence: $EVIDENCE" >>"$log"

  [ -d "$EVIDENCE" ] || die "cleanup removed the evidence directory"
  if [ "$incomplete" -ne 0 ]; then
    echo "cleanup: incomplete (see $log)" >&2
    exit 1
  fi
  echo "cleaned up; evidence kept at $EVIDENCE"
}

cmd=${1:-}
[ -n "$cmd" ] || die "usage: $0 {launch|doctor|shoot|set-worker|create-local-fixture|evidence-dir|cleanup} ..."
shift || true
case "$cmd" in
  launch) cmd_launch "$@" ;;
  doctor) cmd_doctor "$@" ;;
  shoot) cmd_shoot "$@" ;;
  set-worker) cmd_set_worker "$@" ;;
  create-local-fixture) cmd_create_local_fixture "$@" ;;
  evidence-dir) current_evidence ;;
  cleanup) cmd_cleanup "$@" ;;
  *) die "unknown command: $cmd" ;;
esac
