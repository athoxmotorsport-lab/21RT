import { motion } from 'motion/react';
import { Award, Trophy } from 'lucide-react';
import type { Race, RaceResult } from '../types/racing';
import { formatDateFr, formatGap, formatLapTime } from '../utils/formatters';

interface LastRacePodiumProps {
  race: Race | null;
  topThree: RaceResult[];
}

interface PodiumStepConfig {
  position: 1 | 2 | 3;
  orderClass: string;
  heightClass: string;
  topAccentClass: string;
  rankColorClass: string;
  label: string;
}

const PODIUM_LAYOUT: PodiumStepConfig[] = [
  {
    position: 2,
    orderClass: 'order-2 md:order-1',
    heightClass: 'md:mt-6',
    topAccentClass: 'border-t-2 border-t-slate-300',
    rankColorClass: 'text-slate-200',
    label: '2e place',
  },
  {
    position: 1,
    orderClass: 'order-1 md:order-2',
    heightClass: 'md:mt-0',
    topAccentClass: 'border-t-2 border-t-[#9EE600]',
    rankColorClass: 'text-[#9EE600]',
    label: 'Vainqueur',
  },
  {
    position: 3,
    orderClass: 'order-3 md:order-3',
    heightClass: 'md:mt-10',
    topAccentClass: 'border-t-2 border-t-[#FF6A00]',
    rankColorClass: 'text-[#FF6A00]',
    label: '3e place',
  },
];

export function LastRacePodium({ race, topThree }: LastRacePodiumProps) {
  if (!race || topThree.length === 0) {
    return (
      <section
        aria-labelledby="podium-heading"
        className="rounded-lg border border-white/10 bg-[#0E0F13] p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-[#9EE600]" />
            <h2
              id="podium-heading"
              className="font-display text-2xl font-extrabold uppercase tracking-wide text-white"
            >
              Podium de la dernière course
            </h2>
          </div>
          <span className="text-xs text-slate-500">Top 3 officiel</span>
        </div>
        <p className="mt-3 text-sm text-slate-400">
          Le podium des trois premiers s’affichera automatiquement ici dès qu’une course
          disposera de résultats enregistrés dans Supabase.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="podium-heading"
      className="rounded-lg border border-white/10 bg-[#0E0F13] p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9EE600]">
            <Trophy className="h-3.5 w-3.5" />
            <span>Podium de la dernière course</span>
          </div>
          <h2
            id="podium-heading"
            className="mt-1 font-display text-2xl font-extrabold uppercase tracking-wide text-white"
          >
            {race.title}
          </h2>
        </div>

        <div className="text-right text-xs text-slate-400">
          <div className="font-medium text-slate-200">
            {race.track_name} · {race.car_class}
          </div>
          <div className="mt-0.5 font-mono tabular-nums text-slate-500">
            {formatDateFr(race.race_date)}
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 items-end gap-4 md:grid-cols-3">
        {PODIUM_LAYOUT.map((step, index) => {
          const entry = topThree.find((r) => r.position === step.position);

          if (!entry) {
            return (
              <div
                key={step.position}
                className={`${step.orderClass} ${step.heightClass} flex flex-col justify-between rounded-lg border border-white/10 ${step.topAccentClass} bg-[#07070A] p-5 opacity-55`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-display text-3xl font-extrabold ${step.rankColorClass}`}>
                    P{step.position}
                  </span>
                  <span className="text-xs text-slate-500">{step.label}</span>
                </div>
                <div className="mt-6 text-xs text-slate-500">Position non classée</div>
              </div>
            );
          }

          const driverName = entry.driver?.steam_name || entry.driver_steam_id;
          const carName = entry.car
            ? `${entry.car.manufacturer} ${entry.car.name}`.trim()
            : 'Voiture non renseignée';

          return (
            <motion.article
              key={entry.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.3,
                delay: index * 0.06,
                ease: [0.16, 1, 0.3, 1],
              }}
              className={`${step.orderClass} ${step.heightClass} flex flex-col justify-between rounded-lg border border-white/12 ${step.topAccentClass} ${
                step.position === 1 ? 'bg-[#131720]' : 'bg-[#090A0E]'
              } p-5`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className={`font-display text-4xl font-extrabold leading-none ${step.rankColorClass}`}>
                      P{step.position}
                    </span>
                    <span className="text-xs font-medium text-slate-400">{step.label}</span>
                  </div>

                  {step.position === 1 ? (
                    <Trophy className="h-5 w-5 text-[#9EE600]" aria-hidden="true" />
                  ) : (
                    <Award
                      className={`h-4 w-4 ${
                        step.position === 2 ? 'text-slate-300' : 'text-[#FF6A00]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="mt-5 flex items-center gap-3.5">
                  {entry.driver?.avatar_url ? (
                    <img
                      src={entry.driver.avatar_url}
                      alt={driverName}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded border border-white/15 object-cover shrink-0"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded border border-white/15 bg-[#15171E] font-display text-lg font-bold text-white shrink-0">
                      {driverName.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0">
                    <h3 className="truncate font-display text-xl font-bold uppercase text-white">
                      {driverName}
                    </h3>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                      {entry.driver?.car_number !== null &&
                        entry.driver?.car_number !== undefined && (
                          <>
                            <span className="font-mono tabular-nums text-slate-200">
                              #{entry.driver.car_number}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                      <span className="truncate">{carName}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-3.5 text-xs">
                <div>
                  <div className="text-slate-500">Meilleur tour</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums text-[#9EE600]">
                    {formatLapTime(entry.best_lap_ms)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Écart</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                    {entry.position === 1 ? 'Leader' : formatGap(entry.gap_ms)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">Points</div>
                  <div className="mt-0.5 font-mono font-bold tabular-nums text-white">
                    {entry.points}
                  </div>
                </div>
              </div>
            </motion.article>
          );
        })}
      </div>
    </section>
  );
}
