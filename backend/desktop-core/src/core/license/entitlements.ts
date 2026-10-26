import type { Entitlements } from '@app/shared';
import type { Db } from '../db';
import { AppError } from '../errors';

/** Compteurs mensuels (§10.4) : conversions et découpes, par mois local « AAAA-MM ». */
const KIND = 'conversions';

const monthKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

/**
 * Seul endroit qui répond à « l'utilisateur a-t-il le droit de… » (§10.4). Les modules
 * l'appellent ; un refus est une erreur `LIMIT_REACHED` avec un message clair, que l'interface
 * accompagne d'une invitation PRO sobre.
 */
export class EntitlementService {
  constructor(
    private readonly db: Db,
    private readonly current: () => Entitlements,
    private readonly onUsage: () => void = () => {},
    private readonly now: () => Date = () => new Date(),
  ) {}

  get(): Entitlements {
    return this.current();
  }

  /** Segments autorisés pour un téléchargement (au-delà : ramenés à la limite de l'offre). */
  segments(requested: number): number {
    return Math.min(requested, this.current().segments);
  }

  /** Éléments d'une playlist ajoutés en une fois. */
  assertPlaylist(count: number): void {
    const limit = this.current().playlistItems;
    if (limit !== null && count > limit) {
      throw new AppError(
        'LIMIT_REACHED',
        `La version gratuite ajoute ${limit} éléments d’une playlist à la fois. Passez à PRO pour la playlist entière.`,
      );
    }
  }

  monthlyConversions(): number {
    const row = this.db
      .prepare('SELECT count FROM monthly_usage WHERE month = ? AND kind = ?')
      .get(monthKey(this.now()), KIND) as { count: number } | undefined;
    return row?.count ?? 0;
  }

  /** Réserve `count` conversions ou découpes du mois ; refus si l'offre Gratuit est épuisée. */
  consumeConversions(count: number): void {
    const limit = this.current().monthlyConversions;
    const used = this.monthlyConversions();
    if (limit !== null && used + count > limit) {
      const left = Math.max(0, limit - used);
      throw new AppError(
        'LIMIT_REACHED',
        left === 0
          ? `Les ${limit} conversions et découpes gratuites de ce mois sont utilisées. Passez à PRO pour continuer.`
          : `Il reste ${left} conversion${left > 1 ? 's' : ''} ou découpe${left > 1 ? 's' : ''} gratuite${left > 1 ? 's' : ''} ce mois-ci. Passez à PRO pour tout convertir.`,
      );
    }
    this.db
      .prepare(
        `INSERT INTO monthly_usage (month, kind, count) VALUES (?, ?, ?)
         ON CONFLICT (month, kind) DO UPDATE SET count = count + excluded.count`,
      )
      .run(monthKey(this.now()), KIND, count);
    this.onUsage();
  }
}
