// Page interne (/dev/jobs) : vérification de la file des tâches avec un compteur factice (Phase 2).
// Présente en développement et dans le build de test (mode e2e), jamais dans l'application publiée.
// Textes de démonstration en dur autorisés (voir DECISIONS).
import { Button, PageHeader, useToast } from '@app/design-system';
import { Plus } from 'lucide-react';
import { JobList } from '../app/jobs/JobList';
import { useJobsStore, useModuleJobs } from '../stores/jobs';
import styles from './JobsPage.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;

export default function JobsPage() {
  const toast = useToast();
  const jobs = useModuleJobs('test');
  const createTestJob = useJobsStore((state) => state.createTestJob);

  const create = (options: Parameters<typeof createTestJob>[0]) => () => {
    createTestJob(options).catch((error: unknown) =>
      toast.show({ title: 'Création impossible', message: String(error), tone: 'danger' }),
    );
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Tâches de test"
        description="Compteur factice (processus réel qui compte jusqu’à 100) pour vérifier la file : pause, reprise, annulation, priorités, reprise après arrêt brutal. Deux tâches au plus en même temps."
      />
      <div className={styles.toolbar}>
        <Button
          variant="primary"
          icon={<Plus {...ICON} />}
          onClick={create({ durationMs: 10_000 })}
        >
          Compteur 10 s
        </Button>
        <Button icon={<Plus {...ICON} />} onClick={create({ durationMs: 30_000 })}>
          Compteur 30 s
        </Button>
        <Button
          icon={<Plus {...ICON} />}
          onClick={create({ durationMs: 10_000, priority: 'high' })}
        >
          Compteur prioritaire
        </Button>
        <Button icon={<Plus {...ICON} />} onClick={create({ durationMs: 5_000, failAt: 40 })}>
          Compteur qui échoue à 40 %
        </Button>
      </div>
      <div className={styles.list}>
        <JobList jobs={jobs} />
      </div>
    </div>
  );
}
