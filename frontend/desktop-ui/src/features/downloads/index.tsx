import { Button, EmptyState, PageHeader, Select, useToast } from '@app/design-system';
import type { DownloadCategory, Job } from '@app/shared';
import { categoryOf, downloadCategories, speedLimitOptions } from '@app/shared/downloads-values';
import {
  AppWindow,
  Archive,
  File,
  FileText,
  Link2,
  Magnet,
  Music,
  Plus,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BinaryGate } from '../../app/binaries/BinaryGate';
import pageStyles from '../../app/page.module.css';
import { formatSpeed } from '../../lib/format';
import { useModuleJobs } from '../../stores/jobs';
import { useIncoming } from '../../stores/incoming';
import { useSettings } from '../../stores/settings';
import { AddLinksDialog } from './AddLinksDialog';
import { DeleteDialog } from '../../app/transfers/DeleteDialog';
import styles from '../../app/transfers/transfers.module.css';
import { HoldBanner } from '../../app/transfers/HoldBanner';
import { TransferView } from '../../app/transfers/TransferView';
import { TorrentDialog } from './TorrentDialog';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

const CATEGORY_ICON: Record<DownloadCategory, LucideIcon> = {
  video: Video,
  audio: Music,
  document: FileText,
  archive: Archive,
  program: AppWindow,
  other: File,
};
const iconFor = (job: Job) => CATEGORY_ICON[categoryOf(job.title)];

export default function DownloadsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const jobs = useModuleJobs('downloads');
  const speedLimit = useSettings((state) => state.settings.speedLimit);
  const updateSettings = useSettings((state) => state.update);
  const [category, setCategory] = useState<DownloadCategory | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const [addingTorrent, setAddingTorrent] = useState(false);

  // Lien envoyé par l'extension (§12) : boîte d'ajout pré-remplie, rien ne démarre sans accord.
  const incoming = useIncoming((store) => (store.link?.target === 'downloads' ? store.link : null));
  const clearIncoming = useIncoming((store) => store.clear);
  const [deleting, setDeleting] = useState<Job | null>(null);
  const onDelete = useCallback((job: Job) => setDeleting(job), []);

  const inCategory = useMemo(
    () => (category === 'all' ? jobs : jobs.filter((job) => categoryOf(job.title) === category)),
    [jobs, category],
  );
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
          <HoldBanner />
          <TransferView
            label={t('modules.downloads.label')}
            jobs={inCategory}
            iconFor={iconFor}
            onDelete={onDelete}
            later
          />
        </div>
      )}

      {incoming && !incoming.url.startsWith('magnet:') ? (
        <AddLinksDialog
          key={incoming.id}
          initialText={incoming.url}
          {...(incoming.referer ? { referer: incoming.referer } : {})}
          onClose={() => clearIncoming(incoming.id)}
        />
      ) : null}
      {incoming?.url.startsWith('magnet:') ? (
        <TorrentDialog
          key={incoming.id}
          initialMagnet={incoming.url}
          onClose={() => clearIncoming(incoming.id)}
        />
      ) : null}
      {adding ? <AddLinksDialog onClose={() => setAdding(false)} /> : null}
      {addingTorrent ? <TorrentDialog onClose={() => setAddingTorrent(false)} /> : null}
      {deleting ? (
        <DeleteDialog key={deleting.id} job={deleting} onClose={() => setDeleting(null)} />
      ) : null}
    </div>
  );
}
