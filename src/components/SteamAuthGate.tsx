import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { AuthSession, ConfigStatus } from '../types/racing';
import { resolveStaticSteamSession, safeFetchJson, saveAuthToken } from '../utils/api';
import { isValidSteamId64 } from '../utils/formatters';
import { PorscheShowcase } from './PorscheShowcase';

interface SteamAuthGateProps {
  configStatus: ConfigStatus | null;
  onAuthenticated: (session: AuthSession) => void;
}

export function SteamAuthGate({ configStatus, onAuthenticated }: SteamAuthGateProps) {
  const [loadingSteam, setLoadingSteam] = useState(false);
  const [showManualSteam, setShowManualSteam] = useState(false);
  const [steamIdInput, setSteamIdInput] = useState('');
  const [previewRole, setPreviewRole] = useState<'driver' | 'founder'>('founder');
  const [submittingManual, setSubmittingManual] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost') && origin !== window.location.origin) {
        return;
      }

      if (event.data?.type === 'STEAM_AUTH_SUCCESS') {
        setLoadingSteam(true);
        try {
          if (typeof event.data?.token === 'string' && event.data.token.length > 0) {
            const exchangeRes = await safeFetchJson<{ token?: string; session?: AuthSession; error?: string }>(
              '/api/auth/steam/exchange',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: event.data.token }),
              }
            );
            if (exchangeRes.ok && exchangeRes.data?.session) {
              saveAuthToken(exchangeRes.data.token || event.data.token);
              onAuthenticated(exchangeRes.data.session);
              return;
            }
          }

          const meRes = await safeFetchJson<{ token?: string; session: AuthSession | null }>('/api/auth/me');
          if (meRes.ok && meRes.data?.session) {
            if (meRes.data.token) saveAuthToken(meRes.data.token);
            onAuthenticated(meRes.data.session);
          } else {
            setErrorMsg('Session Steam introuvable après validation.');
          }
        } catch {
          setErrorMsg('Impossible de récupérer la session Steam.');
        } finally {
          setLoadingSteam(false);
        }
      } else if (event.data?.type === 'STEAM_OPENID_STATIC_SUCCESS' && isValidSteamId64(String(event.data?.steamId || ''))) {
        setLoadingSteam(true);
        try {
          const staticSession = await resolveStaticSteamSession(String(event.data.steamId), 'steam_openid', 'driver');
          onAuthenticated(staticSession);
        } finally {
          setLoadingSteam(false);
        }
      } else if (event.data?.type === 'STEAM_AUTH_CANCELLED') {
        setLoadingSteam(false);
        setErrorMsg('Authentification Steam annulée.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onAuthenticated]);

  const handleSteamOpenId = async () => {
    setErrorMsg(null);
    setLoadingSteam(true);
    try {
      const res = await safeFetchJson<{ url: string }>('/api/auth/steam/url');
      if (res.ok && res.data?.url) {
        const popup = window.open(res.data.url, 'steam_openid_login', 'width=820,height=720');
        if (!popup) {
          if (window.self === window.top) {
            window.location.assign(res.data.url);
            return;
          }
          setErrorMsg(
            'La fenêtre Steam a été bloquée par votre navigateur. Autorisez les pop-ups ou utilisez la connexion par SteamID64 ci-dessous.'
          );
          setShowManualSteam(true);
          setLoadingSteam(false);
        }
        return;
      }

      // Static hosting (GitHub Pages): redirect directly via Steam OpenID 2.0
      const returnTo = `${window.location.origin}${window.location.pathname}`;
      const params = new URLSearchParams({
        'openid.ns': 'http://specs.openid.net/auth/2.0',
        'openid.mode': 'checkid_setup',
        'openid.return_to': returnTo,
        'openid.realm': window.location.origin,
        'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
        'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
      });
      const steamUrl = `https://steamcommunity.com/openid/login?${params.toString()}`;

      if (window.self !== window.top) {
        const popup = window.open(steamUrl, 'steam_openid_login', 'width=820,height=720');
        if (!popup) {
          setErrorMsg('Autorisez les fenêtres pop-up pour vous connecter avec Steam.');
          setShowManualSteam(true);
          setLoadingSteam(false);
        }
        return;
      }

      window.location.assign(steamUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur Steam OpenID.');
      setLoadingSteam(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const extracted = steamIdInput.trim().match(/7656119\d{10}/)?.[0] || steamIdInput.trim();
    const cleaned = extracted;
    if (!isValidSteamId64(cleaned)) {
      setErrorMsg('Veuillez saisir un SteamID64 valide (17 chiffres commençant par 7656119).');
      return;
    }

    setSubmittingManual(true);
    try {
      const res = await safeFetchJson<{ token?: string; session?: AuthSession; error?: string }>(
        '/api/auth/steam/id-login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            steamId: cleaned,
            previewRole,
          }),
        }
      );

      if (res.data?.session && res.ok) {
        if (res.data.token) saveAuthToken(res.data.token);
        onAuthenticated(res.data.session);
        return;
      }

      // If running on static GitHub Pages (no backend /api/*), resolve from client Supabase or preview session
      if (res.status === 404 || res.status === 0 || !res.data) {
        const staticSession = await resolveStaticSteamSession(cleaned, 'steam_id_entry', previewRole);
        onAuthenticated(staticSession);
        return;
      }

      setErrorMsg(res.data?.error || 'Connexion impossible avec ce Steam ID.');
    } catch {
      setErrorMsg('Erreur réseau lors de la vérification du Steam ID.');
    } finally {
      setSubmittingManual(false);
    }
  };

  const isSetupPending = !configStatus?.supabaseConfigured && !configStatus?.founderSteamIdConfigured;

  return (
    <div className="min-h-screen bg-[#07070A] text-[#F8FAFC] flex flex-col">
      {/* Top minimal bar */}
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-8 px-6 py-4">
          <div className="flex items-center gap-3.5 whitespace-nowrap shrink-0">
            <img
              src="./assets/aistudio/logo_21RT_2b9235f6.jpg"
              alt="Logo Twenty-One Racing Team"
              referrerPolicy="no-referrer"
              className="h-11 w-11 rounded object-contain bg-black"
            />
            <span className="font-display text-2xl font-extrabold tracking-wider uppercase text-white">
              Twenty-One <span className="text-[#9EE600]">Racing Team</span>
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-6 text-xs font-medium tracking-wide text-slate-400">
            <span>Portail Team &amp; Racing</span>
            <span aria-hidden="true">/</span>
            <span>Accès restreint par Steam ID</span>
          </div>
        </div>
      </header>

      {/* Main Hero Split */}
      <main className="flex-1">
        <section className="mx-auto max-w-[1400px] px-6 pt-10 pb-14 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left column: Identity + Mandatory Steam Login */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 flex flex-col items-start"
            >
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#FF6A00]">
                <Lock className="h-3.5 w-3.5" />
                <span>Accès Pilote Obligatoire</span>
              </div>

              <h1
                className="font-display text-4xl sm:text-5xl lg:text-[3.75rem] font-extrabold uppercase tracking-tight leading-[0.98] text-white"
                style={{ textWrap: 'balance' }}
              >
                Twenty-One <span className="text-[#9EE600]">Racing Team</span>
              </h1>

              <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-slate-300">
                Portail officiel de l’écurie et de nos championnats organisés. Connectez votre
                compte Steam pour accéder au paddock des 18 pilotes, choisir votre voiture préférée
                et consulter les classements et résultats.
              </p>

              {/* Auth Box */}
              <div className="mt-8 w-full max-w-md rounded-lg border border-white/12 bg-[#0E0F13] p-6">
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                      Connexion Steam ID
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Vérification requise pour entrer sur le portail
                    </p>
                  </div>
                  <img
                    src="./assets/aistudio/logo_21RT_2b9235f6.jpg"
                    alt="21RT"
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded object-contain bg-black"
                  />
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 rounded border border-[#FF6A00]/50 bg-[#FF6A00]/10 px-3.5 py-2.5 text-xs leading-relaxed text-orange-200"
                  >
                    {errorMsg}
                  </div>
                )}

                <div className="mt-5 space-y-3">
                  <button
                    type="button"
                    onClick={handleSteamOpenId}
                    disabled={loadingSteam}
                    className="flex w-full items-center justify-between rounded bg-[#9EE600] px-5 py-3.5 text-sm font-bold text-[#07070A] transition-colors hover:bg-[#B4FF1A] disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9EE600] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0E0F13]"
                  >
                    <span className="flex items-center gap-2.5">
                      <KeyRound className="h-4 w-4" />
                      <span>
                        {loadingSteam ? 'Connexion Steam en cours...' : 'Se connecter avec Steam'}
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowManualSteam((prev) => !prev);
                      setErrorMsg(null);
                    }}
                    className="w-full rounded border border-white/12 bg-[#14161D] px-4 py-2.5 text-xs font-semibold text-slate-300 transition-colors hover:border-white/25 hover:text-white"
                  >
                    {showManualSteam
                      ? 'Masquer la saisie directe SteamID64'
                      : 'Saisir un SteamID64 directement'}
                  </button>
                </div>

                {showManualSteam && (
                  <form onSubmit={handleManualSubmit} className="mt-4 space-y-3 border-t border-white/10 pt-4">
                    <div>
                      <label
                        htmlFor="steamid64-input"
                        className="block text-xs font-medium text-slate-300"
                      >
                        SteamID64 (17 chiffres)
                      </label>
                      <input
                        id="steamid64-input"
                        type="text"
                        inputMode="numeric"
                        value={steamIdInput}
                        onChange={(e) => setSteamIdInput(e.target.value)}
                        placeholder="76561198000000000"
                        className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 font-mono text-sm tabular-nums text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
                      />
                    </div>

                    {isSetupPending && (
                      <div>
                        <span className="block text-xs font-medium text-slate-300">
                          Rôle d’aperçu (base Supabase non encore liée)
                        </span>
                        <div className="mt-1.5 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewRole('founder')}
                            className={`flex items-center justify-center gap-1.5 rounded border px-3 py-2 text-xs font-semibold transition-colors ${
                              previewRole === 'founder'
                                ? 'border-[#FF6A00] bg-[#FF6A00]/15 text-[#FF6A00]'
                                : 'border-white/10 bg-[#07070A] text-slate-400 hover:text-white'
                            }`}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Fondateur</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewRole('driver')}
                            className={`rounded border px-3 py-2 text-xs font-semibold transition-colors ${
                              previewRole === 'driver'
                                ? 'border-[#9EE600] bg-[#9EE600]/15 text-[#9EE600]'
                                : 'border-white/10 bg-[#07070A] text-slate-400 hover:text-white'
                            }`}
                          >
                            Pilote
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submittingManual}
                      className="w-full rounded bg-[#FF6A00] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[#07070A] transition-colors hover:bg-[#FF8533] disabled:opacity-60"
                    >
                      {submittingManual ? 'Vérification...' : 'Entrer avec ce Steam ID'}
                    </button>
                  </form>
                )}
              </div>
            </motion.div>

            {/* Right column: Cutout Porsche 992 R GT3 in 21RT livery */}
            <div className="lg:col-span-7">
              <PorscheShowcase />
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-3 text-xs text-slate-400">
                <span>Livrée officielle Twenty-One Racing Team · Porsche 992 R GT3</span>
                <span className="font-mono text-slate-500">Vert Acide / Orange / Blanc</span>
              </div>
            </div>
          </div>

          {/* 3-Column Structural Overview Strip (no invented stats) */}
          <div className="mt-14 grid grid-cols-1 gap-6 border-t border-white/10 pt-10 md:grid-cols-3">
            <div className="space-y-2">
              <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
                01. Paddock Team (18 pilotes)
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Profils pilotes complets migrés vers la nouvelle base Supabase, avec sélection de la
                voiture préférée et gestion du numéro de course.
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
                02. Courses organisées
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Organisation des manches du championnat, suivi des voitures utilisées en piste et
                publication des classements officiels.
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
                03. Classements &amp; Médias
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Synchronisation des résultats JSON après chaque session vers Supabase,
                classements pilotes et galerie photo officielle gérée par le fondateur.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/10 py-5">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <span>Twenty-One Racing Team — Portail Pilote</span>
          <span>Synchronisation Supabase · Connexion Steam OpenID 2.0</span>
        </div>
      </footer>
    </div>
  );
}
