import {startIcon} from './lichsoma-taskbar-symbols.js';
const MODULE_ID = 'lichsoma-taskbar';
import {getTaskbarAppearanceSetting, initializeWorldAppearance, APPEARANCE_CHANGED, APPEARANCE_DEFAULTS} from './lichsoma-taskbar-appearance-storage.js';
export const TASKBAR_THEMES = Object.freeze({
  'simple-dark': 'Taskbar.Theme.DarkSimple',
  'simple-light': 'Taskbar.Theme.SimpleLight',
  'terminal-green': 'Taskbar.Theme.RetroTerminal',
  'terminal-red': 'Taskbar.Theme.TerminalRed',
  'gothic-horror': 'Taskbar.Theme.Gothic',
  'detective': 'Taskbar.Theme.Detective',
  'neon': 'Taskbar.Theme.Neon',
  'fantasy': 'Taskbar.Theme.Grimoire',
  'orbital': 'Taskbar.Theme.SciFi'
});
export const TASKBAR_THEME_PRESETS = Object.freeze({
  'simple-dark': Object.freeze({color:APPEARANCE_DEFAULTS.taskbarColor, opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
  'simple-light': Object.freeze({color:'#c6ced9', opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
  'terminal-green': Object.freeze({color:'#030806', opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
  'terminal-red': Object.freeze({color:'#080304', opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
    'gothic-horror': Object.freeze({color:'#29131d', opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
    'fantasy': Object.freeze({color:'#0d0a19', opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
  detective: Object.freeze({color:'#c9b999', opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
    neon: Object.freeze({color:'#1d1036', opacity:APPEARANCE_DEFAULTS.taskbarOpacity}),
    'orbital': Object.freeze({color:'#081120', opacity:APPEARANCE_DEFAULTS.taskbarOpacity})
});
export const TASKBAR_THEME_APPLIED = 'lichsoma-taskbar:themeApplied';
export function getInheritedSpeakerTheme() {
  const selector = globalThis.game?.modules?.get?.('lichsoma-speaker-selector');
  if (!selector?.active) return null;
  try {
    const value = selector.api?.getChatTheme?.() ?? game.settings.get('lichsoma-speaker-selector', 'chatTheme');
    return Object.hasOwn(TASKBAR_THEMES, value) ? value : 'simple-dark';
  } catch { return 'simple-dark'; }
}
export async function initializeTaskbarAppearance() {
  initializeWorldAppearance();
}
export function getTaskbarTheme() {
  const inherited = getInheritedSpeakerTheme();
  if (inherited) return inherited;
  const value = getTaskbarAppearanceSetting('theme');
  return Object.hasOwn(TASKBAR_THEMES, value) ? value : 'simple-dark';
}
export function applyTaskbarTheme() {
  if (!document.body) return;
  const theme = getTaskbarTheme();
  document.body.dataset.taskbarTheme = theme;
  const logo = document.querySelector('#lichsoma-taskbar .taskbar-logo');
  if (logo) {
    const src = startIcon(getTaskbarAppearanceSetting('startSymbol'));
    if (logo.getAttribute('src') !== src) logo.src = src;
    logo.style.setProperty('--ltb-logo-mask', 'url(' + JSON.stringify(src) + ')');
  }
  const inherited = getInheritedSpeakerTheme();
  const color = inherited ? TASKBAR_THEME_PRESETS[theme].color : getTaskbarAppearanceSetting('taskbarColor') || APPEARANCE_DEFAULTS.taskbarColor;
  document.documentElement.style.setProperty('--taskbar-color', color);
  const opacity = Number(getTaskbarAppearanceSetting('taskbarOpacity'));
  document.documentElement.style.setProperty('--taskbar-opacity', String(Math.max(0, Math.min(100, Number.isFinite(opacity) ? opacity : APPEARANCE_DEFAULTS.taskbarOpacity)) / 100));
  document.dispatchEvent(new CustomEvent(TASKBAR_THEME_APPLIED));
}
export function markTaskbarFilePicker(app, html) {
  const element = html?.jquery ? html[0] : html;
  const appElement = app?.element?.jquery ? app.element[0] : app?.element;
  const root = element?.closest?.('.application, .window-app') ?? appElement ?? element;
  root?.classList?.add('lichsoma-taskbar-filepicker');
}
export function registerTaskbarThemeSetting() {
  Hooks.on('lichsoma-speaker-selector.themeChanged', applyTaskbarTheme);
  Hooks.once?.('ready', applyTaskbarTheme);
  Hooks.on('renderFilePicker', markTaskbarFilePicker);
  Hooks.on('renderFilePickerV2', markTaskbarFilePicker);
  document.addEventListener(APPEARANCE_CHANGED, applyTaskbarTheme);
  game.settings.register(MODULE_ID, 'theme', {
    name: 'Taskbar.Theme.Name', hint: 'Taskbar.Theme.Hint',
    scope: 'client', config: false, type: String, default: 'simple-dark',
    choices: TASKBAR_THEMES, onChange: applyTaskbarTheme
  });
  game.settings.register(MODULE_ID, 'appearanceVersion', {scope:'client', config:false, type:Number, default:0});
}
