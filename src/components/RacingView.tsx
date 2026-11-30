import { useMemo, useState } from 'react';
import { Calendar, Flag, Trophy } from 'lucide-react';
import type { Race, RaceResult } from '../types/racing';
import { formatDateFr, formatGap, formatLapTime } from '../utils/formatters';
import { LastRacePodium } from './LastRacePodium';
import { RaceCalendar } from './RaceCalendar';

interface RacingViewProps {
  races: Race[];
  results: RaceResult[];
}

export function RacingView({ races, results }: RacingViewProps) {
  const [filterStatus, setFilterStatus] = useState<'all' | 'upcoming' | 'completed'>('all');
  const [selectedRaceId, setSelectedRaceId] = useState<string>('');

  const filteredRaces = useMemo(() => {
    if (filterStatus === 'all') return races;
    return races.filter((r) => r.status === filterStatus);
  }, [races, filterStatus]);

  const activeRace = useMemo(() => {
    if (selectedRaceId) {
      const found = races.find((r) => r.id === selectedRaceId);
      if (found) return found;
    }
    return filteredRaces[0] || races[0] || null;
  }, [filteredRaces, races, selectedRaceId]);

  const activeResults = useMemo(() => {
    if (!activeRace) return [];
    return results
      .filter((res) => res.race_id === activeRace.id)
      .sort((a, b) => a.position - b.position);
  }, [activeRace, results]);

  const { latestPodiumRace, latestPodiumTopThree } = useMemo(() => {
    const sortedByDate = [...races].sort(
      (a, b) => new Date(b.race_date).getTime() - new Date(a.race_date).getTime()
    );
    const raceWithResults =
      sortedByDate.find(
        (r) =>
          r.status === 'completed' && results.some((res) => res.race_id === r.id)
      ) ||
      sortedByDate.find((r) => results.some((res) => res.race_id === r.id)) ||
      null;

    if (!raceWithResults) {
      return { latestPodiumRace: null, latestPodiumTopThree: [] as RaceResult[] };
    }

    const topThree = results
      .filter((res) => res.race_id === raceWithResults.id && res.position <= 3)
      .sort((a, b) => a.position - b.position);

    return { latestPodiumRace: raceWithResults, latestPodiumTopThree: topThree };
  }, [races, results]);

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-white">
            Courses &amp; Résultats
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Calendrier des épreuves, classements et voitures engagées par manche
          </p>
        </div>

        {/* Interactive segmented filter */}
        <div className="flex items-center gap-1 rounded border border-white/10 bg-[#0E0F13] p-1">
          {[
            { id: 'all', label: 'Toutes' },
            { id: 'upcoming', label: 'À venir' },
            { id: 'completed', label: 'Terminées' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id as typeof filterStatus)}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filterStatus === tab.id
                  ? 'bg-[#9EE600] text-[#07070A]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <LastRacePodium race={latestPodiumRace} topThree={latestPodiumTopThree} />

      <RaceCalendar
        races={races}
        selectedRaceId={activeRace?.id || ''}
        onSelectRace={(id) => setSelectedRaceId(id)}
      />

      {races.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#0E0F13] p-8">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#FF6A00]">
            <Calendar className="h-4 w-4" />
            <span>Aucune course programmée pour le moment</span>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            Le fondateur peut ajouter les prochaines manches depuis l’onglet Fondateur.
            Les voitures sélectionnées par chaque pilote apparaîtront automatiquement dans les
            tableaux de résultats au fil des courses.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Weekly Friday race list */}
          <div className="lg:col-span-4 space-y-3">
            {filteredRaces.map((race) => {
              const isSelected = activeRace?.id === race.id;
              return (
                <button
                  key={race.id}
                  type="button"
                  onClick={() => setSelectedRaceId(race.id)}
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${
                    isSelected
                      ? 'border-[#9EE600] bg-[#13161E]'
                      : 'border-white/10 bg-[#0E0F13] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-mono tabular-nums">{formatDateFr(race.race_date)}</span>
                    <span
                      className={
                        race.status === 'completed'
                          ? 'font-semibold text-[#9EE600]'
                          : race.status === 'upcoming'
                          ? 'font-semibold text-[#FF6A00]'
                          : 'text-slate-500'
                      }
                    >
                      {race.status === 'completed'
                        ? 'Terminée'
                        : race.status === 'upcoming'
                        ? 'À venir'
                        : 'Annulée'}
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-xl font-bold uppercase text-white">
                    {race.title}
                  </h2>
                  <div className="mt-1 text-xs text-slate-400">
                    {race.track_name} · {race.car_class}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Selected race details & results table */}
          <div className="lg:col-span-8">
            {activeRace && (
              <div className="rounded-lg border border-white/10 bg-[#0E0F13]">
                <div className="border-b border-white/10 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <Flag className="h-3.5 w-3.5 text-[#9EE600]" />
                        <span>{activeRace.track_name}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeRace.car_class}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeRace.session_format}</span>
                      </div>
                      <h3 className="mt-1.5 font-display text-2xl font-extrabold uppercase text-white">
                        {activeRace.title}
                      </h3>
                    </div>
                    <div className="font-mono text-xs tabular-nums text-slate-300">
                      {formatDateFr(activeRace.race_date)}
                    </div>
                  </div>
                  {activeRace.notes && (
                    <p className="mt-3 text-sm text-slate-400">{activeRace.notes}</p>
                  )}
                </div>

                {activeResults.length === 0 ? (
                  <div className="p-8 text-sm text-slate-400">
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <Trophy className="h-4 w-4 text-[#FF6A00]" />
                      <span>Classement en attente</span>
                    </div>
                    <p className="mt-2">
                      Les résultats officiels (positions, voitures engagées et meilleurs tours)
                      s’afficheront ici à l’issue de la course.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          <th className="px-5 py-3">Pos</th>
                          <th className="px-5 py-3">Pilote</th>
                          <th className="px-5 py-3">Voiture</th>
                          <th className="px-5 py-3 text-right">Meilleur Tour</th>
                          <th className="px-5 py-3 text-right">Écart</th>
                          <th className="px-5 py-3 text-right">Pts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {activeResults.map((res) => (
                          <tr key={res.id} className="hover:bg-white/[0.02]">
                            <td className="px-5 py-3.5 font-mono font-bold tabular-nums text-white">
                              P{res.position}
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="font-semibold text-white">
                                {res.driver?.steam_name || res.driver_steam_id}
                              </div>
                              {res.driver?.car_number !== null &&
                                res.driver?.car_number !== undefined && (
                                  <div className="font-mono text-xs tabular-nums text-slate-500">
                                    #{res.driver.car_number}
                                  </div>
                                )}
                            </td>
                            <td className="px-5 py-3.5 text-slate-300">
                              {res.car
                                ? `${res.car.manufacturer} ${res.car.name}`
                                : 'Non renseignée'}
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono tabular-nums text-[#9EE600]">
                              {formatLapTime(res.best_lap_ms)}
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-400">
                              {res.position === 1 ? 'Leader' : formatGap(res.gap_ms)}
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono font-bold tabular-nums text-white">
                              {res.points}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
