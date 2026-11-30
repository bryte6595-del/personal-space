// Appearance.
import { ps } from './state.js';
import { icon } from './icons.js';
import { $ } from './utils.js';

// Appearance: mode (light / dark / auto) and accent color. Saved on this device, and to your account when signed in.
export const MODES = [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match my device']];
export const ACCENTS = [['rust', 'Rust'], ['sage', 'Sage'], ['cobalt', 'Cobalt'], ['plum', 'Plum'], ['mustard', 'Mustard']];
// Colours from earlier versions are turned into the nearest new one, so nobody loses their choice.
const OLD_ACCENTS = { teal: 'sage', green: 'sage', blue: 'cobalt', purple: 'plum', warm: 'rust', rose: 'plum' };
const upgradeAccent = value => OLD_ACCENTS[value] || value;
const listeners = [];
let adoptedFor = null;

export function onThemeChange(fn) { listeners.push(fn); }
function read(key) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key, value) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } }
const validMode = value => MODES.some(([id]) => id === value);
const validAccent = value => ACCENTS.some(([id]) => id === value);

export function getPrefs() {
  let mode = read('ps-mode');
  if (!mode) mode = read('ps-theme') === 'dark' ? 'dark' : 'light'; // older versions stored only light/dark
  const accent = upgradeAccent(read('ps-accent'));
  return { mode: validMode(mode) ? mode : 'light', accent: validAccent(accent) ? accent : 'rust' };
}
function resolvedMode(mode) {
  const darkDevice = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return mode === 'dark' || (mode === 'auto' && darkDevice) ? 'dark' : 'light';
}
function updateThemeButton() {
  const button = $('#theme-toggle');
  if (!button) return;
  const dark = document.documentElement.dataset.mode === 'dark';
  const label = dark ? 'Light theme' : 'Dark theme';
  button.dataset.tooltip = label;
  button.title = label;
  button.setAttribute('aria-label', `Switch to ${label.toLowerCase()}`);
  button.innerHTML = icon(dark ? 'sun' : 'moon');
}
function applyTheme(mode, accent) {
  const root = document.documentElement;
  root.dataset.mode = resolvedMode(mode);
  root.dataset.pref = mode;
  root.dataset.accent = accent;
  updateThemeButton();
  listeners.forEach(fn => fn());
}
export function initTheme() {
  const { mode, accent } = getPrefs();
  applyTheme(mode, accent);
  const query = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (query && query.addEventListener) query.addEventListener('change', () => { const now = getPrefs(); if (now.mode === 'auto') applyTheme(now.mode, now.accent); });
}
async function saveToAccount(mode, accent) {
  if (!ps.supabase || !ps.currentUser) return;
  try { await ps.supabase.from('profiles').update({ ui_mode: mode, ui_accent: accent }).eq('id', ps.currentUser.id); } catch { /* column missing or offline: the device setting still works */ }
}
export function setMode(mode) {
  if (!validMode(mode)) return;
  const { accent } = getPrefs();
  write('ps-mode', mode);
  applyTheme(mode, accent);
  saveToAccount(mode, accent);
}
export function setAccent(accent) {
  if (!validAccent(accent)) return;
  const { mode } = getPrefs();
  write('ps-accent', accent);
  applyTheme(mode, accent);
  saveToAccount(mode, accent);
}
export function toggleMode() { setMode(document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark'); }
// Called after the profile loads: a saved account choice follows you to a new device. Only done once per sign-in.
export function adoptProfilePrefs(profile) {
  const userId = profile?.id;
  if (!userId || adoptedFor === userId) return;
  adoptedFor = userId;
  const savedAccent = upgradeAccent(profile.ui_accent);
  if (!validMode(profile.ui_mode) || !validAccent(savedAccent)) return;
  const now = getPrefs();
  if (now.mode === profile.ui_mode && now.accent === savedAccent) return;
  write('ps-mode', profile.ui_mode);
  write('ps-accent', savedAccent);
  applyTheme(profile.ui_mode, savedAccent);
}
