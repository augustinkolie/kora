import { Button } from '@app/design-system/components/Button';
import { Input } from '@app/design-system/components/Input';
import { Island } from '../../../components/Island';
import { Shell } from '../../../components/Shell';
import styles from '../../../components/site.module.css';
import { serviceOpen } from '../../../lib/config';
import { apiMessages } from '../../../lib/errors';
import { dictionary, format } from '../../../lib/i18n';
import type { RecoverData } from '../../../lib/islands';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'recover');
}

/**
 * Clé perdue (§10.3) : e-mail → code à 6 chiffres → nouvelle clé. Toutes les étapes sont rendues
 * ici, `islands/recover.ts` affiche la suivante.
 */
export default async function Recover({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  const data: RecoverData = { messages: apiMessages(t), copied: t.recover.copied };
  return (
    <Shell lang={lang} page="recover">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{t.recover.title}</h1>
        <p className={styles.lead}>{t.recover.lead}</p>
      </section>
      <section className={`${styles.section} ${styles.split}`}>
        {serviceOpen ? (
          <div>
            <form id="recover" className={styles.form} noValidate>
              <Input
                label={t.common.email}
                type="email"
                name="email"
                autoComplete="email"
                required
              />
              <div className={styles.form} data-step="code" hidden>
                <p className={styles.success} role="status">
                  {t.recover.sent}
                </p>
                <Input
                  label={t.recover.code}
                  hint={t.recover.codeHint}
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                />
              </div>
              <p className={styles.error} role="alert" data-error hidden />
              <noscript>
                <p className={styles.notice}>{t.common.noscript}</p>
              </noscript>
              <div className={styles.actions}>
                <Button type="submit" variant="primary" data-action="send" disabled>
                  {t.recover.send}
                </Button>
                <Button type="submit" variant="primary" data-action="verify" disabled hidden>
                  {t.recover.verify}
                </Button>
                <Button variant="ghost" data-action="restart" hidden>
                  {t.recover.restart}
                </Button>
              </div>
            </form>
            <div className={styles.form} data-step="key" role="status" hidden>
              <h2 className={styles.sectionTitle}>{t.recover.newKey}</h2>
              <code className={styles.key} data-key />
              <div>
                <Button data-action="copy">{t.recover.copy}</Button>
              </div>
              <p className={styles.muted}>{format(t.recover.newKeyHint, lang)}</p>
            </div>
          </div>
        ) : (
          <p className={styles.notice} role="status">
            {t.common.serviceClosed}
          </p>
        )}
      </section>
      {serviceOpen ? <Island name="recover" data={data} /> : null}
    </Shell>
  );
}
