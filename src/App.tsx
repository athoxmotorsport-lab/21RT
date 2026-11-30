import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { FounderConsole } from './components/FounderConsole';
import { MediaView } from './components/MediaView';
import { PortalHeader, type PortalTab } from './components/PortalHeader';
import { RacingView } from './components/RacingView';
import { StandingsView } from './components/StandingsView';
import { SteamAuthGate } from './components/SteamAuthGate';
import { TeamView } from './components/TeamView';
import type { AuthSession, ConfigStatus, PortalData } from './types/racing';

const EMPTY_PORTAL_DATA: PortalData = {
  drivers: [],
  cars: [],
  races: [],
  results: [],
  media: [],
  supabaseConnected: false,
  supabaseError: null,
};

export default function App() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [configStatus, setConfigStatus] = useState<ConfigStatus | null>(null);
  const [portalData, setPortalData] = useState<PortalData>(EMPTY_PORTAL_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [activeTab, setActiveTab] = useState<PortalTab>('team');

  const refreshAuthAndData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [meResp, dataResp] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/portal/overview'),
      ]);
      if (meResp.ok) {
        const { session: refreshedSession } = (await meResp.json()) as {
          session: AuthSession | null;
        };
        if (refreshedSession) setSession(refreshedSession);
      }
      if (dataResp.ok) {
        const json = (await dataResp.json()) as PortalData;
        setPortalData(json);
      }
    } catch {
      // Keep previous state on transient network error
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        const [meResp, cfgResp] = await Promise.all([
          fetch('/api/auth/me'),
          fetch('/api/config-status'),
        ]);
        if (!mounted) return;
        if (cfgResp.ok) {
          setConfigStatus((await cfgResp.json()) as ConfigStatus);
        }
        if (meResp.ok) {
          const { session: currentSession } = (await meResp.json()) as {
            session: AuthSession | null;
          };
          if (currentSession) {
            setSession(currentSession);
            const dataResp = await fetch('/api/portal/overview');
            if (mounted && dataResp.ok) {
              setPortalData((await dataResp.json()) as PortalData);
            }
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
    await fetch('/api/auth/logout', { method: 'POST' });
    setSession(null);
    setPortalData(EMPTY_PORTAL_DATA);
    setActiveTab('team');
  }, []);

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07070A] text-slate-400">
        <div className="flex items-center gap-3 text-sm font-medium">
          <img
            src="/assets/aistudio/logo_21RT_2b9235f6.jpg"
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
