import { CommandPalette, type CommandItem } from '@app/design-system';
import { Monitor, Moon, PanelLeft, Sun } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useSettings } from '../stores/settings';
import { useCommandPalette } from './commandPalette';
import { modules } from './modules';

const ICON = { size: 18, strokeWidth: 1.75 } as const;

/** Palette `Ctrl+K` : navigation entre modules et actions rapides. */
export function AppCommandPalette() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isOpen, close, toggle } = useCommandPalette();
  const update = useSettings((state) => state.update);
  const collapsed = useSettings((state) => state.settings.navRailCollapsed);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  const items = useMemo<CommandItem[]>(() => {
    const navigation = t('palette.groups.navigation');
    const actions = t('palette.groups.actions');
    return [
      ...modules.map((module) => {
        const Icon = module.icon;
        return {
          id: `go-${module.id}`,
          label: t(`modules.${module.id}.label`),
          group: navigation,
          icon: <Icon {...ICON} />,
          keywords: [t(`modules.${module.id}.description`)],
          onSelect: () => void navigate(`/${module.id}`),
        };
      }),
      {
        id: 'theme-light',
        label: t('palette.actions.themeLight'),
        group: actions,
        icon: <Sun {...ICON} />,
        onSelect: () => void update({ theme: 'light' }),
      },
      {
        id: 'theme-dark',
        label: t('palette.actions.themeDark'),
        group: actions,
        icon: <Moon {...ICON} />,
        onSelect: () => void update({ theme: 'dark' }),
      },
      {
        id: 'theme-system',
        label: t('palette.actions.themeSystem'),
        group: actions,
        icon: <Monitor {...ICON} />,
        onSelect: () => void update({ theme: 'system' }),
      },
      {
        id: 'toggle-nav',
        label: t('palette.actions.toggleNav'),
        group: actions,
        icon: <PanelLeft {...ICON} />,
        onSelect: () => void update({ navRailCollapsed: !collapsed }),
      },
    ];
  }, [t, navigate, update, collapsed]);

  return (
    <CommandPalette
      open={isOpen}
      onClose={close}
      items={items}
      label={t('palette.label')}
      placeholder={t('palette.placeholder')}
      emptyLabel={t('palette.empty')}
    />
  );
}
