/**
 * The on-screen guide: a pointer that glides to the control Bill Pro AI is about to use, a ring
 * around it, and a small bubble that first "thinks" (three dots), then types what it's doing:
 * "Selecting Non-GST here", or "Press Save Draft when you're ready".
 *
 * Plain DOM on top of the page (no React), so it works on any screen. It follows the control if
 * the page scrolls and never blocks clicks (pointer-events: none).
 */

const GREEN = '#166534';
const PAPER = '#fbf8f2';
const INK = '#1f2e2d';
const Z = 2147483000;

let root: HTMLDivElement | null = null;
let cursor: HTMLDivElement | null = null;
let ring: HTMLDivElement | null = null;
let bubble: HTMLDivElement | null = null;
let bubbleText: HTMLSpanElement | null = null;
let target: HTMLElement | null = null;
let raf = 0;
let hideTimer = 0;
let run = 0;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function ensure(): void {
  if (root?.isConnected) return;
  if (!document.getElementById('billpro-guide-style')) {
    const style = document.createElement('style');
    style.id = 'billpro-guide-style';
    style.textContent = `
@keyframes billpro-guide-dot { 0%, 80%, 100% { opacity: .25; transform: translateY(0) } 40% { opacity: 1; transform: translateY(-2px) } }
@keyframes billpro-guide-press { 0% { transform: scale(1) } 45% { transform: scale(.82) } 100% { transform: scale(1) } }
@keyframes billpro-guide-ripple { from { opacity: .55; transform: translate(-50%,-50%) scale(.4) } to { opacity: 0; transform: translate(-50%,-50%) scale(2.2) } }
@keyframes billpro-guide-ring { 0%, 100% { box-shadow: 0 0 0 3px rgba(22,101,52,.28) } 50% { box-shadow: 0 0 0 6px rgba(22,101,52,.12) } }
.billpro-guide-dots span { display:inline-block; width:5px; height:5px; margin:0 1.5px; border-radius:50%; background:${GREEN}; animation: billpro-guide-dot 1s infinite ease-in-out; }
.billpro-guide-dots span:nth-child(2) { animation-delay: .15s } .billpro-guide-dots span:nth-child(3) { animation-delay: .3s }
@media (prefers-reduced-motion: reduce) { .billpro-guide-dots span { animation: none; opacity: .7 } }`;
    document.head.appendChild(style);
  }
  root = document.createElement('div');
  root.setAttribute('data-billpro-ai', '');
  root.setAttribute('aria-hidden', 'true');
  Object.assign(root.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: String(Z), opacity: '0', transition: 'opacity 160ms ease-out' });

  ring = document.createElement('div');
  Object.assign(ring.style, {
    position: 'fixed', borderRadius: '10px', border: `2px solid ${GREEN}`, opacity: '0',
    transition: 'opacity 160ms ease-out', animation: 'billpro-guide-ring 1.6s ease-in-out infinite',
  });

  cursor = document.createElement('div');
  cursor.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" style="filter: drop-shadow(0 2px 3px rgba(0,0,0,.25))"><path d="M4 2.5l15 8.2-6.6 1.7-3 6.3z" fill="${GREEN}" stroke="${PAPER}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  Object.assign(cursor.style, {
    position: 'fixed', left: '0', top: '0', width: '22px', height: '22px',
    transform: `translate(${window.innerWidth - 80}px, ${window.innerHeight - 80}px)`,
    transition: 'transform 520ms cubic-bezier(0.23, 1, 0.32, 1)',
  });

  bubble = document.createElement('div');
  Object.assign(bubble.style, {
    position: 'fixed', left: '0', top: '0', maxWidth: '260px', padding: '8px 12px 8px 10px',
    borderRadius: '14px', background: PAPER, color: INK, font: '600 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif',
    boxShadow: '0 0 0 1px rgba(31,46,45,.10), 0 8px 24px -6px rgba(31,46,45,.30)',
    display: 'flex', alignItems: 'center', gap: '8px', opacity: '0', transform: 'scale(.96)',
    transformOrigin: 'top left', transition: 'opacity 160ms ease-out, transform 200ms cubic-bezier(0.23, 1, 0.32, 1)',
  });
  const badge = document.createElement('span');
  badge.textContent = 'BP';
  Object.assign(badge.style, {
    flex: 'none', width: '20px', height: '20px', borderRadius: '50%', background: GREEN, color: PAPER,
    font: '700 9px/20px system-ui, sans-serif', textAlign: 'center',
  });
  bubbleText = document.createElement('span');
  bubble.append(badge, bubbleText);

  root.append(ring, cursor, bubble);
  document.body.appendChild(root);
}

/** Keeps ring, pointer and bubble on the control while the page scrolls or moves. */
function follow(): void {
  cancelAnimationFrame(raf);
  const tick = () => {
    if (!target || !ring || !bubble || !cursor) return;
    const r = target.getBoundingClientRect();
    Object.assign(ring.style, { left: `${r.left - 5}px`, top: `${r.top - 5}px`, width: `${r.width + 10}px`, height: `${r.height + 10}px` });
    // Bubble below the control, or above it near the bottom of the screen; kept inside the window.
    const bw = bubble.offsetWidth || 220;
    const bh = bubble.offsetHeight || 36;
    const below = r.bottom + bh + 18 < window.innerHeight;
    const left = Math.min(Math.max(8, r.left + Math.min(r.width / 2, 40)), window.innerWidth - bw - 8);
    const top = below ? r.bottom + 12 : r.top - bh - 12;
    bubble.style.transformOrigin = below ? 'top left' : 'bottom left';
    bubble.style.left = `${left}px`;
    bubble.style.top = `${Math.max(8, top)}px`;
    raf = requestAnimationFrame(tick);
  };
  tick();
}

function pointerTo(el: HTMLElement): void {
  if (!cursor) return;
  const r = el.getBoundingClientRect();
  const x = r.left + Math.min(r.width * 0.6, r.width - 6);
  const y = r.top + r.height * 0.55;
  cursor.style.transform = `translate(${x}px, ${y}px)`;
}

export interface GuideOptions {
  /** How long the bubble stays after the step (ms). */
  linger?: number;
}

/**
 * Glides to `el`, shows the thinking dots, then types `text` in the bubble.
 * Resolves once the text is shown, so the caller can act (click, select…) right after.
 */
export async function guideTo(el: HTMLElement, text: string, options: GuideOptions = {}): Promise<void> {
  ensure();
  const id = ++run;
  const reduced = reducedMotion();
  window.clearTimeout(hideTimer);
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center', inline: 'nearest' });
  await wait(reduced ? 30 : 260);
  if (id !== run || !root || !ring || !bubble || !bubbleText) return;

  target = el;
  root.style.opacity = '1';
  ring.style.opacity = '1';
  follow();
  pointerTo(el);

  // Thinking…
  bubbleText.innerHTML = '<span class="billpro-guide-dots"><span></span><span></span><span></span></span>';
  bubble.style.opacity = '1';
  bubble.style.transform = 'scale(1)';
  await wait(reduced ? 120 : 520);
  if (id !== run) return;

  // …then type what it's doing (capped so long text doesn't drag).
  if (reduced) {
    bubbleText.textContent = text;
  } else {
    const step = Math.max(1, Math.ceil(text.length / 40));
    for (let i = step; i < text.length + step; i += step) {
      if (id !== run) return;
      bubbleText.textContent = text.slice(0, Math.min(i, text.length));
      await wait(18);
    }
  }
  await wait(reduced ? 60 : 260);
  scheduleHide(options.linger ?? 1600, id);
}

/** A little press animation on the pointer, with a ripple where it clicks. */
export function guidePress(el: HTMLElement): void {
  if (!root || !cursor || reducedMotion()) return;
  cursor.firstElementChild?.animate?.(
    [{ transform: 'scale(1)' }, { transform: 'scale(.82)' }, { transform: 'scale(1)' }],
    { duration: 220, easing: 'ease-out' }
  );
  const r = el.getBoundingClientRect();
  const ripple = document.createElement('div');
  Object.assign(ripple.style, {
    position: 'fixed', left: `${r.left + Math.min(r.width * 0.6, r.width - 6)}px`, top: `${r.top + r.height * 0.55}px`,
    width: '28px', height: '28px', borderRadius: '50%', background: GREEN,
    animation: 'billpro-guide-ripple 420ms ease-out forwards',
  });
  root.appendChild(ripple);
  setTimeout(() => ripple.remove(), 450);
}

function scheduleHide(after: number, id: number): void {
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (id !== run) return;
    hideGuide();
  }, after);
}

/** Fades the guide out. */
export function hideGuide(): void {
  if (!root || !bubble || !ring) return;
  root.style.opacity = '0';
  bubble.style.opacity = '0';
  bubble.style.transform = 'scale(.96)';
  ring.style.opacity = '0';
  setTimeout(() => {
    if (root?.style.opacity === '0') {
      cancelAnimationFrame(raf);
      target = null;
    }
  }, 200);
}
