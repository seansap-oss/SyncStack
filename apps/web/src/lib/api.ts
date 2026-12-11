import release from '../../package.json';

const buildId = process.env.NEXT_PUBLIC_STACKWIRE_BUILD_ID;
export const STACKWIRE_RELEASE = `v${release.version}${buildId ? ` · build ${buildId}` : ' · build ID unavailable'}`;

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:4000';

export const DEVELOPER_TOKEN_KEY = 'msb_dev_token';

export type CurrencyCode = 'AUD' | 'INR';

export interface StoreSettings {
  brandName: string;
  heroTitle: string;
  heroSubtitle: string;
  tagline: string;
  supportEmail: string;
  currency: CurrencyCode;
  menuItems: string[];
  upiId: string;
  upiQrImage: string;
  payidValue: string;
  payidType: 'Email' | 'Phone' | 'ABN';
  aiProvider?: 'anthropic' | 'openai' | 'gemini';
  aiModel?: string;
  hasAiKey?: boolean;
  footerText?: string;
  googleOAuthEnabled?: boolean;
  googleClientId?: string;
  hasGoogleSecret?: boolean;
  stripeEnabled?: boolean;
  hasStripeKey?: boolean;
  hasStripeWebhook?: boolean;
  stripeProPriceId?: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  price: number;
  priceAud: number;
  billingCycle: 'one-time' | 'monthly' | 'yearly';
  badge: string;
  features: string[];
  isActive: boolean;
}

export interface BrandedReceipt {
  orderId: string;
  orderNumber: string;
  brandName: string;
  supportEmail: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
    billingCycle: string;
  }>;
  totalAmount: number;
  currency: string;
  status: string;
  paymentMethod: string;
  paymentReference: string;
  lockedPaymentUri: string;
  notes: string;
  issuedAt: string;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { adminSecret?: string; apiKey?: string } = {}
): Promise<T> {
  const { adminSecret, apiKey, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (adminSecret) mergedHeaders['x-admin-secret'] = adminSecret;
  if (apiKey) mergedHeaders['x-api-key'] = apiKey;

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatPrice(amount: number, currency: string): string {
  if (currency === 'AUD') {
    return `A$${amount.toLocaleString('en-AU')}`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}
