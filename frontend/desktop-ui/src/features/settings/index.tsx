import { PageHeader, Select, Switch, useToast } from '@app/design-system';
import type { CookieBrowser, SettingsPatch, ThemePreference } from '@app/shared';
import { useEffect, useState } from 'react';
import { cookieBrowserNames, cookieBrowsers } from '@app/shared/media-values';
import { languages, modestModes } from '@app/shared/settings-values';
import { useTranslation } from 'react-i18next';
import { hasBridge, invoke } from '../../api/bridge';
import pageStyles from '../../app/page.module.css';
import { useSettings } from '../../stores/settings';
import { BrowserIntegration } from './BrowserIntegration';
import { ThemeChoice } from './ThemeChoice';

export default function SettingsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const settings = useSettings((state) => state.settings);
  const appInfo = useSettings((state) => state.appInfo);
  const update = useSettings((state) => state.update);
  const [browsers, setBrowsers] = useState<CookieBrowser[]>([]);

  useEffect(() => {
    if (!hasBridge()) return;
    invoke('media:browsers')
      .then(({ browsers: found }) => setBrowsers(found))
      .catch(() => undefined);
  }, []);

  const save = (patch: SettingsPatch) => {
    update(patch).catch(() => toast.show({ title: t('settings.saveError'), tone: 'danger' }));
  };

  return (
    <div className={pageStyles.page}>
      <PageHeader
        title={t('modules.settings.label')}
        description={t('modules.settings.description')}
      />
      <div className={pageStyles.content}>
        <div className={pageStyles.cards}>
          <section className={pageStyles.card} aria-labelledby="settings-appearance">
            <h2 id="settings-appearance" className={pageStyles.sectionTitle}>
              {t('settings.appearance.title')}
            </h2>
            <ThemeChoice
              value={settings.theme}
              onChange={(theme: ThemePreference) => save({ theme })}
            />
          </section>

          <section className={pageStyles.card} aria-labelledby="settings-language">
            <h2 id="settings-language" className={pageStyles.sectionTitle}>
              {t('settings.language.title')}
            </h2>
            <Select
              label={t('settings.language.label')}
              value={settings.language}
              options={languages.map((value) => ({
                value,
                label: t(`settings.language.${value}`),
              }))}
              onChange={(event) => {
                const language = languages.find((value) => value === event.target.value);
                if (language) save({ language });
              }}
            />
          </section>

          <section className={pageStyles.card} aria-labelledby="settings-performance">
            <h2 id="settings-performance" className={pageStyles.sectionTitle}>
              {t('settings.performance.title')}
            </h2>
            <Select
              label={t('settings.performance.modest')}
              hint={t('settings.performance.modestHint')}
              value={settings.modestMode}
              options={modestModes.map((value) => ({
                value,
                label: t(
                  value === 'auto'
                    ? 'settings.performance.modestAuto'
                    : value === 'on'
                      ? 'settings.performance.modestOn'
                      : 'settings.performance.modestOff',
                ),
              }))}
              onChange={(event) => {
                const modestMode = modestModes.find((value) => value === event.target.value);
                if (modestMode) save({ modestMode });
              }}
            />
            {appInfo ? (
              <p className={pageStyles.muted}>
                {appInfo.modestHardware
                  ? t('settings.performance.detectedModest')
                  : t('settings.performance.detectedCapable')}
              </p>
            ) : null}
          </section>

          <section className={pageStyles.card} aria-labelledby="settings-media">
            <h2 id="settings-media" className={pageStyles.sectionTitle}>
              {t('settings.media.title')}
            </h2>
            <Select
              label={t('settings.media.session')}
              hint={t('settings.media.sessionHint')}
              value={settings.mediaCookiesBrowser ?? 'none'}
              options={[
                { value: 'none', label: t('settings.media.none') },
                ...cookieBrowsers
                  .filter(
                    (browser) =>
                      browsers.includes(browser) || browser === settings.mediaCookiesBrowser,
                  )
                  .map((browser) => ({ value: browser, label: cookieBrowserNames[browser] })),
              ]}
              onChange={(event) => {
                const browser = cookieBrowsers.find((value) => value === event.target.value);
                save({ mediaCookiesBrowser: browser ?? null });
              }}
            />
          </section>

          <section className={pageStyles.card} aria-labelledby="settings-jobs">
            <h2 id="settings-jobs" className={pageStyles.sectionTitle}>
              {t('settings.jobs.title')}
            </h2>
            <Switch
              label={t('settings.jobs.resume')}
              description={t('settings.jobs.resumeHint')}
              checked={settings.resumeUnfinishedJobs}
              onCheckedChange={(resumeUnfinishedJobs) => save({ resumeUnfinishedJobs })}
            />
          </section>

          <BrowserIntegration />
        </div>
      </div>
    </div>
  );
}
