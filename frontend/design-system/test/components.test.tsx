import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Checkbox,
  DropZone,
  filterCommands,
  ProgressBar,
  RadioGroup,
  Switch,
  Tabs,
  ToastProvider,
  useToast,
  type CommandItem,
} from '../components';

afterEach(cleanup);

describe('filterCommands', () => {
  const items: CommandItem[] = [
    { id: 'settings', label: 'Réglages', group: 'Aller à', onSelect: () => {} },
    {
      id: 'downloads',
      label: 'Téléchargements',
      group: 'Aller à',
      keywords: ['aria2'],
      onSelect: () => {},
    },
  ];

  it('ignore la casse et les accents', () => {
    expect(filterCommands(items, 'REGLAGES').map((item) => item.id)).toEqual(['settings']);
    expect(filterCommands(items, 'telech').map((item) => item.id)).toEqual(['downloads']);
  });

  it('cherche aussi dans les mots-clés et exige tous les termes', () => {
    expect(filterCommands(items, 'aria2').map((item) => item.id)).toEqual(['downloads']);
    expect(filterCommands(items, 'aller reglages').map((item) => item.id)).toEqual(['settings']);
    expect(filterCommands(items, '')).toHaveLength(2);
  });
});

describe('ProgressBar', () => {
  it('expose la valeur en pourcentage', () => {
    render(<ProgressBar label="video.mp4" value={0.426} />);
    const bar = screen.getByRole('progressbar', { name: 'video.mp4' });
    expect(bar.getAttribute('aria-valuenow')).toBe('43');
  });

  it('borne la valeur entre 0 et 100', () => {
    render(<ProgressBar label="a" value={4} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  });

  it('mode indéterminé sans valeur', () => {
    render(<ProgressBar label="b" />);
    expect(screen.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false);
  });
});

describe('Tabs', () => {
  function Demo() {
    const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
    return (
      <Tabs
        label="Filtres"
        value={value}
        onValueChange={setValue}
        items={[
          { id: 'a', label: 'En cours' },
          { id: 'b', label: 'En attente' },
          { id: 'c', label: 'Terminés' },
        ]}
      >
        <span>{value}</span>
      </Tabs>
    );
  }

  it('navigue aux flèches avec un seul onglet tabulable', () => {
    render(<Demo />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Terminés' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Terminés' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(screen.getByRole('tabpanel').textContent).toBe('a');
  });
});

describe('Switch et Checkbox', () => {
  it('Switch bascule et expose aria-checked', () => {
    const onChange = vi.fn();
    render(<Switch label="Connexion mesurée" checked={false} onCheckedChange={onChange} />);
    const control = screen.getByRole('switch', { name: 'Connexion mesurée' });
    expect(control.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(control);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('Checkbox est reliée à son libellé', () => {
    render(<Checkbox label="Tout sélectionner" description="10 éléments" />);
    const box = screen.getByRole('checkbox', { name: 'Tout sélectionner' });
    expect(box.getAttribute('aria-describedby')).toBeTruthy();
  });
});

describe('DropZone', () => {
  it('zone marquée pour le bureau, sélecteur remplacé au clic', () => {
    const onBrowse = vi.fn();
    render(<DropZone label="Déposez vos fichiers" dropTarget="converter" onBrowse={onBrowse} />);
    const zone = screen.getByRole('button', { name: /Déposez vos fichiers/ });
    expect(zone.getAttribute('data-drop-target')).toBe('converter');
    fireEvent.click(zone);
    expect(onBrowse).toHaveBeenCalledOnce();
  });
});

describe('RadioGroup', () => {
  it('choix unique au clavier et à la souris, détail annoncé avec l’option', () => {
    const onChange = vi.fn();
    render(
      <RadioGroup
        label="Qualité"
        value="720"
        onValueChange={onChange}
        options={[
          { value: '1080', label: '1080p', detail: '120 Mo' },
          { value: '720', label: '720p', detail: '64 Mo' },
        ]}
      />,
    );
    const group = screen.getByRole('group', { name: 'Qualité' });
    expect(group).toBeTruthy();
    expect((screen.getByRole('radio', { name: /720p/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /1080p/ }));
    expect(onChange).toHaveBeenCalledWith('1080');
  });
});

describe('Toast avec action', () => {
  it('l’action est appelée puis la notification se ferme', () => {
    const onClick = vi.fn();
    function Trigger() {
      const toast = useToast();
      return (
        <button
          type="button"
          onClick={() =>
            toast.show({ title: 'Limite atteinte', action: { label: 'Voir PRO', onClick } })
          }
        >
          déclencher
        </button>
      );
    }
    render(
      <ToastProvider regionLabel="Notifications" dismissLabel="Fermer">
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('déclencher'));
    fireEvent.click(screen.getByRole('button', { name: 'Voir PRO' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.queryByText('Limite atteinte')).toBeNull();
  });
});

describe('Toast', () => {
  function Trigger() {
    const toast = useToast();
    return (
      <button
        type="button"
        onClick={() => toast.show({ title: 'Terminé', tone: 'success', duration: 1000 })}
      >
        go
      </button>
    );
  }

  it('affiche puis retire la notification après sa durée', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider regionLabel="Notifications" dismissLabel="Fermer">
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('go'));
    expect(screen.getByRole('status').textContent).toContain('Terminé');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole('status')).toBeNull();
    vi.useRealTimers();
  });
});
