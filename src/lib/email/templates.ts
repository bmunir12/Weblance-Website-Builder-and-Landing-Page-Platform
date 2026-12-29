import { APP_NAME, APP_TAGLINE } from '../constants';
import { escapeHtml } from '../utils';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface LayoutOptions {
  heading: string;
  intro: string;
  bodyHtml?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footnote?: string;
  previewText?: string;
}

/** Branded, table-based HTML email layout that renders in all major clients. */
export function renderEmailLayout(options: LayoutOptions): string {
  const { heading, intro, bodyHtml = '', ctaLabel, ctaUrl, footnote, previewText } = options;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(heading)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F5F7FC;font-family:Inter,Arial,Helvetica,sans-serif;color:#172033;">
    <span style="display:none;font-size:1px;color:#F5F7FC;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(previewText ?? intro)}</span>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F5F7FC;padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E5EAF2;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px;border-bottom:1px solid #E5EAF2;">
                <span style="display:inline-block;width:28px;height:28px;border-radius:8px;background-color:#7657F6;color:#FFFFFF;font-weight:700;text-align:center;line-height:28px;font-size:15px;vertical-align:middle;font-family:Manrope,Arial,sans-serif;">W</span>
                <span style="font-family:Manrope,Arial,sans-serif;font-size:18px;font-weight:700;color:#10172A;vertical-align:middle;margin-left:8px;">${APP_NAME}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h1 style="margin:0 0 12px;font-family:Manrope,Arial,sans-serif;font-size:22px;line-height:30px;color:#10172A;">${escapeHtml(heading)}</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#3D4A60;">${escapeHtml(intro)}</p>
                ${bodyHtml}
                ${
                  ctaLabel && ctaUrl
                    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0 8px;"><tr><td style="border-radius:8px;background-color:#7657F6;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">${escapeHtml(ctaLabel)}</a></td></tr></table>
                       <p style="margin:12px 0 0;font-size:13px;line-height:20px;color:#68758B;">Or paste this link into your browser:<br /><span style="color:#5145CD;word-break:break-all;">${escapeHtml(ctaUrl)}</span></p>`
                    : ''
                }
                ${footnote ? `<p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#68758B;">${escapeHtml(footnote)}</p>` : ''}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#F8FAFD;border-top:1px solid #E5EAF2;font-size:12px;line-height:18px;color:#68758B;">
                ${APP_NAME} — ${APP_TAGLINE}<br />
                This is an automated message. If you were not expecting it, you can safely ignore it.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function verifyEmailTemplate(params: { name: string; url: string }): RenderedEmail {
  const subject = `Verify your email for ${APP_NAME}`;
  const text = `Hi ${params.name},\n\nWelcome to ${APP_NAME}! Confirm your email address to activate your account:\n${params.url}\n\nThis link expires in 24 hours. If you didn't create an account, you can ignore this email.`;
  return {
    subject,
    text,
    html: renderEmailLayout({
      heading: 'Confirm your email address',
      intro: `Hi ${params.name}, welcome to ${APP_NAME}! You're one step away from building your first website.`,
      ctaLabel: 'Verify email address',
      ctaUrl: params.url,
      footnote: 'This link expires in 24 hours. If you did not create a Weblance account, you can safely ignore this email.',
      previewText: 'Confirm your email address to activate your Weblance account.',
    }),
  };
}

export function resetPasswordTemplate(params: { name: string; url: string }): RenderedEmail {
  const subject = `Reset your ${APP_NAME} password`;
  const text = `Hi ${params.name},\n\nWe received a request to reset your ${APP_NAME} password. Use this link within 1 hour:\n${params.url}\n\nIf you didn't request this, you can ignore this email - your password will not change.`;
  return {
    subject,
    text,
    html: renderEmailLayout({
      heading: 'Reset your password',
      intro: `Hi ${params.name}, we received a request to reset the password for your ${APP_NAME} account.`,
      ctaLabel: 'Reset password',
      ctaUrl: params.url,
      footnote: 'This link expires in 1 hour and can be used once. If you did not request a password reset, no action is needed.',
      previewText: 'Reset your Weblance password (link expires in 1 hour).',
    }),
  };
}

export function invitationTemplate(params: {
  inviterName: string;
  organizationName: string;
  roleLabel: string;
  workspaceName?: string | null;
  url: string;
  existingUser: boolean;
}): RenderedEmail {
  const place = params.workspaceName ? `the ${params.workspaceName} workspace in ${params.organizationName}` : params.organizationName;
  const subject = `${params.inviterName} invited you to join ${params.organizationName} on ${APP_NAME}`;
  const text = `${params.inviterName} invited you to join ${place} as ${params.roleLabel} on ${APP_NAME}.\n\n${params.existingUser ? 'Sign in to accept the invitation' : 'Create your account to accept the invitation'}:\n${params.url}\n\nThis invitation expires in 7 days.`;
  return {
    subject,
    text,
    html: renderEmailLayout({
      heading: `You're invited to ${params.organizationName}`,
      intro: `${params.inviterName} invited you to join ${place} as ${params.roleLabel}.`,
      ctaLabel: params.existingUser ? 'Accept invitation' : 'Create account & accept',
      ctaUrl: params.url,
      footnote: 'This invitation expires in 7 days. If you were not expecting it, you can ignore this email.',
      previewText: `${params.inviterName} invited you to ${params.organizationName} on ${APP_NAME}.`,
    }),
  };
}

export function invitationAcceptedTemplate(params: { inviteeName: string; organizationName: string; url: string }): RenderedEmail {
  return {
    subject: `${params.inviteeName} joined ${params.organizationName}`,
    text: `${params.inviteeName} accepted your invitation and joined ${params.organizationName} on ${APP_NAME}.\n\nView your team: ${params.url}`,
    html: renderEmailLayout({
      heading: 'Your invitation was accepted',
      intro: `${params.inviteeName} accepted your invitation and joined ${params.organizationName}.`,
      ctaLabel: 'View team',
      ctaUrl: params.url,
    }),
  };
}

export function notificationTemplate(params: { title: string; body: string; url?: string; ctaLabel?: string }): RenderedEmail {
  return {
    subject: `${params.title} - ${APP_NAME}`,
    text: `${params.title}\n\n${params.body}${params.url ? `\n\n${params.url}` : ''}`,
    html: renderEmailLayout({
      heading: params.title,
      intro: params.body,
      ctaLabel: params.url ? (params.ctaLabel ?? 'Open Weblance') : undefined,
      ctaUrl: params.url,
    }),
  };
}
