---
name: mockup
description: Serve interactive HTML mockups, layout options, and diagrams over localhost so the user can click through UI designs before implementation. Use when designing new or restructured UI where there is a real visual design question — layouts, wireframes, component designs, side-by-side visual comparisons, architecture diagrams. Do NOT use for trivial copy or style tweaks, or for questions answerable in words.
---

# Mockup

Inspired by the brainstorm visual companion in [obra/superpowers](https://github.com/obra/superpowers).

Serves clickable HTML mockups over localhost. Use it when the user would understand the design better by seeing it than by reading about it. "What kind of wizard do you want?" is a question for words. "Which of these wizard layouts feels right?" needs a screen. Skip it if the user says "skip the preview". Use `/prototype` when the question needs runnable state or logic rather than appearance.

## Detail level

Pick the level before writing the first screen, and say which one in the handoff line.

- **`hifi`** (default when the project has a design source): look for `DESIGN.md`, design tokens, or the real stylesheet, and read it first. Write a full `<!doctype html>` document with an inline `<style>` built from those values, so the screen looks like the actual product. Show 2 options at most, because a hifi screen costs several times as much as a wire screen.
- **`wire`** (default when there is no design source, or when the user asks: `/mockup wire`, "rough", "just the layout"): wireframe fidelity for structural questions where looks don't matter. Write a content fragment using frame classes only, with no `<html>`, `<style>` or `<script>`, because the server wraps it. Read [classes.md](classes.md) for the markup.

Never invent a visual style for hifi. Without a design source, use wire.

## Steps

**1. Resolve the session.** Run this every turn. It checks whether the server is alive and is also how you start it:

```bash
scripts/session.sh --project-dir <project-root>
```

It prints `{url, screen_dir, state_dir}`. If it prints `{"type":"not-running"}`, run it again with `--start --open` and `run_in_background: true`, then repeat the plain command. Keep the `?key=…` on the URL.

**2. Write one screen.** Create a new file in `screen_dir` with the Write tool, with a semantic name. Never reuse a filename: write `layout.html`, then `layout-v2.html`. Show 2–4 options at most for wire, 2 at most for hifi.

**3. Hand off and stop.** Give one line naming what is on screen, plus the full URL, and end the turn. Don't repeat the mockup in chat. On the first handoff of a session, add: "Press P, click any element to pin a note, then Copy and paste it here."

**4. Read the reply.** Run `tail -n 20 "$STATE_DIR/events"` to see clicks (JSON lines, newest last; no file means the user didn't click anything). What the user types in the terminal comes first, and events support it. Pasted pin feedback starts with ``Mockup feedback on `<screen>.html`:`` and lists numbered pins, each a CSS selector into that screen, the element's visible text, and the requested change. Find each element by its selector and text in the named file, apply every pin in one new version file, and answer any pin you skipped. Iterate with a new version file, or push a "Continuing in terminal…" fragment when the next step isn't visual.

**5. Close out.** Once a design is settled, run this single command:

```bash
scripts/stop-server.sh <session_dir> --keep <winning-screen.html> --to <project-root>/docs/mockups/YYYY-MM-DD-<topic>.html
```

It writes the standalone mockup, stops the server, and deletes the session dir. Don't Read or re-Write the winning screen yourself. If the decision combined several screens, first write one merged screen, then keep that one. Link the saved file from the plan or ADR and give the user the path. If nothing was chosen, run it without `--keep`/`--to`.

Sessions live in `<project>/docs/mockups/sessions/` as gitignored scratch. `--start` deletes dead sessions that haven't been touched for 6h.

## More

- [classes.md](classes.md) has the fragment markup, CSS classes and event format. Read it before your first wire screen.
- [troubleshooting.md](troubleshooting.md) covers non-Windows launch, remote hosts, port and key failures, and restarts. Read it only when something breaks.
