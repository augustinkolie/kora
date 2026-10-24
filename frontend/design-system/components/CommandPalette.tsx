import { Search } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import styles from './CommandPalette.module.css';

export interface CommandItem {
  id: string;
  label: string;
  group: string;
  icon?: ReactNode;
  /** Mots supplémentaires pris en compte par la recherche. */
  keywords?: readonly string[];
  /** Texte discret à droite (raccourci, destination…). */
  hint?: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  items: readonly CommandItem[];
  /** Nom accessible de la palette. */
  label: string;
  placeholder: string;
  emptyLabel: string;
}

/** Recherche insensible à la casse et aux accents (« reglages » trouve « Réglages »). */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export function filterCommands(items: readonly CommandItem[], query: string): CommandItem[] {
  const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...items];
  return items.filter((item) => {
    const haystack = normalizeSearch([item.label, item.group, ...(item.keywords ?? [])].join(' '));
    return terms.every((term) => haystack.includes(term));
  });
}

/**
 * Palette de commandes (motif ARIA combobox + listbox) : flèches, Entrée, Échap.
 */
export function CommandPalette({
  open,
  onClose,
  items,
  label,
  placeholder,
  emptyLabel,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const results = useMemo(() => filterCommands(items, query), [items, query]);
  const active = results[Math.min(activeIndex, results.length - 1)];
  const optionId = (item: CommandItem) => `${listId}-${item.id}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setQuery('');
      setActiveIndex(0);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!active) return;
    document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
    // optionId est stable pour un même listId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const select = (item: CommandItem) => {
    onClose();
    item.onSelect();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    const current = Math.min(activeIndex, results.length - 1);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current - 1 + results.length) % results.length);
    } else if (event.key === 'Enter' && active) {
      event.preventDefault();
      select(active);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.palette}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open ? (
        <>
          <div className={styles.searchRow}>
            <Search size={18} strokeWidth={1.75} aria-hidden="true" />
            <input
              className={styles.search}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={active ? optionId(active) : undefined}
              aria-autocomplete="list"
              aria-label={label}
              placeholder={placeholder}
              value={query}
              autoFocus
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          {results.length === 0 ? (
            <p className={styles.empty}>{emptyLabel}</p>
          ) : (
            <ul id={listId} role="listbox" aria-label={label} className={styles.list}>
              {results.map((item, index) => {
                // Intitulé de groupe avant le premier élément de chaque groupe.
                const showGroup = item.group !== results[index - 1]?.group;
                return (
                  <li key={item.id} role="presentation">
                    {showGroup ? (
                      <div className={styles.group} aria-hidden="true">
                        {item.group}
                      </div>
                    ) : null}
                    <div
                      id={optionId(item)}
                      role="option"
                      aria-selected={item === active}
                      className={styles.option}
                      onPointerMove={() => setActiveIndex(results.indexOf(item))}
                      onClick={() => select(item)}
                    >
                      {item.icon ? (
                        <span className={styles.optionIcon} aria-hidden="true">
                          {item.icon}
                        </span>
                      ) : null}
                      {item.label}
                      {item.hint ? <span className={styles.hint}>{item.hint}</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : null}
    </dialog>
  );
}
