import { Button } from '@app/design-system/components/Button';
import { Checkbox } from '@app/design-system/components/Checkbox';
import { Input } from '@app/design-system/components/Input';
import { Island } from '../../../components/Island';
import { Shell } from '../../../components/Shell';
import styles from '../../../components/site.module.css';
import { serviceOpen } from '../../../lib/config';
import { apiMessages } from '../../../lib/errors';
import { dictionary, format, formatPrice, href } from '../../../lib/i18n';
import type { CheckoutData } from '../../../lib/islands';
import { pageMetadata } from '../../../lib/metadata';
import { pageLang, type PageProps } from '../../../lib/page';

export async function generateMetadata({ params }: PageProps) {
  return pageMetadata(await pageLang(params), 'checkout');
}

/**
 * Achat de PRO : adresse e-mail et acceptation des conditions, puis page de paiement CinetPay.
 * Le formulaire est rendu ici ; `islands/checkout.ts` l'envoie à l'API.
 */
export default async function Checkout({ params }: PageProps) {
  const lang = await pageLang(params);
  const t = dictionary(lang);
  const data: CheckoutData = {
    lang,
    redirecting: t.checkout.redirecting,
    messages: apiMessages(t),
  };
  return (
    <Shell lang={lang} page="checkout">
      <section className={styles.section}>
        <h1 className={styles.pageTitle}>{format(t.checkout.title, lang)}</h1>
        <p className={styles.lead}>{format(t.checkout.lead, lang)}</p>
      </section>
      <section className={`${styles.section} ${styles.split}`}>
        {serviceOpen ? (
          <form id="checkout" className={styles.form} noValidate>
            <Input
              label={t.common.email}
              hint={t.checkout.emailHint}
              type="email"
              name="email"
              autoComplete="email"
              required
            />
            <Checkbox label={t.checkout.accept} name="accept" required />
            <p>
              <a href={href(lang, 'terms')} target="_blank" rel="noopener">
                {t.checkout.termsLink}
              </a>
            </p>
            <p className={styles.error} role="alert" data-error hidden />
            <noscript>
              <p className={styles.notice}>{t.common.noscript}</p>
            </noscript>
            <div>
              <Button type="submit" variant="primary" disabled>
                {format(t.checkout.submit, lang)}
              </Button>
            </div>
            <p className={styles.muted}>{t.checkout.methods}</p>
          </form>
        ) : (
          <p className={styles.notice} role="status">
            {t.common.serviceClosed}
          </p>
        )}
        <aside className={styles.card} aria-labelledby="summary">
          <h2 id="summary" className={styles.sectionTitle}>
            {t.checkout.summaryTitle}
          </h2>
          <div className={styles.summary}>
            <div className={styles.summaryRow}>
              <span>{format(t.checkout.summaryItem, lang)}</span>
              <span>{formatPrice(lang)}</span>
            </div>
            <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
              <span>{t.checkout.summaryTotal}</span>
              <span>{formatPrice(lang)}</span>
            </div>
          </div>
          <h3>{t.checkout.includedTitle}</h3>
          <ul className={styles.list}>
            {t.checkout.included.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </aside>
      </section>
      {serviceOpen ? <Island name="checkout" data={data} /> : null}
    </Shell>
  );
}
