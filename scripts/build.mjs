import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');
fs.mkdirSync(distDir, { recursive: true });

const moduleOrder = [
  'theory.js',
  'curriculum.js',
  'handel.js',
  'sheet_builder.js',
  'audio_dsp.js',
  'audio_midi.js',
  'waterfall.js',
  'coach.js',
  'skill_profile.js',
  'repertoire.js',
  'notation.js',
  'jam_studio.js',
  'theory_course.js',
  'app.js',
];

function stripModuleSyntax(code) {
  return code
    // Strip multi-line and single-line relative imports
    .replace(/^\s*import\s+[\s\S]*?from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '')
    // Strip leading `export ` keyword on declarations
    .replace(/^export\s+(?=(const|let|var|function|async\s+function|class)\b)/gm, '');
}

const bundledParts = moduleOrder.map(file => {
  const raw = fs.readFileSync(path.join(srcDir, file), 'utf8');
  return `// ----- ${file} -----\n${stripModuleSyntax(raw)}`;
});

const bundledJs = `(() => {\n'use strict';\n${bundledParts.join('\n\n')}\n\nif (document.readyState === 'loading') {\n  document.addEventListener('DOMContentLoaded', initApp);\n} else {\n  initApp();\n}\n})();\n`;

// 1. Verify zero syntax / duplicate declaration errors using Node's parser
const tmpJsPath = path.join(distDir, '_bundle_check.js');
fs.writeFileSync(tmpJsPath, bundledJs, 'utf8');
execFileSync(process.execPath, ['--check', tmpJsPath], { stdio: 'inherit' });
console.log('PASS  Bundled JS passed node --check');

// 2. Verify every static $('id') in app.js exists in template.html (or dynamic innerHTML)
const templateHtml = fs.readFileSync(path.join(srcDir, 'template.html'), 'utf8');
const dynamicIds = new Set([
  'openMatchedSongBtn', 'openAiSongBtn', 'linkUseMicBtn', 'linkPasteSheetBtn', 'linkAddAiKeyBtn'
]);
const staticIdMatches = [...bundledJs.matchAll(/\$\(['"]([A-Za-z0-9_-]+)['"]\)/g)].map(m => m[1]);
const missingIds = [...new Set(staticIdMatches)].filter(id => {
  if (dynamicIds.has(id)) return false;
  return !templateHtml.includes(`id="${id}"`);
});
if (missingIds.length) {
  console.error('FAIL  Missing DOM IDs in template.html:', missingIds);
  process.exit(1);
}
console.log(`PASS  All ${new Set(staticIdMatches).size} DOM IDs verified present`);

// 3. Emit strict generative_ui artifact version (NO :root theme overrides, NO SW)
const artifactHtml = templateHtml
  .replace('<!--PWA_HEAD_SLOT-->', '')
  .replace('<!--THEME_VARS_SLOT-->', '')
  .replace('/* BUNDLE_SCRIPT_SLOT */', () => bundledJs);
fs.writeFileSync(path.join(distDir, 'artifact_ready.html'), artifactHtml, 'utf8');

// 4. Emit standalone Android PWA / Desktop browser version
const pwaHeadTags = `<link rel="manifest" href="./manifest.json" />
  <meta name="theme-color" content="#0f766e" />
  <meta name="mobile-web-app-capable" content="yes" />`;

const swBootstrap = `\nif ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {\n  navigator.serviceWorker.register('./sw.js').catch(() => {});\n}\n`;

const standaloneThemeStyle = `<style>
    :root {
      --background: #f8f7f4;
      --card: #ffffff;
      --foreground: #18181b;
      --muted-foreground: #52525b;
      --border: #e4e4e7;
      --card-border: #e4e4e7;
      --primary: #0f766e;
      --primary-foreground: #ffffff;
      --accent: #0284c7;
      --success: #16a34a;
      --warning: #d97706;
      --error: #dc2626;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --background: #111214;
        --card: #1a1c20;
        --foreground: #f4f4f5;
        --muted-foreground: #a1a1aa;
        --border: #27272a;
        --card-border: #2e3138;
        --primary: #14b8a6;
        --primary-foreground: #042f2e;
        --accent: #38bdf8;
        --success: #22c55e;
        --warning: #f59e0b;
        --error: #ef4444;
      }
    }
  </style>`;

const standaloneHtml = templateHtml
  .replace('<!--PWA_HEAD_SLOT-->', pwaHeadTags)
  .replace('<!--THEME_VARS_SLOT-->', standaloneThemeStyle)
  .replace('/* BUNDLE_SCRIPT_SLOT */', () => bundledJs + swBootstrap);
fs.writeFileSync(path.join(rootDir, 'index.html'), standaloneHtml, 'utf8');
fs.unlinkSync(tmpJsPath);

console.log(`PASS  Built standalone index.html (${Math.round(standaloneHtml.length / 1024)} KB)`);
console.log(`PASS  Built dist/artifact_ready.html (${Math.round(artifactHtml.length / 1024)} KB)`);
