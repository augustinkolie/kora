import { useToast } from '@app/design-system';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { IpcRequestError } from '../api/bridge';

/**
 * Message d'erreur d'une action. Limite de l'offre Gratuit atteinte (`LIMIT_REACHED`) ou fonction
 * réservée (`LICENSE_REQUIRED`) : message
 * explicatif et invitation PRO sobre (un bouton dans la notification, jamais de fenêtre
 * surgissante, §10.4).
 */
export function useErrorToast() {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  return useCallback(
    (title: string, error: unknown) => {
      const limit =
        error instanceof IpcRequestError &&
        (error.code === 'LIMIT_REACHED' || error.code === 'LICENSE_REQUIRED');
      toast.show({
        title: limit ? t('license.invite.title') : title,
        message: error instanceof Error ? error.message : undefined,
        tone: limit ? 'warning' : 'danger',
        ...(limit
          ? {
              duration: 10_000,
              action: {
                label: t('license.invite.action'),
                onClick: () => void navigate('/license'),
              },
            }
          : {}),
      });
    },
    [t, toast, navigate],
  );
}
