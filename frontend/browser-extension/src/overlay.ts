// Bouton « Télécharger avec <nom> » sur les vidéos (activé par l'utilisateur depuis le popup).
// Bouton rond en haut à gauche de la vidéo (les lecteurs placent leurs commandes à droite),
// libellé au survol, « × » pour le masquer sur cette vidéo. Un clic ouvre la liste des qualités
// donnée par l'application ; choisir une qualité lance le téléchargement, suivi dans une petite
// fenêtre de l'application. Seuls les clics réels comptent (`isTrusted`) : une page ne peut pas
// déclencher un téléchargement à la place de l'utilisateur. Tout vit dans un Shadow DOM.
import type { QuickChoice, QuickOptions } from '@app/shared/extension-values';
import styles from 'overlay-styles';
import type { AppResult } from './app';
import type { MessageKey } from './messages';
import { videoTarget } from './video-target';

const MIN_WIDTH = 240;
const MIN_HEIGHT = 135;
const MARGIN = 12;
const HIDE_DELAY_MS = 1500;

const msg = (key: MessageKey, values: Record<string, string> = {}) =>
  chrome.i18n.getMessage(key).replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);
const locale = chrome.i18n.getUILanguage();

/** Élément du Shadow DOM, textes passés par `textContent` (jamais interprétés comme du HTML). */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}

const host = document.createElement('div');
// Style en ligne : les feuilles de style de la page ne peuvent ni cacher ni déplacer l'hôte.
host.style.cssText =
  'all:initial;position:fixed;z-index:2147483647;top:0;left:0;display:block;pointer-events:none';
const shadow = host.attachShadow({ mode: 'open' });
const style = document.createElement('style');
style.textContent = styles;

const group = el('div', 'group');
const button = el('button', 'button');
button.type = 'button';
// Nom accessible même quand le libellé est masqué (bouton rond).
button.setAttribute('aria-label', msg('overlayButton'));
button.setAttribute('aria-haspopup', 'menu');
button.setAttribute('aria-expanded', 'false');
const label = el('span', 'label', msg('overlayButton'));
button.append(icon('M12 4v11m0 0-4-4m4 4 4-4M5 19h14'), label);
const dismiss = el('button', 'dismiss');
dismiss.type = 'button';
dismiss.setAttribute('aria-label', msg('overlayDismiss'));
dismiss.title = msg('overlayDismiss');
dismiss.append(icon('M6 6l12 12M18 6 6 18'));
const menu = el('div', 'menu');
menu.setAttribute('role', 'menu');
menu.hidden = true;
group.append(button, dismiss, menu);
shadow.append(style, group);

const scheme = matchMedia('(prefers-color-scheme: light)');
const applyTheme = () => {
  host.dataset.theme = scheme.matches ? 'light' : 'dark';
};
applyTheme();
scheme.addEventListener('change', applyTheme);

let current: HTMLVideoElement | null = null;
let hideTimer: number | undefined;
/** Vidéos sur lesquelles l'utilisateur a masqué le bouton (jusqu'au rechargement de la page). */
const dismissed = new WeakSet<HTMLVideoElement>();

function place(video: HTMLVideoElement): void {
  const rect = video.getBoundingClientRect();
  host.style.transform = `translate(${Math.max(MARGIN, rect.left + MARGIN)}px, ${Math.max(
    MARGIN,
    rect.top + MARGIN,
  )}px)`;
}

function show(video: HTMLVideoElement): void {
  if (!host.isConnected) document.documentElement.append(host);
  window.clearTimeout(hideTimer);
  if (current !== video) closeMenu();
  current = video;
  place(video);
  group.dataset.visible = 'true';
}

function hide(): void {
  group.dataset.visible = 'false';
  closeMenu();
  current = null;
}

function hideSoon(): void {
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (menu.hidden) hide();
  }, HIDE_DELAY_MS);
}

/** Vidéo assez grande sous le pointeur (les lecteurs la recouvrent souvent d'autres calques). */
function videoAt(x: number, y: number): HTMLVideoElement | null {
  for (const video of Array.from(document.querySelectorAll('video'))) {
    if (dismissed.has(video)) continue;
    const rect = video.getBoundingClientRect();
    if (rect.width < MIN_WIDTH || rect.height < MIN_HEIGHT) continue;
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return video;
  }
  return null;
}

let frame = 0;
document.addEventListener(
  'pointermove',
  (event) => {
    // Pointeur sur le bouton ou le menu : rien ne bouge.
    if (event.composedPath().includes(host)) {
      window.clearTimeout(hideTimer);
      return;
    }
    if (frame) return;
    const { clientX, clientY } = event;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const video = videoAt(clientX, clientY);
      if (video) show(video);
      else if (current) hideSoon();
    });
  },
  { passive: true },
);
window.addEventListener('scroll', () => (current ? place(current) : undefined), { passive: true });
document.addEventListener('pointerdown', (event) => {
  if (!menu.hidden && !event.composedPath().includes(host)) closeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !menu.hidden) {
    closeMenu();
    button.focus();
  }
});

function closeMenu(): void {
  menu.hidden = true;
  menu.replaceChildren();
  button.setAttribute('aria-expanded', 'false');
}

function menuMessage(text: string, tone?: 'danger' | 'success'): void {
  const line = el('p', 'message', text);
  line.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
  if (tone) line.dataset.tone = tone;
  menu.replaceChildren(line);
}

function failure(result: AppResult<unknown>): string {
  if (result.ok) return '';
  if (result.reason === 'offline') return msg('overlayOffline');
  if (result.reason === 'unpaired') return msg('overlayUnpaired');
  return result.message ?? msg('sendFailed');
}

/** « 120 Mo », « 1,4 Go » dans la langue du navigateur. */
function size(bytes: number | null): string {
  if (bytes === null) return '';
  // Unités dans la langue choisie par le navigateur pour les textes de l'extension.
  const units = msg('sizeUnits').split(' ');
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: value < 10 ? 1 : 0 });
  return `≈ ${number.format(value)} ${units[unit]}`;
}

function item(text: string, detail: string, onChoose: () => void): HTMLButtonElement {
  const entry = el('button', 'item');
  entry.type = 'button';
  entry.setAttribute('role', 'menuitem');
  entry.append(el('span', 'itemLabel', text));
  if (detail) entry.append(el('span', 'itemDetail', detail));
  entry.addEventListener('click', (event) => {
    event.stopPropagation();
    if (event.isTrusted) onChoose();
  });
  return entry;
}

async function request<T>(message: object): Promise<AppResult<T>> {
  try {
    return (await chrome.runtime.sendMessage(message)) as AppResult<T>;
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Vidéo choisie : adresse envoyée et Referer que le navigateur aurait envoyé. */
interface Target {
  url: string;
  referer?: string;
}

async function download(target: Target, title: string, choice: QuickChoice): Promise<void> {
  menuMessage(msg('overlayStarting'));
  const result = await request<{ jobId: string }>({ type: 'download', ...target, title, choice });
  if (!result.ok) return menuMessage(failure(result), 'danger');
  menuMessage(msg('overlayStarted'), 'success');
  window.setTimeout(closeMenu, 2500);
}

function renderOptions(target: Target, options: QuickOptions): void {
  const entries: HTMLElement[] = [];
  if (options.kind === 'video') {
    entries.push(el('p', 'menuTitle', options.title));
    for (const video of options.video) {
      const quality = video.height ? `${video.height}p` : msg('overlayBest');
      entries.push(
        item(
          `${quality} · ${video.ext.toUpperCase()}`,
          size(video.size),
          () => void download(target, options.title, { kind: 'video', height: video.height }),
        ),
      );
    }
    for (const audio of options.audio) {
      entries.push(
        item(
          msg('overlayAudio', { format: audio.format.toUpperCase() }),
          size(audio.size),
          () => void download(target, options.title, { kind: 'audio', format: audio.format }),
        ),
      );
    }
  } else if (options.kind === 'file') {
    entries.push(el('p', 'menuTitle', options.name));
    entries.push(
      item(msg('overlayFile'), '', () => void download(target, options.name, { kind: 'file' })),
    );
  } else {
    entries.push(el('p', 'menuTitle', options.title));
    entries.push(
      item(msg('overlayOpen'), '', () => {
        void request({ type: 'send', ...target, kind: 'page', title: options.title }).then(
          (result) => (result.ok ? closeMenu() : menuMessage(failure(result), 'danger')),
        );
      }),
    );
  }
  menu.replaceChildren(...entries);
  menu.querySelector<HTMLButtonElement>('.item')?.focus();
}

button.addEventListener('click', (event) => {
  event.preventDefault();
  event.stopPropagation();
  if (!event.isTrusted || !current) return;
  if (!menu.hidden) return closeMenu();
  const { url, referer } = videoTarget(location.href, current.currentSrc || current.src, {
    inFrame: window !== window.top,
    referrer: document.referrer,
  });
  const target: Target = { url, ...(referer ? { referer } : {}) };
  menu.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  menuMessage(msg('overlayAnalyzing'));
  void request<QuickOptions>({ type: 'analyze', ...target }).then((result) => {
    if (menu.hidden) return;
    if (result.ok) renderOptions(target, result.value);
    else menuMessage(failure(result), 'danger');
  });
});

dismiss.addEventListener('click', (event) => {
  event.preventDefault();
  event.stopPropagation();
  if (!event.isTrusted || !current) return;
  dismissed.add(current);
  hide();
});
