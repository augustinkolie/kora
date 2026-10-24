import { Button, EmptyState, Kbd, PageHeader } from '@app/design-system';
import { Command } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCommandPalette } from './commandPalette';
import type { ModuleId } from './modules';
import styles from './page.module.css';

/**
 * Page d'un module pas encore développé : en-tête réel et état vide avec une action utile.
 * Remplacée par la vraie page dans la phase du module (voir docs/PROGRESS.md).
 */
export function ModulePlaceholder({ module }: { module: ModuleId }) {
  const { t } = useTranslation();
  const openPalette = useCommandPalette((state) => state.open);
  return (
    <div className={styles.page}>
      <PageHeader
        title={t(`modules.${module}.label`)}
        description={t(`modules.${module}.description`)}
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
