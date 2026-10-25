import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * Outils de développement : serveur Vite, ou build de test (`vite build --mode e2e`) utilisé
 * par les tests de bout en bout. Constante remplacée à la compilation : dans le build publié,
 * ces pages et leur code sont absents.
 */
export const DEV_TOOLS = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

export interface DevPage {
  path: string;
  /** Libellé dans la palette de commandes (page interne, non traduite). */
  label: string;
  page: LazyExoticComponent<ComponentType>;
}

export const devPages: readonly DevPage[] = DEV_TOOLS
  ? [
      {
        path: '/dev/components',
        label: 'Démo : composants',
        page: lazy(() => import('./ComponentsPage')),
      },
      { path: '/dev/jobs', label: 'Démo : tâches de test', page: lazy(() => import('./JobsPage')) },
    ]
  : [];
