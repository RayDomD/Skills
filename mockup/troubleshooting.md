# Troubleshooting

Read only when step 1 of the skill doesn't behave. Normal operation needs nothing here.

## What session.sh does

`scripts/session.sh --project-dir <root>` scans `<root>/docs/mockups/sessions/*/state/server-info` newest-first and makes a keyed GET against each. A live server answers with `Set-Cookie: brainstorm-key-<port>`; that response is the proof, not the file — the server deletes `server-info` on clean shutdown, but a reaped process leaves it behind. Exit 0 with the info JSON means live; exit 3 with `{"type":"not-running"}` means start one.

With `--start` it execs `start-server.sh`, passing through every other flag.

Without `--project-dir` it looks under `/tmp/brainstorm-*`, where sessions don't survive cleanup. Pass the project root.

## Launching by platform

`start-server.sh` picks foreground vs background itself:

- **Windows / Git Bash** — auto-foreground, because Git Bash reaps `nohup`ed children. The call blocks, so run it with `run_in_background: true`.
- **macOS / Linux, Claude Code** — backgrounds itself and returns the JSON in one call.
- **Codex** — auto-foreground on `CODEX_CI`; run normally.
- **Copilot CLI** — add `--foreground` and launch via the bash tool with `mode: "async"`; keep the `shellId`.
- **Anything else that reaps detached processes** — `--foreground` plus your platform's background execution.

## Restarts

Restart with the **same `--project-dir`**: the port and key persist in `sessions/.last-port` and `.last-token`, so the user's open tab reconnects on its own (it shows a paused overlay meanwhile) and the URL stays valid. Don't send a new URL after a restart.

The server auto-exits after 4 hours idle — `--idle-timeout-minutes <n>` changes that.

## URL unreachable

Common in remote or containerized setups. Bind a non-loopback interface and control the printed hostname separately:

```bash
scripts/start-server.sh --project-dir <root> --host 0.0.0.0 --url-host localhost
```

## Key rejected / blank page

The `?key=…` in the URL gates both HTTP and the WebSocket, so a stripped query string gets a 403. Always pass the complete `url` field from the info JSON. After the first load the key rides a cookie, so reloads and `/files/*` assets work without it.

`EADDRINUSE` on the preferred port makes the server fall back to a random one and mint a fresh key — re-read `server-info` rather than reusing the old URL.

## Cleanup

```bash
scripts/stop-server.sh <session_dir>
```

The session dir is always deleted. Pass `--keep <screen> --to <dest>` to save the winner first; `session.sh --start` sweeps dead sessions idle for 6h.
