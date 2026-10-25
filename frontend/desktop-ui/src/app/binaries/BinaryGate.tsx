import { Button, Dialog, useToast } from '@app/design-system';
import type { BinaryName, BinaryState } from '@app/shared';
import { binaryInfo } from '@app/shared/binaries-values';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '../../lib/format';
import { useBinaries } from '../../stores/binaries';
import { BinaryCard } from './BinaryCard';
import styles from './BinaryGate.module.css';

/** Taille à télécharger affichée dans la confirmation, selon l'état. */
function downloadSize(state: BinaryState | undefined): number {
  if (!state) return 0;
  if (
    state.status === 'absent' ||
    state.status === 'update-available' ||
    state.status === 'error'
  ) {
    return state.size;
  }
  return 0;
}

/**
 * Outils externes nécessaires à un module (§5.3) : état de chacun et installation sur
 * confirmation explicite, avec la taille affichée avant tout téléchargement.
 */
export function BinaryGate({ names }: { names: readonly BinaryName[] }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const states = useBinaries((state) => state.states);
  const install = useBinaries((state) => state.install);
  const cancel = useBinaries((state) => state.cancel);
  const [confirming, setConfirming] = useState<BinaryName | null>(null);

  const visible = names.flatMap((name) => {
    const state = states[name];
    return state ? [{ name, state }] : [];
  });
  if (visible.length === 0) return null;

  const start = (name: BinaryName) => {
    setConfirming(null);
    install(name).catch(() => toast.show({ title: t('binaries.startError'), tone: 'danger' }));
  };

  const confirmState = confirming ? states[confirming] : undefined;
  const size = formatBytes(downloadSize(confirmState), i18n.language);

  return (
    <div className={styles.gate} role="group" aria-label={t('binaries.label')}>
      {visible.map(({ name, state }) => (
        <BinaryCard
          key={name}
          name={name}
          state={state}
          // Une nouvelle tentative après erreur ne redemande pas confirmation.
          onInstall={() => (state.status === 'error' ? start(name) : setConfirming(name))}
          onCancel={() => void cancel(name)}
        />
      ))}
      <Dialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={
          confirming
            ? t('binaries.confirm.title', { name: binaryInfo[confirming].displayName })
            : ''
        }
        description={t('binaries.confirm.description', { size })}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button onClick={() => setConfirming(null)}>{t('binaries.confirm.cancel')}</Button>
            <Button variant="primary" onClick={() => confirming && start(confirming)}>
              {t('binaries.confirm.confirm')}
            </Button>
          </>
        }
      >
        <ul className={styles.confirmList}>
          <li>{t('binaries.confirm.resume')}</li>
          <li>{t('binaries.confirm.verified')}</li>
          {confirming ? (
            <li>{t('binaries.confirm.license', { license: binaryInfo[confirming].license })}</li>
          ) : null}
        </ul>
      </Dialog>
    </div>
  );
}
