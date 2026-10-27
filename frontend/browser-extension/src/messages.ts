// Textes de l'extension, écrits dans `_locales/<langue>/messages.json` à la construction
// (`{name}` remplacé par le nom du produit, pris dans brand.ts). Le navigateur choisit la langue.

export const fr = {
  description: 'Envoyez à {name} la page, la vidéo ou le lien que vous regardez, en un clic.',
  actionTitle: 'Envoyer à {name}',
  menuPage: 'Envoyer cette page à {name}',
  menuLink: 'Envoyer le lien à {name}',
  menuMedia: 'Envoyer cette vidéo ou ce son à {name}',
  pairTitle: 'Associer l’extension à {name}',
  pairHint:
    'Copiez le code d’association affiché dans {name}, menu Réglages → Intégration navigateurs, puis collez-le ici. Une seule fois.',
  pairCode: 'Code d’association',
  pairSubmit: 'Associer',
  pairInvalid:
    'Ce code n’a pas le bon format (20 caractères, par exemple ABCD-EFGH-JKMN-PQRS-TVWX).',
  pairRefused: 'Code refusé. Vérifiez qu’il correspond à celui affiché dans {name}.',
  sendPage: 'Envoyer cette page à {name}',
  detected: 'Sur cette page',
  noneDetected: 'Aucune vidéo ni fichier repéré. Vous pouvez envoyer la page entière.',
  restricted: 'Cette page du navigateur ne peut pas être envoyée.',
  send: 'Envoyer',
  sent: 'Envoyé à {name}',
  sentMedia: 'Envoyé : choisissez la qualité dans {name}.',
  sentDownload: 'Envoyé : confirmez le téléchargement dans {name}.',
  appOffline: '{name} ne répond pas. Ouvrez l’application, puis réessayez.',
  appUnpaired: 'Le code d’association a changé dans {name}. Associez à nouveau l’extension.',
  sendFailed: 'Envoi impossible. Réessayez.',
  kindVideo: 'Vidéo',
  kindAudio: 'Son',
  kindFile: 'Fichier',
  kindMagnet: 'Torrent',
  paired: 'Associée à {name}',
  unpair: 'Dissocier',
  overlayToggle: 'Bouton sur les vidéos',
  overlayHint:
    'Affiche « Télécharger avec {name} » au survol des vidéos, sur tous les sites. Le navigateur vous demande une fois l’autorisation.',
  overlayDenied: 'Autorisation refusée : le bouton reste désactivé.',
  overlayReload:
    'Le navigateur utilise une ancienne version de l’extension : rechargez-la depuis la page des extensions, puis réessayez.',
  overlayButton: 'Télécharger avec {name}',
  overlaySentMedia: 'Envoyé : choisissez la qualité dans {name}',
  overlaySentDownload: 'Envoyé : confirmez dans {name}',
  overlayOffline: '{name} ne répond pas : ouvrez l’application',
  overlayUnpaired: 'Associez l’extension (icône de l’extension)',
};

export type MessageKey = keyof typeof fr;

export const en: Record<MessageKey, string> = {
  description: 'Send {name} the page, video or link you are viewing, in one click.',
  actionTitle: 'Send to {name}',
  menuPage: 'Send this page to {name}',
  menuLink: 'Send the link to {name}',
  menuMedia: 'Send this video or sound to {name}',
  pairTitle: 'Pair the extension with {name}',
  pairHint:
    'Copy the pairing code shown in {name}, Settings → Browser integration, then paste it here. Only once.',
  pairCode: 'Pairing code',
  pairSubmit: 'Pair',
  pairInvalid:
    'This code is not in the right format (20 characters, for example ABCD-EFGH-JKMN-PQRS-TVWX).',
  pairRefused: 'Code refused. Check that it matches the one shown in {name}.',
  sendPage: 'Send this page to {name}',
  detected: 'On this page',
  noneDetected: 'No video or file found. You can send the whole page.',
  restricted: 'This browser page cannot be sent.',
  send: 'Send',
  sent: 'Sent to {name}',
  sentMedia: 'Sent: choose the quality in {name}.',
  sentDownload: 'Sent: confirm the download in {name}.',
  appOffline: '{name} is not responding. Open the app, then try again.',
  appUnpaired: 'The pairing code changed in {name}. Pair the extension again.',
  sendFailed: 'Could not send. Try again.',
  kindVideo: 'Video',
  kindAudio: 'Sound',
  kindFile: 'File',
  kindMagnet: 'Torrent',
  paired: 'Paired with {name}',
  unpair: 'Unpair',
  overlayToggle: 'Button on videos',
  overlayHint:
    'Shows “Download with {name}” when you hover over videos, on every site. The browser asks for permission once.',
  overlayDenied: 'Permission refused: the button stays off.',
  overlayReload:
    'The browser is using an older version of the extension: reload it from the extensions page, then try again.',
  overlayButton: 'Download with {name}',
  overlaySentMedia: 'Sent: choose the quality in {name}',
  overlaySentDownload: 'Sent: confirm in {name}',
  overlayOffline: '{name} is not responding: open the app',
  overlayUnpaired: 'Pair the extension (extension icon)',
};
