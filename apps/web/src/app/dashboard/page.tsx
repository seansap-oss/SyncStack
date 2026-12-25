'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { sql as sqlLang, PostgreSQL } from '@codemirror/lang-sql';

const CodeMirror = dynamic(() => import('@uiw/react-codemirror'), { ssr: false });
import {
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Home,
  Link2,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plug,
  Plus,
  Radio,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  Settings,
  Shield,
  Sun,
  Table2,
  Terminal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { API_BASE, apiFetch } from '@/lib/api';

type DashTab =
  | 'overview'
  | 'tables'
  | 'sql'
  | 'policies'
  | 'auth'
  | 'storage'
  | 'realtime'
  | 'functions'
  | 'backups'
  | 'docs'
  | 'billing'
  | 'settings';

type DashTheme = 'light' | 'dark' | 'black';
type SettingsSection = 'general' | 'keys' | 'infra' | 'danger';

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

interface SavedQuery {
  id: string;
  name: string;
  sql: string;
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

const COLUMN_TYPES = ['text', 'integer', 'bigint', 'numeric', 'boolean', 'timestamp', 'jsonb', 'uuid'];

export default function DeveloperDashboardPage() {
  const [theme, setTheme] = useState<DashTheme>('dark');
  const [navExpanded, setNavExpanded] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);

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

  // Table Editor
  const [tables, setTables] = useState<TableMeta[]>([]);
  const [tableSearch, setTableSearch] = useState('');
  const [selectedTable, setSelectedTable] = useState('');
  const [tableRows, setTableRows] = useState<Record<string, unknown>[]>([]);
  const [rowSearch, setRowSearch] = useState('');
  const [showInsertRow, setShowInsertRow] = useState(false);
  const [newRowValues, setNewRowValues] = useState<Record<string, string>>({});
  const [tableJsonMode, setTableJsonMode] = useState(false);
  const [tableSortCol, setTableSortCol] = useState('');
  const [tableSortAsc, setTableSortAsc] = useState(true);
  const [tablePage, setTablePage] = useState(1);
  const PAGE_SIZE = 25;
  const [editingCell, setEditingCell] = useState<{ rowId: string; col: string; value: string } | null>(
    null
  );

  // Slide-over New Table Drawer
  const [newTableDrawerOpen, setNewTableDrawerOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableAccess, setNewTableAccess] = useState<'private' | 'public'>('private');
  const [newTableCols, setNewTableCols] = useState<TableColumnDef[]>([
    { name: 'title', type: 'text', nullable: false },
    { name: 'is_published', type: 'boolean', nullable: true },
  ]);

  // Add column inline form
  const [showAddCol, setShowAddCol] = useState(false);
  const [addColName, setAddColName] = useState('');
  const [addColType, setAddColType] = useState('text');

  // Policies (RLS)
  const [policies, setPolicies] = useState<
    Array<{
      table: string;
      selectRule: 'public' | 'authenticated' | 'owner' | 'service_only';
      insertRule: 'public' | 'authenticated' | 'owner' | 'service_only';
      updateRule: 'public' | 'authenticated' | 'owner' | 'service_only';
      deleteRule: 'public' | 'authenticated' | 'owner' | 'service_only';
      ownerColumn: string;
    }>
  >([]);

  // Realtime Inspector
  const [rtChannel, setRtChannel] = useState('general');
  const [rtEvent, setRtEvent] = useState('message');
  const [rtPayload, setRtPayload] = useState('{"text": "Hello from Stackwire Realtime"}');
  const [rtMessages, setRtMessages] = useState<
    Array<{ id: string; channel: string; event: string; sender_id: string; payload: unknown; created_at: string }>
  >([]);

  // Backups
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupsList, setBackupsList] = useState<
    Array<{ id: string; label: string; source: string; size_bytes: number; created_at: string }>
  >([]);

  // SQL Editor
  const [sqlTitle, setSqlTitle] = useState('Query 1');
  const [sqlQuery, setSqlQuery] = useState(SQL_TEMPLATES[0].sql);
  const [sqlRows, setSqlRows] = useState<Record<string, unknown>[] | null>(null);
  const [sqlRaw, setSqlRaw] = useState('');
  const [sqlError, setSqlError] = useState('');
  const [sqlViewMode, setSqlViewMode] = useState<'table' | 'json'>('table');
  const [sqlHistory, setSqlHistory] = useState<string[]>([]);
  const [savedQueries, setSavedQueries] = useState<SavedQuery[]>([]);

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
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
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
    const savedQ = window.localStorage.getItem('stackwire_saved_queries');
    if (savedQ) {
      try {
        setSavedQueries(JSON.parse(savedQ));
      } catch {
        // ignore
      }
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
    setEditingCell(null);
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

      apiFetch<{ policies: typeof policies }>('/v1/policies', { apiKey: p.serviceKey })
        .then((pr) => setPolicies(pr.policies ?? []))
        .catch(() => setPolicies([]));

      devFetch<{ backups: typeof backupsList }>(`/v1/dev/projects/${p.id}/backups`)
        .then((br) => setBackupsList(br.backups ?? []))
        .catch(() => setBackupsList([]));

      if (tRes.tables.length > 0 && selectedTable) {
        if (tRes.tables.some((tbl) => tbl.name === selectedTable)) {
          await loadTableData(p, selectedTable);
        } else {
          setSelectedTable('');
          setTableRows([]);
        }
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

      if (authMode === 'signup') {
        try {
          const rawUtm = window.localStorage.getItem('stackwire_utm');
          const utm = rawUtm ? JSON.parse(rawUtm) : {};
          fetch(`${API_BASE}/v1/analytics/track`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              eventType: 'signup',
              utmSource: utm.utmSource || 'direct',
              utmMedium: utm.utmMedium || '',
              utmCampaign: utm.utmCampaign || '',
              path: '/dashboard',
            }),
          }).catch(() => {});
        } catch {
          // ignore
        }
      }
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

  function handleSaveCurrentQuery() {
    if (!sqlQuery.trim()) return;
    const item: SavedQuery = {
      id: `${Date.now()}`,
      name: sqlTitle.trim() || `Query ${savedQueries.length + 1}`,
      sql: sqlQuery,
    };
    const next = [item, ...savedQueries.filter((q) => q.name !== item.name)].slice(0, 20);
    setSavedQueries(next);
    window.localStorage.setItem('stackwire_saved_queries', JSON.stringify(next));
    flashStatus(`Saved "${item.name}"`);
  }

  async function handleSaveInlineCell() {
    if (!activeProj || !selectedTable || !editingCell) return;
    const colDef = activeTableMeta?.columns?.find((c) => c.name === editingCell.col);
    let parsedVal: unknown = editingCell.value;
    if (colDef?.type === 'integer' || colDef?.type === 'bigint' || colDef?.type === 'numeric') {
      parsedVal = Number(editingCell.value);
    } else if (colDef?.type === 'boolean') {
      parsedVal = editingCell.value === 'true';
    } else if (colDef?.type === 'jsonb') {
      try {
        parsedVal = JSON.parse(editingCell.value);
      } catch {
        flashStatus('Invalid JSON');
        return;
      }
    }
    await apiFetch(`/v1/rest/${selectedTable}?id=eq.${editingCell.rowId}`, {
      method: 'PATCH',
      apiKey: activeProj.serviceKey,
      body: JSON.stringify({ [editingCell.col]: parsedVal }),
    });
    setEditingCell(null);
    await loadTableData(activeProj, selectedTable);
    flashStatus('Updated cell');
  }

  function exportTableCsv() {
    if (!selectedTable || tableRows.length === 0) return;
    const headers = Object.keys(tableRows[0]);
    const csvLines = [
      headers.join(','),
      ...tableRows.map((r) =>
        headers
          .map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedTable}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportSqlCsv() {
    if (!sqlRows || sqlRows.length === 0) return;
    const headers = Object.keys(sqlRows[0]);
    const csvLines = [
      headers.join(','),
      ...sqlRows.map((r) =>
        headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sqlTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'query'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportCsv(file: File) {
    if (!activeProj || !selectedTable) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      flashStatus('CSV needs a header row and at least 1 data row');
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    const rows = lines.slice(1).map((line) => {
      const vals = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        if (!h || ['id', 'created_at', 'updated_at'].includes(h)) return;
        const raw = vals[i];
        if (raw === '' || raw === undefined) return;
        const colDef = activeTableMeta?.columns?.find((c) => c.name === h);
        if (colDef?.type === 'integer' || colDef?.type === 'bigint' || colDef?.type === 'numeric') {
          obj[h] = Number(raw);
        } else if (colDef?.type === 'boolean') {
          obj[h] = raw.toLowerCase() === 'true';
        } else {
          obj[h] = raw;
        }
      });
      return obj;
    }).filter((r) => Object.keys(r).length > 0);

    if (rows.length === 0) {
      flashStatus('No valid rows found in CSV');
      return;
    }
    await apiFetch(`/v1/rest/${selectedTable}`, {
      method: 'POST',
      apiKey: activeProj.serviceKey,
      body: JSON.stringify(rows),
    });
    await loadTableData(activeProj, selectedTable);
    flashStatus(`Imported ${rows.length} rows into "${selectedTable}"`);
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
      subSidebar: 'border-[#e7e5e4] bg-[#fcfbf8]',
      header: 'border-[#e7e5e4] bg-[#ffffff]',
      card: 'border-[#e7e5e4] bg-[#ffffff] shadow-sm',
      subcard: 'border-[#e7e5e4] bg-[#f5f4ef]',
      input: 'border-[#d6d3d1] bg-[#ffffff] text-[#1c1917] placeholder:text-[#78716c]',
      muted: 'text-[#78716c]',
      heading: 'text-[#1c1917]',
      codeBg: 'bg-[#f5f4ef] text-emerald-700 border border-[#e7e5e4]',
      rowHover: 'hover:bg-[#f5f4ef]',
      border: 'border-[#e7e5e4]',
      navIdle: 'text-[#615e55] hover:bg-[#f5f4ef] hover:text-[#1c1917]',
      navActive: 'bg-emerald-500/15 text-emerald-700 font-semibold',
    },
    dark: {
      shell: 'bg-[#121212] text-zinc-100',
      rail: 'border-zinc-800 bg-[#171717]',
      subSidebar: 'border-zinc-800 bg-[#151515]',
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
      navActive: 'bg-emerald-500/15 text-emerald-400 font-semibold',
    },
    black: {
      shell: 'bg-[#000000] text-zinc-100',
      rail: 'border-zinc-900 bg-[#050505]',
      subSidebar: 'border-zinc-900 bg-[#040404]',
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
      navActive: 'bg-emerald-500/15 text-emerald-400 font-semibold',
    },
  }[theme];

  const filteredTables = useMemo(
    () => tables.filter((tbl) => tbl.name.toLowerCase().includes(tableSearch.toLowerCase())),
    [tables, tableSearch]
  );

  const filteredRows = useMemo(() => {
    if (!rowSearch.trim()) return tableRows;
    const q = rowSearch.toLowerCase();
    return tableRows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [tableRows, rowSearch]);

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
  const sqlLineNumbers = sqlQuery.split('\n').map((_, idx) => idx + 1);

  const navGroups: Array<{
    group: string;
    items: Array<{ id: DashTab; icon: any; label: string }>;
  }> = [
    {
      group: 'Core',
      items: [
        { id: 'overview', icon: Home, label: 'Project Overview' },
        { id: 'tables', icon: Table2, label: 'Table Editor' },
        { id: 'sql', icon: Terminal, label: 'SQL Editor' },
        { id: 'policies', icon: Shield, label: 'Policies (RLS)' },
      ],
    },
    {
      group: 'Platform',
      items: [
        { id: 'auth', icon: Users, label: 'Authentication' },
        { id: 'storage', icon: FolderOpen, label: 'Storage' },
        { id: 'realtime', icon: Radio, label: 'Realtime' },
        { id: 'functions', icon: Cpu, label: 'Edge Functions' },
        { id: 'backups', icon: Archive, label: 'Backups' },
        { id: 'docs', icon: BookOpen, label: 'API Docs & MCP' },
      ],
    },
    {
      group: 'Workspace',
      items: [
        { id: 'billing', icon: CreditCard, label: 'Billing & Logs' },
        { id: 'settings', icon: Settings, label: 'Project Settings' },
      ],
    },
  ];

  return (
    <div className={`flex min-h-screen ${t.shell}`}>
      {/* Expandable Navigation Rail */}
      <aside
        className={`flex flex-col border-r py-3 transition-all duration-200 ${t.rail} ${
          navExpanded ? 'w-56 px-3' : 'w-14 items-center px-2'
        }`}
      >
        <button
          type="button"
          onClick={() => setTab('overview')}
          title="Stackwire Studio Overview"
          className={`mb-4 flex items-center gap-2.5 rounded-lg p-1.5 text-emerald-500 ${
            navExpanded ? 'w-full' : 'justify-center'
          }`}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15">
            <Database className="h-4 w-4" />
          </div>
          {navExpanded && <span className={`text-sm font-bold ${t.heading}`}>Stackwire</span>}
        </button>

        <nav className="flex flex-1 flex-col gap-4 overflow-y-auto">
          {navGroups.map((g) => (
            <div key={g.group} className="space-y-1">
              {navExpanded && (
                <div className={`px-2 text-[10px] font-bold uppercase tracking-wider ${t.muted}`}>
                  {g.group}
                </div>
              )}
              {g.items.map((item) => (
                <button
                  key={item.id}
                  title={item.label}
                  onClick={() => setTab(item.id)}
                  className={`flex h-9 items-center gap-2.5 rounded-lg text-xs transition ${
                    navExpanded ? 'w-full px-2.5' : 'w-9 justify-center'
                  } ${tab === item.id ? t.navActive : t.navIdle}`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {navExpanded && <span className="truncate">{item.label}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className={`mt-2 space-y-1 border-t pt-2 ${t.border}`}>
          <button
            type="button"
            title={navExpanded ? 'Collapse Sidebar' : 'Expand Sidebar'}
            onClick={() => setNavExpanded((e) => !e)}
            className={`flex h-9 items-center gap-2.5 rounded-lg text-xs ${
              navExpanded ? 'w-full px-2.5' : 'w-9 justify-center'
            } ${t.navIdle}`}
          >
            {navExpanded ? (
              <PanelLeftClose className="h-4 w-4 shrink-0" />
            ) : (
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
            )}
            {navExpanded && <span>Collapse</span>}
          </button>
          <button
            title="Sign Out"
            onClick={() => {
              window.localStorage.removeItem('msb_dev_token');
              setToken('');
              setDev(null);
            }}
            className={`flex h-9 items-center gap-2.5 rounded-lg text-xs hover:text-rose-400 ${
              navExpanded ? 'w-full px-2.5' : 'w-9 justify-center'
            } ${t.navIdle}`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {navExpanded && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Breadcrumb Bar */}
        <header className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-2.5 ${t.header}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`font-semibold ${t.heading}`}>{dev.email}</span>
            <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-500">
              {dev.planTier}
            </span>
            <span className={t.muted}>/</span>
            <select
              value={activeProj?.id ?? ''}
              onChange={(e) => {
                const found = projects.find((p) => p.id === e.target.value) ?? null;
                setActiveProj(found);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${t.input}`}
            >
              {projects.length === 0 && <option value="">No projects yet</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-500">
              production
            </span>

            {activeProj && (
              <button
                onClick={() => setConnectOpen(true)}
                className={`ml-1 flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${t.card}`}
              >
                <Plug className="h-3 w-3 text-emerald-500" />
                Connect
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusMsg && <span className="text-xs font-medium text-emerald-500">{statusMsg}</span>}

            {/* Light / Dark / Black Switcher */}
            <div className={`flex items-center rounded-lg border p-0.5 text-[11px] ${t.subcard}`}>
              <button
                type="button"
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
                onClick={() => changeTheme('black')}
                className={`rounded px-2 py-1 ${
                  theme === 'black' ? 'bg-emerald-500 font-bold text-zinc-950' : t.muted
                }`}
              >
                Black
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="flex gap-1.5">
              <input
                required
                placeholder="New project name"
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                className={`w-32 rounded-lg border px-2.5 py-1 text-xs ${t.input}`}
              />
              <button className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-bold text-zinc-950 hover:bg-emerald-400">
                <Plus className="h-3.5 w-3.5" />
                New
              </button>
            </form>

            <Link
              href="/"
              className={`rounded-lg border px-2.5 py-1 text-xs ${t.card}`}
              title="Go to Landing Page (stays signed in)"
            >
              Home
            </Link>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 overflow-y-auto">
          {!activeProj && tab !== 'billing' ? (
            <div className="p-6">
              <div className={`rounded-2xl border p-10 text-center ${t.card}`}>
                <h2 className={`text-lg font-bold ${t.heading}`}>Welcome to Stackwire Studio</h2>
                <p className={`mt-2 text-xs ${t.muted}`}>
                  Create your first project in the top bar to provision your Postgres database,
                  Auth, Storage, Edge Functions, and MCP keys.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* OVERVIEW */}
              {tab === 'overview' && activeProj && (
                <div className="p-6 space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h1 className={`text-xl font-bold ${t.heading}`}>{activeProj.name}</h1>
                      <p className={`text-xs ${t.muted}`}>
                        Project ID: <span className="font-mono">{activeProj.id}</span>
                      </p>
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
                      ['Database Tables', usage?.tablesCount ?? 0, 'tables'],
                      ['Auth Users', usage?.usersCount ?? 0, 'auth'],
                      ['Storage Used', `${((usage?.storageBytes ?? 0) / 1024).toFixed(1)} KB`, 'storage'],
                      ['API Requests', usage?.apiRequests ?? 0, 'billing'],
                    ].map(([label, val, dest]) => (
                      <button
                        key={String(label)}
                        onClick={() => setTab(dest as DashTab)}
                        className={`rounded-xl border p-4 text-left transition hover:border-emerald-500/50 ${t.card}`}
                      >
                        <div className={`text-xs ${t.muted}`}>{label}</div>
                        <div className={`mt-1 text-2xl font-bold ${t.heading}`}>{val}</div>
                      </button>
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

                  {/* One-Click Backend Blueprints */}
                  <div className={`rounded-xl border p-5 space-y-4 ${t.card}`}>
                    <div>
                      <h3 className={`text-sm font-bold ${t.heading}`}>
                        One-Click Backend Blueprints
                      </h3>
                      <p className={`text-xs ${t.muted}`}>
                        Instantly create real Postgres tables and safe RLS policies for common apps.
                      </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        { slug: 'lms', name: 'Coaching LMS & CBT', desc: 'Courses, lessons, enrollments, exams & submissions' },
                        { slug: 'erp', name: 'Business / School ERP', desc: 'Students, staff, invoices, attendance & inventory' },
                        { slug: 'store', name: 'Store & Classifieds', desc: 'Catalog items, orders & reviews' },
                        { slug: 'chat', name: 'Realtime Chat', desc: 'Chat rooms & persistent messages' },
                      ].map((bp) => (
                        <div key={bp.slug} className={`flex flex-col justify-between rounded-xl border p-4 ${t.subcard}`}>
                          <div>
                            <div className={`text-xs font-bold ${t.heading}`}>{bp.name}</div>
                            <p className={`mt-1 text-[11px] ${t.muted}`}>{bp.desc}</p>
                          </div>
                          <button
                            onClick={async () => {
                              try {
                                const res = await devFetch<{ name: string; tables: string[] }>(
                                  `/v1/dev/projects/${activeProj.id}/blueprints/${bp.slug}`,
                                  { method: 'POST' }
                                );
                                await loadProjectWorkspace(activeProj);
                                flashStatus(`Launched ${res.name} (${res.tables.length} tables)`);
                              } catch (err: any) {
                                flashStatus(err?.message ?? 'Failed to apply blueprint');
                              }
                            }}
                            className="mt-3 w-full rounded-lg bg-emerald-500 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400"
                          >
                            Launch {bp.slug.toUpperCase()}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TABLE EDITOR (2-PANE + SLIDE-OVER DESIGNER) */}
              {tab === 'tables' && activeProj && (
                <div className="flex min-h-[calc(100vh-53px)]">
                  {/* Secondary Left Sidebar */}
                  <div className={`w-64 shrink-0 border-r p-3 space-y-3 ${t.subSidebar}`}>
                    <div className="flex items-center justify-between px-1">
                      <span className={`text-sm font-bold ${t.heading}`}>Table Editor</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-mono ${t.subcard} ${t.muted}`}>
                        public
                      </span>
                    </div>

                    <button
                      onClick={() => {
                        setNewTableName('');
                        setNewTableCols([
                          { name: 'title', type: 'text', nullable: false },
                          { name: 'is_published', type: 'boolean', nullable: true },
                        ]);
                        setNewTableDrawerOpen(true);
                      }}
                      className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold transition hover:border-emerald-500/60 ${t.card}`}
                    >
                      <Plus className="h-3.5 w-3.5 text-emerald-500" />
                      New table
                    </button>

                    <div className="relative">
                      <Search className={`absolute left-2.5 top-2 h-3.5 w-3.5 ${t.muted}`} />
                      <input
                        placeholder="Search tables..."
                        value={tableSearch}
                        onChange={(e) => setTableSearch(e.target.value)}
                        className={`w-full rounded-lg border py-1.5 pl-8 pr-2 text-xs ${t.input}`}
                      />
                    </div>

                    <div className="space-y-0.5">
                      {filteredTables.map((tbl) => (
                        <div
                          key={tbl.id}
                          className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                            selectedTable === tbl.name ? t.navActive : t.rowHover
                          }`}
                        >
                          <button
                            onClick={() => loadTableData(activeProj, tbl.name)}
                            className="flex flex-1 items-center gap-2 truncate text-left"
                          >
                            <Table2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                            <span className="truncate">{tbl.name}</span>
                          </button>
                          <button
                            title={`Delete ${tbl.name}`}
                            onClick={async () => {
                              if (!window.confirm(`Delete table "${tbl.name}" and all its rows?`)) return;
                              await apiFetch(`/v1/tables/${tbl.name}`, {
                                method: 'DELETE',
                                apiKey: activeProj.serviceKey,
                              });
                              if (selectedTable === tbl.name) {
                                setSelectedTable('');
                                setTableRows([]);
                              }
                              flashStatus(`Deleted table "${tbl.name}"`);
                              await loadProjectWorkspace(activeProj);
                            }}
                            className={`opacity-0 group-hover:opacity-100 hover:text-rose-400 ${t.muted}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      {filteredTables.length === 0 && (
                        <div className={`px-2 py-6 text-center text-xs ${t.muted}`}>
                          No tables found.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Table Main Workspace */}
                  <div className="flex-1 min-w-0 p-6">
                    {!selectedTable ? (
                      <div className="max-w-3xl space-y-6">
                        <button
                          onClick={() => setNewTableDrawerOpen(true)}
                          className={`flex items-start gap-3 rounded-xl border p-5 text-left transition hover:border-emerald-500/60 ${t.card}`}
                        >
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
                            <Table2 className="h-4 w-4" />
                          </div>
                          <div>
                            <div className={`text-sm font-bold ${t.heading}`}>Create a table</div>
                            <div className={`mt-0.5 text-xs ${t.muted}`}>
                              Design and create a new Postgres table with visual columns
                            </div>
                          </div>
                        </button>

                        <div className="space-y-2">
                          <h3 className={`text-xs font-semibold ${t.muted}`}>Tables in project</h3>
                          <div className={`rounded-xl border p-4 ${t.card}`}>
                            {tables.length === 0 ? (
                              <div className={`py-6 text-center text-xs ${t.muted}`}>
                                No tables yet. Click &ldquo;Create a table&rdquo; above to start.
                              </div>
                            ) : (
                              <div className="grid gap-2 sm:grid-cols-2">
                                {tables.map((tbl) => (
                                  <button
                                    key={tbl.id}
                                    onClick={() => loadTableData(activeProj, tbl.name)}
                                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${t.subcard} hover:border-emerald-500/50`}
                                  >
                                    <span className="font-medium">{tbl.name}</span>
                                    <span className={t.muted}>
                                      {(tbl.columns ?? []).length} cols
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {/* Grid Toolbar */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <h2 className={`text-sm font-bold ${t.heading}`}>{selectedTable}</h2>
                            <span className={`text-xs ${t.muted}`}>
                              ({filteredRows.length} rows &bull; double-click cell to edit)
                            </span>
                            <button
                              onClick={() => setTab('policies')}
                              className="flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-500"
                              title="Configure Row Access Policy"
                            >
                              <Shield className="h-3 w-3" />
                              {policies.find((p) => p.table === selectedTable)?.selectRule ?? 'public'}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              placeholder="Filter rows..."
                              value={rowSearch}
                              onChange={(e) => setRowSearch(e.target.value)}
                              className={`w-40 rounded-lg border px-2.5 py-1 text-xs ${t.input}`}
                            />
                            <button
                              onClick={() => setShowAddCol((c) => !c)}
                              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${t.card}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Column
                            </button>
                            <button
                              onClick={() => {
                                setNewRowValues({});
                                setShowInsertRow((s) => !s);
                              }}
                              className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Insert row
                            </button>
                            <label
                              className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${t.card}`}
                              title="Import rows from CSV"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              Import
                              <input
                                type="file"
                                accept=".csv,text/csv"
                                className="hidden"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  if (f) await handleImportCsv(f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            <button
                              onClick={exportTableCsv}
                              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${t.card}`}
                            >
                              <Download className="h-3.5 w-3.5" />
                              CSV
                            </button>
                            <button
                              onClick={() => loadTableData(activeProj, selectedTable)}
                              className={`rounded-lg border p-1.5 ${t.card}`}
                              title="Refresh"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setTableJsonMode((j) => !j)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs ${t.card}`}
                            >
                              {tableJsonMode ? 'Grid' : 'JSON'}
                            </button>
                          </div>
                        </div>

                        {showAddCol && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!addColName.trim()) return;
                              await apiFetch(`/v1/tables/${selectedTable}/columns`, {
                                method: 'PATCH',
                                apiKey: activeProj.serviceKey,
                                body: JSON.stringify({
                                  columns: [{ name: addColName.trim(), type: addColType, nullable: true }],
                                }),
                              });
                              setAddColName('');
                              setShowAddCol(false);
                              await loadProjectWorkspace(activeProj);
                              await loadTableData(activeProj, selectedTable);
                              flashStatus(`Added column to "${selectedTable}"`);
                            }}
                            className={`flex flex-wrap items-center gap-2 rounded-xl border p-3 ${t.card}`}
                          >
                            <input
                              required
                              placeholder="New column name (e.g. phone)"
                              value={addColName}
                              onChange={(e) => setAddColName(e.target.value)}
                              className={`w-48 rounded border px-2.5 py-1 text-xs ${t.input}`}
                            />
                            <select
                              value={addColType}
                              onChange={(e) => setAddColType(e.target.value)}
                              className={`rounded border px-2 py-1 text-xs ${t.input}`}
                            >
                              {COLUMN_TYPES.map((ct) => (
                                <option key={ct} value={ct}>
                                  {ct}
                                </option>
                              ))}
                            </select>
                            <button className="rounded bg-emerald-500 px-3 py-1 text-xs font-bold text-zinc-950">
                              Add Column
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowAddCol(false)}
                              className={`rounded px-2 py-1 text-xs ${t.muted}`}
                            >
                              Cancel
                            </button>
                          </form>
                        )}

                        {showInsertRow && (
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
                            className={`rounded-xl border p-3 space-y-2 ${t.card}`}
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
                          <pre className={`max-h-[70vh] overflow-auto rounded-lg p-3 font-mono text-xs ${t.codeBg}`}>
                            {JSON.stringify(filteredRows, null, 2)}
                          </pre>
                        ) : (
                          <div className={`overflow-x-auto rounded-xl border ${t.card}`}>
                            <table className="w-full text-left text-xs">
                              <thead className={`border-b ${t.subcard} ${t.border}`}>
                                <tr>
                                  {gridHeaders.map((h) => (
                                    <th key={h} className={`px-3 py-2 font-semibold ${t.muted}`}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (tableSortCol === h) setTableSortAsc((a) => !a);
                                          else {
                                            setTableSortCol(h);
                                            setTableSortAsc(true);
                                          }
                                          setTablePage(1);
                                        }}
                                        className="flex items-center gap-1 hover:text-emerald-500"
                                      >
                                        <span>{h}</span>
                                        {tableSortCol === h && (
                                          <span>{tableSortAsc ? '↑' : '↓'}</span>
                                        )}
                                      </button>
                                    </th>
                                  ))}
                                  {filteredRows.length > 0 && <th className="px-3 py-2 w-10" />}
                                </tr>
                              </thead>
                              <tbody className={`divide-y ${t.border}`}>
                                {(() => {
                                  const sorted = [...filteredRows];
                                  if (tableSortCol) {
                                    sorted.sort((a, b) => {
                                      const av = String(a[tableSortCol] ?? '');
                                      const bv = String(b[tableSortCol] ?? '');
                                      return tableSortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
                                    });
                                  }
                                  const start = (tablePage - 1) * PAGE_SIZE;
                                  return sorted.slice(start, start + PAGE_SIZE);
                                })().map((row, idx) => {
                                  const rowId = String(row.id ?? '');
                                  return (
                                    <tr key={rowId || idx} className={t.rowHover}>
                                      {gridHeaders.map((h) => {
                                        const isEditable =
                                          Boolean(rowId) &&
                                          h !== 'id' &&
                                          h !== 'created_at' &&
                                          h !== 'updated_at';
                                        const isEditing =
                                          editingCell?.rowId === rowId && editingCell?.col === h;
                                        return (
                                          <td
                                            key={h}
                                            onDoubleClick={() => {
                                              if (!isEditable) return;
                                              setEditingCell({
                                                rowId,
                                                col: h,
                                                value:
                                                  row[h] === null || row[h] === undefined
                                                    ? ''
                                                    : typeof row[h] === 'object'
                                                      ? JSON.stringify(row[h])
                                                      : String(row[h]),
                                              });
                                            }}
                                            className={`px-3 py-2 font-mono max-w-[220px] truncate ${
                                              isEditable ? 'cursor-pointer' : ''
                                            }`}
                                          >
                                            {isEditing ? (
                                              <input
                                                autoFocus
                                                value={editingCell.value}
                                                onChange={(e) =>
                                                  setEditingCell((prev) =>
                                                    prev ? { ...prev, value: e.target.value } : null
                                                  )
                                                }
                                                onBlur={handleSaveInlineCell}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter') handleSaveInlineCell();
                                                  if (e.key === 'Escape') setEditingCell(null);
                                                }}
                                                className={`w-full rounded border px-1.5 py-0.5 text-xs ${t.input}`}
                                              />
                                            ) : row[h] === null || row[h] === undefined ? (
                                              <span className={t.muted}>NULL</span>
                                            ) : typeof row[h] === 'object' ? (
                                              JSON.stringify(row[h])
                                            ) : (
                                              String(row[h])
                                            )}
                                          </td>
                                        );
                                      })}
                                      <td className="px-3 py-2 text-right">
                                        {rowId ? (
                                          <button
                                            title="Delete row"
                                            onClick={async () => {
                                              await apiFetch(`/v1/rest/${selectedTable}?id=eq.${rowId}`, {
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
                                  );
                                })}
                                {filteredRows.length === 0 && (
                                  <tr>
                                    <td
                                      colSpan={gridHeaders.length + 1}
                                      className={`px-3 py-8 text-center ${t.muted}`}
                                    >
                                      No rows yet. Click &ldquo;Insert row&rdquo; to add one.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                            {filteredRows.length > PAGE_SIZE && (
                              <div className={`flex items-center justify-between border-t px-4 py-2 text-xs ${t.border} ${t.subcard}`}>
                                <span className={t.muted}>
                                  Page {tablePage} of {Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE))}
                                </span>
                                <div className="flex gap-2">
                                  <button
                                    disabled={tablePage <= 1}
                                    onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                                    className={`rounded border px-2.5 py-1 disabled:opacity-40 ${t.card}`}
                                  >
                                    Prev
                                  </button>
                                  <button
                                    disabled={tablePage >= Math.ceil(filteredRows.length / PAGE_SIZE)}
                                    onClick={() =>
                                      setTablePage((p) =>
                                        Math.min(Math.ceil(filteredRows.length / PAGE_SIZE), p + 1)
                                      )
                                    }
                                    className={`rounded border px-2.5 py-1 disabled:opacity-40 ${t.card}`}
                                  >
                                    Next
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SQL EDITOR (2-PANE WITH SAVED QUERIES + LINE NUMBERS) */}
              {tab === 'sql' && activeProj && (
                <div className="flex min-h-[calc(100vh-53px)]">
                  {/* Secondary Left Drawer */}
                  <div className={`w-64 shrink-0 border-r p-3 space-y-4 ${t.subSidebar}`}>
                    <div className="flex items-center justify-between px-1">
                      <span className={`text-sm font-bold ${t.heading}`}>SQL Editor</span>
                      <button
                        onClick={() => {
                          setSqlTitle(`Query ${savedQueries.length + 1}`);
                          setSqlQuery('-- Write your SQL here\nSELECT NOW();');
                        }}
                        className={`rounded border p-1 ${t.card}`}
                        title="New Query"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <div className={`px-1 text-[10px] font-bold uppercase tracking-wider ${t.muted}`}>
                        Saved Queries
                      </div>
                      {savedQueries.map((q) => (
                        <div
                          key={q.id}
                          className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-xs ${t.rowHover}`}
                        >
                          <button
                            onClick={() => {
                              setSqlTitle(q.name);
                              setSqlQuery(q.sql);
                            }}
                            className="flex-1 truncate text-left"
                          >
                            {q.name}
                          </button>
                          <button
                            onClick={() => {
                              const next = savedQueries.filter((x) => x.id !== q.id);
                              setSavedQueries(next);
                              window.localStorage.setItem('stackwire_saved_queries', JSON.stringify(next));
                            }}
                            className={`opacity-0 group-hover:opacity-100 hover:text-rose-400 ${t.muted}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      {savedQueries.length === 0 && (
                        <div className={`px-1 text-[11px] ${t.muted}`}>
                          No saved queries yet. Click Save to store one.
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className={`px-1 text-[10px] font-bold uppercase tracking-wider ${t.muted}`}>
                        Templates
                      </div>
                      {SQL_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.label}
                          onClick={() => {
                            setSqlTitle(tpl.label);
                            setSqlQuery(tpl.sql);
                          }}
                          className={`block w-full rounded-lg px-2 py-1.5 text-left text-xs ${t.rowHover}`}
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>

                    {sqlHistory.length > 0 && (
                      <div className="space-y-1">
                        <div className={`px-1 text-[10px] font-bold uppercase tracking-wider ${t.muted}`}>
                          Recent
                        </div>
                        {sqlHistory.map((h, i) => (
                          <button
                            key={i}
                            onClick={() => setSqlQuery(h)}
                            className={`block w-full truncate rounded-lg px-2 py-1 text-left font-mono text-[11px] ${t.muted} ${t.rowHover}`}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* SQL Main Area */}
                  <div className="flex flex-1 flex-col min-w-0">
                    <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${t.header}`}>
                      <input
                        value={sqlTitle}
                        onChange={(e) => setSqlTitle(e.target.value)}
                        className={`rounded border px-2.5 py-1 text-xs font-semibold ${t.input}`}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleSaveCurrentQuery}
                          className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${t.card}`}
                        >
                          <Save className="h-3.5 w-3.5" />
                          Save
                        </button>
                        <button
                          onClick={handleRunSql}
                          className="flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Run (Ctrl+Enter)
                        </button>
                      </div>
                    </div>

                    {/* Syntax-Highlighted SQL Editor with Table/Column Autocomplete */}
                    <div
                      className={`border-b ${t.border}`}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          handleRunSql();
                        }
                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                          e.preventDefault();
                          handleSaveCurrentQuery();
                        }
                      }}
                    >
                      <CodeMirror
                        value={sqlQuery}
                        height="220px"
                        theme={theme === 'light' ? 'light' : 'dark'}
                        extensions={[
                          sqlLang({
                            dialect: PostgreSQL,
                            schema: Object.fromEntries(
                              tables.map((tbl) => [
                                tbl.name,
                                ['id', ...(tbl.columns ?? []).map((c) => c.name), 'created_at', 'updated_at'],
                              ])
                            ),
                          }),
                        ]}
                        onChange={(val) => setSqlQuery(val)}
                      />
                    </div>

                    {/* Results Pane */}
                    <div className="flex-1 p-4 space-y-3">
                      {sqlError && (
                        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
                          {sqlError}
                        </div>
                      )}
                      {sqlRows === null && !sqlError && (
                        <div className={`text-xs ${t.muted}`}>
                          Click <strong>Run</strong> to execute your query.
                        </div>
                      )}
                      {sqlRows !== null && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className={t.muted}>{sqlRows.length} rows returned</span>
                            <div className="flex items-center gap-1.5">
                              {sqlRows.length > 0 && (
                                <button
                                  onClick={exportSqlCsv}
                                  className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${t.card}`}
                                >
                                  <Download className="h-3 w-3" />
                                  CSV
                                </button>
                              )}
                              <button
                                onClick={() => setSqlViewMode('table')}
                                className={`rounded px-2.5 py-1 ${
                                  sqlViewMode === 'table' ? 'bg-emerald-500 text-zinc-950 font-bold' : t.muted
                                }`}
                              >
                                Results
                              </button>
                              <button
                                onClick={() => setSqlViewMode('json')}
                                className={`rounded px-2.5 py-1 ${
                                  sqlViewMode === 'json' ? 'bg-emerald-500 text-zinc-950 font-bold' : t.muted
                                }`}
                              >
                                JSON
                              </button>
                            </div>
                          </div>

                          {sqlViewMode === 'table' && sqlHeaders.length > 0 ? (
                            <div className={`overflow-x-auto rounded-lg border ${t.card}`}>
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
                </div>
              )}

              {/* AUTHENTICATION */}
              {tab === 'auth' && activeProj && (
                <div className="p-6 space-y-4">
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
                            <th className={`px-3 py-2 text-right ${t.muted}`}>Actions</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${t.border}`}>
                          {users.map((u) => (
                            <tr key={u.id} className={t.rowHover}>
                              <td className={`px-3 py-2 font-mono ${t.muted}`}>{u.id.slice(0, 8)}...</td>
                              <td className="px-3 py-2">{u.email}</td>
                              <td className="px-3 py-2">
                                <select
                                  value={u.role}
                                  onChange={async (e) => {
                                    await apiFetch(`/v1/auth/users/${u.id}`, {
                                      method: 'PATCH',
                                      apiKey: activeProj.serviceKey,
                                      body: JSON.stringify({ role: e.target.value }),
                                    });
                                    await loadProjectWorkspace(activeProj);
                                    flashStatus(`Updated role for ${u.email}`);
                                  }}
                                  className={`rounded border px-2 py-0.5 text-[11px] ${t.input}`}
                                >
                                  <option value="authenticated">authenticated</option>
                                  <option value="admin">admin</option>
                                  <option value="teacher">teacher</option>
                                  <option value="student">student</option>
                                  <option value="staff">staff</option>
                                </select>
                              </td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  title="Delete user"
                                  onClick={async () => {
                                    if (!window.confirm(`Delete user "${u.email}"?`)) return;
                                    await apiFetch(`/v1/auth/users/${u.id}`, {
                                      method: 'DELETE',
                                      apiKey: activeProj.serviceKey,
                                    });
                                    await loadProjectWorkspace(activeProj);
                                    flashStatus(`Deleted user "${u.email}"`);
                                  }}
                                  className={`hover:text-rose-400 ${t.muted}`}
                                >
                                  <Trash2 className="inline h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                          {users.length === 0 && (
                            <tr>
                              <td colSpan={4} className={`px-3 py-6 text-center ${t.muted}`}>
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
                <div className="p-6 space-y-4">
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
                            selectedBucket === b.name ? t.navActive : t.rowHover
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
                              <th className={`px-3 py-2 ${t.muted}`}>Actions</th>
                            </tr>
                          </thead>
                          <tbody className={`divide-y ${t.border}`}>
                            {bucketFiles.map((f) => {
                              const fileUrl = `${API_BASE}/v1/storage/buckets/${f.bucket}/files/${f.path}`;
                              return (
                                <tr key={f.id} className={t.rowHover}>
                                  <td className="px-3 py-2 font-mono">
                                    <a
                                      href={fileUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="hover:text-emerald-500 hover:underline"
                                    >
                                      {f.path}
                                    </a>
                                  </td>
                                  <td className={`px-3 py-2 ${t.muted}`}>{f.mimeType}</td>
                                  <td className={`px-3 py-2 ${t.muted}`}>
                                    {(f.sizeBytes / 1024).toFixed(1)} KB
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center gap-3">
                                      <button
                                        onClick={() => copyText(f.id, fileUrl)}
                                        className="flex items-center gap-1 text-emerald-500 hover:underline"
                                      >
                                        <Copy className="h-3 w-3" />
                                        {copiedId === f.id ? 'Copied' : 'URL'}
                                      </button>
                                      <button
                                        onClick={async () => {
                                          const r = await apiFetch<{ signedUrl: string }>(
                                            `/v1/storage/buckets/${f.bucket}/sign`,
                                            {
                                              method: 'POST',
                                              apiKey: activeProj.serviceKey,
                                              body: JSON.stringify({ path: f.path, expiresInSeconds: 3600 }),
                                            }
                                          );
                                          copyText(`sign-${f.id}`, `${API_BASE}${r.signedUrl}`);
                                          flashStatus('Signed URL copied (valid 1h)');
                                        }}
                                        className={`flex items-center gap-1 hover:text-emerald-500 ${t.muted}`}
                                        title="Copy 1-hour Signed URL"
                                      >
                                        <Link2 className="h-3 w-3" />
                                        Sign
                                      </button>
                                      <button
                                        title="Delete file"
                                        onClick={async () => {
                                          if (!window.confirm(`Delete "${f.path}"?`)) return;
                                          await apiFetch(
                                            `/v1/storage/buckets/${f.bucket}/files/${f.path}`,
                                            {
                                              method: 'DELETE',
                                              apiKey: activeProj.serviceKey,
                                            }
                                          );
                                          await loadBucketFiles(activeProj, selectedBucket);
                                          flashStatus(`Deleted "${f.path}"`);
                                        }}
                                        className={`hover:text-rose-400 ${t.muted}`}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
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
                <div className="p-6 space-y-4">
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

              {/* API DOCS & UNIVERSAL AI PLUGIN HUB */}
              {tab === 'docs' && activeProj && (
                <div className="p-6 space-y-6 max-w-5xl">
                  <div>
                    <h1 className={`text-xl font-bold ${t.heading}`}>AI Plugin &amp; Developer Hub</h1>
                    <p className={`text-xs ${t.muted}`}>
                      Connect <strong>Antigravity</strong>, <strong>Cursor</strong>,{' '}
                      <strong>Claude Desktop</strong>, <strong>Codex</strong>,{' '}
                      <strong>ChatGPT</strong>, or <strong>Gemini</strong> to configure{' '}
                      <strong>{activeProj.name}</strong> automatically.
                    </p>
                  </div>

                  <div className={`rounded-xl border p-5 space-y-3 ${t.card}`}>
                    <div className="flex items-center justify-between">
                      <h3 className={`text-sm font-bold ${t.heading}`}>
                        1-Prompt AI Builder Setup (Any AI)
                      </h3>
                      <button
                        onClick={() =>
                          copyText(
                            'ai-prompt',
                            `Use Stackwire Cloud as my backend (${API_BASE}).\nRead ${API_BASE}/llms.txt for full docs.\nPlugin manifest: ${API_BASE}/.well-known/ai-plugin.json\nMCP endpoint: ${API_BASE}/v1/mcp (header x-api-key)\nPublic Anon Key: ${activeProj.anonKey}\nUse @stackwire/js: createClient('${API_BASE}', '${activeProj.anonKey}').`
                          )
                        }
                        className="flex items-center gap-1 rounded bg-emerald-500 px-3 py-1 text-[11px] font-bold text-zinc-950"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedId === 'ai-prompt' ? 'Copied!' : 'Copy Prompt'}
                      </button>
                    </div>
                    <pre className={`overflow-auto rounded-lg p-4 font-mono text-xs whitespace-pre-wrap ${t.codeBg}`}>
{`Use Stackwire Cloud as my backend (${API_BASE}).
Read ${API_BASE}/llms.txt for full docs.
Plugin manifest: ${API_BASE}/.well-known/ai-plugin.json
MCP endpoint: ${API_BASE}/v1/mcp (header x-api-key)
Public Anon Key: ${activeProj.anonKey}
Use @stackwire/js: createClient('${API_BASE}', '${activeProj.anonKey}').`}
                    </pre>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className={`rounded-xl border p-5 space-y-3 ${t.card}`}>
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                          Antigravity / Cursor / Claude / Codex MCP
                        </h4>
                        <button
                          onClick={() =>
                            copyText(
                              'mcp-json',
                              JSON.stringify(
                                {
                                  mcpServers: {
                                    stackwire: {
                                      url: `${API_BASE}/v1/mcp`,
                                      headers: { 'x-api-key': activeProj.serviceKey },
                                    },
                                  },
                                },
                                null,
                                2
                              )
                            )
                          }
                          className={`text-[11px] text-emerald-500 hover:underline`}
                        >
                          {copiedId === 'mcp-json' ? 'Copied!' : 'Copy JSON'}
                        </button>
                      </div>
                      <pre className={`overflow-auto rounded-lg p-3 font-mono text-[11px] ${t.codeBg}`}>
{`{
  "mcpServers": {
    "stackwire": {
      "url": "${API_BASE}/v1/mcp",
      "headers": {
        "x-api-key": "${showServiceKey ? activeProj.serviceKey : `${activeProj.serviceKey.slice(0, 14)}••••••••••••`}"
      }
    }
  }
}`}
                      </pre>
                    </div>

                    <div className={`rounded-xl border p-5 space-y-2.5 ${t.card}`}>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                        Plugin Discovery URLs (ChatGPT / Gemini / Agents)
                      </h4>
                      <div className="space-y-2 text-xs">
                        {[
                          ['AI Plugin Manifest', `${API_BASE}/.well-known/ai-plugin.json`, 'plugin-url'],
                          ['MCP Discovery JSON', `${API_BASE}/v1/mcp/manifest`, 'mcp-manifest'],
                          ['OpenAPI 3.0 Spec (ChatGPT Actions)', `${API_BASE}/v1/openapi.json`, 'openapi-url'],
                          ['AI Docs (/llms.txt for Gemini)', `${API_BASE}/llms.txt`, 'llms-url'],
                        ].map(([label, url, id]) => (
                          <div key={id}>
                            <div className="flex justify-between">
                              <span className={t.muted}>{label}</span>
                              <button
                                onClick={() => copyText(id, url)}
                                className="text-[11px] text-emerald-500 hover:underline"
                              >
                                {copiedId === id ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                            <code className={`mt-1 block truncate rounded p-2 font-mono text-[11px] ${t.codeBg}`}>
                              {url}
                            </code>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* BILLING & LOGS */}
              {tab === 'billing' && (
                <div className="p-6 space-y-6">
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

                  {/* API Monitoring & Latency Summary */}
                  {(() => {
                    const total = logs.length;
                    const okCount = logs.filter((l) => l.status_code < 400).length;
                    const errCount = total - okCount;
                    const avgMs = total
                      ? Math.round(logs.reduce((acc, l) => acc + (l.duration_ms ?? 0), 0) / total)
                      : 0;
                    const okPct = total ? Math.round((okCount / total) * 100) : 100;
                    return (
                      <div className={`rounded-xl border p-5 space-y-4 ${t.card}`}>
                        <h3 className={`text-sm font-bold ${t.heading}`}>API Monitoring &amp; Health</h3>
                        <div className="grid gap-3 sm:grid-cols-4 text-xs">
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Logged Requests</div>
                            <div className={`mt-1 text-xl font-bold ${t.heading}`}>{total}</div>
                          </div>
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Success Rate</div>
                            <div className="mt-1 text-xl font-bold text-emerald-500">{okPct}%</div>
                          </div>
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Errors (4xx/5xx)</div>
                            <div className={`mt-1 text-xl font-bold ${errCount > 0 ? 'text-rose-400' : t.heading}`}>
                              {errCount}
                            </div>
                          </div>
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Avg Latency</div>
                            <div className={`mt-1 text-xl font-bold ${t.heading}`}>{avgMs} ms</div>
                          </div>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-rose-500/30">
                          <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{ width: `${okPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}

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

              {/* POLICIES / RLS */}
              {tab === 'policies' && activeProj && (
                <div className="p-6 space-y-5 max-w-5xl">
                  <div>
                    <h1 className={`text-xl font-bold ${t.heading}`}>Access Policies (RLS)</h1>
                    <p className={`text-xs ${t.muted}`}>
                      Control who can read, insert, update, and delete rows on every table in{' '}
                      <strong>{activeProj.name}</strong>. Use <code>service_only</code> to lock down
                      private data.
                    </p>
                  </div>

                  <div className={`overflow-x-auto rounded-xl border ${t.card}`}>
                    <table className="w-full text-left text-xs">
                      <thead className={`border-b ${t.subcard} ${t.border}`}>
                        <tr>
                          <th className={`px-4 py-2.5 ${t.muted}`}>Table</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>SELECT</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>INSERT</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>UPDATE</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>DELETE</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>Owner Col</th>
                          <th className={`px-4 py-2.5 text-right ${t.muted}`}>Save</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${t.border}`}>
                        {tables.map((tbl) => {
                          const current = policies.find((p) => p.table === tbl.name) ?? {
                            table: tbl.name,
                            selectRule: 'public' as const,
                            insertRule: 'public' as const,
                            updateRule: 'public' as const,
                            deleteRule: 'public' as const,
                            ownerColumn: 'user_id',
                          };
                          const updateLocal = (patch: Partial<typeof current>) => {
                            setPolicies((prev) => {
                              const exists = prev.some((x) => x.table === tbl.name);
                              const nextItem = { ...current, ...patch };
                              return exists
                                ? prev.map((x) => (x.table === tbl.name ? nextItem : x))
                                : [...prev, nextItem];
                            });
                          };
                          return (
                            <tr key={tbl.id} className={t.rowHover}>
                              <td className="px-4 py-2.5 font-mono font-semibold">{tbl.name}</td>
                              {(['selectRule', 'insertRule', 'updateRule', 'deleteRule'] as const).map((field) => (
                                <td key={field} className="px-3 py-2.5">
                                  <select
                                    value={current[field]}
                                    onChange={(e) => updateLocal({ [field]: e.target.value as any })}
                                    className={`rounded border px-2 py-1 text-[11px] ${t.input}`}
                                  >
                                    <option value="public">public</option>
                                    <option value="authenticated">authenticated</option>
                                    <option value="owner">owner</option>
                                    <option value="service_only">service_only</option>
                                  </select>
                                </td>
                              ))}
                              <td className="px-3 py-2.5">
                                <input
                                  value={current.ownerColumn}
                                  onChange={(e) => updateLocal({ ownerColumn: e.target.value })}
                                  className={`w-24 rounded border px-2 py-1 font-mono text-[11px] ${t.input}`}
                                />
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  onClick={async () => {
                                    await apiFetch(`/v1/policies/${tbl.name}`, {
                                      method: 'PUT',
                                      apiKey: activeProj.serviceKey,
                                      body: JSON.stringify({
                                        selectRule: current.selectRule,
                                        insertRule: current.insertRule,
                                        updateRule: current.updateRule,
                                        deleteRule: current.deleteRule,
                                        ownerColumn: current.ownerColumn || 'user_id',
                                      }),
                                    });
                                    flashStatus(`Saved policy for "${tbl.name}"`);
                                  }}
                                  className="rounded bg-emerald-500 px-3 py-1 text-[11px] font-bold text-zinc-950"
                                >
                                  Save
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {tables.length === 0 && (
                          <tr>
                            <td colSpan={7} className={`px-4 py-8 text-center ${t.muted}`}>
                              No tables yet. Create a table first to configure policies.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* REALTIME */}
              {tab === 'realtime' && activeProj && (
                <div className="p-6 space-y-5 max-w-4xl">
                  <div>
                    <h1 className={`text-xl font-bold ${t.heading}`}>Realtime &amp; Messaging Inspector</h1>
                    <p className={`text-xs ${t.muted}`}>
                      Publish and inspect messages over HTTP + WebSocket channels (ideal for chat,
                      notifications, and live LMS updates).
                    </p>
                  </div>

                  <div className={`rounded-xl border p-5 space-y-3 ${t.card}`}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className={`block text-[11px] mb-1 ${t.muted}`}>Channel</label>
                        <input
                          value={rtChannel}
                          onChange={(e) => setRtChannel(e.target.value)}
                          className={`w-full rounded-lg border px-3 py-1.5 font-mono text-xs ${t.input}`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[11px] mb-1 ${t.muted}`}>Event Name</label>
                        <input
                          value={rtEvent}
                          onChange={(e) => setRtEvent(e.target.value)}
                          className={`w-full rounded-lg border px-3 py-1.5 font-mono text-xs ${t.input}`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={`block text-[11px] mb-1 ${t.muted}`}>JSON Payload</label>
                      <textarea
                        rows={3}
                        value={rtPayload}
                        onChange={(e) => setRtPayload(e.target.value)}
                        className={`w-full rounded-lg border p-2.5 font-mono text-xs ${t.input}`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={async () => {
                          let parsed: unknown = {};
                          try {
                            parsed = JSON.parse(rtPayload);
                          } catch {
                            flashStatus('Invalid JSON payload');
                            return;
                          }
                          await apiFetch('/v1/realtime/publish', {
                            method: 'POST',
                            apiKey: activeProj.serviceKey,
                            body: JSON.stringify({ channel: rtChannel, event: rtEvent, payload: parsed }),
                          });
                          const hist = await apiFetch<{ messages: typeof rtMessages }>(
                            `/v1/realtime/messages?channel=${encodeURIComponent(rtChannel)}&limit=50`,
                            { apiKey: activeProj.serviceKey }
                          );
                          setRtMessages(hist.messages ?? []);
                          flashStatus(`Published event to "${rtChannel}"`);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Publish Message
                      </button>
                      <button
                        onClick={async () => {
                          const hist = await apiFetch<{ messages: typeof rtMessages }>(
                            `/v1/realtime/messages?channel=${encodeURIComponent(rtChannel)}&limit=50`,
                            { apiKey: activeProj.serviceKey }
                          );
                          setRtMessages(hist.messages ?? []);
                          flashStatus(`Loaded ${(hist.messages ?? []).length} messages`);
                        }}
                        className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs ${t.card}`}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Load Channel History
                      </button>
                    </div>
                  </div>

                  <div className={`rounded-xl border p-5 space-y-2 ${t.card}`}>
                    <h3 className={`text-sm font-bold ${t.heading}`}>
                      Messages on &ldquo;{rtChannel}&rdquo; ({rtMessages.length})
                    </h3>
                    {rtMessages.map((m) => (
                      <div key={m.id} className={`rounded-lg border p-3 text-xs ${t.subcard}`}>
                        <div className="flex justify-between mb-1">
                          <span className="font-mono font-bold text-emerald-500">{m.event}</span>
                          <span className={t.muted}>{new Date(m.created_at).toLocaleString()}</span>
                        </div>
                        <pre className="font-mono text-[11px] overflow-auto">
                          {JSON.stringify(m.payload)}
                        </pre>
                      </div>
                    ))}
                    {rtMessages.length === 0 && (
                      <div className={`py-4 text-xs ${t.muted}`}>
                        No messages loaded yet. Publish or click Load Channel History.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* BACKUPS */}
              {tab === 'backups' && activeProj && (
                <div className="p-6 space-y-5 max-w-4xl">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className={`text-xl font-bold ${t.heading}`}>Backups &amp; Snapshots</h1>
                      <p className={`text-xs ${t.muted}`}>
                        Automated daily backups run at <strong>02:00 UTC</strong> (rolling 7 snapshots
                        kept per project). You can also save or download a snapshot anytime.
                      </p>
                    </div>
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-500">
                      Daily Auto-Backup Scheduled
                    </span>
                  </div>

                  <div className={`rounded-xl border p-6 space-y-4 ${t.card}`}>
                    <div className="grid gap-3 sm:grid-cols-3 text-xs">
                      <div className={`rounded-lg border p-3 ${t.subcard}`}>
                        <div className={t.muted}>Tables</div>
                        <div className={`mt-1 text-lg font-bold ${t.heading}`}>{tables.length}</div>
                      </div>
                      <div className={`rounded-lg border p-3 ${t.subcard}`}>
                        <div className={t.muted}>Policies</div>
                        <div className={`mt-1 text-lg font-bold ${t.heading}`}>{policies.length}</div>
                      </div>
                      <div className={`rounded-lg border p-3 ${t.subcard}`}>
                        <div className={t.muted}>Saved Snapshots</div>
                        <div className={`mt-1 text-lg font-bold ${t.heading}`}>{backupsList.length} / 7</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        disabled={backupLoading}
                        onClick={async () => {
                          setBackupLoading(true);
                          try {
                            await devFetch(`/v1/dev/projects/${activeProj.id}/backups`, {
                              method: 'POST',
                              body: JSON.stringify({}),
                            });
                            const br = await devFetch<{ backups: typeof backupsList }>(
                              `/v1/dev/projects/${activeProj.id}/backups`
                            );
                            setBackupsList(br.backups ?? []);
                            flashStatus('Snapshot saved');
                          } catch (err: any) {
                            flashStatus(err?.message ?? 'Snapshot failed');
                          } finally {
                            setBackupLoading(false);
                          }
                        }}
                        className="flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {backupLoading ? 'Saving...' : 'Create Snapshot Now'}
                      </button>

                      <button
                        disabled={backupLoading}
                        onClick={async () => {
                          setBackupLoading(true);
                          try {
                            const snapshot = await devFetch<Record<string, unknown>>(
                              `/v1/dev/projects/${activeProj.id}/export`
                            );
                            const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
                              type: 'application/json',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${activeProj.slug}-backup-${new Date().toISOString().slice(0, 10)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                            flashStatus('Backup snapshot downloaded');
                          } catch (err: any) {
                            flashStatus(err?.message ?? 'Backup failed');
                          } finally {
                            setBackupLoading(false);
                          }
                        }}
                        className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold ${t.card}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Live JSON
                      </button>
                    </div>
                  </div>

                  <div className={`overflow-x-auto rounded-xl border ${t.card}`}>
                    <table className="w-full text-left text-xs">
                      <thead className={`border-b ${t.subcard} ${t.border}`}>
                        <tr>
                          <th className={`px-4 py-2.5 ${t.muted}`}>Snapshot</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>Type</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>Size</th>
                          <th className={`px-3 py-2.5 ${t.muted}`}>Created</th>
                          <th className={`px-4 py-2.5 text-right ${t.muted}`}>Actions</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${t.border}`}>
                        {backupsList.map((b) => (
                          <tr key={b.id} className={t.rowHover}>
                            <td className="px-4 py-2.5 font-medium">{b.label}</td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] uppercase font-semibold ${
                                  b.source === 'scheduled'
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : `${t.subcard} ${t.muted}`
                                }`}
                              >
                                {b.source}
                              </span>
                            </td>
                            <td className={`px-3 py-2.5 font-mono ${t.muted}`}>
                              {(b.size_bytes / 1024).toFixed(1)} KB
                            </td>
                            <td className={`px-3 py-2.5 ${t.muted}`}>
                              {new Date(b.created_at).toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="flex items-center justify-end gap-3">
                                <button
                                  onClick={async () => {
                                    if (!window.confirm(`Restore "${b.label}"? Missing tables/rows/policies from this snapshot will be restored.`))
                                      return;
                                    try {
                                      const res = await devFetch<{ tablesRestored: number }>(
                                        `/v1/dev/projects/${activeProj.id}/backups/${b.id}/restore`,
                                        { method: 'POST' }
                                      );
                                      await loadProjectWorkspace(activeProj);
                                      flashStatus(`Restored snapshot (${res.tablesRestored} tables)`);
                                    } catch (err: any) {
                                      flashStatus(err?.message ?? 'Restore failed');
                                    }
                                  }}
                                  className="font-semibold text-amber-500 hover:underline"
                                >
                                  Restore
                                </button>
                                <button
                                  onClick={async () => {
                                    const data = await devFetch<Record<string, unknown>>(
                                      `/v1/dev/projects/${activeProj.id}/backups/${b.id}/download`
                                    );
                                    const blob = new Blob([JSON.stringify(data, null, 2)], {
                                      type: 'application/json',
                                    });
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    a.download = `${activeProj.slug}-${b.id.slice(0, 8)}.json`;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                  }}
                                  className="text-emerald-500 hover:underline"
                                >
                                  Download
                                </button>
                                <button
                                  onClick={async () => {
                                    if (!window.confirm(`Delete snapshot "${b.label}"?`)) return;
                                    await devFetch(`/v1/dev/projects/${activeProj.id}/backups/${b.id}`, {
                                      method: 'DELETE',
                                    });
                                    setBackupsList((prev) => prev.filter((x) => x.id !== b.id));
                                  }}
                                  className={`hover:text-rose-400 ${t.muted}`}
                                >
                                  <Trash2 className="inline h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {backupsList.length === 0 && (
                          <tr>
                            <td colSpan={5} className={`px-4 py-8 text-center ${t.muted}`}>
                              No snapshots saved yet. Click &ldquo;Create Snapshot Now&rdquo; to save
                              your first backup.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* PROJECT SETTINGS (2-PANE SUB-MENU) */}
              {tab === 'settings' && activeProj && (
                <div className="flex min-h-[calc(100vh-53px)]">
                  {/* Secondary Settings Sub-Menu */}
                  <div className={`w-60 shrink-0 border-r p-3 space-y-5 ${t.subSidebar}`}>
                    <div className={`px-2 text-sm font-bold ${t.heading}`}>Settings</div>

                    <div className="space-y-1">
                      <div className={`px-2 text-[10px] font-bold uppercase tracking-wider ${t.muted}`}>
                        Configuration
                      </div>
                      {[
                        { id: 'general', label: 'General' },
                        { id: 'keys', label: 'API Keys' },
                        { id: 'infra', label: 'Infrastructure & Quotas' },
                        { id: 'danger', label: 'Danger Zone' },
                      ].map((s) => (
                        <button
                          key={s.id}
                          onClick={() => setSettingsSection(s.id as SettingsSection)}
                          className={`block w-full rounded-lg px-2.5 py-1.5 text-left text-xs ${
                            settingsSection === s.id ? t.navActive : t.navIdle
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1 border-t pt-3 ${t.border}">
                      <div className={`px-2 text-[10px] font-bold uppercase tracking-wider ${t.muted}`}>
                        Billing
                      </div>
                      <button
                        onClick={() => setTab('billing')}
                        className={`block w-full rounded-lg px-2.5 py-1.5 text-left text-xs ${t.navIdle}`}
                      >
                        Subscription &amp; Usage &rarr;
                      </button>
                    </div>
                  </div>

                  {/* Settings Content */}
                  <div className="flex-1 p-8 max-w-3xl space-y-6">
                    {settingsSection === 'general' && (
                      <div className="space-y-6">
                        <div>
                          <h1 className={`text-xl font-bold ${t.heading}`}>Project Settings</h1>
                          <p className={`text-xs ${t.muted}`}>
                            General configuration, identifiers, and region for {activeProj.name}
                          </p>
                        </div>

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
                            flashStatus('Saved project changes');
                          }}
                          className={`rounded-xl border divide-y ${t.card} ${t.border}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                            <div>
                              <div className={`text-xs font-semibold ${t.heading}`}>Project name</div>
                              <div className={`text-[11px] ${t.muted}`}>
                                Displayed throughout the Studio dashboard.
                              </div>
                            </div>
                            <input
                              required
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              className={`w-64 rounded-lg border px-3 py-1.5 text-xs ${t.input}`}
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                            <div>
                              <div className={`text-xs font-semibold ${t.heading}`}>Project ID</div>
                              <div className={`text-[11px] ${t.muted}`}>
                                Reference used in APIs and URLs.
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <code className={`rounded border px-3 py-1.5 font-mono text-xs ${t.codeBg}`}>
                                {activeProj.id}
                              </code>
                              <button
                                type="button"
                                onClick={() => copyText('pid', activeProj.id)}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs ${t.card}`}
                              >
                                {copiedId === 'pid' ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                            <div>
                              <div className={`text-xs font-semibold ${t.heading}`}>Project region</div>
                              <div className={`text-[11px] ${t.muted}`}>Southeast Asia (Singapore)</div>
                            </div>
                            <code className={`rounded border px-3 py-1.5 font-mono text-xs ${t.codeBg}`}>
                              sin1
                            </code>
                          </div>

                          <div className="flex justify-end p-4">
                            <button className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950">
                              Save changes
                            </button>
                          </div>
                        </form>
                      </div>
                    )}

                    {settingsSection === 'keys' && (
                      <div className={`rounded-xl border p-6 space-y-4 ${t.card}`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <h2 className={`text-base font-bold ${t.heading}`}>API Keys &amp; Security</h2>
                            <p className={`text-xs ${t.muted}`}>
                              Manage public anon and secret service role credentials.
                            </p>
                          </div>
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
                    )}

                    {settingsSection === 'infra' && (
                      <div className={`rounded-xl border p-6 space-y-4 ${t.card}`}>
                        <h2 className={`text-base font-bold ${t.heading}`}>Infrastructure &amp; Quotas</h2>
                        <div className="grid gap-3 sm:grid-cols-2 text-xs">
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Database Limit</div>
                            <div className={`mt-1 text-base font-bold ${t.heading}`}>
                              {dev.limits.maxDbMb} MB
                            </div>
                          </div>
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Storage Limit</div>
                            <div className={`mt-1 text-base font-bold ${t.heading}`}>
                              {dev.limits.maxStorageMb} MB
                            </div>
                          </div>
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Monthly Active Users</div>
                            <div className={`mt-1 text-base font-bold ${t.heading}`}>
                              {dev.limits.maxMau.toLocaleString()}
                            </div>
                          </div>
                          <div className={`rounded-lg border p-3 ${t.subcard}`}>
                            <div className={t.muted}>Pause Policy</div>
                            <div className={`mt-1 text-base font-bold text-emerald-500`}>
                              {dev.limits.neverPauses ? 'Never Pauses' : '14-Day Inactivity Window'}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {settingsSection === 'danger' && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-6 space-y-3">
                        <h3 className="text-sm font-bold text-rose-400">Delete Project</h3>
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
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* SLIDE-OVER: CREATE NEW TABLE DRAWER */}
      {newTableDrawerOpen && activeProj && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className={`flex h-full w-full max-w-lg flex-col border-l ${t.rail}`}>
            <div className={`flex items-center justify-between border-b px-5 py-4 ${t.border}`}>
              <div>
                <h3 className={`text-sm font-bold ${t.heading}`}>Create a new table</h3>
                <p className={`text-[11px] ${t.muted}`}>
                  System columns (id, created_at, updated_at) are added automatically.
                </p>
              </div>
              <button onClick={() => setNewTableDrawerOpen(false)} className={t.muted}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const validCols = newTableCols.filter((c) => c.name.trim());
                if (!newTableName.trim() || validCols.length === 0) return;
                await apiFetch('/v1/tables', {
                  method: 'POST',
                  apiKey: activeProj.serviceKey,
                  body: JSON.stringify({
                    name: newTableName.trim(),
                    access: newTableAccess,
                    columns: validCols.map((c) => ({
                      name: c.name.trim(),
                      type: c.type,
                      nullable: c.nullable ?? true,
                    })),
                  }),
                });
                const created = newTableName.trim();
                setNewTableDrawerOpen(false);
                await loadProjectWorkspace(activeProj);
                await loadTableData(activeProj, created);
                flashStatus(`Created ${newTableAccess} table "${created}"`);
              }}
              className="flex flex-1 flex-col justify-between overflow-y-auto p-5 space-y-5"
            >
              <div className="space-y-4">
                <div>
                  <label className={`block text-xs font-semibold mb-1 ${t.heading}`}>Table Name</label>
                  <input
                    required
                    placeholder="e.g. courses, students, orders"
                    value={newTableName}
                    onChange={(e) => setNewTableName(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 text-xs ${t.input}`}
                  />
                </div>

                <div>
                  <label className={`block text-xs font-semibold mb-1 ${t.heading}`}>Default Access Policy</label>
                  <select
                    value={newTableAccess}
                    onChange={(e) => setNewTableAccess(e.target.value as 'private' | 'public')}
                    className={`w-full rounded-lg border px-3 py-2 text-xs ${t.input}`}
                  >
                    <option value="private">Private (Recommended — service_only until you open RLS)</option>
                    <option value="public">Public (Readable &amp; writable with anon key)</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className={`text-xs font-semibold ${t.heading}`}>Columns</label>
                    <button
                      type="button"
                      onClick={() =>
                        setNewTableCols((prev) => [
                          ...prev,
                          { name: '', type: 'text', nullable: true },
                        ])
                      }
                      className="flex items-center gap-1 text-xs font-semibold text-emerald-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add column
                    </button>
                  </div>

                  {newTableCols.map((col, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        required
                        placeholder="column_name"
                        value={col.name}
                        onChange={(e) =>
                          setNewTableCols((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                          )
                        }
                        className={`flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs ${t.input}`}
                      />
                      <select
                        value={col.type}
                        onChange={(e) =>
                          setNewTableCols((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, type: e.target.value } : c))
                          )
                        }
                        className={`w-28 rounded-lg border px-2 py-1.5 text-xs ${t.input}`}
                      >
                        {COLUMN_TYPES.map((ct) => (
                          <option key={ct} value={ct}>
                            {ct}
                          </option>
                        ))}
                      </select>
                      <label className={`flex items-center gap-1 text-[11px] ${t.muted}`}>
                        <input
                          type="checkbox"
                          checked={col.nullable ?? true}
                          onChange={(e) =>
                            setNewTableCols((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, nullable: e.target.checked } : c
                              )
                            )
                          }
                        />
                        Null
                      </label>
                      {newTableCols.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewTableCols((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className={`hover:text-rose-400 ${t.muted}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className={`flex justify-end gap-2 border-t pt-4 ${t.border}`}>
                <button
                  type="button"
                  onClick={() => setNewTableDrawerOpen(false)}
                  className={`rounded-lg border px-4 py-2 text-xs ${t.card}`}
                >
                  Cancel
                </button>
                <button className="rounded-lg bg-emerald-500 px-5 py-2 text-xs font-bold text-zinc-950">
                  Save Table
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONNECT MODAL */}
      {connectOpen && activeProj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className={`w-full max-w-xl rounded-2xl border p-6 space-y-4 ${t.card}`}>
            <div className="flex items-center justify-between">
              <h3 className={`text-sm font-bold ${t.heading}`}>Connect to {activeProj.name}</h3>
              <button onClick={() => setConnectOpen(false)} className={t.muted}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <div className={`mb-1 ${t.muted}`}>SDK Quickstart (@stackwire/js)</div>
                <pre className={`overflow-auto rounded-lg p-3 font-mono ${t.codeBg}`}>
{`import { createClient } from '@stackwire/js';
const db = createClient('${API_BASE}', '${activeProj.anonKey}');`}
                </pre>
              </div>
              <div>
                <div className={`mb-1 ${t.muted}`}>MCP Endpoint (Cursor / Claude / Gemini)</div>
                <pre className={`overflow-auto rounded-lg p-3 font-mono ${t.codeBg}`}>
{`URL: ${API_BASE}/v1/mcp
Header x-api-key: ${showServiceKey ? activeProj.serviceKey : `${activeProj.serviceKey.slice(0, 14)}••••••••••••`}`}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
