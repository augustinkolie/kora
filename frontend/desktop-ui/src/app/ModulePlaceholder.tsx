import { Button, EmptyState, Kbd, PageHeader } from '@app/design-system';
import { Command } from 'lucide-react';
import type { BinaryName } from '@app/shared';
import { useTranslation } from 'react-i18next';
import { BinaryGate } from './binaries/BinaryGate';
import { useCommandPalette } from './commandPalette';
import type { ModuleId } from './modules';
import styles from './page.module.css';

/**
 * Page d'un module pas encore développé : en-tête réel et état vide avec une action utile.
 * Remplacée par la vraie page dans la phase du module (voir docs/PROGRESS.md).
 */
export function ModulePlaceholder({
  module,
  binaries = [],
}: {
  module: ModuleId;
  /** Outils externes nécessaires au module (§5) : état et installation dans l'en-tête. */
  binaries?: readonly BinaryName[];
}) {
  const { t } = useTranslation();
  const openPalette = useCommandPalette((state) => state.open);
  return (
    <div className={styles.page}>
      <PageHeader
        title={t(`modules.${module}.label`)}
        description={t(`modules.${module}.description`)}
        actions={binaries.length > 0 ? <BinaryGate names={binaries} /> : undefined}
      />
      <div className={styles.content}>
        <EmptyState
          title={t('empty.comingTitle')}
          description={t(`modules.${module}.description`)}
          action={
            <Button
              variant="primary"
              icon={<Command size={16} strokeWidth={1.75} />}
              onClick={openPalette}
            >
              {t('empty.openPalette')}
              <Kbd keys={['Ctrl', 'K']} />
            </Button>
          }
        />
      </div>
    </div>
  );
}
