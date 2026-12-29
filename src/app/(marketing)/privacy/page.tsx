import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Weblance collects, uses, stores and protects personal data.',
};

const SECTIONS: Array<{ title: string; paragraphs?: string[]; bullets?: string[] }> = [
  {
    title: '1. Overview',
    paragraphs: [
      'This Privacy Policy explains what information Weblance (“we”, “us”) collects when you use the website builder and landing page platform, why we collect it, how we use and protect it, and the choices you have. We aim to collect only what the Service needs to work and to be secure.',
    ],
  },
  {
    title: '2. Information you give us',
    bullets: [
      'Account details such as your name, email address and password (stored only as a one-way hash). If you sign in with a third-party provider, we receive your name, email address and profile picture URL from that provider.',
      'Profile information such as your optional profile picture, organization and workspace names, and the content you create or upload.',
      'Organization membership data: roles, invitations, workspace access, ownership and audit events.',
      'Security data such as two-factor authentication secrets (encrypted at rest by your deployment’s storage controls), hashed recovery codes, active session details (IP address, browser user agent and timestamps) and sign-in history.',
      'Communications you send us, for example support requests.',
    ],
  },
  {
    title: '3. Information collected automatically',
    bullets: [
      'Technical and security data needed to operate the Service: IP address, browser user agent, request timestamps, and records of actions performed in your organization for the audit log.',
      'First-party analytics for websites you publish with Weblance: page views, visitor counts, traffic source, device type and conversion events. These analytics are aggregated for your dashboards and are not sold or used for third-party advertising.',
      'Essential cookies that keep you signed in, remember your theme preference and protect forms against cross-site request forgery. We do not use advertising cookies.',
    ],
  },
  {
    title: '4. How we use information',
    bullets: [
      'Provide, secure and improve the Service, including authentication, session management, multi-tenant access control and plan limit enforcement.',
      'Send transactional emails such as verification links, password resets, invitations, security alerts and notifications you have enabled. You can control notification categories in your notification settings.',
      'Detect and prevent fraud, abuse and security incidents, such as rate limiting sign-in attempts and locking accounts after repeated failures.',
      'Comply with legal obligations and enforce our Terms of Service.',
    ],
  },
  {
    title: '5. Legal bases',
    paragraphs: [
      'Where applicable law requires a legal basis, we process personal data to perform our contract with you (providing the Service), based on our legitimate interests (securing and improving the Service), to comply with legal obligations, and with your consent where we ask for it (for example, optional email categories).',
    ],
  },
  {
    title: '6. Sharing and disclosure',
    paragraphs: [
      'We do not sell personal data. We share information only with service providers that help us operate the Service under appropriate safeguards, such as hosting, database, object storage, email delivery, payment processing and AI generation providers when those integrations are enabled. We may also disclose information if required by law or to protect the rights, safety and security of our users and the Service.',
      'If you use single sign-on or connect an integration, information is exchanged with that provider according to your configuration and their policies.',
    ],
  },
  {
    title: '7. Retention and deletion',
    paragraphs: [
      'We keep personal data for as long as your account is active or as needed to provide the Service. You can delete your account from Settings → Security. Deleting your account removes your profile and personal data, deletes organizations you are the sole owner of, and anonymizes identifying details in retained audit records where appropriate. Audit logs and security records may be retained for a limited period to protect the Service and meet legal obligations.',
    ],
  },
  {
    title: '8. Security',
    bullets: [
      'Passwords are hashed with bcrypt and never stored or logged in plain text.',
      'Optional two-factor authentication using TOTP with single-use hashed recovery codes.',
      'Session tokens are random and stored only as hashes; you can review and revoke active sessions at any time.',
      'Tenant isolation is enforced on the server for every request, with role-based permissions and cross-tenant access checks.',
      'Uploaded images are validated by content inspection, size limits and type restrictions, and served only to authenticated users.',
      'Sensitive operations are recorded in an append-only audit log.',
    ],
  },
  {
    title: '9. Your rights',
    paragraphs: [
      'Depending on where you live, you may have the right to access, correct, export, delete or restrict processing of your personal data, and to object to certain processing. You can update your profile, download or remove your profile picture, change notification preferences and delete your account directly in the app. To exercise other rights, contact us at support@weblance.io.',
    ],
  },
  {
    title: '10. International transfers',
    paragraphs: [
      'The Service may process data in countries other than your own. Where required, we use appropriate safeguards for international transfers.',
    ],
  },
  {
    title: '11. Changes to this policy',
    paragraphs: [
      'We may update this Privacy Policy from time to time. If we make material changes, we will notify you through the Service or by email before they take effect, and update the “Last updated” date above.',
    ],
  },
  {
    title: '12. Contact',
    paragraphs: [
      'For privacy questions or requests, email support@weblance.io. This policy is a clear baseline for the Service and should be reviewed by qualified legal counsel for your jurisdiction before commercial launch.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto w-full max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-2 rounded-full bg-cyan-soft px-3 py-1 text-xs font-semibold text-cyan-foreground">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Legal
          </span>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">Privacy Policy</h1>
          <p className="mt-3 text-sm text-muted-foreground">Last updated: December 29, 2026</p>
        </div>
      </section>

      <article className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="space-y-10">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="font-display text-xl font-bold text-foreground">{section.title}</h2>
              {section.paragraphs ? (
                <div className="mt-3 space-y-3">
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph} className="text-[15px] leading-relaxed text-muted-foreground">
                      {paragraph}
                    </p>
                  ))}
                </div>
              ) : null}
              {section.bullets ? (
                <ul className="mt-3 list-disc space-y-2 pl-5">
                  {section.bullets.map((bullet) => (
                    <li key={bullet} className="text-[15px] leading-relaxed text-muted-foreground">
                      {bullet}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>

        <div className="mt-12 rounded-card border border-border bg-surface p-5 text-sm text-muted-foreground shadow-card">
          See also our{' '}
          <Link href="/terms" className="font-semibold text-primary hover:underline">
            Terms of Service
          </Link>
          . Privacy requests? Email{' '}
          <a href="mailto:support@weblance.io" className="font-semibold text-primary hover:underline">
            support@weblance.io
          </a>
          .
        </div>
      </article>
    </>
  );
}
