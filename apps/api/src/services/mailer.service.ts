import { env } from '../config/env';
import { logger } from '../config/logger';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Provider adapter. The console adapter is development-only; production should
 * connect a reviewed transactional email provider here without changing callers.
 */
export async function sendMail(message: MailMessage): Promise<boolean> {
  if (env.EMAIL_PROVIDER === 'disabled') {
    logger.info({ to: message.to, subject: message.subject }, 'Email disabled; message skipped');
    return false;
  }
  if (env.EMAIL_PROVIDER === 'console') {
    logger.info(
      {
        to: message.to,
        from: env.EMAIL_FROM,
        subject: message.subject,
        preview: message.text.slice(0, 500),
      },
      'Email (console provider)',
    );
    return true;
  }
  return false;
}

export function passwordResetEmail(input: { displayName: string; resetUrl: string; expiresMinutes: number }): MailMessage {
  return {
    to: '',
    subject: 'Reset your CivicPulse password',
    text: `Hello ${input.displayName},\n\nUse this link to reset your CivicPulse password. It expires in ${input.expiresMinutes} minutes:\n\n${input.resetUrl}\n\nIf you did not request this, you can ignore this email.`,
  };
}

export function staffInviteEmail(input: { displayName: string; inviteUrl: string; cityName: string }): MailMessage {
  return {
    to: '',
    subject: `You are invited to CivicPulse - ${input.cityName}`,
    text: `Hello ${input.displayName},\n\nYou have been invited to the ${input.cityName} CivicPulse operations team. Set your password using this link:\n\n${input.inviteUrl}\n\nIf you were not expecting this invitation, contact your city administrator.`,
  };
}
