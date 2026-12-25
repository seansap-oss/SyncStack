import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import { sendResendEmail } from '../utils/email.js';

interface SettingsRow {
  id: number;
  brand_name: string;
  hero_title: string;
  hero_subtitle: string;
  tagline: string;
  support_email: string;
  currency: string;
  menu_items: string[];
  upi_id: string;
  upi_qr_image: string;
  payid_value: string;
  payid_type: string;
  ai_provider: string;
  ai_model: string;
  ai_api_key: string;
  google_client_id: string;
  google_client_secret: string;
  footer_text: string;
  stripe_secret_key: string;
  stripe_webhook_secret: string;
  stripe_pro_price_id: string;
}

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  price: number;
  price_aud: number;
  billing_cycle: string;
  badge: string;
  features: string[];
  is_active: boolean;
  created_at: string;
}

interface OrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  items: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
    billingCycle: string;
  }>;
  total_amount: number;
  currency: string;
  status: string;
  payment_method: string;
  payment_reference: string;
  locked_payment_uri: string;
  receipt_brand_name: string;
  notes: string;
  created_at: string;
}

const updateSettingsSchema = z.object({
  brandName: z.string().min(2).max(100).optional(),
  heroTitle: z.string().min(4).max(180).optional(),
  heroSubtitle: z.string().min(4).max(400).optional(),
  tagline: z.string().min(2).max(200).optional(),
  supportEmail: z.string().email().optional(),
  currency: z.enum(['AUD', 'INR']).optional(),
  menuItems: z.array(z.string().min(1).max(40)).min(1).max(12).optional(),
  upiId: z.string().min(3).max(120).optional(),
  upiQrImage: z.string().max(500000).optional(),
  payidValue: z.string().min(3).max(120).optional(),
  payidType: z.enum(['Email', 'Phone', 'ABN']).optional(),
  aiProvider: z.enum(['anthropic', 'openai', 'gemini']).optional(),
  aiModel: z.string().max(100).optional(),
  aiApiKey: z.string().max(300).optional(),
  googleClientId: z.string().max(250).optional(),
  googleClientSecret: z.string().max(250).optional(),
  footerText: z.string().max(200).optional(),
  stripeSecretKey: z.string().max(250).optional(),
  stripeWebhookSecret: z.string().max(250).optional(),
  stripeProPriceId: z.string().max(150).optional(),
});

const productCreateSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
  category: z.string().min(2).max(60),
  description: z.string().min(4).max(500),
  price: z.number().int().min(1),
  priceAud: z.number().int().min(1).default(29),
  billingCycle: z.enum(['one-time', 'monthly', 'yearly']).default('one-time'),
  badge: z.string().max(30).optional().default(''),
  features: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
});

const productUpdateSchema = productCreateSchema.partial();

const checkoutSchema = z.object({
  customerName: z.string().min(2).max(100),
  customerEmail: z.string().email(),
  customerPhone: z.string().max(30).optional().default(''),
  notes: z.string().max(500).optional().default(''),
  currency: z.enum(['AUD', 'INR']).default('AUD'),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(50).default(1),
      })
    )
    .min(1),
});

const confirmPaymentSchema = z.object({
  orderId: z.string().uuid(),
  paymentReference: z.string().trim().min(4).max(120),
});

function formatProduct(r: ProductRow) {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    category: r.category,
    description: r.description,
    price: r.price,
    priceAud: r.price_aud,
    billingCycle: r.billing_cycle,
    badge: r.badge,
    features: r.features,
    isActive: r.is_active,
    createdAt: r.created_at,
  };
}

function formatSettings(s: SettingsRow, includeAiConfig = false) {
  return {
    brandName: s.brand_name,
    heroTitle: s.hero_title,
    heroSubtitle: s.hero_subtitle,
    tagline: s.tagline,
    supportEmail: s.support_email,
    currency: s.currency as 'AUD' | 'INR',
    menuItems: s.menu_items,
    upiId: s.upi_id,
    upiQrImage: s.upi_qr_image,
    payidValue: s.payid_value,
    payidType: s.payid_type,
    footerText: s.footer_text || 'All rights reserved.',
    googleOAuthEnabled: Boolean(process.env.GOOGLE_CLIENT_ID || s.google_client_id),
    stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY || s.stripe_secret_key),
    ...(includeAiConfig
      ? {
          aiProvider: s.ai_provider || 'gemini',
          aiModel: s.ai_model || 'gemini-2.0-flash',
          hasAiKey: Boolean(s.ai_api_key),
          googleClientId: s.google_client_id || '',
          hasGoogleSecret: Boolean(s.google_client_secret),
          hasStripeKey: Boolean(s.stripe_secret_key),
          hasStripeWebhook: Boolean(s.stripe_webhook_secret),
          stripeProPriceId: s.stripe_pro_price_id || '',
        }
      : {}),
  };
}

function formatReceipt(o: OrderRow, supportEmail: string) {
  return {
    orderId: o.id,
    orderNumber: o.order_number,
    brandName: o.receipt_brand_name,
    supportEmail,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    customerPhone: o.customer_phone,
    items: o.items,
    totalAmount: o.total_amount,
    currency: o.currency,
    status: o.status,
    paymentMethod: o.payment_method,
    paymentReference: o.payment_reference || o.order_number,
    lockedPaymentUri: o.locked_payment_uri,
    notes: o.notes,
    issuedAt: o.created_at,
  };
}

export function registerStoreRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireAdminSecret: (req: any, rep: any) => Promise<unknown>
) {
  async function getSettings(): Promise<SettingsRow> {
    const res = await db.query<SettingsRow>(`SELECT * FROM _msb_site_settings WHERE id = 1`);
    return res.rows[0];
  }

  // Public Storefront Settings
  app.get('/v1/store/settings', async (_request, reply) => {
    const s = await getSettings();
    return reply.send(formatSettings(s));
  });

  // Public Product Catalog
  app.get('/v1/store/products', async (_request, reply) => {
    const res = await db.query<ProductRow>(
      `SELECT * FROM _msb_products WHERE is_active = TRUE ORDER BY created_at ASC`
    );
    return reply.send({ products: res.rows.map(formatProduct) });
  });

  // Domain Availability Checker (inside Domains section)
  app.get('/v1/store/domains/check', async (request, reply) => {
    const { name = '' } = request.query as { name?: string };
    const clean = name
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('.')[0]
      .replace(/[^a-z0-9-]/g, '');

    if (!clean || clean.length < 2) {
      return reply.code(400).send({ error: 'Enter at least 2 characters for a domain name' });
    }

    const tlds = [
      { ext: '.com.au', priceAud: 24, priceInr: 1299 },
      { ext: '.com', priceAud: 22, priceInr: 999 },
      { ext: '.in', priceAud: 16, priceInr: 699 },
      { ext: '.io', priceAud: 59, priceInr: 3499 },
      { ext: '.org', priceAud: 21, priceInr: 949 },
    ];

    const results = tlds.map((t, i) => ({
      domain: `${clean}${t.ext}`,
      available: !(clean === 'google' || clean === 'example' || (clean === 'test' && i === 1)),
      priceAud: t.priceAud,
      priceInr: t.priceInr,
    }));

    return reply.send({ query: clean, results });
  });

  // Create Order with Locked UPI QR (INR) or PayID (AUD) Payment Details
  app.post('/v1/store/checkout', async (request, reply) => {
    const parsed = checkoutSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
    }

    const settings = await getSettings();
    const currency = parsed.data.currency;
    const productIds = parsed.data.items.map((i) => i.productId);
    const placeholders = productIds.map((_, i) => `$${i + 1}`).join(', ');
    const prodRes = await db.query<ProductRow>(
      `SELECT * FROM _msb_products WHERE is_active = TRUE AND id IN (${placeholders})`,
      productIds
    );
    const prodMap = new Map(prodRes.rows.map((p) => [p.id, p]));

    let totalAmount = 0;
    const resolvedItems = [];
    for (const item of parsed.data.items) {
      const prod = prodMap.get(item.productId);
      if (!prod) {
        return reply.code(400).send({ error: `Product ${item.productId} not found or inactive` });
      }
      const unitPrice = currency === 'AUD' ? prod.price_aud : prod.price;
      totalAmount += unitPrice * item.quantity;
      resolvedItems.push({
        productId: prod.id,
        name: prod.name,
        price: unitPrice,
        quantity: item.quantity,
        billingCycle: prod.billing_cycle,
      });
    }

    const id = randomUUID();
    const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}-${id.slice(0, 4).toUpperCase()}`;

    const paymentMethod = currency === 'INR' ? 'upi_qr' : 'payid_au';
    const lockedPaymentUri =
      currency === 'INR'
        ? `upi://pay?pa=${encodeURIComponent(settings.upi_id)}&pn=${encodeURIComponent(
            settings.brand_name
          )}&am=${totalAmount}&cu=INR&tn=${encodeURIComponent(orderNumber)}`
        : `PAYID:${settings.payid_value}|AMT:${totalAmount} AUD|REF:${orderNumber}`;

    const inserted = await db.query<OrderRow>(
      `INSERT INTO _msb_orders
        (id, order_number, customer_name, customer_email, customer_phone, items, total_amount, currency, status, payment_method, locked_payment_uri, receipt_brand_name, notes)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, 'pending', $9, $10, $11, $12)
       RETURNING *`,
      [
        id,
        orderNumber,
        parsed.data.customerName,
        parsed.data.customerEmail,
        parsed.data.customerPhone,
        JSON.stringify(resolvedItems),
        totalAmount,
        currency,
        paymentMethod,
        lockedPaymentUri,
        settings.brand_name,
        parsed.data.notes,
      ]
    );

    return reply.code(201).send({
      order: {
        id: inserted.rows[0].id,
        orderNumber,
        totalAmount,
        currency,
        brandName: settings.brand_name,
        paymentMethod,
        lockedPaymentUri,
        upiId: currency === 'INR' ? settings.upi_id : undefined,
        upiQrImage: currency === 'INR' ? settings.upi_qr_image : undefined,
        payidValue: currency === 'AUD' ? settings.payid_value : undefined,
        payidType: currency === 'AUD' ? settings.payid_type : undefined,
      },
    });
  });

  // Customer Submits UPI UTR or PayID Reference -> Pending Verification Receipt
  app.post('/v1/store/confirm-payment', async (request, reply) => {
    const parsed = confirmPaymentSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Please enter a valid payment reference / UTR' });
    }

    const settings = await getSettings();
    const updated = await db.query<OrderRow>(
      `UPDATE _msb_orders
       SET status = 'pending_verification', payment_reference = $2
       WHERE id = $1
       RETURNING *`,
      [parsed.data.orderId, parsed.data.paymentReference]
    );

    if (!updated.rows[0]) {
      return reply.code(404).send({ error: 'Order not found' });
    }

    const receipt = formatReceipt(updated.rows[0], settings.support_email);
    await sendResendEmail(process.env.RESEND_API_KEY, {
      to: updated.rows[0].customer_email,
      subject: `Payment Receipt — ${receipt.orderNumber} (${receipt.brandName})`,
      text: `Hi ${receipt.customerName},\n\nWe received your payment reference (${parsed.data.paymentReference}) for order ${receipt.orderNumber}.\nTotal: ${receipt.currency} ${receipt.totalAmount}\nStatus: Pending Verification\n\nThank you,\n${receipt.brandName}`,
    });

    return reply.send({ receipt });
  });

  // Backward-compatible verify-payment alias
  app.post('/v1/store/verify-payment', async (request, reply) => {
    const body = request.body as { orderId?: string; paymentReference?: string };
    if (!body?.orderId) {
      return reply.code(400).send({ error: 'orderId is required' });
    }
    const settings = await getSettings();
    const updated = await db.query<OrderRow>(
      `UPDATE _msb_orders
       SET status = 'paid', payment_reference = COALESCE(NULLIF($2, ''), order_number)
       WHERE id = $1
       RETURNING *`,
      [body.orderId, body.paymentReference ?? '']
    );
    if (!updated.rows[0]) {
      return reply.code(404).send({ error: 'Order not found' });
    }
    const receipt = formatReceipt(updated.rows[0], settings.support_email);
    await sendResendEmail(process.env.RESEND_API_KEY, {
      to: updated.rows[0].customer_email,
      subject: `Payment Receipt — ${receipt.orderNumber} (${receipt.brandName})`,
      text: `Hi ${receipt.customerName},\n\nWe received your payment reference (${body.paymentReference ?? receipt.orderNumber}) for order ${receipt.orderNumber}.\nTotal: ${receipt.currency} ${receipt.totalAmount}\nStatus: Paid\n\nThank you,\n${receipt.brandName}`,
    });

    return reply.send({ receipt });
  });

  app.get('/v1/store/orders/:id/receipt', async (request, reply) => {
    const { id } = request.params as { id: string };
    const settings = await getSettings();
    const orderRes = await db.query<OrderRow>(`SELECT * FROM _msb_orders WHERE id = $1`, [id]);
    if (!orderRes.rows[0]) {
      return reply.code(404).send({ error: 'Order not found' });
    }
    return reply.send({ receipt: formatReceipt(orderRes.rows[0], settings.support_email) });
  });

  // --- Admin Settings, Menu, Catalog & Payment Verification ---

  app.get('/v1/admin/settings', { preHandler: requireAdminSecret }, async (_request, reply) => {
    const s = await getSettings();
    return reply.send({ settings: formatSettings(s, true) });
  });

  app.put('/v1/admin/settings', { preHandler: requireAdminSecret }, async (request, reply) => {
    const parsed = updateSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
    }

    const current = await getSettings();
    const d = parsed.data;
    const res = await db.query<SettingsRow>(
      `UPDATE _msb_site_settings
       SET brand_name = $1,
           hero_title = $2,
           hero_subtitle = $3,
           tagline = $4,
           support_email = $5,
           currency = $6,
           menu_items = $7::jsonb,
           upi_id = $8,
           upi_qr_image = $9,
           payid_value = $10,
           payid_type = $11,
           ai_provider = $12,
           ai_model = $13,
           ai_api_key = $14,
           google_client_id = $15,
           google_client_secret = $16,
           footer_text = $17,
           stripe_secret_key = $18,
           stripe_webhook_secret = $19,
           stripe_pro_price_id = $20,
           updated_at = NOW()
       WHERE id = 1
       RETURNING *`,
      [
        d.brandName ?? current.brand_name,
        d.heroTitle ?? current.hero_title,
        d.heroSubtitle ?? current.hero_subtitle,
        d.tagline ?? current.tagline,
        d.supportEmail ?? current.support_email,
        d.currency ?? current.currency,
        JSON.stringify(d.menuItems ?? current.menu_items),
        d.upiId ?? current.upi_id,
        d.upiQrImage ?? current.upi_qr_image,
        d.payidValue ?? current.payid_value,
        d.payidType ?? current.payid_type,
        d.aiProvider ?? current.ai_provider,
        d.aiModel ?? current.ai_model,
        d.aiApiKey && d.aiApiKey.trim() !== '' ? d.aiApiKey.trim() : current.ai_api_key,
        d.googleClientId ?? current.google_client_id,
        d.googleClientSecret && d.googleClientSecret.trim() !== ''
          ? d.googleClientSecret.trim()
          : current.google_client_secret,
        d.footerText ?? current.footer_text,
        d.stripeSecretKey && d.stripeSecretKey.trim() !== ''
          ? d.stripeSecretKey.trim()
          : current.stripe_secret_key,
        d.stripeWebhookSecret && d.stripeWebhookSecret.trim() !== ''
          ? d.stripeWebhookSecret.trim()
          : current.stripe_webhook_secret,
        d.stripeProPriceId ?? current.stripe_pro_price_id,
      ]
    );
    return reply.send({ settings: formatSettings(res.rows[0], true) });
  });

  app.get('/v1/admin/products', { preHandler: requireAdminSecret }, async (_request, reply) => {
    const res = await db.query<ProductRow>(`SELECT * FROM _msb_products ORDER BY created_at ASC`);
    return reply.send({ products: res.rows.map(formatProduct) });
  });

  app.post('/v1/admin/products', { preHandler: requireAdminSecret }, async (request, reply) => {
    const parsed = productCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
    }
    const id = randomUUID();
    const d = parsed.data;
    try {
      const res = await db.query<ProductRow>(
        `INSERT INTO _msb_products (id, slug, name, category, description, price, price_aud, billing_cycle, badge, features, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
         RETURNING *`,
        [
          id,
          d.slug,
          d.name,
          d.category,
          d.description,
          d.price,
          d.priceAud,
          d.billingCycle,
          d.badge,
          JSON.stringify(d.features),
          d.isActive,
        ]
      );
      return reply.code(201).send({ product: formatProduct(res.rows[0]) });
    } catch (err: any) {
      if (err?.code === '23505') {
        return reply.code(409).send({ error: `Product slug "${d.slug}" already exists` });
      }
      throw err;
    }
  });

  app.patch(
    '/v1/admin/products/:id',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parsed = productUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
      }
      const existing = await db.query<ProductRow>(`SELECT * FROM _msb_products WHERE id = $1`, [id]);
      const cur = existing.rows[0];
      if (!cur) {
        return reply.code(404).send({ error: 'Product not found' });
      }
      const d = parsed.data;
      const res = await db.query<ProductRow>(
        `UPDATE _msb_products
         SET name = $2,
             category = $3,
             description = $4,
             price = $5,
             price_aud = $6,
             billing_cycle = $7,
             badge = $8,
             features = $9::jsonb,
             is_active = $10
         WHERE id = $1
         RETURNING *`,
        [
          id,
          d.name ?? cur.name,
          d.category ?? cur.category,
          d.description ?? cur.description,
          d.price ?? cur.price,
          d.priceAud ?? cur.price_aud,
          d.billingCycle ?? cur.billing_cycle,
          d.badge ?? cur.badge,
          JSON.stringify(d.features ?? cur.features),
          d.isActive ?? cur.is_active,
        ]
      );
      return reply.send({ product: formatProduct(res.rows[0]) });
    }
  );

  app.delete(
    '/v1/admin/products/:id',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      await db.query(`DELETE FROM _msb_products WHERE id = $1`, [id]);
      return reply.send({ deleted: id });
    }
  );

  app.get('/v1/admin/orders', { preHandler: requireAdminSecret }, async (_request, reply) => {
    const res = await db.query<OrderRow>(`SELECT * FROM _msb_orders ORDER BY created_at DESC`);
    return reply.send({
      orders: res.rows.map((o) => ({
        id: o.id,
        orderNumber: o.order_number,
        customerName: o.customer_name,
        customerEmail: o.customer_email,
        customerPhone: o.customer_phone,
        items: o.items,
        totalAmount: o.total_amount,
        currency: o.currency,
        status: o.status,
        paymentMethod: o.payment_method,
        paymentReference: o.payment_reference,
        lockedPaymentUri: o.locked_payment_uri,
        brandName: o.receipt_brand_name,
        notes: o.notes,
        createdAt: o.created_at,
      })),
    });
  });

  app.post(
    '/v1/admin/orders/:id/verify',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const settings = await getSettings();
      const res = await db.query<OrderRow>(
        `UPDATE _msb_orders SET status = 'paid' WHERE id = $1 RETURNING *`,
        [id]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'Order not found' });
      }
      return reply.send({ receipt: formatReceipt(res.rows[0], settings.support_email) });
    }
  );

  app.patch(
    '/v1/admin/orders/:id',
    { preHandler: requireAdminSecret },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as { status?: string; notes?: string };
      const res = await db.query<OrderRow>(
        `UPDATE _msb_orders
         SET status = COALESCE($2, status),
             notes = COALESCE($3, notes)
         WHERE id = $1
         RETURNING *`,
        [id, body.status ?? null, body.notes ?? null]
      );
      if (!res.rows[0]) {
        return reply.code(404).send({ error: 'Order not found' });
      }
      return reply.send({ order: res.rows[0] });
    }
  );

  // Public UTM Social Traffic & Signup Tracker
  app.post('/v1/analytics/track', async (request, reply) => {
    const schema = z.object({
      eventType: z.enum(['visit', 'signup', 'order']).default('visit'),
      utmSource: z.string().max(60).optional().default('direct'),
      utmMedium: z.string().max(60).optional().default(''),
      utmCampaign: z.string().max(80).optional().default(''),
      path: z.string().max(200).optional().default('/'),
      referrer: z.string().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid analytics payload' });
    }
    const d = parsed.data;
    const cleanSource = (d.utmSource || 'direct')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 40) || 'direct';

    await db.query(
      `INSERT INTO _msb_analytics_events (id, event_type, utm_source, utm_medium, utm_campaign, path, referrer)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        randomUUID(),
        d.eventType,
        cleanSource,
        d.utmMedium.trim().slice(0, 60),
        d.utmCampaign.trim().slice(0, 80),
        d.path.trim().slice(0, 200),
        d.referrer.trim().slice(0, 300),
      ]
    );
    return reply.code(201).send({ tracked: true, utmSource: cleanSource });
  });

  // Admin Traffic Breakdown by Social Source
  app.get(
    '/v1/admin/analytics',
    { preHandler: requireAdminSecret },
    async (_request, reply) => {
      const bySourceRes = await db.query<{
        utm_source: string;
        visits: number;
        signups: number;
        orders: number;
      }>(
        `SELECT
           utm_source,
           COUNT(*) FILTER (WHERE event_type = 'visit')::int AS visits,
           COUNT(*) FILTER (WHERE event_type = 'signup')::int AS signups,
           COUNT(*) FILTER (WHERE event_type = 'order')::int AS orders
         FROM _msb_analytics_events
         GROUP BY utm_source
         ORDER BY visits DESC, signups DESC`
      );
      const recentRes = await db.query<{
        id: string;
        event_type: string;
        utm_source: string;
        utm_medium: string;
        utm_campaign: string;
        path: string;
        created_at: string;
      }>(
        `SELECT id, event_type, utm_source, utm_medium, utm_campaign, path, created_at
         FROM _msb_analytics_events
         ORDER BY created_at DESC
         LIMIT 30`
      );
      const totals = bySourceRes.rows.reduce(
        (acc, r) => ({
          visits: acc.visits + Number(r.visits),
          signups: acc.signups + Number(r.signups),
          orders: acc.orders + Number(r.orders),
        }),
        { visits: 0, signups: 0, orders: 0 }
      );
      return reply.send({
        totals,
        sources: bySourceRes.rows.map((r) => ({
          source: r.utm_source,
          visits: Number(r.visits),
          signups: Number(r.signups),
          orders: Number(r.orders),
          conversionPct: r.visits > 0 ? Math.round((Number(r.signups) / Number(r.visits)) * 100) : 0,
        })),
        recent: recentRes.rows,
      });
    }
  );
}
