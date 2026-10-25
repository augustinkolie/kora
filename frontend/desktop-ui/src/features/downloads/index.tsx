import { Button, EmptyState, PageHeader, Select, Tabs, useToast } from '@app/design-system';
import type { DownloadCategory, Job } from '@app/shared';
import { categoryOf, downloadCategories, speedLimitOptions } from '@app/shared/downloads-values';
import { Link2, Magnet, Plus } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BinaryGate } from '../../app/binaries/BinaryGate';
import pageStyles from '../../app/page.module.css';
import { formatSpeed } from '../../lib/format';
import { useModuleJobs } from '../../stores/jobs';
import { useSettings } from '../../stores/settings';
import { AddLinksDialog } from './AddLinksDialog';
import { DeleteDialog } from './DeleteDialog';
import { DownloadList } from './DownloadList';
import styles from './downloads.module.css';
import { TorrentDialog } from './TorrentDialog';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

type Filter = 'all' | 'running' | 'waiting' | 'completed' | 'failed';

/** Filtres de la liste (§7.1) : en cours, en attente (dont en pause), terminés, échecs (dont annulés). */
const FILTERS: Record<Filter, (job: Job) => boolean> = {
  all: () => true,
  running: (job) => job.status === 'running',
  waiting: (job) => job.status === 'queued' || job.status === 'paused',
  completed: (job) => job.status === 'completed',
  failed: (job) => job.status === 'failed' || job.status === 'canceled',
};

export default function DownloadsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const jobs = useModuleJobs('downloads');
  const speedLimit = useSettings((state) => state.settings.speedLimit);
  const updateSettings = useSettings((state) => state.update);
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState<DownloadCategory | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const [addingTorrent, setAddingTorrent] = useState(false);
  const [deleting, setDeleting] = useState<Job | null>(null);
  const onDelete = useCallback((job: Job) => setDeleting(job), []);

  const inCategory = useMemo(
    () => (category === 'all' ? jobs : jobs.filter((job) => categoryOf(job.title) === category)),
    [jobs, category],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(FILTERS) as Filter[]).map((key) => [
          key,
          inCategory.filter(FILTERS[key]).length,
        ]),
      ) as Record<Filter, number>,
    [inCategory],
  );
  const visible = useMemo(() => inCategory.filter(FILTERS[filter]), [inCategory, filter]);

  const setSpeedLimit = (value: number) =>
    updateSettings({ speedLimit: value }).catch(() =>
      toast.show({ title: t('settings.saveError'), tone: 'danger' }),
    );

  return (
    <div className={styles.page}>
      <PageHeader
        title={t('modules.downloads.label')}
        description={t('modules.downloads.description')}
        actions={
          <div className={styles.headerActions}>
            <BinaryGate names={['aria2']} />
            <div className={styles.buttons}>
              <Button icon={<Magnet {...ICON} />} onClick={() => setAddingTorrent(true)}>
                {t('downloads.addTorrent')}
              </Button>
              <Button variant="primary" icon={<Plus {...ICON} />} onClick={() => setAdding(true)}>
                {t('downloads.add')}
              </Button>
            </div>
          </div>
        }
      />

      {jobs.length === 0 ? (
        <div className={pageStyles.content}>
          <EmptyState
            title={t('downloads.emptyTitle')}
            description={t('downloads.emptyDescription')}
            action={
              <Button variant="primary" icon={<Link2 {...ICON} />} onClick={() => setAdding(true)}>
                {t('downloads.add')}
              </Button>
            }
          />
        </div>
      ) : (
        <div className={styles.body}>
          <div className={styles.toolbar}>
            <Select
              label={t('downloads.category.label')}
              value={category}
              options={[
                { value: 'all', label: t('downloads.category.all') },
                ...downloadCategories.map((value) => ({
                  value,
                  label: t(`downloads.category.${value}`),
                })),
              ]}
              onChange={(event) => setCategory(event.target.value as DownloadCategory | 'all')}
            />
            <Select
              label={t('downloads.speedLimit.label')}
              value={String(speedLimit)}
              options={speedLimitOptions.map((value) => ({
                value: String(value),
                label:
                  value === 0
                    ? t('downloads.speedLimit.unlimited')
                    : formatSpeed(value, i18n.language),
              }))}
              onChange={(event) => void setSpeedLimit(Number(event.target.value))}
            />
          </div>
          <div className={styles.tabs}>
            <Tabs
              label={t('downloads.filters.label')}
              value={filter}
              onValueChange={setFilter}
              items={(Object.keys(FILTERS) as Filter[]).map((id) => ({
                id,
                label: t(`downloads.filters.${id}`),
                count: counts[id],
              }))}
            >
              <DownloadList jobs={visible} onDelete={onDelete} />
            </Tabs>
          </div>
        </div>
      )}

      {adding ? <AddLinksDialog onClose={() => setAdding(false)} /> : null}
      {addingTorrent ? <TorrentDialog onClose={() => setAddingTorrent(false)} /> : null}
      {deleting ? (
        <DeleteDialog key={deleting.id} job={deleting} onClose={() => setDeleting(null)} />
      ) : null}
    </div>
  );
}
