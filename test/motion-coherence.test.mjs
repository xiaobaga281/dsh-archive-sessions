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
  assert.match(source, /\.sm-table \{ animation: sm-table-in \.16s ease-out; \}\s*@keyframes sm-table-in \{ from \{ opacity: 0 \} to \{ opacity: 1 \} \}/, 'the table enters once when it first mounts');
  assert.match(source, /@media \(prefers-reduced-motion: reduce\) \{ \.sm-checkbox, \.sm-checkbox::before, \.sm-checkbox::after, \.sm-sort-icon \{ transition: none; \} \.sm-table \{ animation: none; \} \}/, 'reduced motion keeps the controls still');
});