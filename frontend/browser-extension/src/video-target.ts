import type { SendKind } from '@app/shared/extension-values';

/**
 * Adresse envoyée par le bouton d'une vidéo : la source si c'est un fichier joignable (http(s)),
 * sinon la page (flux `blob:` des sites comme YouTube, que yt-dlp sait analyser). Sur YouTube,
 * la vidéo seule : la playlist ou le « Mix » de l'adresse est retiré.
 */
export function videoTarget(pageUrl: string, source: string): { url: string; kind: SendKind } {
  if (/^https?:\/\//i.test(source) && !isStreamingPlatform(pageUrl)) {
    return { url: source, kind: 'media' };
  }
  return { url: singleVideo(pageUrl), kind: 'page' };
}

/** Sites dont la source de la vidéo est un flux temporaire : seule l'adresse de la page sert. */
function isStreamingPlatform(pageUrl: string): boolean {
  try {
    return /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|facebook\.com|tiktok\.com|vimeo\.com|dailymotion\.com|instagram\.com|x\.com|twitter\.com)$/i.test(
      new URL(pageUrl).hostname,
    );
  } catch {
    return false;
  }
}

function singleVideo(pageUrl: string): string {
  try {
    const url = new URL(pageUrl);
    const id = url.searchParams.get('v');
    if (/(^|\.)youtube\.com$/i.test(url.hostname) && url.pathname === '/watch' && id) {
      return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
    }
    return url.href;
  } catch {
    return pageUrl;
  }
}
