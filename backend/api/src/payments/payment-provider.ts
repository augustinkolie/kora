/**
 * Prestataire de paiement (§10.3) : créer un paiement, authentifier une notification, relire le
 * statut d'une transaction. Changer de prestataire mobile money = une nouvelle implémentation.
 */
export interface PaymentProvider {
  readonly name: string;
  createPayment(request: PaymentRequest): Promise<{ paymentUrl: string }>;
  /**
   * Notification reçue → identifiant de transaction si sa signature est valide, `undefined`
   * sinon. Le statut n'est jamais lu dans la notification elle-même : voir `checkPayment`.
   */
  verifyNotification(headers: Record<string, unknown>, body: unknown): string | undefined;
  checkPayment(transactionId: string): Promise<PaymentStatus>;
}

export interface PaymentRequest {
  transactionId: string;
  amount: number;
  currency: string;
  description: string;
  customerEmail: string;
  notifyUrl: string;
  returnUrl: string;
}

export interface PaymentStatus {
  status: 'accepted' | 'refused' | 'pending';
  amount: number;
  currency: string;
  /** Réponse du prestataire, conservée pour les litiges. */
  raw: unknown;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
