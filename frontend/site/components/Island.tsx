import { ISLAND_DATA_ID } from '../lib/islands';

/**
 * Script autonome d'une page (`public/islands/<name>.js`, compilé depuis `islands/`) et ses données.
 * Le bloc JSON n'est pas exécuté ; `<` y est échappé pour qu'il ne puisse pas fermer la balise.
 */
export function Island({
  name,
  data,
}: {
  name: 'checkout' | 'recover' | 'download';
  data: object;
}) {
  return (
    <>
      <script
        id={ISLAND_DATA_ID}
        type="application/json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
      />
      <script type="module" src={`/islands/${name}.js`} />
    </>
  );
}
