import '@app/design-system/fonts.css';
import '@app/design-system/tokens.css';
import '@app/design-system/base.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initI18n } from './i18n';
import { useBinaries } from './stores/binaries';
import { useDataSaver } from './stores/datasaver';
import { useExtension } from './stores/extension';
import { useIncoming } from './stores/incoming';
import { useJobsStore } from './stores/jobs';
import { useLicense } from './stores/license';
import { useSettings } from './stores/settings';

/** Petite fenêtre de progression (téléchargement lancé depuis le navigateur), chargée à part. */
const ProgressWindow = lazy(() =>
  import('./progress/ProgressWindow').then((module) => ({ default: module.ProgressWindow })),
);

async function startProgressWindow(jobId: string) {
  await useSettings
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement des réglages impossible', error);
    });
  initI18n(useSettings.getState().settings.language);
  useJobsStore
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement des tâches impossible', error);
    });
  const root = document.getElementById('root');
  if (!root) throw new Error('#root introuvable');
  createRoot(root).render(
    <StrictMode>
      <Suspense fallback={null}>
        <ProgressWindow jobId={jobId} />
      </Suspense>
    </StrictMode>,
  );
}

async function start() {
  // Les réglages (langue, thème) sont chargés avant le premier rendu : pas de clignotement.
  await useSettings
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement des réglages impossible', error);
    });
  initI18n(useSettings.getState().settings.language);
  // Binaires externes et tâches : chargés en parallèle du premier rendu, sans le retarder.
  useBinaries
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement de l’état des binaires impossible', error);
    });
  useDataSaver
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement de l’économie de données impossible', error);
    });
  useExtension
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement du pont avec l’extension impossible', error);
    });
  useIncoming
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Réception des liens de l’extension impossible', error);
    });
  useLicense
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement de la licence impossible', error);
    });
  useJobsStore
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement des tâches impossible', error);
    });

  const root = document.getElementById('root');
  if (!root) throw new Error('#root introuvable');
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

const progressRoute = /^#\/progress\/([^/?#]+)$/.exec(window.location.hash);
void (progressRoute?.[1] ? startProgressWindow(decodeURIComponent(progressRoute[1])) : start());
