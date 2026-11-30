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

function formatSupabaseError(message?: string | null): string | null {
  if (!message) return null;
  if (/<(!doctype|html|head|body)/i.test(message)) {
    return 'URL API Supabase invalide (réponse HTML reçue au lieu de JSON). Vérifiez que SUPABASE_URL est bien https://jquqmsikvsdymsoglmed.supabase.co.';
  }
  if (/could not find the table/i.test(message)) {
    return 'Les tables de la nouvelle base Supabase ne sont pas encore créées. Exécutez supabase/schema.sql dans le SQL Editor de jquqmsikvsdymsoglmed.';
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
const FOUNDER_STEAM_ID = (process.env.FOUNDER_STEAM_ID || '').trim();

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
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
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
  const isEnvFounder = Boolean(FOUNDER_STEAM_ID && steamId === FOUNDER_STEAM_ID);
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

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const cookies = parseCookies(req);
  const session = verifySessionToken(cookies[COOKIE_NAME]);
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

  app.get('/api/config-status', (_req, res) => {
    res.json({
      supabaseUrl: SUPABASE_URL,
      supabaseConfigured: Boolean(SUPABASE_URL && (SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY)),
      oldSupabaseConfigured: Boolean(OLD_SUPABASE_URL && OLD_SUPABASE_SERVICE_KEY),
      steamAuthMode: STEAM_API_KEY ? 'openid_live' : 'openid_no_key',
      founderSteamIdConfigured: Boolean(FOUNDER_STEAM_ID),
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
      const targetOrigin = getBaseUrl(req);

      res.send(`
        <html>
          <body style="background:#07070A;color:#F8FAFC;font-family:sans-serif;padding:24px;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'STEAM_AUTH_SUCCESS', token: ${JSON.stringify(signedToken)} }, ${JSON.stringify(targetOrigin)});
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
    setSessionCookie(res, refreshedPayload);
    res.json({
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

    setSessionCookie(res, sessionPayload);
    res.json({
      session: {
        ...sessionPayload,
        driver: resolved.driver,
      },
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    const cookies = parseCookies(req);
    const session = verifySessionToken(cookies[COOKIE_NAME]);
    if (!session) {
      res.json({ session: null });
      return;
    }
    const resolved = await resolveDriverAndRole(session.steam_id, session.steam_name, session.avatar_url);
    res.json({
      session: {
        steam_id: session.steam_id,
        steam_name: resolved.steam_name,
        avatar_url: resolved.avatar_url,
        role: session.role === 'founder' ? 'founder' : resolved.role,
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
