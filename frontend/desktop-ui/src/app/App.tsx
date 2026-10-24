import { ToastProvider } from '@app/design-system';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { AppCommandPalette } from './AppCommandPalette';
import styles from './App.module.css';
import { NavRail } from './layout/NavRail';
import { StatusBar } from './layout/StatusBar';
import { TitleBar } from './layout/TitleBar';
import { DEFAULT_MODULE, modules } from './modules';
import { useApplyPreferences } from './useApplyPreferences';

// Page de démonstration des composants : uniquement en développement, absente du build.
const DevComponentsPage = import.meta.env.DEV ? lazy(() => import('../dev/ComponentsPage')) : null;

export function App() {
  const { t } = useTranslation();
  useApplyPreferences();

  return (
    <HashRouter>
      <ToastProvider regionLabel={t('common.notifications')} dismissLabel={t('common.close')}>
        <div className={styles.shell}>
          <TitleBar />
          <div className={styles.body}>
            <NavRail />
            <main className={styles.main}>
              <Suspense fallback={null}>
                <Routes>
                  {modules.map(({ id, page: Page }) => (
                    <Route key={id} path={`/${id}`} element={<Page />} />
                  ))}
                  {DevComponentsPage ? (
                    <Route path="/dev/components" element={<DevComponentsPage />} />
                  ) : null}
                  <Route path="*" element={<Navigate to={`/${DEFAULT_MODULE}`} replace />} />
                </Routes>
              </Suspense>
            </main>
          </div>
          <StatusBar />
        </div>
        <AppCommandPalette />
      </ToastProvider>
    </HashRouter>
  );
}
