import type { Metadata } from 'next';
import Link from 'next/link';
import { FileText } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The terms that govern your use of Weblance, the website builder and landing page platform.',
};

const SECTIONS = [
  {
    title: '1. Agreement to these terms',
    body: [
      'These Terms of Service (“Terms”) govern your access to and use of Weblance (the “Service”), including any websites, applications, tools and features we make available. By creating an account or using the Service you agree to be bound by these Terms. If you use the Service on behalf of an organization, you agree to these Terms on behalf of that organization and confirm you have authority to do so.',
      'If you do not agree to these Terms, do not use the Service.',
    ],
  },
  {
    title: '2. Accounts and eligibility',
    body: [
      'You must provide accurate registration information and keep it up to date. You are responsible for safeguarding your password, authenticator devices and recovery codes, and for all activity that occurs under your account. Notify us immediately if you believe your account has been compromised.',
      'You must be old enough to form a binding contract in your jurisdiction to use the Service. The Service is not intended for children.',
    ],
  },
  {
    title: '3. Organizations, workspaces and roles',
    body: [
      'The Service supports organizations and workspaces with role-based access. An organization owner controls membership, billing and deletion of the organization. Administrators, Editors, Designers, Marketers and Viewers receive the permissions described in the product. You are responsible for the actions of people you invite to your organization.',
      'Ownership of an organization may be transferred to another member by the current owner. Deleting an organization removes access for all members.',
    ],
  },
  {
    title: '4. Your content',
    body: [
      'You retain all rights to the content you create, upload or publish through the Service (“Your Content”). You grant us a limited, worldwide licence to host, store, process, transmit and display Your Content solely as necessary to provide the Service to you and your organization.',
      'You are responsible for Your Content and for ensuring it does not infringe the rights of others or violate applicable law. You must not upload malware, unlawful material, or content that is deceptive, harassing or infringes intellectual property.',
    ],
  },
  {
    title: '5. Acceptable use',
    body: [
      'You agree not to misuse the Service. In particular, you must not: attempt to access accounts, organizations or data you are not authorized to access; probe, scan or test the vulnerability of the Service without written permission; interfere with or disrupt the integrity or performance of the Service; send spam or phishing content through forms, emails or published sites; or resell the Service without a separate agreement.',
      'We may suspend or terminate access where we reasonably believe these restrictions have been violated, and we will explain the reason where permitted by law.',
    ],
  },
  {
    title: '6. Plans, trials and billing',
    body: [
      'The Service offers a Free plan and paid plans with the limits and features described on the Pricing page and in your Billing settings. Usage counters are computed from your organization’s records. When a plan limit is reached, the Service refuses additional resources until you upgrade or reduce usage.',
      'Where online checkout is not enabled, no payment details are collected and no charges are made. If you subscribe to a paid plan, fees are billed in advance on a recurring basis, trials convert to paid subscriptions at the end of the trial period unless cancelled, and fees are non-refundable except where required by law.',
    ],
  },
  {
    title: '7. Third-party services',
    body: [
      'The Service may let you connect third-party services, such as sign-in providers, payment processors, email delivery providers, AI providers or custom domains. Your use of those services is governed by their own terms and privacy policies. We are not responsible for third-party services.',
    ],
  },
  {
    title: '8. Suspension and termination',
    body: [
      'You may stop using the Service at any time and may delete your account from your security settings. Deleting your account removes your profile and personal data, and deletes organizations you solely own. If you own an organization with other members, you must transfer ownership before you can delete your account.',
      'We may suspend or terminate your access if you materially breach these Terms, if required by law, or if needed to protect the Service or other users. Where reasonable, we will give advance notice.',
    ],
  },
  {
    title: '9. Intellectual property',
    body: [
      'The Service, including its software, design system, templates, documentation and branding, is owned by Weblance or its licensors and is protected by intellectual property laws. Subject to these Terms, we grant you a limited, non-exclusive, non-transferable right to use the Service during your subscription. Template content you legitimately use in your published websites remains available to you as part of your website content.',
    ],
  },
  {
    title: '10. Disclaimers',
    body: [
      'The Service is provided “as is” and “as available”. To the maximum extent permitted by law, we disclaim all warranties, express or implied, including merchantability, fitness for a particular purpose and non-infringement. We do not warrant that the Service will be uninterrupted, error-free or completely secure, or that any website will achieve particular traffic, rankings or conversion results.',
    ],
  },
  {
    title: '11. Limitation of liability',
    body: [
      'To the maximum extent permitted by law, neither Weblance nor its affiliates will be liable for any indirect, incidental, special, consequential or punitive damages, or for loss of profits, revenue, data or goodwill. Our total aggregate liability for any claim arising out of or relating to the Service will not exceed the amount you paid to us for the Service in the twelve months preceding the claim, or one hundred US dollars if you use the Free plan.',
    ],
  },
  {
    title: '12. Changes to these terms',
    body: [
      'We may update these Terms from time to time. If we make material changes, we will provide notice through the Service or by email before they take effect. Continued use of the Service after the effective date constitutes acceptance of the updated Terms.',
    ],
  },
  {
    title: '13. Contact',
    body: [
      'Questions about these Terms can be sent to support@weblance.io. These Terms are provided as a clear, plain-language baseline for the Service and should be reviewed by qualified legal counsel for your jurisdiction before commercial launch.',
    ],
  },
];

export default function TermsPage() {
  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto w-full max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary-soft-foreground">
            <FileText className="size-3.5" aria-hidden="true" />
            Legal
          </span>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">Terms of Service</h1>
          <p className="mt-3 text-sm text-muted-foreground">Last updated: December 29, 2026</p>
        </div>
      </section>

      <article className="mx-auto w-full max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="space-y-10">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="font-display text-xl font-bold text-foreground">{section.title}</h2>
              <div className="mt-3 space-y-3">
                {section.body.map((paragraph) => (
                  <p key={paragraph} className="text-[15px] leading-relaxed text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-12 rounded-card border border-border bg-surface p-5 text-sm text-muted-foreground shadow-card">
          See also our{' '}
          <Link href="/privacy" className="font-semibold text-primary hover:underline">
            Privacy Policy
          </Link>
          . Questions? Email{' '}
          <a href="mailto:support@weblance.io" className="font-semibold text-primary hover:underline">
            support@weblance.io
          </a>
          .
        </div>
      </article>
    </>
  );
}
