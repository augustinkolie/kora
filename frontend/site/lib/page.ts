import { isLang, type Lang } from './i18n';

/** Paramètre `lang` d'une page (seules les langues du site sont générées). */
export async function pageLang(params: Promise<{ lang: string }>): Promise<Lang> {
  const { lang } = await params;
  return isLang(lang) ? lang : 'fr';
}

export interface PageProps {
  params: Promise<{ lang: string }>;
}
