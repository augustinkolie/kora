import { Badge, Button, Dialog, useToast } from '@app/design-system';
import { brand } from '@app/shared/brand';
import { Copy, FolderOpen, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import pageStyles from '../../app/page.module.css';
import { useExtension } from '../../stores/extension';
import styles from './settings.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

/**
 * Réglages → Intégration navigateurs (§12) : état du pont local, code d'association à saisir une
 * fois dans l'extension, installation dans Chrome, Edge et Firefox.
 */
export function BrowserIntegration() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const state = useExtension((store) => store.state);
  const newCode = useExtension((store) => store.newCode);
  const [confirmNew, setConfirmNew] = useState(false);
  const name = { name: brand.productName };

  const open = (browser: 'chromium' | 'firefox') =>
    invoke('extension:open-folder', { browser }).catch((error: unknown) =>
      toast.show({
        title: t('settings.browsers.openError'),
        message: error instanceof Error ? error.message : undefined,
        tone: 'danger',
      }),
    );

  return (
    <section className={pageStyles.card} aria-labelledby="settings-browsers">
      <h2 id="settings-browsers" className={pageStyles.sectionTitle}>
        {t('settings.browsers.title')}
      </h2>
      <p className={pageStyles.muted}>{t('settings.browsers.description', name)}</p>

      {state ? (
        <>
          <p className={styles.status} role="status">
            <Badge tone={state.running ? 'success' : 'danger'} dot>
              {state.running
                ? t('settings.browsers.running', { port: state.port })
                : t('settings.browsers.stopped', { port: state.port })}
            </Badge>
            {state.lastSeenAt ? (
              <span className={pageStyles.muted}>
                {t('settings.browsers.lastSeen', {
                  date: new Date(state.lastSeenAt).toLocaleString(i18n.language),
                })}
              </span>
            ) : null}
          </p>
          {state.running ? null : (
            <p className={pageStyles.muted}>{t('settings.browsers.stoppedHint', name)}</p>
          )}

          <div className={styles.code}>
            <span className={pageStyles.muted}>{t('settings.browsers.code')}</span>
            <code data-pairing-code>{state.code}</code>
            <div className={styles.codeActions}>
              <Button
                icon={<Copy {...ICON} />}
                onClick={() =>
                  void navigator.clipboard
                    .writeText(state.code)
                    .then(() =>
                      toast.show({ title: t('settings.browsers.copied'), tone: 'success' }),
                    )
                    .catch(() => undefined)
                }
              >
                {t('settings.browsers.copy')}
              </Button>
              <Button
                variant="ghost"
                icon={<RefreshCw {...ICON} />}
                onClick={() => setConfirmNew(true)}
              >
                {t('settings.browsers.newCode')}
              </Button>
            </div>
          </div>
        </>
      ) : null}

      <div className={styles.browsers}>
        <div className={styles.browser}>
          <h3>{t('settings.browsers.chromium')}</h3>
          <ol>
            <li>{t('settings.browsers.chromiumStep1')}</li>
            <li>{t('settings.browsers.chromiumStep2')}</li>
            <li>{t('settings.browsers.chromiumStep3')}</li>
            <li>{t('settings.browsers.pairStep', name)}</li>
          </ol>
          <div>
            <Button icon={<FolderOpen {...ICON} />} onClick={() => void open('chromium')}>
              {t('settings.browsers.openFolder')}
            </Button>
          </div>
        </div>
        <div className={styles.browser}>
          <h3>{t('settings.browsers.firefox')}</h3>
          <ol>
            <li>{t('settings.browsers.firefoxStep1')}</li>
            <li>{t('settings.browsers.firefoxStep2')}</li>
            <li>{t('settings.browsers.pairStep', name)}</li>
          </ol>
          <p className={pageStyles.muted}>{t('settings.browsers.firefoxNote')}</p>
          <div>
            <Button icon={<FolderOpen {...ICON} />} onClick={() => void open('firefox')}>
              {t('settings.browsers.openFolder')}
            </Button>
          </div>
        </div>
      </div>

      {confirmNew ? (
        <Dialog
          open
          onClose={() => setConfirmNew(false)}
          title={t('settings.browsers.newCodeTitle')}
          description={t('settings.browsers.newCodeDescription')}
          closeLabel={t('common.close')}
          footer={
            <>
              <Button onClick={() => setConfirmNew(false)}>{t('settings.browsers.cancel')}</Button>
              <Button
                variant="primary"
                onClick={() =>
                  void newCode()
                    .then(() => setConfirmNew(false))
                    .catch(() => toast.show({ title: t('settings.saveError'), tone: 'danger' }))
                }
              >
                {t('settings.browsers.newCodeConfirm')}
              </Button>
            </>
          }
        />
      ) : null}
    </section>
  );
}
