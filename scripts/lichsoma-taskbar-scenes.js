const MODULE = 'lichsoma-taskbar';
const SETTING = 'taskbarSceneNavigation';
let refresh;

export function registerSceneNavigationSetting() {
  game.settings.register(MODULE, SETTING, {
    name: 'Taskbar.Scenes.Enabled',
    hint: 'Taskbar.Scenes.Hint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true,
    onChange: () => refresh?.()
  });
}

export function setupSceneNavigation(taskbar) {
  const button = taskbar.querySelector('#taskbar-scenes-btn');
  const label = key => game.i18n.localize('Taskbar.Scenes.' + key);
  const panel = document.createElement('section');
  panel.id = 'taskbar-scene-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', label('Title'));
  panel.innerHTML = `
    <header class="taskbar-scene-header">
      <span></span>
      <button type="button" class="taskbar-scene-pin">
        <i class="fa-solid fa-thumbtack" aria-hidden="true"></i>
      </button>
    </header>`;
  panel.querySelector('span').textContent = label('Title');
  const pin = panel.querySelector('button');
  document.body.append(panel);

  let pinned = false;
  let lastViewedId;
  let navigation;
  let placeholder;

  function updatePin() {
    pin.setAttribute('aria-pressed', String(pinned));
    pin.title = label(pinned ? 'Unpin' : 'Pin');
    pin.setAttribute('aria-label', pin.title);
  }

  function updateStatus() {
    const viewed = game.scenes.viewed;
    if (!pinned && lastViewedId && viewed && lastViewedId !== viewed.id) setOpen(false);
    if (viewed) lastViewedId = viewed.id;
    const active = game.scenes.active;
    const different = Boolean(game.user.isGM && viewed && active && viewed.id !== active.id);
    const scene = viewed ?? active;
    const name = scene?.navName || scene?.name;
    button.title = [label('Title'), name, different && label('Different')].filter(Boolean).join(' · ');
    button.setAttribute('aria-label', button.title);
    button.classList.toggle('different-scene', different);
  }

  // The calendar lives inside Foundry's scaled UI. Measure the rendered ticket
  // in viewport coordinates, including its rotation, only while the panel is open.
  let calendar;
  const sizes = new ResizeObserver(positionPanel);
  const changes = new MutationObserver(positionPanel);

  function positionPanel() {
    if (panel.hidden) return;
    const container = document.getElementById('lichsoma-daily-calendar-container');
    const ticket = container?.querySelector('.ldc-ticket') ?? container;
    if (calendar !== ticket) {
      if (calendar) sizes.unobserve(calendar);
      calendar = ticket;
      if (calendar) sizes.observe(calendar);
    }
    const width = panel.offsetWidth;
    const maxLeft = window.innerWidth - width - 4;
    let left = Math.max(4, Math.min(button.getBoundingClientRect().left, maxLeft));
    let topLimit = 12;
    const rect = calendar?.getBoundingClientRect();
    if (rect?.height && rect.right > left && rect.left < left + width
        && getComputedStyle(calendar).visibility === 'visible') {
      const below = Math.ceil(rect.bottom) + 12;
      const right = Math.ceil(rect.right) + 12;
      const bottom = panel.getBoundingClientRect().bottom;
      // On very short screens keep the header and at least one row usable.
      if (bottom - below < 96 && right <= maxLeft) left = right;
      else topLimit = Math.max(12, Math.min(below, bottom - 96));
    }
    panel.style.left = left + 'px';
    panel.style.setProperty('--scene-top-limit', topLimit + 'px');
  }

  function setOpen(open) {
    panel.hidden = !open;
    button.classList.toggle('active', open);
    button.setAttribute('aria-expanded', String(open));
    if (!open) {
      changes.disconnect();
      sizes.disconnect();
      calendar = null;
      return;
    }
    const screen = document.getElementById('taskbar-screen-panel');
    if (screen && !screen.classList.contains('hidden')) {
      window.toggleScreen?.(taskbar.querySelector('#taskbar-screen-btn'));
    }
    const column = document.getElementById('ui-left-column-2');
    if (column) changes.observe(column, {
      childList: true, subtree: true, attributeFilter: ['hidden', 'class', 'style']
    });
    changes.observe(document.body, {attributeFilter: ['style', 'data-ldc-theme']});
    sizes.observe(taskbar);
    positionPanel();
    navigation.scrollTop = 0;
  }

  // Keep the original Foundry element, listeners, level menus and drag targets.
  // Only its host changes. The placeholder preserves the exact return position.
  function restore() {
    setOpen(false);
    button.hidden = true;
    if (navigation?.parentElement === panel) {
      if (placeholder?.isConnected) placeholder.replaceWith(navigation);
      else document.getElementById('ui-left-column-2')?.append(navigation);
    }
    placeholder?.remove();
    navigation = placeholder = null;
  }

  refresh = () => {
    const nav = document.querySelector('nav#scene-navigation');
    if (!game.settings.get(MODULE, SETTING) || !nav?.querySelector('.scene-navigation-menu')) {
      if (navigation) restore();
      return;
    }
    if (nav !== navigation || nav.parentElement !== panel) {
      placeholder?.remove();
      placeholder = document.createComment('lichsoma-taskbar: scene navigation');
      nav.before(placeholder);
      panel.append(nav);
      navigation = nav;
      button.hidden = false;
    }
    updateStatus();
  };

  button.addEventListener('click', () => setOpen(panel.hidden));
  pin.addEventListener('click', () => {
    pinned = !pinned;
    updatePin();
  });
  panel.addEventListener('click', event => {
    if (!pinned && event.target.closest('[data-action="viewScene"], [data-action="viewLevel"]')) {
      setOpen(false);
    }
  });
  function dismiss(event) {
    if (panel.hidden || panel.contains(event.target) || button.contains(event.target)) return;
    if (event.target.closest('#context-menu')) return;
    if (!pinned || event.target.closest('.taskbar-logo, #taskbar-players-btn, #taskbar-screen-btn')) setOpen(false);
  }
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('click', dismiss, true);
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || panel.hidden || pinned || document.getElementById('context-menu')) return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    button.focus({preventScroll: true});
  }, true);
  window.addEventListener('resize', positionPanel);
  Hooks.on('renderSceneNavigation', refresh);
  Hooks.on('closeSceneNavigation', restore);
  Hooks.on('canvasReady', updateStatus);
  updatePin();
  refresh();
}
