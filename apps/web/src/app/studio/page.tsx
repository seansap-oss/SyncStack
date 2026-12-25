'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  FolderOpen,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShoppingBag,
  Sparkles,
  Table2,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import { API_BASE, apiFetch, formatPrice, type CurrencyCode, type Product, type StoreSettings } from '@/lib/api';

type Tab = 'store' | 'traffic' | 'ai' | 'projects' | 'tables' | 'sql' | 'functions' | 'users' | 'storage' | 'logs';

interface Project {
  id: string;
  name: string;
  slug: string;
  anonKey: string;
  serviceKey: string;
  planTier?: string;
  neverPauses?: boolean;
  singleDeviceAuth?: boolean;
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
  const [brandName, setBrandName] = useState('Stackwire');
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('AUD');
  const [menuText, setMenuText] = useState('');
  const [upiId, setUpiId] = useState('');
  const [payidType, setPayidType] = useState<'Email' | 'Phone' | 'ABN'>('Email');
  const [payidValue, setPayidValue] = useState('');
  const [footerText, setFooterText] = useState('All rights reserved.');
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [hasGoogleSecret, setHasGoogleSecret] = useState(false);
  const [stripeSecretKey, setStripeSecretKey] = useState('');
  const [stripeWebhookSecret, setStripeWebhookSecret] = useState('');
  const [stripeProPriceId, setStripeProPriceId] = useState('');
  const [hasStripeKey, setHasStripeKey] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderInfo[]>([]);

  const [newProdName, setNewProdName] = useState('');
  const [newProdCat, setNewProdCat] = useState('IT Hosting');
  const [newProdPriceAud, setNewProdPriceAud] = useState('29');
  const [newProdPriceInr, setNewProdPriceInr] = useState('999');
  const [newProdDesc, setNewProdDesc] = useState('');

  // Phase 4: AI Copilot, Functions & Logs
  const [aiProvider, setAiProvider] = useState<'anthropic' | 'openai' | 'gemini'>('gemini');
  const [aiModel, setAiModel] = useState('gemini-2.0-flash');
  const [aiApiKey, setAiApiKey] = useState('');
  const [hasAiKey, setHasAiKey] = useState(false);
  const [aiPrompt, setAiPrompt] = useState(
    'Create tables for a Coaching LMS with courses, lessons, and CBT quizzes'
  );
  const [aiExecuteSql, setAiExecuteSql] = useState(true);
  const [aiReply, setAiReply] = useState('');

  const [functionsList, setFunctionsList] = useState<
    Array<{ id: string; slug: string; description: string; code: string }>
  >([]);
  const [fnSlug, setFnSlug] = useState('grade-cbt');
  const [fnCode, setFnCode] = useState(
    'const score = (input.answers || []).filter(a => a.correct).length;\nreturn { score, gradedAt: new Date().toISOString() };'
  );
  const [fnOutput, setFnOutput] = useState('');

  const [logs, setLogs] = useState<
    Array<{ id: string; method: string; path: string; status_code: number; duration_ms: number; created_at: string }>
  >([]);

  const [policySelect, setPolicySelect] = useState('public');
  const [policyInsert, setPolicyInsert] = useState('public');
  const [policyUpdate, setPolicyUpdate] = useState('public');
  const [policyDelete, setPolicyDelete] = useState('public');

  // Social Traffic Analytics
  const [analytics, setAnalytics] = useState<{
    totals: { visits: number; signups: number; orders: number };
    sources: Array<{ source: string; visits: number; signups: number; orders: number; conversionPct: number }>;
    recent: Array<{ id: string; event_type: string; utm_source: string; utm_medium: string; path: string; created_at: string }>;
  } | null>(null);
  const [copiedUtm, setCopiedUtm] = useState('');

  async function loadAnalytics() {
    try {
      const res = await apiFetch<NonNullable<typeof analytics>>('/v1/admin/analytics', { adminSecret });
      setAnalytics(res);
    } catch (err) {
      fail(err);
    }
  }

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
      if (s.aiProvider) setAiProvider(s.aiProvider);
      if (s.aiModel) setAiModel(s.aiModel);
      setHasAiKey(Boolean(s.hasAiKey));
      if (s.footerText) setFooterText(s.footerText);
      if (s.googleClientId) setGoogleClientId(s.googleClientId);
      setHasGoogleSecret(Boolean(s.hasGoogleSecret));
      setHasStripeKey(Boolean(s.hasStripeKey));
      if (s.stripeProPriceId) setStripeProPriceId(s.stripeProPriceId);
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
      const [tRes, uRes, bRes, fRes, lRes] = await Promise.all([
        apiFetch<{ tables: TableInfo[] }>('/v1/tables', { apiKey: proj.serviceKey }),
        apiFetch<{ users: Array<{ id: string; email: string; role: string; createdAt: string }> }>(
          '/v1/auth/users',
          { apiKey: proj.serviceKey }
        ),
        apiFetch<{ buckets: BucketInfo[] }>('/v1/storage/buckets', { apiKey: proj.serviceKey }),
        apiFetch<{ functions: Array<{ id: string; slug: string; description: string; code: string }> }>(
          '/v1/functions',
          { apiKey: proj.serviceKey }
        ),
        apiFetch<{
          logs: Array<{
            id: string;
            method: string;
            path: string;
            status_code: number;
            duration_ms: number;
            created_at: string;
          }>;
        }>('/v1/logs', { apiKey: proj.serviceKey }),
      ]);
      setTables(tRes.tables);
      setUsers(uRes.users);
      setBuckets(bRes.buckets);
      setFunctionsList(fRes.functions);
      setLogs(lRes.logs);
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
          footerText,
          googleClientId: googleClientId.trim() || undefined,
          googleClientSecret: googleClientSecret.trim() || undefined,
          stripeSecretKey: stripeSecretKey.trim() || undefined,
          stripeWebhookSecret: stripeWebhookSecret.trim() || undefined,
          stripeProPriceId: stripeProPriceId.trim() || undefined,
        }),
      });
      setGoogleClientSecret('');
      setStripeSecretKey('');
      setStripeWebhookSecret('');
      await loadStoreAdmin();
      flash('Saved website text, menus, UPI, PayID, Footer & Google OAuth settings');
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
      const [res, polRes] = await Promise.all([
        apiFetch<{ data: Record<string, unknown>[] }>(
          `/v1/rest/${tableName}?limit=50`,
          { apiKey: selectedProject.serviceKey }
        ),
        apiFetch<{
          policy: { selectRule: string; insertRule: string; updateRule: string; deleteRule: string };
        }>(`/v1/policies/${tableName}`, { apiKey: selectedProject.serviceKey }),
      ]);
      setTableRows(res.data);
      setPolicySelect(polRes.policy.selectRule);
      setPolicyInsert(polRes.policy.insertRule);
      setPolicyUpdate(polRes.policy.updateRule);
      setPolicyDelete(polRes.policy.deleteRule);
    } catch (err) {
      fail(err);
    }
  }

  async function handleSavePolicy() {
    if (!selectedProject || !selectedTable) return;
    try {
      await apiFetch(`/v1/policies/${selectedTable}`, {
        method: 'PUT',
        apiKey: selectedProject.serviceKey,
        body: JSON.stringify({
          selectRule: policySelect,
          insertRule: policyInsert,
          updateRule: policyUpdate,
          deleteRule: policyDelete,
        }),
      });
      flash(`Saved access policy for "${selectedTable}"`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleToggleSingleDevice(projectId: string, nextVal: boolean) {
    try {
      await apiFetch(`/v1/platform/projects/${projectId}`, {
        method: 'PATCH',
        adminSecret,
        body: JSON.stringify({ singleDeviceAuth: nextVal }),
      });
      await loadProjects();
      flash(`Single-device login lock ${nextVal ? 'ENABLED' : 'DISABLED'}`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleExportBackup(projectId: string, slug: string) {
    try {
      const data = await apiFetch<unknown>(`/v1/platform/projects/${projectId}/export`, {
        adminSecret,
      });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-backup.json`;
      a.click();
      URL.revokeObjectURL(url);
      flash(`Downloaded backup for "${slug}"`);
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

  async function handleSaveAiConfig(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/v1/admin/settings', {
        method: 'PUT',
        adminSecret,
        body: JSON.stringify({
          aiProvider,
          aiModel,
          aiApiKey: aiApiKey.trim() || undefined,
        }),
      });
      setAiApiKey('');
      await loadStoreAdmin();
      flash(`Saved ${aiProvider} AI configuration`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleRunAiCopilot(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ reply: string; sql: string; executed: boolean }>(
        '/v1/ai/assist',
        {
          method: 'POST',
          adminSecret,
          body: JSON.stringify({
            prompt: aiPrompt,
            projectId: selectedProject?.id,
            executeSql: aiExecuteSql && Boolean(selectedProject),
          }),
        }
      );
      setAiReply(res.reply);
      if (res.executed && selectedProject) {
        await loadProjectDetails(selectedProject);
      }
      flash(res.executed ? 'AI generated & executed SQL on project' : 'AI generated response');
    } catch (err) {
      fail(err);
    }
  }

  async function handleDeployFunction(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProject) return;
    try {
      await apiFetch('/v1/functions', {
        method: 'POST',
        apiKey: selectedProject.serviceKey,
        body: JSON.stringify({ slug: fnSlug, code: fnCode }),
      });
      await loadProjectDetails(selectedProject);
      flash(`Deployed function "${fnSlug}"`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleInvokeFunction(slug: string) {
    if (!selectedProject) return;
    try {
      const res = await apiFetch<{ result: unknown }>(`/v1/functions/${slug}/invoke`, {
        method: 'POST',
        apiKey: selectedProject.anonKey,
        body: JSON.stringify({ answers: [{ correct: true }, { correct: false }, { correct: true }] }),
      });
      setFnOutput(JSON.stringify(res, null, 2));
      flash(`Invoked "${slug}"`);
    } catch (err) {
      fail(err);
    }
  }

  async function handleUpdateProjectTier(projectId: string, planTier: 'free' | 'pro' | 'custom') {
    try {
      await apiFetch(`/v1/platform/projects/${projectId}`, {
        method: 'PATCH',
        adminSecret,
        body: JSON.stringify({ planTier }),
      });
      await loadProjects();
      flash(`Updated project tier to ${planTier.toUpperCase()} (Never pauses)`);
    } catch (err) {
      fail(err);
    }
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
            { id: 'traffic', label: 'Traffic & Social Tracker', icon: Activity },
            { id: 'ai', label: 'AI Copilot (Claude/GPT/Gemini)', icon: Sparkles },
            { id: 'projects', label: 'Projects, Tiers & MCP', icon: KeyRound },
            { id: 'tables', label: 'Table Editor', icon: Table2 },
            { id: 'sql', label: 'SQL Editor', icon: Terminal },
            { id: 'functions', label: 'Serverless Functions', icon: Cpu },
            { id: 'users', label: 'Auth Users', icon: Users },
            { id: 'storage', label: 'Storage Buckets', icon: FolderOpen },
            { id: 'logs', label: 'API Logs & Usage', icon: Activity },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id as Tab);
                if (item.id === 'traffic') loadAnalytics();
              }}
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

                {/* Footer & Google OAuth */}
                <div>
                  <label className="text-xs text-zinc-400">
                    Footer Copyright Text (Hold &copy; 5s on storefront to open Admin)
                  </label>
                  <input
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Google OAuth Client ID</label>
                  <input
                    placeholder="xxx.apps.googleusercontent.com"
                    value={googleClientId}
                    onChange={(e) => setGoogleClientId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-zinc-400">
                    Google OAuth Client Secret{' '}
                    {hasGoogleSecret ? '(Configured — leave blank to keep)' : ''}
                  </label>
                  <input
                    type="password"
                    placeholder="GOCSPX-..."
                    value={googleClientSecret}
                    onChange={(e) => setGoogleClientSecret(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>

                {/* Stripe $16/mo SaaS Billing */}
                <div>
                  <label className="text-xs text-zinc-400">
                    Stripe Secret Key (for $16/mo Pro SaaS){' '}
                    {hasStripeKey ? '(Configured)' : ''}
                  </label>
                  <input
                    type="password"
                    placeholder="sk_live_... or sk_test_..."
                    value={stripeSecretKey}
                    onChange={(e) => setStripeSecretKey(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Stripe Pro Price ID (optional)</label>
                  <input
                    placeholder="price_... (defaults to $16/mo)"
                    value={stripeProPriceId}
                    onChange={(e) => setStripeProPriceId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-zinc-400">Stripe Webhook Signing Secret</label>
                  <input
                    type="password"
                    placeholder="whsec_..."
                    value={stripeWebhookSecret}
                    onChange={(e) => setStripeWebhookSecret(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white outline-none"
                  />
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
              <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-4 lg:col-span-2 space-y-4">
                {selectedTable && (
                  <div className="rounded-xl border border-cyan-500/20 bg-[#080a12] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-cyan-300">
                        Row-Level Access Policy — {selectedTable}
                      </span>
                      <button
                        onClick={handleSavePolicy}
                        className="rounded bg-cyan-400 px-2.5 py-1 text-[11px] font-bold text-zinc-950"
                      >
                        Save Policy
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                      {[
                        ['SELECT', policySelect, setPolicySelect],
                        ['INSERT', policyInsert, setPolicyInsert],
                        ['UPDATE', policyUpdate, setPolicyUpdate],
                        ['DELETE', policyDelete, setPolicyDelete],
                      ].map(([label, val, setter]: any) => (
                        <div key={label}>
                          <div className="text-zinc-500">{label}</div>
                          <select
                            value={val}
                            onChange={(e) => setter(e.target.value)}
                            className="mt-0.5 w-full rounded border border-white/10 bg-[#0d1221] px-2 py-1 text-white"
                          >
                            <option value="public">public</option>
                            <option value="authenticated">authenticated</option>
                            <option value="owner">owner (user_id)</option>
                            <option value="service_only">service_only</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <h3 className="text-sm font-bold text-white">Rows</h3>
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

        {/* TAB: AI COPILOT (CLAUDE / OPENAI / GEMINI) */}
        {activeTab === 'ai' && (
          <div className="space-y-6">
            <form
              onSubmit={handleSaveAiConfig}
              className="rounded-2xl border border-white/10 bg-[#0d1221] p-6"
            >
              <h2 className="text-lg font-bold text-white">
                Configure AI Provider (Anthropic Claude, OpenAI GPT-4o, Google Gemini)
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Powers both the Studio Schema Copilot and the Storefront AI Support Assistant.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="text-xs text-zinc-400">AI Provider</label>
                  <select
                    value={aiProvider}
                    onChange={(e) => {
                      const prov = e.target.value as 'anthropic' | 'openai' | 'gemini';
                      setAiProvider(prov);
                      setAiModel(
                        prov === 'anthropic'
                          ? 'claude-3-5-sonnet-latest'
                          : prov === 'openai'
                          ? 'gpt-4o'
                          : 'gemini-2.0-flash'
                      );
                    }}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white"
                  >
                    <option value="anthropic">Anthropic (Claude 3.5 Sonnet)</option>
                    <option value="openai">OpenAI (GPT-4o)</option>
                    <option value="gemini">Google (Gemini)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Model ID</label>
                  <input
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">
                    API Key {hasAiKey ? '(Configured — leave blank to keep)' : ''}
                  </label>
                  <input
                    type="password"
                    placeholder="sk-... or AIza..."
                    value={aiApiKey}
                    onChange={(e) => setAiApiKey(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
              <button className="mt-4 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 px-5 py-2 text-xs font-bold text-white">
                Save AI Configuration
              </button>
            </form>

            <form
              onSubmit={handleRunAiCopilot}
              className="rounded-2xl border border-white/10 bg-[#0d1221] p-6 space-y-4"
            >
              <h3 className="text-base font-bold text-white">
                AI Database Architect (Build Tables from Plain English)
              </h3>
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#080a12] p-3 text-sm text-white outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={aiExecuteSql}
                    onChange={(e) => setAiExecuteSql(e.target.checked)}
                  />
                  Execute generated SQL directly on active project ({selectedProject?.name ?? 'none'})
                </label>
                <button className="rounded-xl bg-emerald-400 px-5 py-2 text-xs font-bold text-zinc-950">
                  Generate &amp; Build Tables
                </button>
              </div>
              {aiReply && (
                <pre className="max-h-80 overflow-auto rounded-xl bg-[#080a12] p-4 text-xs text-cyan-200 whitespace-pre-wrap">
                  {aiReply}
                </pre>
              )}
            </form>
          </div>
        )}

        {/* TAB: SERVERLESS FUNCTIONS */}
        {activeTab === 'functions' && (
          <div className="space-y-6">
            <form
              onSubmit={handleDeployFunction}
              className="rounded-2xl border border-white/10 bg-[#0d1221] p-6 space-y-4"
            >
              <h2 className="text-lg font-bold text-white">Deploy Serverless JS Function</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  placeholder="slug (e.g. grade-cbt)"
                  value={fnSlug}
                  onChange={(e) => setFnSlug(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#080a12] px-3 py-2 text-sm text-white"
                />
                <button className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950">
                  Deploy Function
                </button>
              </div>
              <textarea
                rows={6}
                value={fnCode}
                onChange={(e) => setFnCode(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#080a12] p-3 font-mono text-xs text-emerald-300"
              />
            </form>

            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6 space-y-3">
              <h3 className="text-base font-bold text-white">Deployed Functions</h3>
              {functionsList.map((fn) => (
                <div
                  key={fn.id}
                  className="flex items-center justify-between rounded-xl bg-[#080a12] px-4 py-2.5 text-xs"
                >
                  <span className="font-mono font-bold text-cyan-300">/v1/functions/{fn.slug}/invoke</span>
                  <button
                    onClick={() => handleInvokeFunction(fn.slug)}
                    className="rounded-lg bg-violet-500 px-3 py-1.5 font-bold text-white"
                  >
                    Test Invoke
                  </button>
                </div>
              ))}
              {fnOutput && (
                <pre className="rounded-xl bg-[#080a12] p-3 text-xs text-zinc-200">{fnOutput}</pre>
              )}
            </div>
          </div>
        )}

        {/* TAB: TRAFFIC & SOCIAL TRACKER */}
        {activeTab === 'traffic' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Social Traffic &amp; Signup Tracker</h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Live visits and signups attributed to Instagram, Facebook, YouTube, TikTok, and Direct links.
                </p>
              </div>
              <button
                onClick={loadAnalytics}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Stats
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              {[
                ['Total Visits', analytics?.totals.visits ?? 0],
                ['Developer Signups', analytics?.totals.signups ?? 0],
                ['Orders', analytics?.totals.orders ?? 0],
                [
                  'Conversion Rate',
                  analytics && analytics.totals.visits > 0
                    ? `${Math.round((analytics.totals.signups / analytics.totals.visits) * 100)}%`
                    : '0%',
                ],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-2xl border border-white/10 bg-[#0d1221] p-4">
                  <div className="text-xs text-zinc-400">{label}</div>
                  <div className="mt-1 text-2xl font-bold text-white">{val}</div>
                </div>
              ))}
            </div>

            {/* Ready-to-copy UTM links */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Ready-to-Copy Social Campaign Links</h3>
              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                {[
                  ['Instagram', 'instagram', 'social'],
                  ['Facebook', 'facebook', 'social'],
                  ['YouTube', 'youtube', 'video'],
                  ['TikTok', 'tiktok', 'video'],
                ].map(([label, src, med]) => {
                  const origin = typeof window !== 'undefined' ? window.location.origin : '';
                  const link = `${origin}/?utm_source=${src}&utm_medium=${med}`;
                  return (
                    <div key={src} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-cyan-300">{label}</div>
                        <div className="truncate font-mono text-[11px] text-zinc-400">{link}</div>
                      </div>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(link);
                          setCopiedUtm(src);
                          setTimeout(() => setCopiedUtm(''), 1800);
                        }}
                        className="shrink-0 rounded bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-300"
                      >
                        {copiedUtm === src ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Breakdown by Platform */}
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Traffic Breakdown by Source</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-zinc-400">
                    <tr>
                      <th className="py-2 pr-4">Platform / Source</th>
                      <th className="py-2 px-3">Visits</th>
                      <th className="py-2 px-3">Signups</th>
                      <th className="py-2 px-3">Conversion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(analytics?.sources ?? []).map((s) => {
                      const maxVisits = Math.max(1, ...(analytics?.sources ?? []).map((x) => x.visits));
                      const barPct = Math.round((s.visits / maxVisits) * 100);
                      return (
                        <tr key={s.source}>
                          <td className="py-2.5 pr-4">
                            <div className="font-semibold capitalize text-white">{s.source}</div>
                            <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-white/10">
                              <div className="h-full bg-cyan-400" style={{ width: `${barPct}%` }} />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-zinc-200">{s.visits}</td>
                          <td className="py-2.5 px-3 text-emerald-400 font-semibold">{s.signups}</td>
                          <td className="py-2.5 px-3 text-zinc-300">{s.conversionPct}%</td>
                        </tr>
                      );
                    })}
                    {(analytics?.sources ?? []).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-zinc-500">
                          No visits tracked yet. Share one of the UTM links above or click Refresh Stats.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: API LOGS & PLAN TIERS */}
        {activeTab === 'logs' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
              <h2 className="text-lg font-bold text-white">
                Unlimited Projects &amp; Plan Tiers (Zero Auto-Pause)
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Every project stays active forever (no 7-day inactivity pause). Switch projects
                between Free, Paid (Pro), and Custom tiers anytime.
              </p>
              <div className="mt-4 space-y-2 text-xs">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#080a12] px-4 py-2.5"
                  >
                    <div>
                      <span className="font-bold text-white">{p.name}</span>{' '}
                      <span className="ml-2 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        NEVER PAUSES
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() =>
                          handleToggleSingleDevice(p.id, !(p.singleDeviceAuth ?? false))
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          p.singleDeviceAuth
                            ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/30'
                            : 'bg-white/5 text-zinc-400'
                        }`}
                      >
                        1-Device Lock: {p.singleDeviceAuth ? 'ON' : 'OFF'}
                      </button>
                      <button
                        onClick={() => handleExportBackup(p.id, p.slug)}
                        className="rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-300"
                      >
                        Export Backup
                      </button>
                      <select
                        value={p.planTier ?? 'free'}
                        onChange={(e) =>
                          handleUpdateProjectTier(p.id, e.target.value as 'free' | 'pro' | 'custom')
                        }
                        className="rounded-lg border border-white/15 bg-[#0d1221] px-2.5 py-1 text-xs text-white"
                      >
                        <option value="free">Free Tier</option>
                        <option value="pro">Paid (Pro)</option>
                        <option value="custom">Custom Enterprise</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0d1221] p-6">
              <h3 className="mb-3 text-base font-bold text-white">Recent API Request Logs</h3>
              <div className="space-y-1.5 font-mono text-xs">
                {logs.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded bg-[#080a12] px-3 py-1.5"
                  >
                    <span>
                      <strong className="text-cyan-300">{l.method}</strong> {l.path}
                    </span>
                    <span className="text-zinc-400">
                      {l.status_code} &bull; {l.duration_ms}ms
                    </span>
                  </div>
                ))}
                {logs.length === 0 && <div className="text-zinc-500">No logs recorded yet.</div>}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
