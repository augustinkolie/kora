import {
  Badge,
  Button,
  Dialog,
  Input,
  PageHeader,
  ProgressBar,
  useToast,
} from '@app/design-system';
import { entitlements, proPrice } from '@app/shared/entitlements';
import { normalizeLicenseKey } from '@app/shared/license-values';
import { Check, KeyRound, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import pageStyles from '../../app/page.module.css';
import { useLicense } from '../../stores/license';
import styles from './license.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** « 75 000 GNF » selon la langue. */
function price(locale: string): string {
  return `${new Intl.NumberFormat(locale).format(proPrice.amount)} ${proPrice.currency}`;
}

/**
 * Licence (§10) : offre en vigueur, achat de PRO (mobile money, à vie), activation d'une clé,
 * transfert vers un autre appareil, clé perdue (code à 6 chiffres).
 */
export default function LicensePage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const state = useLicense((store) => store.state);
  const activate = useLicense((store) => store.activate);
  const deactivate = useLicense((store) => store.deactivate);
  const [email, setEmail] = useState('');
  const [key, setKey] = useState('');
  const [recovery, setRecovery] = useState<{ email: string; sent: boolean; code: string }>({
    email: '',
    sent: false,
    code: '',
  });
  const [recoveredKey, setRecoveredKey] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const pro = state?.plan === 'pro';
  const available = state?.serviceAvailable ?? false;
  const fail = (title: string) => (error: unknown) =>
    toast.show({
      title,
      message: error instanceof Error ? error.message : undefined,
      tone: 'danger',
    });
  const run = (name: string, action: () => Promise<unknown>) => {
    setBusy(name);
    return action().finally(() => setBusy(null));
  };

  const buy = () =>
    run('buy', () =>
      invoke('license:checkout', { email: email.trim() })
        .then(() =>
          toast.show({
            title: t('license.buy.opened'),
            message: t('license.buy.openedHint'),
            tone: 'success',
            duration: 10_000,
          }),
        )
        .catch(fail(t('license.buy.error'))),
    );

  const submitKey = () =>
    run('activate', () =>
      activate(key)
        .then(() => {
          setKey('');
          toast.show({ title: t('license.activate.done'), tone: 'success' });
        })
        .catch(fail(t('license.activate.error'))),
    );

  const freeRows = [
    ['downloads', entitlements.free.concurrentDownloads, entitlements.pro.concurrentDownloads],
    ['segments', entitlements.free.segments, entitlements.pro.segments],
    ['conversions', entitlements.free.monthlyConversions, entitlements.pro.monthlyConversions],
    ['playlists', entitlements.free.playlistItems, entitlements.pro.playlistItems],
  ] as const;
  const value = (amount: number | null) =>
    amount === null ? t('license.plans.unlimited') : amount;

  return (
    <div className={pageStyles.page}>
      <PageHeader
        title={t('modules.license.label')}
        description={t('modules.license.description')}
      />
      <div className={pageStyles.content}>
        <div className={pageStyles.cards}>
          <section className={pageStyles.card} aria-labelledby="license-current">
            <h2 id="license-current" className={pageStyles.sectionTitle}>
              {t('license.current.title')}
            </h2>
            <p className={styles.plan} data-plan={state?.plan ?? 'free'}>
              <Badge tone={pro ? 'success' : 'neutral'}>
                {pro ? t('license.plans.pro') : t('license.plans.free')}
              </Badge>
              <span>{pro ? t('license.current.pro') : t('license.current.free')}</span>
            </p>
            {state?.status === 'refresh-overdue' ? (
              <p className={styles.warning} role="status">
                {t('license.current.overdue')}
              </p>
            ) : null}
            {pro && state?.refreshBefore ? (
              <p className={pageStyles.muted}>
                {t('license.current.refreshBefore', {
                  date: new Date(state.refreshBefore).toLocaleDateString(i18n.language),
                })}
              </p>
            ) : null}
            {!pro && state && state.conversionsLimit !== null ? (
              <div className={styles.usage}>
                <ProgressBar
                  label={t('license.current.conversions')}
                  value={Math.min(1, state.conversionsUsed / state.conversionsLimit)}
                  tone={state.conversionsUsed >= state.conversionsLimit ? 'danger' : 'accent'}
                />
                <span className={`${pageStyles.muted} tabular`}>
                  {t('license.current.conversionsUsed', {
                    used: state.conversionsUsed,
                    limit: state.conversionsLimit,
                  })}
                </span>
              </div>
            ) : null}
            {pro ? (
              <div>
                <Button onClick={() => setConfirmDeactivate(true)}>
                  {t('license.deactivate.button')}
                </Button>
              </div>
            ) : null}
          </section>

          {pro ? null : (
            <section className={pageStyles.card} aria-labelledby="license-buy">
              <h2 id="license-buy" className={pageStyles.sectionTitle}>
                {t('license.buy.title', { price: price(i18n.language) })}
              </h2>
              <table className={styles.compare}>
                <thead>
                  <tr>
                    <th scope="col">{t('license.plans.feature')}</th>
                    <th scope="col">{t('license.plans.free')}</th>
                    <th scope="col">{t('license.plans.pro')}</th>
                  </tr>
                </thead>
                <tbody>
                  {freeRows.map(([name, free, paid]) => (
                    <tr key={name}>
                      <th scope="row">{t(`license.plans.${name}`)}</th>
                      <td className="tabular">{value(free)}</td>
                      <td className="tabular">{value(paid)}</td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row">{t('license.plans.datasaver')}</th>
                    <td>
                      <Check {...ICON} aria-label={t('license.plans.included')} />
                    </td>
                    <td>
                      <Check {...ICON} aria-label={t('license.plans.included')} />
                    </td>
                  </tr>
                </tbody>
              </table>
              {available ? (
                <form
                  className={styles.form}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (EMAIL.test(email.trim())) void buy();
                  }}
                >
                  <Input
                    label={t('license.buy.email')}
                    hint={t('license.buy.emailHint')}
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                  <div>
                    <Button
                      type="submit"
                      variant="primary"
                      icon={<ShoppingCart {...ICON} />}
                      disabled={!EMAIL.test(email.trim()) || busy !== null}
                    >
                      {t('license.buy.submit', { price: price(i18n.language) })}
                    </Button>
                  </div>
                  <p className={pageStyles.muted}>{t('license.buy.methods')}</p>
                </form>
              ) : (
                <p className={pageStyles.muted}>{t('license.buy.soon')}</p>
              )}
            </section>
          )}

          {pro ? null : (
            <section className={pageStyles.card} aria-labelledby="license-activate">
              <h2 id="license-activate" className={pageStyles.sectionTitle}>
                {t('license.activate.title')}
              </h2>
              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (normalizeLicenseKey(key)) void submitKey();
                }}
              >
                <Input
                  label={t('license.activate.key')}
                  placeholder={t('license.activate.placeholder')}
                  value={key}
                  spellCheck={false}
                  autoComplete="off"
                  error={
                    key.trim() && !normalizeLicenseKey(key)
                      ? t('license.activate.invalid')
                      : undefined
                  }
                  onChange={(event) => setKey(event.target.value)}
                />
                <div>
                  <Button
                    type="submit"
                    variant="primary"
                    icon={<KeyRound {...ICON} />}
                    disabled={!normalizeLicenseKey(key) || busy !== null || !available}
                  >
                    {t('license.activate.submit')}
                  </Button>
                </div>
              </form>
            </section>
          )}

          <section className={pageStyles.card} aria-labelledby="license-recover">
            <h2 id="license-recover" className={pageStyles.sectionTitle}>
              {t('license.recover.title')}
            </h2>
            {recoveredKey ? (
              <div className={styles.form} role="status">
                <p>{t('license.recover.newKey')}</p>
                <code className={styles.key}>{recoveredKey}</code>
                <p className={pageStyles.muted}>{t('license.recover.newKeyHint')}</p>
              </div>
            ) : (
              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!recovery.sent) {
                    void run('recover', () =>
                      invoke('license:recover-request', { email: recovery.email.trim() })
                        .then(() => setRecovery((current) => ({ ...current, sent: true })))
                        .catch(fail(t('license.recover.error'))),
                    );
                  } else {
                    void run('recover', () =>
                      invoke('license:recover-verify', {
                        email: recovery.email.trim(),
                        code: recovery.code.trim(),
                      })
                        .then(({ key: newKey }) => setRecoveredKey(newKey))
                        .catch(fail(t('license.recover.error'))),
                    );
                  }
                }}
              >
                <p className={pageStyles.muted}>{t('license.recover.hint')}</p>
                <Input
                  label={t('license.recover.email')}
                  type="email"
                  value={recovery.email}
                  disabled={recovery.sent}
                  onChange={(event) =>
                    setRecovery((current) => ({ ...current, email: event.target.value }))
                  }
                />
                {recovery.sent ? (
                  <Input
                    label={t('license.recover.code')}
                    hint={t('license.recover.codeHint')}
                    inputMode="numeric"
                    maxLength={6}
                    value={recovery.code}
                    onChange={(event) =>
                      setRecovery((current) => ({ ...current, code: event.target.value }))
                    }
                  />
                ) : null}
                <div>
                  <Button
                    type="submit"
                    disabled={
                      !available ||
                      busy !== null ||
                      !EMAIL.test(recovery.email.trim()) ||
                      (recovery.sent && !/^\d{6}$/.test(recovery.code.trim()))
                    }
                  >
                    {recovery.sent ? t('license.recover.verify') : t('license.recover.send')}
                  </Button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>

      {confirmDeactivate ? (
        <Dialog
          open
          onClose={() => setConfirmDeactivate(false)}
          title={t('license.deactivate.title')}
          description={t('license.deactivate.description')}
          closeLabel={t('common.close')}
          footer={
            <>
              <Button onClick={() => setConfirmDeactivate(false)}>
                {t('license.deactivate.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={busy !== null}
                onClick={() =>
                  void run('deactivate', () =>
                    deactivate()
                      .then(() => {
                        setConfirmDeactivate(false);
                        toast.show({ title: t('license.deactivate.done'), tone: 'success' });
                      })
                      .catch(fail(t('license.deactivate.error'))),
                  )
                }
              >
                {t('license.deactivate.confirm')}
              </Button>
            </>
          }
        />
      ) : null}
    </div>
  );
}
