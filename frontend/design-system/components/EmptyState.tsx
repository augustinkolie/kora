import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';
import { Pattern } from './Pattern';

export interface EmptyStateProps {
  title: string;
  description: string;
  /** Action principale : un écran vide propose toujours quelque chose à faire (§9.4). */
  action: ReactNode;
  /** Niveau du titre selon la page qui l'accueille. */
  headingLevel?: 2 | 3;
}

export function EmptyState({ title, description, action, headingLevel = 2 }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className={styles.empty}>
      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.cloth}>
          <Pattern scale={2} />
        </div>
        <div className={styles.sun} />
      </div>
      <Heading className={styles.title}>{title}</Heading>
      <p className={styles.description}>{description}</p>
      <div className={styles.action}>{action}</div>
    </section>
  );
}
