import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const COOKIE_NAME = 'rt21_session';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function normalizeSupabaseUrl(raw: string | undefined, fallback: string): string {
  const value = (raw || '').trim();
  if (!value) return fallback;
  const dashboardMatch = value.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dashboardMatch) {
    return `https://${dashboardMatch[1]}.supabase.co`;
  }
  return value.replace(/\/+$/, '');
}

function detectSupabaseKeyRole(key: string): 'service_role' | 'anon' | 'secret' | 'publishable' | 'unknown' | 'missing' {
  if (!key) return 'missing';
  if (key.startsWith('sb_secret_')) return 'secret';
  if (key.startsWith('sb_publishable_')) return 'publishable';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { role?: string };
      if (payload.role === 'service_role') return 'service_role';
      if (payload.role === 'anon') return 'anon';
    } catch {
      // ignore malformed jwt
    }
  }
  return 'unknown';
}

function formatSupabaseError(message?: string | null): string | null {
  if (!message) return null;
  if (/<(!doctype|html|head|body)/i.test(message)) {
    return 'URL API Supabase invalide (réponse HTML reçue au lieu de JSON). Vérifiez que SUPABASE_URL est bien https://jquqmsikvsdymsoglmed.supabase.co.';
  }
  if (/could not find the table/i.test(message)) {
    return 'Les tables de la nouvelle base Supabase ne sont pas encore créées. Exécutez supabase/schema.sql dans le SQL Editor de jquqmsikvsdymsoglmed.';
  }
  if (/permission denied/i.test(message)) {
    return 'Accès refusé sur les tables Supabase (permission denied). Exécutez les commandes GRANT SQL dans le SQL Editor de jquqmsikvsdymsoglmed et vérifiez que SUPABASE_SERVICE_ROLE_KEY utilise bien la clé service_role (et non anon).';
  }
  return message;
}

const SUPABASE_URL = normalizeSupabaseUrl(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  'https://jquqmsikvsdymsoglmed.supabase.co'
);
const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_ANON_KEY = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const OLD_SUPABASE_URL = normalizeSupabaseUrl(
  process.env.OLD_SUPABASE_URL,
  'https://twjpjzalyvbsdpbzhqln.supabase.co'
);
const OLD_SUPABASE_SERVICE_KEY = (process.env.OLD_SUPABASE_SERVICE_ROLE_KEY || '').trim();
const STEAM_API_KEY = (process.env.STEAM_API_KEY || '').trim();
const DEFAULT_FOUNDER_STEAM_ID = '76561198882149357';
const RAW_FOUNDER_STEAM_ID = (process.env.FOUNDER_STEAM_ID || '').trim();
const resolvedFounderIds = new Set<string>([DEFAULT_FOUNDER_STEAM_ID]);
const STEAM_ID64_BASE = 76561197960265728n;

function parseSteamTokenToId64(token: string): string | null {
  const cleaned = token.trim();
  if (!cleaned) return null;
  const id64Match = cleaned.match(/7656119\d{10}/);
  if (id64Match) return id64Match[0];
  const steam2Match = cleaned.match(/^STEAM_\d:(\d):(\d+)$/i);
  if (steam2Match) {
    const y = BigInt(steam2Match[1]);
    const z = BigInt(steam2Match[2]);
    return (STEAM_ID64_BASE + z * 2n + y).toString();
  }
  const steam3Match = cleaned.match(/^\[?U:1:(\d+)\]?$/i);
  if (steam3Match) {
    return (STEAM_ID64_BASE + BigInt(steam3Match[1])).toString();
  }
  const friendCodeMatch = cleaned.match(/^(\d{5,11})$/);
  if (friendCodeMatch) {
    return (STEAM_ID64_BASE + BigInt(friendCodeMatch[1])).toString();
  }
  return null;
}

for (const part of RAW_FOUNDER_STEAM_ID.split(/[\s,;]+/)) {
  const id64 = parseSteamTokenToId64(part);
  if (id64) resolvedFounderIds.add(id64);
}

const FOUNDER_STEAM_ID = Array.from(resolvedFounderIds)[0] || RAW_FOUNDER_STEAM_ID;

async function ensureFounderIdsResolved(): Promise<Set<string>> {
  if (resolvedFounderIds.size > 0 || !RAW_FOUNDER_STEAM_ID || !STEAM_API_KEY) {
    return resolvedFounderIds;
  }
  for (const part of RAW_FOUNDER_STEAM_ID.split(/[\s,;]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const vanityMatch = trimmed.match(/steamcommunity\.com\/id\/([^/?#]+)/i);
    const vanity = vanityMatch ? vanityMatch[1] : trimmed.replace(/^@/, '');
    if (!vanity) continue;
    try {
      const resp = await fetch(
        `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${encodeURIComponent(STEAM_API_KEY)}&vanityurl=${encodeURIComponent(vanity)}`
      );
      if (resp.ok) {
        const json = (await resp.json()) as { response?: { success?: number; steamid?: string } };
        if (json.response?.success === 1 && json.response.steamid) {
          resolvedFounderIds.add(json.response.steamid);
        }
      }
    } catch {
      // ignore vanity lookup errors
    }
  }
  return resolvedFounderIds;
}

interface SessionPayload {
  steam_id: string;
  steam_name: string;
  avatar_url?: string | null;
  role: 'founder' | 'driver';
  auth_method: 'steam_openid' | 'steam_id_entry';
  exp: number;
}

function getSupabaseAdmin(): SupabaseClient | null {
  const key = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function hasWriteSupabase(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);
}

function getBaseUrl(req: Request): string {
  const forwardedHost = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim();
  const rawHost = forwardedHost || req.headers.host || '';
  if (rawHost && !rawHost.startsWith('127.0.0.1')) {
    let proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
    if (rawHost.endsWith('.run.app')) {
      proto = 'https';
    }
    return `${proto}://${rawHost}`.replace(/\/$/, '');
  }
  const envUrl = process.env.APP_URL;
  if (envUrl && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/$/, '');
  }
  return `http://localhost:${PORT}`;
}

function signSession(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.steam_id || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      out[key] = decodeURIComponent(val);
    }
  }
  return out;
}

function setSessionCookie(res: Response, payload: SessionPayload) {
  const token = signSession(payload);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

async function resolveDriverAndRole(steamId: string, fallbackName?: string, fallbackAvatar?: string | null) {
  const founderSet = await ensureFounderIdsResolved();
  const isEnvFounder = founderSet.has(steamId);
  const sb = getSupabaseAdmin();
  if (!sb) {
    return {
      role: (isEnvFounder ? 'founder' : 'driver') as 'founder' | 'driver',
      driver: null,
      steam_name: fallbackName || `Pilote ${steamId.slice(-4)}`,
      avatar_url: fallbackAvatar ?? null,
    };
  }

  const { data: driver } = await sb
    .from('drivers')
    .select('*, favorite_car:cars(*)')
    .eq('steam_id', steamId)
    .maybeSingle();

  const role: 'founder' | 'driver' =
    isEnvFounder || driver?.role === 'founder' ? 'founder' : 'driver';

  return {
    role,
    driver: driver || null,
    steam_name: driver?.steam_name || fallbackName || `Pilote ${steamId.slice(-4)}`,
    avatar_url: driver?.avatar_url || fallbackAvatar || null,
  };
}

async function fetchSteamProfile(steamId: string): Promise<{ name?: string; avatar?: string }> {
  if (!STEAM_API_KEY) return {};
  try {
    const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(STEAM_API_KEY)}&steamids=${encodeURIComponent(steamId)}`;
    const resp = await fetch(url);
    if (!resp.ok) return {};
    const json = (await resp.json()) as {
      response?: { players?: Array<{ personaname?: string; avatarfull?: string }> };
    };
    const player = json?.response?.players?.[0];
    return {
      name: player?.personaname,
      avatar: player?.avatarfull,
    };
  } catch {
    return {};
  }
}

function extractSessionFromRequest(req: Request): SessionPayload | null {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearerSession = verifySessionToken(authHeader.slice(7).trim());
    if (bearerSession) return bearerSession;
  }
  const queryToken = typeof req.query?.token === 'string' ? req.query.token : undefined;
  if (queryToken) {
    const querySession = verifySessionToken(queryToken);
    if (querySession) return querySession;
  }
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME]);
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const session = extractSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Authentification Steam ID requise.' });
    return;
  }
  (req as Request & { session?: SessionPayload }).session = session;
  next();
}

interface SseClient {
  id: string;
  steamId: string;
  res: Response;
}

const sseClients = new Set<SseClient>();
const fallbackMessagesStore: Array<{
  id: string;
  sender_steam_id: string;
  recipient_steam_id: string | null;
  content: string;
  created_at: string;
  sender: {
    steam_id: string;
    steam_name: string;
    avatar_url?: string | null;
  };
}> = [];

function broadcastEvent(
  eventType: string,
  payload: Record<string, unknown>,
  targetSteamId?: string | null
) {
  const data = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    if (targetSteamId && client.steamId !== targetSteamId && payload.sender_steam_id !== client.steamId) {
      continue;
    }
    try {
      client.res.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/config-status', async (_req, res) => {
    const founderSet = await ensureFounderIdsResolved();
    res.json({
      supabaseUrl: SUPABASE_URL,
      supabaseConfigured: Boolean(SUPABASE_URL && (SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY)),
      oldSupabaseConfigured: Boolean(OLD_SUPABASE_URL && OLD_SUPABASE_SERVICE_KEY),
      newKeyRole: detectSupabaseKeyRole(SUPABASE_SERVICE_KEY),
      oldKeyRole: detectSupabaseKeyRole(OLD_SUPABASE_SERVICE_KEY),
      steamAuthMode: STEAM_API_KEY ? 'openid_live' : 'openid_no_key',
      founderSteamIdConfigured: Boolean(RAW_FOUNDER_STEAM_ID),
      founderSteamIdResolved: founderSet.size > 0,
    });
  });

  // Steam OpenID 2.0: Step 1 - Generate redirect URL for popup
  app.get('/api/auth/steam/url', (req, res) => {
    const baseUrl = getBaseUrl(req);
    const returnTo = `${baseUrl}/auth/steam/callback`;
    const params = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0',
      'openid.mode': 'checkid_setup',
      'openid.return_to': returnTo,
      'openid.realm': baseUrl,
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
      'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
    });
    res.json({
      url: `https://steamcommunity.com/openid/login?${params.toString()}`,
      returnTo,
    });
  });

  // Steam OpenID 2.0: Step 2 - Verify callback & notify opener iframe
  const steamCallbackHandler = async (req: Request, res: Response) => {
    try {
      const query = req.query as Record<string, string>;
      if (query['openid.mode'] === 'cancel') {
        res.status(200).send(`
          <html><body style="background:#07070A;color:#F8FAFC;font-family:sans-serif;padding:24px;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'STEAM_AUTH_CANCELLED' }, '*');
                window.close();
              }
            </script>
            <p>Connexion Steam annulée.</p>
          </body></html>
        `);
        return;
      }

      const verifyParams = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (k.startsWith('openid.')) {
          verifyParams.set(k, v);
        }
      }
      verifyParams.set('openid.mode', 'check_authentication');

      const verifyResp = await fetch('https://steamcommunity.com/openid/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: verifyParams.toString(),
      });
      const verifyText = await verifyResp.text();

      if (!verifyText.includes('is_valid:true')) {
        res.status(401).send('Vérification OpenID Steam invalide.');
        return;
      }

      const claimedId = query['openid.claimed_id'] || '';
      const match = claimedId.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
      if (!match) {
        res.status(400).send('SteamID64 introuvable dans la réponse Steam.');
        return;
      }

      const steamId = match[1];
      const steamProfile = await fetchSteamProfile(steamId);
      const resolved = await resolveDriverAndRole(steamId, steamProfile.name, steamProfile.avatar);

      const sessionPayload: SessionPayload = {
        steam_id: steamId,
        steam_name: resolved.steam_name,
        avatar_url: resolved.avatar_url,
        role: resolved.role,
        auth_method: 'steam_openid',
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      };

      const signedToken = signSession(sessionPayload);
      setSessionCookie(res, sessionPayload);

      res.send(`
        <html>
          <body style="background:#07070A;color:#F8FAFC;font-family:sans-serif;padding:24px;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'STEAM_AUTH_SUCCESS', token: ${JSON.stringify(signedToken)} }, '*');
                window.close();
              } else {
                window.location.href = '/?steam_token=' + encodeURIComponent(${JSON.stringify(signedToken)});
              }
            </script>
            <p>Authentification Steam réussie. Fermeture de la fenêtre...</p>
          </body>
        </html>
      `);
    } catch (err) {
      console.error('Steam OpenID callback error:', err);
      res.status(500).send('Erreur lors de la validation Steam OpenID.');
    }
  };

  app.get(['/auth/steam/callback', '/auth/steam/callback/'], steamCallbackHandler);

  app.post('/api/auth/steam/exchange', async (req, res) => {
    const { token } = req.body as { token?: string };
    const verified = verifySessionToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Jeton Steam invalide ou expiré.' });
      return;
    }
    const resolved = await resolveDriverAndRole(verified.steam_id, verified.steam_name, verified.avatar_url);
    const refreshedPayload: SessionPayload = {
      steam_id: verified.steam_id,
      steam_name: resolved.steam_name,
      avatar_url: resolved.avatar_url,
      role: verified.role === 'founder' ? 'founder' : resolved.role,
      auth_method: verified.auth_method,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };
    const nextToken = signSession(refreshedPayload);
    setSessionCookie(res, refreshedPayload);
    res.json({
      token: nextToken,
      session: {
        ...refreshedPayload,
        driver: resolved.driver,
      },
    });
  });

  // Direct SteamID64 verification endpoint (for pre-configured drivers or initial setup test)
  app.post('/api/auth/steam/id-login', async (req, res) => {
    const { steamId, previewRole } = req.body as { steamId?: string; previewRole?: 'founder' | 'driver' };
    const cleaned = (steamId || '').trim();
    if (!/^7656119\d{10}$/.test(cleaned)) {
      res.status(400).json({
        error: 'SteamID64 invalide. Le format attendu comporte 17 chiffres commençant par 7656119.',
      });
      return;
    }

    const steamProfile = await fetchSteamProfile(cleaned);
    const resolved = await resolveDriverAndRole(cleaned, steamProfile.name, steamProfile.avatar);

    // If neither Supabase nor FOUNDER_STEAM_ID is configured yet, allow explicit previewRole selection for setup review
    const isUnconfigured = !hasWriteSupabase() && !FOUNDER_STEAM_ID;
    const finalRole = isUnconfigured && previewRole === 'founder' ? 'founder' : resolved.role;

    const sessionPayload: SessionPayload = {
      steam_id: cleaned,
      steam_name: resolved.steam_name,
      avatar_url: resolved.avatar_url,
      role: finalRole,
      auth_method: 'steam_id_entry',
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };

    const nextToken = signSession(sessionPayload);
    setSessionCookie(res, sessionPayload);
    res.json({
      token: nextToken,
      session: {
        ...sessionPayload,
        driver: resolved.driver,
      },
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    const session = extractSessionFromRequest(req);
    if (!session) {
      res.json({ session: null });
      return;
    }
    const resolved = await resolveDriverAndRole(session.steam_id, session.steam_name, session.avatar_url);
    const refreshedPayload: SessionPayload = {
      steam_id: session.steam_id,
      steam_name: resolved.steam_name,
      avatar_url: resolved.avatar_url,
      role: session.role === 'founder' ? 'founder' : resolved.role,
      auth_method: session.auth_method,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    };
    res.json({
      token: signSession(refreshedPayload),
      session: {
        steam_id: session.steam_id,
        steam_name: resolved.steam_name,
        avatar_url: resolved.avatar_url,
        role: refreshedPayload.role,
        auth_method: session.auth_method,
        driver: resolved.driver,
      },
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
    res.json({ ok: true });
  });

  // Real-time SSE stream for toast notifications and live messaging
  app.get('/api/events', requireAuth, (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client: SseClient = {
      id: crypto.randomUUID(),
      steamId: session.steam_id,
      res,
    };
    sseClients.add(client);
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(client);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(client);
    });
  });

  // Portal overview data from Supabase
  app.get('/api/portal/overview', requireAuth, async (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    const sb = getSupabaseAdmin();
    if (!sb) {
      const visibleFallback = fallbackMessagesStore.filter(
        (m) =>
          !m.recipient_steam_id ||
          m.sender_steam_id === session.steam_id ||
          m.recipient_steam_id === session.steam_id
      );
      res.json({
        drivers: [],
        cars: [],
        races: [],
        results: [],
        media: [],
        messages: visibleFallback,
        supabaseConnected: false,
        supabaseError: null,
      });
      return;
    }

    try {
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
        driversRes.error ||
        carsRes.error ||
        racesRes.error ||
        resultsRes.error ||
        mediaRes.error;

      const rawMessages = messagesRes.error ? fallbackMessagesStore : messagesRes.data ?? [];
      const visibleMessages = rawMessages.filter(
        (m) =>
          !m.recipient_steam_id ||
          m.sender_steam_id === session.steam_id ||
          m.recipient_steam_id === session.steam_id
      );

      res.json({
        drivers: driversRes.data ?? [],
        cars: carsRes.data ?? [],
        races: racesRes.data ?? [],
        results: resultsRes.data ?? [],
        media: mediaRes.data ?? [],
        messages: visibleMessages,
        supabaseConnected: !firstError,
        supabaseError: formatSupabaseError(firstError?.message),
      });
    } catch (err) {
      res.status(500).json({
        drivers: [],
        cars: [],
        races: [],
        results: [],
        media: [],
        messages: [],
        supabaseConnected: false,
        supabaseError: formatSupabaseError(err instanceof Error ? err.message : 'Erreur Supabase'),
      });
    }
  });

  // Driver messaging: send message (team channel or private DM)
  app.post('/api/messages', requireAuth, async (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    const { recipient_steam_id, content } = req.body as {
      recipient_steam_id?: string | null;
      content?: string;
    };

    const trimmed = (content || '').trim();
    if (!trimmed) {
      res.status(400).json({ error: 'Le message ne peut pas être vide.' });
      return;
    }

    const recipient = recipient_steam_id ? recipient_steam_id.trim() : null;
    const sb = getSupabaseAdmin();

    if (sb && hasWriteSupabase()) {
      const { data, error } = await sb
        .from('driver_messages')
        .insert({
          sender_steam_id: session.steam_id,
          recipient_steam_id: recipient,
          content: trimmed,
        })
        .select('*, sender:drivers!driver_messages_sender_steam_id_fkey(steam_id,steam_name,avatar_url,car_number)')
        .single();

      if (!error && data) {
        broadcastEvent('message:created', data as Record<string, unknown>, recipient);
        res.json({ message: data });
        return;
      }
    }

    const fallbackMsg = {
      id: crypto.randomUUID(),
      sender_steam_id: session.steam_id,
      recipient_steam_id: recipient,
      content: trimmed,
      created_at: new Date().toISOString(),
      sender: {
        steam_id: session.steam_id,
        steam_name: session.steam_name,
        avatar_url: session.avatar_url ?? null,
      },
    };
    fallbackMessagesStore.push(fallbackMsg);
    if (fallbackMessagesStore.length > 300) {
      fallbackMessagesStore.shift();
    }
    broadcastEvent('message:created', fallbackMsg, recipient);
    res.json({ message: fallbackMsg });
  });

  // Driver updates their own profile (pseudo, avatar, favorite car, etc.)
  app.patch('/api/drivers/me', requireAuth, async (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    if (!hasWriteSupabase()) {
      res.status(503).json({
        error: 'Clé SUPABASE_SERVICE_ROLE_KEY non configurée sur le serveur pour écrire dans Supabase.',
      });
      return;
    }

    const sb = getSupabaseAdmin()!;
    const {
      steam_name,
      avatar_url,
      avatar_base64,
      avatar_file_name,
      favorite_car_id,
      full_name,
      car_number,
      sim_rig,
      bio,
    } = req.body as {
      steam_name?: string;
      avatar_url?: string;
      avatar_base64?: string;
      avatar_file_name?: string;
      favorite_car_id?: string | null;
      full_name?: string;
      car_number?: number | null;
      sim_rig?: string;
      bio?: string;
    };

    let finalAvatarUrl = typeof avatar_url === 'string' ? avatar_url.trim() || null : session.avatar_url ?? null;

    if (avatar_base64) {
      const cleanBase64 = avatar_base64.replace(/^data:image\/\w+;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');
      const ext = (avatar_file_name?.split('.').pop() || 'jpg').toLowerCase();
      const storagePath = `avatars/${session.steam_id}-${Date.now()}.${ext}`;
      const { error: uploadError } = await sb.storage
        .from('race-media')
        .upload(storagePath, buffer, {
          contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`,
          upsert: true,
        });
      if (uploadError) {
        res.status(400).json({ error: `Erreur upload avatar: ${uploadError.message}` });
        return;
      }
      const { data: pub } = sb.storage.from('race-media').getPublicUrl(storagePath);
      finalAvatarUrl = pub.publicUrl;
    }

    const nextSteamName = typeof steam_name === 'string' && steam_name.trim()
      ? steam_name.trim()
      : session.steam_name;

    const upsertData: Record<string, unknown> = {
      steam_id: session.steam_id,
      steam_name: nextSteamName,
      avatar_url: finalAvatarUrl,
      favorite_car_id: favorite_car_id || null,
      updated_at: new Date().toISOString(),
    };

    if (typeof full_name === 'string') upsertData.full_name = full_name.trim() || null;
    if (car_number !== undefined) upsertData.car_number = car_number === null ? null : Number(car_number);
    if (typeof sim_rig === 'string') upsertData.sim_rig = sim_rig.trim() || null;
    if (typeof bio === 'string') upsertData.bio = bio.trim() || null;

    const { data, error } = await sb
      .from('drivers')
      .upsert(upsertData, { onConflict: 'steam_id' })
      .select('*, favorite_car:cars(*)')
      .single();

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    setSessionCookie(res, {
      ...session,
      steam_name: nextSteamName,
      avatar_url: finalAvatarUrl,
    });

    broadcastEvent('profile:updated', {
      steam_id: session.steam_id,
      steam_name: nextSteamName,
    });

    res.json({ driver: data });
  });

  // Founder: Create a Friday race
  app.post('/api/founder/races', requireAuth, async (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    if (session.role !== 'founder') {
      res.status(403).json({ error: 'Accès réservé au fondateur.' });
      return;
    }
    if (!hasWriteSupabase()) {
      res.status(503).json({
        error: 'Clé SUPABASE_SERVICE_ROLE_KEY non configurée sur le serveur.',
      });
      return;
    }

    const { title, track_name, race_date, car_class, session_format, status, notes } = req.body as {
      title?: string;
      track_name?: string;
      race_date?: string;
      car_class?: string;
      session_format?: string;
      status?: 'upcoming' | 'completed' | 'cancelled';
      notes?: string;
    };

    if (!title?.trim() || !track_name?.trim() || !race_date) {
      res.status(400).json({ error: 'Titre, circuit et date requis.' });
      return;
    }

    const sb = getSupabaseAdmin()!;
    const { data, error } = await sb
      .from('races')
      .insert({
        title: title.trim(),
        track_name: track_name.trim(),
        race_date,
        car_class: (car_class || 'GT3').trim(),
        session_format: (session_format || 'Essais · Qualifs · Course').trim(),
        status: status || 'upcoming',
        notes: notes?.trim() || null,
        created_by_steam_id: session.steam_id,
      })
      .select('*')
      .single();

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    broadcastEvent('race:created', {
      id: data.id,
      title: data.title,
      track_name: data.track_name,
      race_date: data.race_date,
    });
    res.json({ race: data });
  });

  // Founder: Add race media / photo (URL or base64 uploaded to Supabase Storage bucket 'race-media')
  app.post('/api/founder/media', requireAuth, async (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    if (session.role !== 'founder') {
      res.status(403).json({ error: 'Accès réservé au fondateur.' });
      return;
    }
    if (!hasWriteSupabase()) {
      res.status(503).json({
        error: 'Clé SUPABASE_SERVICE_ROLE_KEY non configurée sur le serveur.',
      });
      return;
    }

    const { race_id, title, caption, image_url, image_base64, file_name, content_type } = req.body as {
      race_id?: string | null;
      title?: string;
      caption?: string;
      image_url?: string;
      image_base64?: string;
      file_name?: string;
      content_type?: string;
    };

    if (!title?.trim()) {
      res.status(400).json({ error: 'Le titre du média est requis.' });
      return;
    }

    const sb = getSupabaseAdmin()!;
    let finalUrl = (image_url || '').trim();
    let storagePath: string | null = null;

    if (image_base64) {
      const cleanBase64 = image_base64.replace(/^data:image\/\w+;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');
      const ext = (file_name?.split('.').pop() || 'jpg').toLowerCase();
      storagePath = `races/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      const { error: uploadError } = await sb.storage
        .from('race-media')
        .upload(storagePath, buffer, {
          contentType: content_type || 'image/jpeg',
          upsert: false,
        });

      if (uploadError) {
        res.status(400).json({ error: `Erreur upload Storage: ${uploadError.message}` });
        return;
      }

      const { data: pub } = sb.storage.from('race-media').getPublicUrl(storagePath);
      finalUrl = pub.publicUrl;
    }

    if (!finalUrl) {
      res.status(400).json({ error: 'Fournissez une image ou une URL d’image valide.' });
      return;
    }

    const { data, error } = await sb
      .from('race_media')
      .insert({
        race_id: race_id || null,
        title: title.trim(),
        caption: caption?.trim() || null,
        image_url: finalUrl,
        storage_path: storagePath,
        uploaded_by_steam_id: session.steam_id,
      })
      .select('*, race:races(id,title,track_name,race_date)')
      .single();

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.json({ media: data });
  });

  // Founder: Inspect old Supabase database (twjpjzalyvbsdpbzhqln) tables & columns
  app.get('/api/founder/legacy/inspect', requireAuth, async (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    if (session.role !== 'founder') {
      res.status(403).json({ error: 'Accès réservé au fondateur.' });
      return;
    }
    if (!OLD_SUPABASE_URL || !OLD_SUPABASE_SERVICE_KEY) {
      res.status(503).json({ error: 'Clé OLD_SUPABASE_SERVICE_ROLE_KEY non configurée sur le serveur.' });
      return;
    }

    try {
      const inspectHeaders: Record<string, string> = {
        apikey: OLD_SUPABASE_SERVICE_KEY,
      };
      if (OLD_SUPABASE_SERVICE_KEY.split('.').length === 3) {
        inspectHeaders.Authorization = `Bearer ${OLD_SUPABASE_SERVICE_KEY}`;
      }
      const openApiResp = await fetch(`${OLD_SUPABASE_URL}/rest/v1/`, {
        headers: inspectHeaders,
      });
      const oldDb = createClient(OLD_SUPABASE_URL, OLD_SUPABASE_SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      let tableNames: string[] = [];
      if (openApiResp.ok) {
        const spec = (await openApiResp.json()) as { paths?: Record<string, unknown> };
        tableNames = Object.keys(spec.paths || {})
          .filter((p) => p !== '/' && !p.startsWith('/rpc/'))
          .map((p) => p.replace(/^\//, ''));
      } else {
        tableNames = ['cars', 'voitures', 'vehicles', 'drivers', 'pilotes', 'profiles', 'races', 'race_results', 'results'];
      }

      const tables: Array<{ name: string; count: number; columns: string[] }> = [];
      for (const name of tableNames) {
        const { data, count, error } = await oldDb
          .from(name)
          .select('*', { count: 'exact' })
          .limit(1);
        if (!error) {
          tables.push({
            name,
            count: count ?? (data ? data.length : 0),
            columns: data && data[0] ? Object.keys(data[0]) : [],
          });
        }
      }

      const [accCarsRes, rolesRes, teamsRes] = await Promise.all([
        oldDb.from('atx_acc_cars').select('*'),
        oldDb.from('driver_roles').select('role'),
        oldDb.from('drivers').select('team_name, is_profile_public'),
      ]);

      const roleCounts: Record<string, number> = {};
      for (const r of (rolesRes.data || []) as Array<{ role?: string }>) {
        const key = r.role || 'unknown';
        roleCounts[key] = (roleCounts[key] || 0) + 1;
      }

      const teamCounts: Record<string, number> = {};
      for (const d of (teamsRes.data || []) as Array<{ team_name?: string | null }>) {
        const key = (d.team_name || '').trim() || '(sans équipe)';
        teamCounts[key] = (teamCounts[key] || 0) + 1;
      }

      res.json({
        oldUrl: OLD_SUPABASE_URL,
        tables,
        accCars: accCarsRes.data || [],
        roleCounts,
        teamCounts,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erreur lors de l’inspection de l’ancienne base.',
      });
    }
  });

  // Founder: Migrate ACC cars and driver profiles from old Supabase to new Supabase
  app.post('/api/founder/legacy/migrate', requireAuth, async (req, res) => {
    const session = (req as Request & { session?: SessionPayload }).session!;
    if (session.role !== 'founder') {
      res.status(403).json({ error: 'Accès réservé au fondateur.' });
      return;
    }
    if (!OLD_SUPABASE_URL || !OLD_SUPABASE_SERVICE_KEY) {
      res.status(503).json({ error: 'Clé OLD_SUPABASE_SERVICE_ROLE_KEY non configurée sur le serveur.' });
      return;
    }
    if (!hasWriteSupabase()) {
      res.status(503).json({ error: 'Clé SUPABASE_SERVICE_ROLE_KEY non configurée sur le serveur.' });
      return;
    }

    try {
      const oldDb = createClient(OLD_SUPABASE_URL, OLD_SUPABASE_SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const newDb = getSupabaseAdmin()!;

      // Verify new tables exist first
      const { error: schemaCheckErr } = await newDb.from('cars').select('id').limit(1);
      if (schemaCheckErr) {
        res.status(400).json({
          error: formatSupabaseError(schemaCheckErr.message) || schemaCheckErr.message,
        });
        return;
      }

      const findLegacyTable = async (candidates: string[]) => {
        for (const name of candidates) {
          const { data, error } = await oldDb.from(name).select('*');
          if (!error && data) {
            return { tableName: name, rows: data as Array<Record<string, unknown>> };
          }
        }
        return null;
      };

      const carSource = await findLegacyTable([
        'atx_acc_cars',
        'cars',
        'voitures',
        'vehicles',
        'acc_cars',
        'car_models',
      ]);
      const driverSource = await findLegacyTable([
        'drivers',
        'pilotes',
        'profiles',
        'users',
        'members',
      ]);

      const extractManufacturer = (carName: string): string => {
        if (/^mercedes/i.test(carName)) return 'Mercedes-AMG';
        if (/^aston martin/i.test(carName)) return 'Aston Martin';
        const firstWord = carName.split(/\s+/)[0] || '';
        return firstWord;
      };

      const carIdMap = new Map<string, string>();
      const carNameMap = new Map<string, string>();
      let carsImported = 0;
      let driversImported = 0;
      const warnings: string[] = [];

      if (carSource) {
        const carPayloads: Array<{
          legacy_id: string;
          name: string;
          manufacturer: string;
          category: string;
          livery_name: string | null;
          image_url: string | null;
        }> = [];

        for (const row of carSource.rows) {
          const rawName = String(
            row.name ?? row.model ?? row.car_name ?? row.nom ?? row.title ?? ''
          ).trim();
          const legacyId = String(row.car_model_id ?? row.id ?? row.car_id ?? rawName).trim();
          if (!legacyId || !rawName) continue;

          carPayloads.push({
            legacy_id: legacyId,
            name: rawName,
            manufacturer:
              String(row.manufacturer ?? row.brand ?? row.marque ?? '').trim() ||
              extractManufacturer(rawName),
            category: String(row.category ?? row.class ?? row.categorie ?? 'GT3').trim(),
            livery_name:
              row.livery_name ?? row.livery ?? row.livree
                ? String(row.livery_name ?? row.livery ?? row.livree)
                : null,
            image_url:
              row.image_url ?? row.image ?? row.photo_url
                ? String(row.image_url ?? row.image ?? row.photo_url)
                : null,
          });
        }

        if (carPayloads.length > 0) {
          const { data: upsertedCars, error: carUpsertErr } = await newDb
            .from('cars')
            .upsert(carPayloads, { onConflict: 'legacy_id' })
            .select('id, legacy_id, name');

          if (carUpsertErr) {
            warnings.push(`Voitures: ${carUpsertErr.message}`);
          } else {
            for (const c of upsertedCars || []) {
              carsImported += 1;
              if (c.legacy_id) carIdMap.set(String(c.legacy_id), c.id);
              if (c.name) carNameMap.set(c.name.toLowerCase(), c.id);
            }
          }
        }
      } else {
        warnings.push('Aucune table de voitures trouvée dans l’ancienne base.');
      }

      const founderSet = await ensureFounderIdsResolved();
      if (driverSource) {
        const [identitiesRes, prefsRes, rolesRes] = await Promise.all([
          oldDb.from('driver_identities').select('*'),
          oldDb.from('driver_profile_preferences').select('*'),
          oldDb.from('driver_roles').select('*'),
        ]);

        const identityByDriverId = new Map<string, Record<string, unknown>>();
        for (const idRow of (identitiesRes.data || []) as Array<Record<string, unknown>>) {
          if (idRow.driver_id) identityByDriverId.set(String(idRow.driver_id), idRow);
        }

        const prefByDriverId = new Map<string, Record<string, unknown>>();
        for (const prefRow of (prefsRes.data || []) as Array<Record<string, unknown>>) {
          if (prefRow.driver_id) prefByDriverId.set(String(prefRow.driver_id), prefRow);
        }

        const roleByDriverId = new Map<string, string>();
        for (const rRow of (rolesRes.data || []) as Array<Record<string, unknown>>) {
          if (rRow.driver_id && rRow.role) {
            roleByDriverId.set(String(rRow.driver_id), String(rRow.role));
          }
        }

        const driverPayloadsBySteamId = new Map<string, Record<string, unknown>>();
        let skippedNoSteam = 0;

        for (const row of driverSource.rows) {
          const driverUuid = row.id ? String(row.id) : '';
          const identity = driverUuid ? identityByDriverId.get(driverUuid) : undefined;
          const pref = driverUuid ? prefByDriverId.get(driverUuid) : undefined;
          const legacyRole = driverUuid ? roleByDriverId.get(driverUuid) : undefined;

          const steamId = String(
            row.steam_id ??
              row.steamid ??
              row.steamId ??
              row.steam_id_64 ??
              identity?.steam_id64 ??
              ''
          ).trim();

          if (!steamId || !/^7656119\d{10}$/.test(steamId)) {
            skippedNoSteam += 1;
            continue;
          }

          const rawFavCar =
            row.favorite_car_id ??
            row.car_id ??
            row.voiture_id ??
            row.favorite_car ??
            pref?.preferred_gt3;
          let mappedCarId: string | null = null;
          if (rawFavCar !== null && rawFavCar !== undefined) {
            const key = String(rawFavCar).trim();
            mappedCarId =
              carIdMap.get(key) ??
              carNameMap.get(key.toLowerCase()) ??
              Array.from(carNameMap.entries()).find(([name]) =>
                name.includes(key.toLowerCase()) || key.toLowerCase().includes(name)
              )?.[1] ??
              null;
          }

          const isFounderRow =
            row.role === 'founder' ||
            row.is_founder === true ||
            row.is_admin === true ||
            legacyRole === 'admin' ||
            legacyRole === 'founder' ||
            founderSet.has(steamId);

          const rawCarNumber = row.car_number ?? row.number ?? row.numero ?? row.race_number;
          const parsedCarNumber =
            rawCarNumber !== null &&
            rawCarNumber !== undefined &&
            rawCarNumber !== '' &&
            !Number.isNaN(Number(rawCarNumber))
              ? Number(rawCarNumber)
              : null;

          const accFullName =
            pref?.acc_first_name || pref?.acc_last_name
              ? `${String(pref?.acc_first_name || '').trim()} ${String(pref?.acc_last_name || '').trim()}`.trim()
              : null;

          const steamName = String(
            row.custom_display_name ??
              row.steam_name ??
              row.display_name ??
              pref?.nickname ??
              identity?.steam_persona_name ??
              row.nickname ??
              row.pseudo ??
              row.username ??
              `Pilote ${steamId.slice(-4)}`
          ).trim();

          const avatarUrl =
            row.custom_avatar_url ??
            row.avatar_url ??
            identity?.steam_avatar_url ??
            row.avatar ??
            row.photo_url;

          const bioText = row.bio_fr ?? row.bio_en ?? row.bio ?? row.description;

          driverPayloadsBySteamId.set(steamId, {
            legacy_id: driverUuid || steamId,
            steam_id: steamId,
            steam_name: steamName || `Pilote ${steamId.slice(-4)}`,
            full_name:
              row.full_name ?? row.name ?? row.nom ?? accFullName
                ? String(row.full_name ?? row.name ?? row.nom ?? accFullName)
                : null,
            avatar_url: avatarUrl ? String(avatarUrl) : null,
            role: isFounderRow ? 'founder' : 'driver',
            car_number: parsedCarNumber,
            favorite_car_id: mappedCarId,
            country:
              row.country_code ?? row.country ?? row.pays
                ? String(row.country_code ?? row.country ?? row.pays)
                : null,
            sim_rig: row.sim_rig ?? row.rig ? String(row.sim_rig ?? row.rig) : null,
            bio: bioText ? String(bioText) : null,
            is_active: row.is_active === undefined ? true : Boolean(row.is_active),
          });
        }

        const driverPayloads = Array.from(driverPayloadsBySteamId.values());
        const chunkSize = 50;
        for (let i = 0; i < driverPayloads.length; i += chunkSize) {
          const chunk = driverPayloads.slice(i, i + chunkSize);
          const { error } = await newDb
            .from('drivers')
            .upsert(chunk, { onConflict: 'steam_id' });
          if (error) {
            warnings.push(`Lot pilotes ${i + 1}: ${error.message}`);
          } else {
            driversImported += chunk.length;
          }
        }

        if (skippedNoSteam > 0) {
          warnings.push(`${skippedNoSteam} profil(s) sans SteamID64 ignoré(s)`);
        }
      } else {
        warnings.push('Aucune table de pilotes trouvée dans l’ancienne base.');
      }

      res.json({
        ok: true,
        carTable: carSource?.tableName ?? null,
        driverTable: driverSource?.tableName ?? null,
        carsImported,
        driversImported,
        warnings,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erreur lors de la migration Supabase.',
      });
    }
  });

  // Vite or static serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Twenty-One Racing Team server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
