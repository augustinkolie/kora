import { PageHeader, ProgressBar, Select, Switch, useToast } from '@app/design-system';
import type { SettingsPatch } from '@app/shared';
import { budgetPresets, clockOptions, type BudgetPeriod } from '@app/shared/datasaver-values';
import { speedLimitOptions } from '@app/shared/downloads-values';
import { useTranslation } from 'react-i18next';
import pageStyles from '../../app/page.module.css';
import { HoldBanner } from '../../app/transfers/HoldBanner';
import { formatBytes, formatSpeed } from '../../lib/format';
import { useDataSaver } from '../../stores/datasaver';
import { useSettings } from '../../stores/settings';
import styles from './datasaver.module.css';
import { UsageChart } from './UsageChart';

const PERIODS: BudgetPeriod[] = ['none', 'day', 'month'];

/**
 * Économie de données (§7.8) : consommation, budget (alerte à 80 %, pause à 100 %), connexion
 * mesurée, heures creuses, 30 derniers jours. Visible, pas caché dans les réglages.
 */
export default function DatasaverPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const locale = i18n.language;
  const state = useDataSaver((store) => store.state);
  const settings = useSettings((store) => store.settings);
  const update = useSettings((store) => store.update);
  const save = (patch: SettingsPatch) =>
    update(patch).catch(() => toast.show({ title: t('settings.saveError'), tone: 'danger' }));

  const budget = state?.budget;
  const ratio = budget && budget.bytes > 0 ? Math.min(1, budget.used / budget.bytes) : 0;
  const amounts = [...new Set([...budgetPresets, settings.budgetBytes])].sort((a, b) => a - b);

  return (
    <div className={pageStyles.page}>
      <PageHeader
        title={t('modules.datasaver.label')}
        description={t('modules.datasaver.description')}
      />
      <div className={pageStyles.content}>
        <HoldBanner />
        <div className={styles.layout}>
          {/* Réglages à gauche ; consommation à droite (sous les réglages sur un écran étroit). */}
          <div className={styles.settings}>
            <section className={pageStyles.section} aria-labelledby="datasaver-budget">
              <h2 id="datasaver-budget" className={pageStyles.sectionTitle}>
                {t('datasaver.budget.title')}
              </h2>
              <div className={styles.row}>
                <Select
                  label={t('datasaver.budget.period')}
                  value={settings.budgetPeriod}
                  options={PERIODS.map((value) => ({
                    value,
                    label: t(`datasaver.budget.periods.${value}`),
                  }))}
                  onChange={(event) => {
                    const period = PERIODS.find((value) => value === event.target.value);
                    if (period) void save({ budgetPeriod: period, budgetOverride: null });
                  }}
                />
                <Select
                  label={t('datasaver.budget.amount')}
                  value={String(settings.budgetBytes)}
                  disabled={settings.budgetPeriod === 'none'}
                  options={amounts.map((value) => ({
                    value: String(value),
                    label: formatBytes(value, locale),
                  }))}
                  onChange={(event) =>
                    void save({ budgetBytes: Number(event.target.value), budgetOverride: null })
                  }
                />
              </div>
              {budget && budget.period !== 'none' ? (
                <div className={styles.budget}>
                  <ProgressBar
                    label={t('datasaver.budget.title')}
                    value={ratio}
                    tone={budget.reached ? 'danger' : ratio >= 0.8 ? 'paused' : 'accent'}
                  />
                  <p className={`${pageStyles.muted} tabular`} data-budget>
                    {t('datasaver.budget.used', {
                      used: formatBytes(budget.used, locale),
                      budget: formatBytes(budget.bytes, locale),
                      percent: Math.floor(ratio * 100),
                    })}
                  </p>
                </div>
              ) : null}
              <p className={pageStyles.muted}>{t('datasaver.budget.hint')}</p>
            </section>

            <section className={pageStyles.section} aria-labelledby="datasaver-metered">
              <h2 id="datasaver-metered" className={pageStyles.sectionTitle}>
                {t('datasaver.metered.title')}
              </h2>
              <Switch
                label={t('datasaver.metered.label')}
                description={t('datasaver.metered.hint')}
                checked={settings.meteredConnection}
                onCheckedChange={(meteredConnection) => void save({ meteredConnection })}
              />
              {settings.meteredConnection ? (
                <Select
                  label={t('datasaver.metered.speed')}
                  value={String(settings.meteredSpeedLimit)}
                  options={speedLimitOptions.map((value) => ({
                    value: String(value),
                    label:
                      value === 0
                        ? t('downloads.speedLimit.unlimited')
                        : formatSpeed(value, locale),
                  }))}
                  onChange={(event) => void save({ meteredSpeedLimit: Number(event.target.value) })}
                />
              ) : null}
            </section>

            <section className={pageStyles.section} aria-labelledby="datasaver-offpeak">
              <h2 id="datasaver-offpeak" className={pageStyles.sectionTitle}>
                {t('datasaver.offPeak.title')}
              </h2>
              <Switch
                label={t('datasaver.offPeak.label')}
                description={t('datasaver.offPeak.hint')}
                checked={settings.offPeakEnabled}
                onCheckedChange={(offPeakEnabled) => void save({ offPeakEnabled })}
              />
              <div className={styles.row}>
                <Select
                  label={t('datasaver.offPeak.start')}
                  value={settings.offPeakStart}
                  disabled={!settings.offPeakEnabled}
                  options={[...new Set([...clockOptions, settings.offPeakStart])]
                    .sort()
                    .map((value) => ({ value, label: value }))}
                  onChange={(event) => void save({ offPeakStart: event.target.value })}
                />
                <Select
                  label={t('datasaver.offPeak.end')}
                  value={settings.offPeakEnd}
                  disabled={!settings.offPeakEnabled}
                  options={[...new Set([...clockOptions, settings.offPeakEnd])]
                    .sort()
                    .map((value) => ({ value, label: value }))}
                  onChange={(event) => void save({ offPeakEnd: event.target.value })}
                />
              </div>
              {settings.offPeakEnabled && state?.offPeakActive ? (
                <p className={pageStyles.muted} role="status">
                  {t('datasaver.offPeak.active')}
                </p>
              ) : null}
            </section>
          </div>
          <aside className={styles.side} aria-label={t('datasaver.summary')}>
            <section className={styles.summary}>
              <div className={styles.stat}>
                <span className={styles.statLabel}>{t('datasaver.today')}</span>
                <strong className={`${styles.statValue} tabular`} data-stat="today">
                  {formatBytes(state?.todayBytes ?? 0, locale)}
                </strong>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>{t('datasaver.month')}</span>
                <strong className={`${styles.statValue} tabular`} data-stat="month">
                  {formatBytes(state?.monthBytes ?? 0, locale)}
                </strong>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>{t('datasaver.network')}</span>
                <strong className={styles.statValue}>
                  {t(`status.${state?.network ?? 'online'}`)}
                </strong>
              </div>
            </section>
            <section className={styles.history} aria-labelledby="datasaver-history">
              <h2 id="datasaver-history" className={pageStyles.sectionTitle}>
                {t('datasaver.history.title')}
              </h2>
              <UsageChart history={state?.history ?? []} />
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
