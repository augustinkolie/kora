// Service d'arrière-plan : menus contextuels « Envoyer … » (page, lien, vidéo ou son).
// Le résultat s'affiche sur l'icône de l'extension (✓ envoyé, ! problème) et dans son infobulle.
import type { SendKind } from '@app/shared/extension-values';
import { readPairing, sendToApp } from './app';
import type { MessageKey } from './messages';

const msg = (key: MessageKey) => chrome.i18n.getMessage(key);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'page', title: msg('menuPage'), contexts: ['page'] });
    chrome.contextMenus.create({ id: 'link', title: msg('menuLink'), contexts: ['link'] });
    chrome.contextMenus.create({
      id: 'media',
      title: msg('menuMedia'),
      contexts: ['video', 'audio'],
    });
  });
});

/** Retour visuel sur l'icône pendant 4 secondes. */
async function feedback(tabId: number | undefined, ok: boolean, title: MessageKey): Promise<void> {
  const target = tabId === undefined ? {} : { tabId };
  await chrome.action.setBadgeText({ ...target, text: ok ? '✓' : '!' });
  await chrome.action.setTitle({ ...target, title: msg(title) });
  setTimeout(() => {
    void chrome.action.setBadgeText({ ...target, text: '' });
    void chrome.action.setTitle({ ...target, title: msg('actionTitle') });
  }, 4000);
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const kind = info.menuItemId as SendKind;
  const url = kind === 'link' ? info.linkUrl : kind === 'media' ? info.srcUrl : info.pageUrl;
  if (!url) return;
  void (async () => {
    const pairing = await readPairing();
    if (!pairing) {
      // Pas encore associée : le popup explique comment faire.
      await feedback(tab?.id, false, 'pairTitle');
      return;
    }
    const result = await sendToApp(pairing, {
      url,
      kind,
      ...(kind === 'page' && tab?.title ? { title: tab.title } : {}),
    });
    if (result.ok) await feedback(tab?.id, true, 'sent');
    else
      await feedback(
        tab?.id,
        false,
        result.reason === 'offline'
          ? 'appOffline'
          : result.reason === 'unpaired'
            ? 'appUnpaired'
            : 'sendFailed',
      );
  })();
});
