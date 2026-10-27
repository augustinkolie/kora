import { z } from 'zod';
import { licenseStateSchema } from '../api.ts';
import { extensionStateSchema, incomingLinkSchema } from '../extension.ts';
import { addConversionsInputSchema, droppedFilesSchema, mediaProbeSchema } from '../converter.ts';
import { binaryNameSchema, binaryStateSchema, binaryStatesSchema } from '../binaries.ts';
import {
  absolutePathSchema,
  addDownloadsInputSchema,
  refererSchema,
  torrentInspectionSchema,
} from '../downloads.ts';
import {
  jobModuleSchema,
  jobPrioritySchema,
  jobProgressBatchSchema,
  jobSchema,
  jobStatusChangeSchema,
} from '../jobs.ts';
import { dataSaverStateSchema, networkStateSchema } from '../datasaver.ts';
import { addMediaInputSchema, mediaAnalysisSchema, mediaUrlSchema } from '../media.ts';
import { cookieBrowsers } from '../media-values.ts';
import { settingsPatchSchema, settingsSchema } from '../settings.ts';
import { addTrimInputSchema, trimmerMediaSchema } from '../trimmer.ts';

const jobIdInput = z.object({ jobId: z.string().min(1).max(64) }).strict();

const magnetUri = z
  .string()
  .max(4096)
  .regex(/^magnet:\?/i, 'Lien magnet attendu')
  .refine(
    (value) => /[?&]xt=urn:btih:[a-z0-9]{32,40}/i.test(value),
    'Lien magnet sans identifiant',
  );

/**
 * Contrat IPC unique (§4.2). Chaque canal déclare son entrée et sa sortie ;
 * le routeur du backend valide les deux, le client du frontend en déduit ses types.
 */
export const ipcContract = {
  'app:info': {
    input: z.undefined(),
    output: z.object({
      productName: z.string(),
      version: z.string(),
      platform: z.string(),
      arch: z.string(),
      /** Mode PC modeste effectif (détection matérielle ou choix de l'utilisateur). */
      modestMode: z.boolean(),
      /** Résultat brut de la détection matérielle (§8). */
      modestHardware: z.boolean(),
    }),
  },
  'settings:get': {
    input: z.undefined(),
    output: settingsSchema,
  },
  'settings:set': {
    input: settingsPatchSchema,
    output: settingsSchema,
  },
  'window:minimize': { input: z.undefined(), output: z.undefined() },
  'window:toggle-maximize': { input: z.undefined(), output: z.undefined() },
  'window:close': { input: z.undefined(), output: z.undefined() },
  'window:get-state': {
    input: z.undefined(),
    output: z.object({ maximized: z.boolean() }),
  },
  /** État de chaque binaire externe (§5.3). */
  'binaries:status': {
    input: z.undefined(),
    output: binaryStatesSchema,
  },
  /** Démarre (ou reprend) l'installation ; la progression arrive par `binaries:state`. */
  'binaries:install': {
    input: z.object({ name: binaryNameSchema }).strict(),
    output: z.undefined(),
  },
  'binaries:cancel': {
    input: z.object({ name: binaryNameSchema }).strict(),
    output: z.undefined(),
  },
  /** Tâches (§6), éventuellement d'un seul module, de la plus ancienne à la plus récente. */
  'jobs:list': {
    input: z.object({ module: jobModuleSchema.optional() }).strict().optional(),
    output: z.array(jobSchema),
  },
  'jobs:pause': { input: jobIdInput, output: z.undefined() },
  'jobs:resume': { input: jobIdInput, output: z.undefined() },
  'jobs:cancel': { input: jobIdInput, output: z.undefined() },
  /** Relance une tâche en échec ou annulée. */
  'jobs:retry': { input: jobIdInput, output: z.undefined() },
  /** « Plus tard » (heures creuses) ou « Maintenant » pour une tâche réseau (§7.8). */
  'jobs:set-later': {
    input: z.object({ jobId: z.string().min(1).max(64), later: z.boolean() }).strict(),
    output: z.undefined(),
  },
  /** Retire de la liste une tâche terminée, en échec ou annulée. */
  'jobs:remove': { input: jobIdInput, output: z.undefined() },
  /** Ouvre le fichier produit par une tâche terminée (téléchargement, média…). */
  'jobs:open-file': { input: jobIdInput, output: z.undefined() },
  /** Montre le fichier dans son dossier, ou ouvre le dossier de destination. */
  'jobs:open-folder': { input: jobIdInput, output: z.undefined() },
  /** Copie le lien d'origine dans le presse-papiers du système. */
  'jobs:copy-link': { input: jobIdInput, output: z.undefined() },
  /** Retire la tâche (annulée si elle est en cours) ; fichier mis à la corbeille si demandé. */
  'jobs:delete': {
    input: z.object({ jobId: z.string().min(1).max(64), deleteFile: z.boolean() }).strict(),
    output: z.undefined(),
  },
  /** Ajoute un ou plusieurs liens (un téléchargement par lien, §7.1). */
  'downloads:add': {
    input: addDownloadsInputSchema,
    output: z.object({ jobIds: z.array(z.string()) }),
  },
  /** Dossier proposé par défaut : réglage, sinon dossier Téléchargements du système. */
  'downloads:default-dir': { input: z.undefined(), output: z.object({ path: z.string() }) },
  /** Sélecteur de dossier du système ; `null` si l'utilisateur annule. */
  'downloads:pick-directory': {
    input: z.object({ defaultPath: absolutePathSchema.optional() }).strict().optional(),
    output: z.object({ path: z.string().nullable() }),
  },
  /** Sélecteur de fichier `.torrent`, puis lecture de son contenu ; `null` si annulé. */
  'downloads:pick-torrent': { input: z.undefined(), output: torrentInspectionSchema.nullable() },
  /** Récupère les métadonnées d'un lien magnet (jusqu'à 2 min) pour choisir les fichiers. */
  'downloads:inspect-magnet': {
    input: z.object({ uri: magnetUri }).strict(),
    output: torrentInspectionSchema,
  },
  'downloads:cancel-inspection': {
    input: z.object({ uri: magnetUri }).strict(),
    output: z.undefined(),
  },
  /** Démarre un torrent inspecté avec les fichiers choisis. */
  'downloads:add-torrent': {
    input: z
      .object({
        inspectionId: z.string().min(1).max(128),
        dir: absolutePathSchema,
        selectFiles: z.array(z.number().int().positive()).min(1),
      })
      .strict(),
    output: z.object({ jobId: z.string() }),
  },
  /** Analyse un lien avec yt-dlp (§7.2) : qualités et tailles, ou éléments d'une playlist. */
  'media:analyze': {
    input: z.object({ url: mediaUrlSchema, referer: refererSchema.optional() }).strict(),
    output: mediaAnalysisSchema,
  },
  'media:cancel-analysis': {
    input: z.object({ url: mediaUrlSchema }).strict(),
    output: z.undefined(),
  },
  /** Navigateurs installés dont la session peut servir aux sites qui l'exigent. */
  'media:browsers': {
    input: z.undefined(),
    output: z.object({ browsers: z.array(z.enum(cookieBrowsers)) }),
  },
  /** Une tâche par vidéo (élément coché d'une playlist), avec la qualité choisie. */
  'media:add': {
    input: addMediaInputSchema,
    output: z.object({ jobIds: z.array(z.string()) }),
  },
  /**
   * Sélecteur de fichiers audio / vidéo du système (Conversion, Découpage) ; les fichiers choisis
   * sont accordés pour la session.
   */
  'files:pick-media': {
    input: z.object({ multiple: z.boolean() }).strict(),
    output: z.object({ paths: z.array(z.string()) }),
  },
  /** Lit chaque fichier avec `ffprobe` (durée, vidéo, audio) ; fichiers accordés uniquement. */
  'converter:inspect': {
    input: z.object({ paths: z.array(z.string().min(1).max(1024)).min(1).max(200) }).strict(),
    output: z.array(mediaProbeSchema),
  },
  /** Une tâche de conversion par fichier, avec le format et la qualité choisis. */
  'converter:add': {
    input: addConversionsInputSchema,
    output: z.object({ jobIds: z.array(z.string()) }),
  },
  /** Économie de données : consommation, budget, suspension, réseau, 30 derniers jours. */
  'datasaver:state': { input: z.undefined(), output: dataSaverStateSchema },
  /** Budget atteint : « Continuer quand même » pour la période en cours. */
  'datasaver:continue': { input: z.undefined(), output: dataSaverStateSchema },
  /** État de la licence (offre, revalidation, compteur mensuel). */
  // Intégration navigateurs (§12)
  'extension:state': { input: z.undefined(), output: extensionStateSchema },
  /** Nouveau code d'association : l'ancien cesse de fonctionner. */
  'extension:new-code': { input: z.undefined(), output: extensionStateSchema },
  /** Dossier de l'extension construite, ouvert dans l'explorateur du système. */
  'extension:open-folder': {
    input: z.object({ browser: z.enum(['chromium', 'firefox']) }),
    output: z.undefined(),
  },
  /** Lien reçu avant que l'interface soit prête (lu une fois au démarrage). */
  'extension:take-pending': { input: z.undefined(), output: incomingLinkSchema.nullable() },
  'license:state': { input: z.undefined(), output: licenseStateSchema },
  /** Active une clé sur cet appareil (jeton signé enregistré, chiffré). */
  'license:activate': {
    input: z.object({ key: z.string().min(4).max(64) }).strict(),
    output: licenseStateSchema,
  },
  /** Libère cet appareil (transfert vers un autre, une fois par 30 jours). */
  'license:deactivate': { input: z.undefined(), output: licenseStateSchema },
  /** Commande PRO : la page de paiement CinetPay s'ouvre dans le navigateur. */
  'license:checkout': {
    input: z.object({ email: z.email().max(254) }).strict(),
    output: z.undefined(),
  },
  /** Clé perdue : code à 6 chiffres envoyé par e-mail. */
  'license:recover-request': {
    input: z.object({ email: z.email().max(254) }).strict(),
    output: z.undefined(),
  },
  /** Bon code : nouvelle clé, activée aussitôt sur cet appareil. */
  'license:recover-verify': {
    input: z.object({ email: z.email().max(254), code: z.string().regex(/^\d{6}$/) }).strict(),
    output: z.object({ key: z.string(), state: licenseStateSchema }),
  },
  /** Ouvre un fichier accordé dans le module Découpage : description et adresse de lecture. */
  'trimmer:open': {
    input: z.object({ path: z.string().min(1).max(1024) }).strict(),
    output: trimmerMediaSchema,
  },
  /** Miniatures de la timeline (générées une fois, en cache) : adresses de lecture. */
  'trimmer:thumbnails': {
    input: z.object({ path: z.string().min(1).max(1024) }).strict(),
    output: z.object({
      /** Position (secondes) et adresse de chaque miniature. */
      thumbnails: z.array(z.object({ time: z.number().nonnegative(), url: z.string() })),
    }),
  },
  /** Forme d'onde : pics entre 0 et 1, répartis sur toute la durée (en cache). */
  'trimmer:waveform': {
    input: z.object({ path: z.string().min(1).max(1024) }).strict(),
    output: z.object({ peaks: z.array(z.number().min(0).max(1)) }),
  },
  /** Exporte l'extrait (tâche de la file). */
  'trimmer:add': {
    input: addTrimInputSchema,
    output: z.object({ jobId: z.string() }),
  },
  /**
   * Tâche factice (processus qui compte jusqu'à 100) pour vérifier la file : développement et
   * tests uniquement, refusée par l'application empaquetée.
   */
  'dev:create-test-job': {
    input: z
      .object({
        durationMs: z.number().int().min(500).max(120_000).default(10_000),
        priority: jobPrioritySchema.default('normal'),
        /** Échoue volontairement à ce pourcentage (test des erreurs). */
        failAt: z.number().int().min(1).max(99).optional(),
      })
      .strict(),
    output: jobSchema,
  },
} as const;

export type IpcContract = typeof ipcContract;
export type IpcChannel = keyof IpcContract;
export type IpcInput<C extends IpcChannel> = z.input<IpcContract[C]['input']>;
export type IpcOutput<C extends IpcChannel> = z.output<IpcContract[C]['output']>;
/** Arguments d'appel : aucun pour un canal sans entrée, facultatif si l'entrée l'est. */
export type IpcArgs<C extends IpcChannel> = [IpcInput<C>] extends [undefined]
  ? []
  : undefined extends IpcInput<C>
    ? [input?: IpcInput<C>]
    : [input: IpcInput<C>];

/** Événements backend → frontend. */
export const ipcEvents = {
  'jobs:progress': jobProgressBatchSchema,
  'jobs:status': jobStatusChangeSchema,
  'jobs:removed': z.object({ jobId: z.string() }),
  'network:state': z.object({ state: networkStateSchema }),
  'settings:changed': settingsSchema,
  'window:state': z.object({ maximized: z.boolean() }),
  'binaries:state': z.object({ name: binaryNameSchema, state: binaryStateSchema }),
  /** Fichiers déposés sur une zone `data-drop-target` (chemins vérifiés et accordés). */
  'files:dropped': droppedFilesSchema,
  /** Consommation et suspensions (au plus une fois par seconde). */
  'datasaver:usage': dataSaverStateSchema,
  /** Budget à 80 % (une fois par période) : notification dans l'interface. */
  'datasaver:alert': z.object({ used: z.number(), bytes: z.number() }),
  /** Licence activée, revalidée, désactivée ou passée au Gratuit (tolérance dépassée). */
  'license:state': licenseStateSchema,
  /** Lien envoyé par l'extension : l'interface ouvre le module concerné. */
  'extension:incoming': incomingLinkSchema,
  /** Pont démarré, code renouvelé ou extension vue. */
  'extension:state': extensionStateSchema,
} as const;

export type IpcEventName = keyof typeof ipcEvents;
export type IpcEventPayload<E extends IpcEventName> = z.output<(typeof ipcEvents)[E]>;

export const ipcErrorCodes = [
  'VALIDATION',
  'NOT_FOUND',
  'BINARY_MISSING',
  'NETWORK',
  'DISK_FULL',
  'PERMISSION',
  'LICENSE_REQUIRED',
  'LIMIT_REACHED',
  /** Le site exige une session (vérification « robot », vidéo réservée). */
  'AUTH_REQUIRED',
  'INTERNAL',
] as const;
export type IpcErrorCode = (typeof ipcErrorCodes)[number];

export interface IpcError {
  code: IpcErrorCode;
  message: string;
}

/** Enveloppe de réponse : jamais d'exception brute vers le frontend. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError };

export function isIpcChannel(value: unknown): value is IpcChannel {
  return typeof value === 'string' && Object.hasOwn(ipcContract, value);
}

export function isIpcEventName(value: unknown): value is IpcEventName {
  return typeof value === 'string' && Object.hasOwn(ipcEvents, value);
}

/**
 * API exposée par le preload sous `window.bridge` : rien d'autre n'est accessible au frontend.
 */
export interface Bridge {
  invoke<C extends IpcChannel>(channel: C, ...input: IpcArgs<C>): Promise<IpcResult<IpcOutput<C>>>;
  on<E extends IpcEventName>(event: E, listener: (payload: IpcEventPayload<E>) => void): () => void;
}
