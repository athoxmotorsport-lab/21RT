import { useEffect, useState } from 'react';
import { CarFront, Check, Search, ShieldCheck, Upload, UserRound } from 'lucide-react';
import type { AuthSession, Car, Driver } from '../types/racing';

interface TeamViewProps {
  session: AuthSession;
  drivers: Driver[];
  cars: Car[];
  supabaseConnected: boolean;
  onProfileSaved: () => Promise<void>;
  onNotify?: (title: string, description?: string, variant?: 'success' | 'info' | 'warning') => void;
}

export function TeamView({
  session,
  drivers,
  cars,
  supabaseConnected,
  onProfileSaved,
  onNotify,
}: TeamViewProps) {
  const existingDriver =
    drivers.find((d) => d.steam_id === session.steam_id) || session.driver || null;

  const [steamName, setSteamName] = useState<string>(
    existingDriver?.steam_name || session.steam_name
  );
  const [avatarUrl, setAvatarUrl] = useState<string>(
    existingDriver?.avatar_url || session.avatar_url || ''
  );
  const [avatarBase64, setAvatarBase64] = useState<string>('');
  const [avatarFileName, setAvatarFileName] = useState<string>('');
  const [favoriteCarId, setFavoriteCarId] = useState<string>(existingDriver?.favorite_car_id || '');
  const [fullName, setFullName] = useState<string>(existingDriver?.full_name || '');
  const [carNumber, setCarNumber] = useState<string>(
    existingDriver?.car_number !== null && existingDriver?.car_number !== undefined
      ? String(existingDriver.car_number)
      : ''
  );
  const [simRig, setSimRig] = useState<string>(existingDriver?.sim_rig || '');
  const [bio, setBio] = useState<string>(existingDriver?.bio || '');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setSteamName(existingDriver?.steam_name || session.steam_name);
    setAvatarUrl(existingDriver?.avatar_url || session.avatar_url || '');
    setFavoriteCarId(existingDriver?.favorite_car_id || '');
    setFullName(existingDriver?.full_name || '');
    setCarNumber(
      existingDriver?.car_number !== null && existingDriver?.car_number !== undefined
        ? String(existingDriver.car_number)
        : ''
    );
    setSimRig(existingDriver?.sim_rig || '');
    setBio(existingDriver?.bio || '');
  }, [existingDriver, session.steam_name, session.avatar_url]);

  const handleAvatarFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveFeedback(null);
    try {
      const resp = await fetch('/api/drivers/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          steam_name: steamName.trim() || session.steam_name,
          avatar_url: avatarBase64 ? undefined : avatarUrl.trim(),
          avatar_base64: avatarBase64 || undefined,
          avatar_file_name: avatarFileName || undefined,
          favorite_car_id: favoriteCarId || null,
          full_name: fullName,
          car_number: carNumber.trim() ? Number(carNumber) : null,
          sim_rig: simRig,
          bio,
        }),
      });
      const json = (await resp.json()) as { error?: string };
      if (!resp.ok) {
        const msg = json.error || 'Impossible de mettre à jour votre profil.';
        setSaveFeedback({
          type: 'err',
          text: msg,
        });
        onNotify?.('Mise à jour impossible', msg, 'warning');
        return;
      }
      setAvatarBase64('');
      setAvatarFileName('');
      setSaveFeedback({ type: 'ok', text: 'Profil pilote enregistré dans Supabase.' });
      onNotify?.(
        'Changement de profil validé',
        `Profil de ${steamName.trim() || session.steam_name} enregistré.`,
        'success'
      );
      await onProfileSaved();
    } catch {
      setSaveFeedback({ type: 'err', text: 'Erreur réseau lors de la sauvegarde.' });
    } finally {
      setSaving(false);
    }
  };

  const filteredDrivers = drivers.filter((driver) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      driver.steam_name.toLowerCase().includes(q) ||
      (driver.full_name || '').toLowerCase().includes(q) ||
      driver.steam_id.includes(q) ||
      (driver.favorite_car?.name || '').toLowerCase().includes(q)
    );
  });

  const selectedCar = cars.find((c) => c.id === favoriteCarId);
  const previewAvatar = avatarBase64 || avatarUrl;

  return (
    <div className="space-y-12">
      {/* Section 1: Mon Profil Pilote */}
      <section aria-labelledby="my-profile-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h1
              id="my-profile-heading"
              className="font-display text-3xl font-extrabold uppercase tracking-wide text-white"
            >
              Mon Profil Pilote
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Personnalisez votre pseudo, photo de profil et voiture préférée
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>Rôle :</span>
            <span className={session.role === 'founder' ? 'font-semibold text-[#FF6A00]' : 'font-semibold text-[#9EE600]'}>
              {session.role === 'founder' ? 'Fondateur' : 'Pilote'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">{session.steam_id}</span>
          </div>
        </div>

        <form
          onSubmit={handleSaveProfile}
          className="mt-6 grid grid-cols-1 gap-8 rounded-lg border border-white/10 bg-[#0E0F13] p-6 lg:grid-cols-12"
        >
          {/* Driver identity summary & avatar upload */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-6 border-b border-white/10 pb-6 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                {previewAvatar ? (
                  <img
                    src={previewAvatar}
                    alt={steamName || session.steam_name}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded border border-white/15 object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded border border-white/15 bg-[#15171E]">
                    <UserRound className="h-7 w-7 text-slate-400" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate font-display text-2xl font-bold uppercase text-white">
                      {steamName || session.steam_name}
                    </h2>
                    {session.role === 'founder' && (
                      <ShieldCheck className="h-4 w-4 text-[#FF6A00] shrink-0" aria-label="Fondateur" />
                    )}
                  </div>
                  <div className="mt-1 font-mono text-xs tabular-nums text-slate-400">
                    SteamID64 : {session.steam_id}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="avatar-file"
                  className="inline-flex cursor-pointer items-center gap-2 rounded border border-white/15 bg-[#15171E] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-[#9EE600]/60 hover:text-white"
                >
                  <Upload className="h-3.5 w-3.5 text-[#9EE600]" />
                  <span>Changer la photo de profil</span>
                </label>
                <input
                  id="avatar-file"
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFile}
                  className="sr-only"
                />
                {avatarFileName && (
                  <p className="text-xs text-[#9EE600]">Image prête : {avatarFileName}</p>
                )}
              </div>
            </div>

            <div className="rounded border border-white/10 bg-[#07070A] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                <CarFront className="h-4 w-4 text-[#9EE600]" />
                <span>Voiture préférée actuelle</span>
              </div>
              <div className="mt-2 text-sm font-semibold text-white">
                {selectedCar ? `${selectedCar.manufacturer} ${selectedCar.name}` : 'Aucune voiture sélectionnée'}
              </div>
              {selectedCar && (
                <div className="mt-1 text-xs text-slate-400">
                  {selectedCar.category}
                  {selectedCar.livery_name ? ` · ${selectedCar.livery_name}` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Editable fields */}
          <div className="lg:col-span-8 space-y-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="steam-name" className="block text-xs font-semibold text-slate-300">
                  Pseudo pilote
                </label>
                <input
                  id="steam-name"
                  type="text"
                  required
                  value={steamName}
                  onChange={(e) => setSteamName(e.target.value)}
                  placeholder="Pseudo affiché sur le portail"
                  className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="avatar-url" className="block text-xs font-semibold text-slate-300">
                  URL photo de profil (ou téléversement à gauche)
                </label>
                <input
                  id="avatar-url"
                  type="url"
                  disabled={Boolean(avatarBase64)}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 disabled:opacity-50 focus:border-[#9EE600] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="fav-car" className="block text-xs font-semibold text-slate-300">
                  Voiture préférée (catalogue Supabase)
                </label>
                <select
                  id="fav-car"
                  value={favoriteCarId}
                  onChange={(e) => setFavoriteCarId(e.target.value)}
                  className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white focus:border-[#9EE600] focus:outline-none"
                >
                  <option value="">
                    {cars.length > 0
                      ? 'Sélectionner une voiture...'
                      : 'Catalogue voitures en attente de migration'}
                  </option>
                  {cars.map((car) => (
                    <option key={car.id} value={car.id}>
                      {car.manufacturer ? `${car.manufacturer} ` : ''}
                      {car.name} ({car.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="car-num" className="block text-xs font-semibold text-slate-300">
                  Numéro de course
                </label>
                <input
                  id="car-num"
                  type="number"
                  min={1}
                  max={999}
                  value={carNumber}
                  onChange={(e) => setCarNumber(e.target.value)}
                  placeholder="Ex. 21"
                  className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 font-mono text-sm tabular-nums text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="full-name" className="block text-xs font-semibold text-slate-300">
                  Nom complet / Prénom
                </label>
                <input
                  id="full-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Votre nom de pilote"
                  className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sim-rig" className="block text-xs font-semibold text-slate-300">
                  Simulateur / Volant
                </label>
                <input
                  id="sim-rig"
                  type="text"
                  value={simRig}
                  onChange={(e) => setSimRig(e.target.value)}
                  placeholder="Matériel simracing"
                  className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="driver-bio" className="block text-xs font-semibold text-slate-300">
                Présentation pilote
              </label>
              <textarea
                id="driver-bio"
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Spécialité, discipline ou objectifs de la saison..."
                className="mt-1.5 w-full rounded border border-white/15 bg-[#07070A] px-3.5 py-2 text-sm text-white placeholder:text-slate-600 focus:border-[#9EE600] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="text-xs">
                {saveFeedback && (
                  <span
                    className={
                      saveFeedback.type === 'ok' ? 'text-[#9EE600]' : 'text-[#FF6A00]'
                    }
                  >
                    {saveFeedback.text}
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded bg-[#9EE600] px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-[#07070A] transition-colors hover:bg-[#B4FF1A] disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer mon profil'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Section 2: Roster des 18 pilotes */}
      <section aria-labelledby="roster-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2
              id="roster-heading"
              className="font-display text-3xl font-extrabold uppercase tracking-wide text-white"
            >
              Équipe Twenty-One Racing
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              <span className="font-mono tabular-nums text-white">{drivers.length}</span> / 18 pilotes
              enregistrés dans Supabase
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un pilote ou Steam ID..."
              aria-label="Rechercher un pilote"
              className="w-full rounded border border-white/15 bg-[#0E0F13] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-[#9EE600] focus:outline-none"
            />
          </div>
        </div>

        {filteredDrivers.length === 0 ? (
          <div className="mt-6 rounded-lg border border-white/10 bg-[#0E0F13] p-8">
            <h3 className="font-display text-xl font-bold uppercase text-white">
              {supabaseConnected
                ? 'Aucun pilote trouvé dans la nouvelle base Supabase'
                : 'Connexion Supabase en attente de configuration'}
            </h3>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
              {supabaseConnected
                ? "La table drivers de https://jquqmsikvsdymsoglmed.supabase.co est prête à recevoir vos 18 pilotes. Exécutez la migration depuis l'ancienne base (twjpjzalyvbsdpbzhqln) pour importer les profils complets et les voitures."
                : 'Ajoutez vos clés Supabase dans les Secrets d’environnement pour afficher les 18 pilotes et les voitures migrées.'}
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredDrivers.map((driver) => (
              <article
                key={driver.id}
                className="flex flex-col justify-between gap-4 rounded-lg border border-white/10 bg-[#0E0F13] p-5 transition-colors hover:border-white/25"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {driver.avatar_url ? (
                      <img
                        src={driver.avatar_url}
                        alt={driver.steam_name}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded border border-white/15 object-cover shrink-0"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded border border-white/15 bg-[#15171E] font-display text-lg font-bold text-[#9EE600] shrink-0">
                        {driver.steam_name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-display text-xl font-bold uppercase text-white">
                          {driver.steam_name}
                        </h3>
                        {driver.role === 'founder' && (
                          <ShieldCheck className="h-4 w-4 text-[#FF6A00] shrink-0" aria-label="Fondateur" />
                        )}
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {driver.full_name || 'Profil Steam vérifié'}
                        {driver.country ? ` · ${driver.country}` : ''}
                      </div>
                    </div>
                  </div>

                  {driver.car_number !== null && driver.car_number !== undefined && (
                    <span className="font-mono text-lg font-bold tabular-nums text-[#9EE600] shrink-0">
                      #{driver.car_number}
                    </span>
                  )}
                </div>

                <div className="border-t border-white/10 pt-3 text-xs text-slate-400 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>Voiture préférée</span>
                    <span className="truncate font-semibold text-slate-200">
                      {driver.favorite_car
                        ? `${driver.favorite_car.manufacturer} ${driver.favorite_car.name}`
                        : 'Non définie'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Steam ID</span>
                    <span className="font-mono tabular-nums text-slate-300">{driver.steam_id}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
