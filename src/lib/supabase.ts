// Supabase REST & Auth client using plain fetch() — zero extra libraries.

const DEFAULT_SUPABASE_URL = 'https://xiwtmzgfsjvawmzkdvs.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_tjc3vlwU4Fh6vkw4h6_u5A_pTBT1Ua5';
const DEFAULT_AUDIO_BUCKET = 'audio-rekaman';

function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/\/+$/, '');
}

export const SUPABASE_URL = normalizeSupabaseUrl(
  import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL
);

export const SUPABASE_ANON_KEY = (
  import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY
)
  .trim()
  .replace(/^\[|\]$/g, '');

export const SUPABASE_AUDIO_BUCKET = (
  import.meta.env.VITE_AUDIO_BUCKET ||
  import.meta.env.VITE_SUPABASE_AUDIO_BUCKET ||
  DEFAULT_AUDIO_BUCKET
).trim();

export const SUPABASE_TIMEOUT_MS = 15_000;

export class SupabaseHttpError extends Error {
  status?: number;
  table?: string;
  operation?: string;
  isTimeout: boolean;

  constructor(
    message: string,
    options?: {
      status?: number;
      table?: string;
      operation?: string;
      isTimeout?: boolean;
    }
  ) {
    super(message);
    this.name = 'SupabaseHttpError';
    this.status = options?.status;
    this.table = options?.table;
    this.operation = options?.operation;
    this.isTimeout = Boolean(options?.isTimeout);
  }
}

export function getSupabaseRestHeaders(
  extraHeaders?: Record<string, string>
): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
}

function parseSupabaseErrorBody(rawText: string): string {
  if (!rawText) return '';
  try {
    const parsed = JSON.parse(rawText) as {
      message?: string;
      error?: string;
      error_description?: string;
      msg?: string;
      details?: string;
      hint?: string;
    };
    const main =
      parsed.message ||
      parsed.error_description ||
      parsed.msg ||
      parsed.error ||
      rawText;
    const extras = [parsed.details, parsed.hint].filter(
      (x): x is string => typeof x === 'string' && x.trim().length > 0
    );
    return extras.length > 0 ? `${main} (${extras.join(' · ')})` : main;
  } catch {
    return rawText.slice(0, 300);
  }
}

export async function supabaseFetchWithTimeout(
  url: string,
  init: RequestInit,
  options?: {
    timeoutMs?: number;
    label?: string;
    table?: string;
    operation?: string;
  }
): Promise<Response> {
  const timeoutMs = options?.timeoutMs ?? SUPABASE_TIMEOUT_MS;
  const label = options?.label || `${init.method || 'GET'} ${options?.table || url}`;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => {
    console.log(`[Supabase] AbortController membatalkan (${timeoutMs / 1000}s):`, label);
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    return response;
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.log('[Supabase] Gagal fetch:', { label, isAbort, rawMsg, url });
    if (isAbort) {
      throw new SupabaseHttpError(
        `Timeout ${Math.round(timeoutMs / 1000)} detik saat menghubungi Supabase (${label}). Periksa koneksi internet atau VITE_SUPABASE_URL (${SUPABASE_URL}).`,
        {
          table: options?.table,
          operation: options?.operation,
          isTimeout: true,
        }
      );
    }
    throw new SupabaseHttpError(
      `Tidak dapat terhubung ke Supabase (${label}): ${rawMsg}. Periksa koneksi internet dan VITE_SUPABASE_URL.`,
      {
        table: options?.table,
        operation: options?.operation,
      }
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function supabaseRestFetch<T>(
  table: string,
  query = '',
  init: RequestInit = {},
  options?: {
    operation?: string;
    extraHeaders?: Record<string, string>;
    expectJson?: boolean;
  }
): Promise<T> {
  const qs = query ? (query.startsWith('?') ? query : `?${query}`) : '';
  const url = `${SUPABASE_URL}/rest/v1/${table}${qs}`;
  const method = (init.method || 'GET').toUpperCase();
  const operation = options?.operation || method;

  const response = await supabaseFetchWithTimeout(
    url,
    {
      ...init,
      method,
      headers: {
        ...getSupabaseRestHeaders(options?.extraHeaders),
        ...(init.headers as Record<string, string> | undefined),
      },
    },
    {
      timeoutMs: SUPABASE_TIMEOUT_MS,
      label: `${operation} tabel ${table}`,
      table,
      operation,
    }
  );

  if (!response.ok) {
    const rawErr = await response.text().catch(() => '');
    const detail = parseSupabaseErrorBody(rawErr);
    console.log('[Supabase REST Error]', {
      table,
      operation,
      status: response.status,
      statusText: response.statusText,
      detail,
      url,
    });
    const statusLabel = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
    throw new SupabaseHttpError(
      `Gagal Supabase REST (${operation} ${table} · ${statusLabel})${detail ? `: ${detail}` : ''}`,
      { status: response.status, table, operation }
    );
  }

  if (options?.expectJson === false || response.status === 204) {
    return undefined as T;
  }

  const text = await response.text().catch(() => '');
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export async function sbSelect<T = Record<string, unknown>>(
  table: string,
  query = ''
): Promise<T[]> {
  const data = await supabaseRestFetch<T[] | undefined>(
    table,
    query,
    { method: 'GET' },
    { operation: 'SELECT' }
  );
  return Array.isArray(data) ? data : [];
}

export async function sbSelectOne<T = Record<string, unknown>>(
  table: string,
  query: string
): Promise<T | null> {
  const sep = query.includes('limit=') ? '' : query ? '&limit=1' : 'limit=1';
  const rows = await sbSelect<T>(table, `${query}${sep}`);
  return rows[0] ?? null;
}

export async function sbInsert<T = Record<string, unknown>>(
  table: string,
  rows: Record<string, unknown> | Array<Record<string, unknown>>
): Promise<T[]> {
  const data = await supabaseRestFetch<T[] | undefined>(
    table,
    '',
    {
      method: 'POST',
      body: JSON.stringify(rows),
    },
    {
      operation: 'INSERT',
      extraHeaders: { Prefer: 'return=representation' },
    }
  );
  return Array.isArray(data) ? data : [];
}

export async function sbUpsert<T = Record<string, unknown>>(
  table: string,
  rows: Record<string, unknown> | Array<Record<string, unknown>>,
  onConflict = 'id'
): Promise<T[]> {
  const data = await supabaseRestFetch<T[] | undefined>(
    table,
    `on_conflict=${encodeURIComponent(onConflict)}`,
    {
      method: 'POST',
      body: JSON.stringify(rows),
    },
    {
      operation: 'UPSERT',
      extraHeaders: {
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
    }
  );
  return Array.isArray(data) ? data : [];
}

export async function sbUpdate<T = Record<string, unknown>>(
  table: string,
  filterQuery: string,
  patch: Record<string, unknown>
): Promise<T[]> {
  const data = await supabaseRestFetch<T[] | undefined>(
    table,
    filterQuery,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
    {
      operation: 'UPDATE',
      extraHeaders: { Prefer: 'return=representation' },
    }
  );
  return Array.isArray(data) ? data : [];
}

export async function sbDelete(
  table: string,
  filterQuery: string
): Promise<void> {
  await supabaseRestFetch<void>(
    table,
    filterQuery,
    { method: 'DELETE' },
    {
      operation: 'DELETE',
      expectJson: false,
    }
  );
}

// ==================== SUPABASE AUTH REST API (fetch) ====================

export interface SupabaseAuthUser {
  id: string;
  email: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  user_metadata?: {
    full_name?: string;
    nama_lengkap?: string;
    name?: string;
  };
}

export interface SupabaseAuthSession {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user: SupabaseAuthUser;
}

const SESSION_STORAGE_KEY = 'sikha_supabase_session';
type AuthListener = (session: SupabaseAuthSession | null) => void;
const authListeners = new Set<AuthListener>();

function notifyAuthListeners(session: SupabaseAuthSession | null): void {
  authListeners.forEach((cb) => {
    try {
      cb(session);
    } catch (err) {
      console.warn('Auth listener error:', err);
    }
  });
}

export function getStoredAuthSession(): SupabaseAuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SupabaseAuthSession;
    if (!parsed || !parsed.access_token || !parsed.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveAuthSession(session: SupabaseAuthSession | null): void {
  try {
    if (session) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
  notifyAuthListeners(session);
}

export function getCurrentAuthUser(): SupabaseAuthUser | null {
  return getStoredAuthSession()?.user ?? null;
}

export function onSupabaseAuthChange(listener: AuthListener): () => void {
  authListeners.add(listener);
  listener(getStoredAuthSession());
  return () => {
    authListeners.delete(listener);
  };
}

interface SupabaseAuthResponseJson {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: SupabaseAuthUser;
  id?: string;
  email?: string;
  user_metadata?: SupabaseAuthUser['user_metadata'];
}

function formatAuthHttpError(
  actionLabel: string,
  method: string,
  url: string,
  status: number,
  statusText: string,
  rawText: string
): string {
  const statusLabel = `HTTP ${status}${statusText ? ` ${statusText}` : ''}`;
  let formattedBody = '(response body kosong)';
  if (rawText.trim()) {
    try {
      formattedBody = JSON.stringify(JSON.parse(rawText), null, 2);
    } catch {
      formattedBody = rawText.trim().slice(0, 600);
    }
  }
  return `${actionLabel} (${statusLabel})\nURL: ${method} ${url}\nResponse: ${formattedBody}`;
}

export async function sbSignInWithPassword(
  email: string,
  password: string
): Promise<SupabaseAuthSession> {
  const baseUrl = normalizeSupabaseUrl(SUPABASE_URL);
  const url = `${baseUrl}/auth/v1/token?grant_type=password`;
  const resp = await supabaseFetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
      }),
    },
    { label: 'Login Supabase Auth', operation: 'AUTH_LOGIN' }
  );

  const rawText = await resp.text().catch(() => '');
  if (!resp.ok) {
    console.log('[Supabase Auth Login Error]', {
      url,
      status: resp.status,
      statusText: resp.statusText,
      body: rawText,
    });
    const detail = parseSupabaseErrorBody(rawText);
    const low = detail.toLowerCase();
    if (low.includes('invalid login credentials')) {
      throw new Error('Email atau kata sandi tidak cocok.');
    }
    if (low.includes('email not confirmed')) {
      throw new Error(
        'Email belum dikonfirmasi. Cek kotak masuk email Anda atau matikan opsi "Confirm email" di Supabase Auth.'
      );
    }
    throw new SupabaseHttpError(
      formatAuthHttpError(
        'Gagal Masuk',
        'POST',
        url,
        resp.status,
        resp.statusText,
        rawText
      ),
      { status: resp.status, operation: 'AUTH_LOGIN' }
    );
  }

  const data = JSON.parse(rawText) as SupabaseAuthResponseJson;
  if (!data.access_token || !data.user?.id) {
    throw new Error('Respons login Supabase tidak lengkap.');
  }
  const session: SupabaseAuthSession = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at:
      data.expires_at ??
      (data.expires_in ? Math.floor(Date.now() / 1000) + data.expires_in : undefined),
    user: data.user,
  };
  saveAuthSession(session);
  return session;
}

export async function sbSignUp(
  email: string,
  password: string,
  fullName: string
): Promise<{ session: SupabaseAuthSession | null; needsEmailConfirmation: boolean }> {
  const baseUrl = normalizeSupabaseUrl(SUPABASE_URL);
  const url = `${baseUrl}/auth/v1/signup`;
  const resp = await supabaseFetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
        data: {
          full_name: fullName.trim(),
          nama_lengkap: fullName.trim(),
        },
      }),
    },
    { label: 'Daftar Akun Supabase Auth', operation: 'AUTH_SIGNUP' }
  );

  const rawText = await resp.text().catch(() => '');
  if (!resp.ok) {
    console.log('[Supabase Auth Signup Error]', {
      url,
      status: resp.status,
      statusText: resp.statusText,
      body: rawText,
    });
    const detail = parseSupabaseErrorBody(rawText);
    const low = detail.toLowerCase();
    if (low.includes('already registered') || low.includes('already exists')) {
      throw new Error('Email ini sudah terdaftar. Silakan gunakan tab Masuk.');
    }
    throw new SupabaseHttpError(
      formatAuthHttpError(
        'Gagal Daftar',
        'POST',
        url,
        resp.status,
        resp.statusText,
        rawText
      ),
      { status: resp.status, operation: 'AUTH_SIGNUP' }
    );
  }

  const data = JSON.parse(rawText) as SupabaseAuthResponseJson;
  if (data.access_token && data.user?.id) {
    const session: SupabaseAuthSession = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at:
        data.expires_at ??
        (data.expires_in ? Math.floor(Date.now() / 1000) + data.expires_in : undefined),
      user: data.user,
    };
    saveAuthSession(session);
    return { session, needsEmailConfirmation: false };
  }

  return { session: null, needsEmailConfirmation: true };
}

export async function sbSignOut(): Promise<void> {
  const current = getStoredAuthSession();
  saveAuthSession(null);
  if (current?.access_token) {
    const url = `${SUPABASE_URL}/auth/v1/logout`;
    await supabaseFetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${current.access_token}`,
        },
      },
      { timeoutMs: 5_000, label: 'Logout Supabase Auth', operation: 'AUTH_LOGOUT' }
    ).catch(() => {});
  }
}
