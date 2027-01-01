// LichSOMA's Taskbar - native hotbar controls.
// Preserve Foundry's slots, actions and keyboard bindings; decorate only its UI.
const HOTBAR_MODULE = 'lichsoma-taskbar';
const boundHideButtons = new WeakSet();
const hiddenDisplays = new WeakMap();
let hotbarHidden = false;

Hooks.once('init', () => {
  game.settings.register(HOTBAR_MODULE, 'startWithHideHotbar', {
    name: 'Taskbar.StartWithHideHotbar',
    hint: 'Taskbar.StartWithHideHotbarHint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: false
  });
  game.settings.register(HOTBAR_MODULE, 'hideHotbarKeyLabels', {
    name: 'Taskbar.HideHotbarKeyLabels',
    hint: 'Taskbar.HideHotbarKeyLabelsHint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true,
    onChange: () => synchronizeHotbar()
  });
});

Hooks.once('ready', () => {
  hotbarHidden = game.settings.get(HOTBAR_MODULE, 'startWithHideHotbar');
  Hooks.on('renderHotbar', synchronizeHotbar);
  synchronizeHotbar();
});

/** Reapply decoration after Foundry changes page or replaces the hotbar DOM. */
function synchronizeHotbar() {
  const hotbar = document.getElementById('hotbar');
  if (!hotbar) return;
  hotbar.classList.add('lichsoma-taskbar-hotbar');
  hotbar.classList.toggle('taskbar-hotbar-hide-keys',
    game.settings.get(HOTBAR_MODULE, 'hideHotbarKeyLabels'));

  const hideButton = hotbar.querySelector('button[data-action="menu"]');
  if (hideButton) {
    hideButton.classList.remove('fa-bars', 'fa-chevron-down');
    hideButton.classList.add('fa-eye-slash');
    hideButton.setAttribute('data-tooltip', 'Taskbar.HideHotbar');
    hideButton.setAttribute('aria-label', game.i18n.localize('Taskbar.HideHotbar'));
    hideButton.setAttribute('aria-expanded', 'true');
    if (!boundHideButtons.has(hideButton)) {
      boundHideButtons.add(hideButton);
      hideButton.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        hotbarHidden = true;
        synchronizeHotbar();
      }, true);
    }
  }

  for (const [direction, icon] of [['1', 'fa-chevron-up'], ['-1', 'fa-chevron-down']]) {
    const button = hotbar.querySelector(
      'button[data-action="page"][data-direction="' + direction + '"]');
    if (!button) continue;
    button.classList.remove('plain', 'fa-triangle', 'fa-chevron-up', 'fa-chevron-down');
    button.classList.add('ui-control', icon);
  }

  hotbar.classList.toggle('taskbar-hotbar-hidden', hotbarHidden);
  if (hotbarHidden) {
    if (!hiddenDisplays.has(hotbar)) hiddenDisplays.set(hotbar, hotbar.style.display);
    hotbar.style.display = 'none';
    createShowHotbarButton();
  } else {
    if (hiddenDisplays.has(hotbar)) {
      hotbar.style.display = hiddenDisplays.get(hotbar);
      hiddenDisplays.delete(hotbar);
    }
    document.getElementById('taskbar-show-hotbar-btn')?.remove();
  }
}

/** The fallback also works before Taskbar's legacy layout container is ready. */
function createShowHotbarButton() {
  if (document.getElementById('taskbar-show-hotbar-btn')) return;
  const parent = document.getElementById('ui-bottom') ?? document.getElementById('ui-middle');
  if (!parent) return;
  const button = document.createElement('button');
  button.id = 'taskbar-show-hotbar-btn';
  button.type = 'button';
  button.className = 'taskbar-show-hotbar-btn fa-solid fa-chevron-up icon';
  button.setAttribute('data-tooltip', 'Taskbar.ShowHotbar');
  button.setAttribute('data-tooltip-direction', 'UP');
  button.setAttribute('aria-label', game.i18n.localize('Taskbar.ShowHotbar'));
  button.setAttribute('aria-controls', 'hotbar');
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    hotbarHidden = false;
    synchronizeHotbar();
  });
  parent.appendChild(button);
}
