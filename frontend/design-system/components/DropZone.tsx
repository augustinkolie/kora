import { Upload } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import styles from './DropZone.module.css';

export interface DropZoneProps {
  /** Texte principal, ex. « Déposez vos fichiers ici ou cliquez pour parcourir ». */
  label: string;
  hint?: string;
  /** Types acceptés pour la sélection au clic (attribut `accept`). */
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /**
   * Identifiant de la zone pour l'application de bureau : les chemins des fichiers déposés sont
   * lus hors de la page (preload) et signalés avec cet identifiant.
   */
  dropTarget?: string;
  /** Remplace le sélecteur de fichiers de la page au clic (ex. sélecteur du système). */
  onBrowse?: () => void;
  onFiles?: (files: File[]) => void;
}

/**
 * Zone de dépôt utilisable au clavier : c'est un bouton qui ouvre aussi le sélecteur de fichiers.
 */
export function DropZone({
  label,
  hint,
  accept,
  multiple = true,
  disabled,
  dropTarget,
  onBrowse,
  onFiles,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(false);
  const depth = useRef(0);

  const onDragEnter = (event: DragEvent) => {
    event.preventDefault();
    depth.current += 1;
    setActive(true);
  };
  const onDragLeave = () => {
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setActive(false);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    depth.current = 0;
    setActive(false);
    if (disabled) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) onFiles?.(multiple ? files : files.slice(0, 1));
  };

  return (
    <>
      <button
        type="button"
        className={`${styles.zone} ${active ? styles.active : ''}`}
        disabled={disabled}
        data-drop-target={dropTarget}
        onClick={() => (onBrowse ? onBrowse() : inputRef.current?.click())}
        onDragEnter={onDragEnter}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <span className={styles.icon} aria-hidden="true">
          <Upload size={28} strokeWidth={1.75} />
        </span>
        <span className={styles.label}>{label}</span>
        {hint ? <span className={styles.hint}>{hint}</span> : null}
      </button>
      <input
        ref={inputRef}
        type="file"
        className={styles.input}
        accept={accept}
        multiple={multiple}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length > 0) onFiles?.(files);
          event.target.value = '';
        }}
      />
    </>
  );
}
