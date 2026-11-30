import { createClient } from '@supabase/supabase-js';
import type { AuthSession, PortalData } from '../types/racing';

function normalizeUrl(raw: string | undefined, fallback: string): string {
  const val = (raw || '').trim();
  if (!val) return fallback;
  const match = val.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (match) return `https://${match[1]}.supabase.co`;
  return val.replace(/\/+$/, '');
}

const VITE_SUPABASE_URL = normalizeUrl(
  import.meta.env.VITE_SUPABASE_URL,
  'https://jquqmsikvsdymsoglmed.supabase.co'
);
const VITE_SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

const STATIC_SESSION_KEY = 'rt21_static_session';
const API_TOKEN_KEY = 'rt21_api_token';

export function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(API_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveAuthToken(token: string | null) {
  try {
    if (!token) {
      window.localStorage.removeItem(API_TOKEN_KEY);
    } else {
      window.localStorage.setItem(API_TOKEN_KEY, token);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getClientSupabase() {
  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY) return null;
  return createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY);
}

export async function safeFetchJson<T>(
  url: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const headers = new Headers(init?.headers);
    if (url.startsWith('/api/')) {
      const token = getAuthToken();
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
    const resp = await fetch(url, { ...init, headers });
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, status: resp.status, data: null };
    }
    const data = (await resp.json()) as T;
    return { ok: resp.ok, status: resp.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export function getStoredStaticSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(STATIC_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function saveStoredStaticSession(session: AuthSession | null) {
  try {
    if (!session) {
      window.localStorage.removeItem(STATIC_SESSION_KEY);
    } else {
      window.localStorage.setItem(STATIC_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

const FOUNDER_STEAM_IDS = new Set(['76561198882149357']);

export async function resolveStaticSteamSession(
  steamId: string,
  authMethod: 'steam_openid' | 'steam_id_entry',
  previewRole: 'founder' | 'driver' = 'driver'
): Promise<AuthSession> {
  const sb = getClientSupabase();
  let driverData = null;
  if (sb) {
    const { data } = await sb
      .from('drivers')
      .select('*, favorite_car:cars(*)')
      .eq('steam_id', steamId)
      .maybeSingle();
    driverData = data;
  }

  const isFounder = driverData?.role === 'founder' || FOUNDER_STEAM_IDS.has(steamId);
  const session: AuthSession = {
    steam_id: steamId,
    steam_name: driverData?.steam_name || `Pilote ${steamId.slice(-4)}`,
    avatar_url: driverData?.avatar_url || null,
    role: isFounder ? 'founder' : !sb ? previewRole : 'driver',
    auth_method: authMethod,
    driver: driverData,
  };
  saveStoredStaticSession(session);
  return session;
}

export async function fetchPortalOverviewDirectSupabase(
  currentSteamId?: string
): Promise<PortalData> {
  const sb = getClientSupabase();
  if (!sb) {
    return {
      drivers: [],
      cars: [],
      races: [],
      results: [],
      media: [],
      messages: [],
      supabaseConnected: false,
      supabaseError: null,
    };
  }

  const [driversRes, carsRes, racesRes, resultsRes, mediaRes, messagesRes] = await Promise.all([
    sb.from('drivers').select('*, favorite_car:cars(*)').order('car_number', { ascending: true, nullsFirst: false }),
    sb.from('cars').select('*').order('manufacturer', { ascending: true }),
    sb.from('races').select('*').order('race_date', { ascending: false }),
    sb
      .from('race_results')
      .select('*, driver:drivers(steam_id,steam_name,full_name,car_number,avatar_url), car:cars(id,name,manufacturer,category)')
      .order('position', { ascending: true }),
    sb
      .from('race_media')
      .select('*, race:races(id,title,track_name,race_date)')
      .order('created_at', { ascending: false }),
    sb
      .from('driver_messages')
      .select('*, sender:drivers!driver_messages_sender_steam_id_fkey(steam_id,steam_name,avatar_url,car_number)')
      .order('created_at', { ascending: true })
      .limit(200),
  ]);

  const firstError =
    driversRes.error || carsRes.error || racesRes.error || resultsRes.error || mediaRes.error;

  const rawMessages = messagesRes.error ? [] : messagesRes.data ?? [];
  const visibleMessages = rawMessages.filter(
    (m) =>
      !m.recipient_steam_id ||
      (currentSteamId &&
        (m.sender_steam_id === currentSteamId || m.recipient_steam_id === currentSteamId))
  );

  return {
    drivers: driversRes.data ?? [],
    cars: carsRes.data ?? [],
    races: racesRes.data ?? [],
    results: resultsRes.data ?? [],
    media: mediaRes.data ?? [],
    messages: visibleMessages,
    supabaseConnected: !firstError,
    supabaseError: firstError ? firstError.message : null,
  };
}
