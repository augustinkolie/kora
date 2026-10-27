// Service d'arrière-plan : menus contextuels « Envoyer … » (page, lien, vidéo ou son).
// Le résultat s'affiche sur l'icône de l'extension (✓ envoyé, ! problème) et dans son infobulle.
import type { QuickChoice, SendKind } from '@app/shared/extension-values';
import { analyzeInApp, downloadInApp, readPairing, sendToApp, type AppResult } from './app';
import { syncOverlayScript } from './overlay-control';
import type { MessageKey } from './messages';

const msg = (key: MessageKey) => chrome.i18n.getMessage(key);

// Bouton sur les vidéos : script de contenu conforme au choix de l'utilisateur, à chaque démarrage.
chrome.runtime.onStartup.addListener(() => void syncOverlayScript());
chrome.permissions.onRemoved.addListener(() => void syncOverlayScript());

/**
 * Demandes du bouton sur les vidéos (script de contenu) : analyse, téléchargement, ou ouverture
 * dans l'application. Seul l'arrière-plan connaît le code d'association.
 */
type OverlayRequest =
  | { type: 'analyze'; url: string; referer?: string; title?: string }
  | { type: 'download'; url: string; referer?: string; title?: string; choice: QuickChoice }
  | { type: 'send'; url: string; referer?: string; kind: SendKind; title?: string };

chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  // Uniquement nos propres scripts (jamais une autre extension).
  if (sender.id !== chrome.runtime.id) return false;
  const request = message as Partial<OverlayRequest>;
  if (!request.type || typeof request.url !== 'string') return false;
  void (async () => {
    const pairing = await readPairing();
    if (!pairing) return respond({ ok: false, reason: 'unpaired' } satisfies AppResult<never>);
    const req = request as OverlayRequest;
    const { title } = req;
    // Referer calculé par le script de contenu (cadre de la vidéo), vérifié par `app.ts`.
    const referer = typeof req.referer === 'string' ? { referer: req.referer } : {};
    if (req.type === 'analyze') return respond(await analyzeInApp(pairing, req.url, req.referer));
    if (req.type === 'download') {
      return respond(
        await downloadInApp(pairing, {
          url: req.url,
          choice: req.choice,
          ...referer,
          ...(title ? { title } : {}),
        }),
      );
    }
    return respond(
      await sendToApp(pairing, {
        url: req.url,
        kind: req.kind,
        ...referer,
        ...(title ? { title } : {}),
      }),
    );
  })();
  // Réponse asynchrone.
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  void syncOverlayScript();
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
    // Lien ou vidéo : la page (ou le cadre) du clic, comme le Referer du navigateur.
    const referer = kind === 'page' ? undefined : (info.frameUrl ?? info.pageUrl);
    const result = await sendToApp(pairing, {
      url,
      kind,
      ...(referer ? { referer } : {}),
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
