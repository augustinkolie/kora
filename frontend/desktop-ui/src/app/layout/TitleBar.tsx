import { IconButton, Kbd } from '@app/design-system';
import { brand } from '@app/shared/brand';
import { Copy, Minus, Search, Square, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hasBridge, invoke, invokeRaw, subscribe } from '../../api/bridge';
import { useCommandPalette } from '../commandPalette';
import styles from './TitleBar.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

/** Barre de titre personnalisée (36 px), glissable, avec les boutons de fenêtre. */
export function TitleBar() {
  const { t } = useTranslation();
  const openPalette = useCommandPalette((state) => state.open);
  const [maximized, setMaximized] = useState(false);
  const desktop = hasBridge();

  useEffect(() => {
    if (!desktop) return;
    void invoke('window:get-state').then((state) => setMaximized(state.maximized));
    return subscribe('window:state', (state) => setMaximized(state.maximized));
  }, [desktop]);

  return (
    <header className={styles.titleBar}>
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden="true" />
        <span className={styles.name}>{brand.productName}</span>
      </div>

      <button type="button" className={styles.search} onClick={openPalette}>
        <Search {...ICON} aria-hidden="true" />
        <span className={styles.searchLabel}>{t('titlebar.search')}</span>
        <Kbd keys={['Ctrl', 'K']} />
      </button>

      {desktop ? (
        <div className={styles.controls}>
          <IconButton
            className={styles.control}
            label={t('titlebar.minimize')}
            icon={<Minus {...ICON} />}
            onClick={() => void invokeRaw('window:minimize')}
          />
          <IconButton
            className={styles.control}
            label={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
            icon={maximized ? <Copy {...ICON} /> : <Square {...ICON} />}
            onClick={() => void invokeRaw('window:toggle-maximize')}
          />
          <IconButton
            className={`${styles.control} ${styles.close}`}
            label={t('titlebar.close')}
            icon={<X {...ICON} />}
            onClick={() => void invokeRaw('window:close')}
          />
        </div>
      ) : null}
    </header>
  );
}
