import type { LegalSection } from '../content/fr';
import { format, type Lang } from '../lib/i18n';
import styles from './site.module.css';

/** Texte juridique : titre, date de mise à jour, introduction et sections. */
export function Legal({
  lang,
  title,
  updated,
  intro,
  sections,
}: {
  lang: Lang;
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}) {
  return (
    <article className={`${styles.section} ${styles.prose}`}>
      <h1 className={styles.pageTitle}>{title}</h1>
      <p>{updated}</p>
      <p className={styles.lead}>{format(intro, lang)}</p>
      {sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{format(paragraph, lang)}</p>
          ))}
        </section>
      ))}
    </article>
  );
}
