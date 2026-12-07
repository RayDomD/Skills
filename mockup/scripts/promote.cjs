// Wrap a session screen in the frame template as a standalone mockup file.
// Usage: node promote.cjs <screen.html> <dest.html>
const fs = require('fs');
const path = require('path');

const [src, dest] = process.argv.slice(2);
const content = fs.readFileSync(src, 'utf-8');
const trimmed = content.trimStart().toLowerCase();
const isFullDocument = trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');

let html = content;
if (!isFullDocument) {
  const frame = fs.readFileSync(path.join(__dirname, 'frame-template.html'), 'utf-8');
  // No server behind a saved file, so the live connection badge would lie.
  html = frame
    .replace(/\s*<div class="status">[^<]*<\/div>/, '')
    .replace('<!-- CONTENT -->', content);
}
fs.writeFileSync(dest, html);
