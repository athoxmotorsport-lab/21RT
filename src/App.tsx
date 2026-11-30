import { Component, type ErrorInfo, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { FounderConsole } from './components/FounderConsole';
import { MediaView } from './components/MediaView';
import { MessagesView } from './components/MessagesView';
import { PortalHeader, type PortalTab } from './components/PortalHeader';
import { RacingView } from './components/RacingView';
import { StandingsView } from './components/StandingsView';
import { SteamAuthGate } from './components/SteamAuthGate';
import { TeamView } from './components/TeamView';
import { ToastContainer } from './components/ToastContainer';
import type { AuthSession, ConfigStatus, DriverMessage, PortalData, ToastItem } from './types/racing';
import {
  fetchPortalOverviewDirectSupabase,
  getAuthToken,
  getStoredStaticSession,
  resolveStaticSteamSession,
  safeFetchJson,
  saveAuthToken,
  saveStoredStaticSession,
} from './utils/api';

const EMPTY_PORTAL_DATA: PortalData = {
  drivers: [],
  cars: [],
  races: [],
  results: [],
  media: [],
  messages: [],
  supabaseConnected: false,
  supabaseError: null,
};

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class PortalErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return { hasError: true, message: err.message || 'Erreur inattendue' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Portal runtime error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#07070A] p-6 text-white">
          <div className="max-w-lg rounded-lg border border-[#FF6A00]/40 bg-[#0E0F13] p-6 space-y-3">
            <h1 className="font-display text-2xl font-bold uppercase text-[#FF6A00]">
              Erreur de chargement du portail
            </h1>
            <p className="text-sm text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded bg-[#9EE600] px-4 py-2 text-xs font-bold uppercase text-[#07070A]"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function PortalApp() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [configStatus, setConfigStatus] = useState<ConfigStatus | null>(null);
  const [portalData, setPortalData] = useState<PortalData>(EMPTY_PORTAL_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [activeTab, setActiveTab] = useState<PortalTab>('team');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const activeTabRef = useRef<PortalTab>(activeTab);
  activeTabRef.current = activeTab;

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (title: string, description?: string, variant: ToastItem['variant'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title, description, variant }, ...prev].slice(0, 4));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshAuthAndData = useCallback(
    async (steamIdOverride?: string) => {
      setLoadingData(true);
      try {
        const [meRes, dataRes] = await Promise.all([
          safeFetchJson<{ session: AuthSession | null }>('/api/auth/me'),
          safeFetchJson<PortalData>('/api/portal/overview'),
        ]);

        if (meRes.ok && meRes.data?.session) {
          setSession(meRes.data.session);
        }

        if (dataRes.ok && dataRes.data) {
          setPortalData(dataRes.data);
        } else if (dataRes.status === 404 || dataRes.status === 0) {
          const direct = await fetchPortalOverviewDirectSupabase(steamIdOverride);
          setPortalData(direct);
        }
      } finally {
        setLoadingData(false);
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const openIdMode = searchParams.get('openid.mode');
        const openIdClaimed = searchParams.get('openid.claimed_id') || '';
        const steamToken = searchParams.get('steam_token');

        if (openIdMode === 'cancel') {
          if (window.opener) {
            window.opener.postMessage({ type: 'STEAM_AUTH_CANCELLED' }, window.location.origin);
            window.close();
            return;
          }
          window.history.replaceState({}, '', window.location.pathname + window.location.hash);
          if (mounted) addToast('Connexion Steam annulée', undefined, 'warning');
        } else if (openIdMode === 'id_res') {
          const idMatch = openIdClaimed.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
          if (idMatch) {
            const steamId = idMatch[1];
            if (window.opener) {
              window.opener.postMessage(
                { type: 'STEAM_OPENID_STATIC_SUCCESS', steamId },
                window.location.origin
              );
              window.close();
              return;
            }
            window.history.replaceState({}, '', window.location.pathname + window.location.hash);
            const staticSession = await resolveStaticSteamSession(steamId, 'steam_openid', 'driver');
            if (!mounted) return;
            setSession(staticSession);
            addToast('Connexion Steam réussie', `Bienvenue ${staticSession.steam_name}`, 'success');
            const direct = await fetchPortalOverviewDirectSupabase(staticSession.steam_id);
            if (mounted) setPortalData(direct);
            return;
          }
        } else if (steamToken) {
          window.history.replaceState({}, '', window.location.pathname + window.location.hash);
          const [exchangeRes, cfgRes] = await Promise.all([
            safeFetchJson<{ token?: string; session?: AuthSession }>(
              '/api/auth/steam/exchange',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: steamToken }),
              }
            ),
            safeFetchJson<ConfigStatus>('/api/config-status'),
          ]);
          if (mounted && cfgRes.ok && cfgRes.data) {
            setConfigStatus(cfgRes.data);
          }
          if (mounted && exchangeRes.ok && exchangeRes.data?.session) {
            saveAuthToken(exchangeRes.data.token || steamToken);
            setSession(exchangeRes.data.session);
            addToast(
              'Connexion Steam réussie',
              `Bienvenue ${exchangeRes.data.session.steam_name}`,
              'success'
            );
            const dataRes = await safeFetchJson<PortalData>('/api/portal/overview');
            if (mounted && dataRes.ok && dataRes.data) {
              setPortalData(dataRes.data);
            }
            return;
          }
        }

        const [meRes, cfgRes] = await Promise.all([
          safeFetchJson<{ token?: string; session: AuthSession | null }>('/api/auth/me'),
          safeFetchJson<ConfigStatus>('/api/config-status'),
        ]);
        if (!mounted) return;
        if (cfgRes.ok && cfgRes.data) {
          setConfigStatus(cfgRes.data);
        }

        if (meRes.ok && meRes.data?.session) {
          if (meRes.data.token) saveAuthToken(meRes.data.token);
          setSession(meRes.data.session);
          const dataRes = await safeFetchJson<PortalData>('/api/portal/overview');
          if (mounted && dataRes.ok && dataRes.data) {
            setPortalData(dataRes.data);
          }
        } else if (meRes.status === 404 || meRes.status === 0) {
          const staticSession = getStoredStaticSession();
          if (staticSession && mounted) {
            setSession(staticSession);
            const direct = await fetchPortalOverviewDirectSupabase(staticSession.steam_id);
            if (mounted) setPortalData(direct);
          }
        }
      } finally {
        if (mounted) setCheckingAuth(false);
      }
    }
    bootstrap();
    return () => {
      mounted = false;
    };
  }, [addToast]);

  // Subscribe to Server-Sent Events when backend is available
  useEffect(() => {
    if (!session || session.auth_method === undefined) return;
    let source: EventSource | null = null;
    try {
      const apiToken = getAuthToken();
      const eventsUrl = apiToken
        ? `/api/events?token=${encodeURIComponent(apiToken)}`
        : '/api/events';
      source = new EventSource(eventsUrl);

      source.addEventListener('race:created', (e) => {
        try {
          const payload = JSON.parse((e as MessageEvent).data) as {
            title?: string;
            track_name?: string;
          };
          addToast(
            'Nouvelle course ajoutée',
            payload.title ? `${payload.title} · ${payload.track_name || ''}` : undefined,
            'info'
          );
          void refreshAuthAndData(session.steam_id);
        } catch {
          // Ignore malformed event
        }
      });

      source.addEventListener('profile:updated', (e) => {
        try {
          const payload = JSON.parse((e as MessageEvent).data) as {
            steam_id?: string;
            steam_name?: string;
          };
          if (payload.steam_id && payload.steam_id !== session.steam_id) {
            addToast(
              'Profil pilote mis à jour',
              payload.steam_name ? `${payload.steam_name} a actualisé son profil.` : undefined,
              'info'
            );
            void refreshAuthAndData(session.steam_id);
          }
        } catch {
          // Ignore malformed event
        }
      });

      source.addEventListener('message:created', (e) => {
        try {
          const msg = JSON.parse((e as MessageEvent).data) as DriverMessage;
          setPortalData((prev) => {
            if (prev.messages.some((m) => m.id === msg.id)) return prev;
            return { ...prev, messages: [...prev.messages, msg] };
          });
          if (msg.sender_steam_id !== session.steam_id && activeTabRef.current !== 'messages') {
            const senderName = msg.sender?.steam_name || `Pilote ${msg.sender_steam_id.slice(-4)}`;
            addToast(
              msg.recipient_steam_id ? `Message privé de ${senderName}` : `Paddock · ${senderName}`,
              msg.content,
              'info'
            );
          }
        } catch {
          // Ignore malformed event
        }
      });

      source.onerror = () => {
        // Close cleanly if backend SSE is unavailable (e.g., static GitHub Pages)
        if (source && source.readyState === EventSource.CLOSED) {
          source.close();
        }
      };
    } catch {
      // Ignore if EventSource unavailable
    }

    return () => {
      source?.close();
    };
  }, [session, addToast, refreshAuthAndData]);

  const handleSendMessage = useCallback(
    async (recipientSteamId: string | null, content: string): Promise<boolean> => {
      if (!session) return false;
      const res = await safeFetchJson<{ message?: DriverMessage; error?: string }>('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_steam_id: recipientSteamId,
          content,
        }),
      });

      if (res.ok && res.data?.message) {
        const created = res.data.message;
        setPortalData((prev) => {
          if (prev.messages.some((m) => m.id === created.id)) return prev;
          return { ...prev, messages: [...prev.messages, created] };
        });
        return true;
      }

      addToast(
        'Envoi impossible',
        res.data?.error || 'Le serveur de messagerie est indisponible en mode statique.',
        'warning'
      );
      return false;
    },
    [session, addToast]
  );

  const handleAuthenticated = useCallback(
    async (newSession: AuthSession) => {
      setSession(newSession);
      setActiveTab('team');
      addToast('Connexion Steam réussie', `Bienvenue ${newSession.steam_name}`, 'success');
      await refreshAuthAndData(newSession.steam_id);
    },
    [addToast, refreshAuthAndData]
  );

  const handleLogout = useCallback(async () => {
    await safeFetchJson('/api/auth/logout', { method: 'POST' });
    saveAuthToken(null);
    saveStoredStaticSession(null);
    setSession(null);
    setPortalData(EMPTY_PORTAL_DATA);
    setActiveTab('team');
  }, []);

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07070A] text-slate-400">
        <div className="flex items-center gap-3 text-sm font-medium">
          <img
            src="./assets/aistudio/logo_21RT_2b9235f6.jpg"
            alt="Twenty-One Racing Team"
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded object-contain bg-black"
          />
          <span>Initialisation du portail Twenty-One Racing Team...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {!session ? (
        <SteamAuthGate configStatus={configStatus} onAuthenticated={handleAuthenticated} />
      ) : (
        <div className="min-h-screen bg-[#07070A] text-[#F8FAFC] flex flex-col">
          <PortalHeader
            session={session}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            onLogout={handleLogout}
          />

          <main className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-10">
            {portalData.supabaseError && (
              <div className="mb-8 rounded-lg border border-[#FF6A00]/40 bg-[#FF6A00]/10 px-4 py-3 text-xs text-orange-200">
                Erreur Supabase : {portalData.supabaseError}
              </div>
            )}

            {loadingData && portalData.drivers.length === 0 && portalData.races.length === 0 ? (
              <div className="space-y-4">
                <div className="h-10 w-64 animate-pulse rounded bg-[#14161D]" />
                <div className="h-56 w-full animate-pulse rounded-lg bg-[#0E0F13]" />
              </div>
            ) : (
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'team' && (
                  <TeamView
                    session={session}
                    drivers={portalData.drivers}
                    cars={portalData.cars}
                    supabaseConnected={portalData.supabaseConnected}
                    onProfileSaved={() => refreshAuthAndData(session.steam_id)}
                    onNotify={addToast}
                  />
                )}

                {activeTab === 'racing' && (
                  <RacingView races={portalData.races} results={portalData.results} />
                )}

                {activeTab === 'standings' && (
                  <StandingsView
                    drivers={portalData.drivers}
                    cars={portalData.cars}
                    races={portalData.races}
                    results={portalData.results}
                  />
                )}

                {activeTab === 'media' && (
                  <MediaView media={portalData.media} races={portalData.races} />
                )}

                {activeTab === 'messages' && (
                  <MessagesView
                    session={session}
                    drivers={portalData.drivers}
                    messages={portalData.messages}
                    onSendMessage={handleSendMessage}
                  />
                )}

                {activeTab === 'founder' && session.role === 'founder' && (
                  <FounderConsole
                    races={portalData.races}
                    configStatus={configStatus}
                    supabaseConnected={portalData.supabaseConnected}
                    onDataCreated={() => refreshAuthAndData(session.steam_id)}
                    onNotify={addToast}
                  />
                )}
              </motion.div>
            )}
          </main>

          <footer className="border-t border-white/10 py-5">
            <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
              <span>Twenty-One Racing Team — Portail Pilote</span>
              <span>
                Base Supabase :{' '}
                <span className="font-mono text-slate-400">
                  {configStatus?.supabaseUrl || 'https://jquqmsikvsdymsoglmed.supabase.co'}
                </span>
              </span>
            </div>
          </footer>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <PortalErrorBoundary>
      <PortalApp />
    </PortalErrorBoundary>
  );
}
