import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');

test('the delete confirmation dialog fades out the way it fades in', async () => {
  assert.match(source, /\.sm-modal-root\[data-state='closing'\] \{ pointer-events: none; \}/, 'a closing dialog no longer takes pointer input');
  assert.match(source, /\.sm-modal-root\[data-state='closing'\] \.sm-modal-mask::after,\s*\.sm-modal-root\[data-state='closing'\] \.sm-modal \{ animation-name: sm-modal-exit; animation-fill-mode: forwards; \}/, 'mask and box reuse the entrance timing for the exit');
  assert.match(source, /@keyframes sm-modal-exit \{ from \{ opacity: 1 \} to \{ opacity: 0 \} \}/, 'the exit mirrors the opacity-only entrance');
  assert.match(source, /function useDialogPresence\(open\)[\s\S]{0,900}?setTimeout\(\(\) => setMounted\(false\), MODAL_EXIT_MS\)/, 'the dialog stays mounted for the fade');
  assert.match(source, /const MODAL_EXIT_MS = 200;/, 'the exit timer matches DSH --ds-transition-duration (.2s)');
  assert.match(source, /animation: sm-modal-enter var\(--ds-transition-duration, \.2s\) var\(--ds-ease-in-out, ease\); \}/, 'the fallback duration matches the real DSH token');
  assert.match(source, /if \(prefersReducedMotion\(\)\) return \{ mounted: open, closing: false \};/, 'reduced motion removes the dialog at once');
  assert.match(source, /'data-state': closing \? 'closing' : 'open'/, 'the root carries the closing phase');
  assert.match(source, /const view = closing && last\.current \? last\.current : \{ description, busy, error \};/, 'the closing dialog keeps the copy it was opened with');
  assert.match(source, /className: 'sm-modal-btn sm-modal-btn-outline sm-modal-btn-danger', disabled: view\.busy, onClick: \(\) => \{ if \(!closing\) onConfirm\(\); \}/, 'a closing dialog ignores follow-up actions');
  assert.match(source, /const confirmBar = h\(DeleteDialog, \{\s*open: confirming,/, 'the Settings dialog is driven by open instead of being unmounted');
  assert.match(source, /return h\(DeleteDialog, \{\s*open: request !== null,/, 'the Sidebar dialog uses the same open-driven modal');
});

test('a dismissed or replaced Toast fades out instead of vanishing between frames', async () => {
  assert.match(source, /\.sm-feedback-toast\[data-state='leaving'\] \{ animation: sm-feedback-leave \.16s ease-in forwards; \}/);
  assert.match(source, /@keyframes sm-feedback-leave \{ from \{ opacity: 1; transform: translateY\(0\); \} to \{ opacity: 0; transform: translateY\(-6px\); \} \}/, 'the exit reverses the entrance slide');
  assert.match(source, /'data-state': leaving \? 'leaving' : 'shown'/);
  assert.match(source, /key: toast\.id,/, 'a replacement Toast remounts so its entrance and auto-fade restart');
  assert.match(source, /setTimeout\(\(\) => setHeld\(null\), TOAST_EXIT_MS\)/, 'the held Toast is removed after its fade');
  assert.match(source, /if \(held\.id === fadedRef\.current \|\| prefersReducedMotion\(\)\) \{/, 'an auto-faded Toast is removed without a second fade');
});

test('checkboxes animate the tick and dash both ways', async () => {
  assert.match(source, /\.sm-checkbox::before, \.sm-checkbox::after \{[^}]*opacity: 0; scale: \.6; transition: opacity \.12s ease, scale \.12s ease;[^}]*\}/, 'both marks share the box color transition timing');
  assert.match(source, /\.sm-checkbox:checked:not\(:indeterminate\)::after, \.sm-checkbox:indeterminate::before \{ opacity: 1; scale: 1; \}/, 'checked shows the tick and mixed shows the dash');
  assert.match(source, /\.sm-checkbox::before, \.sm-checkbox::after \{ display: none !important; \}/, 'forced colors keep the native control');
});

test('the archive table fades in on mount and honours reduced motion', async () => {
  assert.match(source, /\.sm-table \{[^}]*animation: sm-table-in \.16s ease-out; \}/, 'the table enters once when it first mounts');
  assert.match(source, /@keyframes sm-table-in \{ from \{ opacity: 0 \} to \{ opacity: 1 \} \}/, 'the table fade uses the shared enter keyframes');
  assert.match(source, /@media \(prefers-reduced-motion: reduce\) \{ \.sm-checkbox, \.sm-checkbox::before, \.sm-checkbox::after, \.sm-sort-icon \{ transition: none; \} \.sm-table \{ animation: none; \} \}/, 'reduced motion keeps the controls still');
});

test('the Stardust overlay and the ink it samples stay inside the scrolling panel viewport', async () => {
  assert.match(source, /const rawView = viewClip\(table, 0, 0, window\.innerWidth, window\.innerHeight\);/, 'the overlay starts from the viewport bounds');
  assert.match(source, /function viewClip\(table, left, top, right, bottom\) \{\s*const view = \{ left, top, right, bottom \};\s*for \(let node = table\.parentElement; node && node !== document\.body; node = node\.parentElement\) \{\s*const style = getComputedStyle\(node\);\s*const clipX = CLIP_OVERFLOW\.test\(style\.overflowX\);\s*const clipY = CLIP_OVERFLOW\.test\(style\.overflowY\);/, 'the clip follows the same overflow ancestors that clip the table');
  assert.match(source, /const view = \{\s*left: Math\.ceil\(rawView\.left\), top: Math\.ceil\(rawView\.top\),\s*right: Math\.floor\(rawView\.right\), bottom: Math\.floor\(rawView\.bottom\),\s*\};/, 'the clip rect is whole pixels');
  assert.match(source, /const canvasLeft = Math\.max\(Math\.floor\(tableRect\.left - padLeft\), view\.left\);\s*const canvasTop = Math\.max\(Math\.floor\(tableRect\.top - padTop\), view\.top\);\s*const width = Math\.min\(Math\.ceil\(tableRect\.right \+ padRight\), view\.right\) - canvasLeft;\s*const height = Math\.min\(Math\.ceil\(tableRect\.bottom \+ padBottom\), view\.bottom\) - canvasTop;/, 'the fixed overlay is clamped to that clip rect');
  assert.match(source, /starCaptureRow\(node, originX, originY, sampleWidth, sampleHeight, background, view\)/, 'the row capture receives the visible clip');
  assert.match(source, /const visLeft = view \? Math\.max\(originX, Math\.ceil\(view\.left\)\) : originX;\s*const visTop = view \? Math\.max\(originY, Math\.ceil\(view\.top\)\) : originY;\s*const visRight = view \? Math\.min\(originX \+ width, Math\.floor\(view\.right\)\) : originX \+ width;\s*const visBottom = view \? Math\.min\(originY \+ height, Math\.floor\(view\.bottom\)\) : originY \+ height;/, 'sampled ink is restricted to the visible viewport');
  assert.match(source, /let clipLeft = visLeft;\s*let clipTop = visTop;\s*let clipRight = visRight;\s*let clipBottom = visBottom;/, 'text outside the visible viewport is not turned into particles');
});

test('the delete dialog prepares both exit motions while the user is reading it', async () => {
  assert.match(source, /function starWarmColor\(\)[\s\S]{0,240}?starColor\(probe\);/, 'the color parser and first canvas context are warmed off the click path');
  assert.match(source, /if \(snap\.status !== 'ready' \|\| snap\.value !== 'stardust'\) return;/, 'WebGL warming only runs when the active preference is ready and set to stardust');
  assert.match(source, /try \{ starWarmColor\(\); starPrepareGl\(\); \} catch \(error\) \{\}/, 'on-demand stardust warming initializes the color context and shaders together');
  const prefetchBlock = source.slice(source.indexOf('const run = () => { void prefetchList(); }'), source.indexOf("'dsh-archive-sessions: list prefetch'"));
  assert.doesNotMatch(prefetchBlock, /starPrepareGl/, 'startup list prefetch no longer creates a WebGL context unconditionally');
  assert.match(source, /if \(motion === 'stardust'\) starPrepareStardust\(table, ids\);\s*else shredPrepareShred\(table, ids\);/, 'the open dialog prewarms rows for the selected motion');
  assert.match(source, /function starTakePreparation\(table, ids\)[\s\S]{0,500}?starPreparedUsable\(cached, table, ids\)/, 'a completed stardust preparation is validated before reuse');
  assert.match(source, /function shredTakePreparation\(table, ids\)[\s\S]{0,900}?bounds\.right === prep\.bounds\.right && bounds\.bottom === prep\.bounds\.bottom/, 'a completed shred preparation checks the live layout before reuse');
  assert.match(source, /if \(!clip\) clip = starCaptureRow\(row\.node, row\.rect\.left, row\.rect\.top, Math\.ceil\(row\.width\), Math\.ceil\(row\.height\), row\.background, undefined, styleCache\);/, 'shred falls back to a fresh capture when no prewarmed row matches');
});