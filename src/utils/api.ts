import { createClient } from '@supabase/supabase-js';
import type { AuthSession, PortalData } from '../types/racing';

const VITE_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || 'https://jquqmsikvsdymsoglmed.supabase.co').trim();
const VITE_SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

const STATIC_SESSION_KEY = 'rt21_static_session';

export function getClientSupabase() {
  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY) return null;
  return createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY);
}

export async function safeFetchJson<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const resp = await fetch(url, init);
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

export async function fetchPortalOverviewDirectSupabase(): Promise<PortalData> {
  const sb = getClientSupabase();
  if (!sb) {
    return {
      drivers: [],
      cars: [],
      races: [],
      results: [],
      media: [],
      supabaseConnected: false,
      supabaseError: null,
    };
  }

  const [driversRes, carsRes, racesRes, resultsRes, mediaRes] = await Promise.all([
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
  ]);

  const firstError =
    driversRes.error || carsRes.error || racesRes.error || resultsRes.error || mediaRes.error;

  return {
    drivers: driversRes.data ?? [],
    cars: carsRes.data ?? [],
    races: racesRes.data ?? [],
    results: resultsRes.data ?? [],
    media: mediaRes.data ?? [],
    supabaseConnected: !firstError,
    supabaseError: firstError ? firstError.message : null,
  };
}
