import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../config/app-config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Delivery boundary for transactional email. `MAIL_TRANSPORT=log` (the
 * development default) writes messages to the log so links can be followed
 * locally; production requires SMTP (see env validation).
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor(private readonly config: AppConfig) {
    this.from = config.get('MAIL_FROM');
    const smtpUrl = config.get('SMTP_URL');
    this.transporter =
      config.get('MAIL_TRANSPORT') === 'smtp' && smtpUrl ? createTransport(smtpUrl) : null;
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.transporter) {
      this.logger.log(
        { to: message.to, subject: message.subject },
        `Email (log transport):\n${message.text}`,
      );
      return;
    }
    await this.transporter.sendMail({ from: this.from, ...message });
    this.logger.log({ to: message.to, subject: message.subject }, 'Email sent');
  }

  onModuleDestroy(): void {
    this.transporter?.close();
  }
}
