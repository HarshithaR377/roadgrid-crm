import nodemailer, { type Transporter } from 'nodemailer';
import dotenv from 'dotenv';
import type { NotificationChannel, OutgoingMessage } from './channel';

dotenv.config();

/** SMTP email via nodemailer. Settings come from SMTP_* / MAIL_FROM in backend/.env. */
class EmailChannel implements NotificationChannel {
  readonly name = 'email';
  private transporter: Transporter | null = null;
  private warned = false;

  isConfigured(): boolean {
    const ok = Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM);
    if (!ok && !this.warned) {
      this.warned = true;
      // eslint-disable-next-line no-console
      console.warn('[notifications] SMTP is not configured (SMTP_HOST / MAIL_FROM missing) — emails will be skipped.');
    }
    return ok;
  }

  private transport(): Transporter {
    if (!this.transporter) {
      const port = Number(process.env.SMTP_PORT) || 587;
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } : undefined,
      });
    }
    return this.transporter;
  }

  async send(message: OutgoingMessage): Promise<void> {
    await this.transport().sendMail({
      from: process.env.MAIL_FROM,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachments,
    });
  }
}

export const emailChannel = new EmailChannel();
