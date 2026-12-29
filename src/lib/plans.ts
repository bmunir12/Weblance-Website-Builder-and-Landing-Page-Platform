import { z } from 'zod';
import { db } from './db';
import { Errors } from './errors';

/** -1 means unlimited. */
export const UNLIMITED = -1;

export const planLimitsSchema = z.object({
  maxWorkspaces: z.number().int(),
  maxWebsites: z.number().int(),
  maxPagesPerWebsite: z.number().int(),
  maxMembers: z.number().int(),
  maxStorageMb: z.number().int(),
  maxBandwidthMb: z.number().int(),
  maxForms: z.number().int(),
  maxLeads: z.number().int(),
  maxExperiments: z.number().int(),
  maxAiCredits: z.number().int(),
  customDomain: z.boolean(),
  removeBranding: z.boolean(),
  premiumTemplates: z.boolean(),
  abTesting: z.boolean(),
  aiGeneration: z.boolean(),
  whiteLabel: z.boolean(),
  prioritySupport: z.boolean(),
});

export type PlanLimits = z.infer<typeof planLimitsSchema>;

export interface PlanSeed {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  priceMonthly: number;
  priceAnnual: number;
  isFeatured: boolean;
  sortOrder: number;
  trialDays: number;
  limits: PlanLimits;
  features: string[];
}

export const DEFAULT_PLANS: PlanSeed[] = [
  {
    slug: 'free',
    name: 'Free',
    tagline: 'Start building today',
    description: 'Everything you need to design your first website and publish it on a Weblance subdomain.',
    priceMonthly: 0,
    priceAnnual: 0,
    isFeatured: false,
    sortOrder: 0,
    trialDays: 0,
    limits: {
      maxWorkspaces: 1,
      maxWebsites: 2,
      maxPagesPerWebsite: 5,
      maxMembers: 3,
      maxStorageMb: 100,
      maxBandwidthMb: 500,
      maxForms: 1,
      maxLeads: 50,
      maxExperiments: 0,
      maxAiCredits: 0,
      customDomain: false,
      removeBranding: false,
      premiumTemplates: false,
      abTesting: false,
      aiGeneration: false,
      whiteLabel: false,
      prioritySupport: false,
    },
    features: [
      '2 websites',
      '5 pages per website',
      'Free templates',
      'Weblance subdomain',
      '100 MB storage',
      'Community support',
    ],
  },
  {
    slug: 'starter',
    name: 'Starter',
    tagline: 'For freelancers & side projects',
    description: 'Launch professional websites on your own domain with premium templates and no Weblance branding.',
    priceMonthly: 1900,
    priceAnnual: 19000,
    isFeatured: false,
    sortOrder: 1,
    trialDays: 14,
    limits: {
      maxWorkspaces: 3,
      maxWebsites: 10,
      maxPagesPerWebsite: 25,
      maxMembers: 8,
      maxStorageMb: 5120,
      maxBandwidthMb: 25600,
      maxForms: 10,
      maxLeads: 2500,
      maxExperiments: 0,
      maxAiCredits: 0,
      customDomain: true,
      removeBranding: true,
      premiumTemplates: true,
      abTesting: false,
      aiGeneration: false,
      whiteLabel: false,
      prioritySupport: false,
    },
    features: [
      '10 websites',
      '25 pages per website',
      'Premium templates',
      'Custom domain',
      'Remove Weblance branding',
      '5 GB storage',
      'Email support',
    ],
  },
  {
    slug: 'pro',
    name: 'Pro',
    tagline: 'For growing teams & marketers',
    description: 'AI website generation, A/B testing, advanced analytics and lead management for conversion-focused teams.',
    priceMonthly: 4900,
    priceAnnual: 49000,
    isFeatured: true,
    sortOrder: 2,
    trialDays: 14,
    limits: {
      maxWorkspaces: 10,
      maxWebsites: 50,
      maxPagesPerWebsite: 100,
      maxMembers: 20,
      maxStorageMb: 51200,
      maxBandwidthMb: 102400,
      maxForms: 100,
      maxLeads: 25000,
      maxExperiments: 25,
      maxAiCredits: 500,
      customDomain: true,
      removeBranding: true,
      premiumTemplates: true,
      abTesting: true,
      aiGeneration: true,
      whiteLabel: false,
      prioritySupport: false,
    },
    features: [
      '50 websites',
      '100 pages per website',
      'AI website generation — 500 credits / month',
      'A/B testing & conversion analytics',
      'Advanced SEO & forms',
      'Lead management',
      '50 GB storage',
      'Priority support',
    ],
  },
  {
    slug: 'agency',
    name: 'Agency',
    tagline: 'For agencies & client work',
    description: 'Multiple workspaces, white-label features, advanced permissions and the highest limits for client websites.',
    priceMonthly: 9900,
    priceAnnual: 99000,
    isFeatured: false,
    sortOrder: 3,
    trialDays: 14,
    limits: {
      maxWorkspaces: 100,
      maxWebsites: 300,
      maxPagesPerWebsite: 500,
      maxMembers: 100,
      maxStorageMb: 262144,
      maxBandwidthMb: 524288,
      maxForms: 1000,
      maxLeads: 100000,
      maxExperiments: 100,
      maxAiCredits: 3000,
      customDomain: true,
      removeBranding: true,
      premiumTemplates: true,
      abTesting: true,
      aiGeneration: true,
      whiteLabel: true,
      prioritySupport: true,
    },
    features: [
      '300 websites',
      'Multiple workspaces & client websites',
      'White-label features',
      'Advanced team roles & permissions',
      'AI credits — 3,000 / month',
      '256 GB storage',
      'Dedicated priority support',
    ],
  },
];

/** Creates or updates the default plan catalogue. Safe to run repeatedly. */
export async function seedPlans(): Promise<void> {
  for (const plan of DEFAULT_PLANS) {
    await db.plan.upsert({
      where: { slug: plan.slug },
      create: {
        slug: plan.slug,
        name: plan.name,
        tagline: plan.tagline,
        description: plan.description,
        priceMonthly: plan.priceMonthly,
        priceAnnual: plan.priceAnnual,
        currency: 'usd',
        isFeatured: plan.isFeatured,
        sortOrder: plan.sortOrder,
        trialDays: plan.trialDays,
        limits: plan.limits,
        features: plan.features,
        isActive: true,
      },
      update: {
        name: plan.name,
        tagline: plan.tagline,
        description: plan.description,
        priceMonthly: plan.priceMonthly,
        priceAnnual: plan.priceAnnual,
        isFeatured: plan.isFeatured,
        sortOrder: plan.sortOrder,
        trialDays: plan.trialDays,
        limits: plan.limits,
        features: plan.features,
      },
    });
  }
}

function parseLimits(value: unknown, fallbackSlug = 'free'): PlanLimits {
  const parsed = planLimitsSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const fallback = DEFAULT_PLANS.find((plan) => plan.slug === fallbackSlug) ?? DEFAULT_PLANS[0]!;
  return fallback.limits;
}

export interface PlanSummary {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  limits: PlanLimits;
  features: string[];
}

export interface OrgUsage {
  workspaces: number;
  members: number;
  websites: number;
  storageBytes: number;
  forms: number;
  leads: number;
  domains: number;
}

export interface OrgBilling {
  plan: PlanSummary;
  subscription: {
    id: string;
    status: string;
    interval: string;
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
    trialEndsAt: Date | null;
    cancelAtPeriodEnd: boolean;
    provider: string;
  } | null;
  limits: PlanLimits;
  usage: OrgUsage;
}

export function serializePlan(plan: {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  limits: unknown;
  features: unknown;
}): PlanSummary {
  return {
    id: plan.id,
    slug: plan.slug,
    name: plan.name,
    tagline: plan.tagline,
    description: plan.description,
    priceMonthly: plan.priceMonthly,
    priceAnnual: plan.priceAnnual,
    currency: plan.currency,
    limits: parseLimits(plan.limits, plan.slug),
    features: Array.isArray(plan.features) ? plan.features.filter((item): item is string => typeof item === 'string') : [],
  };
}

function fallbackPlanSummary(): PlanSummary {
  const free = DEFAULT_PLANS.find((plan) => plan.slug === 'free')!;
  return {
    id: 'free',
    slug: free.slug,
    name: free.name,
    tagline: free.tagline,
    description: free.description,
    priceMonthly: free.priceMonthly,
    priceAnnual: free.priceAnnual,
    currency: 'usd',
    limits: free.limits,
    features: free.features,
  };
}

/** Real usage counters computed from persisted records (never cached or faked). */
export async function getOrgUsage(organizationId: string): Promise<OrgUsage> {
  const [workspaces, members, websites, storage, forms, leads, domains] = await Promise.all([
    db.workspace.count({ where: { organizationId, deletedAt: null } }),
    db.organizationMember.count({ where: { organizationId } }),
    db.website.count({ where: { organizationId, deletedAt: null } }),
    db.asset.aggregate({ where: { organizationId, deletedAt: null }, _sum: { sizeBytes: true } }),
    db.form.count({ where: { organizationId, deletedAt: null } }),
    db.lead.count({ where: { organizationId } }),
    db.domain.count({ where: { organizationId } }),
  ]);
  return {
    workspaces,
    members,
    websites,
    storageBytes: storage._sum.sizeBytes ?? 0,
    forms,
    leads,
    domains,
  };
}

/** Resolves the effective plan (subscription plan or the Free plan) and usage. */
export async function getOrgBilling(organizationId: string): Promise<OrgBilling> {
  const [subscription, usage] = await Promise.all([
    db.subscription.findUnique({ where: { organizationId }, include: { plan: true } }),
    getOrgUsage(organizationId),
  ]);

  let plan: PlanSummary;
  if (subscription && ['ACTIVE', 'TRIALING'].includes(subscription.status)) {
    plan = serializePlan(subscription.plan);
  } else {
    const freePlan = await db.plan.findUnique({ where: { slug: 'free' } });
    plan = freePlan ? serializePlan(freePlan) : fallbackPlanSummary();
  }

  return {
    plan,
    subscription: subscription
      ? {
          id: subscription.id,
          status: subscription.status,
          interval: subscription.interval,
          currentPeriodStart: subscription.currentPeriodStart,
          currentPeriodEnd: subscription.currentPeriodEnd,
          trialEndsAt: subscription.trialEndsAt,
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          provider: subscription.provider,
        }
      : null,
    limits: plan.limits,
    usage,
  };
}

type LimitKey = 'maxWorkspaces' | 'maxMembers' | 'maxWebsites' | 'maxStorageMb' | 'maxForms' | 'maxLeads';

const METRIC_CONFIG: Record<
  'workspaces' | 'members' | 'websites' | 'storageBytes' | 'forms' | 'leads',
  { limitKey: LimitKey; unit: string; noun: string; scale: number }
> = {
  workspaces: { limitKey: 'maxWorkspaces', unit: 'workspaces', noun: 'workspace', scale: 1 },
  members: { limitKey: 'maxMembers', unit: 'members', noun: 'member', scale: 1 },
  websites: { limitKey: 'maxWebsites', unit: 'websites', noun: 'website', scale: 1 },
  storageBytes: { limitKey: 'maxStorageMb', unit: 'MB', noun: 'MB of storage', scale: 1024 * 1024 },
  forms: { limitKey: 'maxForms', unit: 'forms', noun: 'form', scale: 1 },
  leads: { limitKey: 'maxLeads', unit: 'leads', noun: 'lead', scale: 1 },
};

export type PlanLimitedMetric = keyof typeof METRIC_CONFIG;

/**
 * Enforces a plan limit on the server. `increment` is the amount about to be added.
 * Unlimited plans (-1) always pass.
 */
export async function assertWithinPlanLimit(organizationId: string, metric: PlanLimitedMetric, increment = 1): Promise<void> {
  const billing = await getOrgBilling(organizationId);
  const config = METRIC_CONFIG[metric];
  const rawLimit = billing.limits[config.limitKey];
  if (rawLimit === UNLIMITED) return;

  const limitUnits = config.scale === 1 ? rawLimit : rawLimit;
  const currentUnits = config.scale === 1 ? billing.usage[metric] : billing.usage[metric];
  const nextValue = currentUnits + increment;

  if (nextValue > limitUnits) {
    const limitLabel = config.scale === 1 ? `${limitUnits}` : `${limitUnits} ${config.unit}`;
    throw Errors.planLimit(
      `Your ${billing.plan.name} plan is limited to ${limitLabel} ${config.unit}. Upgrade your plan to add more.`,
    );
  }
}

export function formatLimit(value: number, unit: string): string {
  return value === UNLIMITED ? `Unlimited ${unit}` : `${value.toLocaleString('en-US')} ${unit}`;
}
