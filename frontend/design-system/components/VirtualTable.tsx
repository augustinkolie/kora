import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef, type ReactNode } from 'react';
import styles from './VirtualTable.module.css';

export interface VirtualTableColumn<Row> {
  key: string;
  header: string;
  /** Largeur de colonne CSS Grid, ex. `minmax(200px, 1fr)` ou `120px`. */
  width: string;
  render: (row: Row) => ReactNode;
  align?: 'start' | 'end';
  /** Chiffres tabulaires (tailles, vitesses, durées). */
  numeric?: boolean;
}

export interface VirtualTableProps<Row> {
  /** Nom accessible du tableau. */
  label: string;
  columns: readonly VirtualTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row) => string;
  rowHeight?: number;
  /** Texte affiché quand il n'y a aucune ligne. */
  emptyLabel: string;
}

/**
 * Tableau virtualisé : seules les lignes visibles sont dans le DOM (1 000+ lignes fluides, §14).
 */
export function VirtualTable<Row>({
  label,
  columns,
  rows,
  getRowKey,
  rowHeight = 44,
  emptyLabel,
}: VirtualTableProps<Row>) {
  const viewportRef = useRef<HTMLDivElement>(null);
  // Avertissement propre au React Compiler, qui n'est pas utilisé dans ce projet.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => viewportRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
  });
  const template = columns.map((column) => column.width).join(' ');
  const cellClass = (column: VirtualTableColumn<Row>) =>
    [styles.cell, column.align === 'end' && styles.end, column.numeric && styles.numeric]
      .filter(Boolean)
      .join(' ');

  return (
    <div role="table" aria-label={label} aria-rowcount={rows.length + 1} className={styles.table}>
      <div role="rowgroup">
        <div
          role="row"
          aria-rowindex={1}
          className={styles.head}
          style={{ gridTemplateColumns: template }}
        >
          {columns.map((column) => (
            <div
              key={column.key}
              role="columnheader"
              className={`${styles.headerCell} ${column.align === 'end' ? styles.end : ''}`}
            >
              {column.header}
            </div>
          ))}
        </div>
      </div>
      <div ref={viewportRef} className={styles.viewport} tabIndex={0}>
        {rows.length === 0 ? (
          <p className={styles.empty}>{emptyLabel}</p>
        ) : (
          <div
            role="rowgroup"
            className={styles.rows}
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index];
              if (row === undefined) return null;
              return (
                <div
                  key={getRowKey(row)}
                  role="row"
                  aria-rowindex={item.index + 2}
                  className={styles.row}
                  style={{
                    height: item.size,
                    transform: `translateY(${item.start}px)`,
                    gridTemplateColumns: template,
                  }}
                >
                  {columns.map((column) => (
                    <div key={column.key} role="cell" className={cellClass(column)}>
                      {column.render(row)}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
