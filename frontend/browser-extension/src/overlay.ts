// Bouton « Télécharger avec <nom> » sur les vidéos (activé par l'utilisateur depuis le popup).
// Il apparaît au survol d'une vidéo assez grande et envoie son adresse à l'application ;
// tout est dans un Shadow DOM : les styles de la page ne l'atteignent pas, ni l'inverse.
import styles from 'overlay-styles';
import type { MessageKey } from './messages';
import { videoTarget } from './video-target';

const MIN_WIDTH = 240;
const MIN_HEIGHT = 135;
const MARGIN = 12;
const HIDE_DELAY_MS = 1500;

const msg = (key: MessageKey) => chrome.i18n.getMessage(key);

const host = document.createElement('div');
// Style en ligne : les feuilles de style de la page ne peuvent ni cacher ni déplacer l'hôte.
host.style.cssText =
  'all:initial;position:fixed;z-index:2147483647;top:0;left:0;display:block;pointer-events:none';
const shadow = host.attachShadow({ mode: 'open' });
const style = document.createElement('style');
style.textContent = styles;
const button = document.createElement('button');
button.type = 'button';
button.className = 'button';
// Flèche de téléchargement (tracé simple, couleur du texte).
button.innerHTML =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/></svg>';
const label = document.createElement('span');
label.textContent = msg('overlayButton');
button.append(label);
shadow.append(style, button);

const scheme = matchMedia('(prefers-color-scheme: light)');
const applyTheme = () => {
  host.dataset.theme = scheme.matches ? 'light' : 'dark';
};
applyTheme();
scheme.addEventListener('change', applyTheme);

let current: HTMLVideoElement | null = null;
let hideTimer: number | undefined;
let busy = false;

function attach(): void {
  if (!host.isConnected) document.documentElement.append(host);
}

function show(video: HTMLVideoElement): void {
  attach();
  window.clearTimeout(hideTimer);
  current = video;
  const rect = video.getBoundingClientRect();
  const width = button.offsetWidth || 200;
  host.style.transform = `translate(${Math.max(MARGIN, rect.right - width - MARGIN)}px, ${Math.max(
    MARGIN,
    rect.top + MARGIN,
  )}px)`;
  button.dataset.visible = 'true';
}

function hideSoon(): void {
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (busy) return;
    button.dataset.visible = 'false';
    current = null;
  }, HIDE_DELAY_MS);
}

/** Vidéo assez grande et visible sous le pointeur (les lecteurs la recouvrent souvent). */
function videoAt(x: number, y: number): HTMLVideoElement | null {
  for (const video of Array.from(document.querySelectorAll('video'))) {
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
    if (frame) return;
    const { clientX, clientY } = event;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (event.composedPath().includes(host)) return window.clearTimeout(hideTimer);
      const video = videoAt(clientX, clientY);
      if (video) show(video);
      else if (current) hideSoon();
    });
  },
  { passive: true },
);
window.addEventListener('scroll', () => (current ? show(current) : undefined), { passive: true });

function feedback(text: string, tone: 'success' | 'danger'): void {
  label.textContent = text;
  button.dataset.tone = tone;
  window.setTimeout(() => {
    label.textContent = msg('overlayButton');
    delete button.dataset.tone;
    busy = false;
    hideSoon();
  }, 3000);
}

button.addEventListener('click', (event) => {
  event.preventDefault();
  event.stopPropagation();
  if (!current || busy) return;
  busy = true;
  const target = videoTarget(location.href, current.currentSrc || current.src);
  chrome.runtime
    .sendMessage({ type: 'send', ...target, title: document.title })
    .then((result: { ok: boolean; target?: string; reason?: string }) => {
      if (result.ok) {
        feedback(
          msg(result.target === 'media' ? 'overlaySentMedia' : 'overlaySentDownload'),
          'success',
        );
      } else {
        feedback(
          msg(
            result.reason === 'offline'
              ? 'overlayOffline'
              : result.reason === 'unpaired'
                ? 'overlayUnpaired'
                : 'sendFailed',
          ),
          'danger',
        );
      }
    })
    .catch(() => feedback(msg('sendFailed'), 'danger'));
});
