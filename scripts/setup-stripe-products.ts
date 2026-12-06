import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import Stripe from 'stripe';
import { BillingInterval, PlanTier, SAAS_PLAN_LIST } from '../src/config/plans.ts';

interface StripeWhoami {
  authenticated?: boolean;
  account_id?: string;
  display_name?: string;
  test_mode_key?: { available?: boolean };
  live_mode_key?: { available?: boolean };
}

interface CatalogProduct {
  id: string;
  name: string;
  active: boolean;
  metadata?: Record<string, string>;
}

interface CatalogPrice {
  id: string;
  active: boolean;
  currency: string;
  unit_amount: number | null;
  type: string;
  lookup_key?: string | null;
  recurring?: { interval?: string } | null;
  metadata?: Record<string, string>;
}

interface CatalogDriver {
  mode: 'sdk' | 'cli';
  listActiveProducts(): Promise<CatalogProduct[]>;
  createProduct(input: {
    name: string;
    description: string;
    tier: PlanTier;
  }): Promise<CatalogProduct>;
  listActivePricesForProduct(productId: string): Promise<CatalogPrice[]>;
  createRecurringPrice(input: {
    productId: string;
    tier: PlanTier;
    planName: string;
    interval: BillingInterval;
    unitAmountCents: number;
  }): Promise<CatalogPrice>;
}

function validateStripeApiKey(rawKey: string): string | null {
  const key = rawKey.trim();
  if (!key || key === 'sk_live_or_test_...') {
    return 'No Stripe API key provided.';
  }
  if (key.startsWith('mk_')) {
    return 'STRIPE_SECRET_KEY / STRIPE_API_KEY is a Stripe API key ID (mk_...) instead of a secret key. Replace it with a Restricted key (rk_test_... / rk_live_...) or Secret key (sk_test_... / sk_live_...).';
  }
  if (key.startsWith('pk_')) {
    return 'Provided key is a Publishable key (pk_...). Use a Restricted key (rk_...) or Secret key (sk_...).';
  }
  if (!/^(sk|rk)_[A-Za-z0-9_-]{10,}$/.test(key)) {
    return 'Invalid Stripe key format. Expected a Restricted key (rk_...) or Secret key (sk_...).';
  }
  return null;
}

function runStripeCliJson<T>(args: string[]): T {
  const stdout = execFileSync('stripe', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(stdout) as T;
}

function createSdkDriver(apiKey: string): CatalogDriver {
  const stripe = new Stripe(apiKey);
  return {
    mode: 'sdk',
    async listActiveProducts() {
      const products: CatalogProduct[] = [];
      for await (const product of stripe.products.list({ active: true, limit: 100 })) {
        products.push({
          id: product.id,
          name: product.name,
          active: product.active,
          metadata: product.metadata,
        });
      }
      return products;
    },
    async createProduct({ name, description, tier }) {
      const created = await stripe.products.create({
        name,
        description,
        metadata: {
          app: 'stagegrid-av',
          planTier: tier,
        },
      });
      return {
        id: created.id,
        name: created.name,
        active: created.active,
        metadata: created.metadata,
      };
    },
    async listActivePricesForProduct(productId) {
      const prices: CatalogPrice[] = [];
      for await (const price of stripe.prices.list({
        product: productId,
        active: true,
        limit: 100,
      })) {
        prices.push({
          id: price.id,
          active: price.active,
          currency: price.currency,
          unit_amount: price.unit_amount,
          type: price.type,
          lookup_key: price.lookup_key,
          recurring: price.recurring ? { interval: price.recurring.interval } : null,
          metadata: price.metadata,
        });
      }
      return prices;
    },
    async createRecurringPrice({ productId, tier, planName, interval, unitAmountCents }) {
      const stripeInterval = interval === 'annual' ? 'year' : 'month';
      const created = await stripe.prices.create({
        product: productId,
        currency: 'usd',
        unit_amount: unitAmountCents,
        recurring: { interval: stripeInterval },
        nickname: `${planName} (${interval === 'annual' ? 'Annual' : 'Monthly'})`,
        lookup_key: `stagegrid_av_${tier}_${interval}`,
        metadata: {
          app: 'stagegrid-av',
          planTier: tier,
          billingInterval: interval,
        },
      });
      return {
        id: created.id,
        active: created.active,
        currency: created.currency,
        unit_amount: created.unit_amount,
        type: created.type,
        lookup_key: created.lookup_key,
        recurring: created.recurring ? { interval: created.recurring.interval } : null,
        metadata: created.metadata,
      };
    },
  };
}

function createCliDriver(): CatalogDriver {
  return {
    mode: 'cli',
    async listActiveProducts() {
      const res = runStripeCliJson<{ data?: CatalogProduct[] }>([
        'products',
        'list',
        '--active',
        'true',
        '--limit',
        '100',
      ]);
      return res.data || [];
    },
    async createProduct({ name, description, tier }) {
      return runStripeCliJson<CatalogProduct>([
        'products',
        'create',
        '--name',
        name,
        '--description',
        description,
        '-d',
        'metadata[app]=stagegrid-av',
        '-d',
        `metadata[planTier]=${tier}`,
        '--confirm',
      ]);
    },
    async listActivePricesForProduct(productId) {
      const res = runStripeCliJson<{ data?: CatalogPrice[] }>([
        'prices',
        'list',
        '--product',
        productId,
        '--active',
        'true',
        '--limit',
        '100',
      ]);
      return res.data || [];
    },
    async createRecurringPrice({ productId, tier, planName, interval, unitAmountCents }) {
      const stripeInterval = interval === 'annual' ? 'year' : 'month';
      return runStripeCliJson<CatalogPrice>([
        'prices',
        'create',
        '--product',
        productId,
        '--currency',
        'usd',
        '--unit-amount',
        String(unitAmountCents),
        '--recurring.interval',
        stripeInterval,
        '--nickname',
        `${planName} (${interval === 'annual' ? 'Annual' : 'Monthly'})`,
        '-d',
        `lookup_key=stagegrid_av_${tier}_${interval}`,
        '-d',
        'metadata[app]=stagegrid-av',
        '-d',
        `metadata[planTier]=${tier}`,
        '-d',
        `metadata[billingInterval]=${interval}`,
        '--confirm',
      ]);
    },
  };
}

async function resolveDriver(): Promise<CatalogDriver> {
  const envKey = process.env.STRIPE_SECRET_KEY?.trim() || process.env.STRIPE_API_KEY?.trim() || '';
  if (envKey && envKey !== 'sk_live_or_test_...') {
    const issue = validateStripeApiKey(envKey);
    if (issue) {
      throw new Error(issue);
    }
    return createSdkDriver(envKey);
  }

  let whoami: StripeWhoami | null = null;
  try {
    whoami = runStripeCliJson<StripeWhoami>(['whoami', '--format', 'json']);
  } catch {
    whoami = null;
  }

  if (whoami?.authenticated && whoami.test_mode_key?.available) {
    console.log(
      `Using authenticated Stripe CLI session (${whoami.display_name || whoami.account_id || 'default'}).`
    );
    return createCliDriver();
  }

  throw new Error(
    [
      'Stripe CLI is not authenticated and no valid STRIPE_SECRET_KEY / STRIPE_API_KEY is present in this shell.',
      'Next steps:',
      '  1. Run `npm run stripe:login` (or `stripe login --non-interactive`) to authenticate this container, OR',
      '  2. Run `STRIPE_API_KEY=rk_test_... npm run stripe:setup-products` with a Restricted or Secret key.',
    ].join('\n')
  );
}

async function main() {
  const driver = await resolveDriver();
  const existingProducts = await driver.listActiveProducts();
  const envMappings: Array<{ envKey: string; priceId: string; status: string; label: string }> = [];

  for (const plan of SAAS_PLAN_LIST) {
    const expectedName = `StageGrid AV — ${plan.name} Plan`;
    let product = existingProducts.find(
      (item) =>
        (item.metadata?.planTier === plan.tier && item.metadata?.app === 'stagegrid-av') ||
        item.name === expectedName
    );

    let productStatus = 'reused';
    if (!product) {
      product = await driver.createProduct({
        name: expectedName,
        description: plan.tagline,
        tier: plan.tier,
      });
      productStatus = 'created';
    }

    console.log(`[Product] ${plan.name} (${product.id}) — ${productStatus}`);

    const existingPrices = await driver.listActivePricesForProduct(product.id);
    const intervals: Array<{ interval: BillingInterval; stripeInterval: 'month' | 'year'; usd: number }> = [
      { interval: 'monthly', stripeInterval: 'month', usd: plan.monthlyPriceUsd },
      { interval: 'annual', stripeInterval: 'year', usd: plan.annualTotalUsd },
    ];

    for (const item of intervals) {
      const unitAmountCents = item.usd * 100;
      const expectedLookup = `stagegrid_av_${plan.tier}_${item.interval}`;

      let price =
        existingPrices.find((candidate) => candidate.lookup_key === expectedLookup) ||
        existingPrices.find(
          (candidate) =>
            candidate.type === 'recurring' &&
            candidate.currency === 'usd' &&
            candidate.recurring?.interval === item.stripeInterval &&
            candidate.unit_amount === unitAmountCents
        );

      let priceStatus = 'reused';
      if (!price) {
        price = await driver.createRecurringPrice({
          productId: product.id,
          tier: plan.tier,
          planName: plan.name,
          interval: item.interval,
          unitAmountCents,
        });
        priceStatus = 'created';
      }

      const envKey = `STRIPE_PRICE_${plan.tier.toUpperCase()}_${item.interval.toUpperCase()}`;
      envMappings.push({
        envKey,
        priceId: price.id,
        status: priceStatus,
        label: `${plan.name} ${item.interval} ($${item.usd}/${item.stripeInterval === 'year' ? 'yr' : 'mo'})`,
      });
    }
  }

  console.log('\nProvisioned Price IDs (add to Settings -> Secrets or .env):');
  for (const row of envMappings) {
    console.log(`${row.envKey}="${row.priceId}" # ${row.label} [${row.status}]`);
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`\n[Stripe Catalog Setup Error]\n${message}`);
  process.exit(1);
});
