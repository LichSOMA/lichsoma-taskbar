// A single transient menu shared by settings and extension groups.
let menu;
let frame;
export function requestLayout() {
  if (frame || !globalThis.requestAnimationFrame) return;
  frame = requestAnimationFrame(() => {
    frame = null;
    if (menu) {
      const { owner, panel } = menu;
      if (!owner.isConnected || owner.disabled || !owner.offsetWidth) closeMenu();
      else {
        const center = owner.getBoundingClientRect().left + owner.offsetWidth / 2;
        panel.style.left = Math.max(6, Math.min(innerWidth - panel.offsetWidth - 6, center - panel.offsetWidth / 2)) + 'px';
      }
    }
    window.dispatchEvent(new Event('lichsoma-taskbar:layout'));
  });
}

function closeMenu(restore = false) {
  if (!menu) return;
  const {owner, panel, controller, observer} = menu;
  menu = null;
  controller.abort();
  observer.disconnect();
  owner.setAttribute('aria-expanded', 'false');
  panel.remove();
  if (restore && owner.isConnected) owner.focus({preventScroll:true});
  requestLayout();
}

export function prepareMenuButton(owner) {
  owner.setAttribute('aria-haspopup', 'menu');
  owner.setAttribute('aria-expanded', 'false');
  owner.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    event.stopPropagation();
    if (menu?.owner !== owner) owner.click();
    focusRow(event.key === 'ArrowUp' ? -1 : 0);
  });
}

function focusRow(index) {
  const rows = menu?.list.querySelectorAll('button:enabled');
  if (!rows?.length) return;
  const row = rows[(index + rows.length) % rows.length];
  row.focus({preventScroll:true});
  row.scrollIntoView({block:'nearest'});
}

export function updateMenu(owner, items) {
  if (!menu || menu.owner !== owner) return;
  if (!items?.length || owner.disabled) return closeMenu();
  const {list, count} = menu;
  if (menu.showCount) count.textContent = String(items.length);
  const live = new Map(items.map(item => [item.id, item]));
  menu.items = live;
  const focused = list.contains(document.activeElement);
  const scroll = list.scrollTop;
  for (const row of [...list.children]) if (!live.has(row.dataset.key)) row.remove();
  const rows = new Map([...list.children].map(row=>[row.dataset.key,row]));
  items.forEach((item, index) => {
    let row = rows.get(item.id);
    if (!row) {
      row = document.createElement('button');
      row.type = 'button';
      row.tabIndex = -1;
      row.setAttribute('role','menuitem');
      row.dataset.key = item.id;
      row.innerHTML = '<i aria-hidden="true"></i><span class="ltb-item-name"></span><span aria-hidden="true" class="ltb-item-badge"></span>';
    }
    row.title = item.name;
    row.setAttribute('aria-label', [item.name, item.active && game.i18n.localize('Taskbar.Group.Open'),
      item.badge?.visible && game.i18n.localize('Taskbar.Group.Unread')].filter(Boolean).join(' · '));
    row.disabled = Boolean(item.disabled);
    row.classList.toggle('active', Boolean(item.active));
    row.firstElementChild.className = item.icon;
    row.querySelector('.ltb-item-name').textContent = item.name;
    const badge = row.lastElementChild;
    badge.hidden = !item.badge?.visible;
    badge.textContent = item.badge?.text || '';
    if (list.children[index] !== row) list.insertBefore(row,list.children[index] ?? null);
  });
  list.scrollTop = scroll;
  if (focused && !list.contains(document.activeElement)) focusRow(0);
  requestLayout();
}

export function toggleMenu(owner, title, items, {showCount = true, keyboard = false} = {}) {
  if (menu?.owner === owner) return closeMenu(true);
  closeMenu();
  const panel = document.createElement('section');
  panel.id = 'taskbar-right-menu';
  panel.innerHTML = '<header><span></span><span></span></header><div role="menu"></div>';
  panel.querySelector('header span').textContent = title;
  const list = panel.lastElementChild;
  list.setAttribute('aria-label', title);
  const controller = new AbortController();
  const observer = new ResizeObserver(requestLayout);
  const opts = {capture:true,signal:controller.signal};
  menu = {owner,panel,list,controller,observer,showCount,count:panel.firstElementChild.lastElementChild};
  document.body.append(panel);
  owner.setAttribute('aria-expanded','true');
  observer.observe(panel);
  updateMenu(owner, items);
  const select = event => {
    const row = event.target.closest('button[data-key]');
    const item = row && menu?.items.get(row.dataset.key);
    if (!item || item.disabled) return;
    const action = event.type === 'contextmenu' ? item.context : item.run;
    if (!action) return;
    event.preventDefault();
    closeMenu(true);
    Promise.resolve().then(() => action(event)).catch(error=>console.error('lichsoma-taskbar | Menu action failed',error));
  };
  list.addEventListener('click', select);
  list.addEventListener('contextmenu', select);
  const dismiss = event => {
    if (panel.contains(event.target) || owner.contains(event.target)) return;
    // Let a bubble receive its click before moving its anchor.
    if (event.target.closest('.lichsoma-phone-bubble, .retro-alert-popup')) return;
    closeMenu();
  };
  document.addEventListener('pointerdown',dismiss,opts);
  document.addEventListener('click',dismiss,opts);
  window.addEventListener('keydown', event => {
    if (event.key === 'Tab') { closeMenu(true); return; }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeMenu(true);
      return;
    }
    if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    const rows = [...list.querySelectorAll('button:enabled')];
    const index = rows.indexOf(document.activeElement);
    event.preventDefault();
    event.stopImmediatePropagation();
    focusRow({ArrowDown:index+1,ArrowUp:index<0?-1:index-1,Home:0,End:-1}[event.key]);
  },opts);
  window.addEventListener('resize',requestLayout,opts);
  if (keyboard) focusRow(0);
}

// Animate the visual offset only. Obstacle checks always use the final box,
// including during a scale animation, a resize or a second layout pass.
const positions = new WeakMap();
function moveNotification(card, left, bottom) {
  const previous = positions.get(card);
  const visible = card.style.visibility !== 'hidden';
  const top = innerHeight - bottom - card.offsetHeight;
  const sameViewport = previous?.width === innerWidth && previous?.height === innerHeight;
  if (sameViewport && previous.left === left && previous.top === top && visible) {
    card.style.bottom = bottom+'px';
    return;
  }
  // On resize, the old coordinates may now be off screen. Snap into bounds.
  const move = sameViewport && visible && card.animate;
  const [tx,ty] = move && previous.animation?.playState === 'running'
    ? getComputedStyle(card).translate.split(' ').map(parseFloat) : [];
  previous?.animation?.cancel();
  card.style.left = left+'px';
  card.style.bottom = bottom+'px';
  const position = {left,top,width:innerWidth,height:innerHeight};
  positions.set(card,position);
  if (!move) return;
  const x = previous.left - left + (tx || 0), y = previous.top - top + (ty || 0);
  position.animation = card.animate([{translate:x+'px '+y+'px'}, {translate:'0px 0px'}],
    {id:'taskbar-move',duration:200,easing:'cubic-bezier(.2,.75,.25,1)'});
}

// Lay out notifications using the same geometry as the menu. Phone bubbles
// are placed first, and terminal notifications can pass them as an obstacle.
export function positionNotification(card, anchor, avoid = null) {
  const bar = document.getElementById('lichsoma-taskbar');
  if (!bar || !anchor?.offsetWidth) return false;
  const rect = anchor.getBoundingClientRect();
  const x = rect.left + rect.width/2;
  const w = card.offsetWidth, h = card.offsetHeight;
  const blocks = [menu?.panel, avoid].filter(el=>el?.offsetWidth).map(el=>({
    left:el.offsetLeft, right:el.offsetLeft+el.offsetWidth, top:el.offsetTop
  }));
  const base = bar.getBoundingClientRect().top - 12;
  const candidates = [x - w*2/3, ...blocks.flatMap(b=>[b.left-w-12,b.right+12])];
  for (const candidate of candidates) {
    const left = Math.max(8, Math.min(candidate, innerWidth-w-8));
    let bottom = base;
    for (const b of blocks) if (left+w+8>b.left && left<b.right+8) bottom = Math.min(bottom,b.top-12);
    if (bottom-h < 6) continue;
    moveNotification(card,left,innerHeight-bottom);
    card.style.setProperty('--tip',(Math.max(12,Math.min(w-12,x-left))-card.clientLeft)+'px');
    return true;
  }
  return false;
}
