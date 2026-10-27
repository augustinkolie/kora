// Repérage des vidéos, sons et fichiers d'une page. `collectPage` est injectée dans l'onglet par
// `chrome.scripting.executeScript` (à la demande, avec `activeTab`) : elle doit tout contenir,
// sans aucune référence extérieure.

export type DetectedKind = 'video' | 'audio' | 'file' | 'magnet';

export interface DetectedItem {
  url: string;
  kind: DetectedKind;
  label: string;
}

export interface PageScan {
  url: string;
  title: string;
  items: DetectedItem[];
}

/** Lit la page courante : médias lus par la page, liens vers des fichiers, magnets (50 au plus). */
export function collectPage(): PageScan {
  const files =
    /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|exe|msi|apk|deb|rpm|appimage|dmg|iso|pdf|epub|torrent|mp4|mkv|webm|avi|mov|m4v|3gp|mp3|m4a|aac|ogg|opus|flac|wav)$/i;
  const audio = /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i;
  const video = /\.(mp4|mkv|webm|avi|mov|m4v|3gp)$/i;
  const items: DetectedItem[] = [];
  const seen = new Set<string>([location.href]);

  const absolute = (value: string | null | undefined): string | null => {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      if (url.protocol === 'magnet:') return url.href;
      // Flux internes au navigateur (blob:, data:) : rien à télécharger depuis l'application.
      return ['http:', 'https:', 'ftp:'].includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  };
  const fileName = (url: string): string => {
    try {
      const name = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
      return name || url;
    } catch {
      return url;
    }
  };
  const add = (url: string | null, kind: DetectedKind, label: string) => {
    if (!url || seen.has(url) || items.length >= 50) return;
    seen.add(url);
    items.push({ url, kind, label: label.trim().replace(/\s+/g, ' ').slice(0, 120) || url });
  };

  for (const element of Array.from(document.querySelectorAll('video, audio'))) {
    const media = element as HTMLMediaElement;
    const kind: DetectedKind = media.tagName === 'AUDIO' ? 'audio' : 'video';
    const sources = [
      media.currentSrc,
      media.getAttribute('src'),
      ...Array.from(media.querySelectorAll('source')).map((source) => source.getAttribute('src')),
    ];
    for (const source of sources) {
      const url = absolute(source);
      if (url) add(url, kind, media.getAttribute('title') ?? fileName(url));
    }
  }
  for (const anchor of Array.from(document.querySelectorAll('a[href]'))) {
    const url = absolute(anchor.getAttribute('href'));
    if (!url) continue;
    if (url.startsWith('magnet:')) {
      add(url, 'magnet', anchor.textContent ?? 'magnet');
      continue;
    }
    const path = new URL(url).pathname;
    if (!files.test(path)) continue;
    const kind: DetectedKind = video.test(path) ? 'video' : audio.test(path) ? 'audio' : 'file';
    add(url, kind, anchor.textContent || fileName(url));
  }
  return { url: location.href, title: document.title, items };
}
