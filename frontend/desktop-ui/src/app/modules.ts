import {
  Download,
  FileAudio,
  FolderSearch,
  Gauge,
  HelpCircle,
  KeyRound,
  Mic,
  RefreshCw,
  Scissors,
  Settings,
  Share2,
  type LucideIcon,
} from 'lucide-react';
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export type ModuleId =
  | 'downloads'
  | 'media'
  | 'converter'
  | 'trimmer'
  | 'transcription'
  | 'files'
  | 'share'
  | 'datasaver'
  | 'license'
  | 'settings'
  | 'help';

export type NavGroup = 'download' | 'tools' | 'device' | 'app';

export interface ModuleDefinition {
  id: ModuleId;
  group: NavGroup;
  icon: LucideIcon;
  /** Page chargée à la demande (`React.lazy`, §14). */
  page: LazyExoticComponent<ComponentType>;
}

/** Ordre et groupes du rail de navigation (§9.4). */
export const modules: readonly ModuleDefinition[] = [
  {
    id: 'downloads',
    group: 'download',
    icon: Download,
    page: lazy(() => import('../features/downloads')),
  },
  {
    id: 'media',
    group: 'download',
    icon: FileAudio,
    page: lazy(() => import('../features/media')),
  },
  {
    id: 'converter',
    group: 'tools',
    icon: RefreshCw,
    page: lazy(() => import('../features/converter')),
  },
  {
    id: 'trimmer',
    group: 'tools',
    icon: Scissors,
    page: lazy(() => import('../features/trimmer')),
  },
  {
    id: 'transcription',
    group: 'tools',
    icon: Mic,
    page: lazy(() => import('../features/transcription')),
  },
  {
    id: 'files',
    group: 'device',
    icon: FolderSearch,
    page: lazy(() => import('../features/files')),
  },
  { id: 'share', group: 'device', icon: Share2, page: lazy(() => import('../features/share')) },
  { id: 'datasaver', group: 'app', icon: Gauge, page: lazy(() => import('../features/datasaver')) },
  { id: 'license', group: 'app', icon: KeyRound, page: lazy(() => import('../features/license')) },
  {
    id: 'settings',
    group: 'app',
    icon: Settings,
    page: lazy(() => import('../features/settings')),
  },
  { id: 'help', group: 'app', icon: HelpCircle, page: lazy(() => import('../features/help')) },
];

export const navGroups: readonly NavGroup[] = ['download', 'tools', 'device', 'app'];

export const DEFAULT_MODULE: ModuleId = 'downloads';
