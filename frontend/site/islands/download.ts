// Télécharger : dernière version (lue à l'ouverture de la page), fichier conseillé pour ce système,
// liste des autres fichiers avec taille et empreinte.
import type { Release } from '@app/shared';
import { latestRelease } from '../lib/api';
import { serviceOpen } from '../lib/config';
import { detectSystem, type DetectedSystem, type HighEntropy } from '../lib/detect';
import type { DownloadData } from '../lib/islands';
import { el, fill, find, islandData } from './dom';

interface NavigatorWithHints {
  userAgentData?: { getHighEntropyValues: (hints: string[]) => Promise<HighEntropy> };
}

const { lang, texts, classes } = islandData<DownloadData>();
const root = find<HTMLElement>(document, '#releases');

async function readSystem(): Promise<DetectedSystem> {
  const data = (navigator as Navigator & NavigatorWithHints).userAgentData;
  const hints = await data
    ?.getHighEntropyValues(['platform', 'architecture', 'bitness'])
    .catch(() => undefined);
  return detectSystem(navigator.userAgent, hints ?? {});
}

const notice = (text: string) =>
  el('p', { className: classes.notice, attrs: { role: 'status' } }, [text]);
const label = (file: Release) =>
  texts.systems[`${file.platform}-${file.arch}`] ?? `${file.platform} ${file.arch}`;
const size = (bytes: number) =>
  fill(texts.megabytes, {
    value: new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(bytes / 1024 ** 2),
  });

function render(system: DetectedSystem, version: string, files: Release[]): Node[] {
  const nodes: Node[] = [];
  if (system.kind === 'mac') nodes.push(notice(texts.mac));
  if (system.kind === 'mobile') nodes.push(notice(texts.mobile));
  const recommended =
    system.kind === 'desktop'
      ? files.find((file) => file.platform === system.platform && file.arch === system.arch)
      : undefined;
  if (recommended) {
    const name = label(recommended);
    nodes.push(
      el('div', { className: classes.release }, [
        el('h2', { className: classes.sectionTitle }, [texts.recommended]),
        el('p', { className: classes.muted }, [
          [
            fill(texts.detected, { system: name }),
            fill(texts.version, { version }),
            size(recommended.size),
          ].join(' · '),
        ]),
        el('div', {}, [
          el(
            'a',
            { className: `${classes.button} ${classes.primary}`, attrs: { href: recommended.url } },
            [fill(texts.button, { system: name })],
          ),
        ]),
        ...(recommended.arch === 'ia32'
          ? [el('p', { className: classes.muted }, [texts.ia32Note])]
          : []),
        el('p', { className: `${classes.mono} ${classes.muted}` }, [
          `${texts.checksum} : ${recommended.sha256}`,
        ]),
      ]),
    );
  }
  const others = files.filter((file) => file !== recommended);
  if (others.length > 0) {
    nodes.push(
      el('div', { className: classes.section }, [
        el('h2', { className: classes.sectionTitle }, [
          recommended ? texts.others : fill(texts.version, { version }),
        ]),
        el('div', { className: classes.tableWrap }, [
          el('table', { className: classes.table }, [
            el('thead', {}, [
              el('tr', {}, [
                el('th', { attrs: { scope: 'col' } }, [texts.file]),
                el('th', { attrs: { scope: 'col' } }, [texts.fileSize]),
                el('th', { attrs: { scope: 'col' } }, [texts.checksum]),
              ]),
            ]),
            el(
              'tbody',
              {},
              others.map((file) =>
                el('tr', {}, [
                  el('th', { attrs: { scope: 'row' } }, [
                    el('a', { attrs: { href: file.url } }, [label(file)]),
                  ]),
                  el('td', {}, [size(file.size)]),
                  el('td', { className: classes.mono }, [file.sha256]),
                ]),
              ),
            ),
          ]),
        ]),
      ]),
    );
  }
  return nodes;
}

// Domaine de l'API pas encore choisi : rien n'est publié, aucune requête vers une adresse morte.
Promise.all([serviceOpen ? latestRelease() : { version: null, files: [] }, readSystem()])
  .then(([release, system]) => {
    root.replaceChildren(
      ...(release.version && release.files.length > 0
        ? render(system, release.version, release.files)
        : [notice(texts.none)]),
    );
  })
  .catch(() => root.replaceChildren(notice(texts.unavailable)));
