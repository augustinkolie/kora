import { Button, Select, useToast } from '@app/design-system';
import { FolderOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { invoke } from '../../api/bridge';
import styles from './downloads.module.css';

/**
 * Dossier de destination : dossier proposé, historique des 5 derniers (§7.1) et sélecteur du
 * système. Le chemin vient toujours du système ou de l'historique, jamais d'une saisie libre.
 */
export function DirectoryField({
  value,
  recent,
  onChange,
}: {
  value: string;
  recent: readonly string[];
  onChange: (path: string) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const options = [...new Set([value, ...recent].filter(Boolean))].map((path) => ({
    value: path,
    label: path,
  }));

  const browse = () => {
    invoke('downloads:pick-directory', value ? { defaultPath: value } : {})
      .then(({ path }) => path && onChange(path))
      .catch(() => toast.show({ title: t('downloads.actions.error'), tone: 'danger' }));
  };

  return (
    <div className={styles.directory}>
      <div className={styles.directorySelect}>
        <Select
          label={t('downloads.directory.label')}
          hint={t('downloads.directory.hint')}
          value={value}
          options={options}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <Button icon={<FolderOpen size={16} strokeWidth={1.75} />} onClick={browse}>
        {t('downloads.directory.browse')}
      </Button>
    </div>
  );
}
