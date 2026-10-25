import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BinaryCard } from '../src/app/binaries/BinaryCard';
import { initI18n } from '../src/i18n';

beforeAll(() => {
  initI18n('fr');
});
afterEach(cleanup);

const noop = () => {};

describe('BinaryCard', () => {
  it('absent : taille affichée avant le téléchargement (§5.3)', () => {
    const onInstall = vi.fn();
    render(
      <BinaryCard
        name="ffmpeg"
        state={{ status: 'absent', size: 170540564 }}
        onInstall={onInstall}
        onCancel={noop}
      />,
    );
    expect(screen.getByText('FFmpeg à installer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Installer — 163 Mo' }));
    expect(onInstall).toHaveBeenCalledOnce();
  });

  it('téléchargement : progression accessible, vitesse, temps restant, annulation', () => {
    const onCancel = vi.fn();
    render(
      <BinaryCard
        name="ffmpeg"
        state={{
          status: 'downloading',
          bytesDone: 50,
          bytesTotal: 200,
          speed: 1.2 * 1024 ** 2,
          eta: 65,
        }}
        onInstall={noop}
        onCancel={onCancel}
      />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Téléchargement de FFmpeg' });
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    // Testing Library normalise les espaces insécables en espaces simples.
    expect(screen.getByText('25 % · 1,2 Mo/s · 1 min 05 s restantes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler le téléchargement de FFmpeg' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('avant les premiers octets : « Connexion au serveur… » plutôt que 0 o/s', () => {
    render(
      <BinaryCard
        name="ffmpeg"
        state={{ status: 'downloading', bytesDone: 0, bytesTotal: 200, speed: 0 }}
        onInstall={noop}
        onCancel={noop}
      />,
    );
    expect(screen.getByText('Connexion au serveur…')).toBeTruthy();
  });

  it('erreur : message actionnable traduit et nouvelle tentative', () => {
    const onInstall = vi.fn();
    render(
      <BinaryCard
        name="yt-dlp"
        state={{ status: 'error', code: 'checksum', message: 'détail interne', size: 10 }}
        onInstall={onInstall}
        onCancel={noop}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('corrompu');
    expect(screen.queryByText('détail interne')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onInstall).toHaveBeenCalledOnce();
  });

  it('composant embarqué manquant : pas de bouton « Réessayer » inutile', () => {
    render(
      <BinaryCard
        name="aria2"
        state={{ status: 'error', code: 'missing', message: '', size: 0 }}
        onInstall={noop}
        onCancel={noop}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });

  it('prêt, mise à jour, non pris en charge', () => {
    const { rerender } = render(
      <BinaryCard
        name="ffmpeg"
        state={{ status: 'ready', version: '8.1' }}
        onInstall={noop}
        onCancel={noop}
      />,
    );
    expect(screen.getByText('FFmpeg prêt')).toBeTruthy();
    rerender(
      <BinaryCard
        name="yt-dlp"
        state={{ status: 'update-available', version: '1', latestVersion: '2', size: 17880111 }}
        onInstall={noop}
        onCancel={noop}
      />,
    );
    expect(screen.getByRole('button', { name: 'Mettre à jour — 17 Mo' })).toBeTruthy();
    rerender(
      <BinaryCard
        name="whisper"
        state={{ status: 'unsupported' }}
        onInstall={noop}
        onCancel={noop}
      />,
    );
    expect(screen.getByText('whisper.cpp indisponible sur ce système')).toBeTruthy();
  });
});
