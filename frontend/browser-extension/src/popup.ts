// Popup de l'extension : association (une fois), puis « Envoyer cette page » et la liste des
// vidéos, sons et fichiers repérés sur la page. Aucun texte en dur : tout vient de `_locales`.
import { normalizePairingCode } from '@app/shared/extension-values';
import {
  forgetPairing,
  hello,
  readPairing,
  savePairing,
  sendToApp,
  storedPort,
  type AppResult,
} from './app';
import type { Pairing } from './app';
import { collectPage, type DetectedItem, type PageScan } from './detect';
import type { MessageKey } from './messages';
import { disableOverlay, enableOverlay, overlayEnabled } from './overlay-control';

const msg = (key: MessageKey) => chrome.i18n.getMessage(key);
const root = document.getElementById('root') as HTMLElement;

// Thème du système, comme l'application (couleurs dans tokens.css).
const scheme = matchMedia('(prefers-color-scheme: light)');
const applyTheme = () => {
  document.documentElement.dataset.theme = scheme.matches ? 'light' : 'dark';
};
applyTheme();
scheme.addEventListener('change', applyTheme);
document.documentElement.lang = chrome.i18n.getUILanguage().startsWith('fr') ? 'fr' : 'en';
document.title = msg('actionTitle');

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: { className?: string; text?: string; attrs?: Record<string, string> } = {},
  children: Node[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text) node.textContent = options.text;
  for (const [name, value] of Object.entries(options.attrs ?? {})) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function header(): HTMLElement {
  return el('header', { className: 'header' }, [
    el('img', { attrs: { src: 'icon.png', alt: '', width: '24', height: '24' } }),
    el('h1', { text: msg('actionTitle') }),
  ]);
}

/** Zone d'annonce (lecteurs d'écran) pour le résultat d'une action. */
function statusLine(): HTMLParagraphElement {
  return el('p', { className: 'status', attrs: { role: 'status', 'aria-live': 'polite' } });
}

function show(status: HTMLElement, text: string, tone: 'success' | 'danger'): void {
  status.textContent = text;
  status.dataset.tone = tone;
}

function failureText(result: AppResult<unknown>): string {
  if (result.ok) return '';
  return msg(
    result.reason === 'offline'
      ? 'appOffline'
      : result.reason === 'unpaired'
        ? 'appUnpaired'
        : 'sendFailed',
  );
}

/** Onglet visé : `?tab=<id>` si le popup est ouvert dans un onglet, sinon l'onglet actif. */
async function targetTab(): Promise<chrome.tabs.Tab | undefined> {
  const requested = Number(new URLSearchParams(location.search).get('tab'));
  if (requested) return chrome.tabs.get(requested);
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  return active;
}

async function scan(tab: chrome.tabs.Tab | undefined): Promise<PageScan | null> {
  if (tab?.id === undefined || !/^(https?|ftp):/.test(tab.url ?? '')) return null;
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectPage,
    });
    return (result?.result as PageScan | undefined) ?? null;
  } catch {
    // Page protégée (boutique d'extensions, PDF intégré…) : la page seule reste envoyable.
    return { url: tab.url ?? '', title: tab.title ?? '', items: [] };
  }
}

function renderPairing(error?: string): void {
  const status = statusLine();
  const input = el('input', {
    className: 'input',
    attrs: {
      id: 'code',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX',
      'aria-describedby': 'pair-hint',
    },
  });
  const submit = el('button', {
    className: 'button primary',
    text: msg('pairSubmit'),
    attrs: { type: 'submit' },
  });
  const form = el('form', { className: 'stack' }, [
    el('h2', { text: msg('pairTitle') }),
    el('p', { className: 'muted', text: msg('pairHint'), attrs: { id: 'pair-hint' } }),
    el('label', { className: 'label', text: msg('pairCode'), attrs: { for: 'code' } }),
    input,
    submit,
    status,
  ]);
  if (error) show(status, error, 'danger');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const code = normalizePairingCode(input.value);
    if (!code) return show(status, msg('pairInvalid'), 'danger');
    submit.disabled = true;
    void (async () => {
      const result = await hello({ port: await storedPort(), code });
      submit.disabled = false;
      if (result.ok) {
        await savePairing(code);
        await render();
      } else {
        show(
          status,
          result.reason === 'unpaired' ? msg('pairRefused') : failureText(result),
          'danger',
        );
      }
    })();
  });
  root.replaceChildren(header(), form);
  input.focus();
}

const KIND_LABEL: Record<DetectedItem['kind'], MessageKey> = {
  video: 'kindVideo',
  audio: 'kindAudio',
  file: 'kindFile',
  magnet: 'kindMagnet',
};

async function renderMain(pairing: Pairing): Promise<void> {
  const status = statusLine();
  const tab = await targetTab();
  const page = await scan(tab);
  const send = async (button: HTMLButtonElement, request: Parameters<typeof sendToApp>[1]) => {
    button.disabled = true;
    const result = await sendToApp(pairing, request);
    button.disabled = false;
    if (result.ok) {
      show(status, msg(result.value.target === 'media' ? 'sentMedia' : 'sentDownload'), 'success');
    } else {
      show(status, failureText(result), 'danger');
      if (result.reason === 'unpaired') {
        await forgetPairing();
        renderPairing(msg('appUnpaired'));
      }
    }
  };

  const content: Node[] = [];
  if (page) {
    const sendPage = el('button', { className: 'button primary', text: msg('sendPage') });
    sendPage.addEventListener('click', () => {
      void send(sendPage, { url: page.url, kind: 'page', title: page.title });
    });
    content.push(
      el('p', { className: 'pageTitle', text: page.title || page.url }),
      sendPage,
      status,
      el('h2', { text: msg('detected') }),
    );
    if (page.items.length === 0) {
      content.push(el('p', { className: 'muted', text: msg('noneDetected') }));
    } else {
      const list = el('ul', { className: 'items' });
      for (const item of page.items) {
        const button = el('button', {
          className: 'button',
          text: msg('send'),
          attrs: { 'aria-label': `${msg('send')} : ${item.label}` },
        });
        button.addEventListener('click', () => {
          void send(button, {
            url: item.url,
            kind: item.kind === 'file' || item.kind === 'magnet' ? 'link' : 'media',
            // Élément repéré sur la page de l'onglet : elle est son Referer.
            referer: page.url,
          });
        });
        list.append(
          el('li', { className: 'item' }, [
            el('span', { className: 'tag', text: msg(KIND_LABEL[item.kind]) }),
            el('span', { className: 'itemLabel', text: item.label, attrs: { title: item.url } }),
            button,
          ]),
        );
      }
      content.push(list);
    }
  } else {
    content.push(el('p', { className: 'muted', text: msg('restricted') }));
  }

  // Bouton sur les vidéos : désactivé par défaut, autorisation demandée à l'activation.
  const overlayStatus = statusLine();
  const toggle = el('input', {
    className: 'switch',
    attrs: { type: 'checkbox', id: 'overlay', role: 'switch', 'aria-describedby': 'overlay-hint' },
  });
  toggle.checked = await overlayEnabled();
  toggle.addEventListener('change', () => {
    void (async () => {
      toggle.disabled = true;
      try {
        if (toggle.checked) {
          const granted = await enableOverlay();
          toggle.checked = granted;
          if (!granted) show(overlayStatus, msg('overlayDenied'), 'danger');
        } else {
          await disableOverlay();
        }
      } catch {
        // Autorisation absente du manifeste chargé (extension reconstruite sans être rechargée).
        toggle.checked = await overlayEnabled();
        show(overlayStatus, msg('overlayReload'), 'danger');
      }
      toggle.disabled = false;
    })();
  });
  const overlay = el('div', { className: 'option' }, [
    el('div', { className: 'optionRow' }, [
      el('label', { className: 'label', text: msg('overlayToggle'), attrs: { for: 'overlay' } }),
      toggle,
    ]),
    el('p', { className: 'muted', text: msg('overlayHint'), attrs: { id: 'overlay-hint' } }),
    overlayStatus,
  ]);

  const unpair = el('button', { className: 'link', text: msg('unpair') });
  unpair.addEventListener('click', () => {
    void forgetPairing().then(() => renderPairing());
  });
  root.replaceChildren(
    header(),
    el('div', { className: 'stack' }, content),
    overlay,
    el('footer', { className: 'footer' }, [
      el('span', { className: 'muted', text: msg('paired') }),
      unpair,
    ]),
  );
}

async function render(): Promise<void> {
  const pairing = await readPairing();
  if (pairing) await renderMain(pairing);
  else renderPairing();
}

void render();
