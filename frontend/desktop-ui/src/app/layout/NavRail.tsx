import { IconButton, Pattern, Tooltip } from '@app/design-system';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../stores/settings';
import { modules, navGroups, type ModuleDefinition } from '../modules';
import styles from './NavRail.module.css';

const ICON = { size: 18, strokeWidth: 1.75 } as const;

function NavItem({ module, collapsed }: { module: ModuleDefinition; collapsed: boolean }) {
  const { t } = useTranslation();
  const Icon = module.icon;
  const label = t(`modules.${module.id}.label`);
  const link = (
    <NavLink
      to={`/${module.id}`}
      data-module={module.id}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
    >
      <Icon {...ICON} aria-hidden="true" />
      {collapsed ? null : <span className={styles.label}>{label}</span>}
    </NavLink>
  );
  return (
    <li>
      {collapsed ? (
        <Tooltip content={label} placement="right">
          {link}
        </Tooltip>
      ) : (
        link
      )}
    </li>
  );
}

/** Rail de navigation avec libellés, groupé, repliable à 64 px (§9.4). */
export function NavRail() {
  const { t } = useTranslation();
  const collapsed = useSettings((state) => state.settings.navRailCollapsed);
  const update = useSettings((state) => state.update);

  return (
    <nav
      className={`${styles.rail} ${collapsed ? styles.collapsed : ''}`}
      aria-label={t('nav.label')}
    >
      <div className={styles.groups}>
        {navGroups.map((group) => {
          const items = modules.filter((module) => module.group === group);
          const headingId = `nav-group-${group}`;
          return (
            <div key={group} className={`${styles.group} ${group === 'app' ? styles.bottom : ''}`}>
              {/* Le dernier groupe est séparé par un trait plutôt qu'un intitulé (§9.4). */}
              {group === 'app' ? (
                <h2 id={headingId} className="visually-hidden">
                  {t(`nav.groups.${group}`)}
                </h2>
              ) : (
                <h2 id={headingId} className={collapsed ? 'visually-hidden' : styles.heading}>
                  {t(`nav.groups.${group}`)}
                </h2>
              )}
              <ul className={styles.list} aria-labelledby={headingId}>
                {items.map((module) => (
                  <NavItem key={module.id} module={module} collapsed={collapsed} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className={styles.footer}>
        <IconButton
          size="sm"
          label={collapsed ? t('nav.expand') : t('nav.collapse')}
          aria-expanded={!collapsed}
          icon={collapsed ? <PanelLeftOpen {...ICON} /> : <PanelLeftClose {...ICON} />}
          onClick={() => void update({ navRailCollapsed: !collapsed })}
        />
      </div>
      {/* Liseré à motif : élément d'identité visuelle, une seule couleur. */}
      <div className={styles.pattern} aria-hidden="true">
        <Pattern scale={1} />
      </div>
    </nav>
  );
}
