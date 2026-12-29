import { describe, expect, it } from 'vitest';
import {
  deleteAccountSchema,
  loginSchema,
  notificationPreferencesUpdateSchema,
  registerSchema,
  twoFactorChallengeSchema,
  twoFactorCodeSchema,
  twoFactorDisableSchema,
  updateProfileSchema,
} from '@/lib/validation/auth';
import { emailSchema, idSchema, paginationSchema, passwordSchema, slugSchema } from '@/lib/validation/common';
import {
  addWorkspaceMemberSchema,
  createInvitationSchema,
  createOrganizationSchema,
  createWorkspaceSchema,
  switchContextSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from '@/lib/validation/organization';

describe('common validation primitives', () => {
  it('normalizes emails and rejects invalid ones', () => {
    expect(emailSchema.parse('  Ada.Lovelace@Example.COM ')).toBe('ada.lovelace@example.com');
    for (const bad of ['', 'not-an-email', 'a@b', 'a b@c.com', 'a@b.c ']) {
      expect(emailSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('enforces the password policy', () => {
    expect(passwordSchema.safeParse('Str0ng!Passw0rd').success).toBe(true);
    const failures = ['Short1!a', 'alllowercase1!', 'ALLUPPERCASE1!', 'NoNumbersHere!', 'NoSymbolsHere1', 'Aa1!aaaaa'];
    for (const value of failures) {
      expect(passwordSchema.safeParse(value).success, value).toBe(false);
    }
    expect(passwordSchema.safeParse(`Aa1!${'x'.repeat(125)}`).success).toBe(false);
  });

  it('validates slugs', () => {
    expect(slugSchema.parse('  My-Agency-2 ')).toBe('my-agency-2');
    for (const bad of ['ab', '-leading', 'trailing-', 'has space', 'under_score', 'a'.repeat(41)]) {
      expect(slugSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('coerces pagination query strings and clamps the limit', () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(paginationSchema.parse({ page: '3', limit: '50' })).toEqual({ page: 3, limit: 50 });
    expect(paginationSchema.safeParse({ page: '0' }).success).toBe(false);
    expect(paginationSchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: 'abc' }).success).toBe(false);
  });

  it('requires non-empty ids', () => {
    expect(idSchema.safeParse('abc_123').success).toBe(true);
    expect(idSchema.safeParse('   ').success).toBe(false);
  });
});

describe('auth validation schemas', () => {
  const validRegistration = {
    name: 'Ada Lovelace',
    email: 'Ada@Example.com',
    password: 'Str0ng!Passw0rd',
    acceptTerms: true,
  };

  it('accepts a valid registration and lowercases the email', () => {
    const parsed = registerSchema.parse(validRegistration);
    expect(parsed.email).toBe('ada@example.com');
    expect(parsed.name).toBe('Ada Lovelace');
  });

  it('rejects registration without accepting terms', () => {
    const result = registerSchema.safeParse({ ...validRegistration, acceptTerms: false });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['acceptTerms']);
  });

  it('defaults remember-me to false on login', () => {
    expect(loginSchema.parse({ email: 'a@b.co', password: 'x' }).remember).toBe(false);
    expect(loginSchema.parse({ email: 'a@b.co', password: 'x', remember: true }).remember).toBe(true);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });

  it('validates two-factor codes, challenges and disable payloads', () => {
    expect(twoFactorCodeSchema.safeParse({ code: ' 123456 ' }).success).toBe(true);
    expect(twoFactorCodeSchema.safeParse({ code: '12345' }).success).toBe(false);
    expect(twoFactorCodeSchema.safeParse({ code: '12345a' }).success).toBe(false);

    expect(twoFactorChallengeSchema.parse({ challengeToken: 'v1.abcdefghij.xyz', code: 'ABCD-EFGH' }).remember).toBe(false);
    expect(twoFactorChallengeSchema.safeParse({ challengeToken: 'short', code: '123456' }).success).toBe(false);

    expect(twoFactorDisableSchema.parse({ code: '123456' })).toEqual({ password: '', code: '123456' });
    expect(twoFactorDisableSchema.parse({ code: 'ABCD-EFGH', password: 'pw' })).toEqual({ password: 'pw', code: 'ABCD-EFGH' });
    expect(twoFactorDisableSchema.safeParse({ code: '123' }).success).toBe(false);
  });

  it('validates profile updates and account deletion confirmation', () => {
    expect(updateProfileSchema.parse({ name: '  New Name  ' }).name).toBe('New Name');
    expect(updateProfileSchema.safeParse({ theme: 'neon' }).success).toBe(false);
    expect(updateProfileSchema.parse({ theme: 'dark' }).theme).toBe('dark');

    expect(deleteAccountSchema.safeParse({ confirmation: 'DELETE' }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ confirmation: 'delete' }).success).toBe(false);
    expect(deleteAccountSchema.parse({ confirmation: 'DELETE' }).password).toBe('');
  });

  it('validates notification preference updates', () => {
    const valid = { preferences: [{ category: 'security', inApp: true, email: false }] };
    expect(notificationPreferencesUpdateSchema.safeParse(valid).success).toBe(true);
    expect(notificationPreferencesUpdateSchema.safeParse({ preferences: [] }).success).toBe(false);
    expect(
      notificationPreferencesUpdateSchema.safeParse({ preferences: [{ category: 'security', inApp: 'yes', email: false }] }).success,
    ).toBe(false);
  });
});

describe('organization validation schemas', () => {
  it('validates organization creation and updates', () => {
    expect(createOrganizationSchema.parse({ name: '  Acme Inc  ', workspaceName: 'Marketing' })).toEqual({
      name: 'Acme Inc',
      workspaceName: 'Marketing',
    });
    expect(createOrganizationSchema.safeParse({ name: 'A' }).success).toBe(false);
    expect(updateOrganizationSchema.safeParse({}).success).toBe(false);
    expect(updateOrganizationSchema.safeParse({ name: 'Renamed' }).success).toBe(true);
    expect(updateOrganizationSchema.safeParse({ slug: 'Not A Slug' }).success).toBe(false);
  });

  it('never allows OWNER to be assigned through invitations or role updates', () => {
    expect(createInvitationSchema.safeParse({ email: 'a@b.co', role: 'OWNER' }).success).toBe(false);
    expect(updateMemberRoleSchema.safeParse({ role: 'OWNER' }).success).toBe(false);
    for (const role of ['ADMIN', 'EDITOR', 'DESIGNER', 'MARKETER', 'VIEWER']) {
      expect(createInvitationSchema.safeParse({ email: 'a@b.co', role }).success).toBe(true);
    }
  });

  it('validates workspace payloads and membership roles', () => {
    expect(createWorkspaceSchema.parse({ name: 'Landing pages' })).toEqual({ name: 'Landing pages' });
    expect(createWorkspaceSchema.safeParse({ name: 'X' }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: 'Valid', description: 'x'.repeat(201) }).success).toBe(false);
    expect(addWorkspaceMemberSchema.safeParse({ userId: 'u1', role: 'OWNER' }).success).toBe(false);
    expect(addWorkspaceMemberSchema.safeParse({ userId: 'u1', role: 'EDITOR' }).success).toBe(true);
  });

  it('requires an organization or workspace when switching context', () => {
    expect(switchContextSchema.safeParse({}).success).toBe(false);
    expect(switchContextSchema.safeParse({ organizationId: 'org1' }).success).toBe(true);
    expect(switchContextSchema.safeParse({ workspaceId: 'ws1' }).success).toBe(true);
  });
});
