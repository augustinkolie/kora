import { Tabs } from '@app/design-system';
import type { Job } from '@app/shared';
import type { LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TransferList } from './TransferList';
import styles from './transfers.module.css';

type Filter = 'all' | 'running' | 'waiting' | 'completed' | 'failed';

/** Filtres de la liste (§7.1) : en cours, en attente (dont en pause), terminés, échecs (dont annulés). */
const FILTERS: Record<Filter, (job: Job) => boolean> = {
  all: () => true,
  running: (job) => job.status === 'running',
  waiting: (job) => job.status === 'queued' || job.status === 'paused',
  completed: (job) => job.status === 'completed',
  failed: (job) => job.status === 'failed' || job.status === 'canceled',
};
const FILTER_IDS = Object.keys(FILTERS) as Filter[];

/** Onglets par état (avec compteurs) au-dessus de la liste des tâches d'un module. */
export function TransferView({
  label,
  jobs,
  iconFor,
  onDelete,
  copyLink,
  stop,
  later,
}: {
  label: string;
  jobs: readonly Job[];
  iconFor: (job: Job) => LucideIcon;
  onDelete: (job: Job) => void;
  copyLink?: boolean;
  stop?: 'pause' | 'cancel';
  later?: boolean;
}) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>('all');
  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTER_IDS.map((key) => [key, jobs.filter(FILTERS[key]).length]),
      ) as Record<Filter, number>,
    [jobs],
  );
  const visible = useMemo(() => jobs.filter(FILTERS[filter]), [jobs, filter]);

  return (
    <div className={styles.tabs}>
      <Tabs
        label={t('transfers.filters.label')}
        value={filter}
        onValueChange={setFilter}
        items={FILTER_IDS.map((id) => ({
          id,
          label: t(`transfers.filters.${id}`),
          count: counts[id],
        }))}
      >
        <TransferList
          label={label}
          jobs={visible}
          iconFor={iconFor}
          onDelete={onDelete}
          {...(copyLink === undefined ? {} : { copyLink })}
          {...(stop === undefined ? {} : { stop })}
          {...(later === undefined ? {} : { later })}
        />
      </Tabs>
    </div>
  );
}
