import { Button, useToast } from '@app/design-system';
import { PauseCircle, Play } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '../../lib/format';
import { useDataSaver } from '../../stores/datasaver';
import styles from './transfers.module.css';

/**
 * Suspension des téléchargements (§7.8, §7.9) : budget data atteint (« Continuer quand même »)
 * ou réseau absent (reprise automatique). Rien n'est affiché sans suspension.
 */
export function HoldBanner() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const state = useDataSaver((store) => store.state);
  const continueAnyway = useDataSaver((store) => store.continueAnyway);
  const [busy, setBusy] = useState(false);
  if (!state?.hold) return null;

  const budget = state.hold === 'budget';
  return (
    <div className={styles.holdBanner} role="status" data-hold={state.hold}>
      <PauseCircle size={18} strokeWidth={1.75} aria-hidden="true" />
      <div className={styles.holdText}>
        <strong>{t(budget ? 'datasaver.hold.budgetTitle' : 'datasaver.hold.offlineTitle')}</strong>
        <span>
          {budget
            ? t('datasaver.hold.budgetText', {
                used: formatBytes(state.budget.used, i18n.language),
                budget: formatBytes(state.budget.bytes, i18n.language),
              })
            : t('datasaver.hold.offlineText')}
        </span>
      </div>
      {budget ? (
        <Button
          icon={<Play size={16} strokeWidth={1.75} />}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            continueAnyway()
              .catch(() => toast.show({ title: t('settings.saveError'), tone: 'danger' }))
              .finally(() => setBusy(false));
          }}
        >
          {t('datasaver.hold.continue')}
        </Button>
      ) : null}
    </div>
  );
}
