import { guideTo, guidePress } from './screenGuide';
/**
 * Lets Bill Pro AI use the controls on the current screen: tick or untick a box, switch something
 * on or off, pick an option, type into a field, press a button.
 *
 * Each request sends a short list of what's on screen (snapshotScreenControls). The agent answers
 * with steps that name those controls; runScreenSteps carries them out while the user watches.
 *
 * Saving, sending, deleting, paying and similar buttons are "protected": the agent has to get the
 * user's OK first (an Approve card in the chat), and this file refuses to press them without it.
 */

export interface ScreenControl {
  ref: string;
  kind: 'button' | 'checkbox' | 'radio' | 'switch' | 'select' | 'text' | 'tab' | 'option';
  label: string;
  /** on/off for checkboxes and switches, the chosen option for selects, the text in a field. */
  state?: string;
  /** For selects: the options to choose from. */
  options?: string[];
  disabled?: boolean;
  /** Pressing it saves, sends, deletes or pays: needs the user's OK. */
  protected?: boolean;
}

export interface ScreenStep {
  ref: string;
  label?: string;
  /** 'point' only shows where it is and explains (value = what to tell the user); it doesn't touch it. */
  action: 'click' | 'check' | 'uncheck' | 'toggle' | 'select' | 'type' | 'point';
  value?: string;
  /** Short line for the on-screen bubble, in the user's language. */
  say?: string;
}

const REF_ATTR = 'data-billpro-ref';
const MAX_CONTROLS = 80;
const SELECTOR = [
  'button',
  'input:not([type=hidden]):not([type=password]):not([type=file])',
  'select',
  'textarea',
  '[role=button]',
  '[role=switch]',
  '[role=checkbox]',
  '[role=radio]',
  '[role=tab]',
  '[role=option]',
  '[role=menuitem]',
].join(',');

/** Words on a button that mean it saves, sends, deletes, pays or submits something. */
export const PROTECTED_LABEL =
  /\b(save|saving|send|submit|delete|remove|pay|paid|confirm|create|convert|approve|publish|post|share|whatsapp|e-?mail|place order|checkout|log ?out|sign ?out|discard|void|refund|record|import|upload|reset|clear all|archive|update)\b/i;

const clean = (text: string | null | undefined, max = 50) =>
  String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);

function labelOf(el: HTMLElement): string {
  const aria = el.getAttribute('aria-label');
  if (aria) return clean(aria);
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ');
    if (clean(text)) return clean(text);
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    const own = el.labels?.[0]?.textContent;
    if (clean(own)) return clean(own);
    // A label just before the field in the same group (common in Bill Pro's forms).
    const group = el.closest('div, label, td');
    const groupLabel = group?.querySelector('label')?.textContent;
    if (clean(groupLabel)) return clean(groupLabel);
    return clean(el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('title') || '');
  }
  return clean(el.innerText || el.getAttribute('title') || el.getAttribute('value') || '');
}

function kindOf(el: HTMLElement): ScreenControl['kind'] {
  const role = el.getAttribute('role');
  if (role === 'switch') return 'switch';
  if (role === 'checkbox') return 'checkbox';
  if (role === 'radio') return 'radio';
  if (role === 'tab') return 'tab';
  if (role === 'option' || role === 'menuitem') return 'option';
  if (el instanceof HTMLSelectElement) return 'select';
  if (el instanceof HTMLTextAreaElement) return 'text';
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox') return 'checkbox';
    if (el.type === 'radio') return 'radio';
    if (['button', 'submit', 'reset'].includes(el.type)) return 'button';
    return 'text';
  }
  return 'button';
}

function isOn(el: HTMLElement): boolean {
  if (el instanceof HTMLInputElement) return el.checked;
  const aria = el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected');
  return aria === 'true';
}

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const style = getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

export function isProtectedElement(el: HTMLElement): boolean {
  // A real submit button (inside a form) saves that form. A <button> with no type reports
  // "submit" even outside a form, so the form check matters.
  if ((el instanceof HTMLButtonElement || el instanceof HTMLInputElement) && el.type === 'submit' && el.form) return true;
  const kind = kindOf(el);
  if (kind !== 'button' && kind !== 'option') return false;
  return PROTECTED_LABEL.test(labelOf(el));
}

/** Controls the user can see on the current screen (not the Bill Pro AI panel itself). */
export function snapshotScreenControls(): ScreenControl[] {
  if (typeof document === 'undefined') return [];
  const all = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)).filter(
    el => !el.closest('[data-billpro-ai]') && !el.closest('nav, aside') && isVisible(el)
  );
  const inDialog = (el: HTMLElement) => Boolean(el.closest('[role=dialog], [aria-modal=true], .modal'));
  const inView = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight;
  };
  // An open dialog comes first, then what's in view, then the rest of the page.
  const rank = (el: HTMLElement) => (inDialog(el) ? 0 : inView(el) ? 1 : 2);
  const sorted = all.map((el, i) => ({ el, i, r: rank(el) })).sort((a, b) => a.r - b.r || a.i - b.i);

  const out: ScreenControl[] = [];
  let n = 0;
  for (const { el } of sorted) {
    if (out.length >= MAX_CONTROLS) break;
    const label = labelOf(el);
    if (!label) continue;
    const kind = kindOf(el);
    const ref = el.getAttribute(REF_ATTR) || `c${++n}_${Math.random().toString(36).slice(2, 5)}`;
    el.setAttribute(REF_ATTR, ref);
    const control: ScreenControl = { ref, kind, label };
    if (kind === 'checkbox' || kind === 'switch' || kind === 'radio' || kind === 'tab') control.state = isOn(el) ? 'on' : 'off';
    if (el instanceof HTMLSelectElement) {
      control.state = clean(el.selectedOptions[0]?.text, 40);
      control.options = Array.from(el.options).slice(0, 12).map(o => clean(o.text, 30)).filter(Boolean);
    } else if (kind === 'text') {
      control.state = clean((el as HTMLInputElement).value, 40);
    }
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') control.disabled = true;
    if (isProtectedElement(el)) control.protected = true;
    out.push(control);
  }
  return out;
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function findControl(step: ScreenStep): HTMLElement | null {
  const byRef = document.querySelector<HTMLElement>(`[${REF_ATTR}="${CSS.escape(step.ref)}"]`);
  if (byRef && byRef.isConnected) return byRef;
  // The screen re-rendered: look for the same label instead.
  if (!step.label) return null;
  const want = step.label.toLowerCase();
  return (
    Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)).find(
      el => !el.closest('[data-billpro-ai]') && isVisible(el) && labelOf(el).toLowerCase() === want
    ) || null
  );
}

/** Sets a React-controlled field's value so React sees the change. */
function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  if (!(el instanceof HTMLSelectElement)) el.dispatchEvent(new Event('change', { bubbles: true }));
}

/** What the bubble says while doing a step (unless the agent gave its own line). */
function bubbleLine(step: ScreenStep, name: string): string {
  if (step.say) return step.say;
  switch (step.action) {
    case 'check': return `Ticking “${name}”`;
    case 'uncheck': return `Unticking “${name}”`;
    case 'toggle': return `Switching “${name}”`;
    case 'select': return `Choosing “${step.value}” here`;
    case 'type': return `Typing into “${name}”`;
    case 'point': return step.value || `It's here: “${name}”`;
    default: return `Clicking “${name}”`;
  }
}

export interface ScreenStepsResult {
  done: string[];
  problems: string[];
}

/**
 * Carries out the agent's steps on screen, one at a time. A protected button is pressed only when
 * `approved` is true (the user approved it in the chat).
 */
export async function runScreenSteps(steps: ScreenStep[], approved: boolean): Promise<ScreenStepsResult> {
  const done: string[] = [];
  const problems: string[] = [];
  for (const step of steps) {
    const el = findControl(step);
    const name = step.label || 'that control';
    if (!el) {
      problems.push(`Couldn't find “${name}” on the screen any more.`);
      continue;
    }
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
      problems.push(`“${name}” is disabled right now.`);
      continue;
    }
    if (step.action === 'point') {
      await guideTo(el, bubbleLine(step, name), { linger: 6000 });
      done.push(name);
      continue;
    }
    if (isProtectedElement(el) && !approved) {
      // Never pressed without your OK: show where it is instead.
      await guideTo(el, `Press “${name}” here when you're ready. I need your OK to do it.`, { linger: 6000 });
      problems.push(`“${name}” needs your OK first.`);
      continue;
    }
    await guideTo(el, bubbleLine(step, name));
    if (step.action === 'click' || step.action === 'toggle' || step.action === 'check' || step.action === 'uncheck') guidePress(el);
    const kind = kindOf(el);
    switch (step.action) {
      case 'check':
      case 'uncheck': {
        const want = step.action === 'check';
        if (isOn(el) !== want) el.click();
        break;
      }
      case 'select': {
        if (el instanceof HTMLSelectElement) {
          const want = String(step.value || '').toLowerCase().trim();
          const option =
            Array.from(el.options).find(o => o.text.toLowerCase().trim() === want || o.value.toLowerCase() === want) ||
            Array.from(el.options).find(o => o.text.toLowerCase().includes(want));
          if (!option) {
            problems.push(`“${name}” has no option “${step.value}”.`);
            continue;
          }
          setNativeValue(el, option.value);
        } else {
          el.click();
        }
        break;
      }
      case 'type': {
        if (kind === 'text' && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
          el.focus();
          setNativeValue(el, String(step.value ?? ''));
        } else {
          problems.push(`“${name}” isn't a field I can type into.`);
          continue;
        }
        break;
      }
      default:
        el.click();
    }
    done.push(name);
    await wait(320);
  }
  return { done, problems };
}
