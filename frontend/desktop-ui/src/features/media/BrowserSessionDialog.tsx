import { Button, Dialog, RadioGroup, useToast } from '@app/design-system';
import type { CookieBrowser } from '@app/shared';
import { cookieBrowserNames } from '@app/shared/media-values';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import transferStyles from '../../app/transfers/transfers.module.css';
import { useSettings } from '../../stores/settings';
import styles from './media.module.css';

/**
 * Choix du navigateur dont la session sert aux sites qui l'exigent (vérification « robot » de
 * YouTube, vidéos réservées). Rien n'est utilisé sans ce choix explicite. Monté à l'ouverture.
 */
export function BrowserSessionDialog({
  onClose,
  onChosen,
}: {
  onClose: () => void;
  /** Réglage enregistré (navigateur choisi ou session désactivée) : ce qui était bloqué est relancé. */
  onChosen: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const current = useSettings((state) => state.settings.mediaCookiesBrowser);
  const update = useSettings((state) => state.update);
  const [browsers, setBrowsers] = useState<CookieBrowser[] | null>(null);
  const [choice, setChoice] = useState<CookieBrowser | null>(current);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    invoke('media:browsers')
      .then(({ browsers: found }) => {
        setBrowsers(found);
        setChoice((selected) => selected ?? found[0] ?? null);
      })
      .catch(() => setBrowsers([]));
  }, []);

  const save = (value: CookieBrowser | null) => {
    setSaving(true);
    update({ mediaCookiesBrowser: value })
      .then(onChosen)
      .catch(() => toast.show({ title: t('settings.saveError'), tone: 'danger' }))
      .finally(() => setSaving(false));
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('media.session.title')}
      description={t('media.session.description')}
      closeLabel={t('common.close')}
      footer={
        <>
          {current ? (
            <Button disabled={saving} onClick={() => save(null)}>
              {t('media.session.disable')}
            </Button>
          ) : (
            <Button onClick={onClose}>{t('media.cancel')}</Button>
          )}
          <Button
            variant="primary"
            disabled={!choice || saving}
            onClick={() => choice && save(choice)}
          >
            {t('media.session.confirm')}
          </Button>
        </>
      }
    >
      <div className={transferStyles.form}>
        {browsers === null ? null : browsers.length === 0 ? (
          <p className={transferStyles.errorText}>{t('media.session.noBrowser')}</p>
        ) : (
          <RadioGroup
            label={t('media.session.browser')}
            value={choice}
            onValueChange={setChoice}
            options={browsers.map((browser) => ({
              value: browser,
              label: cookieBrowserNames[browser],
            }))}
          />
        )}
        <ol className={styles.steps}>
          <li>{t('media.session.stepLogin')}</li>
          <li>{t('media.session.stepClose')}</li>
        </ol>
        <p className={transferStyles.muted}>{t('media.session.privacy')}</p>
      </div>
    </Dialog>
  );
}
