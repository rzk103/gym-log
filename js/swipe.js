/**
 * Swipe-left-to-delete for list rows.
 *
 * Markup:
 *   <div class="swipe" data-swipe="handlerName" data-...>
 *     <div class="swipe-bg">Delete</div>
 *     <div class="swipe-fg"> ...row content... </div>
 *   </div>
 * A swipe past the threshold calls actions[handlerName](rowElement).
 * Vertical scrolling keeps working (touch-action: pan-y on .swipe-fg).
 */

import { actions, suppressNextClick, haptic } from './core.js';

let s = null;

function reset(row, animate = true) {
  const fg = row.querySelector('.swipe-fg');
  fg.style.transition = animate ? 'transform .18s ease' : '';
  fg.style.transform = '';
  row.classList.remove('swiping', 'armed');
}

export function initSwipe(root = document) {
  root.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.swipe');
    if (!row || (e.pointerType === 'mouse' && e.button !== 0)) return;
    s = { row, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, active: false, armed: false };
  });

  root.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.active) {
      if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        s.active = true;
        s.row.classList.add('swiping');
        try { s.row.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      } else if (Math.abs(dy) > 10 || dx > 10) { s = null; return; } else return;
    }
    s.dx = Math.min(0, dx);
    const fg = s.row.querySelector('.swipe-fg');
    fg.style.transition = '';
    fg.style.transform = `translateX(${s.dx}px)`;
    const armed = -s.dx > Math.min(120, s.row.offsetWidth * 0.35);
    if (armed !== s.armed) { s.armed = armed; s.row.classList.toggle('armed', armed); if (armed) haptic(8); }
  });

  const end = (e) => {
    if (!s || e.pointerId !== s.id) return;
    const { row, active, armed } = s;
    s = null;
    if (!active) return;
    suppressNextClick();
    if (armed && e.type === 'pointerup') {
      const fg = row.querySelector('.swipe-fg');
      fg.style.transition = 'transform .16s ease';
      fg.style.transform = 'translateX(-100%)';
      setTimeout(() => actions[row.dataset.swipe]?.(row), 150);
    } else reset(row);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
}
