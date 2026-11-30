import { useState } from 'react';
import { CalendarPlus, Database, ImagePlus, RefreshCw, Search, Terminal } from 'lucide-react';
import type { ConfigStatus, Race } from '../types/racing';
import { safeFetchJson } from '../utils/api';

interface FounderConsoleProps {
  races: Race[];
  configStatus: ConfigStatus | null;
  supabaseConnected: boolean;
  onDataCreated: () => Promise<void>;
  onNotify?: (title: string, description?: string, variant?: 'success' | 'info' | 'warning') => void;
}

export function FounderConsole({
  races,
  configStatus,
  supabaseConnected,
  onDataCreated,
  onNotify,
}: FounderConsoleProps) {
  // Race form
  const [raceTitle, setRaceTitle] = useState('');
  const [trackName, setTrackName] = useState('');
  const [raceDate, setRaceDate] = useState('');
  const [carClass, setCarClass] = useState('GT3');
  const [sessionFormat, setSessionFormat] = useState('Essais · Qualifs · Course');
  const [raceStatus, setRaceStatus] = useState<'upcoming' | 'completed'>('upcoming');
  const [raceNotes, setRaceNotes] = useState('');
  const [savingRace, setSavingRace] = useState(false);
  const [raceFeedback, setRaceFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Media form
  const [mediaRaceId, setMediaRaceId] = useState('');
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaCaption, setMediaCaption] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaFileName, setMediaFileName] = useState('');
  const [mediaBase64, setMediaBase64] = useState('');
  const [mediaContentType, setMediaContentType] = useState('');
  const [savingMedia, setSavingMedia] = useState(false);
  const [mediaFeedback, setMediaFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Legacy inspection & migration
  const [inspectingLegacy, setInspectingLegacy] = useState(false);
  const [legacyTables, setLegacyTables] = useState<Array<{ name: string; count: number; columns: string[] }> | null>(null);
  const [migratingLegacy, setMigratingLegacy] = useState(false);
  const [migrationFeedback, setMigrationFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleCreateRace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRace(true);
    setRaceFeedback(null);
    try {
      const res = await safeFetchJson<{ error?: string }>('/api/founder/races', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: raceTitle,
          track_name: trackName,
          race_date: new Date(raceDate).toISOString(),
          car_class: carClass,
          session_format: sessionFormat,
          status: raceStatus,
          notes: raceNotes,
        }),
      });
      if (!res.ok) {
        const msg = res.data?.error || 'Impossible de créer la course.';
        setRaceFeedback({
          type: 'err',
          text: msg,
        });
        onNotify?.('Création de course refusée', msg, 'warning');
        return;
      }
      const createdTitle = raceTitle;
      setRaceFeedback({ type: 'ok', text: 'Course ajoutée avec succès.' });
      onNotify?.('Nouvelle course ajoutée', `${createdTitle} (${trackName})`, 'success');
      setRaceTitle('');
      setTrackName('');
      setRaceDate('');
      setRaceNotes('');
      await onDataCreated();
    } finally {
      setSavingRace(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaFileName(file.name);
    setMediaContentType(file.type || 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMediaBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMedia(true);
    setMediaFeedback(null);
    try {
      const res = await safeFetchJson<{ error?: string }>('/api/founder/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          race_id: mediaRaceId || null,
          title: mediaTitle,
          caption: mediaCaption,
          image_url: mediaBase64 ? '' : mediaUrl,
          image_base64: mediaBase64 || undefined,
          file_name: mediaFileName || undefined,
          content_type: mediaContentType || undefined,
        }),
      });
      if (!res.ok) {
        const msg = res.data?.error || 'Impossible de publier le média.';
        setMediaFeedback({
          type: 'err',
          text: msg,
        });
        onNotify?.('Publication impossible', msg, 'warning');
        return;
      }
      const createdMediaTitle = mediaTitle;
      setMediaFeedback({ type: 'ok', text: 'Photo publiée dans la galerie des courses.' });
      onNotify?.('Photo publiée', createdMediaTitle, 'success');
      setMediaTitle('');
      setMediaCaption('');
      setMediaUrl('');
      setMediaBase64('');
      setMediaFileName('');
      await onDataCreated();
    } finally {
      setSavingMedia(false);
    }
  };

  const handleInspectLegacy = async () => {
    setInspectingLegacy(true);
    setMigrationFeedback(null);
    try {
      const res = await safeFetchJson<{
        tables?: Array<{ name: string; count: number; columns: string[] }>;
        error?: string;
      }>('/api/founder/legacy/inspect');
      if (!res.ok) {
        setMigrationFeedback({
          type: 'err',
          text:
            res.data?.error ||
            (res.status === 404 || res.status === 0
              ? 'Cette action nécessite l’aperçu serveur AI Studio (non disponible en mode statique GitHub Pages).'
              : 'Impossible d’inspecter l’ancienne base.'),
        });
        return;
      }
      setLegacyTables(res.data?.tables || []);
    } finally {
      setInspectingLegacy(false);
    }
  };

  const handleMigrateLegacy = async () => {
    setMigratingLegacy(true);
    setMigrationFeedback(null);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        carsImported?: number;
        driversImported?: number;
        warnings?: string[];
        error?: string;
      }>('/api/founder/legacy/migrate', { method: 'POST' });
      if (!res.ok) {
        const msg =
          res.data?.error ||
          (res.status === 404 || res.status === 0
            ? 'Cette action nécessite l’aperçu serveur AI Studio (non disponible en mode statique GitHub Pages).'
            : 'Échec de la migration.');
        setMigrationFeedback({ type: 'err', text: msg });
        onNotify?.('Migration impossible', msg, 'warning');
        return;
      }
      const summary = `${res.data?.carsImported ?? 0} voiture(s) ACC et ${res.data?.driversImported ?? 0} pilote(s) importés.${
        res.data?.warnings && res.data.warnings.length > 0
          ? ` (${res.data.warnings.join(' · ')})`
          : ''
      }`;
      setMigrationFeedback({ type: 'ok', text: summary });
      onNotify?.('Migration terminée', summary, 'success');
      await onDataCreated();
    } finally {
      setMigratingLegacy(false);
    }
  };

  return (
    <div className="space-y-10">
      <div className="border-b border-white/10 pb-4">
        <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-white">
          Espace Fondateur
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Planification des courses, ajout de photos et supervision Supabase
        </p>
      </div>

      {/* Forms Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Form 1: Add Friday Race */}
        <form
          onSubmit={handleCreateRace}
          className="space-y-5 rounded-lg border border-white/10 bg-[#0E0F13] p-6"
        >
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
            <CalendarPlus className="h-5 w-5 text-[#9EE600]" />
            <h2 className="font-display text-xl font-bold uppercase text-white">
              Ajouter une course
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="race-title" className="block text-xs font-semibold text-slate-300">
                Titre de l’épreuve
              </label>
              <input
                id="race-title"
                type="text"
                required
                value={raceTitle}
                onChange={(e) => setRaceTitle(e.target.value)}
                placeholder="Ex. Manche 01 — Spa-Francorchamps"
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="track-name" className="block text-xs font-semibold text-slate-300">
                Circuit
              </label>
              <input
                id="track-name"
                type="text"
                required
                value={trackName}
                onChange={(e) => setTrackName(e.target.value)}
                placeholder="Ex. Circuit de Spa-Francorchamps"
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="race-date" className="block text-xs font-semibold text-slate-300">
                Date et heure
              </label>
              <input
                id="race-date"
                type="datetime-local"
                required
                value={raceDate}
                onChange={(e) => setRaceDate(e.target.value)}
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 font-mono text-sm text-white focus:border-[#9EE600] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="car-class" className="block text-xs font-semibold text-slate-300">
                Catégorie
              </label>
              <input
                id="car-class"
                type="text"
                value={carClass}
                onChange={(e) => setCarClass(e.target.value)}
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white focus:border-[#9EE600] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="race-status" className="block text-xs font-semibold text-slate-300">
                Statut
              </label>
              <select
                id="race-status"
                value={raceStatus}
                onChange={(e) => setRaceStatus(e.target.value as 'upcoming' | 'completed')}
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white focus:border-[#9EE600] focus:outline-none"
              >
                <option value="upcoming">À venir</option>
                <option value="completed">Terminée</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="session-format" className="block text-xs font-semibold text-slate-300">
                Format de session
              </label>
              <input
                id="session-format"
                type="text"
                value={sessionFormat}
                onChange={(e) => setSessionFormat(e.target.value)}
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white focus:border-[#9EE600] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="race-notes" className="block text-xs font-semibold text-slate-300">
                Briefing / Notes (optionnel)
              </label>
              <textarea
                id="race-notes"
                rows={2}
                value={raceNotes}
                onChange={(e) => setRaceNotes(e.target.value)}
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2 text-sm text-white focus:border-[#9EE600] focus:outline-none"
              />
            </div>
          </div>

          {raceFeedback && (
            <div
              className={`text-xs font-medium ${
                raceFeedback.type === 'ok' ? 'text-[#9EE600]' : 'text-[#FF6A00]'
              }`}
            >
              {raceFeedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingRace}
            className="w-full rounded bg-[#9EE600] px-4 py-3 text-xs font-bold uppercase tracking-wide text-[#07070A] transition-colors hover:bg-[#B4FF1A] disabled:opacity-60"
          >
            {savingRace ? 'Création en cours...' : 'Publier la course'}
          </button>
        </form>

        {/* Form 2: Add Race Media */}
        <form
          onSubmit={handleUploadMedia}
          className="space-y-5 rounded-lg border border-white/10 bg-[#0E0F13] p-6"
        >
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
            <ImagePlus className="h-5 w-5 text-[#FF6A00]" />
            <h2 className="font-display text-xl font-bold uppercase text-white">
              Ajouter des photos de course
            </h2>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="media-race" className="block text-xs font-semibold text-slate-300">
                Course associée (optionnel)
              </label>
              <select
                id="media-race"
                value={mediaRaceId}
                onChange={(e) => setMediaRaceId(e.target.value)}
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white focus:border-[#FF6A00] focus:outline-none"
              >
                <option value="">Aucune course spécifique</option>
                {races.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} — {r.track_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="media-title" className="block text-xs font-semibold text-slate-300">
                Titre de la photo
              </label>
              <input
                id="media-title"
                type="text"
                required
                value={mediaTitle}
                onChange={(e) => setMediaTitle(e.target.value)}
                placeholder="Ex. Départ sous la pluie à Raidillon"
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#FF6A00] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="media-file" className="block text-xs font-semibold text-slate-300">
                Téléverser un fichier image (vers Storage Supabase)
              </label>
              <input
                id="media-file"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="mt-1.5 block w-full text-xs text-slate-300 file:mr-4 file:rounded file:border-0 file:bg-[#1A1D26] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-[#252A38]"
              />
              {mediaFileName && (
                <p className="mt-1 text-xs text-[#9EE600]">Fichier sélectionné : {mediaFileName}</p>
              )}
            </div>

            <div>
              <label htmlFor="media-url" className="block text-xs font-semibold text-slate-300">
                Ou URL directe de l’image
              </label>
              <input
                id="media-url"
                type="url"
                disabled={Boolean(mediaBase64)}
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 disabled:opacity-50 focus:border-[#FF6A00] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="media-caption" className="block text-xs font-semibold text-slate-300">
                Légende (optionnel)
              </label>
              <textarea
                id="media-caption"
                rows={2}
                value={mediaCaption}
                onChange={(e) => setMediaCaption(e.target.value)}
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2 text-sm text-white focus:border-[#FF6A00] focus:outline-none"
              />
            </div>
          </div>

          {mediaFeedback && (
            <div
              className={`text-xs font-medium ${
                mediaFeedback.type === 'ok' ? 'text-[#9EE600]' : 'text-[#FF6A00]'
              }`}
            >
              {mediaFeedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingMedia}
            className="w-full rounded bg-[#FF6A00] px-4 py-3 text-xs font-bold uppercase tracking-wide text-[#07070A] transition-colors hover:bg-[#FF8533] disabled:opacity-60"
          >
            {savingMedia ? 'Publication...' : 'Ajouter à la galerie'}
          </button>
        </form>
      </div>

      {/* Infrastructure & Migration Status */}
      <div className="rounded-lg border border-white/10 bg-[#0E0F13] p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
          <Database className="h-5 w-5 text-[#9EE600]" />
          <h2 className="font-display text-xl font-bold uppercase text-white">
            Intégration Supabase &amp; Migration
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
          <div className="rounded border border-white/10 bg-[#07070A] p-4">
            <div className="text-slate-400">Nouvelle base Supabase</div>
            <div className="mt-1 font-mono text-white truncate">
              {configStatus?.supabaseUrl || 'https://jquqmsikvsdymsoglmed.supabase.co'}
            </div>
            <div className={`mt-2 font-semibold ${supabaseConnected ? 'text-[#9EE600]' : 'text-[#FF6A00]'}`}>
              {supabaseConnected ? 'Connectée' : 'Clés requises (.env)'}
            </div>
          </div>

          <div className="rounded border border-white/10 bg-[#07070A] p-4">
            <div className="text-slate-400">Ancienne base (migration)</div>
            <div className="mt-1 font-mono text-white truncate">twjpjzalyvbsdpbzhqln</div>
            <div
              className={`mt-2 font-semibold ${
                configStatus?.oldSupabaseConfigured ? 'text-[#9EE600]' : 'text-slate-400'
              }`}
            >
              {configStatus?.oldSupabaseConfigured
                ? 'Clé migration prête'
                : 'En attente de clé service_role'}
            </div>
          </div>

          <div className="rounded border border-white/10 bg-[#07070A] p-4">
            <div className="text-slate-400">Steam OpenID 2.0</div>
            <div className="mt-1 font-mono text-white">steamcommunity.com/openid</div>
            <div className="mt-2 font-semibold text-[#9EE600]">
              {configStatus?.steamAuthMode === 'openid_live'
                ? 'OpenID + Profil API actifs'
                : 'OpenID actif (ajout STEAM_API_KEY optionnel)'}
            </div>
          </div>
        </div>

        <div className="rounded border border-white/10 bg-[#07070A] p-4 text-xs text-slate-300 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-white">
              <Terminal className="h-4 w-4 text-[#9EE600]" />
              <span>Reprise des données depuis l’ancienne base (twjpjzalyvbsdpbzhqln)</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleInspectLegacy}
                disabled={inspectingLegacy}
                className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-[#14161D] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-white/30 disabled:opacity-60 whitespace-nowrap"
              >
                <Search className="h-3.5 w-3.5 text-[#9EE600]" />
                <span>{inspectingLegacy ? 'Inspection...' : 'Inspecter l’ancienne base'}</span>
              </button>

              <button
                type="button"
                onClick={handleMigrateLegacy}
                disabled={migratingLegacy}
                className="inline-flex items-center gap-1.5 rounded bg-[#9EE600] px-3.5 py-2 text-xs font-bold uppercase text-[#07070A] transition-colors hover:bg-[#B4FF1A] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${migratingLegacy ? 'animate-spin' : ''}`} />
                <span>{migratingLegacy ? 'Migration...' : 'Migrer pilotes & voitures ACC'}</span>
              </button>
            </div>
          </div>

          {migrationFeedback && (
            <div
              className={`rounded border px-3.5 py-2.5 text-xs ${
                migrationFeedback.type === 'ok'
                  ? 'border-[#9EE600]/40 bg-[#9EE600]/10 text-[#9EE600]'
                  : 'border-[#FF6A00]/40 bg-[#FF6A00]/10 text-orange-200'
              }`}
            >
              {migrationFeedback.text}
            </div>
          )}

          {legacyTables && (
            <div className="space-y-2 border-t border-white/10 pt-3">
              {legacyTables.length === 0 ? (
                <p className="text-slate-400">Aucune table détectée dans l’ancienne base.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {legacyTables.map((t) => (
                    <div key={t.name} className="rounded border border-white/10 bg-[#0E0F13] p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-white">{t.name}</span>
                        <span className="font-mono tabular-nums text-[#9EE600]">{t.count} ligne(s)</span>
                      </div>
                      <div className="mt-1.5 font-mono text-[11px] text-slate-400 break-words">
                        {t.columns.length > 0 ? t.columns.join(', ') : 'Table vide'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
