'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Copy,
  Cpu,
  CreditCard,
  Database,
  FolderOpen,
  Home,
  LogOut,
  Play,
  Plus,
  Shield,
  Table2,
  Terminal,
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
  | 'billing';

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

export default function DeveloperDashboardPage() {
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

  // Usage
  const [usage, setUsage] = useState<{
    tablesCount: number;
    usersCount: number;
    storageBytes: number;
    functionsCount: number;
    apiRequests: number;
  } | null>(null);

  // Tables / SQL / Auth / Storage / Functions / Logs
  const [tables, setTables] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedTable, setSelectedTable] = useState('');
  const [tableRows, setTableRows] = useState<unknown[]>([]);
  const [newTableName, setNewTableName] = useState('');
  const [newTableCols, setNewTableCols] = useState('title:text, is_published:boolean');
  const [sqlQuery, setSqlQuery] = useState('SELECT NOW() AS server_time;');
  const [sqlResult, setSqlResult] = useState('');
  const [users, setUsers] = useState<Array<{ id: string; email: string; role: string }>>([]);
  const [buckets, setBuckets] = useState<Array<{ id: string; name: string }>>([]);
  const [functionsList, setFunctionsList] = useState<Array<{ id: string; slug: string }>>([]);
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

  async function loadProjectWorkspace(p: DevProject) {
    try {
      const [uRes, tRes, usrRes, bRes, fRes, lRes] = await Promise.all([
        devFetch<{ usage: typeof usage }>(`/v1/dev/projects/${p.id}/usage`),
        apiFetch<{ tables: Array<{ id: string; name: string }> }>('/v1/tables', {
          apiKey: p.serviceKey,
        }),
        apiFetch<{ users: Array<{ id: string; email: string; role: string }> }>('/v1/auth/users', {
          apiKey: p.serviceKey,
        }),
        apiFetch<{ buckets: Array<{ id: string; name: string }> }>('/v1/storage/buckets', {
          apiKey: p.serviceKey,
        }),
        apiFetch<{ functions: Array<{ id: string; slug: string }> }>('/v1/functions', {
          apiKey: p.serviceKey,
        }),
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
    const res = await devFetch<{ project: DevProject }>('/v1/dev/projects', {
      method: 'POST',
      body: JSON.stringify({ name: newProjName.trim() }),
    });
    setNewProjName('');
    setProjects((prev) => [res.project, ...prev]);
    setActiveProj(res.project);
    setStatusMsg(`Created project "${res.project.name}"`);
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
        // Fallback to direct tier activation when Stripe is not configured yet
      }
    }
    await devFetch('/v1/dev/upgrade', {
      method: 'POST',
      body: JSON.stringify({ planTier }),
    });
    await loadDashboard();
    setStatusMsg(`Switched plan to ${planTier.toUpperCase()}`);
  }

  if (!dev) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090c10] p-6 text-zinc-100">
        <div className="w-full max-w-md space-y-5 rounded-2xl border border-emerald-500/20 bg-[#10141c] p-7 shadow-2xl">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Stackwire Cloud</h1>
              <p className="text-xs text-zinc-400">
                Free ($0 &middot; 3 projects &middot; 14d pause) or Pro ($19/mo &mdash; competitive market pricing)
              </p>
            </div>
          </div>

          <div className="flex rounded-lg border border-zinc-800 bg-zinc-900 p-1 text-xs">
            <button
              onClick={() => setAuthMode('signup')}
              className={`flex-1 rounded-md py-1.5 font-semibold ${
                authMode === 'signup' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              Create Free Account
            </button>
            <button
              onClick={() => setAuthMode('login')}
              className={`flex-1 rounded-md py-1.5 font-semibold ${
                authMode === 'login' ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleAuth} className="space-y-3">
            {authMode === 'signup' && (
              <input
                required
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-[#090c10] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
              />
            )}
            <input
              required
              type="email"
              placeholder="Developer Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-[#090c10] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
            />
            <input
              required
              type="password"
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-[#090c10] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
            />
            {authError && (
              <div className="rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-300">
                {authError}
              </div>
            )}
            <button className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400">
              {authMode === 'signup' ? 'Start Free (No Pause, Unlimited Projects)' : 'Sign In'}
            </button>
          </form>

          {googleOAuthEnabled ? (
            <>
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-zinc-800" />
                <span className="mx-3 text-[11px] text-zinc-500">OR</span>
                <div className="flex-grow border-t border-zinc-800" />
              </div>

              <a
                href={`${API_BASE}/v1/dev/google?redirectTo=${encodeURIComponent(
                  typeof window !== 'undefined' ? `${window.location.origin}/dashboard` : ''
                )}`}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800"
              >
                <span>Continue with Google</span>
              </a>
            </>
          ) : (
            <p className="text-center text-[11px] text-zinc-500">
              Use email &amp; password above (or configure Google OAuth in Admin).
            </p>
          )}

          <Link href="/" className="block text-center text-xs text-zinc-400 hover:text-white">
            &larr; Back to Storefront
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#090c10] text-zinc-100">
      {/* Supabase-Inspired Slim Icon Rail */}
      <aside className="flex w-16 flex-col items-center border-r border-zinc-800/80 bg-[#0d1117] py-4">
        <div className="mb-6 flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
          <Database className="h-5 w-5" />
        </div>
        <nav className="flex flex-1 flex-col gap-2">
          {[
            { id: 'overview', icon: Home, label: 'Project Overview' },
            { id: 'tables', icon: Table2, label: 'Table Editor' },
            { id: 'sql', icon: Terminal, label: 'SQL Editor' },
            { id: 'auth', icon: Users, label: 'Authentication' },
            { id: 'storage', icon: FolderOpen, label: 'Storage' },
            { id: 'functions', icon: Cpu, label: 'Edge Functions' },
            { id: 'docs', icon: BookOpen, label: 'API Docs & SDK' },
            { id: 'billing', icon: CreditCard, label: 'Logs & Plan ($16 Pro)' },
          ].map((item) => (
            <button
              key={item.id}
              title={item.label}
              onClick={() => setTab(item.id as DashTab)}
              className={`flex h-10 w-10 items-center justify-center rounded-lg transition ${
                tab === item.id
                  ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40'
                  : 'text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200'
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
          className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </aside>

      {/* Main Workspace */}
      <div className="flex flex-1 flex-col">
        {/* Top Project Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#0d1117] px-6 py-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-zinc-400">{dev.email}</span>
            <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-400">
              {dev.planTier} ({dev.planTier === 'pro' ? '$19/mo' : dev.planTier === 'custom' ? '$49/mo' : '$0/mo'})
            </span>
            <select
              value={activeProj?.id ?? ''}
              onChange={(e) => {
                const found = projects.find((p) => p.id === e.target.value) ?? null;
                setActiveProj(found);
              }}
              className="rounded-lg border border-zinc-700 bg-[#090c10] px-3 py-1.5 text-xs text-white"
            >
              {projects.length === 0 && <option value="">Create your first project &rarr;</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            {statusMsg && <span className="text-xs text-emerald-400">{statusMsg}</span>}
            <form onSubmit={handleCreateProject} className="flex gap-2">
              <input
                required
                placeholder="New project name"
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                className="w-40 rounded-lg border border-zinc-700 bg-[#090c10] px-2.5 py-1.5 text-xs text-white"
              />
              <button className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950">
                <Plus className="h-3.5 w-3.5" />
                New Project
              </button>
            </form>
            <button
              onClick={() => setTab('billing')}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300"
            >
              Pro $19/mo
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {!activeProj && tab !== 'billing' ? (
            <div className="rounded-2xl border border-zinc-800 bg-[#10141c] p-10 text-center">
              <h2 className="text-lg font-bold text-white">Welcome to My Super Base</h2>
              <p className="mt-2 text-xs text-zinc-400">
                Create your first project in the top bar to get your Postgres database, Auth,
                Storage, Realtime, and SDK keys.
              </p>
            </div>
          ) : (
            <>
              {tab === 'overview' && activeProj && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-4">
                    {[
                      ['Database Tables', usage?.tablesCount ?? 0],
                      ['Auth Users', usage?.usersCount ?? 0],
                      ['Storage Used', `${((usage?.storageBytes ?? 0) / 1024).toFixed(1)} KB`],
                      ['API Requests', usage?.apiRequests ?? 0],
                    ].map(([label, val]) => (
                      <div
                        key={String(label)}
                        className="rounded-xl border border-zinc-800 bg-[#10141c] p-4"
                      >
                        <div className="text-xs text-zinc-400">{label}</div>
                        <div className="mt-1 text-2xl font-bold text-white">{val}</div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5 space-y-3">
                    <h3 className="text-sm font-bold text-white">Project API Credentials</h3>
                    <div className="text-xs space-y-2">
                      <div>
                        <span className="text-zinc-400">Project URL:</span>
                        <code className="mt-1 block rounded bg-[#090c10] p-2 text-emerald-400">
                          {API_BASE}
                        </code>
                      </div>
                      <div>
                        <span className="text-zinc-400">Anon Public Key:</span>
                        <code className="mt-1 block rounded bg-[#090c10] p-2 text-emerald-400">
                          {activeProj.anonKey}
                        </code>
                      </div>
                      <div>
                        <span className="text-zinc-400">Service Role Key (Keep Secret):</span>
                        <code className="mt-1 block rounded bg-[#090c10] p-2 text-amber-400">
                          {activeProj.serviceKey}
                        </code>
                      </div>
                    </div>
                  </div>
                </div>
              )}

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
                      setNewTableName('');
                      await loadProjectWorkspace(activeProj);
                    }}
                    className="flex flex-wrap gap-2 rounded-xl border border-zinc-800 bg-[#10141c] p-4"
                  >
                    <input
                      required
                      placeholder="Table name"
                      value={newTableName}
                      onChange={(e) => setNewTableName(e.target.value)}
                      className="rounded-lg border border-zinc-700 bg-[#090c10] px-3 py-1.5 text-xs text-white"
                    />
                    <input
                      required
                      value={newTableCols}
                      onChange={(e) => setNewTableCols(e.target.value)}
                      className="flex-1 rounded-lg border border-zinc-700 bg-[#090c10] px-3 py-1.5 text-xs text-white"
                    />
                    <button className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950">
                      Create Table
                    </button>
                  </form>

                  <div className="grid gap-4 lg:grid-cols-3">
                    <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-4">
                      {tables.map((t) => (
                        <button
                          key={t.id}
                          onClick={async () => {
                            setSelectedTable(t.name);
                            const r = await apiFetch<{ data: unknown[] }>(`/v1/rest/${t.name}`, {
                              apiKey: activeProj.serviceKey,
                            });
                            setTableRows(r.data);
                          }}
                          className={`block w-full rounded px-3 py-2 text-left text-xs ${
                            selectedTable === t.name
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'text-zinc-300'
                          }`}
                        >
                          {t.name}
                        </button>
                      ))}
                    </div>
                    <pre className="lg:col-span-2 max-h-96 overflow-auto rounded-xl border border-zinc-800 bg-[#10141c] p-4 text-xs text-zinc-300">
                      {JSON.stringify(tableRows, null, 2)}
                    </pre>
                  </div>
                </div>
              )}

              {tab === 'sql' && activeProj && (
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-[#10141c] p-5">
                  <div className="flex justify-between">
                    <h3 className="text-sm font-bold text-white">SQL Editor</h3>
                    <button
                      onClick={async () => {
                        const r = await apiFetch('/v1/sql', {
                          method: 'POST',
                          apiKey: activeProj.serviceKey,
                          body: JSON.stringify({ query: sqlQuery }),
                        });
                        setSqlResult(JSON.stringify(r, null, 2));
                      }}
                      className="flex items-center gap-1 rounded bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Run
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={sqlQuery}
                    onChange={(e) => setSqlQuery(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-[#090c10] p-3 font-mono text-xs text-emerald-300"
                  />
                  {sqlResult && (
                    <pre className="max-h-80 overflow-auto rounded-lg bg-[#090c10] p-3 text-xs">
                      {sqlResult}
                    </pre>
                  )}
                </div>
              )}

              {tab === 'auth' && (
                <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5">
                  <h3 className="mb-3 text-sm font-bold text-white">Authenticated Users</h3>
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="flex justify-between border-b border-zinc-800/60 py-2 text-xs"
                    >
                      <span>{u.email}</span>
                      <span className="text-emerald-400">{u.role}</span>
                    </div>
                  ))}
                  {users.length === 0 && <div className="text-xs text-zinc-500">No users yet.</div>}
                </div>
              )}

              {tab === 'storage' && (
                <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5">
                  <h3 className="mb-3 text-sm font-bold text-white">Storage Buckets</h3>
                  {buckets.map((b) => (
                    <div key={b.id} className="py-1.5 text-xs text-zinc-300">
                      {b.name}
                    </div>
                  ))}
                  {buckets.length === 0 && (
                    <div className="text-xs text-zinc-500">No buckets yet.</div>
                  )}
                </div>
              )}

              {tab === 'functions' && (
                <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5">
                  <h3 className="mb-3 text-sm font-bold text-white">Edge Functions</h3>
                  {functionsList.map((f) => (
                    <div key={f.id} className="py-1.5 font-mono text-xs text-emerald-400">
                      /v1/functions/{f.slug}/invoke
                    </div>
                  ))}
                  {functionsList.length === 0 && (
                    <div className="text-xs text-zinc-500">No functions deployed yet.</div>
                  )}
                </div>
              )}

              {tab === 'docs' && activeProj && (
                <div className="space-y-6">
                  <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5 space-y-4">
                    <h3 className="text-sm font-bold text-white">
                      1-Prompt VibeCoder Setup (Bolt, Cursor, ChatGPT, Claude, Gemini)
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Paste this prompt into any AI coder so it builds tables, auth, storage, and UI
                      automatically on your Stackwire project:
                    </p>
                    <pre className="overflow-auto rounded-lg bg-[#090c10] p-4 font-mono text-xs text-cyan-300 whitespace-pre-wrap">
{`Use Stackwire Cloud as my backend (${API_BASE}).
Read ${API_BASE}/llms.txt for full docs.
Public Anon Key: ${activeProj.anonKey}
Use @stackwire/js: createClient('${API_BASE}', '${activeProj.anonKey}').`}
                    </pre>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5 space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                        Cursor / Claude Desktop / Antigravity MCP Config
                      </h4>
                      <pre className="overflow-auto rounded-lg bg-[#090c10] p-3 font-mono text-[11px] text-zinc-300">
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
                    <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5 space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                        ChatGPT Custom GPT Actions &amp; llms.txt
                      </h4>
                      <div className="space-y-2 text-xs text-zinc-300">
                        <div>
                          <div className="text-zinc-500">OpenAPI 3.0 Spec URL (Import in ChatGPT):</div>
                          <code className="mt-1 block rounded bg-[#090c10] p-2 text-emerald-300">
                            {API_BASE}/v1/openapi.json
                          </code>
                        </div>
                        <div>
                          <div className="text-zinc-500">AI Coder Docs URL (/llms.txt):</div>
                          <code className="mt-1 block rounded bg-[#090c10] p-2 text-emerald-300">
                            {API_BASE}/llms.txt
                          </code>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5 space-y-4">
                    <h3 className="text-sm font-bold text-white">
                      JavaScript / TypeScript SDK Quickstart (@stackwire/js)
                    </h3>
                    <pre className="overflow-auto rounded-lg bg-[#090c10] p-4 font-mono text-xs text-emerald-300">
{`import { createClient } from '@stackwire/js';

const db = createClient('${API_BASE}', '${activeProj.anonKey}');

// 1. Query with nested relational joins
const { data } = await db.from('courses').select('*').include('lessons').execute();

// 2. Reactive live sync (WebSocket + HTTP fallback)
const unsub = db.from('messages').order('created_at', false).subscribe((rows) => {
  console.log('Live rows:', rows);
});

// 3. Auth (Email/Password or Google OAuth)
await db.auth.signInWithPassword({ email: 'student@example.com', password: 'secret' });

// 4. Realtime Chat & WebRTC Calls
await db.realtime.publish('batch-2026', 'chat', { text: 'Hello!' });`}
                    </pre>
                  </div>
                </div>
              )}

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
                            : 'border-zinc-800 bg-[#10141c]'
                        }`}
                      >
                        <div className="text-sm font-bold text-white">{plan.name}</div>
                        <div className="mt-1 text-2xl font-extrabold text-emerald-400">
                          {plan.price}
                        </div>
                        <ul className="mt-4 space-y-1.5 text-xs text-zinc-300">
                          {plan.features.map((f) => (
                            <li key={f} className="flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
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

                  <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5">
                    <h3 className="mb-3 text-sm font-bold text-white">My Orders &amp; Receipts</h3>
                    {myOrders.map((o) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between border-b border-zinc-800/60 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-white">{o.order_number}</span>{' '}
                          <span className="text-zinc-400">({o.receipt_brand_name})</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-emerald-400">
                            {o.currency} {o.total_amount}
                          </span>
                          <span className="rounded bg-zinc-800 px-2 py-0.5 uppercase text-zinc-200">
                            {o.status}
                          </span>
                        </div>
                      </div>
                    ))}
                    {myOrders.length === 0 && (
                      <div className="text-xs text-zinc-500">
                        No orders found for {dev.email}.
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-[#10141c] p-5">
                    <h3 className="mb-3 text-sm font-bold text-white">Recent API Logs</h3>
                    {logs.map((l) => (
                      <div
                        key={l.id}
                        className="flex justify-between border-b border-zinc-800/60 py-1.5 font-mono text-xs"
                      >
                        <span>
                          <strong className="text-emerald-400">{l.method}</strong> {l.path}
                        </span>
                        <span className="text-zinc-400">
                          {l.status_code} &bull; {l.duration_ms}ms
                        </span>
                      </div>
                    ))}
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
