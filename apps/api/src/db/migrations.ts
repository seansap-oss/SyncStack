import type { DbClient } from './client.js';

const CORE_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS _msb_projects (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  anon_key TEXT NOT NULL UNIQUE,
  service_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS _msb_users (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'authenticated',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, email)
);

CREATE INDEX IF NOT EXISTS idx_msb_users_project_email
  ON _msb_users (project_id, email);

CREATE TABLE IF NOT EXISTS _msb_tables (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  schema_def JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, name)
);

CREATE TABLE IF NOT EXISTS _msb_project_templates (
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  template TEXT NOT NULL,
  PRIMARY KEY (project_id, template)
);

CREATE TABLE IF NOT EXISTS _msb_buckets (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, name)
);

CREATE TABLE IF NOT EXISTS _msb_objects (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  bucket_name TEXT NOT NULL,
  object_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, bucket_name, object_path)
);

CREATE TABLE IF NOT EXISTS _msb_site_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  brand_name TEXT NOT NULL DEFAULT 'Stackwire',
  hero_title TEXT NOT NULL DEFAULT 'All-in-One Cloud, Hosting, Software & Digital Growth',
  hero_subtitle TEXT NOT NULL DEFAULT 'Register domains, launch NVMe hosting, configure DNS, build custom web & ERP software, and grow with SEO & digital marketing.',
  tagline TEXT NOT NULL DEFAULT 'All-in-One Cloud & IT Solutions Provider',
  support_email TEXT NOT NULL DEFAULT 'support@stackwire.cloud',
  currency TEXT NOT NULL DEFAULT 'AUD',
  menu_items JSONB NOT NULL DEFAULT '["Domains","IT Hosting","DNS Configuration","Web Design","Software & ERP","SEO & Marketing"]'::jsonb,
  upi_id TEXT NOT NULL DEFAULT 'stackwire@upi',
  upi_qr_image TEXT NOT NULL DEFAULT '',
  payid_value TEXT NOT NULL DEFAULT 'pay@stackwire.com.au',
  payid_type TEXT NOT NULL DEFAULT 'Email',
  razorpay_key_id TEXT NOT NULL DEFAULT '',
  razorpay_key_secret TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS _msb_products (
  id UUID PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  price INTEGER NOT NULL,
  price_aud INTEGER NOT NULL DEFAULT 29,
  billing_cycle TEXT NOT NULL DEFAULT 'one-time',
  badge TEXT NOT NULL DEFAULT '',
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS _msb_orders (
  id UUID PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL,
  total_amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'AUD',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_method TEXT NOT NULL DEFAULT 'payid_au',
  payment_reference TEXT NOT NULL DEFAULT '',
  locked_payment_uri TEXT NOT NULL DEFAULT '',
  razorpay_order_id TEXT NOT NULL DEFAULT '',
  razorpay_payment_id TEXT NOT NULL DEFAULT '',
  receipt_brand_name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS _msb_policies (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL,
  select_rule TEXT NOT NULL DEFAULT 'public',
  insert_rule TEXT NOT NULL DEFAULT 'public',
  update_rule TEXT NOT NULL DEFAULT 'public',
  delete_rule TEXT NOT NULL DEFAULT 'public',
  owner_column TEXT NOT NULL DEFAULT 'user_id',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, table_name)
);

CREATE TABLE IF NOT EXISTS _msb_functions (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, slug)
);

CREATE TABLE IF NOT EXISTS _msb_logs (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES _msb_projects(id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_msb_logs_project_created
  ON _msb_logs (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS _msb_auth_tokens (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES _msb_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  token_type TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS _msb_realtime_messages (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  event TEXT NOT NULL,
  sender_id TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_msb_realtime_channel
  ON _msb_realtime_messages (project_id, channel, created_at DESC);

CREATE TABLE IF NOT EXISTS _msb_private_room_members (
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  room_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES _msb_users(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, room_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_msb_private_room_members_user ON _msb_private_room_members (user_id);

CREATE TABLE IF NOT EXISTS _msb_developers (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  plan_tier TEXT NOT NULL DEFAULT 'free',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS _msb_storage_blobs (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  bucket_name TEXT NOT NULL,
  object_path TEXT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, bucket_name, object_path)
);

CREATE TABLE IF NOT EXISTS _msb_backups (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES _msb_projects(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Manual snapshot',
  source TEXT NOT NULL DEFAULT 'manual',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS _msb_analytics_events (
  id UUID PRIMARY KEY,
  event_type TEXT NOT NULL,
  utm_source TEXT NOT NULL DEFAULT 'direct',
  utm_medium TEXT NOT NULL DEFAULT '',
  utm_campaign TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '/',
  referrer TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

const ALTER_UPGRADE_SQL = `
ALTER TABLE _msb_objects ADD COLUMN IF NOT EXISTS owner_id UUID;
ALTER TABLE _msb_projects ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'free';
ALTER TABLE _msb_projects ADD COLUMN IF NOT EXISTS never_pauses BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE _msb_projects ADD COLUMN IF NOT EXISTS single_device_auth BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE _msb_projects ADD COLUMN IF NOT EXISTS developer_id UUID REFERENCES _msb_developers(id) ON DELETE SET NULL;

ALTER TABLE _msb_users ADD COLUMN IF NOT EXISTS active_session_id TEXT NOT NULL DEFAULT '';

ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS google_client_id TEXT NOT NULL DEFAULT '';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS google_client_secret TEXT NOT NULL DEFAULT '';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS footer_text TEXT NOT NULL DEFAULT 'All rights reserved.';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS stripe_secret_key TEXT NOT NULL DEFAULT '';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS stripe_webhook_secret TEXT NOT NULL DEFAULT '';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS stripe_pro_price_id TEXT NOT NULL DEFAULT '';

ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS hero_title TEXT NOT NULL DEFAULT 'All-in-One Cloud, Hosting, Software & Digital Growth';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS hero_subtitle TEXT NOT NULL DEFAULT 'Register domains, launch NVMe hosting, configure DNS, build custom web & ERP software, and grow with SEO & digital marketing.';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS menu_items JSONB NOT NULL DEFAULT '["Domains","IT Hosting","DNS Configuration","Web Design","Software & ERP","SEO & Marketing"]'::jsonb;
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS upi_id TEXT NOT NULL DEFAULT 'nexacloud@upi';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS upi_qr_image TEXT NOT NULL DEFAULT '';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS payid_value TEXT NOT NULL DEFAULT 'pay@nexacloud.com.au';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS payid_type TEXT NOT NULL DEFAULT 'Email';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS ai_provider TEXT NOT NULL DEFAULT 'gemini';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS ai_model TEXT NOT NULL DEFAULT 'gemini-2.0-flash';
ALTER TABLE _msb_site_settings ADD COLUMN IF NOT EXISTS ai_api_key TEXT NOT NULL DEFAULT '';

ALTER TABLE _msb_products ADD COLUMN IF NOT EXISTS price_aud INTEGER NOT NULL DEFAULT 29;
ALTER TABLE _msb_products ADD COLUMN IF NOT EXISTS badge TEXT NOT NULL DEFAULT '';

ALTER TABLE _msb_orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'payid_au';
ALTER TABLE _msb_orders ADD COLUMN IF NOT EXISTS payment_reference TEXT NOT NULL DEFAULT '';
ALTER TABLE _msb_orders ADD COLUMN IF NOT EXISTS locked_payment_uri TEXT NOT NULL DEFAULT '';
`;

const DEFAULT_PRODUCTS = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    slug: 'it-hosting-pro',
    name: 'Cloud NVMe IT Hosting',
    category: 'IT Hosting',
    description: 'High-speed NVMe VPS & managed web hosting with SSL, daily backups, and 99.9% uptime.',
    price: 999,
    price_aud: 19,
    billing_cycle: 'monthly',
    badge: 'Most Popular',
    features: ['4 vCPU / 8 GB RAM NVMe', 'Free Wildcard SSL', 'Automated Daily Backups', '24/7 Server Monitoring'],
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    slug: 'domain-registration',
    name: 'Domain Name Registration',
    category: 'Domains',
    description: 'Register .com, .com.au, .in, .org, or .io domains with WHOIS privacy protection included.',
    price: 899,
    price_aud: 24,
    billing_cycle: 'yearly',
    badge: 'Instant Setup',
    features: ['1-Year Registration', 'Free WHOIS Privacy', 'Domain Lock & Auto-Renew', 'Instant Ownership Transfer'],
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    slug: 'dns-configuration',
    name: 'Managed DNS & Cloudflare Setup',
    category: 'DNS Configuration',
    description: 'Complete DNS setup: A, CNAME, MX, SPF/DKIM/DMARC email deliverability, and CDN routing.',
    price: 1499,
    price_aud: 49,
    billing_cycle: 'one-time',
    badge: '',
    features: ['Zero-Downtime Migration', 'SPF, DKIM & DMARC Setup', 'Anycast Edge DNS', 'SSL & Redirect Rules'],
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    slug: 'custom-web-design',
    name: 'Custom Web Design & Launch',
    category: 'Web Design',
    description: 'Modern, mobile-first Next.js / React business website or coaching portal tailored to your brand.',
    price: 14999,
    price_aud: 799,
    billing_cycle: 'one-time',
    badge: 'Best Value',
    features: ['Custom UI/UX Design', 'SEO & Mobile Optimized', 'Contact & Payment Forms', 'Admin Content Dashboard'],
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    slug: 'software-erp-suite',
    name: 'Custom Software & ERP Suite',
    category: 'Software & ERP',
    description: 'End-to-end ERP, Coaching LMS, CBT Exam Portal, Billing, and Inventory management system.',
    price: 29999,
    price_aud: 1499,
    billing_cycle: 'one-time',
    badge: 'Enterprise',
    features: ['Role-Based Admin & Staff', 'CBT / LMS / Billing Modules', 'Dedicated Postgres Database', 'API & Mobile Ready'],
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    slug: 'seo-digital-marketing',
    name: 'SEO & Digital Marketing',
    category: 'SEO & Marketing',
    description: 'Technical SEO, Google Ads management, local AU/IN ranking, and lead generation campaigns.',
    price: 7999,
    price_aud: 299,
    billing_cycle: 'monthly',
    badge: 'Growth',
    features: ['On-Page & Technical SEO', 'Google Search & Maps Ranking', 'Ad Campaign Optimization', 'Monthly Analytics Report'],
  },
  {
    id: '11111111-1111-4111-8111-111111111107',
    slug: 'managed-baas-api',
    name: 'My Super Base Cloud API',
    category: 'Backend & API',
    description: 'Dedicated multi-project BaaS instance with Auth, Postgres REST, Storage, and MCP AI access.',
    price: 1499,
    price_aud: 39,
    billing_cycle: 'monthly',
    badge: 'Developer',
    features: ['Unlimited Projects & Keys', 'Postgres + Auto REST API', 'Storage Buckets & SQL Studio', 'MCP & OpenAPI Ready'],
  },
];

export async function runMigrations(db: DbClient): Promise<void> {
  await db.exec(CORE_MIGRATION_SQL);
  await db.exec(ALTER_UPGRADE_SQL);

  await db.query(
    `INSERT INTO _msb_site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`
  );

  for (const p of DEFAULT_PRODUCTS) {
    await db.query(
      `INSERT INTO _msb_products (id, slug, name, category, description, price, price_aud, billing_cycle, badge, features)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       ON CONFLICT (slug) DO NOTHING`,
      [
        p.id,
        p.slug,
        p.name,
        p.category,
        p.description,
        p.price,
        p.price_aud,
        p.billing_cycle,
        p.badge,
        JSON.stringify(p.features),
      ]
    );
  }
}
