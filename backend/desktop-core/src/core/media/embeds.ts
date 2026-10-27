import { isIP } from 'node:net';

/** Lecteurs essayés au plus pour une page (un appel de yt-dlp chacun). */
export const EMBED_MAX_CANDIDATES = 3;
const PAGE_MAX_BYTES = 512 * 1024;
const PAGE_TIMEOUT_MS = 10_000;
/** Agent d'un navigateur courant : certains sites ne servent pas le lecteur aux robots. */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

/** Publicités, mesures d'audience et widgets sociaux : jamais un lecteur vidéo. */
const NOT_A_PLAYER = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'googletagmanager.com',
  'amazon-adsystem.com',
  'adnxs.com',
  'taboola.com',
  'outbrain.com',
  'facebook.com',
  'platform.twitter.com',
  'disqus.com',
];
const NOT_A_PLAYER_PATH = /\/recaptcha\/|\/ads?\//i;
const LOOKS_LIKE_PLAYER = /embed|player|video|stream|watch|play|vod/i;

/**
 * yt-dlp ne reconnaît pas la page : la vidéo est peut-être dans un lecteur tiers intégré
 * (`<iframe>`) que l'extracteur générique ne suit pas.
 */
export function needsEmbedLookup(stderr: readonly string[]): boolean {
  return stderr.some((line) => /Unsupported URL|No video formats found/i.test(line));
}

/** Referer envoyé au lecteur : l'origine de la page, comme un navigateur qui charge l'iframe. */
export function pageReferer(pageUrl: string): string {
  return `${new URL(pageUrl).origin}/`;
}

/** Nom d'hôte local ou du réseau privé (ne doit pas être visé depuis une page publique). */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  const version = isIP(host);
  if (version === 4) {
    const [a = 0, b = 0] = host.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (version === 6) {
    return (
      host === '::1' || host === '::' || /^(fc|fd|fe[89ab])/.test(host) || /^::ffff:/.test(host)
    );
  }
  return false;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;|&#0*38;|&#x0*26;/gi, '&')
    .replace(/&quot;|&#0*34;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(
    tag,
  );
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value === undefined ? undefined : decodeEntities(value.trim());
}

function isNotAPlayer(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (
    NOT_A_PLAYER.some((domain) => host === domain || host.endsWith(`.${domain}`)) ||
    NOT_A_PLAYER_PATH.test(url.pathname)
  );
}

/**
 * Adresses des lecteurs intégrés à une page (`<iframe>`), les plus probables d'abord :
 * publicités écartées, adresses relatives résolues, doublons retirés. Une page publique ne
 * peut pas désigner une adresse locale ou du réseau privé.
 */
export function embedCandidates(html: string, pageUrl: string): string[] {
  const page = new URL(pageUrl);
  const allowPrivate = isPrivateHost(page.hostname);
  const seen = new Set<string>([page.href]);
  const likely: string[] = [];
  const others: string[] = [];
  for (const [tag] of html.matchAll(/<iframe\b[^>]*>/gi)) {
    const src = attribute(tag, 'src');
    // Chargement différé : la vraie adresse est dans `data-src` tant que l'iframe est hors écran.
    const raw = src && src !== 'about:blank' ? src : attribute(tag, 'data-src');
    if (!raw) continue;
    let url: URL;
    try {
      url = new URL(raw, page);
    } catch {
      continue;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    if (!allowPrivate && isPrivateHost(url.hostname)) continue;
    if (isNotAPlayer(url)) continue;
    url.hash = '';
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    (LOOKS_LIKE_PLAYER.test(url.hostname + url.pathname) ? likely : others).push(url.href);
  }
  return [...likely, ...others].slice(0, EMBED_MAX_CANDIDATES);
}

/**
 * HTML d'une page (512 Ko au plus : les `<iframe>` d'une page vidéo y figurent), avec son
 * adresse finale après redirections ; `null` si ce n'est pas une page HTML lisible.
 */
export async function fetchPage(
  url: string,
  signal: AbortSignal,
): Promise<{ html: string; url: string } | null> {
  const response = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.any([signal, AbortSignal.timeout(PAGE_TIMEOUT_MS)]),
  });
  if (!response.ok || !/html/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (length < PAGE_MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.length;
  }
  await reader.cancel();
  return { html: Buffer.concat(chunks).toString('utf8'), url: response.url || url };
}
