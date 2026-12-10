'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  FolderOpen,
  Home,
  LogOut,
  Moon,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Settings,
  Sun,
  Table2,
  Terminal,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { API_BASE, apiFetch } from '@/lib/api';

type DashTab =
  | 'overview'
  | 'tables'
  | 'sql'
  | 'auth'
  | 'storage'
  | 'functions'
  | 'docs'
  | 'billing'
  | 'settings';

type DashTheme = 'light' | 'dark' | 'black';

interface Developer {
  id: string;
  email: string;
  fullName: string;
  planTier: 'free' | 'pro' | 'custom';
  limits: {
    priceMonthlyUsd: number;
    maxDbMb: number;
    maxStorageMb: number;
    maxMau: number;
    neverPauses: boolean;
  };
}

interface DevProject {
  id: string;
  name: string;
  slug: string;
  anonKey: string;
  serviceKey: string;
  planTier: string;
  neverPauses: boolean;
}

interface TableColumnDef {
  name: string;
  type: string;
  nullable?: boolean;
}

interface TableMeta {
  id: string;
  name: string;
  columns?: TableColumnDef[];
}

interface StorageFileMeta {
  id: string;
  bucket: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

interface EdgeFnMeta {
  id: string;
  slug: string;
  description?: string;
  code?: string;
  is_active?: boolean;
}

const SQL_TEMPLATES = [
  {
    label: 'Server Time',
    sql: 'SELECT NOW() AS server_time, current_database() AS database_name;',
  },
  {
    label: 'List Tables',
    sql: `SELECT table_name\nFROM information_schema.tables\nWHERE table_schema NOT IN ('pg_catalog', 'information_schema')\nORDER BY table_name;`,
  },
  {
    label: 'Recent Users',
    sql: `SELECT id, email, role, created_at\nFROM _msb_users\nORDER BY created_at DESC\nLIMIT 20;`,
  },
  {
    label: 'Storage Summary',
    sql: `SELECT bucket_name, COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS total_bytes\nFROM _msb_objects\nGROUP BY bucket_name;`,
  },
];

export default function DeveloperDashboardPage() {
  const [theme, setTheme] = useState<DashTheme>('dark');
  const [token, setToken] = useState('');
  const [dev, setDev] = useState<Developer | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authError, setAuthError] = useState('');
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);

  const [tab, setTab] = useState<DashTab>('overview');
  const [projects, setProjects] = useState<DevProject[]>([]);
  const [activeProj, setActiveProj] = useState<DevProject | null>(null);
  const [newProjName, setNewProjName] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [showServiceKey, setShowServiceKey] = useState(false);

  // Usage
  const [usage, setUsage] = useState<{
    tablesCount: number;
    usersCount: number;
    storageBytes: number;
    functionsCount: number;
    apiRequests: number;
  } | null>(null);

  // Tables Editor
  const [tables, setTables] = useState<TableMeta[]>([]);
  const [selectedTable, setSelectedTable] = useState('');
  const [tableRows, setTableRows] = useState<Record<string, unknown>[]>([]);
  const [newTableName, setNewTableName] = useState('');
  const [newTableCols, setNewTableCols] = useState('title:text, is_published:boolean');
  const [showInsertRow, setShowInsertRow] = useState(false);
  const [newRowValues, setNewRowValues] = useState<Record<string, string>>({});
  const [tableJsonMode, setTableJsonMode] = useState(false);

  // SQL Editor
  const [sqlQuery, setSqlQuery] = useState(SQL_TEMPLATES[0].sql);
  const [sqlRows, setSqlRows] = useState<Record<string, unknown>[] | null>(null);
  const [sqlRaw, setSqlRaw] = useState('');
  const [sqlError, setSqlError] = useState('');
  const [sqlViewMode, setSqlViewMode] = useState<'table' | 'json'>('table');
  const [sqlHistory, setSqlHistory] = useState<string[]>([]);

  // Auth
  const [users, setUsers] = useState<Array<{ id: string; email: string; role: string; created_at?: string }>>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');

  // Storage
  const [buckets, setBuckets] = useState<Array<{ id: string; name: string; isPublic?: boolean }>>([]);
  const [selectedBucket, setSelectedBucket] = useState('');
  const [bucketFiles, setBucketFiles] = useState<StorageFileMeta[]>([]);
  const [newBucketName, setNewBucketName] = useState('');
  const [newBucketPublic, setNewBucketPublic] = useState(true);

  // Functions
  const [functionsList, setFunctionsList] = useState<EdgeFnMeta[]>([]);
  const [fnSlug, setFnSlug] = useState('hello-world');
  const [fnCode, setFnCode] = useState(
    `return { ok: true, message: "Hello from Stackwire Edge Function", input };`
  );
  const [fnInvokeResult, setFnInvokeResult] = useState('');

  // Settings
  const [renameValue, setRenameValue] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');

  // Billing & Logs
  const [logs, setLogs] = useState<
    Array<{ id: string; method: string; path: string; status_code: number; duration_ms: number }>
  >([]);
  const [myOrders, setMyOrders] = useState<
    Array<{
      id: string;
      order_number: string;
      total_amount: number;
      currency: string;
      status: string;
      receipt_brand_name: string;
    }>
  >([]);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem('stackwire_dash_theme') as DashTheme | null;
    if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'black') {
      setTheme(savedTheme);
    }

    const params = new URLSearchParams(window.location.search);
    const oauthToken = params.get('devToken');
    if (oauthToken) {
      window.localStorage.setItem('msb_dev_token', oauthToken);
      setToken(oauthToken);
      window.history.replaceState({}, '', '/dashboard');
      return;
    }
    const errParam = params.get('authError');
    if (errParam) {
      setAuthError(errParam);
      window.history.replaceState({}, '', '/dashboard');
    }
    const saved = window.localStorage.getItem('msb_dev_token');
    if (saved) setToken(saved);

    fetch(`${API_BASE}/v1/store/settings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.googleOAuthEnabled === 'boolean') {
          setGoogleOAuthEnabled(data.googleOAuthEnabled);
        }
      })
      .catch(() => {});
  }, []);

  function changeTheme(next: DashTheme) {
    setTheme(next);
    window.localStorage.setItem('stackwire_dash_theme', next);
  }

  function copyText(id: string, value: string) {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1800);
  }

  function flashStatus(msg: string) {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 3500);
  }

  async function devFetch<T>(path: string, opts: RequestInit = {}): Promise<T> {
    return apiFetch<T>(path, {
      ...opts,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.headers as Record<string, string> | undefined),
      },
    });
  }

  async function loadDashboard() {
    if (!token) return;
    try {
      const [meRes, projRes, ordRes] = await Promise.all([
        devFetch<{ developer: Developer }>('/v1/dev/me'),
        devFetch<{ projects: DevProject[] }>('/v1/dev/projects'),
        devFetch<{ orders: typeof myOrders }>('/v1/dev/orders'),
      ]);
      setDev(meRes.developer);
      setProjects(projRes.projects);
      setMyOrders(ordRes.orders);
      if (projRes.projects.length > 0 && !activeProj) {
        setActiveProj(projRes.projects[0]);
      }
    } catch {
      window.localStorage.removeItem('msb_dev_token');
      setToken('');
      setDev(null);
    }
  }

  useEffect(() => {
    if (token) loadDashboard();
  }, [token]);

  async function loadTableData(p: DevProject, tableName: string) {
    setSelectedTable(tableName);
    try {
      const r = await apiFetch<{ data: Record<string, unknown>[] }>(`/v1/rest/${tableName}`, {
        apiKey: p.serviceKey,
      });
      setTableRows(r.data ?? []);
    } catch {
      setTableRows([]);
    }
  }

  async function loadBucketFiles(p: DevProject, bucketName: string) {
    setSelectedBucket(bucketName);
    try {
      const r = await apiFetch<{ files: StorageFileMeta[] }>(
        `/v1/storage/buckets/${bucketName}/files`,
        { apiKey: p.serviceKey }
      );
      setBucketFiles(r.files ?? []);
    } catch {
      setBucketFiles([]);
    }
  }

  async function loadProjectWorkspace(p: DevProject) {
    setRenameValue(p.name);
    setDeleteConfirm('');
    try {
      const [uRes, tRes, usrRes, bRes, fRes, lRes] = await Promise.all([
        devFetch<{ usage: typeof usage }>(`/v1/dev/projects/${p.id}/usage`),
        apiFetch<{ tables: TableMeta[] }>('/v1/tables', { apiKey: p.serviceKey }),
        apiFetch<{ users: Array<{ id: string; email: string; role: string; created_at?: string }> }>(
          '/v1/auth/users',
          { apiKey: p.serviceKey }
        ),
        apiFetch<{ buckets: Array<{ id: string; name: string; isPublic?: boolean }> }>(
          '/v1/storage/buckets',
          { apiKey: p.serviceKey }
        ),
        apiFetch<{ functions: EdgeFnMeta[] }>('/v1/functions', { apiKey: p.serviceKey }),
        apiFetch<{
          logs: Array<{ id: string; method: string; path: string; status_code: number; duration_ms: number }>;
        }>('/v1/logs', { apiKey: p.serviceKey }),
      ]);
      setUsage(uRes.usage);
      setTables(tRes.tables);
      setUsers(usrRes.users);
      setBuckets(bRes.buckets);
      setFunctionsList(fRes.functions);
      setLogs(lRes.logs);

      if (tRes.tables.length > 0) {
        const target = tRes.tables.some((t) => t.name === selectedTable)
          ? selectedTable
          : tRes.tables[0].name;
        await loadTableData(p, target);
      } else {
        setSelectedTable('');
        setTableRows([]);
      }

      if (bRes.buckets.length > 0) {
        const targetB = bRes.buckets.some((b) => b.name === selectedBucket)
          ? selectedBucket
          : bRes.buckets[0].name;
        await loadBucketFiles(p, targetB);
      } else {
        setSelectedBucket('');
        setBucketFiles([]);
      }
    } catch {
      // Ignore partial load errors
    }
  }

  useEffect(() => {
    if (activeProj && token) loadProjectWorkspace(activeProj);
  }, [activeProj]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    try {
      const endpoint = authMode === 'signup' ? '/v1/dev/signup' : '/v1/dev/login';
      const res = await apiFetch<{ token: string; developer: Developer }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(
          authMode === 'signup' ? { email, password, fullName } : { email, password }
        ),
      });
      window.localStorage.setItem('msb_dev_token', res.token);
      setToken(res.token);
      setDev(res.developer);
    } catch (err: any) {
      setAuthError(err?.message ?? 'Authentication failed');
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjName.trim()) return;
    try {
      const res = await devFetch<{ project: DevProject }>('/v1/dev/projects', {
        method: 'POST',
        body: JSON.stringify({ name: newProjName.trim() }),
      });
      setNewProjName('');
      setProjects((prev) => [res.project, ...prev]);
      setActiveProj(res.project);
      flashStatus(`Created project "${res.project.name}"`);
    } catch (err: any) {
      flashStatus(err?.message ?? 'Failed to create project');
    }
  }

  async function handleRunSql() {
    if (!activeProj || !sqlQuery.trim()) return;
    setSqlError('');
    try {
      const r = await apiFetch<{ rows?: Record<string, unknown>[]; rowCount?: number }>('/v1/sql', {
        method: 'POST',
        apiKey: activeProj.serviceKey,
        body: JSON.stringify({ query: sqlQuery }),
      });
      setSqlRows(Array.isArray(r.rows) ? r.rows : []);
      setSqlRaw(JSON.stringify(r, null, 2));
      setSqlHistory((prev) => [sqlQuery, ...prev.filter((q) => q !== sqlQuery)].slice(0, 6));
      await loadProjectWorkspace(activeProj);
    } catch (err: any) {
      setSqlError(err?.message ?? 'SQL execution failed');
      setSqlRows(null);
    }
  }

  async function handleUpgrade(planTier: 'free' | 'pro' | 'custom') {
    if (planTier !== 'free') {
      try {
        const stripe = await devFetch<{ url?: string }>('/v1/billing/stripe-checkout', {
          method: 'POST',
          body: JSON.stringify({ planTier }),
        });
        if (stripe.url) {
          window.location.href = stripe.url;
          return;
        }
      } catch {
        // Fallback if Stripe is not configured yet
      }
    }
    const res = await devFetch<{ planTier: Developer['planTier']; limits: Developer['limits'] }>(
      '/v1/dev/upgrade',
      {
        method: 'POST',
        body: JSON.stringify({ planTier }),
      }
    );
    setDev((prev) => (prev ? { ...prev, planTier: res.planTier, limits: res.limits } : prev));
    flashStatus(`Plan updated to ${res.planTier.toUpperCase()}`);
  }

  // Theme class tokens
  const t = {
    light: {
      shell: 'bg-[#f8f7f4] text-[#1c1917]',
      rail: 'border-[#e7e5e4] bg-[#ffffff]',
      header: 'border-[#e7e5e4] bg-[#ffffff]',
      card: 'border-[#e7e5e4] bg-[#ffffff] shadow-sm',
      subcard: 'border-[#e7e5e4] bg-[#f5f4ef]',
      input: 'border-[#d6d3d1] bg-[#ffffff] text-[#1c1917] placeholder:text-[#78716c]',
      muted: 'text-[#78716c]',
      heading: 'text-[#1c1917]',
      codeBg: 'bg-[#f5f4ef] text-emerald-700 border border-[#e7e5e4]',
      rowHover: 'hover:bg-[#f5f4ef]',
      border: 'border-[#e7e5e4]',
      navIdle: 'text-[#78716c] hover:bg-[#f5f4ef] hover:text-[#1c1917]',
      navActive: 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-600/30',
    },
    dark: {
      shell: 'bg-[#121212] text-zinc-100',
      rail: 'border-zinc-800 bg-[#171717]',
      header: 'border-zinc-800 bg-[#171717]',
      card: 'border-zinc-800 bg-[#1c1c1c]',
      subcard: 'border-zinc-800 bg-[#121212]',
      input: 'border-zinc-700 bg-[#121212] text-white placeholder:text-zinc-500',
      muted: 'text-zinc-400',
      heading: 'text-white',
      codeBg: 'bg-[#121212] text-emerald-400 border border-zinc-800',
      rowHover: 'hover:bg-zinc-800/40',
      border: 'border-zinc-800',
      navIdle: 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100',
      navActive: 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40',
    },
    black: {
      shell: 'bg-[#000000] text-zinc-100',
      rail: 'border-zinc-900 bg-[#050505]',
      header: 'border-zinc-900 bg-[#050505]',
      card: 'border-zinc-800/80 bg-[#09090b]',
      subcard: 'border-zinc-900 bg-[#000000]',
      input: 'border-zinc-800 bg-[#000000] text-white placeholder:text-zinc-600',
      muted: 'text-zinc-400',
      heading: 'text-white',
      codeBg: 'bg-[#000000] text-emerald-400 border border-zinc-800',
      rowHover: 'hover:bg-zinc-900/70',
      border: 'border-zinc-900',
      navIdle: 'text-zinc-500 hover:bg-zinc-900 hover:text-white',
      navActive: 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40',
    },
  }[theme];

  if (!token || !dev) {
    return (
      <div className={`flex min-h-screen items-center justify-center p-6 ${t.shell}`}>
        <div className={`w-full max-w-md space-y-6 rounded-2xl border p-8 ${t.card}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h1 className={`text-lg font-bold ${t.heading}`}>Stackwire Studio</h1>
                <p className={`text-xs ${t.muted}`}>Postgres, Auth, Storage, Realtime &amp; MCP</p>
              </div>
            </div>
            <div className={`flex rounded-lg border p-0.5 text-[11px] ${t.border}`}>
              {(['light', 'dark', 'black'] as DashTheme[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => changeTheme(m)}
                  className={`rounded px-2 py-1 capitalize ${
                    theme === m ? 'bg-emerald-500 font-bold text-zinc-950' : t.muted
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className={`grid grid-cols-2 rounded-lg border p-1 text-xs ${t.subcard}`}>
            <button
              type="button"
              onClick={() => setAuthMode('signup')}
              className={`rounded-md py-1.5 font-semibold ${
                authMode === 'signup' ? 'bg-emerald-500 text-zinc-950' : t.muted
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`rounded-md py-1.5 font-semibold ${
                authMode === 'login' ? 'bg-emerald-500 text-zinc-950' : t.muted
              }`}
            >
              Sign In
            </button>
          </div>

          {authError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-3">
            {authMode === 'signup' && (
              <input
                placeholder="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={`w-full rounded-lg border px-3 py-2 text-sm ${t.input}`}
              />
            )}
            <input
              type="email"
              required
              placeholder="Developer email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm ${t.input}`}
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm ${t.input}`}
            />
            <button className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400">
              {authMode === 'signup' ? 'Start Free — 3 Projects (14d Window)' : 'Open Studio'}
            </button>
          </form>

          {googleOAuthEnabled ? (
            <>
              <div className="relative flex items-center py-1">
                <div className={`flex-grow border-t ${t.border}`} />
                <span className={`mx-3 text-[11px] ${t.muted}`}>OR</span>
                <div className={`flex-grow border-t ${t.border}`} />
              </div>

              <a
                href={`${API_BASE}/v1/dev/google?redirectTo=${encodeURIComponent(
                  typeof window !== 'undefined' ? `${window.location.origin}/dashboard` : ''
                )}`}
                className={`flex w-full items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-semibold transition ${t.card}`}
              >
                <span>Continue with Google</span>
              </a>
            </>
          ) : (
            <p className={`text-center text-[11px] ${t.muted}`}>
              Use email &amp; password above (or configure Google OAuth in Admin).
            </p>
          )}

          <Link href="/" className={`block text-center text-xs hover:underline ${t.muted}`}>
            &larr; Back to Stackwire Home
          </Link>
        </div>
      </div>
    );
  }

  const activeTableMeta = tables.find((tbl) => tbl.name === selectedTable);
  const tableColumns = activeTableMeta?.columns ?? [];
  const gridHeaders =
    tableRows.length > 0
      ? Object.keys(tableRows[0])
      : ['id', ...tableColumns.map((c) => c.name), 'created_at'];
  const sqlHeaders = sqlRows && sqlRows.length > 0 ? Object.keys(sqlRows[0]) : [];

  return (
    <div className={`flex min-h-screen ${t.shell}`}>
      {/* Slim Studio Icon Rail */}
      <aside className={`flex w-16 flex-col items-center border-r py-4 ${t.rail}`}>
        <button
          type="button"
          onClick={() => setTab('overview')}
          title="Stackwire Studio Overview"
          className="mb-6 flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500"
        >
          <Database className="h-5 w-5" />
        </button>
        <nav className="flex flex-1 flex-col gap-1.5">
          {[
            { id: 'overview', icon: Home, label: 'Project Overview' },
            { id: 'tables', icon: Table2, label: 'Table Editor' },
            { id: 'sql', icon: Terminal, label: 'SQL Editor' },
            { id: 'auth', icon: Users, label: 'Authentication' },
            { id: 'storage', icon: FolderOpen, label: 'Storage' },
            { id: 'functions', icon: Cpu, label: 'Edge Functions' },
            { id: 'docs', icon: BookOpen, label: 'API Docs & MCP' },
            { id: 'billing', icon: CreditCard, label: 'Logs & Plan ($19 Pro)' },
            { id: 'settings', icon: Settings, label: 'Project Settings' },
          ].map((item) => (
            <button
              key={item.id}
              title={item.label}
              onClick={() => setTab(item.id as DashTab)}
              className={`flex h-10 w-10 items-center justify-center rounded-lg transition ${
                tab === item.id ? t.navActive : t.navIdle
              }`}
            >
              <item.icon className="h-4 w-4" />
            </button>
          ))}
        </nav>
        <button
          title="Sign Out"
          onClick={() => {
            window.localStorage.removeItem('msb_dev_token');
            setToken('');
            setDev(null);
          }}
          className={`flex h-10 w-10 items-center justify-center rounded-lg hover:text-rose-400 ${t.navIdle}`}
        >
          <LogOut className="h-4 w-4" />
        </button>
      </aside>

      {/* Main Workspace */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Project Bar */}
        <header className={`flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3 ${t.header}`}>
          <div className="flex flex-wrap items-center gap-3">
            <span className={`text-xs font-semibold ${t.muted}`}>{dev.email}</span>
            <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-500">
              {dev.planTier} ({dev.planTier === 'pro' ? '$19/mo' : dev.planTier === 'custom' ? '$49/mo' : '$0/mo'})
            </span>
            <select
              value={activeProj?.id ?? ''}
              onChange={(e) => {
                const found = projects.find((p) => p.id === e.target.value) ?? null;
                setActiveProj(found);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs ${t.input}`}
            >
              {projects.length === 0 && <option value="">Create your first project &rarr;</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {statusMsg && <span className="text-xs font-medium text-emerald-500">{statusMsg}</span>}

            {/* Light / Dark / Pure Black Switcher */}
            <div className={`flex items-center rounded-lg border p-0.5 text-[11px] ${t.subcard}`}>
              <button
                type="button"
                title="Light Mode"
                onClick={() => changeTheme('light')}
                className={`flex items-center gap-1 rounded px-2 py-1 ${
                  theme === 'light' ? 'bg-emerald-500 font-bold text-zinc-950' : t.muted
                }`}
              >
                <Sun className="h-3 w-3" />
                Light
              </button>
              <button
                type="button"
                title="Dark Mode"
                onClick={() => changeTheme('dark')}
                className={`flex items-center gap-1 rounded px-2 py-1 ${
                  theme === 'dark' ? 'bg-emerald-500 font-bold text-zinc-950' : t.muted
                }`}
              >
                <Moon className="h-3 w-3" />
                Dark
              </button>
              <button
                type="button"
                title="Pitch Black Mode"
                onClick={() => changeTheme('black')}
                className={`rounded px-2 py-1 ${
                  theme === 'black' ? 'bg-emerald-500 font-bold text-zinc-950' : t.muted
                }`}
              >
                Black
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="flex gap-2">
              <input
                required
                placeholder="New project name"
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                className={`w-36 rounded-lg border px-2.5 py-1.5 text-xs ${t.input}`}
              />
              <button className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400">
                <Plus className="h-3.5 w-3.5" />
                New Project
              </button>
            </form>
            <button
              onClick={() => setTab('billing')}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-500"
            >
              Pro $19/mo
            </button>
            <Link
              href="/"
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${t.card}`}
              title="Go to Landing Page (keeps you signed in)"
            >
              Home
            </Link>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {!activeProj && tab !== 'billing' ? (
            <div className={`rounded-2xl border p-10 text-center ${t.card}`}>
              <h2 className={`text-lg font-bold ${t.heading}`}>Welcome to Stackwire Studio</h2>
              <p className={`mt-2 text-xs ${t.muted}`}>
                Create your first project in the top bar to provision your Postgres database, Auth,
                Storage, Edge Functions, and MCP keys.
              </p>
            </div>
          ) : (
            <>
              {/* OVERVIEW */}
              {tab === 'overview' && activeProj && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h1 className={`text-xl font-bold ${t.heading}`}>{activeProj.name}</h1>
                      <p className={`text-xs ${t.muted}`}>Slug: {activeProj.slug}</p>
                    </div>
                    <button
                      onClick={() => setTab('settings')}
                      className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${t.card}`}
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Project Settings
                    </button>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-4">
                    {[
                      ['Database Tables', usage?.tablesCount ?? 0],
                      ['Auth Users', usage?.usersCount ?? 0],
                      ['Storage Used', `${((usage?.storageBytes ?? 0) / 1024).toFixed(1)} KB`],
                      ['API Requests', usage?.apiRequests ?? 0],
                    ].map(([label, val]) => (
                      <div key={String(label)} className={`rounded-xl border p-4 ${t.card}`}>
                        <div className={`text-xs ${t.muted}`}>{label}</div>
                        <div className={`mt-1 text-2xl font-bold ${t.heading}`}>{val}</div>
                      </div>
                    ))}
                  </div>

                  <div className={`rounded-xl border p-5 space-y-4 ${t.card}`}>
                    <div className="flex items-center justify-between">
                      <h3 className={`text-sm font-bold ${t.heading}`}>Project API Credentials</h3>
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-500">
                        Active &bull; Singapore (sin1)
                      </span>
                    </div>
                    <div className="space-y-3 text-xs">
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <span className={t.muted}>Project URL</span>
                          <button
                            onClick={() => copyText('url', API_BASE)}
                            className={`flex items-center gap-1 text-[11px] ${t.muted} hover:text-emerald-500`}
                          >
                            {copiedId === 'url' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            {copiedId === 'url' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <code className={`block rounded-lg p-2.5 font-mono ${t.codeBg}`}>{API_BASE}</code>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <span className={t.muted}>Anon Public Key</span>
                          <button
                            onClick={() => copyText('anon', activeProj.anonKey)}
                            className={`flex items-center gap-1 text-[11px] ${t.muted} hover:text-emerald-500`}
                          >
                            {copiedId === 'anon' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            {copiedId === 'anon' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <code className={`block break-all rounded-lg p-2.5 font-mono ${t.codeBg}`}>
                          {activeProj.anonKey}
                        </code>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <span className={t.muted}>Service Role Key (Keep Secret)</span>
                          <div className="flex items-center gap-3">
                            <button
                              onClick={() => setShowServiceKey((s) => !s)}
                              className={`flex items-center gap-1 text-[11px] ${t.muted} hover:text-emerald-500`}
                            >
                              {showServiceKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              {showServiceKey ? 'Hide' : 'Reveal'}
                            </button>
                            <button
                              onClick={() => copyText('service', activeProj.serviceKey)}
                              className={`flex items-center gap-1 text-[11px] ${t.muted} hover:text-emerald-500`}
                            >
                              {copiedId === 'service' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              {copiedId === 'service' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                        <code className={`block break-all rounded-lg p-2.5 font-mono ${t.codeBg}`}>
                          {showServiceKey
                            ? activeProj.serviceKey
                            : `${activeProj.serviceKey.slice(0, 14)}${'•'.repeat(28)}`}
                        </code>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TABLE EDITOR */}
              {tab === 'tables' && activeProj && (
                <div className="space-y-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const columns = newTableCols.split(',').map((pair) => {
                        const [name, type = 'text'] = pair.trim().split(':');
                        return { name: name.trim(), type: type.trim() as any, nullable: true };
                      });
                      await apiFetch('/v1/tables', {
                        method: 'POST',
                        apiKey: activeProj.serviceKey,
                        body: JSON.stringify({ name: newTableName.trim(), columns }),
                      });
                      const createdName = newTableName.trim();
                      setNewTableName('');
                      await loadProjectWorkspace(activeProj);
                      await loadTableData(activeProj, createdName);
                      flashStatus(`Created table "${createdName}"`);
                    }}
                    className={`flex flex-wrap items-center gap-2 rounded-xl border p-4 ${t.card}`}
                  >
                    <input
                      required
                      placeholder="New table name (e.g. courses)"
                      value={newTableName}
                      onChange={(e) => setNewTableName(e.target.value)}
                      className={`w-52 rounded-lg border px-3 py-1.5 text-xs ${t.input}`}
                    />
                    <input
                      required
                      placeholder="Columns (title:text, price:integer, active:boolean)"
                      value={newTableCols}
                      onChange={(e) => setNewTableCols(e.target.value)}
                      className={`flex-1 min-w-[240px] rounded-lg border px-3 py-1.5 font-mono text-xs ${t.input}`}
                    />
                    <button className="flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400">
                      <Plus className="h-3.5 w-3.5" />
                      Create Table
                    </button>
                  </form>

                  <div className="grid gap-4 lg:grid-cols-4">
                    {/* Table List */}
                    <div className={`rounded-xl border p-3 space-y-1 ${t.card}`}>
                      <div className={`px-2 py-1 text-[11px] font-bold uppercase tracking-wider ${t.muted}`}>
                        Tables ({tables.length})
                      </div>
                      {tables.map((tbl) => (
                        <div
                          key={tbl.id}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs ${
                            selectedTable === tbl.name
                              ? 'bg-emerald-500/15 font-semibold text-emerald-500'
                              : `${t.rowHover}`
                          }`}
                        >
                          <button
                            onClick={() => loadTableData(activeProj, tbl.name)}
                            className="flex-1 text-left truncate"
                          >
                            {tbl.name}
                          </button>
                          <button
                            title={`Delete ${tbl.name}`}
                            onClick={async () => {
                              if (!window.confirm(`Delete table "${tbl.name}" and all its rows?`)) return;
                              await apiFetch(`/v1/tables/${tbl.name}`, {
                                method: 'DELETE',
                                apiKey: activeProj.serviceKey,
                              });
                              flashStatus(`Deleted table "${tbl.name}"`);
                              await loadProjectWorkspace(activeProj);
                            }}
                            className={`ml-2 hover:text-rose-400 ${t.muted}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      {tables.length === 0 && (
                        <div className={`px-2 py-4 text-xs ${t.muted}`}>No tables yet. Create one above.</div>
                      )}
                    </div>

                    {/* Spreadsheet Grid */}
                    <div className={`lg:col-span-3 rounded-xl border p-4 space-y-3 ${t.card}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className={`text-sm font-bold ${t.heading}`}>
                            {selectedTable || 'Select a table'}
                          </h3>
                          {selectedTable && (
                            <span className={`text-xs ${t.muted}`}>({tableRows.length} rows)</span>
                          )}
                        </div>
                        {selectedTable && (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setNewRowValues({});
                                setShowInsertRow((s) => !s);
                              }}
                              className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Insert Row
                            </button>
                            <button
                              onClick={() => loadTableData(activeProj, selectedTable)}
                              className={`rounded-lg border p-1.5 ${t.card}`}
                              title="Refresh rows"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setTableJsonMode((j) => !j)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs ${t.card}`}
                            >
                              {tableJsonMode ? 'Grid View' : 'JSON'}
                            </button>
                          </div>
                        )}
                      </div>

                      {showInsertRow && selectedTable && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const payload: Record<string, unknown> = {};
                            for (const col of tableColumns) {
                              const raw = newRowValues[col.name];
                              if (raw === undefined || raw === '') continue;
                              if (col.type === 'integer' || col.type === 'bigint' || col.type === 'numeric') {
                                payload[col.name] = Number(raw);
                              } else if (col.type === 'boolean') {
                                payload[col.name] = raw === 'true';
                              } else if (col.type === 'jsonb') {
                                payload[col.name] = JSON.parse(raw);
                              } else {
                                payload[col.name] = raw;
                              }
                            }
                            await apiFetch(`/v1/rest/${selectedTable}`, {
                              method: 'POST',
                              apiKey: activeProj.serviceKey,
                              body: JSON.stringify(payload),
                            });
                            setShowInsertRow(false);
                            await loadTableData(activeProj, selectedTable);
                            flashStatus(`Inserted row into "${selectedTable}"`);
                          }}
                          className={`rounded-xl border p-3 space-y-2 ${t.subcard}`}
                        >
                          <div className="grid gap-2 sm:grid-cols-3">
                            {tableColumns.map((col) => (
                              <div key={col.name}>
                                <label className={`block text-[11px] mb-1 ${t.muted}`}>
                                  {col.name} ({col.type})
                                </label>
                                <input
                                  placeholder={col.type === 'boolean' ? 'true / false' : col.type}
                                  value={newRowValues[col.name] ?? ''}
                                  onChange={(e) =>
                                    setNewRowValues((prev) => ({ ...prev, [col.name]: e.target.value }))
                                  }
                                  className={`w-full rounded border px-2.5 py-1 text-xs ${t.input}`}
                                />
                              </div>
                            ))}
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setShowInsertRow(false)}
                              className={`rounded px-3 py-1 text-xs ${t.muted}`}
                            >
                              Cancel
                            </button>
                            <button className="rounded bg-emerald-500 px-3 py-1 text-xs font-bold text-zinc-950">
                              Save Row
                            </button>
                          </div>
                        </form>
                      )}

                      {tableJsonMode ? (
                        <pre className={`max-h-96 overflow-auto rounded-lg p-3 font-mono text-xs ${t.codeBg}`}>
                          {JSON.stringify(tableRows, null, 2)}
                        </pre>
                      ) : (
                        <div className={`overflow-x-auto rounded-lg border ${t.border}`}>
                          <table className="w-full text-left text-xs">
                            <thead className={`border-b ${t.subcard} ${t.border}`}>
                              <tr>
                                {gridHeaders.map((h) => (
                                  <th key={h} className={`px-3 py-2 font-semibold ${t.muted}`}>
                                    {h}
                                  </th>
                                ))}
                                {tableRows.length > 0 && <th className="px-3 py-2 w-10" />}
                              </tr>
                            </thead>
                            <tbody className={`divide-y ${t.border}`}>
                              {tableRows.map((row, idx) => (
                                <tr key={String(row.id ?? idx)} className={t.rowHover}>
                                  {gridHeaders.map((h) => (
                                    <td key={h} className="px-3 py-2 font-mono max-w-[220px] truncate">
                                      {row[h] === null || row[h] === undefined
                                        ? 'NULL'
                                        : typeof row[h] === 'object'
                                          ? JSON.stringify(row[h])
                                          : String(row[h])}
                                    </td>
                                  ))}
                                  <td className="px-3 py-2 text-right">
                                    {row.id ? (
                                      <button
                                        title="Delete row"
                                        onClick={async () => {
                                          await apiFetch(`/v1/rest/${selectedTable}?id=eq.${row.id}`, {
                                            method: 'DELETE',
                                            apiKey: activeProj.serviceKey,
                                          });
                                          await loadTableData(activeProj, selectedTable);
                                        }}
                                        className={`hover:text-rose-400 ${t.muted}`}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    ) : null}
                                  </td>
                                </tr>
                              ))}
                              {tableRows.length === 0 && (
                                <tr>
                                  <td colSpan={gridHeaders.length + 1} className={`px-3 py-8 text-center ${t.muted}`}>
                                    {selectedTable
                                      ? 'No rows in this table yet. Click "Insert Row" to add one.'
                                      : 'Select or create a table on the left.'}
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* SQL EDITOR */}
              {tab === 'sql' && activeProj && (
                <div className="space-y-4">
                  <div className={`rounded-xl border p-5 space-y-3 ${t.card}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className={`text-sm font-bold ${t.heading}`}>SQL Editor</h3>
                        {SQL_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.label}
                            onClick={() => setSqlQuery(tpl.sql)}
                            className={`rounded-md border px-2 py-1 text-[11px] ${t.subcard} hover:border-emerald-500/50`}
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={handleRunSql}
                        className="flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Run Query
                      </button>
                    </div>

                    <textarea
                      rows={6}
                      value={sqlQuery}
                      onChange={(e) => setSqlQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          handleRunSql();
                        }
                      }}
                      className={`w-full rounded-lg border p-3 font-mono text-xs ${t.input}`}
                    />

                    {sqlHistory.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className={t.muted}>History:</span>
                        {sqlHistory.map((h, i) => (
                          <button
                            key={i}
                            onClick={() => setSqlQuery(h)}
                            className={`max-w-[200px] truncate rounded border px-2 py-0.5 font-mono ${t.subcard} ${t.muted}`}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                    )}

                    {sqlError && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
                        {sqlError}
                      </div>
                    )}

                    {sqlRows !== null && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className={t.muted}>{sqlRows.length} rows returned</span>
                          <div className="flex gap-1">
                            <button
                              onClick={() => setSqlViewMode('table')}
                              className={`rounded px-2 py-0.5 ${
                                sqlViewMode === 'table' ? 'bg-emerald-500 text-zinc-950 font-bold' : t.muted
                              }`}
                            >
                              Table
                            </button>
                            <button
                              onClick={() => setSqlViewMode('json')}
                              className={`rounded px-2 py-0.5 ${
                                sqlViewMode === 'json' ? 'bg-emerald-500 text-zinc-950 font-bold' : t.muted
                              }`}
                            >
                              JSON
                            </button>
                          </div>
                        </div>

                        {sqlViewMode === 'table' && sqlHeaders.length > 0 ? (
                          <div className={`overflow-x-auto rounded-lg border ${t.border}`}>
                            <table className="w-full text-left text-xs">
                              <thead className={`border-b ${t.subcard} ${t.border}`}>
                                <tr>
                                  {sqlHeaders.map((h) => (
                                    <th key={h} className={`px-3 py-2 font-semibold ${t.muted}`}>
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className={`divide-y ${t.border}`}>
                                {sqlRows.map((row, idx) => (
                                  <tr key={idx} className={t.rowHover}>
                                    {sqlHeaders.map((h) => (
                                      <td key={h} className="px-3 py-2 font-mono max-w-[260px] truncate">
                                        {typeof row[h] === 'object' && row[h] !== null
                                          ? JSON.stringify(row[h])
                                          : String(row[h] ?? 'NULL')}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <pre className={`max-h-80 overflow-auto rounded-lg p-3 font-mono text-xs ${t.codeBg}`}>
                            {sqlRaw}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* AUTHENTICATION */}
              {tab === 'auth' && activeProj && (
                <div className="space-y-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch('/v1/auth/signup', {
                        method: 'POST',
                        apiKey: activeProj.anonKey,
                        body: JSON.stringify({ email: newUserEmail, password: newUserPassword }),
                      });
                      setNewUserEmail('');
                      setNewUserPassword('');
                      await loadProjectWorkspace(activeProj);
                      flashStatus('Added project user');
                    }}
                    className={`flex flex-wrap items-center gap-2 rounded-xl border p-4 ${t.card}`}
                  >
                    <input
                      type="email"
                      required
                      placeholder="User email (e.g. student@example.com)"
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      className={`flex-1 min-w-[200px] rounded-lg border px-3 py-1.5 text-xs ${t.input}`}
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Password (min 6 chars)"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className={`w-48 rounded-lg border px-3 py-1.5 text-xs ${t.input}`}
                    />
                    <button className="flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950">
                      <Plus className="h-3.5 w-3.5" />
                      Add User
                    </button>
                  </form>

                  <div className={`rounded-xl border p-5 ${t.card}`}>
                    <h3 className={`mb-3 text-sm font-bold ${t.heading}`}>
                      Project Users ({users.length})
                    </h3>
                    <div className={`overflow-x-auto rounded-lg border ${t.border}`}>
                      <table className="w-full text-left text-xs">
                        <thead className={`border-b ${t.subcard} ${t.border}`}>
                          <tr>
                            <th className={`px-3 py-2 ${t.muted}`}>ID</th>
                            <th className={`px-3 py-2 ${t.muted}`}>Email</th>
                            <th className={`px-3 py-2 ${t.muted}`}>Role</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${t.border}`}>
                          {users.map((u) => (
                            <tr key={u.id} className={t.rowHover}>
                              <td className={`px-3 py-2 font-mono ${t.muted}`}>{u.id.slice(0, 8)}...</td>
                              <td className="px-3 py-2">{u.email}</td>
                              <td className="px-3 py-2">
                                <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-500">
                                  {u.role}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {users.length === 0 && (
                            <tr>
                              <td colSpan={3} className={`px-3 py-6 text-center ${t.muted}`}>
                                No users registered in this project yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* STORAGE */}
              {tab === 'storage' && activeProj && (
                <div className="space-y-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch('/v1/storage/buckets', {
                        method: 'POST',
                        apiKey: activeProj.serviceKey,
                        body: JSON.stringify({ name: newBucketName.trim(), isPublic: newBucketPublic }),
                      });
                      const created = newBucketName.trim();
                      setNewBucketName('');
                      await loadProjectWorkspace(activeProj);
                      await loadBucketFiles(activeProj, created);
                      flashStatus(`Created bucket "${created}"`);
                    }}
                    className={`flex flex-wrap items-center gap-3 rounded-xl border p-4 ${t.card}`}
                  >
                    <input
                      required
                      placeholder="New bucket name (e.g. avatars)"
                      value={newBucketName}
                      onChange={(e) => setNewBucketName(e.target.value)}
                      className={`w-60 rounded-lg border px-3 py-1.5 text-xs ${t.input}`}
                    />
                    <label className={`flex items-center gap-1.5 text-xs ${t.muted}`}>
                      <input
                        type="checkbox"
                        checked={newBucketPublic}
                        onChange={(e) => setNewBucketPublic(e.target.checked)}
                      />
                      Public bucket
                    </label>
                    <button className="flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950">
                      <Plus className="h-3.5 w-3.5" />
                      Create Bucket
                    </button>
                  </form>

                  <div className="grid gap-4 lg:grid-cols-4">
                    <div className={`rounded-xl border p-3 space-y-1 ${t.card}`}>
                      <div className={`px-2 py-1 text-[11px] font-bold uppercase ${t.muted}`}>
                        Buckets ({buckets.length})
                      </div>
                      {buckets.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => loadBucketFiles(activeProj, b.name)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs ${
                            selectedBucket === b.name
                              ? 'bg-emerald-500/15 font-semibold text-emerald-500'
                              : t.rowHover
                          }`}
                        >
                          <span>{b.name}</span>
                          <span className={`text-[10px] ${t.muted}`}>{b.isPublic ? 'public' : 'private'}</span>
                        </button>
                      ))}
                      {buckets.length === 0 && (
                        <div className={`px-2 py-4 text-xs ${t.muted}`}>No buckets yet.</div>
                      )}
                    </div>

                    <div className={`lg:col-span-3 rounded-xl border p-4 space-y-3 ${t.card}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className={`text-sm font-bold ${t.heading}`}>
                          {selectedBucket ? `Bucket: ${selectedBucket}` : 'Select a bucket'}
                        </h3>
                        {selectedBucket && (
                          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950">
                            <Upload className="h-3.5 w-3.5" />
                            Upload File
                            <input
                              type="file"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = async () => {
                                  const dataUrl = String(reader.result ?? '');
                                  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
                                  await apiFetch(`/v1/storage/buckets/${selectedBucket}/upload`, {
                                    method: 'POST',
                                    apiKey: activeProj.serviceKey,
                                    body: JSON.stringify({
                                      path: file.name,
                                      contentBase64: base64,
                                      mimeType: file.type || 'application/octet-stream',
                                    }),
                                  });
                                  await loadBucketFiles(activeProj, selectedBucket);
                                  flashStatus(`Uploaded "${file.name}"`);
                                };
                                reader.readAsDataURL(file);
                              }}
                            />
                          </label>
                        )}
                      </div>

                      <div className={`overflow-x-auto rounded-lg border ${t.border}`}>
                        <table className="w-full text-left text-xs">
                          <thead className={`border-b ${t.subcard} ${t.border}`}>
                            <tr>
                              <th className={`px-3 py-2 ${t.muted}`}>File Path</th>
                              <th className={`px-3 py-2 ${t.muted}`}>Type</th>
                              <th className={`px-3 py-2 ${t.muted}`}>Size</th>
                              <th className={`px-3 py-2 ${t.muted}`}>URL</th>
                            </tr>
                          </thead>
                          <tbody className={`divide-y ${t.border}`}>
                            {bucketFiles.map((f) => {
                              const fileUrl = `${API_BASE}/v1/storage/buckets/${f.bucket}/files/${f.path}`;
                              return (
                                <tr key={f.id} className={t.rowHover}>
                                  <td className="px-3 py-2 font-mono">{f.path}</td>
                                  <td className={`px-3 py-2 ${t.muted}`}>{f.mimeType}</td>
                                  <td className={`px-3 py-2 ${t.muted}`}>
                                    {(f.sizeBytes / 1024).toFixed(1)} KB
                                  </td>
                                  <td className="px-3 py-2">
                                    <button
                                      onClick={() => copyText(f.id, fileUrl)}
                                      className="flex items-center gap-1 text-emerald-500 hover:underline"
                                    >
                                      <Copy className="h-3 w-3" />
                                      {copiedId === f.id ? 'Copied' : 'Copy URL'}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                            {bucketFiles.length === 0 && (
                              <tr>
                                <td colSpan={4} className={`px-3 py-6 text-center ${t.muted}`}>
                                  {selectedBucket ? 'No files in this bucket yet.' : 'Create or select a bucket.'}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* EDGE FUNCTIONS */}
              {tab === 'functions' && activeProj && (
                <div className="space-y-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch('/v1/functions', {
                        method: 'POST',
                        apiKey: activeProj.serviceKey,
                        body: JSON.stringify({ slug: fnSlug.trim(), code: fnCode }),
                      });
                      await loadProjectWorkspace(activeProj);
                      flashStatus(`Deployed function "${fnSlug.trim()}"`);
                    }}
                    className={`rounded-xl border p-5 space-y-3 ${t.card}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className={`text-sm font-bold ${t.heading}`}>Deploy Edge Function</h3>
                      <div className="flex items-center gap-2">
                        <input
                          required
                          pattern="[a-z0-9-]+"
                          placeholder="slug (e.g. hello-world)"
                          value={fnSlug}
                          onChange={(e) => setFnSlug(e.target.value)}
                          className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${t.input}`}
                        />
                        <button className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950">
                          Deploy
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={fnCode}
                      onChange={(e) => setFnCode(e.target.value)}
                      className={`w-full rounded-lg border p-3 font-mono text-xs ${t.input}`}
                    />
                  </form>

                  <div className={`rounded-xl border p-5 space-y-3 ${t.card}`}>
                    <h3 className={`text-sm font-bold ${t.heading}`}>
                      Deployed Functions ({functionsList.length})
                    </h3>
                    {functionsList.map((f) => (
                      <div
                        key={f.id}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs ${t.subcard}`}
                      >
                        <span className="font-mono text-emerald-500">/v1/functions/{f.slug}/invoke</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={async () => {
                              const r = await apiFetch(`/v1/functions/${f.slug}/invoke`, {
                                method: 'POST',
                                apiKey: activeProj.serviceKey,
                                body: JSON.stringify({ test: true, timestamp: Date.now() }),
                              });
                              setFnInvokeResult(JSON.stringify(r, null, 2));
                            }}
                            className="flex items-center gap-1 rounded bg-emerald-500 px-3 py-1 font-bold text-zinc-950"
                          >
                            <Play className="h-3 w-3" />
                            Test Invoke
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/v1/functions/${f.slug}`, {
                                method: 'DELETE',
                                apiKey: activeProj.serviceKey,
                              });
                              await loadProjectWorkspace(activeProj);
                            }}
                            className={`rounded p-1 hover:text-rose-400 ${t.muted}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {fnInvokeResult && (
                      <pre className={`max-h-60 overflow-auto rounded-lg p-3 font-mono text-xs ${t.codeBg}`}>
                        {fnInvokeResult}
                      </pre>
                    )}
                  </div>
                </div>
              )}

              {/* API DOCS & MCP */}
              {tab === 'docs' && activeProj && (
                <div className="space-y-6">
                  <div className={`rounded-xl border p-5 space-y-4 ${t.card}`}>
                    <h3 className={`text-sm font-bold ${t.heading}`}>
                      1-Prompt VibeCoder Setup (Bolt, Cursor, ChatGPT, Claude, Gemini)
                    </h3>
                    <p className={`text-xs ${t.muted}`}>
                      Paste this prompt into any AI coder so it builds tables, auth, storage, and UI
                      automatically on your Stackwire project:
                    </p>
                    <pre className={`overflow-auto rounded-lg p-4 font-mono text-xs whitespace-pre-wrap ${t.codeBg}`}>
{`Use Stackwire Cloud as my backend (${API_BASE}).
Read ${API_BASE}/llms.txt for full docs.
Public Anon Key: ${activeProj.anonKey}
Use @stackwire/js: createClient('${API_BASE}', '${activeProj.anonKey}').`}
                    </pre>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className={`rounded-xl border p-5 space-y-2 ${t.card}`}>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                        Cursor / Claude Desktop / Antigravity MCP Config
                      </h4>
                      <pre className={`overflow-auto rounded-lg p-3 font-mono text-[11px] ${t.codeBg}`}>
{`{
  "mcpServers": {
    "stackwire": {
      "url": "${API_BASE}/v1/mcp",
      "headers": {
        "x-api-key": "${activeProj.serviceKey}"
      }
    }
  }
}`}
                      </pre>
                    </div>
                    <div className={`rounded-xl border p-5 space-y-2 ${t.card}`}>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                        ChatGPT Custom GPT Actions &amp; llms.txt
                      </h4>
                      <div className="space-y-2 text-xs">
                        <div>
                          <div className={t.muted}>OpenAPI 3.0 Spec URL (Import in ChatGPT):</div>
                          <code className={`mt-1 block rounded p-2 font-mono ${t.codeBg}`}>
                            {API_BASE}/v1/openapi.json
                          </code>
                        </div>
                        <div>
                          <div className={t.muted}>AI Coder Docs URL (/llms.txt):</div>
                          <code className={`mt-1 block rounded p-2 font-mono ${t.codeBg}`}>
                            {API_BASE}/llms.txt
                          </code>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* BILLING & LOGS */}
              {tab === 'billing' && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-3">
                    {[
                      {
                        id: 'free',
                        name: 'Free Starter',
                        price: '$0/mo',
                        features: [
                          '3 Projects Free (Generous Starter Quota)',
                          '14-Day Inactivity Window',
                          '500 MB DB + 1 GB Storage',
                          'Auth, REST, Realtime & AI MCP',
                        ],
                      },
                      {
                        id: 'pro',
                        name: 'Pro Plan (Best Value)',
                        price: '$19/mo',
                        features: [
                          'Competitive Market Pricing — Built for Scale',
                          'Unlimited Projects & Never Pauses',
                          '8 GB DB + 100 GB Storage + 100k MAU',
                          '1-Device Lock, Backups & Priority AI',
                        ],
                      },
                      {
                        id: 'custom',
                        name: 'Custom / Dedicated',
                        price: '$49/mo',
                        features: [
                          '100 GB+ DB & 1 TB Storage',
                          'Dedicated Hostinger / VPS / AWS',
                          'Custom Domain & SLA Support',
                          'White-Label Studio & Billing',
                        ],
                      },
                    ].map((plan) => (
                      <div
                        key={plan.id}
                        className={`rounded-2xl border p-5 ${
                          dev.planTier === plan.id
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : t.card
                        }`}
                      >
                        <div className={`text-sm font-bold ${t.heading}`}>{plan.name}</div>
                        <div className="mt-1 text-2xl font-extrabold text-emerald-500">
                          {plan.price}
                        </div>
                        <ul className={`mt-4 space-y-1.5 text-xs ${t.muted}`}>
                          {plan.features.map((f) => (
                            <li key={f} className="flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                        <button
                          onClick={() => handleUpgrade(plan.id as 'free' | 'pro' | 'custom')}
                          className="mt-5 w-full rounded-lg bg-emerald-500 py-2 text-xs font-bold text-zinc-950"
                        >
                          {dev.planTier === plan.id ? 'Current Plan' : `Select ${plan.name}`}
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className={`rounded-xl border p-5 ${t.card}`}>
                    <h3 className={`mb-3 text-sm font-bold ${t.heading}`}>My Orders &amp; Receipts</h3>
                    {myOrders.map((o) => (
                      <div
                        key={o.id}
                        className={`flex items-center justify-between border-b py-2 text-xs ${t.border}`}
                      >
                        <div>
                          <span className={`font-mono font-bold ${t.heading}`}>{o.order_number}</span>{' '}
                          <span className={t.muted}>({o.receipt_brand_name})</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-emerald-500">
                            {o.currency} {o.total_amount}
                          </span>
                          <span className={`rounded px-2 py-0.5 uppercase ${t.subcard}`}>{o.status}</span>
                        </div>
                      </div>
                    ))}
                    {myOrders.length === 0 && (
                      <div className={`text-xs ${t.muted}`}>No orders found for {dev.email}.</div>
                    )}
                  </div>

                  <div className={`rounded-xl border p-5 ${t.card}`}>
                    <h3 className={`mb-3 text-sm font-bold ${t.heading}`}>Recent API Logs</h3>
                    {logs.map((l) => (
                      <div
                        key={l.id}
                        className={`flex justify-between border-b py-1.5 font-mono text-xs ${t.border}`}
                      >
                        <span>
                          <strong className="text-emerald-500">{l.method}</strong> {l.path}
                        </span>
                        <span className={t.muted}>
                          {l.status_code} &bull; {l.duration_ms}ms
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* PROJECT SETTINGS */}
              {tab === 'settings' && activeProj && (
                <div className="max-w-3xl space-y-6">
                  {/* General */}
                  <div className={`rounded-xl border p-5 space-y-4 ${t.card}`}>
                    <h3 className={`text-sm font-bold ${t.heading}`}>General Settings</h3>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await devFetch<{ project: DevProject }>(
                          `/v1/dev/projects/${activeProj.id}`,
                          {
                            method: 'PATCH',
                            body: JSON.stringify({ name: renameValue }),
                          }
                        );
                        setProjects((prev) =>
                          prev.map((p) => (p.id === res.project.id ? res.project : p))
                        );
                        setActiveProj(res.project);
                        flashStatus('Project renamed');
                      }}
                      className="flex flex-wrap items-end gap-3"
                    >
                      <div className="flex-1 min-w-[200px]">
                        <label className={`block text-xs mb-1 ${t.muted}`}>Project Name</label>
                        <input
                          required
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className={`w-full rounded-lg border px-3 py-2 text-xs ${t.input}`}
                        />
                      </div>
                      <button className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950">
                        Save Name
                      </button>
                    </form>
                    <div className="grid gap-3 sm:grid-cols-2 text-xs">
                      <div>
                        <span className={t.muted}>Project ID</span>
                        <code className={`mt-1 block rounded p-2 font-mono ${t.codeBg}`}>{activeProj.id}</code>
                      </div>
                      <div>
                        <span className={t.muted}>Project Slug</span>
                        <code className={`mt-1 block rounded p-2 font-mono ${t.codeBg}`}>{activeProj.slug}</code>
                      </div>
                    </div>
                  </div>

                  {/* API Keys & Rotation */}
                  <div className={`rounded-xl border p-5 space-y-4 ${t.card}`}>
                    <div className="flex items-center justify-between">
                      <h3 className={`text-sm font-bold ${t.heading}`}>API Keys &amp; Security</h3>
                      <button
                        onClick={async () => {
                          if (
                            !window.confirm(
                              'Rotate Service Role Key? Existing backend apps using the old key will stop working until updated.'
                            )
                          )
                            return;
                          const res = await devFetch<{ project: DevProject }>(
                            `/v1/dev/projects/${activeProj.id}/rotate-keys`,
                            {
                              method: 'POST',
                              body: JSON.stringify({ target: 'service' }),
                            }
                          );
                          setProjects((prev) =>
                            prev.map((p) => (p.id === res.project.id ? res.project : p))
                          );
                          setActiveProj(res.project);
                          flashStatus('Service Role Key rotated');
                        }}
                        className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${t.subcard}`}
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Rotate Service Key
                      </button>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div>
                        <div className="mb-1 flex justify-between">
                          <span className={t.muted}>Anon Public Key</span>
                          <button
                            onClick={() => copyText('set-anon', activeProj.anonKey)}
                            className="text-emerald-500 hover:underline"
                          >
                            {copiedId === 'set-anon' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <code className={`block break-all rounded-lg p-2.5 font-mono ${t.codeBg}`}>
                          {activeProj.anonKey}
                        </code>
                      </div>

                      <div>
                        <div className="mb-1 flex justify-between">
                          <span className={t.muted}>Service Role Secret Key</span>
                          <div className="flex gap-3">
                            <button
                              onClick={() => setShowServiceKey((s) => !s)}
                              className="flex items-center gap-1 text-emerald-500 hover:underline"
                            >
                              {showServiceKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              {showServiceKey ? 'Hide' : 'Reveal'}
                            </button>
                            <button
                              onClick={() => copyText('set-service', activeProj.serviceKey)}
                              className="text-emerald-500 hover:underline"
                            >
                              {copiedId === 'set-service' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                        <code className={`block break-all rounded-lg p-2.5 font-mono ${t.codeBg}`}>
                          {showServiceKey
                            ? activeProj.serviceKey
                            : `${activeProj.serviceKey.slice(0, 14)}${'•'.repeat(28)}`}
                        </code>
                      </div>
                    </div>
                  </div>

                  {/* Danger Zone */}
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-rose-400">Danger Zone</h3>
                    <p className={`text-xs ${t.muted}`}>
                      Deleting <strong>{activeProj.name}</strong> permanently drops its Postgres
                      schema, tables, users, storage files, and edge functions. Type{' '}
                      <code className="font-mono text-rose-400">{activeProj.name}</code> to confirm.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        placeholder={`Type "${activeProj.name}" to confirm`}
                        value={deleteConfirm}
                        onChange={(e) => setDeleteConfirm(e.target.value)}
                        className={`flex-1 min-w-[200px] rounded-lg border px-3 py-2 text-xs ${t.input}`}
                      />
                      <button
                        disabled={deleteConfirm !== activeProj.name}
                        onClick={async () => {
                          await devFetch(`/v1/dev/projects/${activeProj.id}`, {
                            method: 'DELETE',
                          });
                          const remaining = projects.filter((p) => p.id !== activeProj.id);
                          setProjects(remaining);
                          setActiveProj(remaining[0] ?? null);
                          setTab('overview');
                          flashStatus(`Deleted project "${activeProj.name}"`);
                        }}
                        className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                      >
                        Delete Project
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
