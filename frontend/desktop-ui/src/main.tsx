import '@app/design-system/fonts.css';
import '@app/design-system/tokens.css';
import '@app/design-system/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { initI18n } from './i18n';
import { useSettings } from './stores/settings';

async function start() {
  // Les réglages (langue, thème) sont chargés avant le premier rendu : pas de clignotement.
  await useSettings
    .getState()
    .init()
    .catch((error: unknown) => {
      console.error('Chargement des réglages impossible', error);
    });
  initI18n(useSettings.getState().settings.language);

  const root = document.getElementById('root');
  if (!root) throw new Error('#root introuvable');
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
