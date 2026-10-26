// Outils communs des îlots : données de la page, création d'éléments, gabarits de texte.
import { ISLAND_DATA_ID } from '../lib/islands';

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Données JSON transmises par la page (textes, classes CSS). */
export function islandData<T>(): T {
  return JSON.parse(document.getElementById(ISLAND_DATA_ID)?.textContent ?? '{}') as T;
}

/** Élément du formulaire attendu ; son absence est une erreur de la page. */
export function find<T extends Element>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`Élément absent : ${selector}`);
  return node;
}

/** Remplace `{clé}` dans un texte déjà traduit. */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

/** Crée un élément avec sa classe, ses attributs et ses enfants (texte échappé par le DOM). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: { className?: string; attrs?: Record<string, string> } = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  for (const [name, value] of Object.entries(options.attrs ?? {})) node.setAttribute(name, value);
  node.append(...children);
  return node;
}
