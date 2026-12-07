#!/usr/bin/env bash
# Resolve the live preview session, starting the server only if there isn't one.
# Usage: session.sh [--project-dir <path>] [--start] [any start-server.sh flags]
#
# Prints the live session's server-started JSON (url, screen_dir, state_dir) and
# exits 0. Prints {"type":"not-running"} and exits 3 when nothing is serving.
#
# This is the single command for both "is the server alive?" and "start it", so
# callers never branch on lifecycle files:
#   1. session.sh --project-dir <root>            -> info JSON, or not-running
#   2. if not-running: session.sh --project-dir <root> --start --open
#      (blocks on shells that reap background processes - run it detached),
#      then repeat step 1 to read the info.
#
# Options:
#   --project-dir <path>  Project root whose docs/mockups/sessions/ holds the
#                         session. Omit to look under /tmp/brainstorm-*.
#   --start               Skip the probe and launch a server (all remaining
#                         flags pass through to start-server.sh).

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

PROJECT_DIR=""
FORCE_START="false"
PASSTHRU=()
while [[ $# -gt 0 ]]; do
  case "$1" in
  --project-dir)
    PROJECT_DIR="$2"
    PASSTHRU+=("$1" "$2")
    shift 2
    ;;
  --start)
    FORCE_START="true"
    shift
    ;;
  *)
    PASSTHRU+=("$1")
    shift
    ;;
  esac
done

if [[ -n "$PROJECT_DIR" ]]; then
  SESSIONS_GLOB="${PROJECT_DIR}/docs/mockups/sessions"/*/state/server-info
else
  SESSIONS_GLOB=/tmp/brainstorm-*/state/server-info
fi

# The server deletes server-info on shutdown, so its presence is the first
# filter. A reaped process leaves the file behind, hence the port probe.
json_field() {
  sed -n 's/.*"'"$2"'":[[:space:]]*"\{0,1\}\([^",}]*\).*/\1/p' "$1" | head -1
}

# A keyed GET answers with Set-Cookie: brainstorm-key-<port>. Keying the probe
# proves it is this session's server and not an unrelated service that took the
# port after a reap. It serves the bootstrap page only - the user's tab is
# untouched.
#
# The port and key persist across restarts (.last-port, .last-token), so a stale
# server-info from an earlier session would pass that probe too and hand out a
# dead screen_dir. The server names its session in X-Brainstorm-Session; only
# the session directory it names is live.
is_our_server() {
  local url="$1" port="$2" session="$3" headers
  [[ -n "$url" && -n "$port" && -n "$session" ]] || return 1
  headers="$(curl -sS -o /dev/null -D - --max-time 2 "$url" 2>/dev/null | tr -d '\r')"
  grep -qi "brainstorm-key-${port}" <<<"$headers" &&
    grep -qix "x-brainstorm-session: ${session}" <<<"$headers"
}

live_info() {
  local info session
  # Newest first: the most recent session wins when stale dirs linger.
  for info in $(ls -t $SESSIONS_GLOB 2>/dev/null); do
    session="$(basename "$(dirname "$(dirname "$info")")")"
    if is_our_server "$(json_field "$info" url)" "$(json_field "$info" port)" "$session"; then
      tr -d '\r' < "$info" | head -1
      return 0
    fi
  done
  return 1
}

if [[ "$FORCE_START" != "true" ]]; then
  if live_info; then
    exit 0
  fi
  echo '{"type":"not-running"}'
  exit 3
fi

# Sweep orphans: sessions with no live server and nothing touched in
# ORPHAN_MAX_AGE_MIN. Recent ones survive a crash so their screens can be
# promoted. .last-port/.last-token sit beside the dirs and are left alone.
ORPHAN_MAX_AGE_MIN=360
sweep_orphans() {
  local dir info
  for dir in "${PROJECT_DIR}/docs/mockups/sessions"/*/; do
    [[ -d "$dir" ]] || continue
    info="${dir}state/server-info"
    if [[ -f "$info" ]] && is_our_server "$(json_field "$info" url)" "$(json_field "$info" port)" "$(basename "$dir")"; then
      continue
    fi
    [[ -n "$(find "$dir" -mmin -"$ORPHAN_MAX_AGE_MIN" -print -quit 2>/dev/null)" ]] && continue
    rm -rf "$dir"
  done
}
[[ -n "$PROJECT_DIR" ]] && sweep_orphans

# Launch. start-server.sh picks foreground vs background for the platform; on
# shells that reap detached processes it blocks, and the caller is expected to
# have run us detached. Either way server-info lands for the next probe.
exec "$SCRIPT_DIR/start-server.sh" "${PASSTHRU[@]}"
