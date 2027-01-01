const DialogV2 = window.LichsomaTaskbarCompat?.DialogV2 ?? foundry?.applications?.api?.DialogV2 ?? globalThis.DialogV2;
const SCREEN_POSTIT_FLAG_SCOPE = 'lichsoma-taskbar';
const SCREEN_POSTIT_FLAG_KEY = 'screenPostitTiles';
const SCREEN_POSTIT_LAYER_ID = 'lichsoma-taskbar-postit-layer';
const SCREEN_POSTIT_DEFAULT_WIDTH = 180;
const SCREEN_POSTIT_DEFAULT_HEIGHT = 130;
const SPEAKER_STAGE_MODULE_ID = 'lichsoma-speaker-stage';
const SPEAKER_STAGE_NARRATIVE_SETTING = 'stageBackgroundNarrativeMode';
const SPEAKER_STAGE_MINI_SETTING = 'stageBackgroundMiniMode';
let screenPostitRenderFrame = null;
let screenPostitStageLayerObserver = null;
let screenPostitStageLayerSyncFrame = null;
function getRectangleShapeType() {
  return globalThis.foundry?.data?.ShapeData?.TYPES?.RECTANGLE ?? globalThis.CONST?.DRAWING_TYPES?.RECTANGLE ?? 'r';
}

function getSolidFillType() {
  return globalThis.CONST?.DRAWING_FILL_TYPES?.SOLID ?? 1;
}

function noteHtmlToPlainText(html) {
  const prepared = String(html || '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n');
  const element = document.createElement('div');
  element.innerHTML = prepared;
  return (element.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function getCanvasPointFromClient(event) {
  if (typeof canvas?.canvasCoordinatesFromClient === 'function') {
    return canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  }

  const view = canvas?.app?.view ?? canvas?.app?.renderer?.view;
  const rect = view?.getBoundingClientRect?.();
  if (!rect || !canvas?.stage?.worldTransform) return null;

  const PointClass = globalThis.PIXI?.Point;
  const screenPoint = PointClass
    ? new PointClass(event.clientX - rect.left, event.clientY - rect.top)
    : { x: event.clientX - rect.left, y: event.clientY - rect.top };
  return canvas.stage.worldTransform.applyInverse(screenPoint);
}

function isCanvasDropArea(event) {
  if (!canvas?.ready || !canvas?.scene) return false;

  const target = document.elementFromPoint(event.clientX, event.clientY);
  if (!target) return false;

  if (target.closest('#taskbar-screen-panel')) return false;
  if (target.closest('.lichsoma-taskbar, #sidebar, #navigation, #controls, #players, #hotbar')) return false;
  if (target.closest('#ui-left, #ui-right, #ui-top, #ui-bottom, .app, .application, dialog')) return false;

  const view = canvas?.app?.view ?? canvas?.app?.renderer?.view;
  const rect = view?.getBoundingClientRect?.();
  if (!rect) return false;

  return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
}

// Keep existing array-backed scenes readable. Each new write targets just one ID.
const POSTIT_ENTRIES = 'postitEntries';
function getScreenPostitTiles(scene = canvas?.scene) {
  const legacy = scene?.getFlag(SCREEN_POSTIT_FLAG_SCOPE, SCREEN_POSTIT_FLAG_KEY);
  const tiles = new Map((Array.isArray(legacy) ? legacy : []).map(tile => [tile.id, tile]));
  const entries = scene?.getFlag(SCREEN_POSTIT_FLAG_SCOPE, POSTIT_ENTRIES) ?? {};
  for (const [id, entry] of Object.entries(entries)) {
    if (entry.removed) tiles.delete(id);
    else if (entry.id === id || tiles.has(id)) tiles.set(id, {...tiles.get(id), ...entry, id});
  }
  return [...tiles.values()];
}

async function writePostit(id, fields, scene = canvas?.scene) {
  if (!scene || !/^[a-zA-Z0-9_-]+$/.test(id)) return false;
  const key = 'flags.' + SCREEN_POSTIT_FLAG_SCOPE + '.' + POSTIT_ENTRIES + '.' + id;
  const patch = {};
  for (const [field, value] of Object.entries(fields)) patch[key + '.' + field] = value;
  await scene.update(patch);
  return true;
}

function getCanvasClientRect() {
  const view = canvas?.app?.view ?? canvas?.app?.renderer?.view;
  return view?.getBoundingClientRect?.() ?? null;
}

function getCanvasClientPointFromWorld(x, y) {
  const rect = getCanvasClientRect();
  if (!rect || !canvas?.stage?.worldTransform) return null;

  const PointClass = globalThis.PIXI?.Point;
  const worldPoint = PointClass ? new PointClass(x, y) : { x, y };
  const screenPoint = canvas.stage.worldTransform.apply(worldPoint);
  return {
    x: rect.left + screenPoint.x,
    y: rect.top + screenPoint.y
  };
}

function getCanvasScale() {
  const transform = canvas?.stage?.worldTransform;
  if (!transform) return canvas?.stage?.scale?.x ?? 1;
  return Math.abs(transform.a || canvas.stage?.scale?.x || 1);
}

function notePlainTextToHtml(text) {
  const escaped = foundry.utils.escapeHTML(String(text || '').trim());
  return escaped ? escaped.replace(/\n/g, '<br>') : '';
}

function localizeWithFallback(key, fallback) {
  const localized = game.i18n.localize(key);
  return localized && localized !== key ? localized : fallback;
}

function getScreenPostitTitle(tile) {
  return String(tile?.title || game.i18n.localize('Taskbar.Note')).trim() || game.i18n.localize('Taskbar.Note');
}

function getScreenPostitBody(tile) {
  return String(tile?.bodyText || '');
}

function getScreenPostitDimensionsFromNote(item) {
  return {
    width: Math.max(SCREEN_POSTIT_DEFAULT_WIDTH, (Number(item?.colSpan) || 3) * 58),
    height: Math.max(SCREEN_POSTIT_DEFAULT_HEIGHT, (Number(item?.rowSpan) || 3) * 58)
  };
}

function buildScreenPostitDataFromNote(item, event) {
  const point = getCanvasPointFromClient(event);
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;

  const { width, height } = getScreenPostitDimensionsFromNote(item);
  const title = (item.name || game.i18n.localize('Taskbar.Note')).trim() || game.i18n.localize('Taskbar.Note');
  const bodyText = noteHtmlToPlainText(item.content);

  return {
    id: foundry.utils.randomID(16),
    sourceUuid: item.uuid,
    title,
    bodyText,
    x: Math.round(point.x - width / 2),
    y: Math.round(point.y - height / 2),
    width,
    height,
    baseWidth: width,
    baseHeight: height,
    createdBy: game.user.id,
    createdAt: Date.now()
  };
}

async function createCanvasPostitTileFromNote(item, event) {
  if (!isCanvasDropArea(event)) {
    ui.notifications.warn(game.i18n.localize('Taskbar.NoteDropCanvasUnavailable'));
    return false;
  }

  const postitData = buildScreenPostitDataFromNote(item, event);
  if (!postitData) {
    ui.notifications.warn(game.i18n.localize('Taskbar.NoteDropCanvasUnavailable'));
    return false;
  }

  try {
    await writePostit(postitData.id, postitData);
    ui.notifications.info(game.i18n.localize('Taskbar.NoteDroppedToCanvas'));
    return true;
  } catch (error) {
    console.error('lichsoma-taskbar | failed to create note post-it tile:', error);
    ui.notifications.warn(game.i18n.localize('Taskbar.NoteDropCanvasFailed'));
    return false;
  }
}

function getDefaultPostitClientPoint() {
  const rect = getCanvasClientRect();
  if (!rect) return null;

  const sideControls = document.getElementById('controls') || document.getElementById('ui-left');
  const nav = document.getElementById('navigation') || document.getElementById('ui-top');
  const controlsRect = sideControls?.getBoundingClientRect?.();
  const navRect = nav?.getBoundingClientRect?.();

  const leftOffset = Math.max(150, Math.ceil((controlsRect?.right ?? 0) - rect.left + 24));
  const topOffset = Math.max(120, Math.ceil((navRect?.bottom ?? 0) - rect.top + 28));

  return {
    clientX: Math.min(rect.right - 80, rect.left + leftOffset),
    clientY: Math.min(rect.bottom - 80, rect.top + topOffset)
  };
}

function buildBlankScreenPostitDataAtViewport() {
  const client = getDefaultPostitClientPoint();
  if (!client) return null;

  const point = getCanvasPointFromClient(client);
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;

  const width = 240;
  const height = 170;
  return {
    id: foundry.utils.randomID(16),
    sourceUuid: null,
    title: game.i18n.localize('Taskbar.Note'),
    bodyText: '',
    x: Math.round(point.x),
    y: Math.round(point.y),
    width,
    height,
    baseWidth: width,
    baseHeight: height,
    createdBy: game.user.id,
    createdAt: Date.now()
  };
}

async function createBlankScreenPostitTileAtViewport() {
  if (!canvas?.ready || !canvas?.scene) {
    ui.notifications.warn(game.i18n.localize('Taskbar.PostitCreateCanvasUnavailable'));
    return false;
  }

  const postitData = buildBlankScreenPostitDataAtViewport();
  if (!postitData) {
    ui.notifications.warn(game.i18n.localize('Taskbar.PostitCreateCanvasUnavailable'));
    return false;
  }

  try {
    await writePostit(postitData.id, postitData);
    ui.notifications.info(game.i18n.localize('Taskbar.PostitCreated'));
    setTimeout(() => openScreenPostitEditDialog(postitData.id), 120);
    return true;
  } catch (error) {
    console.error('lichsoma-taskbar | failed to create a blank post-it tile:', error);
    ui.notifications.warn(game.i18n.localize('Taskbar.NoteDropCanvasFailed'));
    return false;
  }
}

window.createBlankScreenPostitTileAtViewport = createBlankScreenPostitTileAtViewport;

function ensureScreenPostitLayer() {
  let layer = document.getElementById(SCREEN_POSTIT_LAYER_ID);
  const parent = document.getElementById('interface') || document.body;
  if (layer) {
    if (layer.parentElement !== parent) parent.appendChild(layer);
    syncScreenPostitStageLayerState();
    return layer;
  }

  layer = document.createElement('div');
  layer.id = SCREEN_POSTIT_LAYER_ID;
  parent.appendChild(layer);
  syncScreenPostitStageLayerState();
  return layer;
}

function isSettingChange(setting, namespace, key) {
  if (!setting) return false;
  const fullKey = `${namespace}.${key}`;
  const rawNamespace = String(setting.namespace ?? setting.module ?? '');
  const rawKey = String(setting.key ?? setting.id ?? setting._id ?? setting.name ?? '');
  return rawKey === fullKey ||
    (rawNamespace === namespace && rawKey === key) ||
    (rawNamespace === namespace && rawKey === fullKey) ||
    (!rawNamespace && rawKey.endsWith(`.${key}`) && rawKey === fullKey);
}

function getBooleanGameSetting(namespace, key) {
  try {
    return !!game.settings.get(namespace, key);
  } catch (_error) {
    return false;
  }
}

function isSpeakerStageNarrativeBlockingPostits() {
  const overlay = document.getElementById('lichsoma-stage-overlay');
  if (!overlay || overlay.classList.contains('hidden')) return false;

  const shell = overlay.querySelector(':scope > .lichsoma-stage-background-shell');
  const miniBySetting = getBooleanGameSetting(SPEAKER_STAGE_MODULE_ID, SPEAKER_STAGE_MINI_SETTING);
  const miniByDom = !!shell?.classList?.contains('lichsoma-stage-background-shell--mini');
  if (miniBySetting || miniByDom) return false;

  /*
   * `.lichsoma-stage-bg-narrative-full-blocker`는 스피커 스테이지가 준비될 때 일반 모드에서도 미리 생성된다.
   * 따라서 블로커 DOM의 존재나 narrative 설정값만으로 포스트잇을 숨기면 일반 모드에서도 사라질 수 있다.
   * 풀 내러티브가 실제 적용될 때 스피커 스테이지가 붙이는 overlay 클래스만 신뢰한다.
   */
  return overlay.classList.contains('lichsoma-stage-overlay--narrative-full-pointer-block');
}

function syncScreenPostitStageLayerState() {
  const layer = document.getElementById(SCREEN_POSTIT_LAYER_ID);
  if (!layer) return;
  const blocked = isSpeakerStageNarrativeBlockingPostits();
  layer.classList.toggle('is-under-speaker-stage-narrative', blocked);
  const hiddenValue = blocked ? 'true' : 'false';
  if (layer.getAttribute('aria-hidden') !== hiddenValue) layer.setAttribute('aria-hidden', hiddenValue);
}

function scheduleScreenPostitStageLayerSync() {
  if (screenPostitStageLayerSyncFrame) return;
  screenPostitStageLayerSyncFrame = requestAnimationFrame(() => {
    screenPostitStageLayerSyncFrame = null;
    syncScreenPostitStageLayerState();
  });
}

function setupScreenPostitStageLayerSync() {
  if (screenPostitStageLayerObserver) return;
  const root = document.getElementById('interface') || document.body;
  screenPostitStageLayerObserver = new MutationObserver((mutations) => {
    const shouldSync = mutations.some((mutation) => {
      const target = mutation.target;
      if (target?.id === SCREEN_POSTIT_LAYER_ID || target?.closest?.(`#${SCREEN_POSTIT_LAYER_ID}`)) return false;
      if (target?.id === 'lichsoma-stage-overlay') return true;
      if (target?.classList?.contains('lichsoma-stage-background-shell')) return true;
      if (target?.classList?.contains('lichsoma-stage-background-frame')) return true;
      return Array.from(mutation.addedNodes ?? []).some((node) => {
        if (!(node instanceof HTMLElement)) return false;
        return node.id === 'lichsoma-stage-overlay' || !!node.querySelector?.('#lichsoma-stage-overlay');
      });
    });
    if (shouldSync) scheduleScreenPostitStageLayerSync();
  });
  screenPostitStageLayerObserver.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style']
  });
  scheduleScreenPostitStageLayerSync();
}

function removeScreenPostitLayer() {
  const layer = document.getElementById(SCREEN_POSTIT_LAYER_ID);
  if (layer) layer.remove();
}

function scheduleScreenPostitPositionUpdate() {
  if (screenPostitRenderFrame) return;
  screenPostitRenderFrame = requestAnimationFrame(() => {
    screenPostitRenderFrame = null;
    updateScreenPostitTilePositions();
  });
}

function getScreenPostitContentScale(width, height, baseWidth, baseHeight) {
  const safeWidth = Math.max(1, Number(width) || SCREEN_POSTIT_DEFAULT_WIDTH);
  const safeHeight = Math.max(1, Number(height) || SCREEN_POSTIT_DEFAULT_HEIGHT);
  const safeBaseWidth = Math.max(1, Number(baseWidth) || SCREEN_POSTIT_DEFAULT_WIDTH);
  const safeBaseHeight = Math.max(1, Number(baseHeight) || SCREEN_POSTIT_DEFAULT_HEIGHT);
  const widthRatio = safeWidth / safeBaseWidth;
  const heightRatio = safeHeight / safeBaseHeight;
  return Math.max(0.72, Math.min(2.8, Math.sqrt(widthRatio * heightRatio)));
}

function updateScreenPostitTilePositions() {
  const layer = document.getElementById(SCREEN_POSTIT_LAYER_ID);
  if (!layer || !canvas?.ready || !canvas?.scene) return;
  syncScreenPostitStageLayerState();

  const scale = getCanvasScale();
  for (const tileElement of layer.querySelectorAll('.lichsoma-screen-postit-tile')) {
    const x = Number(tileElement.dataset.worldX);
    const y = Number(tileElement.dataset.worldY);
    const width = Number(tileElement.dataset.worldWidth);
    const height = Number(tileElement.dataset.worldHeight);
    const baseWidth = Number(tileElement.dataset.worldBaseWidth);
    const baseHeight = Number(tileElement.dataset.worldBaseHeight);
    const client = getCanvasClientPointFromWorld(x, y);
    if (!client) continue;

    const contentScale = getScreenPostitContentScale(width, height, baseWidth, baseHeight);
    tileElement.style.left = `${client.x}px`;
    tileElement.style.top = `${client.y}px`;
    tileElement.style.width = `${Math.max(120, width * scale)}px`;
    tileElement.style.height = `${Math.max(90, height * scale)}px`;
    tileElement.style.setProperty('--postit-scale', String(Math.max(0.62, Math.min(3.2, scale * contentScale))));
  }
}

function createScreenPostitTileElement(tile) {
  const tileElement = document.createElement('div');
  tileElement.className = 'lichsoma-screen-postit-tile';
  tileElement.dataset.postitId = tile.id;
  tileElement.dataset.worldX = String(tile.x);
  tileElement.dataset.worldY = String(tile.y);
  tileElement.dataset.worldWidth = String(tile.width);
  tileElement.dataset.worldHeight = String(tile.height);
  tileElement.dataset.worldBaseWidth = String(tile.baseWidth || SCREEN_POSTIT_DEFAULT_WIDTH);
  tileElement.dataset.worldBaseHeight = String(tile.baseHeight || SCREEN_POSTIT_DEFAULT_HEIGHT);

  const title = getScreenPostitTitle(tile);
  const bodyText = getScreenPostitBody(tile);
  const editTitle = localizeWithFallback('Taskbar.PostitEdit', game.i18n.localize('Taskbar.EditQuick') || 'Edit');
  const deleteTitle = localizeWithFallback('Delete', 'Delete');

  tileElement.innerHTML = `
    <div class="lichsoma-screen-postit-header" data-postit-drag-handle="true">
      <div class="lichsoma-screen-postit-title">
        <i class="fa-solid fa-note-sticky"></i>
        <span>${foundry.utils.escapeHTML(title)}</span>
      </div>
      <div class="lichsoma-screen-postit-actions">
        <button type="button" class="lichsoma-screen-postit-edit" title="${foundry.utils.escapeHTML(editTitle)}" aria-label="${foundry.utils.escapeHTML(editTitle)}">
          <i class="fa-solid fa-pen"></i>
        </button>
        <button type="button" class="lichsoma-screen-postit-delete" title="${foundry.utils.escapeHTML(deleteTitle)}" aria-label="${foundry.utils.escapeHTML(deleteTitle)}">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    </div>
    <div class="lichsoma-screen-postit-body">${notePlainTextToHtml(bodyText) || `<span class="lichsoma-screen-postit-empty">${foundry.utils.escapeHTML(game.i18n.localize('Taskbar.Note'))}</span>`}</div>
    <div class="lichsoma-screen-postit-resize-handle" data-postit-resize-handle="true" aria-hidden="true"></div>
  `;

  tileElement.querySelector('.lichsoma-screen-postit-edit')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openScreenPostitEditDialog(tile.id);
  });

  tileElement.querySelector('.lichsoma-screen-postit-delete')?.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await deleteScreenPostitTile(tile.id);
  });

  tileElement.querySelector('.lichsoma-screen-postit-body')?.addEventListener('dblclick', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openScreenPostitEditDialog(tile.id);
  });

  tileElement.querySelector('.lichsoma-screen-postit-title')?.addEventListener('dblclick', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openScreenPostitEditDialog(tile.id);
  });

  setupScreenPostitTileDrag(tileElement, tile);
  setupScreenPostitTileResize(tileElement, tile);
  return tileElement;
}

function openScreenPostitEditDialog(tileId) {
  const tile = getScreenPostitTiles().find(entry => entry.id === tileId);
  if (!tile) return;

  const originalScene = canvas.scene;
  const title = getScreenPostitTitle(tile);
  const bodyText = getScreenPostitBody(tile);
  const dialogTitle = localizeWithFallback('Taskbar.PostitEdit', game.i18n.localize('Taskbar.EditQuick') || 'Edit');
  const titleLabel = localizeWithFallback('Taskbar.PostitTitle', game.i18n.localize('Taskbar.Note') || 'Title');
  const bodyLabel = localizeWithFallback('Taskbar.PostitBody', game.i18n.localize('Taskbar.NotePlaceholder') || 'Body');

  const dlg = new DialogV2({
    modal: true,
    window: { title: dialogTitle },
    position: { width: 460 },
    content: `
      <form class="lichsoma-screen-postit-edit-form">
        <div class="form-group">
          <label>${foundry.utils.escapeHTML(titleLabel)}</label>
          <input type="text" name="postitTitle" value="${foundry.utils.escapeHTML(title)}" autofocus />
        </div>
        <div class="form-group">
          <label>${foundry.utils.escapeHTML(bodyLabel)}</label>
          <textarea name="postitBody" rows="8">${foundry.utils.escapeHTML(bodyText)}</textarea>
        </div>
      </form>
    `,
    buttons: [
      {
        action: 'save',
        label: game.i18n.localize('Taskbar.Save'),
        icon: 'fa-solid fa-check',
        default: true,
        callback: async (event, button, dialog) => {
          const html = $(dialog.element);
          const rawTitle = String(html.find('[name="postitTitle"]').val() ?? '').trim();
          const rawBody = String(html.find('[name="postitBody"]').val() ?? '');
          const latest = getScreenPostitTiles().find(entry => entry.id === tileId);
          const edits = {};
          if (rawTitle !== title) edits.title = rawTitle || game.i18n.localize('Taskbar.Note');
          if (rawBody !== bodyText) edits.bodyText = rawBody;
          if (!Object.keys(edits).length) return;
          if (originalScene !== canvas.scene || !latest ||
              ('title' in edits && getScreenPostitTitle(latest) !== title) ||
              ('bodyText' in edits && getScreenPostitBody(latest) !== bodyText)) {
            throw new Error(game.i18n.localize('Taskbar.PostitConflict'));
          }
          await updateScreenPostitTile(tileId, {
            ...edits,
            modifiedBy: game.user.id,
            modifiedAt: Date.now()
          });
        }
      },
      {
        action: 'cancel',
        label: game.i18n.localize('Taskbar.Cancel'),
        icon: 'fa-solid fa-times'
      }
    ]
  });
  dlg.render(true);
}

function renderScreenPostitTiles() {
  if (!canvas?.ready || !canvas?.scene) {
    removeScreenPostitLayer();
    return;
  }

  const layer = ensureScreenPostitLayer();
  layer.innerHTML = '';

  for (const tile of getScreenPostitTiles()) {
    layer.appendChild(createScreenPostitTileElement(tile));
  }

  updateScreenPostitTilePositions();
}

async function deleteScreenPostitTile(tileId) {
  try {
    await writePostit(tileId, {removed: true});
  } catch (error) {
    console.error('lichsoma-taskbar | failed to delete note post-it tile:', error);
  }
}

async function updateScreenPostitTile(tileId, updates) {
  if (getScreenPostitTiles().some(tile => tile.id === tileId)) await writePostit(tileId, updates);
}

function setupScreenPostitTileDrag(tileElement, tile) {
  const dragHandle = tileElement.querySelector('[data-postit-drag-handle="true"]');
  if (!dragHandle) return;

  let dragging = false;
  let startClientX = 0;
  let startClientY = 0;
  let startWorldX = 0;
  let startWorldY = 0;

  dragHandle.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    if (event.target.closest('.lichsoma-screen-postit-delete, .lichsoma-screen-postit-edit')) return;

    dragging = true;
    startClientX = event.clientX;
    startClientY = event.clientY;
    startWorldX = Number(tileElement.dataset.worldX) || tile.x;
    startWorldY = Number(tileElement.dataset.worldY) || tile.y;
    tileElement.classList.add('is-dragging');
    event.preventDefault();
    event.stopPropagation();
  });

  document.addEventListener('mousemove', (event) => {
    if (!dragging) return;

    const scale = getCanvasScale() || 1;
    const nextX = Math.round(startWorldX + ((event.clientX - startClientX) / scale));
    const nextY = Math.round(startWorldY + ((event.clientY - startClientY) / scale));
    tileElement.dataset.worldX = String(nextX);
    tileElement.dataset.worldY = String(nextY);
    updateScreenPostitTilePositions();
    event.preventDefault();
  });

  document.addEventListener('mouseup', async (event) => {
    if (!dragging) return;
    dragging = false;
    tileElement.classList.remove('is-dragging');

    await updateScreenPostitTile(tile.id, {
      x: Number(tileElement.dataset.worldX) || tile.x,
      y: Number(tileElement.dataset.worldY) || tile.y
    });
    event.preventDefault();
  });
}

function setupScreenPostitTileResize(tileElement, tile) {
  const resizeHandle = tileElement.querySelector('[data-postit-resize-handle="true"]');
  if (!resizeHandle) return;

  const minWidth = 150;
  const minHeight = 110;
  let resizing = false;
  let startClientX = 0;
  let startClientY = 0;
  let startWorldX = 0;
  let startWorldY = 0;
  let startWorldWidth = 0;
  let startWorldHeight = 0;

  resizeHandle.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;

    resizing = true;
    startClientX = event.clientX;
    startClientY = event.clientY;
    startWorldX = Number(tileElement.dataset.worldX) || tile.x;
    startWorldY = Number(tileElement.dataset.worldY) || tile.y;
    startWorldWidth = Math.max(minWidth, Number(tileElement.dataset.worldWidth) || tile.width || minWidth);
    startWorldHeight = Math.max(minHeight, Number(tileElement.dataset.worldHeight) || tile.height || minHeight);
    tileElement.classList.add('is-resizing');
    event.preventDefault();
    event.stopPropagation();
  });

  document.addEventListener('mousemove', (event) => {
    if (!resizing) return;

    const scale = getCanvasScale() || 1;
    const deltaWorldX = (event.clientX - startClientX) / scale;
    const deltaWorldY = (event.clientY - startClientY) / scale;
    const nextWidth = Math.max(minWidth, Math.round(startWorldWidth + deltaWorldX));
    const nextHeight = Math.max(minHeight, Math.round(startWorldHeight + deltaWorldY));

    tileElement.dataset.worldX = String(startWorldX);
    tileElement.dataset.worldY = String(startWorldY);
    tileElement.dataset.worldWidth = String(nextWidth);
    tileElement.dataset.worldHeight = String(nextHeight);
    updateScreenPostitTilePositions();
    event.preventDefault();
  });

  document.addEventListener('mouseup', async (event) => {
    if (!resizing) return;
    resizing = false;
    tileElement.classList.remove('is-resizing');

    await updateScreenPostitTile(tile.id, {
      x: Number(tileElement.dataset.worldX) || tile.x,
      y: Number(tileElement.dataset.worldY) || tile.y,
      width: Number(tileElement.dataset.worldWidth) || tile.width,
      height: Number(tileElement.dataset.worldHeight) || tile.height,
      modifiedBy: game.user.id,
      modifiedAt: Date.now()
    });
    event.preventDefault();
  });
}


export {
  SCREEN_POSTIT_FLAG_SCOPE,
  SCREEN_POSTIT_FLAG_KEY,
  POSTIT_ENTRIES,
  SPEAKER_STAGE_MODULE_ID,
  SPEAKER_STAGE_NARRATIVE_SETTING,
  SPEAKER_STAGE_MINI_SETTING,
  noteHtmlToPlainText,
  getCanvasScale,
  notePlainTextToHtml,
  localizeWithFallback,
  getScreenPostitDimensionsFromNote,
  createCanvasPostitTileFromNote,
  createBlankScreenPostitTileAtViewport,
  isSettingChange,
  scheduleScreenPostitStageLayerSync,
  setupScreenPostitStageLayerSync,
  removeScreenPostitLayer,
  scheduleScreenPostitPositionUpdate,
  getScreenPostitContentScale,
  renderScreenPostitTiles
};
