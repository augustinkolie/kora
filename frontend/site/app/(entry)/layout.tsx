import type { ReactNode } from 'react';
import '../globals.css';

/** Racine du site : renvoie vers la langue du visiteur. */
export default function EntryLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
