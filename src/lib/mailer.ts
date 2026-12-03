import { reportTechnicalError } from './technical-errors';
import nodemailer from 'nodemailer';
import { prisma } from './prisma';
import { decryptPickupSecret } from './crypto';

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SendMailResult {
  sent: boolean;
  skipped?: boolean;
  error?: string;
}

async function getTransporter() {
  const dbSettings = await prisma.emailSettings.findUnique({ where: { id: 'smtp' } });

  if (dbSettings && dbSettings.enabled && dbSettings.host && dbSettings.username) {
    if (!dbSettings.passwordCipher || !dbSettings.passwordIv || !dbSettings.passwordAuthTag) {
      return null;
    }
    const password = decryptPickupSecret({
      ciphertext: dbSettings.passwordCipher,
      iv: dbSettings.passwordIv,
      authTag: dbSettings.passwordAuthTag,
    });

    const transporter = nodemailer.createTransport({
      host: dbSettings.host,
      port: dbSettings.port,
      secure: dbSettings.secure,
      auth: {
        user: dbSettings.username,
        pass: password,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });

    return {
      transporter,
      from: `"${dbSettings.fromName || 'ДоброСанта'}" <${dbSettings.fromEmail || dbSettings.username}>`,
    };
  }

  // Fallback to environment variables if configured
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const port = Number(process.env.SMTP_PORT ?? 465);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465 || process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });

    return {
      transporter,
      from: `"${process.env.SMTP_FROM_NAME ?? 'ДоброСанта'}" <${process.env.SMTP_FROM_EMAIL ?? process.env.SMTP_USER}>`,
    };
  }

  return null;
}

/**
 * Sends a transactional email via configured SMTP settings.
 * Never logs passwords or pickup secrets.
 */
export async function sendMail(options: SendMailOptions): Promise<SendMailResult> {
  try {
    const conn = await getTransporter();
    if (!conn) {
      return { sent: false, skipped: true };
    }

    await conn.transporter.sendMail({
      from: conn.from,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });

    return { sent: true };
  } catch (err) {
    const errorId = await reportTechnicalError(err, '/service/mail');
    return { sent: false, error: `Не удалось отправить письмо. Номер ошибки: ${errorId}` };
  }
}

export async function sendTestEmail(to: string): Promise<SendMailResult> {
  const dbSettings = await prisma.emailSettings.findUnique({ where: { id: 'smtp' } });
  if (!dbSettings || !dbSettings.host || !dbSettings.username) {
    return { sent: false, error: 'Сначала заполните и сохраните хост и логин почтового ящика.' };
  }
  if (!dbSettings.passwordCipher || !dbSettings.passwordIv || !dbSettings.passwordAuthTag) {
    return { sent: false, error: 'Не задан пароль почтового ящика.' };
  }

  const password = decryptPickupSecret({
    ciphertext: dbSettings.passwordCipher,
    iv: dbSettings.passwordIv,
    authTag: dbSettings.passwordAuthTag,
  });

  try {
    const transporter = nodemailer.createTransport({
      host: dbSettings.host,
      port: dbSettings.port,
      secure: dbSettings.secure,
      auth: { user: dbSettings.username, pass: password },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });

    await transporter.verify();
    await transporter.sendMail({
      from: `"${dbSettings.fromName || 'ДоброСанта'}" <${dbSettings.fromEmail || dbSettings.username}>`,
      to,
      subject: 'ДоброСанта — проверка отправки почты',
      text: 'Поздравляем! Настройки SMTP на платформе «ДоброСанта» работают корректно.',
      html: `
        <div style="font-family: sans-serif; padding: 24px; background: #FAF8F3; color: #172F29; border-radius: 16px;">
          <h2 style="color: #174D3D; margin-top: 0;">ДоброСанта — проверка почты ✨</h2>
          <p>Отправка уведомлений и кодов подтверждения успешно настроена.</p>
        </div>
      `,
    });

    return { sent: true };
  } catch (err) {
    const errorId = await reportTechnicalError(err, '/service/mail');
    return { sent: false, error: `Не удалось проверить подключение к почте. Номер ошибки: ${errorId}` };
  }
}
