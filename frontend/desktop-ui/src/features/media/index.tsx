import {
  Button,
  Dialog,
  EmptyState,
  Input,
  PageHeader,
  ProgressBar,
  useToast,
} from '@app/design-system';
import type { Job, MediaAnalysis } from '@app/shared';
import { parseMediaUrl } from '@app/shared/media-values';
import { KeyRound, Link2, Music, Search, Video } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke, IpcRequestError } from '../../api/bridge';
import { BinaryGate } from '../../app/binaries/BinaryGate';
import pageStyles from '../../app/page.module.css';
import { DeleteDialog } from '../../app/transfers/DeleteDialog';
import transferStyles from '../../app/transfers/transfers.module.css';
import { HoldBanner } from '../../app/transfers/HoldBanner';
import { TransferView } from '../../app/transfers/TransferView';
import { useBinaries } from '../../stores/binaries';
import { useIncoming } from '../../stores/incoming';
import { useJobsStore, useModuleJobs } from '../../stores/jobs';
import { useSettings } from '../../stores/settings';
import styles from './media.module.css';
import { BrowserSessionDialog } from './BrowserSessionDialog';
import { PlaylistDialog } from './PlaylistDialog';
import { VideoDialog, type MediaTab } from './VideoDialog';

const ICON = { size: 16, strokeWidth: 1.75 } as const;
const TOOLS = ['yt-dlp', 'ffmpeg'] as const;
/** Échecs dus à un site qui exige une session (voir core/media/errors.ts). */
const SESSION_CODES = new Set(['BOT_CHECK', 'PRIVATE', 'COOKIES']);

const iconFor = (job: Job) =>
  (job.input as { choice?: { kind?: string } } | undefined)?.choice?.kind === 'audio'
    ? Music
    : Video;

/**
 * Module Médias (§7.2) : un lien est analysé par yt-dlp, l'utilisateur choisit la qualité
 * (taille affichée) ou les éléments d'une playlist, puis chaque vidéo devient une tâche.
 */
export default function MediaPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const jobs = useModuleJobs('media');
  const noticeSeen = useSettings((state) => state.settings.mediaNoticeSeen);
  const updateSettings = useSettings((state) => state.update);
  const states = useBinaries((state) => state.states);
  const ready = TOOLS.every((name) => {
    const status = states[name]?.status;
    return status === 'ready' || status === 'update-available';
  });

  const [text, setText] = useState('');
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  // Erreur de la dernière analyse : reste affichée sous le champ jusqu'à la modification du lien.
  const [failure, setFailure] = useState<{ message: string; code?: string } | null>(null);
  const [choosingSession, setChoosingSession] = useState(false);
  const sessionBrowser = useSettings((state) => state.settings.mediaCookiesBrowser);
  const retry = useJobsStore((state) => state.retry);
  const blocked = useMemo(
    () => jobs.filter((job) => job.status === 'failed' && SESSION_CODES.has(job.error?.code ?? '')),
    [jobs],
  );
  const [result, setResult] = useState<{ analysis: MediaAnalysis; tab: MediaTab } | null>(null);
  const [deleting, setDeleting] = useState<Job | null>(null);
  const [systemDefault, setSystemDefault] = useState('');
  const canceled = useRef(false);
  const lastTab = useRef<MediaTab>('video');
  const inputRef = useRef<HTMLInputElement>(null);
  // Referer du dernier lien reçu de l'extension (lien d'un cadre), valable pour ce lien seul.
  const incomingReferer = useRef<{ url: string; referer: string } | null>(null);
  const onDelete = useCallback((job: Job) => setDeleting(job), []);

  useEffect(() => {
    invoke('downloads:default-dir')
      .then(({ path }) => setSystemDefault(path))
      .catch(() => undefined);
  }, []);

  const url = parseMediaUrl(text);
  const urlError = text.trim() && !url ? t('media.urlInvalid') : undefined;

  /** Analyse du lien saisi, ou de `target` (lien reçu de l'extension). */
  const analyze = (tab: MediaTab, target: string | null | undefined = url) => {
    if (!target || !ready || analyzing) return;
    canceled.current = false;
    lastTab.current = tab;
    setFailure(null);
    setAnalyzing(target);
    const referer =
      incomingReferer.current?.url === target ? incomingReferer.current.referer : undefined;
    invoke('media:analyze', { url: target, ...(referer ? { referer } : {}) })
      .then((analysis) => setResult({ analysis, tab }))
      .catch((error: unknown) => {
        if (canceled.current) return;
        setFailure(
          error instanceof IpcRequestError
            ? { message: error.message, code: error.code }
            : { message: t('media.analyzeError') },
        );
      })
      .finally(() => setAnalyzing(null));
  };

  // Lien envoyé par l'extension (§12) : champ rempli et analyse lancée dès que les outils sont
  // prêts ; la boîte de choix de qualité s'ouvre comme pour un lien collé.
  const incoming = useIncoming((store) => store.link);
  const takeIncoming = useIncoming((store) => store.take);
  useEffect(() => {
    if (incoming?.target !== 'media' || analyzing) return;
    const link = takeIncoming('media');
    if (!link) return;
    // Événement extérieur (lien reçu de l'extension), traité une seule fois : l'effet est le
    // point de synchronisation voulu.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(link.url);
    setResult(null);
    const target = parseMediaUrl(link.url);
    incomingReferer.current =
      target && link.referer ? { url: target, referer: link.referer } : null;
    if (ready) analyze('video', target);
    // `analyze` change à chaque rendu ; seule l'arrivée d'un lien déclenche l'analyse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming, ready, analyzing]);

  const cancelAnalysis = () => {
    if (!analyzing) return;
    canceled.current = true;
    void invoke('media:cancel-analysis', { url: analyzing }).catch(() => undefined);
  };

  const closeResult = () => {
    setResult(null);
    setText('');
  };

  return (
    <div className={transferStyles.page}>
      <PageHeader
        title={t('modules.media.label')}
        description={t('modules.media.description')}
        actions={<BinaryGate names={TOOLS} />}
      />

      <form
        className={styles.analyzeBar}
        onSubmit={(event) => {
          event.preventDefault();
          analyze('video');
        }}
      >
        <div className={styles.urlField}>
          <Input
            ref={inputRef}
            label={t('media.urlLabel')}
            placeholder={t('media.urlPlaceholder')}
            value={text}
            error={urlError ?? failure?.message}
            spellCheck={false}
            disabled={analyzing !== null}
            onChange={(event) => {
              setText(event.target.value);
              setFailure(null);
            }}
          />
        </div>
        {analyzing ? (
          <div className={styles.analyzing}>
            <ProgressBar label={t('media.analyzing')} />
            <span className={transferStyles.muted}>{t('media.analyzing')}</span>
            <Button onClick={cancelAnalysis}>{t('media.cancel')}</Button>
          </div>
        ) : (
          <div className={styles.analyzeButtons}>
            <Button
              type="submit"
              variant="primary"
              icon={<Search {...ICON} />}
              disabled={!url || !ready}
            >
              {t('media.analyze')}
            </Button>
            <Button
              icon={<Music {...ICON} />}
              disabled={!url || !ready}
              onClick={() => analyze('audio')}
            >
              {t('media.audioOnly')}
            </Button>
          </div>
        )}
      </form>
      {failure?.code === 'AUTH_REQUIRED' && !analyzing ? (
        <div className={styles.sessionAction}>
          <Button icon={<KeyRound {...ICON} />} onClick={() => setChoosingSession(true)}>
            {t(sessionBrowser ? 'media.session.change' : 'media.session.use')}
          </Button>
        </div>
      ) : null}

      {jobs.length === 0 ? (
        <div className={pageStyles.content}>
          <EmptyState
            title={t('media.emptyTitle')}
            description={t('media.emptyDescription')}
            action={
              <Button icon={<Link2 {...ICON} />} onClick={() => inputRef.current?.focus()}>
                {t('media.pasteLink')}
              </Button>
            }
          />
        </div>
      ) : (
        <div className={transferStyles.body}>
          {blocked.length > 0 ? (
            <div className={styles.banner} role="status">
              <div className={styles.bannerText}>
                <strong>{t('media.session.banner', { count: blocked.length })}</strong>
                <span className={transferStyles.muted}>{t('media.session.bannerHint')}</span>
              </div>
              <Button icon={<KeyRound {...ICON} />} onClick={() => setChoosingSession(true)}>
                {t(sessionBrowser ? 'media.session.change' : 'media.session.use')}
              </Button>
            </div>
          ) : null}
          <HoldBanner />
          <TransferView
            label={t('modules.media.label')}
            jobs={jobs}
            iconFor={iconFor}
            onDelete={onDelete}
            later
          />
        </div>
      )}

      {result?.analysis.kind === 'video' ? (
        <VideoDialog
          analysis={result.analysis}
          initialTab={result.tab}
          systemDefault={systemDefault}
          onClose={closeResult}
        />
      ) : null}
      {result?.analysis.kind === 'playlist' ? (
        <PlaylistDialog
          analysis={result.analysis}
          initialTab={result.tab}
          systemDefault={systemDefault}
          onClose={closeResult}
        />
      ) : null}
      {choosingSession ? (
        <BrowserSessionDialog
          onClose={() => setChoosingSession(false)}
          onChosen={() => {
            setChoosingSession(false);
            // Relance de ce qui était bloqué : analyse en échec et téléchargements en échec.
            if (failure?.code === 'AUTH_REQUIRED') analyze(lastTab.current);
            for (const job of blocked) void retry(job.id).catch(() => undefined);
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteDialog key={deleting.id} job={deleting} onClose={() => setDeleting(null)} />
      ) : null}
      {/* Droits d'auteur (§7.2) : affiché une seule fois, à la première ouverture du module. */}
      {noticeSeen ? null : (
        <Dialog
          open
          onClose={() => void updateSettings({ mediaNoticeSeen: true })}
          title={t('media.notice.title')}
          closeLabel={t('common.close')}
          footer={
            <Button
              variant="primary"
              onClick={() =>
                updateSettings({ mediaNoticeSeen: true }).catch(() =>
                  toast.show({ title: t('settings.saveError'), tone: 'danger' }),
                )
              }
            >
              {t('media.notice.confirm')}
            </Button>
          }
        >
          <p className={styles.notice}>{t('media.notice.body')}</p>
        </Dialog>
      )}
    </div>
  );
}
