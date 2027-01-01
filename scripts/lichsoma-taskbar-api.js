import {prepareMenuButton, requestLayout, toggleMenu, updateMenu, positionNotification} from './lichsoma-taskbar-menus.js';

const MODULE_ID = 'lichsoma-taskbar';
const API_VERSION = 1;
// Additive features do not change the existing API contract version.
const CAPABILITIES = Object.freeze({
  buttons: true,
  buttonState: true,
  buttonBadges: true,
  badgePulse: true,
  buttonOrder: true,
  buttonGroups: true,
  buttonAnchors: true,
  readyHook: true
});
const EXTENSION_CONTAINER_ID = 'taskbar-extension-buttons';

const registrations = new Map();
const renderedButtons = new Map();
let readyGeneration = 0;

function asBoolean(value, fallback = false) {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeOrder(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 100;
}

function normalizeButtonDefinition(input, previous = null) {
  if (!input || typeof input !== 'object') {
    throw new TypeError('Taskbar button definition must be an object.');
  }

  const id = String(input.id ?? previous?.id ?? '').trim();
  if (!id) throw new TypeError('Taskbar button id is required.');
  if (!/^[A-Za-z0-9._:-]+$/.test(id)) {
    throw new TypeError(`Invalid taskbar button id: ${id}`);
  }

  const merged = {
    ...(previous ?? {}),
    ...input,
    id
  };

  const icon = merged.icon == null ? '' : String(merged.icon).trim();
  const label = merged.label == null ? '' : String(merged.label);
  if (!icon && !label) {
    throw new TypeError(`Taskbar button '${id}' requires an icon or label.`);
  }

  if (merged.onClick != null && typeof merged.onClick !== 'function') {
    throw new TypeError(`Taskbar button '${id}' onClick must be a function.`);
  }
  if (merged.onContextMenu != null && typeof merged.onContextMenu !== 'function') {
    throw new TypeError(`Taskbar button '${id}' onContextMenu must be a function.`);
  }

  let group = null;
  if (merged.group != null) {
    const key = String(merged.group.id ?? '').trim();
    if (!/^[A-Za-z0-9._:-]+$/.test(key)) throw new TypeError('Invalid taskbar group id.');
    group = Object.freeze({id:key, title:merged.group.title || key, icon:String(merged.group.icon || icon)});
  }
  return Object.freeze({
    id,
    group,
    icon,
    label,
    title: merged.title ?? '',
    ariaLabel: merged.ariaLabel ?? '',
    order: normalizeOrder(merged.order),
    active: asBoolean(merged.active, false),
    disabled: asBoolean(merged.disabled, false),
    visible: merged.visible !== false,
    badge: merged.badge ?? null,
    onClick: merged.onClick ?? null,
    onContextMenu: merged.onContextMenu ?? null
  });
}

function resolveText(value) {
  if (typeof value === 'function') {
    try {
      return String(value() ?? '');
    } catch (error) {
      console.error('lichsoma-taskbar | extension text resolver failed:', error);
      return '';
    }
  }
  return String(value ?? '');
}

function normalizeBadge(value) {
  if (value == null || value === false || value === '' || value === 0) {
    return { visible: false, text: '', dot: false };
  }
  if (value === true) {
    return { visible: true, text: '', dot: true };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return { visible: false, text: '', dot: false };
    return { visible: true, text: value > 99 ? '99+' : String(Math.floor(value)), dot: false };
  }
  const text = String(value).trim();
  return text ? { visible: true, text, dot: false } : { visible: false, text: '', dot: false };
}

function getContainer() {
  return document.getElementById(EXTENSION_CONTAINER_ID);
}

function createButtonElement(definition) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'taskbar-icon-btn taskbar-extension-btn';
  button.dataset.taskbarExtensionId = definition.id;

  const icon = document.createElement('i');
  icon.className = definition.icon;
  icon.classList.add('taskbar-extension-icon');
  if (!definition.icon) icon.hidden = true;
  button.appendChild(icon);

  if (definition.label) {
    const label = document.createElement('span');
    label.className = 'taskbar-extension-label';
    label.textContent = definition.label;
    button.appendChild(label);
  }

  const badge = document.createElement('span');
  badge.className = 'taskbar-extension-badge';
  badge.hidden = true;
  button.appendChild(badge);

  button.addEventListener('click', async (event) => {
    const current = registrations.get(definition.id);
    if (!current || current.disabled || !current.visible || typeof current.onClick !== 'function') return;
    try {
      await current.onClick(event, createButtonHandle(definition.id));
    } catch (error) {
      console.error(`lichsoma-taskbar | extension button '${definition.id}' click failed:`, error);
    }
  });

  button.addEventListener('contextmenu', async (event) => {
    const current = registrations.get(definition.id);
    if (!current || current.disabled || !current.visible || typeof current.onContextMenu !== 'function') return;
    event.preventDefault();
    try {
      await current.onContextMenu(event, createButtonHandle(definition.id));
    } catch (error) {
      console.error(`lichsoma-taskbar | extension button '${definition.id}' context menu failed:`, error);
    }
  });

  return button;
}

function applyDefinitionToElement(button, definition) {
  const title = resolveText(definition.title);
  const ariaLabel = resolveText(definition.ariaLabel) || title || definition.label || definition.id;
  button.title = title;
  button.setAttribute('aria-label', ariaLabel);
  button.disabled = definition.disabled;
  button.hidden = !definition.visible;
  button.classList.toggle('active', definition.active);
  button.classList.toggle('disabled', definition.disabled);

  const icon = button.querySelector('.taskbar-extension-icon');
  if (icon) {
    icon.className = `${definition.icon} taskbar-extension-icon`.trim();
    icon.hidden = !definition.icon;
  }

  const label = button.querySelector('.taskbar-extension-label');
  if (definition.label) {
    if (label) {
      label.textContent = definition.label;
    } else {
      const newLabel = document.createElement('span');
      newLabel.className = 'taskbar-extension-label';
      newLabel.textContent = definition.label;
      const badge = button.querySelector('.taskbar-extension-badge');
      button.insertBefore(newLabel, badge ?? null);
    }
  } else if (label) {
    label.remove();
  }

  const badgeElement = button.querySelector('.taskbar-extension-badge');
  if (badgeElement) {
    const badge = normalizeBadge(definition.badge);
    badgeElement.hidden = !badge.visible;
    badgeElement.classList.toggle('dot', badge.dot);
    badgeElement.textContent = badge.text;
    badgeElement.setAttribute('aria-hidden', badge.visible ? 'false' : 'true');
  }
}


const groups = new Map();
const anchors = new Map();
let resizeObserver;

function getButtonAnchor(id) {
  const key = String(id ?? '').trim();
  const button = anchors.get(key);
  return registrations.get(key)?.visible && button?.isConnected && !button.hidden && button.offsetWidth ? button : null;
}

// Signal an actual arrival, even if another member already has an unread dot.
// Wait for the adapter's synchronous badge update, coalescing one batch.
const pendingPulses = new WeakSet();
function pulseButtonBadge(button) {
  if (!button || !globalThis.requestAnimationFrame || pendingPulses.has(button)) return;
  pendingPulses.add(button);
  requestAnimationFrame(() => {
    pendingPulses.delete(button);
    const dot = button.querySelector('.taskbar-extension-badge.dot:not([hidden])');
    if (!dot?.offsetWidth || !dot.animate) return;
    dot.animate([{scale:'1'}, {scale:'1.55',offset:0.4}, {scale:'1'}], {duration:280,easing:'ease-out'});
  });
}

function memberAction(id, property) {
  return event => {
    const entry = registrations.get(id);
    if (entry?.visible && !entry.disabled) return entry[property]?.(event,createButtonHandle(id));
  };
}

function groupItems(members) {
  return members.map(entry => ({
    id:entry.id, name:resolveText(entry.title) || entry.label || resolveText(entry.ariaLabel) || entry.id,
    icon:entry.icon, active:entry.active, disabled:entry.disabled, badge:normalizeBadge(entry.badge),
    run:memberAction(entry.id,'onClick'),
    context:entry.onContextMenu ? memberAction(entry.id,'onContextMenu') : null
  }));
}

function groupButton(group, members) {
  let button = groups.get(group.id);
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'taskbar-icon-btn taskbar-extension-btn ltb-group';
    button.dataset.taskbarGroup = group.id;
    button.innerHTML = '<i aria-hidden="true"></i><span class="taskbar-extension-badge dot" aria-hidden="true"></span>';
    prepareMenuButton(button);
    button.addEventListener('click',event=>{
      const entries = listButtons().filter(b=>b.visible && b.group?.id === group.id);
      if (entries.length > 1) toggleMenu(button, resolveText(entries[0].group.title), groupItems(entries), {keyboard:event.detail===0});
    });
    groups.set(group.id,button);
  }
  const unread = members.filter(b=>normalizeBadge(b.badge).visible).length;
  const title = resolveText(group.title);
  const summary = game.i18n.format('Taskbar.Group.Summary',{title,count:members.length,unread});
  button.title = summary;
  button.setAttribute('aria-label',summary);
  button.disabled = members.every(entry=>entry.disabled);
  button.firstElementChild.className = group.icon || members[0].icon;
  button.lastElementChild.hidden = !unread;
  button.classList.toggle('active',members.some(entry=>entry.active));
  if (button.getAttribute('aria-expanded') === 'true') updateMenu(button,groupItems(members));
  return button;
}

function renderRegisteredButtons() {
  const container = getContainer();
  if (!container) return false;
  const ordered = listButtons();
  const buckets = new Map();
  for (const entry of ordered) {
    if (!entry.group || !entry.visible) continue;
    if (!buckets.has(entry.group.id)) buckets.set(entry.group.id,[]);
    buckets.get(entry.group.id).push(entry);
  }

  const next = [];
  anchors.clear();
  for (const entry of ordered) {
    const members = entry.visible && entry.group && buckets.get(entry.group.id);
    if (members?.length > 1) {
      if (entry !== members[0]) continue;
      const button = groupButton(entry.group,members);
      for (const member of members) anchors.set(member.id,button);
      next.push(button);
      continue;
    }
    let button = renderedButtons.get(entry.id);
    if (!button) {
      button = createButtonElement(entry);
      renderedButtons.set(entry.id,button);
    }
    applyDefinitionToElement(button,entry);
    if (entry.visible) anchors.set(entry.id,button);
    next.push(button);
  }
  const live = new Set(next);
  for (const map of [renderedButtons,groups]) {
    for (const [id,element] of map) {
      if (live.has(element)) continue;
      updateMenu(element,null);
      element.remove();
      map.delete(id);
    }
  }
  // Preserve keyboard focus and existing nodes on badge-only updates.
  next.forEach((button,i)=>{
    if (container.children[i] !== button) container.insertBefore(button,container.children[i] ?? null);
  });
  requestLayout();
  return true;
}

function createButtonHandle(id) {
  return Object.freeze({
    id,
    update: (patch) => updateButton(id, patch),
    unregister: () => unregisterButton(id),
    setActive: (active) => setButtonActive(id, active),
    setBadge: (badge) => setButtonBadge(id, badge),
    setVisible: (visible) => setButtonVisible(id, visible),
    setDisabled: (disabled) => setButtonDisabled(id, disabled)
  });
}

function registerButton(definition) {
  const id = String(definition?.id ?? '').trim();
  const previous = id ? registrations.get(id) ?? null : null;
  const normalized = normalizeButtonDefinition(definition, previous);
  registrations.set(normalized.id, normalized);
  renderRegisteredButtons();
  Hooks?.callAll?.('lichsoma-taskbar.buttonRegistered', normalized.id, createButtonHandle(normalized.id));
  return createButtonHandle(normalized.id);
}

function unregisterButton(id) {
  const key = String(id ?? '').trim();
  if (!key) return false;
  const existed = registrations.delete(key);
  const element = renderedButtons.get(key);
  if (element) element.remove();
  renderedButtons.delete(key);
  if (existed) {
    renderRegisteredButtons();
    Hooks?.callAll?.('lichsoma-taskbar.buttonUnregistered', key);
  }
  return existed;
}

function updateButton(id, patch) {
  const key = String(id ?? '').trim();
  const previous = registrations.get(key);
  if (!previous) return false;
  const normalized = normalizeButtonDefinition({ ...patch, id: key }, previous);
  registrations.set(key, normalized);
  renderRegisteredButtons();
  Hooks?.callAll?.('lichsoma-taskbar.buttonUpdated', key, createButtonHandle(key));
  return true;
}

function setButtonActive(id, active) {
  return updateButton(id, { active: Boolean(active) });
}

function setButtonBadge(id, badge) {
  return updateButton(id, { badge });
}

function setButtonVisible(id, visible) {
  return updateButton(id, { visible: Boolean(visible) });
}

function setButtonDisabled(id, disabled) {
  return updateButton(id, { disabled: Boolean(disabled) });
}

function getButton(id) {
  const value = registrations.get(String(id ?? '').trim());
  return value ? { ...value } : null;
}

function listButtons() {
  return [...registrations.values()]
    .sort((a, b) => (a.order - b.order) || a.id.localeCompare(b.id))
    .map((value) => ({ ...value }));
}

function notifyTaskbarReady() {
  readyGeneration += 1;
  resizeObserver?.disconnect();
  const right = getContainer()?.closest('.taskbar-right');
  if (right) {
    resizeObserver = new ResizeObserver(requestLayout);
    resizeObserver.observe(right);
  }
  renderRegisteredButtons();
  Hooks?.callAll?.('lichsoma-taskbar.ready', publicApi, readyGeneration);
}

const publicApi = Object.freeze({
  apiVersion: API_VERSION,
  capabilities: CAPABILITIES,
  supports: feature => typeof feature === 'string' && Object.hasOwn(CAPABILITIES, feature) && CAPABILITIES[feature] === true,
  registerButton,
  unregisterButton,
  updateButton,
  setButtonActive,
  setButtonBadge,
  setButtonVisible,
  setButtonDisabled,
  getButton,
  listButtons,
  getButtonAnchor,
  pulseButtonBadge,
  positionNotification,
  render: renderRegisteredButtons,
  notifyTaskbarReady
});

function installPublicApi() {
  window.LichsomaTaskbar = window.LichsomaTaskbar || {};
  window.LichsomaTaskbar.api = publicApi;

  const module = game?.modules?.get?.(MODULE_ID);
  if (module) {
    try {
      module.api = publicApi;
    } catch (error) {
      try {
        Object.defineProperty(module, 'api', {
          configurable: true,
          enumerable: true,
          writable: false,
          value: publicApi
        });
      } catch (defineError) {
        console.error('lichsoma-taskbar | public API could not be attached to module:', defineError);
      }
    }
  }
}

installPublicApi();
Hooks.once('init', installPublicApi);

export { publicApi as taskbarApi, normalizeButtonDefinition, normalizeBadge };
