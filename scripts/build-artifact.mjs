// Builds the web version of the app as one self-contained index.html (for publishing as a claude.ai artifact).
// Usage: node scripts/build-artifact.mjs [outDir]   (needs react-native-web and react-dom at react's exact version, e.g. `npm i --no-save react-native-web react-dom@<react version>`)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

// A react-dom that differs from react by even a patch release crashes the page with a blank screen (React error 527).
const req = createRequire(import.meta.url);
const reactV = req('react/package.json').version;
const domV = req('react-dom/package.json').version;
if (reactV !== domV) {
  console.error(`react ${reactV} but react-dom ${domV}: run npm i --no-save react-native-web react-dom@${reactV}`);
  process.exit(1);
}

const out = resolve(process.argv[2] ?? 'dist-artifact');
const tmp = join(out, '.export');
rmSync(out, { recursive: true, force: true });
execFileSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', tmp], { stdio: 'inherit' });

let html = readFileSync(join(tmp, 'index.html'), 'utf8');
// Inline every bundle so the page needs no files at absolute paths.
html = html.replace(/<script src="([^"]+)" defer><\/script>/g, (_, src) => {
  const js = readFileSync(join(tmp, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script>${js}</script>`;
});
html = html.replace(/<link rel="icon"[^>]*>/, '');
// The artifact viewer serves the page under a path of its own; the router only knows '/'.
const resetPath = `<script>try{if(location.pathname!=='/')history.replaceState(history.state,'','/'+location.search+location.hash)}catch(e){}</script>`;
// On a wide screen, show it at phone width in the middle.
const frame = `<style>@media (min-width:640px){body{background:#e9ebf0}#root{max-width:480px;margin:0 auto;box-shadow:0 0 0 1px #d9dce3,0 8px 40px #0002}}@media (min-width:640px) and (prefers-color-scheme:dark){body{background:#07080b}#root{box-shadow:0 0 0 1px #262a33}}</style>`;
html = html.replace('</head>', frame + '</head>');
html = html.replace('<div id="root"></div>', '<div id="root"></div>' + resetPath);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
rmSync(tmp, { recursive: true, force: true });
console.log(`wrote ${join(out, 'index.html')} (${(html.length / 1024).toFixed(0)} KB)`);
