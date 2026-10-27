// Bouton sur les vidéos : activé seulement avec l'autorisation « tous les sites », accordée par
// l'utilisateur depuis le popup (DECISIONS 2026-10-27).

const SCRIPT_ID = 'video-button';
const ALL_SITES = { origins: ['<all_urls>'] };

/** Vrai si l'utilisateur a activé le bouton et que l'autorisation est toujours accordée. */
export async function overlayEnabled(): Promise<boolean> {
  const { overlay } = await chrome.storage.local.get('overlay');
  return overlay === true && (await chrome.permissions.contains(ALL_SITES));
}

/** Script de contenu enregistré si (et seulement si) le bouton est activé. */
export async function syncOverlayScript(): Promise<void> {
  const enabled = await overlayEnabled();
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (enabled && registered.length === 0) {
    await chrome.scripting.registerContentScripts([
      {
        id: SCRIPT_ID,
        matches: ['http://*/*', 'https://*/*'],
        js: ['overlay.js'],
        runAt: 'document_idle',
        allFrames: true,
      },
    ]);
  } else if (!enabled && registered.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  }
}

/**
 * Active le bouton : demande l'autorisation (fenêtre du navigateur, appel depuis un clic) ;
 * faux si l'utilisateur refuse.
 */
export async function enableOverlay(): Promise<boolean> {
  const granted = await chrome.permissions.request(ALL_SITES);
  if (!granted) return false;
  await chrome.storage.local.set({ overlay: true });
  await syncOverlayScript();
  return true;
}

/** Désactive le bouton et rend l'autorisation « tous les sites ». */
export async function disableOverlay(): Promise<void> {
  await chrome.storage.local.set({ overlay: false });
  await syncOverlayScript();
  await chrome.permissions.remove(ALL_SITES).catch(() => false);
}
