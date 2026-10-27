import type { SendKind } from '@app/shared/extension-values';

/** Cadre où la vidéo est lue : page principale, ou cadre intégré (`<iframe>`) d'une autre page. */
export interface FrameContext {
  /** Le script tourne dans un cadre intégré, pas dans la page principale. */
  inFrame: boolean;
  /** `document.referrer` du cadre : la page qui l'intègre, telle que le navigateur l'a envoyée. */
  referrer: string;
}

const TOP_PAGE: FrameContext = { inFrame: false, referrer: '' };

/**
 * Adresse envoyée par le bouton d'une vidéo : la source si c'est un fichier joignable (http(s)),
 * sinon la page (flux `blob:` des sites comme YouTube, que yt-dlp sait analyser). Sur YouTube,
 * la vidéo seule : la playlist ou le « Mix » de l'adresse est retiré.
 *
 * `referer` : ce que le navigateur aurait envoyé (lecteurs et serveurs qui le vérifient) — pour
 * un fichier, le cadre qui le lit (son origine seule si le fichier est ailleurs) ; pour la page
 * d'un lecteur intégré, la page qui l'intègre ; rien pour une page principale.
 */
export function videoTarget(
  pageUrl: string,
  source: string,
  frame: FrameContext = TOP_PAGE,
): { url: string; kind: SendKind; referer?: string } {
  if (/^https?:\/\//i.test(source) && !isStreamingPlatform(pageUrl)) {
    const referer = fileReferer(pageUrl, source);
    return { url: source, kind: 'media', ...(referer ? { referer } : {}) };
  }
  const url = singleVideo(pageUrl);
  return frame.inFrame && /^https?:\/\//i.test(frame.referrer)
    ? { url, kind: 'page', referer: frame.referrer }
    : { url, kind: 'page' };
}

/** Referer d'un fichier lu par une page : adresse complète si même origine, sinon l'origine. */
function fileReferer(pageUrl: string, source: string): string | undefined {
  try {
    const page = new URL(pageUrl);
    if (page.protocol !== 'http:' && page.protocol !== 'https:') return undefined;
    page.hash = '';
    return new URL(source).origin === page.origin ? page.href : `${page.origin}/`;
  } catch {
    return undefined;
  }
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
