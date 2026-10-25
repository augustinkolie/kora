// Page interne de démonstration (/dev/components), chargée uniquement en développement.
// Textes de démonstration en dur autorisés ici (voir DECISIONS) : cette page n'est jamais construite.
import {
  Badge,
  Button,
  Checkbox,
  CommandPalette,
  Dialog,
  DropZone,
  EmptyState,
  IconButton,
  Input,
  Kbd,
  PageHeader,
  Pattern,
  ProgressBar,
  RadioGroup,
  Select,
  Switch,
  Tabs,
  Textarea,
  Tooltip,
  useToast,
  VirtualTable,
  type CommandItem,
} from '@app/design-system';
import { Download, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { BinaryCard } from '../app/binaries/BinaryCard';
import { NavRail } from '../app/layout/NavRail';
import { StatusBar } from '../app/layout/StatusBar';
import { TitleBar } from '../app/layout/TitleBar';
import { formatBytes, formatSpeed } from '../lib/format';
import styles from './ComponentsPage.module.css';

const ICON = { size: 16, strokeWidth: 1.75 } as const;
const noop = () => {};

function Demo({ name, wide, children }: { name: string; wide?: boolean; children: ReactNode }) {
  return (
    <section
      className={`${styles.demo} ${wide ? styles.wide : ''}`}
      aria-labelledby={`demo-${name}`}
    >
      <h2 id={`demo-${name}`} className={styles.demoTitle}>
        {name}
      </h2>
      <div className={styles.demoBody}>{children}</div>
    </section>
  );
}

interface DemoRow {
  id: string;
  name: string;
  size: number;
  speed: number;
  ratio: number;
}

export default function ComponentsPage() {
  const toast = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tab, setTab] = useState<'active' | 'queued' | 'done'>('active');
  const [metered, setMetered] = useState(true);
  const [quality, setQuality] = useState('720');
  const [files, setFiles] = useState<string[]>([]);

  const rows = useMemo<DemoRow[]>(
    () =>
      Array.from({ length: 1000 }, (_, index) => ({
        id: String(index),
        name: `fichier-${String(index + 1).padStart(4, '0')}.mp4`,
        size: ((index * 7919) % 2000) * 1024 * 1024,
        speed: ((index * 104729) % 3000) * 1024,
        ratio: (index % 100) / 100,
      })),
    [],
  );

  const commands: CommandItem[] = [
    {
      id: 'a',
      label: 'Téléchargements',
      group: 'Aller à',
      onSelect: () => toast.show({ title: 'Téléchargements' }),
    },
    {
      id: 'b',
      label: 'Réglages',
      group: 'Aller à',
      onSelect: () => toast.show({ title: 'Réglages' }),
    },
    {
      id: 'c',
      label: 'Passer au thème clair',
      group: 'Actions',
      onSelect: () => toast.show({ title: 'Thème' }),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Composants"
        description="Démonstration interne du design system (développement uniquement)."
        actions={
          <Button variant="primary" icon={<Plus {...ICON} />}>
            Action principale
          </Button>
        }
      />
      <div className={styles.grid}>
        <Demo name="Button">
          <div className={styles.row}>
            <Button variant="primary" icon={<Download {...ICON} />}>
              Télécharger
            </Button>
            <Button>Secondaire</Button>
            <Button variant="ghost">Discret</Button>
            <Button variant="danger" icon={<Trash2 {...ICON} />}>
              Supprimer
            </Button>
            <Button disabled>Désactivé</Button>
          </div>
          <div className={styles.row}>
            <Button size="sm" variant="primary">
              Petit
            </Button>
            <Button size="sm">Petit secondaire</Button>
          </div>
        </Demo>

        <Demo name="IconButton + Tooltip">
          <div className={styles.row}>
            <Tooltip content="Reprendre">
              <IconButton label="Reprendre" icon={<Play {...ICON} />} />
            </Tooltip>
            <Tooltip content="Mettre en pause" placement="bottom">
              <IconButton label="Mettre en pause" icon={<Pause {...ICON} />} />
            </Tooltip>
            <IconButton size="sm" label="Supprimer" icon={<Trash2 {...ICON} />} />
          </div>
        </Demo>

        <Demo name="Input / Textarea / Select">
          <Input
            label="Dossier"
            placeholder="D:\Téléchargements"
            hint="Les 5 derniers dossiers sont mémorisés."
          />
          <Input label="Nom du fichier" defaultValue="video?.mp4" error="Caractère interdit : ?" />
          <Textarea label="Liens" placeholder="Un lien par ligne" />
          <Select
            label="Qualité"
            options={[
              { value: 'high', label: 'Élevée' },
              { value: 'medium', label: 'Moyenne' },
              { value: 'light', label: 'Légère (WhatsApp)' },
            ]}
          />
        </Demo>

        <Demo name="Checkbox / Switch">
          <Checkbox label="Tout sélectionner" description="10 éléments, 1,2 Go" />
          <Checkbox label="Désactivée" disabled />
          <Switch
            label="Connexion mesurée"
            description="Aucune mise à jour automatique"
            checked={metered}
            onCheckedChange={setMetered}
          />
        </Demo>

        <Demo name="RadioGroup">
          <RadioGroup
            label="Qualité"
            value={quality}
            onValueChange={setQuality}
            options={[
              { value: '1080', label: '1080p', detail: 'MP4 · ≈ 412 Mo' },
              { value: '720', label: '720p', detail: 'MP4 · ≈ 198 Mo' },
              { value: '360', label: '360p', detail: 'MP4 · ≈ 61 Mo' },
              { value: '144', label: '144p', detail: 'Taille inconnue', disabled: true },
            ]}
          />
        </Demo>

        <Demo name="Tabs">
          <Tabs
            label="Filtres"
            value={tab}
            onValueChange={setTab}
            items={[
              { id: 'active', label: 'En cours', count: 3 },
              { id: 'queued', label: 'En attente', count: 12 },
              { id: 'done', label: 'Terminés', count: 248 },
            ]}
          >
            <p>Onglet actif : {tab}</p>
          </Tabs>
        </Demo>

        <Demo name="Badge">
          <div className={styles.row}>
            <Badge tone="success" dot>
              Prêt
            </Badge>
            <Badge tone="warning">À installer — 83 Mo</Badge>
            <Badge tone="danger" dot>
              Échec
            </Badge>
            <Badge tone="info">PRO</Badge>
            <Badge tone="accent">Nouveau</Badge>
            <Badge>Neutre</Badge>
          </div>
        </Demo>

        <Demo name="ProgressBar">
          <ProgressBar label="video.mp4" value={0.42} valueText="42 %, 1,2 Mo/s" />
          <ProgressBar label="terminé" value={1} tone="success" />
          <ProgressBar label="en pause" value={0.6} tone="paused" />
          <ProgressBar label="échec" value={0.3} tone="danger" />
          <ProgressBar label="analyse" />
        </Demo>

        <Demo name="Dialog / Toast / Kbd">
          <div className={styles.row}>
            <Button onClick={() => setDialogOpen(true)}>Ouvrir une boîte de dialogue</Button>
            <Button
              onClick={() =>
                toast.show({
                  title: 'Téléchargement terminé',
                  message: 'video.mp4 — 83 Mo',
                  tone: 'success',
                })
              }
            >
              Notification
            </Button>
            <Button
              onClick={() =>
                toast.show({
                  title: 'Le disque D: est plein.',
                  message: 'Libérez de l’espace ou choisissez un autre dossier.',
                  tone: 'danger',
                  duration: null,
                })
              }
            >
              Erreur
            </Button>
            <Button onClick={() => setPaletteOpen(true)}>
              Palette <Kbd keys={['Ctrl', 'K']} />
            </Button>
          </div>
          <Dialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title="Supprimer la tâche ?"
            description="Le fichier partiel sera placé dans la corbeille."
            closeLabel="Fermer"
            footer={
              <>
                <Button onClick={() => setDialogOpen(false)}>Annuler</Button>
                <Button variant="danger" onClick={() => setDialogOpen(false)}>
                  Supprimer
                </Button>
              </>
            }
          >
            <Checkbox label="Supprimer aussi le fichier" />
          </Dialog>
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            items={commands}
            label="Palette de démonstration"
            placeholder="Rechercher…"
            emptyLabel="Aucun résultat."
          />
        </Demo>

        <Demo name="DropZone">
          <DropZone
            label="Déposez vos fichiers ici ou cliquez pour parcourir"
            hint="Vidéo ou audio, plusieurs fichiers possibles"
            onFiles={(list) => setFiles(list.map((file) => file.name))}
          />
          {files.length > 0 ? <p>{files.join(', ')}</p> : null}
        </Demo>

        <Demo name="Pattern">
          <div className={styles.patternSwatch}>
            <Pattern scale={3} />
          </div>
        </Demo>

        <Demo name="EmptyState">
          <EmptyState
            headingLevel={3}
            title="Aucun téléchargement"
            description="Collez un lien pour commencer."
            action={
              <Button variant="primary" icon={<Plus {...ICON} />}>
                Ajouter un lien
              </Button>
            }
          />
        </Demo>

        <Demo name="VirtualTable (1 000 lignes)">
          <div className={styles.tableHost}>
            <VirtualTable
              label="Tâches"
              rows={rows}
              getRowKey={(row) => row.id}
              emptyLabel="Aucune tâche."
              columns={[
                {
                  key: 'name',
                  header: 'Nom',
                  width: 'minmax(160px, 1fr)',
                  render: (row) => row.name,
                },
                {
                  key: 'size',
                  header: 'Taille',
                  width: '96px',
                  align: 'end',
                  numeric: true,
                  render: (row) => formatBytes(row.size),
                },
                {
                  key: 'speed',
                  header: 'Vitesse',
                  width: '110px',
                  align: 'end',
                  numeric: true,
                  render: (row) => formatSpeed(row.speed),
                },
                {
                  key: 'progress',
                  header: 'Progression',
                  width: '140px',
                  render: (row) => <ProgressBar label={row.name} value={row.ratio} />,
                },
              ]}
            />
          </div>
        </Demo>

        <Demo name="BinaryCard (tous les états)">
          <div className={styles.binaryStates}>
            <BinaryCard
              name="ffmpeg"
              state={{ status: 'absent', size: 170540564 }}
              onInstall={noop}
              onCancel={noop}
            />
            <BinaryCard
              name="ffmpeg"
              state={{
                status: 'downloading',
                bytesDone: 72_000_000,
                bytesTotal: 170540564,
                speed: 1_250_000,
                eta: 79,
              }}
              onInstall={noop}
              onCancel={noop}
            />
            <BinaryCard
              name="ffmpeg"
              state={{ status: 'installing' }}
              onInstall={noop}
              onCancel={noop}
            />
            <BinaryCard
              name="ffmpeg"
              state={{ status: 'ready', version: '8.1.3' }}
              onInstall={noop}
              onCancel={noop}
            />
            <BinaryCard
              name="yt-dlp"
              state={{
                status: 'update-available',
                version: '2026.08.19',
                latestVersion: '2026.10.21',
                size: 17880111,
              }}
              onInstall={noop}
              onCancel={noop}
            />
            <BinaryCard
              name="yt-dlp"
              state={{ status: 'error', code: 'checksum', message: '', size: 17880111 }}
              onInstall={noop}
              onCancel={noop}
            />
            <BinaryCard
              name="whisper"
              state={{ status: 'unsupported' }}
              onInstall={noop}
              onCancel={noop}
            />
          </div>
        </Demo>

        <Demo name="Mise en page : TitleBar, NavRail, StatusBar" wide>
          <div className={styles.layoutPreview}>
            <TitleBar />
            <div className={styles.layoutBody}>
              <NavRail />
            </div>
            <StatusBar />
          </div>
        </Demo>
      </div>
    </div>
  );
}
