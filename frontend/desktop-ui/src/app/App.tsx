import { ToastProvider } from '@app/design-system';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { devPages } from '../dev/pages';
import { AppCommandPalette } from './AppCommandPalette';
import { DataSaverAlerts } from './DataSaverAlerts';
import { IncomingLinks } from './IncomingLinks';
import styles from './App.module.css';
import { NavRail } from './layout/NavRail';
import { StatusBar } from './layout/StatusBar';
import { TitleBar } from './layout/TitleBar';
import { DEFAULT_MODULE, modules } from './modules';
import { useApplyPreferences } from './useApplyPreferences';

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
                  {devPages.map(({ path, page: Page }) => (
                    <Route key={path} path={path} element={<Page />} />
                  ))}
                  <Route path="*" element={<Navigate to={`/${DEFAULT_MODULE}`} replace />} />
                </Routes>
              </Suspense>
            </main>
          </div>
          <StatusBar />
        </div>
        <AppCommandPalette />
        <DataSaverAlerts />
        <IncomingLinks />
      </ToastProvider>
    </HashRouter>
  );
}
