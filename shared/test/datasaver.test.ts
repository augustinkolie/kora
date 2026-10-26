import { describe, expect, it } from 'vitest';
import {
  clockOptions,
  isInOffPeak,
  nextOffPeakChange,
  parseClock,
  periodKey,
} from '../src/datasaver-values.ts';
import { settingsPatchSchema } from '../src/settings.ts';

const at = (hours: number, minutes = 0) => new Date(2026, 9, 26, hours, minutes);

describe('heures creuses', () => {
  it('plage dans la journée', () => {
    expect(isInOffPeak(at(13), '12:00', '14:00')).toBe(true);
    expect(isInOffPeak(at(14), '12:00', '14:00')).toBe(false);
    expect(isInOffPeak(at(11, 59), '12:00', '14:00')).toBe(false);
  });

  it('plage qui passe minuit (forfait nuit)', () => {
    expect(isInOffPeak(at(23, 30), '23:00', '06:00')).toBe(true);
    expect(isInOffPeak(at(3), '23:00', '06:00')).toBe(true);
    expect(isInOffPeak(at(6), '23:00', '06:00')).toBe(false);
    expect(isInOffPeak(at(12), '23:00', '06:00')).toBe(false);
  });

  it('début = fin ou heure invalide : jamais', () => {
    expect(isInOffPeak(at(3), '06:00', '06:00')).toBe(false);
    expect(isInOffPeak(at(3), '25:00', '06:00')).toBe(false);
  });

  it('prochain changement : début ou fin, le lendemain si passé', () => {
    expect(nextOffPeakChange(at(22), '00:00', '06:00')).toEqual(new Date(2026, 9, 27, 0, 0));
    expect(nextOffPeakChange(at(3), '00:00', '06:00')).toEqual(at(6));
    expect(nextOffPeakChange(at(6), '00:00', '06:00')).toEqual(new Date(2026, 9, 27, 0, 0));
  });

  it('heures proposées et validation', () => {
    expect(clockOptions).toHaveLength(48);
    expect(clockOptions[1]).toBe('00:30');
    expect(parseClock('23:59')).toBe(1439);
    expect(parseClock('7:00')).toBeUndefined();
    expect(settingsPatchSchema.safeParse({ offPeakStart: '24:00' }).success).toBe(false);
  });
});

describe('périodes du budget', () => {
  it('jour et mois locaux', () => {
    expect(periodKey(at(23, 59), 'day')).toBe('2026-10-26');
    expect(periodKey(at(0), 'month')).toBe('2026-10');
  });
});
