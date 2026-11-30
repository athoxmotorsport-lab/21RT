import { useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import type { Car, Driver, Race, RaceResult } from '../types/racing';
import { formatLapTime } from '../utils/formatters';

interface StandingsViewProps {
  drivers: Driver[];
  cars: Car[];
  races: Race[];
  results: RaceResult[];
}

export function StandingsView({ drivers, cars, races, results }: StandingsViewProps) {
  const [viewMode, setViewMode] = useState<'drivers' | 'cars'>('drivers');

  const driverStandings = useMemo(() => {
    const map = new Map<
      string,
      {
        steam_id: string;
        steam_name: string;
        car_number?: number | null;
        avatar_url?: string | null;
        lastCarName: string;
        racesCount: number;
        wins: number;
        podiums: number;
        bestLapMs: number | null;
        points: number;
      }
    >();

    for (const r of results) {
      const driverObj = drivers.find((d) => d.steam_id === r.driver_steam_id);
      const existing = map.get(r.driver_steam_id) || {
        steam_id: r.driver_steam_id,
        steam_name: r.driver?.steam_name || driverObj?.steam_name || r.driver_steam_id,
        car_number: r.driver?.car_number ?? driverObj?.car_number ?? null,
        avatar_url: r.driver?.avatar_url || driverObj?.avatar_url || null,
        lastCarName: '—',
        racesCount: 0,
        wins: 0,
        podiums: 0,
        bestLapMs: null,
        points: 0,
      };

      existing.racesCount += 1;
      if (r.position === 1) existing.wins += 1;
      if (r.position <= 3) existing.podiums += 1;
      existing.points += r.points || 0;
      if (r.car) {
        existing.lastCarName = `${r.car.manufacturer} ${r.car.name}`.trim();
      }
      if (r.best_lap_ms && (!existing.bestLapMs || r.best_lap_ms < existing.bestLapMs)) {
        existing.bestLapMs = r.best_lap_ms;
      }

      map.set(r.driver_steam_id, existing);
    }

    return Array.from(map.values()).sort(
      (a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums
    );
  }, [drivers, results]);

  const carStandings = useMemo(() => {
    const map = new Map<
      string,
      {
        carId: string;
        carName: string;
        category: string;
        entries: number;
        wins: number;
        podiums: number;
        points: number;
      }
    >();

    for (const r of results) {
      if (!r.car_id && !r.car) continue;
      const carObj = r.car || cars.find((c) => c.id === r.car_id);
      const key = r.car_id || carObj?.name || 'unknown';
      const existing = map.get(key) || {
        carId: key,
        carName: carObj ? `${carObj.manufacturer} ${carObj.name}`.trim() : 'Voiture inconnue',
        category: carObj?.category || 'GT3',
        entries: 0,
        wins: 0,
        podiums: 0,
        points: 0,
      };
      existing.entries += 1;
      if (r.position === 1) existing.wins += 1;
      if (r.position <= 3) existing.podiums += 1;
      existing.points += r.points || 0;
      map.set(key, existing);
    }

    return Array.from(map.values()).sort((a, b) => b.points - a.points || b.wins - a.wins);
  }, [cars, results]);

  const completedRacesCount = races.filter((r) => r.status === 'completed').length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-white">
            Classements Généraux
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Cumul des points et performances sur{' '}
            <span className="font-mono tabular-nums text-white">{completedRacesCount}</span> course(s)
            terminée(s)
          </p>
        </div>

        <div className="flex items-center gap-1 rounded border border-white/10 bg-[#0E0F13] p-1">
          <button
            type="button"
            onClick={() => setViewMode('drivers')}
            className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'drivers'
                ? 'bg-[#9EE600] text-[#07070A]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Classement Pilotes
          </button>
          <button
            type="button"
            onClick={() => setViewMode('cars')}
            className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'cars'
                ? 'bg-[#9EE600] text-[#07070A]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Classement Voitures
          </button>
        </div>
      </div>

      {results.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#0E0F13] p-8 space-y-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#FF6A00]">
            <Trophy className="h-4 w-4" />
            <span>Aucun classement enregistré pour le moment</span>
          </div>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
            Les classements pilotes et voitures se mettront à jour automatiquement dès que les
            résultats JSON de vos sessions et courses du vendredi seront synchronisés dans Supabase.
          </p>
        </div>
      ) : viewMode === 'drivers' ? (
        <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#0E0F13]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3">Rang</th>
                <th className="px-5 py-3">Pilote</th>
                <th className="px-5 py-3">Dernière voiture</th>
                <th className="px-5 py-3 text-right">Courses</th>
                <th className="px-5 py-3 text-right">Victoires</th>
                <th className="px-5 py-3 text-right">Podiums</th>
                <th className="px-5 py-3 text-right">Meilleur Tour</th>
                <th className="px-5 py-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {driverStandings.map((row, idx) => (
                <tr key={row.steam_id} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-3.5 font-mono font-bold tabular-nums text-white">
                    #{idx + 1}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      {row.avatar_url ? (
                        <img
                          src={row.avatar_url}
                          alt={row.steam_name}
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded border border-white/15 object-cover"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-[#15171E] text-xs font-bold text-[#9EE600]">
                          {row.steam_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-white">{row.steam_name}</div>
                        {row.car_number !== null && row.car_number !== undefined && (
                          <div className="font-mono text-xs tabular-nums text-slate-500">
                            #{row.car_number}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-slate-300">{row.lastCarName}</td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-300">
                    {row.racesCount}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-white">
                    {row.wins}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-300">
                    {row.podiums}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-[#9EE600]">
                    {formatLapTime(row.bestLapMs)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-base font-bold tabular-nums text-[#FF6A00]">
                    {row.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#0E0F13]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3">Rang</th>
                <th className="px-5 py-3">Voiture</th>
                <th className="px-5 py-3">Catégorie</th>
                <th className="px-5 py-3 text-right">Engagements</th>
                <th className="px-5 py-3 text-right">Victoires</th>
                <th className="px-5 py-3 text-right">Podiums</th>
                <th className="px-5 py-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {carStandings.map((row, idx) => (
                <tr key={row.carId} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-3.5 font-mono font-bold tabular-nums text-white">
                    #{idx + 1}
                  </td>
                  <td className="px-5 py-3.5 font-semibold text-white">{row.carName}</td>
                  <td className="px-5 py-3.5 text-slate-400">{row.category}</td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-300">
                    {row.entries}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-white">
                    {row.wins}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-300">
                    {row.podiums}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-base font-bold tabular-nums text-[#9EE600]">
                    {row.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
