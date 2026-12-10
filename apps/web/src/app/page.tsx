'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  Database,
  Globe,
  Layers,
  Lock,
  Megaphone,
  MessageCircle,
  Printer,
  Search,
  Send,
  Server,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  apiFetch,
  formatPrice,
  type BrandedReceipt,
  type CurrencyCode,
  type Product,
  type StoreSettings,
} from '@/lib/api';

interface CartItem {
  product: Product;
  quantity: number;
}

interface PendingOrder {
  id: string;
  orderNumber: string;
  totalAmount: number;
  currency: CurrencyCode;
  brandName: string;
  paymentMethod: 'upi_qr' | 'payid_au';
  lockedPaymentUri: string;
  upiId?: string;
  upiQrImage?: string;
  payidValue?: string;
  payidType?: string;
}

interface DomainResult {
  domain: string;
  available: boolean;
  priceAud: number;
  priceInr: number;
}

const CATEGORY_GRADIENT: Record<string, string> = {
  'IT Hosting': 'from-violet-500/25 via-fuchsia-500/15 to-transparent border-violet-500/30',
  Domains: 'from-cyan-500/25 via-sky-500/15 to-transparent border-cyan-500/30',
  'DNS Configuration': 'from-emerald-500/25 via-teal-500/15 to-transparent border-emerald-500/30',
  'Web Design': 'from-pink-500/25 via-rose-500/15 to-transparent border-pink-500/30',
  'Software & ERP': 'from-amber-500/25 via-orange-500/15 to-transparent border-amber-500/30',
  'SEO & Marketing': 'from-indigo-500/25 via-blue-500/15 to-transparent border-indigo-500/30',
  'Backend & API': 'from-emerald-500/25 via-cyan-500/15 to-transparent border-emerald-500/30',
};

export default function StorefrontPage() {
  const router = useRouter();
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function startCopyrightHold() {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      router.push('/studio');
    }, 5000);
  }

  function cancelCopyrightHold() {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }
  const [settings, setSettings] = useState<StoreSettings>({
    brandName: 'Stackwire',
    heroTitle: 'All-in-One Cloud, Hosting, Software & Digital Growth',
    heroSubtitle:
      'Register domains, launch NVMe hosting, configure DNS, build custom web & ERP software, and grow with SEO & digital marketing.',
    tagline: 'All-in-One Cloud & IT Solutions Provider',
    supportEmail: 'support@stackwire.cloud',
    currency: 'AUD',
    menuItems: [
      'Domains',
      'IT Hosting',
      'DNS Configuration',
      'Web Design',
      'Software & ERP',
      'SEO & Marketing',
    ],
    upiId: 'stackwire@upi',
    upiQrImage: '',
    payidValue: 'pay@stackwire.com.au',
    payidType: 'Email',
  });

  const [currency, setCurrency] = useState<CurrencyCode>('AUD');
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  // Domain search (inside Domains section only)
  const [domainInput, setDomainInput] = useState('');
  const [domainResults, setDomainResults] = useState<DomainResult[]>([]);
  const [domainLoading, setDomainLoading] = useState(false);

  // Checkout state
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [pendingOrder, setPendingOrder] = useState<PendingOrder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [receipt, setReceipt] = useState<BrandedReceipt | null>(null);

  // Floating AI Assistant
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'bot'; text: string }>>([
    { role: 'bot', text: 'Hi! Ask me about domains, NVMe hosting, LMS/ERP software, or pricing.' },
  ]);

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg) return;
    setChatMessages((prev) => [...prev, { role: 'user', text: msg }]);
    setChatInput('');
    setChatLoading(true);
    try {
      const res = await apiFetch<{ reply: string }>('/v1/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: msg }),
      });
      setChatMessages((prev) => [...prev, { role: 'bot', text: res.reply }]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        { role: 'bot', text: 'Unable to reach AI assistant right now.' },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  useEffect(() => {
    apiFetch<StoreSettings>('/v1/store/settings')
      .then((s) => {
        setSettings(s);
        setCurrency(s.currency);
      })
      .catch(() => {});
    apiFetch<{ products: Product[] }>('/v1/store/products')
      .then((d) => setProducts(d.products))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (pendingOrder?.paymentMethod === 'upi_qr' && pendingOrder.lockedPaymentUri) {
      QRCode.toDataURL(pendingOrder.lockedPaymentUri, { width: 220, margin: 2 })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(''));
    } else {
      setQrDataUrl('');
    }
  }, [pendingOrder]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...cats];
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'All') return products;
    return products.filter((p) => p.category === selectedCategory);
  }, [products, selectedCategory]);

  const getUnitPrice = (p: Product) => (currency === 'AUD' ? p.priceAud : p.price);

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + getUnitPrice(item.product) * item.quantity, 0),
    [cart, currency]
  );

  function addToCart(product: Product, noteText?: string) {
    if (noteText) {
      setNotes((prev) => (prev ? `${prev}, ${noteText}` : noteText));
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setPendingOrder(null);
    setCartOpen(true);
  }

  function removeFromCart(productId: string) {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  }

  async function handleDomainSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!domainInput.trim()) return;
    setDomainLoading(true);
    try {
      const res = await apiFetch<{ results: DomainResult[] }>(
        `/v1/store/domains/check?name=${encodeURIComponent(domainInput.trim())}`
      );
      setDomainResults(res.results);
    } catch {
      setDomainResults([]);
    } finally {
      setDomainLoading(false);
    }
  }

  function handleSelectDomain(domain: string) {
    const domainProd =
      products.find((p) => p.category === 'Domains') ?? products[0];
    if (domainProd) {
      addToCart(domainProd, `Domain: ${domain}`);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    setCheckoutError('');
    setCheckoutLoading(true);

    try {
      const res = await apiFetch<{ order: PendingOrder }>('/v1/store/checkout', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          customerEmail,
          customerPhone,
          notes,
          currency,
          items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        }),
      });
      setPendingOrder(res.order);
    } catch (err: any) {
      setCheckoutError(err?.message ?? 'Could not create order');
    } finally {
      setCheckoutLoading(false);
    }
  }

  async function handleConfirmPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingOrder || !paymentReference.trim()) return;
    setCheckoutError('');
    setCheckoutLoading(true);
    try {
      const res = await apiFetch<{ receipt: BrandedReceipt }>('/v1/store/confirm-payment', {
        method: 'POST',
        body: JSON.stringify({
          orderId: pendingOrder.id,
          paymentReference: paymentReference.trim(),
        }),
      });
      setReceipt(res.receipt);
      setCart([]);
      setPendingOrder(null);
      setPaymentReference('');
      setCartOpen(false);
    } catch (err: any) {
      setCheckoutError(err?.message ?? 'Payment confirmation failed');
    } finally {
      setCheckoutLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#080a12] text-zinc-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#080a12]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 text-white shadow-lg shadow-violet-500/25">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-white">
                {settings.brandName}
              </span>
              <span className="ml-2 hidden rounded-full bg-gradient-to-r from-violet-500/20 to-cyan-500/20 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300 ring-1 ring-cyan-400/30 lg:inline-block">
                All-in-One Cloud
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-5 text-xs font-medium text-zinc-300 lg:flex">
            {settings.menuItems.map((item) => (
              <a
                key={item}
                href={item.toLowerCase().includes('domain') ? '#domains' : '#products'}
                onClick={() => {
                  if (categories.includes(item)) setSelectedCategory(item);
                }}
                className="transition hover:text-cyan-300"
              >
                {item}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            {/* AUD / INR Switcher */}
            <div className="flex rounded-lg border border-white/10 bg-white/5 p-0.5 text-xs">
              <button
                onClick={() => setCurrency('AUD')}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  currency === 'AUD'
                    ? 'bg-gradient-to-r from-violet-500 to-cyan-500 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                AUD $
              </button>
              <button
                onClick={() => setCurrency('INR')}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  currency === 'INR'
                    ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                INR ₹
              </button>
            </div>

            <Link
              href="/dashboard"
              className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              Client Sign In / Cloud
            </Link>

            <button
              onClick={() => setCartOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 via-fuchsia-500 to-pink-500 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-fuchsia-500/25 transition hover:opacity-90"
            >
              <ShoppingCart className="h-4 w-4" />
              <span>({cart.reduce((s, i) => s + i.quantity, 0)})</span>
            </button>
          </div>
        </div>
      </header>

      {/* Vibrant All-in-One Cloud Hero Section (No domain search here!) */}
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-violet-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 top-10 h-96 w-96 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-fuchsia-500/15 blur-3xl" />

        <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-16 lg:grid-cols-2 lg:py-20">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/15 px-3.5 py-1.5 text-xs font-semibold text-violet-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              {settings.tagline}
            </div>
            <h1 className="bg-gradient-to-r from-white via-cyan-100 to-violet-200 bg-clip-text text-4xl font-extrabold leading-tight tracking-tight text-transparent sm:text-5xl">
              {settings.heroTitle}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-300">
              {settings.heroSubtitle}
            </p>

            <div className="mt-8 flex flex-wrap gap-3.5">
              <a
                href="#products"
                className="rounded-xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-pink-500 px-6 py-3 text-sm font-bold text-white shadow-xl shadow-violet-500/25 transition hover:opacity-95"
              >
                Explore All IT Services
              </a>
              <a
                href="#domains"
                className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-6 py-3 text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/20"
              >
                Find Your Domain
              </a>
            </div>

            <div className="mt-8 grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="font-bold text-emerald-400">99.9% Uptime</div>
                <div className="text-zinc-400">NVMe Cloud Hosting</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="font-bold text-cyan-300">AU &amp; IN Pay</div>
                <div className="text-zinc-400">PayID &amp; UPI QR</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="font-bold text-pink-300">Custom ERP</div>
                <div className="text-zinc-400">Web, LMS &amp; SEO</div>
              </div>
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-1 rounded-3xl bg-gradient-to-tr from-violet-500 via-cyan-400 to-pink-500 opacity-40 blur-lg" />
            <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#0f1424] shadow-2xl">
              <img
                src="/images/hero-cloud.jpg"
                alt="All-in-One Cloud Hosting, Domains, Software and IT Solutions"
                className="h-auto w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Domains Section (Domain Search lives here!) */}
      <section
        id="domains"
        className="border-b border-white/10 bg-gradient-to-r from-cyan-950/30 via-[#0b1020] to-violet-950/30 py-14"
      >
        <div className="mx-auto max-w-5xl px-6">
          <div className="rounded-3xl border border-cyan-400/25 bg-[#0d1324]/90 p-6 shadow-xl sm:p-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300">
                  <Globe className="h-4 w-4" />
                  Domains &amp; DNS Center
                </div>
                <h2 className="mt-1 text-2xl font-extrabold text-white">
                  Search &amp; Register Your Domain Name
                </h2>
                <p className="text-xs text-zinc-400">
                  Instant availability check for .com.au, .com, .in, .io, and .org with free DNS setup.
                </p>
              </div>
            </div>

            <form onSubmit={handleDomainSearch} className="mt-5 flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-3 h-4 w-4 text-zinc-400" />
                <input
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="Enter your brand or domain name (e.g. mycoaching)"
                  className="w-full rounded-xl border border-white/15 bg-[#080a12] py-2.5 pl-10 pr-4 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>
              <button
                type="submit"
                disabled={domainLoading}
                className="rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-6 py-2.5 text-sm font-bold text-zinc-950 transition hover:opacity-90"
              >
                {domainLoading ? 'Checking...' : 'Check Domain'}
              </button>
            </form>

            {domainResults.length > 0 && (
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {domainResults.map((d) => (
                  <div
                    key={d.domain}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#080a12] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{d.domain}</div>
                      <div className={d.available ? 'text-emerald-400' : 'text-rose-400'}>
                        {d.available ? 'Available' : 'Taken'}
                      </div>
                    </div>
                    {d.available && (
                      <button
                        onClick={() => handleSelectDomain(d.domain)}
                        className="rounded-lg bg-cyan-400/15 px-3 py-1.5 font-semibold text-cyan-300 ring-1 ring-cyan-400/30 hover:bg-cyan-400/25"
                      >
                        {formatPrice(currency === 'AUD' ? d.priceAud : d.priceInr, currency)} + Add
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Colorful Products & Services Catalog */}
      <section id="products" className="mx-auto max-w-7xl px-6 py-16">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-3xl font-extrabold text-white">
              Complete IT, Software &amp; Marketing Solutions
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Showing prices in <strong className="text-white">{currency}</strong> &mdash; pay
              directly via {currency === 'INR' ? 'UPI / Dynamic QR Code' : 'Australian PayID'}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === cat
                    ? 'bg-gradient-to-r from-violet-500 to-cyan-500 text-white shadow-md'
                    : 'border border-white/10 bg-white/5 text-zinc-300 hover:border-white/25'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((product) => {
            const grad =
              CATEGORY_GRADIENT[product.category] ??
              'from-violet-500/20 to-transparent border-white/15';
            return (
              <div
                key={product.id}
                className={`flex flex-col justify-between rounded-2xl border bg-gradient-to-b ${grad} bg-[#0e1220] p-6 shadow-lg transition hover:-translate-y-0.5`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-white">
                      {product.category}
                    </span>
                    {product.badge ? (
                      <span className="rounded-full bg-gradient-to-r from-amber-400 to-pink-500 px-2.5 py-0.5 text-[11px] font-bold text-zinc-950">
                        {product.badge}
                      </span>
                    ) : (
                      <span className="text-xs uppercase text-zinc-400">{product.billingCycle}</span>
                    )}
                  </div>

                  <h3 className="mt-4 text-xl font-bold text-white">{product.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                    {product.description}
                  </p>

                  <ul className="mt-5 space-y-2">
                    {product.features.map((feat) => (
                      <li key={feat} className="flex items-center gap-2 text-xs text-zinc-200">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
                  <div>
                    <span className="text-2xl font-extrabold text-white">
                      {formatPrice(getUnitPrice(product), currency)}
                    </span>
                    <span className="ml-1 text-xs text-zinc-400">
                      {product.billingCycle === 'monthly'
                        ? '/mo'
                        : product.billingCycle === 'yearly'
                        ? '/yr'
                        : ''}
                    </span>
                  </div>
                  <button
                    onClick={() => addToCart(product)}
                    className="rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2 text-xs font-bold text-zinc-950 shadow transition hover:opacity-90"
                  >
                    Buy Now
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* BaaS SaaS Pricing ($0 Free vs $16/mo Pro) */}
      <section className="border-t border-white/10 bg-gradient-to-b from-[#0b1020] to-[#080a12] py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="text-center">
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/30">
              Stackwire Cloud SaaS
            </span>
            <h2 className="mt-3 text-3xl font-extrabold text-white">
              Same Developer Experience &mdash; $6 Cheaper on Pro
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Postgres, Auth, Storage, Realtime, Edge Functions &amp; AI Copilot. 3 free projects
              with 14-day pause, or $19/mo Pro with unlimited projects and never-pause.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {[
              {
                name: 'Free Starter',
                price: '$0',
                sub: '/month',
                highlight: false,
                features: [
                  '3 Free Projects (vs 2 on Supabase)',
                  '14-Day Inactivity Pause (2x longer than Supabase)',
                  '500 MB Postgres + 1 GB Storage',
                  '50,000 Monthly Active Users + AI MCP',
                ],
              },
              {
                name: 'Pro Plan (Save $6)',
                price: '$19',
                sub: '/month (vs $25 elsewhere)',
                highlight: true,
                features: [
                  'Unlimited Projects & Never Pauses',
                  '8 GB Postgres + 100 GB Storage',
                  '100,000 MAU + 1-Device Anti-Piracy Lock',
                  'Daily Backups & Priority Claude / GPT / Gemini Copilot',
                ],
              },
              {
                name: 'Custom / Enterprise',
                price: '$49+',
                sub: '/month',
                highlight: false,
                features: [
                  'Dedicated Hostinger / VPS / AWS Cluster',
                  '100 GB+ DB & 1 TB+ Storage',
                  'White-Label Studio & Custom Domain',
                  '24/7 Priority Engineering Support',
                ],
              },
            ].map((tier) => (
              <div
                key={tier.name}
                className={`flex flex-col justify-between rounded-2xl border p-6 ${
                  tier.highlight
                    ? 'border-emerald-400/50 bg-gradient-to-b from-emerald-500/15 to-[#0d1221] shadow-xl shadow-emerald-500/10'
                    : 'border-white/10 bg-[#0d1221]'
                }`}
              >
                <div>
                  <div className="text-sm font-bold text-white">{tier.name}</div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-4xl font-extrabold text-emerald-400">{tier.price}</span>
                    <span className="text-xs text-zinc-400">{tier.sub}</span>
                  </div>
                  <ul className="mt-5 space-y-2 text-xs text-zinc-300">
                    {tier.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/dashboard"
                  className={`mt-6 block rounded-xl py-2.5 text-center text-xs font-bold transition ${
                    tier.highlight
                      ? 'bg-emerald-400 text-zinc-950 hover:bg-emerald-300'
                      : 'border border-white/15 bg-white/5 text-white hover:bg-white/10'
                  }`}
                >
                  Launch {tier.name}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer (Hold © for 5 seconds to open Admin) */}
      <footer className="border-t border-white/10 bg-[#06080f] py-8 text-xs text-zinc-400">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-6 sm:flex-row">
          <span
            onMouseDown={startCopyrightHold}
            onMouseUp={cancelCopyrightHold}
            onMouseLeave={cancelCopyrightHold}
            onTouchStart={startCopyrightHold}
            onTouchEnd={cancelCopyrightHold}
            className="select-none cursor-default"
          >
            &copy; {new Date().getFullYear()} {settings.brandName}.{' '}
            {settings.footerText ?? 'All rights reserved.'}
          </span>
          <span>Support: {settings.supportEmail}</span>
        </div>
      </footer>

      {/* Cart + Locked UPI QR / PayID Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-md flex-col border-l border-white/15 bg-[#0c101d] p-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h3 className="text-lg font-bold text-white">
                {pendingOrder ? 'Complete Bank Payment' : `Your Order (${currency})`}
              </h3>
              <button
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4">
              {!pendingOrder ? (
                <>
                  {cart.length === 0 ? (
                    <div className="py-12 text-center text-sm text-zinc-500">
                      Your cart is empty. Select a service to begin.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {cart.map((item) => (
                        <div
                          key={item.product.id}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3"
                        >
                          <div>
                            <div className="text-sm font-semibold text-white">
                              {item.product.name}
                            </div>
                            <div className="text-xs text-zinc-400">
                              {formatPrice(getUnitPrice(item.product), currency)} &times;{' '}
                              {item.quantity}
                            </div>
                          </div>
                          <button
                            onClick={() => removeFromCart(item.product.id)}
                            className="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}

                      <form onSubmit={handleCreateOrder} className="mt-5 space-y-3">
                        <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                          Customer Details
                        </div>
                        <input
                          required
                          placeholder="Full Name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                        />
                        <input
                          required
                          type="email"
                          placeholder="Email Address (for receipt)"
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                        />
                        <input
                          placeholder="Phone / WhatsApp (optional)"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                        />
                        <textarea
                          placeholder="Domain name or project notes (optional)"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          rows={2}
                          className="w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                        />

                        {checkoutError && (
                          <div className="rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-300">
                            {checkoutError}
                          </div>
                        )}

                        <div className="border-t border-white/10 pt-4">
                          <div className="mb-3 flex items-center justify-between text-sm">
                            <span className="text-zinc-400">Total ({currency})</span>
                            <span className="text-xl font-extrabold text-white">
                              {formatPrice(cartTotal, currency)}
                            </span>
                          </div>
                          <button
                            type="submit"
                            disabled={checkoutLoading}
                            className="w-full rounded-xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-500 py-3 text-sm font-bold text-white shadow-lg"
                          >
                            {checkoutLoading
                              ? 'Generating Locked Payment...'
                              : currency === 'INR'
                              ? 'Pay via UPI & QR Code'
                              : 'Pay via Australian PayID'}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </>
              ) : (
                <form onSubmit={handleConfirmPayment} className="space-y-4">
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                    <Lock className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      Locked payment for <strong>{pendingOrder.orderNumber}</strong> &mdash;{' '}
                      <strong>{formatPrice(pendingOrder.totalAmount, pendingOrder.currency)}</strong>
                    </span>
                  </div>

                  {pendingOrder.paymentMethod === 'upi_qr' ? (
                    <div className="space-y-3 rounded-2xl border border-white/15 bg-[#080a12] p-4 text-center">
                      <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                        Scan &amp; Pay with Any UPI App (India)
                      </div>
                      {qrDataUrl && (
                        <img
                          src={qrDataUrl}
                          alt="Locked UPI Payment QR"
                          className="mx-auto rounded-xl bg-white p-2"
                        />
                      )}
                      <div className="rounded-lg bg-white/5 p-2.5 text-left text-xs">
                        <div className="text-zinc-400">Synced UPI ID (Locked)</div>
                        <div className="flex items-center justify-between font-mono font-bold text-emerald-300">
                          <span>{pendingOrder.upiId}</span>
                          <button
                            type="button"
                            onClick={() => navigator.clipboard.writeText(pendingOrder.upiId ?? '')}
                            className="text-zinc-400 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <a
                        href={pendingOrder.lockedPaymentUri}
                        className="inline-block w-full rounded-lg bg-emerald-500/20 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30"
                      >
                        Open UPI App Directly
                      </a>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-white/15 bg-[#080a12] p-4 text-xs">
                      <div className="font-bold uppercase tracking-wider text-cyan-300">
                        PayID Bank Transfer (Any Australian Bank)
                      </div>
                      <div className="rounded-lg bg-white/5 p-3">
                        <div className="text-zinc-400">PayID ({pendingOrder.payidType})</div>
                        <div className="mt-1 flex items-center justify-between font-mono text-sm font-bold text-cyan-300">
                          <span>{pendingOrder.payidValue}</span>
                          <button
                            type="button"
                            onClick={() =>
                              navigator.clipboard.writeText(pendingOrder.payidValue ?? '')
                            }
                            className="text-zinc-400 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/5 p-3">
                        <div className="text-zinc-400">Exact Amount &amp; Reference</div>
                        <div className="mt-1 font-mono font-bold text-white">
                          {formatPrice(pendingOrder.totalAmount, 'AUD')} &mdash; Ref:{' '}
                          {pendingOrder.orderNumber}
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-zinc-300">
                      {pendingOrder.paymentMethod === 'upi_qr'
                        ? 'Enter UPI UTR / Transaction ID'
                        : 'Enter PayID Transfer Reference'}
                    </label>
                    <input
                      required
                      minLength={4}
                      placeholder={
                        pendingOrder.paymentMethod === 'upi_qr'
                          ? 'e.g. 429102938475'
                          : 'e.g. NPP-994821'
                      }
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none focus:border-emerald-400"
                    />
                  </div>

                  {checkoutError && (
                    <div className="rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-300">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={checkoutLoading}
                    className="w-full rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-3 text-sm font-bold text-zinc-950"
                  >
                    {checkoutLoading ? 'Confirming...' : 'Confirm Payment & Generate Receipt'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Branded Official Receipt Modal */}
      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0d1221] p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Cloud className="h-5 w-5 text-cyan-400" />
                  <span className="text-lg font-extrabold text-white">{receipt.brandName}</span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">Official Payment Receipt</p>
              </div>
              <button
                onClick={() => setReceipt(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-zinc-500">Order Number</div>
                <div className="font-mono font-bold text-white">{receipt.orderNumber}</div>
              </div>
              <div>
                <div className="text-zinc-500">Payment Reference / UTR</div>
                <div className="font-mono text-cyan-300">{receipt.paymentReference}</div>
              </div>
              <div>
                <div className="text-zinc-500">Billed To</div>
                <div className="text-white">{receipt.customerName}</div>
                <div className="text-zinc-400">{receipt.customerEmail}</div>
              </div>
              <div>
                <div className="text-zinc-500">Status</div>
                <span className="inline-block rounded bg-emerald-500/20 px-2 py-0.5 font-bold uppercase text-emerald-300">
                  {receipt.status.replace('_', ' ')}
                </span>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-white/10 bg-[#080a12] p-3">
              {receipt.items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between py-1.5 text-xs text-zinc-200"
                >
                  <span>
                    {item.name} &times; {item.quantity}
                  </span>
                  <span className="font-semibold">
                    {formatPrice(item.price * item.quantity, receipt.currency)}
                  </span>
                </div>
              ))}
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2 text-sm font-extrabold text-white">
                <span>Total ({receipt.currency})</span>
                <span>{formatPrice(receipt.totalAmount, receipt.currency)}</span>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <span className="text-[11px] text-zinc-400">
                Issued by {receipt.brandName} ({receipt.supportEmail})
              </span>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating AI Support Assistant */}
      <div className="fixed bottom-5 right-5 z-40">
        {chatOpen ? (
          <div className="flex h-96 w-80 flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d1221] shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-3 text-xs font-bold text-white">
              <span>{settings.brandName} AI Assistant</span>
              <button onClick={() => setChatOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
              {chatMessages.map((m, i) => (
                <div
                  key={i}
                  className={`rounded-xl px-3 py-2 whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'ml-6 bg-violet-500/25 text-white'
                      : 'mr-6 bg-white/10 text-zinc-200'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {chatLoading && <div className="text-zinc-400">Thinking...</div>}
            </div>
            <form onSubmit={handleSendChat} className="flex gap-2 border-t border-white/10 p-2.5">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about hosting, ERP..."
                className="flex-1 rounded-lg border border-white/15 bg-[#080a12] px-2.5 py-1.5 text-xs text-white outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-cyan-400 px-2.5 py-1.5 text-zinc-950"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        ) : (
          <button
            onClick={() => setChatOpen(true)}
            className="flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-500 to-cyan-500 px-4 py-3 text-xs font-bold text-white shadow-xl shadow-violet-500/30 hover:opacity-95"
          >
            <MessageCircle className="h-4 w-4" />
            <span>AI Support</span>
          </button>
        )}
      </div>
    </div>
  );
}
