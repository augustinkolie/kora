import { Kbd, PageHeader } from '@app/design-system';
import { brand } from '@app/shared/brand';
import { useTranslation } from 'react-i18next';
import pageStyles from '../../app/page.module.css';
import { useSettings } from '../../stores/settings';
import styles from './help.module.css';

export default function HelpPage() {
  const { t } = useTranslation();
  const appInfo = useSettings((state) => state.appInfo);

  return (
    <div className={pageStyles.page}>
      <PageHeader title={t('modules.help.label')} description={t('modules.help.description')} />
      <div className={pageStyles.content}>
        <div className={pageStyles.cards}>
          <section className={pageStyles.card} aria-labelledby="help-shortcuts">
            <h2 id="help-shortcuts" className={pageStyles.sectionTitle}>
              {t('help.shortcuts')}
            </h2>
            <dl className={styles.shortcuts}>
              <dt>
                <Kbd keys={['Ctrl', 'K']} />
              </dt>
              <dd>{t('help.shortcutPalette')}</dd>
              <dt>
                <Kbd keys={['←', '→', '↑', '↓']} />
              </dt>
              <dd>{t('help.shortcutNavigate')}</dd>
            </dl>
          </section>
          {appInfo ? (
            <section className={pageStyles.card} aria-labelledby="help-about">
              <h2 id="help-about" className={pageStyles.sectionTitle}>
                {t('help.about')}
              </h2>
              <p>
                {brand.productName} · {t('help.version', { version: appInfo.version })}
              </p>
              <p className={pageStyles.muted}>
                {t('help.platform', { platform: appInfo.platform, arch: appInfo.arch })}
              </p>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
