import { useToast } from '@app/design-system';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { subscribe } from '../api/bridge';
import { formatBytes } from '../lib/format';

/** Budget data à 80 % (§7.8) : message dans l'interface, en plus de la notification du système. */
export function DataSaverAlerts() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  useEffect(
    () =>
      subscribe('datasaver:alert', ({ used, bytes }) =>
        toast.show({
          title: t('datasaver.alert.title'),
          message: t('datasaver.alert.text', {
            used: formatBytes(used, i18n.language),
            budget: formatBytes(bytes, i18n.language),
          }),
          tone: 'warning',
          duration: 8000,
        }),
      ),
    [t, i18n.language, toast],
  );
  return null;
}
