# Fragment Markup

Everything you can use inside a screen file. The server wraps fragments in `scripts/frame-template.html` (header, theme CSS, connection status, `toggleSelect`), so write content only.

A file starting with `<!DOCTYPE` or `<html>` is served as-is instead. Hifi screens use this form; see the detail levels in SKILL.md.

## Minimal screen

```html
<h2>Which layout works better?</h2>
<p class="subtitle">Consider readability and visual hierarchy</p>

<div class="options">
  <div class="option" data-choice="a" onclick="toggleSelect(this)">
    <div class="letter">A</div>
    <div class="content">
      <h3>Single Column</h3>
      <p>Clean, focused reading experience</p>
    </div>
  </div>
  <div class="option" data-choice="b" onclick="toggleSelect(this)">
    <div class="letter">B</div>
    <div class="content">
      <h3>Two Column</h3>
      <p>Sidebar navigation with main content</p>
    </div>
  </div>
</div>
```

Add `data-multiselect` to `.options` to let the user select several.

## Classes

**Cards** (visual designs, when each option needs its own mockup):

```html
<div class="cards">
  <div class="card" data-choice="design1" onclick="toggleSelect(this)">
    <div class="card-image"><!-- mockup content --></div>
    <div class="card-body"><h3>Name</h3><p>Description</p></div>
  </div>
</div>
```

**Mockup frame** — `.mockup` > `.mockup-header` (caption) + `.mockup-body` (the mockup).

**Split view** — `.split` containing two `.mockup` blocks, side by side.

**Pros/cons** — `.pros-cons` > `.pros` and `.cons`, each `<h4>` + `<ul>`.

**Wireframe blocks** — `.mock-nav`, `.mock-sidebar`, `.mock-content`, `button.mock-button`, `input.mock-input`, `.placeholder`.

**Text** — `h2` page title, `h3` section heading, `.subtitle` secondary line, `.section` spaced block, `.label` small uppercase.

Full CSS: `scripts/frame-template.html`.

## Events

Browser clicks append JSON lines to `$STATE_DIR/events`; the file is cleared when you push a new screen.

```jsonl
{"type":"click","choice":"a","text":"Option A - Simple Layout","timestamp":1706000101}
{"type":"click","choice":"c","text":"Option C - Complex Grid","timestamp":1706000108}
```

The last `choice` is usually the selection; the path through earlier clicks can show hesitation worth asking about. No file means the user didn't click — go on their terminal text alone.

## Pins

Every served screen, framed or full-document, carries a pin overlay (bottom-right panel). The user presses P, clicks elements, types a note on each, and clicks Copy to put the numbered list on the clipboard. Pins stay through reloads of the same screen and reset on a new filename. Pinning never fires `data-choice` clicks. Give key elements stable `id`s or classes so the copied selectors stay short.

## Design tips

- Scale fidelity to the question — wireframes for layout, polish for polish.
- Put the question on the screen: "Which layout feels more professional?", not "Pick one".
- Real content where it changes the judgment (a portfolio needs real images); placeholders hide problems.
- Iterate on the current screen until it's settled before advancing.
