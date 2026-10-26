import { Shell } from '../../../components/Shell';
import { Legal } from '../../../components/Legal';
import { dictionary } from '../../../lib/i18n';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'privacy');
}

export default async function Privacy({ params }: PageProps) {
  const lang = await pageLang(params);
  const { privacy } = dictionary(lang);
  return (
    <Shell lang={lang} page="privacy">
      <Legal lang={lang} {...privacy} />
    </Shell>
  );
}
