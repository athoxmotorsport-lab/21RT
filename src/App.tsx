import { Component, type ErrorInfo, type ReactNode, useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { FounderConsole } from './components/FounderConsole';
import { MediaView } from './components/MediaView';
import { PortalHeader, type PortalTab } from './components/PortalHeader';
import { RacingView } from './components/RacingView';
import { StandingsView } from './components/StandingsView';
import { SteamAuthGate } from './components/SteamAuthGate';
import { TeamView } from './components/TeamView';
import type { AuthSession, ConfigStatus, PortalData } from './types/racing';
import {
  fetchPortalOverviewDirectSupabase,
  getStoredStaticSession,
  safeFetchJson,
  saveStoredStaticSession,
} from './utils/api';

const EMPTY_PORTAL_DATA: PortalData = {
  drivers: [],
  cars: [],
  races: [],
  results: [],
  media: [],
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

  const refreshAuthAndData = useCallback(async () => {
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
        const direct = await fetchPortalOverviewDirectSupabase();
        setPortalData(direct);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        const [meRes, cfgRes] = await Promise.all([
          safeFetchJson<{ session: AuthSession | null }>('/api/auth/me'),
          safeFetchJson<ConfigStatus>('/api/config-status'),
        ]);
        if (!mounted) return;
        if (cfgRes.ok && cfgRes.data) {
          setConfigStatus(cfgRes.data);
        }

        if (meRes.ok && meRes.data?.session) {
          setSession(meRes.data.session);
          const dataRes = await safeFetchJson<PortalData>('/api/portal/overview');
          if (mounted && dataRes.ok && dataRes.data) {
            setPortalData(dataRes.data);
          }
        } else if (meRes.status === 404 || meRes.status === 0) {
          // Static hosting mode (e.g., GitHub Pages)
          const staticSession = getStoredStaticSession();
          if (staticSession && mounted) {
            setSession(staticSession);
            const direct = await fetchPortalOverviewDirectSupabase();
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
  }, []);

  const handleAuthenticated = useCallback(
    async (newSession: AuthSession) => {
      setSession(newSession);
      setActiveTab('team');
      await refreshAuthAndData();
    },
    [refreshAuthAndData]
  );

  const handleLogout = useCallback(async () => {
    await safeFetchJson('/api/auth/logout', { method: 'POST' });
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

  if (!session) {
    return (
      <SteamAuthGate configStatus={configStatus} onAuthenticated={handleAuthenticated} />
    );
  }

  return (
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
                onProfileSaved={refreshAuthAndData}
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

            {activeTab === 'founder' && session.role === 'founder' && (
              <FounderConsole
                races={portalData.races}
                configStatus={configStatus}
                supabaseConnected={portalData.supabaseConnected}
                onDataCreated={refreshAuthAndData}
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
  );
}

export default function App() {
  return (
    <PortalErrorBoundary>
      <PortalApp />
    </PortalErrorBoundary>
  );
}
