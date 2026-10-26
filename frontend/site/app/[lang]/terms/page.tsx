import { Shell } from '../../../components/Shell';
import { Legal } from '../../../components/Legal';
import { dictionary } from '../../../lib/i18n';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'terms');
}

export default async function Terms({ params }: PageProps) {
  const lang = await pageLang(params);
  const { terms } = dictionary(lang);
  return (
    <Shell lang={lang} page="terms">
      <Legal lang={lang} {...terms} />
    </Shell>
  );
}
