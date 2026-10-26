import { brand } from '@app/shared';
import { Inject, Injectable } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { CONFIG, type Config } from './config';

/** E-mails transactionnels (clé de licence, code de récupération), en texte simple. */
@Injectable()
export class MailService {
  private readonly transport: Transporter;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    this.transport = createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: false,
    });
  }

  async sendLicenseKey(to: string, key: string, reason: 'purchase' | 'recovery'): Promise<void> {
    const intro =
      reason === 'purchase'
        ? `Merci pour votre achat de ${brand.productName} PRO !`
        : `Voici votre nouvelle clé de licence ${brand.productName} PRO. L’ancienne ne fonctionne plus.`;
    await this.send(
      to,
      `Votre clé ${brand.productName} PRO`,
      [
        'Bonjour,',
        '',
        intro,
        '',
        `Votre clé de licence : ${key}`,
        '',
        `Pour l’activer : ouvrez ${brand.productName}, page « Licence », collez la clé puis cliquez sur « Activer ».`,
        'La licence fonctionne sur un appareil à la fois ; vous pouvez la transférer une fois par mois.',
        '',
        'Gardez cet e-mail : il vous permettra de retrouver votre clé.',
      ].join('\n'),
    );
  }

  async sendRecoveryCode(to: string, code: string): Promise<void> {
    await this.send(
      to,
      `Code de récupération ${brand.productName}`,
      [
        'Bonjour,',
        '',
        `Votre code pour récupérer votre clé ${brand.productName} PRO : ${code}`,
        '',
        'Il est valable 10 minutes. Si vous n’avez rien demandé, ignorez cet e-mail.',
      ].join('\n'),
    );
  }

  private async send(to: string, subject: string, text: string): Promise<void> {
    await this.transport.sendMail({ from: this.config.MAIL_FROM, to, subject, text });
  }
}
