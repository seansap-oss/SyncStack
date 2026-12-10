import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DbClient } from '../db/client.js';
import { verifyToken } from '../utils/crypto.js';

interface BillingSettings {
  brand_name: string;
  stripe_secret_key: string;
  stripe_webhook_secret: string;
  stripe_pro_price_id: string;
}

export function registerBillingRoutes(
  app: FastifyInstance,
  db: DbClient,
  config: AppConfig
) {
  app.post('/v1/billing/stripe-checkout', async (request, reply) => {
    const auth = request.headers.authorization;
    if (!auth?.startsWith('Bearer ')) {
      return reply.code(401).send({ error: 'Missing developer Bearer token' });
    }
    let devId = '';
    let devEmail = '';
    try {
      const decoded = verifyToken(auth.slice(7).trim(), config.jwtSecret);
      if (decoded.projectId !== '__platform_dev__') {
        return reply.code(401).send({ error: 'Invalid developer token' });
      }
      devId = decoded.sub;
      devEmail = decoded.email;
    } catch {
      return reply.code(401).send({ error: 'Invalid or expired developer token' });
    }

    const sRes = await db.query<BillingSettings>(
      `SELECT brand_name, stripe_secret_key, stripe_pro_price_id FROM _msb_site_settings WHERE id = 1`
    );
    const settings = sRes.rows[0];
    const stripeKey = process.env.STRIPE_SECRET_KEY || settings?.stripe_secret_key || '';
    if (!stripeKey) {
      return reply.code(400).send({
        error: 'Stripe is not configured yet. Add Stripe Secret Key in Admin Settings or pay via PayID/UPI.',
      });
    }

    const { planTier = 'pro', successUrl = 'https://web-topaz-one-56paatjo65.vercel.app/dashboard?upgraded=1', cancelUrl = 'https://web-topaz-one-56paatjo65.vercel.app/dashboard' } =
      (request.body ?? {}) as { planTier?: 'pro' | 'custom'; successUrl?: string; cancelUrl?: string };

    const unitAmountCents = planTier === 'custom' ? 4900 : 1600; // $16/mo Pro or $49/mo Custom
    const params = new URLSearchParams({
      mode: 'subscription',
      success_url: successUrl,
      cancel_url: cancelUrl,
      customer_email: devEmail,
      'metadata[developerId]': devId,
      'metadata[planTier]': planTier,
    });

    if (planTier === 'pro' && settings?.stripe_pro_price_id) {
      params.set('line_items[0][price]', settings.stripe_pro_price_id);
      params.set('line_items[0][quantity]', '1');
    } else {
      params.set('line_items[0][price_data][currency]', 'usd');
      params.set('line_items[0][price_data][unit_amount]', String(unitAmountCents));
      params.set('line_items[0][price_data][recurring][interval]', 'month');
      params.set(
        'line_items[0][price_data][product_data][name]',
        `${settings?.brand_name ?? 'Stackwire'} ${planTier.toUpperCase()} Plan`
      );
      params.set('line_items[0][quantity]', '1');
    }

    const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });

    if (!stripeResp.ok) {
      return reply.code(502).send({ error: `Stripe error: ${await stripeResp.text()}` });
    }
    const session = (await stripeResp.json()) as { id: string; url: string };
    return reply.send({ sessionId: session.id, url: session.url });
  });

  app.post('/v1/billing/stripe-webhook', async (request, reply) => {
    const sigHeader = request.headers['stripe-signature'] as string | undefined;
    const sRes = await db.query<BillingSettings>(
      `SELECT stripe_webhook_secret FROM _msb_site_settings WHERE id = 1`
    );
    const webhookSecret =
      process.env.STRIPE_WEBHOOK_SECRET || sRes.rows[0]?.stripe_webhook_secret || '';

    const event = request.body as {
      type?: string;
      data?: { object?: { metadata?: { developerId?: string; planTier?: string } } };
    };

    if (webhookSecret && sigHeader) {
      const parts = Object.fromEntries(
        sigHeader.split(',').map((kv) => kv.split('=') as [string, string])
      );
      const rawBody = JSON.stringify(request.body);
      const expected = createHmac('sha256', webhookSecret)
        .update(`${parts.t}.${rawBody}`)
        .digest('hex');
      const a = Buffer.from(parts.v1 ?? '');
      const b = Buffer.from(expected);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return reply.code(400).send({ error: 'Invalid Stripe webhook signature' });
      }
    }

    if (event?.type === 'checkout.session.completed') {
      const meta = event.data?.object?.metadata;
      if (meta?.developerId && meta?.planTier) {
        await db.query(`UPDATE _msb_developers SET plan_tier = $1 WHERE id = $2`, [
          meta.planTier,
          meta.developerId,
        ]);
        await db.query(`UPDATE _msb_projects SET plan_tier = $1 WHERE developer_id = $2`, [
          meta.planTier,
          meta.developerId,
        ]);
      }
    }

    return reply.send({ received: true });
  });
}
