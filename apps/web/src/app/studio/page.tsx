'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Database,
  FolderOpen,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShoppingBag,
  Table2,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import { API_BASE, apiFetch, formatPrice, type CurrencyCode, type Product, type StoreSettings } from '@/lib/api';

type Tab = 'store' | 'projects' | 'tables' | 'sql' | 'users' | 'storage';

interface Project {
  id: string;
  name: string;
  slug: string;
  anonKey: string;
  serviceKey: string;
  createdAt: string;
}

interface TableInfo {
  id: string;
  name: string;
  columns: Array<{ name: string; type: string; nullable?: boolean }>;
}

interface BucketInfo {
  id: string;
  name: string;
  isPublic: boolean;
}

interface OrderInfo {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  totalAmount: number;
  currency: string;
  status: string;
  paymentMethod: string;
  paymentReference: string;
  brandName: string;
  createdAt: string;
}

export default function StudioPage() {
  const [adminSecret, setAdminSecret] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('store');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Projects
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [newProjName, setNewProjName] = useState('');

  // Tables
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [selectedTable, setSelectedTable] = useState('');
  const [tableRows, setTableRows] = useState<Record<string, unknown>[]>([]);
  const [newTableName, setNewTableName] = useState('');
  const [newTableCols, setNewTableCols] = useState('title:text, score:integer, is_active:boolean');

  // SQL
  const [sqlQuery, setSqlQuery] = useState(
    'SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema();'
  );
  const [sqlResult, setSqlResult] = useState<string>('');

  // Users
  const [users, setUsers] = useState<
    Array<{ id: string; email: string; role: string; createdAt: string }>
  >([]);

  // Storage
  const [buckets, setBuckets] = useState<BucketInfo[]>([]);
  const [selectedBucket, setSelectedBucket] = useState('');
  const [bucketFiles, setBucketFiles] = useState<
    Array<{ id: string; path: string; sizeBytes: number }>
  >([]);
  const [newBucketName, setNewBucketName] = useState('');

  // Storefront Text, Menus, UPI & PayID Settings
  const [brandName, setBrandName] = useState('NexaCloud IT');
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('AUD');
  const [menuText, setMenuText] = useState('');
  const [upiId, setUpiId] = useState('');
  const [payidType, setPayidType] = useState<'Email' | 'Phone' | 'ABN'>('Email');
  const [payidValue, setPayidValue] = useState('');

  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderInfo[]>([]);

  const [newProdName, setNewProdName] = useState('');
  const [newProdCat, setNewProdCat] = useState('IT Hosting');
  const [newProdPriceAud, setNewProdPriceAud] = useState('29');
  const [newProdPriceInr, setNewProdPriceInr] = useState('999');
  const [newProdDesc, setNewProdDesc] = useState('');

  function flash(msg: string) {
    setErrorMsg('');
    setStatusMsg(msg);
  }

  function fail(err: unknown) {
    setStatusMsg('');
    setErrorMsg(err instanceof Error ? err.message : String(err));
  }

  async function loadProjects() {
    try {
      const res = await apiFetch<{ projects: Project[] }>('/v1/platform/projects', { adminSecret });
      setProjects(res.projects);
      if (res.projects.length > 0 && !selectedProject) {
        setSelectedProject(res.projects[0]);
      }
    } catch (err) {
      fail(err);
    }
  }

  async function loadStoreAdmin() {
    try {
      const [sRes, pRes, oRes] = await Promise.all([
        apiFetch<{ settings: StoreSettings }>('/v1/admin/settings', { adminSecret }),
        apiFetch<{ products: Product[] }>('/v1/admin/products', { adminSecret }),
        apiFetch<{ orders: OrderInfo[] }>('/v1/admin/orders', { adminSecret }),
      ]);
      const s = sRes.settings;
      setBrandName(s.brandName);
      setHeroTitle(s.heroTitle);
      setHeroSubtitle(s.heroSubtitle);
      setTagline(s.tagline);
      setSupportEmail(s.supportEmail);
      setCurrency(s.currency);
      setMenuText((s.menuItems ?? []).join(', '));
      setUpiId(s.upiId);
      setPayidType(s.payidType);
      setPayidValue(s.payidValue);
      setProducts(pRes.products);
      setOrders(oRes.orders);
    } catch (err) {
      fail(err);
    }
  }

  useEffect(() => {
    const saved = window.sessionStorage.getItem('msb_admin_secret');
    if (saved) {
      setAdminSecret(saved);
      setUnlocked(true);
    }
  }, []);

  useEffect(() => {
    if (unlocked && adminSecret) {
      loadProjects();
      loadStoreAdmin();
    }
  }, [unlocked]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setUnlockError('');
    try {
      await apiFetch('/v1/admin/settings', { adminSecret });
      window.sessionStorage.setItem('msb_admin_secret', adminSecret);
      setUnlocked(true);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Invalid admin password');
    }
  }

  async function loadProjectDetails(proj: Project) {
    try {
      const [tRes, uRes, bRes] = await Promise.all([
        apiFetch<{ tables: TableInfo[] }>('/v1/tables', { apiKey: proj.serviceKey }),
        apiFetch<{ users: Array<{ id: string; email: string; role: string; createdAt: string }> }>(
          '/v1/auth/users',
          { apiKey: proj.serviceKey }
        ),
        apiFetch<{ buckets: BucketInfo[] }>('/v1/storage/buckets', { apiKey: proj.serviceKey }),
      ]);
      setTables(tRes.tables);
      setUsers(uRes.users);
      setBuckets(bRes.buckets);
    } catch (err) {
      fail(err);
    }
  }

  useEffect(() => {
    if (selectedProject) {
      loadProjectDetails(selectedProject);
    }
  }, [selectedProject]);

  async function handleSaveStoreSettings(e: React.FormEvent) {
    e.preventDefault();
    try {
      const menuItems = menuText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch('/v1/admin/settings', {
        method: 'PUT',
        adminSecret,
        body: JSON.stringify({
          brandName,
          heroTitle,
          heroSubtitle,
          tagline,
          supportEmail,
          currency,
          menuItems: menuItems.length > 0 ? menuItems : undefined,
          upiId,
          payidType,
          payidValue,
        }),
      });
      await loadStoreAdmin();
      flash('Saved website text, menus, UPI & PayID settings');
    } catch (err) {
      fail(err);
    }
  }

  async function handleUpdateProduct(p: Product) {
    try {
      await apiFetch(`/v1/admin/products/${p.id}`, {
        method: 'PATCH',
        adminSecret,
        body: JSON.stringify({
          name: p.name,
          category: p.category,
          description: p.description,
          price: Number(p.price),
          priceAud: Number(p.priceAud),
          badge: p.badge,
        }),
      });
      await loadStoreAdmin();
      flash(`Updated "${p.name}"`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      const slug = newProdName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      await apiFetch('/v1/admin/products', {
        method: 'POST',
        adminSecret,
        body: JSON.stringify({
          name: newProdName,
          slug: `${slug}-${Date.now().toString().slice(-4)}`,
          category: newProdCat,
          description: newProdDesc || `${newProdName} managed IT service`,
          price: Number(newProdPriceInr) || 999,
          priceAud: Number(newProdPriceAud) || 29,
          billingCycle: 'one-time',
          features: ['24/7 Support', 'Instant Setup'],
          isActive: true,
        }),
      });
      setNewProdName('');
      setNewProdDesc('');
      await loadStoreAdmin();
      flash('Added new product to storefront');
    } catch (err) {
      fail(err);
    }
  }

  async function handleDeleteProduct(id: string) {
    try {
      await apiFetch(`/v1/admin/products/${id}`, { method: 'DELETE', adminSecret });
      await loadStoreAdmin();
      flash('Removed product');
    } catch (err) {
      fail(err);
    }
  }

  async function handleVerifyOrder(id: string) {
    try {
      await apiFetch(`/v1/admin/orders/${id}/verify`, {
        method: 'POST',
        adminSecret,
        body: JSON.stringify({}),
      });
      await loadStoreAdmin();
      flash('Payment verified and marked PAID');
    } catch (err) {
      fail(err);
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjName.trim()) return;
    try {
      const res = await apiFetch<{ project: Project }>('/v1/platform/projects', {
        method: 'POST',
        adminSecret,
        body: JSON.stringify({ name: newProjName }),
      });
      setNewProjName('');
      setProjects((prev) => [res.project, ...prev]);
      setSelectedProject(res.project);
      flash(`Created project "${res.project.name}"`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleCreateTable(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProject || !newTableName.trim()) return;
    try {
      const columns = newTableCols.split(',').map((pair) => {
        const [name, type = 'text'] = pair.trim().split(':');
        return { name: name.trim(), type: type.trim() as any, nullable: true };
      });
      await apiFetch('/v1/tables', {
        method: 'POST',
        apiKey: selectedProject.serviceKey,
        body: JSON.stringify({ name: newTableName.trim(), columns }),
      });
      setNewTableName('');
      await loadProjectDetails(selectedProject);
      flash(`Created table "${newTableName.trim()}"`);
    } catch (err) {
      fail(err);
    }
  }

  async function loadTableRows(tableName: string) {
    if (!selectedProject) return;
    setSelectedTable(tableName);
    try {
      const res = await apiFetch<{ data: Record<string, unknown>[] }>(
        `/v1/rest/${tableName}?limit=50`,
        { apiKey: selectedProject.serviceKey }
      );
      setTableRows(res.data);
    } catch (err) {
      fail(err);
    }
  }

  async function handleRunSql() {
    if (!selectedProject) return;
    try {
      const res = await apiFetch<{ rows: unknown[]; rowCount: number }>('/v1/sql', {
        method: 'POST',
        apiKey: selectedProject.serviceKey,
        body: JSON.stringify({ query: sqlQuery }),
      });
      setSqlResult(JSON.stringify(res, null, 2));
      flash(`SQL executed (${res.rowCount} rows)`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleCreateBucket(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProject || !newBucketName.trim()) return;
    try {
      await apiFetch('/v1/storage/buckets', {
        method: 'POST',
        apiKey: selectedProject.serviceKey,
        body: JSON.stringify({ name: newBucketName.trim(), isPublic: false }),
      });
      setNewBucketName('');
      await loadProjectDetails(selectedProject);
      flash(`Created bucket "${newBucketName.trim()}"`);
    } catch (err) {
      fail(err);
    }
  }

  async function loadBucketFiles(bucketName: string) {
    if (!selectedProject) return;
    setSelectedBucket(bucketName);
    try {
      const res = await apiFetch<{ files: Array<{ id: string; path: string; sizeBytes: number }> }>(
        `/v1/storage/buckets/${bucketName}/files`,
        { apiKey: selectedProject.serviceKey }
      );
      setBucketFiles(res.files);
    } catch (err) {
      fail(err);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedProject || !selectedBucket) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = String(reader.result).split(',')[1] ?? '';
        await apiFetch(`/v1/storage/buckets/${selectedBucket}/upload`, {
          method: 'POST',
          apiKey: selectedProject.serviceKey,
          body: JSON.stringify({
            path: file.name,
            contentBase64: base64,
            mimeType: file.type || 'application/octet-stream',
          }),
        });
        await loadBucketFiles(selectedBucket);
        flash(`Uploaded "${file.name}"`);
      } catch (err) {
        fail(err);
      }
    };
    reader.readAsDataURL(file);
  }

  if (!unlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080a12] p-6 text-zinc-100">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-md space-y-4 rounded-2xl border border-white/15 bg-[#0d1221] p-7 shadow-2xl"
        >
          <div className="flex items-center gap-2.5">
            <Database className="h-6 w-6 text-cyan-400" />
            <h1 className="text-xl font-extrabold text-white">Admin &amp; Studio Login</h1>
          </div>
          <p className="text-xs text-zinc-400">
            Enter your Admin Secret / Password (<code className="text-cyan-300">ADMIN_SECRET</code>)
            to manage website text, menus, pricing, UPI/PayID payments, and backend projects.
          </p>
          <input
            required
            type="password"
            placeholder="Enter Admin Password"
            value={adminSecret}
            onChange={(e) => setAdminSecret(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-[#080a12] px-4 py-2.5 text-sm text-white outline-none focus:border-cyan-400"
          />
          {unlockError && (
            <div className="rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-300">
              {unlockError}
            </div>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 py-2.5 text-sm font-bold text-white"
          >
            Unlock Admin &amp; Studio
          </button>
          <Link
            href="/"
            className="block text-center text-xs text-zinc-400 hover:text-white"
          >
            &larr; Back to Storefront
          </Link>
        </form>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#080a12] text-zinc-100">
      {/* Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-white/10 bg-[#0b0e1a] p-4">
        <div className="flex items-center gap-2.5 px-2 pb-4">
          <Database className="h-5 w-5 text-cyan-400" />
          <span className="font-bold text-white">Admin &amp; Studio</span>
        </div>

        <div className="mb-4 rounded-xl border border-white/10 bg-white/5 p-2.5">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Active Backend Project
          </label>
          <select
            value={selectedProject?.id ?? ''}
            onChange={(e) => {
              const found = projects.find((p) => p.id === e.target.value) ?? null;
              setSelectedProject(found);
            }}
            className="mt-1 w-full rounded bg-[#080a12] px-2 py-1.5 text-xs text-white outline-none"
          >
            {projects.length === 0 && <option value="">No projects yet</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 space-y-1">
          {[
            { id: 'store', label: 'Store, Menus, Pricing & Pay', icon: ShoppingBag },
            { id: 'projects', label: 'Projects & MCP / AI', icon: KeyRound },
            { id: 'tables', label: 'Table Editor', icon: Table2 },
            { id: 'sql', label: 'SQL Editor', icon: Terminal },
            { id: 'users', label: 'Auth Users', icon: Users },
            { id: 'storage', label: 'Storage Buckets', icon: FolderOpen },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as Tab)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                activeTab === item.id
                  ? 'bg-gradient-to-r from-violet-500/25 to-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/30'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              }`}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <Link
          href="/"
          className="mt-4 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-center text-xs font-semibold text-zinc-200 hover:border-cyan-400/40 hover:text-white"
        >
          &larr; View Live Storefront
        </Link>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0d1221] p-4">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-zinc-400">Admin Secret:</span>
            <input
              type="password"
              value={adminSecret}
              onChange={(e) => setAdminSecret(e.target.value)}
              className="w-64 rounded-lg border border-white/15 bg-[#080a12] px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
            />
            <button
              onClick={() => {
                loadProjects();
                loadStoreAdmin();
              }}
              className="flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
          {statusMsg && <span className="text-xs font-medium text-emerald-400">{statusMsg}</span>}
          {errorMsg && <span className="text-xs font-medium text-rose-400">{errorMsg}</span>}
        </div>

        {/* TAB: STORE, MENUS, PRICING & PAYMENTS */}
        {activeTab === 'store' && (
          <div className="space-y-6">
            <form
              onSubmit={handleSaveStoreSettings}
              className="rounded-2xl border border-white/10 bg-[#0d1221] p-6"
            >
              <h2 className="text-lg font-bold text-white">
                Website Text, Menus &amp; Direct Bank Payments (AU PayID + IN UPI QR)
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                All storefront text, menus, UPI ID, and PayID settings update live. Receipts show
                only your Website Brand Name.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-zinc-400">Website Brand Name (also on Receipts)</label>
                  <input
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Support Email</label>
                  <input
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-zinc-400">Hero Title (Editable Website Text)</label>
                  <input
                    value={heroTitle}
                    onChange={(e) => setHeroTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-zinc-400">Hero Subtitle (Editable Website Text)</label>
                  <textarea
                    rows={2}
                    value={heroSubtitle}
                    onChange={(e) => setHeroSubtitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-zinc-400">
                    Top Navigation Menu Items (comma-separated)
                  </label>
                  <input
                    value={menuText}
                    onChange={(e) => setMenuText(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>

                {/* India UPI */}
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                  <div className="text-xs font-bold text-emerald-300">
                    India (INR ₹) &mdash; Synced UPI &amp; QR
                  </div>
                  <label className="mt-2 block text-[11px] text-zinc-400">UPI ID (VPA)</label>
                  <input
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="yourname@okaxis"
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>

                {/* Australia PayID */}
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3">
                  <div className="text-xs font-bold text-cyan-300">
                    Australia (AUD $) &mdash; PayID (Any AU Bank)
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <select
                      value={payidType}
                      onChange={(e) => setPayidType(e.target.value as 'Email' | 'Phone' | 'ABN')}
                      className="rounded-lg border border-white/15 bg-[#080a12] px-2 py-2 text-xs text-white outline-none"
                    >
                      <option value="Email">Email</option>
                      <option value="Phone">Phone</option>
                      <option value="ABN">ABN</option>
                    </select>
                    <input
                      value={payidValue}
                      onChange={(e) => setPayidValue(e.target.value)}
                      placeholder="pay@yourdomain.com.au"
                      className="col-span-2 rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                    />
                  </div>
                </div>
              </div>

              <button className="mt-4 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-5 py-2.5 text-sm font-bold text-white">
                Save All Website &amp; Payment Settings
              </button>
            </form>

            {/* Editable Products & Pricing */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
              <h3 className="text-base font-bold text-white">
                Edit Storefront Products, Text &amp; Dual Pricing (AUD / INR)
              </h3>
              <form onSubmit={handleAddProduct} className="mt-3 grid gap-2.5 sm:grid-cols-5">
                <input
                  required
                  placeholder="Service Name"
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-xs text-white"
                />
                <input
                  required
                  placeholder="Category"
                  value={newProdCat}
                  onChange={(e) => setNewProdCat(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-xs text-white"
                />
                <input
                  required
                  type="number"
                  placeholder="Price AUD"
                  value={newProdPriceAud}
                  onChange={(e) => setNewProdPriceAud(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-xs text-white"
                />
                <input
                  required
                  type="number"
                  placeholder="Price INR"
                  value={newProdPriceInr}
                  onChange={(e) => setNewProdPriceInr(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-xs text-white"
                />
                <button className="rounded-lg bg-emerald-400 px-3 py-2 text-xs font-bold text-zinc-950">
                  + Add Service
                </button>
              </form>

              <div className="mt-5 space-y-3">
                {products.map((p, idx) => (
                  <div
                    key={p.id}
                    className="grid items-center gap-2.5 rounded-xl border border-white/10 bg-[#080a12] p-3 text-xs sm:grid-cols-12"
                  >
                    <input
                      value={p.name}
                      onChange={(e) => {
                        const next = [...products];
                        next[idx] = { ...p, name: e.target.value };
                        setProducts(next);
                      }}
                      className="rounded border border-white/10 bg-white/5 px-2.5 py-1.5 font-semibold text-white sm:col-span-3"
                    />
                    <input
                      value={p.description}
                      onChange={(e) => {
                        const next = [...products];
                        next[idx] = { ...p, description: e.target.value };
                        setProducts(next);
                      }}
                      className="rounded border border-white/10 bg-white/5 px-2.5 py-1.5 text-zinc-300 sm:col-span-4"
                    />
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <span className="text-zinc-500">A$</span>
                      <input
                        type="number"
                        value={p.priceAud}
                        onChange={(e) => {
                          const next = [...products];
                          next[idx] = { ...p, priceAud: Number(e.target.value) };
                          setProducts(next);
                        }}
                        className="w-full rounded border border-white/10 bg-white/5 px-2 py-1.5 text-cyan-300"
                      />
                    </div>
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <span className="text-zinc-500">₹</span>
                      <input
                        type="number"
                        value={p.price}
                        onChange={(e) => {
                          const next = [...products];
                          next[idx] = { ...p, price: Number(e.target.value) };
                          setProducts(next);
                        }}
                        className="w-full rounded border border-white/10 bg-white/5 px-2 py-1.5 text-emerald-300"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2 sm:col-span-1">
                      <button
                        onClick={() => handleUpdateProduct(p)}
                        title="Save changes"
                        className="rounded bg-cyan-500/20 p-1.5 text-cyan-300 hover:bg-cyan-500/30"
                      >
                        <Save className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteProduct(p.id)}
                        title="Delete"
                        className="rounded bg-rose-500/15 p-1.5 text-rose-400 hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Customer Orders & Payment Verification */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
              <h3 className="mb-3 text-base font-bold text-white">
                Customer Orders &amp; UPI / PayID Verification
              </h3>
              <div className="space-y-2 text-xs">
                {orders.map((o) => (
                  <div
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#080a12] px-4 py-3"
                  >
                    <div>
                      <div className="font-mono font-bold text-white">
                        {o.orderNumber} &mdash; {o.customerName} ({o.customerEmail})
                      </div>
                      <div className="mt-0.5 text-zinc-400">
                        Method: <span className="text-cyan-300">{o.paymentMethod}</span> | Ref/UTR:{' '}
                        <span className="font-mono text-white">{o.paymentReference || '—'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-white">
                        {formatPrice(o.totalAmount, o.currency)}
                      </span>
                      <span className="rounded bg-white/10 px-2 py-0.5 uppercase text-amber-300">
                        {o.status}
                      </span>
                      {o.status !== 'paid' && (
                        <button
                          onClick={() => handleVerifyOrder(o.id)}
                          className="flex items-center gap-1 rounded-lg bg-emerald-400 px-3 py-1.5 font-bold text-zinc-950"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verify &amp; Mark Paid
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {orders.length === 0 && <div className="text-zinc-500">No orders yet.</div>}
              </div>
            </div>
          </div>
        )}

        {/* TAB: PROJECTS & MCP */}
        {activeTab === 'projects' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
              <h2 className="text-lg font-bold text-white">Create Backend Project</h2>
              <form onSubmit={handleCreateProject} className="mt-4 flex gap-3">
                <input
                  required
                  placeholder="e.g. Coaching Center LMS"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  className="flex-1 rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                />
                <button className="flex items-center gap-1.5 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950">
                  <Plus className="h-4 w-4" />
                  Create Project
                </button>
              </form>
            </div>

            {selectedProject && (
              <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
                <h3 className="text-base font-bold text-white">
                  API Keys for {selectedProject.name}
                </h3>
                <div className="mt-4 space-y-3 text-xs">
                  <div>
                    <div className="text-zinc-400">Anon Key (Public)</div>
                    <code className="mt-1 block rounded-lg bg-[#080a12] p-2.5 font-mono text-emerald-400">
                      {selectedProject.anonKey}
                    </code>
                  </div>
                  <div>
                    <div className="text-zinc-400">Service Role Key (Server Only)</div>
                    <code className="mt-1 block rounded-lg bg-[#080a12] p-2.5 font-mono text-amber-400">
                      {selectedProject.serviceKey}
                    </code>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/5 p-6">
              <div className="flex items-center gap-2 text-cyan-300">
                <Bot className="h-5 w-5" />
                <h3 className="text-base font-bold text-white">
                  AI Agent Integration (Antigravity, Codex, ChatGPT)
                </h3>
              </div>
              <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-lg bg-[#080a12] p-3">
                  <div className="font-semibold text-zinc-300">MCP JSON-RPC Endpoint</div>
                  <code className="mt-1 block font-mono text-cyan-300">POST {API_BASE}/v1/mcp</code>
                </div>
                <div className="rounded-lg bg-[#080a12] p-3">
                  <div className="font-semibold text-zinc-300">OpenAPI 3.0 Spec</div>
                  <code className="mt-1 block font-mono text-cyan-300">
                    GET {API_BASE}/v1/openapi.json
                  </code>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: TABLES */}
        {activeTab === 'tables' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
              <h2 className="text-lg font-bold text-white">Create Table</h2>
              <form onSubmit={handleCreateTable} className="mt-4 grid gap-3 sm:grid-cols-3">
                <input
                  required
                  placeholder="Table name"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white"
                />
                <input
                  required
                  placeholder="col:type, col2:type"
                  value={newTableCols}
                  onChange={(e) => setNewTableCols(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white sm:col-span-2"
                />
                <button className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950">
                  Create Table
                </button>
              </form>
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-4">
                <h3 className="mb-3 text-sm font-bold text-white">Tables</h3>
                {tables.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => loadTableRows(t.name)}
                    className={`block w-full rounded-lg px-3 py-2 text-left text-xs ${
                      selectedTable === t.name
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-4 lg:col-span-2">
                <h3 className="mb-3 text-sm font-bold text-white">Rows</h3>
                <pre className="max-h-96 overflow-auto rounded-lg bg-[#080a12] p-3 text-xs text-zinc-300">
                  {JSON.stringify(tableRows, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* TAB: SQL */}
        {activeTab === 'sql' && (
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1221] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">PostgreSQL Editor</h2>
              <button
                onClick={handleRunSql}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-zinc-950"
              >
                <Play className="h-3.5 w-3.5" />
                Run SQL
              </button>
            </div>
            <textarea
              rows={6}
              value={sqlQuery}
              onChange={(e) => setSqlQuery(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#080a12] p-3 font-mono text-xs text-cyan-300 outline-none"
            />
            {sqlResult && (
              <pre className="max-h-96 overflow-auto rounded-xl border border-white/10 bg-[#080a12] p-4 text-xs text-zinc-300">
                {sqlResult}
              </pre>
            )}
          </div>
        )}

        {/* TAB: USERS */}
        {activeTab === 'users' && (
          <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
            <h2 className="mb-4 text-lg font-bold text-white">Project Users</h2>
            <div className="space-y-2 text-xs">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex justify-between rounded-lg bg-[#080a12] px-3 py-2 text-zinc-200"
                >
                  <span>{u.email}</span>
                  <span className="text-cyan-300">{u.role}</span>
                </div>
              ))}
              {users.length === 0 && <div className="text-zinc-500">No users yet.</div>}
            </div>
          </div>
        )}

        {/* TAB: STORAGE */}
        {activeTab === 'storage' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
              <h2 className="text-lg font-bold text-white">Create Storage Bucket</h2>
              <form onSubmit={handleCreateBucket} className="mt-4 flex gap-3">
                <input
                  required
                  placeholder="Bucket name"
                  value={newBucketName}
                  onChange={(e) => setNewBucketName(e.target.value)}
                  className="flex-1 rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white"
                />
                <button className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950">
                  Create Bucket
                </button>
              </form>
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-4">
                <h3 className="mb-3 text-sm font-bold text-white">Buckets</h3>
                {buckets.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => loadBucketFiles(b.name)}
                    className={`block w-full rounded-lg px-3 py-2 text-left text-xs ${
                      selectedBucket === b.name
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-4 lg:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Files</h3>
                  {selectedBucket && (
                    <label className="cursor-pointer rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-zinc-950">
                      Upload File
                      <input type="file" onChange={handleFileUpload} className="hidden" />
                    </label>
                  )}
                </div>
                <div className="space-y-2 text-xs">
                  {bucketFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex justify-between rounded-lg bg-[#080a12] px-3 py-2"
                    >
                      <span>{f.path}</span>
                      <span className="text-zinc-500">{f.sizeBytes} bytes</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
