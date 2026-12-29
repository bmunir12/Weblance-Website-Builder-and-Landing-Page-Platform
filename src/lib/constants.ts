export const APP_NAME = 'Weblance';
export const APP_LEGAL_NAME = 'Weblance - Website Builder & Landing Page Platform';
export const APP_TAGLINE = 'Create. Design. Publish. Without Limits.';
export const APP_DESCRIPTION =
  'Weblance is the all-in-one website builder and landing page platform for founders, marketers, freelancers and agencies. Design visually, generate with AI, publish anywhere.';

/** Cookie names */
export const SESSION_COOKIE = 'weblance_session';
export const TWO_FACTOR_COOKIE = 'weblance_2fa';
export const OAUTH_STATE_COOKIE = 'weblance_oauth_state';
export const THEME_COOKIE = 'weblance_theme';

/** Session lifetimes */
export const SESSION_TTL_SECONDS = 60 * 60 * 24; // 1 day (default)
export const SESSION_REMEMBER_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days ("remember me")
export const TWO_FACTOR_CHALLENGE_TTL_SECONDS = 60 * 5; // 5 minutes
export const EMAIL_VERIFICATION_TTL_SECONDS = 60 * 60 * 24; // 24 hours
export const PASSWORD_RESET_TTL_SECONDS = 60 * 60; // 1 hour
export const INVITATION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

/** Brute force protection */
export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_SECONDS = 60 * 15;
export const BCRYPT_ROUNDS = 12;
export const RECOVERY_CODE_COUNT = 10;

/** Roles, ordered from most to least privileged. */
export const ORG_ROLES = ['OWNER', 'ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'] as const;
export const WORKSPACE_ROLES = ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER'] as const;

export const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Administrator',
  EDITOR: 'Editor',
  DESIGNER: 'Designer',
  MARKETER: 'Marketer',
  VIEWER: 'Viewer',
};

export const ROLE_DESCRIPTIONS: Record<string, string> = {
  OWNER: 'Full access, billing and ownership transfer.',
  ADMIN: 'Manage the organization, members, workspaces and settings.',
  EDITOR: 'Create, edit and publish websites and content.',
  DESIGNER: 'Create and edit websites and manage design assets.',
  MARKETER: 'Manage campaigns, forms, leads and analytics.',
  VIEWER: 'Read-only access to websites, content and reports.',
};

/** Notification categories (used by NotificationPreference). */
export const NOTIFICATION_CATEGORIES = [
  { key: 'security', label: 'Security alerts', description: 'Password changes, two-factor authentication and sign-in activity.', defaultEmail: true },
  { key: 'team', label: 'Team activity', description: 'Invitations, role changes and new members.', defaultEmail: true },
  { key: 'billing', label: 'Billing', description: 'Invoices, payments and subscription changes.', defaultEmail: true },
  { key: 'websites', label: 'Websites & publishing', description: 'Publishing results, domain verification and SSL status.', defaultEmail: true },
  { key: 'forms', label: 'Forms & leads', description: 'New form submissions and leads.', defaultEmail: true },
  { key: 'product', label: 'Product updates', description: 'New features and tips from Weblance.', defaultEmail: false },
] as const;

export const NOTIFICATION_CATEGORY_KEYS = NOTIFICATION_CATEGORIES.map((c) => c.key) as string[];

/** Upload constraints */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

/** Breakpoints required by the editor (declared now so tokens stay consistent). */
export const EDITOR_BREAKPOINTS = [
  { key: 'desktop', label: 'Desktop', width: 1440 },
  { key: 'laptop', label: 'Laptop', width: 1024 },
  { key: 'tablet', label: 'Tablet', width: 768 },
  { key: 'mobile', label: 'Mobile', width: 480 },
  { key: 'mobileSm', label: 'Small mobile', width: 360 },
] as const;
