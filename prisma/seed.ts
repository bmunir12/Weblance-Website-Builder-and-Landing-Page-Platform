import 'dotenv/config';
import { hashPassword } from '../src/lib/auth/password';
import { db } from '../src/lib/db';
import { getEnv } from '../src/lib/env';
import { seedPlans } from '../src/lib/plans';

const TEMPLATE_CATEGORIES = [
  { slug: 'landing-pages', name: 'Landing Pages', description: 'High-converting single-page campaigns and product launches.', icon: 'Rocket', order: 0 },
  { slug: 'saas', name: 'SaaS & Software', description: 'Product marketing sites, feature pages and pricing.', icon: 'Layers', order: 1 },
  { slug: 'agency', name: 'Agency & Studio', description: 'Portfolio-led sites for studios, freelancers and consultancies.', icon: 'Briefcase', order: 2 },
  { slug: 'ecommerce', name: 'E-commerce', description: 'Storefronts, product drops and seasonal offers.', icon: 'ShoppingBag', order: 3 },
  { slug: 'local-business', name: 'Local Business', description: 'Restaurants, salons, clinics, gyms and professional services.', icon: 'MapPin', order: 4 },
  { slug: 'portfolio', name: 'Portfolio & Personal', description: 'Personal brands, resumes, photographers and creators.', icon: 'User', order: 5 },
  { slug: 'events', name: 'Events & Community', description: 'Conferences, meetups, webinars and community hubs.', icon: 'CalendarDays', order: 6 },
  { slug: 'education', name: 'Education & Courses', description: 'Course landing pages, schools and coaching programs.', icon: 'GraduationCap', order: 7 },
] as const;

const PLATFORM_SETTINGS = [
  { key: 'platform.name', value: { name: 'Weblance' } },
  { key: 'platform.supportEmail', value: { email: 'support@weblance.io' } },
  { key: 'signup.enabled', value: { enabled: true } },
  { key: 'announcement', value: { enabled: false, message: '' } },
] as const;

/**
 * Idempotent database seed: plans, template categories, platform settings and
 * the optional platform administrator. Safe to run repeatedly.
 */
export async function seed(): Promise<void> {
  // 1. Plan catalogue
  await seedPlans();
  console.log('  ✓ plans');

  // 2. Template categories
  for (const category of TEMPLATE_CATEGORIES) {
    await db.templateCategory.upsert({
      where: { slug: category.slug },
      create: { ...category },
      update: { name: category.name, description: category.description, icon: category.icon, order: category.order },
    });
  }
  console.log(`  ✓ template categories (${TEMPLATE_CATEGORIES.length})`);

  // 3. Platform settings
  for (const setting of PLATFORM_SETTINGS) {
    await db.platformSetting.upsert({
      where: { key: setting.key },
      create: { key: setting.key, value: setting.value },
      update: {},
    });
  }
  console.log(`  ✓ platform settings (${PLATFORM_SETTINGS.length})`);

  // 4. Platform administrator (only when SEED_ADMIN_PASSWORD is configured)
  const env = getEnv();
  const adminEmail = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const adminPassword = env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    if (adminPassword.length < 10) {
      console.warn('  ! SEED_ADMIN_PASSWORD is shorter than 10 characters; admin account not seeded.');
    } else {
      const existing = await db.user.findUnique({ where: { email: adminEmail } });
      const passwordHash = existing ? null : await hashPassword(adminPassword);
      const admin = await db.user.upsert({
        where: { email: adminEmail },
        create: {
          email: adminEmail,
          name: env.SEED_ADMIN_NAME || 'Weblance Admin',
          passwordHash,
          emailVerifiedAt: new Date(),
          isPlatformAdmin: true,
          theme: 'light',
          notificationPrefs: {
            create: [
              { category: 'security', inApp: true, email: true },
              { category: 'team', inApp: true, email: true },
              { category: 'billing', inApp: true, email: true },
              { category: 'websites', inApp: true, email: true },
              { category: 'forms', inApp: true, email: true },
              { category: 'product', inApp: true, email: false },
            ],
          },
        },
        update: { isPlatformAdmin: true, emailVerifiedAt: new Date() },
      });
      console.log(`  ✓ platform admin (${admin.email})`);
    }
  } else {
    console.log('  - platform admin skipped (SEED_ADMIN_PASSWORD not set)');
  }
}

async function main(): Promise<void> {
  console.log('Seeding Weblance database…');
  await seed();
  console.log('Seed complete.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
