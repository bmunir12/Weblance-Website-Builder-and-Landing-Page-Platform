import { db } from '@/lib/db';

export interface StoredEmail {
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string | null;
  template: string | null;
  status: string;
  createdAt: Date;
}

/** Returns the newest stored email for a recipient, optionally filtered by template. */
export async function latestEmail(to: string, template?: string): Promise<StoredEmail> {
  const email = await db.emailMessage.findFirst({
    where: { to: to.toLowerCase(), ...(template ? { template } : {}) },
    orderBy: { createdAt: 'desc' },
  });
  if (!email) throw new Error(`No stored email found for ${to}${template ? ` (template ${template})` : ''}`);
  return email;
}

/** Extracts the first `?token=` value (HTML href or plain text link) from an email. */
export function extractToken(email: Pick<StoredEmail, 'html' | 'text' | 'subject'>): string {
  const source = `${email.html}\n${email.text ?? ''}`;
  const match = source.match(/[?&](?:amp;)?token=([A-Za-z0-9_\-%]+)/);
  if (!match?.[1]) throw new Error(`No token found in email: ${email.subject}`);
  return decodeURIComponent(match[1]);
}

/** Convenience: newest email to a recipient -> token. */
export async function latestToken(to: string, template?: string): Promise<string> {
  return extractToken(await latestEmail(to, template));
}
