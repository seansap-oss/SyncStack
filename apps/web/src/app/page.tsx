'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Globe,
  Lock,
  MessageCircle,
  Moon,
  Printer,
  Search,
  Send,
  ShoppingCart,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEVELOPER_TOKEN_KEY,
  STACKWIRE_RELEASE,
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

export default function StorefrontPage() {
  const router = useRouter();
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Minimalist Japanese Off-White (Washi) default, with optional Dark (Sumi) toggle
  const [darkMode, setDarkMode] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);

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
    heroTitle: 'Calm, AI-Native Backend & Cloud Infrastructure',
    heroSubtitle:
      'Built for VibeCoders and modern teams. Connect your AI coder with one prompt, or order domains, hosting, DNS, web design, and custom ERP software.',
    tagline: 'Crafted Infrastructure for VibeCoders & Growing Businesses',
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
    {
      role: 'bot',
      text: 'Hello! Ask me about VibeCoder AI setup, domains, hosting, LMS/ERP software, or pricing.',
    },
  ]);

  useEffect(() => {
    // Capture UTM source/medium/campaign once per session for social tracking
    try {
      const params = new URLSearchParams(window.location.search);
      const urlSource = params.get('utm_source');
      const urlMedium = params.get('utm_medium') ?? '';
      const urlCampaign = params.get('utm_campaign') ?? '';
      if (urlSource) {
        window.localStorage.setItem(
          'stackwire_utm',
          JSON.stringify({ utmSource: urlSource, utmMedium: urlMedium, utmCampaign: urlCampaign })
        );
      }
      if (!window.sessionStorage.getItem('stackwire_visit_tracked')) {
        window.sessionStorage.setItem('stackwire_visit_tracked', '1');
        const savedRaw = window.localStorage.getItem('stackwire_utm');
        const saved = savedRaw ? JSON.parse(savedRaw) : {};
        apiFetch('/v1/analytics/track', {
          method: 'POST',
          body: JSON.stringify({
            eventType: 'visit',
            utmSource: urlSource || saved.utmSource || 'direct',
            utmMedium: urlMedium || saved.utmMedium || '',
            utmCampaign: urlCampaign || saved.utmCampaign || '',
            path: window.location.pathname,
            referrer: document.referrer || '',
          }),
        }).catch(() => {});
      }
    } catch {
      // Ignore analytics errors
    }

    let sessionCheck: AbortController | undefined;

    async function checkDeveloperSession() {
      sessionCheck?.abort();
      const token = window.localStorage.getItem(DEVELOPER_TOKEN_KEY);
      if (!token) {
        setIsSignedIn(false);
        return;
      }

      sessionCheck = new AbortController();
      const { signal } = sessionCheck;
      try {
        await apiFetch('/v1/dev/me', {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        });
        if (!signal.aborted && window.localStorage.getItem(DEVELOPER_TOKEN_KEY) === token) {
          setIsSignedIn(true);
        }
      } catch {
        if (!signal.aborted && window.localStorage.getItem(DEVELOPER_TOKEN_KEY) === token) {
          setIsSignedIn(false);
        }
      }
    }

    function onStorage(event: StorageEvent) {
      if (
        event.storageArea === window.localStorage &&
        (event.key === DEVELOPER_TOKEN_KEY || event.key === null)
      ) {
        setIsSignedIn(false);
        void checkDeveloperSession();
      }
    }

    void checkDeveloperSession();
    window.addEventListener('focus', checkDeveloperSession);
    window.addEventListener('storage', onStorage);
    return () => {
      sessionCheck?.abort();
      window.removeEventListener('focus', checkDeveloperSession);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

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
    const domainProd = products.find((p) => p.category === 'Domains') ?? products[0];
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

  // Theme tokens (Japanese Washi Off-White default vs Sumi Dark)
  const t = darkMode
    ? {
        page: 'bg-[#0C0E13] text-[#F3F2EE]',
        header: 'border-[#222632] bg-[#0C0E13]/90',
        surface: 'bg-[#141821] border-[#262B38]',
        subtleSurface: 'bg-[#191E29] border-[#262B38]',
        muted: 'text-[#9CA3AF]',
        accentBg: 'bg-[#34D399] text-[#0A0D12] hover:bg-[#6EE7B7]',
        accentText: 'text-[#34D399]',
        pillActive: 'bg-[#F3F2EE] text-[#0C0E13]',
        pillIdle: 'border-[#262B38] bg-[#141821] text-[#D1D5DB] hover:border-[#3E4556]',
        input: 'border-[#2A3040] bg-[#0C0E13] text-[#F3F2EE]',
        border: 'border-[#222632]',
      }
    : {
        page: 'bg-[#F6F4EF] text-[#1C1B18]',
        header: 'border-[#E5E1D8] bg-[#F6F4EF]/90',
        surface: 'bg-[#FFFFFF] border-[#E5E1D8]',
        subtleSurface: 'bg-[#EFECE4] border-[#E0DBD0]',
        muted: 'text-[#615E55]',
        accentBg: 'bg-[#244D40] text-[#F6F4EF] hover:bg-[#1C3D33]',
        accentText: 'text-[#244D40]',
        pillActive: 'bg-[#1C1B18] text-[#F6F4EF]',
        pillIdle: 'border-[#DDD8CE] bg-[#FFFFFF] text-[#4A4842] hover:border-[#1C1B18]',
        input: 'border-[#D8D3C8] bg-[#FAF9F6] text-[#1C1B18]',
        border: 'border-[#E5E1D8]',
      };

  return (
    <div className={`min-h-screen transition-colors duration-300 ${t.page}`}>
      {/* Minimalist Header */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md ${t.header}`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-serif font-bold ${t.surface}`}
            >
              S
            </div>
            <div>
              <span className="font-serif text-2xl tracking-tight">{settings.brandName}</span>
            </div>
          </div>

          <nav className={`hidden items-center gap-6 text-xs font-medium lg:flex ${t.muted}`}>
            {settings.menuItems.map((item) => (
              <a
                key={item}
                href={item.toLowerCase().includes('domain') ? '#domains' : '#products'}
                onClick={() => {
                  if (categories.includes(item)) setSelectedCategory(item);
                }}
                className="transition hover:opacity-75"
              >
                {item}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            {/* Washi Light / Sumi Dark Toggle */}
            <button
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? 'Switch to Japanese Off-White Mode' : 'Switch to Dark Mode'}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${t.pillIdle}`}
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>

            {/* AUD / INR Switcher */}
            <div className={`flex rounded-lg border p-0.5 text-xs ${t.surface}`}>
              <button
                onClick={() => setCurrency('AUD')}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  currency === 'AUD' ? t.pillActive : t.muted
                }`}
              >
                AUD
              </button>
              <button
                onClick={() => setCurrency('INR')}
                className={`rounded-md px-2.5 py-1 font-semibold transition ${
                  currency === 'INR' ? t.pillActive : t.muted
                }`}
              >
                INR
              </button>
            </div>

            <Link
              href="/dashboard"
              className={`flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${t.pillIdle}`}
            >
              {isSignedIn && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
              <span>{isSignedIn ? 'Open Studio' : 'Client Sign In'}</span>
            </Link>

            <button
              onClick={() => setCartOpen(true)}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${t.accentBg}`}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>({cart.reduce((s, i) => s + i.quantity, 0)})</span>
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Hero Section with Real Photography */}
      <section className={`border-b ${t.border}`}>
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 py-16 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-6">
            <div
              className={`mb-5 inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium ${t.subtleSurface}`}
            >
              <Sparkles className={`h-3.5 w-3.5 ${t.accentText}`} />
              <span>{settings.tagline}</span>
            </div>
            <h1 className="font-serif text-4xl leading-[1.12] tracking-tight sm:text-6xl">
              {settings.heroTitle}
            </h1>
            <p className={`mt-5 max-w-xl text-base leading-relaxed ${t.muted}`}>
              {settings.heroSubtitle}
            </p>

            <div className="mt-8 flex flex-wrap gap-3.5">
              <Link
                href="/dashboard"
                className={`rounded-xl px-6 py-3 text-sm font-semibold transition ${t.accentBg}`}
              >
                Start Free — VibeCoder Cloud
              </Link>
              <a
                href="#products"
                className={`rounded-xl border px-6 py-3 text-sm font-semibold transition ${t.pillIdle}`}
              >
                Explore Services
              </a>
            </div>

            <div className={`mt-10 grid grid-cols-3 gap-4 border-t pt-6 text-xs ${t.border}`}>
              <div>
                <div className="font-semibold">1-Prompt AI Setup</div>
                <div className={`mt-0.5 ${t.muted}`}>Built-in MCP &amp; OpenAPI</div>
              </div>
              <div>
                <div className="font-semibold">3 Free Projects</div>
                <div className={`mt-0.5 ${t.muted}`}>14-day inactivity window</div>
              </div>
              <div>
                <div className="font-semibold">AU PayID &amp; IN UPI</div>
                <div className={`mt-0.5 ${t.muted}`}>Instant branded receipts</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className={`overflow-hidden rounded-2xl border p-2 shadow-sm ${t.surface}`}>
              <img
                src="/images/hero-vibecoder.jpg"
                alt="Developer building with Stackwire AI-native backend in a calm workspace"
                className="h-auto w-full rounded-xl object-cover"
              />
              <div className={`flex items-center justify-between px-3 py-2.5 text-xs ${t.muted}`}>
                <span>VibeCoder &amp; AI-Native Backend Ready</span>
                <span className="font-mono">/llms.txt &middot; /v1/mcp</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Domains Section (Domain Search lives here) */}
      <section id="domains" className={`border-b py-14 ${t.border}`}>
        <div className="mx-auto max-w-5xl px-6">
          <div className={`rounded-2xl border p-6 sm:p-8 ${t.surface}`}>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
              <Globe className={`h-4 w-4 ${t.accentText}`} />
              <span>Domains &amp; DNS Center</span>
            </div>
            <h2 className="mt-2 font-serif text-3xl tracking-tight">
              Search &amp; Register Your Domain Name
            </h2>
            <p className={`mt-1 text-xs ${t.muted}`}>
              Instant availability for .com.au, .com, .in, .io, and .org with managed DNS setup.
            </p>

            <form onSubmit={handleDomainSearch} className="mt-5 flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className={`absolute left-3.5 top-3 h-4 w-4 ${t.muted}`} />
                <input
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="Enter your brand or domain name (e.g. stackwire)"
                  className={`w-full rounded-xl border py-2.5 pl-10 pr-4 text-sm outline-none ${t.input}`}
                />
              </div>
              <button
                type="submit"
                disabled={domainLoading}
                className={`rounded-xl px-6 py-2.5 text-sm font-semibold transition ${t.accentBg}`}
              >
                {domainLoading ? 'Checking...' : 'Check Domain'}
              </button>
            </form>

            {domainResults.length > 0 && (
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {domainResults.map((d) => (
                  <div
                    key={d.domain}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${t.subtleSurface}`}
                  >
                    <div>
                      <div className="font-semibold">{d.domain}</div>
                      <div className={d.available ? t.accentText : 'text-rose-500'}>
                        {d.available ? 'Available' : 'Taken'}
                      </div>
                    </div>
                    {d.available && (
                      <button
                        onClick={() => handleSelectDomain(d.domain)}
                        className={`rounded-lg px-3 py-1.5 font-semibold ${t.accentBg}`}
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

      {/* Products & Services Catalog */}
      <section id="products" className="mx-auto max-w-7xl px-6 py-16">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-serif text-3xl tracking-tight sm:text-4xl">
              IT, Software &amp; Digital Services
            </h2>
            <p className={`mt-1 text-sm ${t.muted}`}>
              Prices shown in <strong>{currency}</strong> &mdash; pay directly via{' '}
              {currency === 'INR' ? 'UPI / Dynamic QR Code' : 'Australian PayID'}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-lg border px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedCategory === cat ? t.pillActive : t.pillIdle
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((product) => (
            <div
              key={product.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 transition hover:shadow-md ${t.surface}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${t.subtleSurface}`}
                  >
                    {product.category}
                  </span>
                  {product.badge ? (
                    <span className={`text-xs font-semibold ${t.accentText}`}>{product.badge}</span>
                  ) : (
                    <span className={`text-xs uppercase ${t.muted}`}>{product.billingCycle}</span>
                  )}
                </div>

                <h3 className="mt-4 text-lg font-semibold">{product.name}</h3>
                <p className={`mt-2 text-sm leading-relaxed ${t.muted}`}>{product.description}</p>

                <ul className="mt-5 space-y-2">
                  {product.features.map((feat) => (
                    <li key={feat} className="flex items-center gap-2 text-xs">
                      <CheckCircle2 className={`h-4 w-4 shrink-0 ${t.accentText}`} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className={`mt-6 flex items-center justify-between border-t pt-4 ${t.border}`}>
                <div>
                  <span className="text-2xl font-bold">
                    {formatPrice(getUnitPrice(product), currency)}
                  </span>
                  <span className={`ml-1 text-xs ${t.muted}`}>
                    {product.billingCycle === 'monthly'
                      ? '/mo'
                      : product.billingCycle === 'yearly'
                      ? '/yr'
                      : ''}
                  </span>
                </div>
                <button
                  onClick={() => addToCart(product)}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${t.accentBg}`}
                >
                  Buy Now
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Cloud SaaS Pricing (No Competitor Names) */}
      <section className={`border-t py-16 ${t.border}`}>
        <div className="mx-auto max-w-7xl px-6">
          <div className="text-center">
            <span
              className={`inline-block rounded-full border px-3.5 py-1 text-xs font-medium ${t.subtleSurface}`}
            >
              {settings.brandName} Cloud Platform
            </span>
            <h2 className="mt-3 font-serif text-3xl tracking-tight sm:text-4xl">
              Competitive Market Pricing &mdash; Built for VibeCoders
            </h2>
            <p className={`mx-auto mt-2 max-w-2xl text-sm ${t.muted}`}>
              Full PostgreSQL, Auth, Storage, Realtime, Edge Functions, and built-in AI MCP so any
              AI coder can configure and deploy your backend in seconds.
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
                  '3 Free Projects Included',
                  '14-Day Inactivity Window',
                  '500 MB Postgres + 1 GB Storage',
                  '50,000 Monthly Active Users + AI MCP',
                ],
              },
              {
                name: 'Pro Plan',
                price: '$19',
                sub: '/month · Best Market Value',
                highlight: true,
                features: [
                  'Unlimited Projects & Never Pauses',
                  '8 GB Postgres + 100 GB Storage',
                  '100,000 MAU + 1-Device Content Lock',
                  'Daily Backups & Priority AI Copilot',
                ],
              },
              {
                name: 'Custom / Enterprise',
                price: '$49+',
                sub: '/month',
                highlight: false,
                features: [
                  'Dedicated VPS / Cloud Cluster',
                  '100 GB+ DB & 1 TB+ Storage',
                  'White-Label Studio & Custom Domain',
                  '24/7 Priority Engineering Support',
                ],
              },
            ].map((tier) => (
              <div
                key={tier.name}
                className={`flex flex-col justify-between rounded-2xl border p-6 ${
                  tier.highlight ? `${t.surface} ring-1 ring-[#244D40]/40 shadow-md` : t.surface
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">{tier.name}</div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className={`font-serif text-4xl ${t.accentText}`}>{tier.price}</span>
                    <span className={`text-xs ${t.muted}`}>{tier.sub}</span>
                  </div>
                  <ul className="mt-5 space-y-2 text-xs">
                    {tier.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <CheckCircle2 className={`h-4 w-4 shrink-0 ${t.accentText}`} />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/dashboard"
                  className={`mt-6 block rounded-xl py-2.5 text-center text-xs font-semibold transition ${
                    tier.highlight ? t.accentBg : `border ${t.pillIdle}`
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
      <footer className={`border-t py-8 text-xs ${t.border} ${t.muted}`}>
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-6 sm:flex-row">
          <span
            onMouseDown={startCopyrightHold}
            onMouseUp={cancelCopyrightHold}
            onMouseLeave={cancelCopyrightHold}
            onTouchStart={startCopyrightHold}
            onTouchEnd={cancelCopyrightHold}
            className="select-none cursor-default"
          >
            &copy; {new Date().getFullYear()} StackWire · {STACKWIRE_RELEASE}.{' '}
            {settings.footerText ?? 'All rights reserved.'}
          </span>
          <span>Support: {settings.supportEmail}</span>
        </div>
      </footer>

      {/* Cart + Locked UPI QR / PayID Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm">
          <div className={`flex h-full w-full max-w-md flex-col border-l p-6 ${t.surface}`}>
            <div className={`flex items-center justify-between border-b pb-4 ${t.border}`}>
              <h3 className="font-serif text-xl">
                {pendingOrder ? 'Complete Bank Payment' : `Your Order (${currency})`}
              </h3>
              <button
                onClick={() => setCartOpen(false)}
                className={`rounded-lg p-1.5 ${t.muted}`}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4">
              {!pendingOrder ? (
                <>
                  {cart.length === 0 ? (
                    <div className={`py-12 text-center text-sm ${t.muted}`}>
                      Your cart is empty. Select a service to begin.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {cart.map((item) => (
                        <div
                          key={item.product.id}
                          className={`flex items-center justify-between rounded-xl border p-3 ${t.subtleSurface}`}
                        >
                          <div>
                            <div className="text-sm font-semibold">{item.product.name}</div>
                            <div className={`text-xs ${t.muted}`}>
                              {formatPrice(getUnitPrice(item.product), currency)} &times;{' '}
                              {item.quantity}
                            </div>
                          </div>
                          <button
                            onClick={() => removeFromCart(item.product.id)}
                            className="rounded p-1.5 text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}

                      <form onSubmit={handleCreateOrder} className="mt-5 space-y-3">
                        <div className="text-xs font-semibold uppercase tracking-wider">
                          Customer Details
                        </div>
                        <input
                          required
                          placeholder="Full Name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${t.input}`}
                        />
                        <input
                          required
                          type="email"
                          placeholder="Email Address (for receipt)"
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${t.input}`}
                        />
                        <input
                          placeholder="Phone / WhatsApp (optional)"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${t.input}`}
                        />
                        <textarea
                          placeholder="Domain name or project notes (optional)"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          rows={2}
                          className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${t.input}`}
                        />

                        {checkoutError && (
                          <div className="rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-500">
                            {checkoutError}
                          </div>
                        )}

                        <div className={`border-t pt-4 ${t.border}`}>
                          <div className="mb-3 flex items-center justify-between text-sm">
                            <span className={t.muted}>Total ({currency})</span>
                            <span className="text-xl font-bold">
                              {formatPrice(cartTotal, currency)}
                            </span>
                          </div>
                          <button
                            type="submit"
                            disabled={checkoutLoading}
                            className={`w-full rounded-xl py-3 text-sm font-semibold ${t.accentBg}`}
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
                  <div
                    className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${t.subtleSurface}`}
                  >
                    <Lock className={`h-4 w-4 shrink-0 ${t.accentText}`} />
                    <span>
                      Locked payment for <strong>{pendingOrder.orderNumber}</strong> &mdash;{' '}
                      <strong>{formatPrice(pendingOrder.totalAmount, pendingOrder.currency)}</strong>
                    </span>
                  </div>

                  {pendingOrder.paymentMethod === 'upi_qr' ? (
                    <div
                      className={`space-y-3 rounded-2xl border p-4 text-center ${t.subtleSurface}`}
                    >
                      <div className="text-xs font-semibold uppercase tracking-wider">
                        Scan &amp; Pay with Any UPI App (India)
                      </div>
                      {qrDataUrl && (
                        <img
                          src={qrDataUrl}
                          alt="Locked UPI Payment QR"
                          className="mx-auto rounded-xl bg-white p-2"
                        />
                      )}
                      <div className={`rounded-lg border p-2.5 text-left text-xs ${t.surface}`}>
                        <div className={t.muted}>Synced UPI ID (Locked)</div>
                        <div className="flex items-center justify-between font-mono font-semibold">
                          <span>{pendingOrder.upiId}</span>
                          <button
                            type="button"
                            onClick={() => navigator.clipboard.writeText(pendingOrder.upiId ?? '')}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <a
                        href={pendingOrder.lockedPaymentUri}
                        className={`inline-block w-full rounded-lg py-2 text-xs font-semibold ${t.accentBg}`}
                      >
                        Open UPI App Directly
                      </a>
                    </div>
                  ) : (
                    <div className={`space-y-3 rounded-2xl border p-4 text-xs ${t.subtleSurface}`}>
                      <div className="font-semibold uppercase tracking-wider">
                        PayID Bank Transfer (Any Australian Bank)
                      </div>
                      <div className={`rounded-lg border p-3 ${t.surface}`}>
                        <div className={t.muted}>PayID ({pendingOrder.payidType})</div>
                        <div className="mt-1 flex items-center justify-between font-mono text-sm font-semibold">
                          <span>{pendingOrder.payidValue}</span>
                          <button
                            type="button"
                            onClick={() =>
                              navigator.clipboard.writeText(pendingOrder.payidValue ?? '')
                            }
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className={`rounded-lg border p-3 ${t.surface}`}>
                        <div className={t.muted}>Exact Amount &amp; Reference</div>
                        <div className="mt-1 font-mono font-semibold">
                          {formatPrice(pendingOrder.totalAmount, 'AUD')} &mdash; Ref:{' '}
                          {pendingOrder.orderNumber}
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold">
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
                      className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm outline-none ${t.input}`}
                    />
                  </div>

                  {checkoutError && (
                    <div className="rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-500">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={checkoutLoading}
                    className={`w-full rounded-xl py-3 text-sm font-semibold ${t.accentBg}`}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${t.surface}`}>
            <div className={`flex items-start justify-between border-b pb-4 ${t.border}`}>
              <div>
                <div className="font-serif text-2xl">{receipt.brandName}</div>
                <p className={`mt-0.5 text-xs ${t.muted}`}>Official Payment Receipt</p>
              </div>
              <button onClick={() => setReceipt(null)} className={`rounded-lg p-1 ${t.muted}`}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className={t.muted}>Order Number</div>
                <div className="font-mono font-bold">{receipt.orderNumber}</div>
              </div>
              <div>
                <div className={t.muted}>Payment Reference / UTR</div>
                <div className="font-mono">{receipt.paymentReference}</div>
              </div>
              <div>
                <div className={t.muted}>Billed To</div>
                <div className="font-semibold">{receipt.customerName}</div>
                <div className={t.muted}>{receipt.customerEmail}</div>
              </div>
              <div>
                <div className={t.muted}>Status</div>
                <span className={`inline-block font-semibold uppercase ${t.accentText}`}>
                  {receipt.status.replace('_', ' ')}
                </span>
              </div>
            </div>

            <div className={`mt-5 rounded-xl border p-3 ${t.subtleSurface}`}>
              {receipt.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between py-1.5 text-xs">
                  <span>
                    {item.name} &times; {item.quantity}
                  </span>
                  <span className="font-semibold">
                    {formatPrice(item.price * item.quantity, receipt.currency)}
                  </span>
                </div>
              ))}
              <div
                className={`mt-2 flex items-center justify-between border-t pt-2 text-sm font-bold ${t.border}`}
              >
                <span>Total ({receipt.currency})</span>
                <span>{formatPrice(receipt.totalAmount, receipt.currency)}</span>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <span className={`text-[11px] ${t.muted}`}>
                Issued by {receipt.brandName} ({receipt.supportEmail})
              </span>
              <button
                onClick={() => window.print()}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${t.pillIdle}`}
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
          <div
            className={`flex h-96 w-80 flex-col overflow-hidden rounded-2xl border shadow-2xl ${t.surface}`}
          >
            <div className={`flex items-center justify-between px-4 py-3 text-xs font-semibold ${t.accentBg}`}>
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
                    m.role === 'user' ? `ml-6 ${t.accentBg}` : `mr-6 border ${t.subtleSurface}`
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {chatLoading && <div className={t.muted}>Thinking...</div>}
            </div>
            <form onSubmit={handleSendChat} className={`flex gap-2 border-t p-2.5 ${t.border}`}>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about VibeCoder, hosting..."
                className={`flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none ${t.input}`}
              />
              <button type="submit" className={`rounded-lg px-2.5 py-1.5 ${t.accentBg}`}>
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        ) : (
          <button
            onClick={() => setChatOpen(true)}
            className={`flex items-center gap-2 rounded-full px-4 py-3 text-xs font-semibold shadow-lg transition ${t.accentBg}`}
          >
            <MessageCircle className="h-4 w-4" />
            <span>AI Support</span>
          </button>
        )}
      </div>
    </div>
  );
}
