import { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import type { Race } from '../types/racing';
import { formatDateFr } from '../utils/formatters';

interface RaceCalendarProps {
  races: Race[];
  selectedRaceId: string;
  onSelectRace: (raceId: string) => void;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function RaceCalendar({ races, selectedRaceId, onSelectRace }: RaceCalendarProps) {
  const initialMonth = useMemo(() => {
    const upcoming = races
      .filter((r) => r.status === 'upcoming')
      .sort((a, b) => new Date(a.race_date).getTime() - new Date(b.race_date).getTime())[0];
    const refDate = upcoming ? new Date(upcoming.race_date) : new Date();
    return new Date(refDate.getFullYear(), refDate.getMonth(), 1);
  }, [races]);

  const [currentMonth, setCurrentMonth] = useState<Date>(initialMonth);
  const [focusedDateKey, setFocusedDateKey] = useState<string | null>(null);

  const racesByDate = useMemo(() => {
    const map = new Map<string, Race[]>();
    for (const race of races) {
      const parsed = new Date(race.race_date);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = toDateKey(parsed);
      const list = map.get(key) || [];
      list.push(race);
      map.set(key, list);
    }
    return map;
  }, [races]);

  const calendarCells = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const cells: Array<{
      date: Date;
      dateKey: string;
      inCurrentMonth: boolean;
      dayRaces: Race[];
    }> = [];

    for (let i = startOffset - 1; i >= 0; i -= 1) {
      const d = new Date(year, month, -i);
      const key = toDateKey(d);
      cells.push({
        date: d,
        dateKey: key,
        inCurrentMonth: false,
        dayRaces: racesByDate.get(key) || [],
      });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const d = new Date(year, month, day);
      const key = toDateKey(d);
      cells.push({
        date: d,
        dateKey: key,
        inCurrentMonth: true,
        dayRaces: racesByDate.get(key) || [],
      });
    }

    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const needed = 7 - remainder;
      for (let i = 1; i <= needed; i += 1) {
        const d = new Date(year, month + 1, i);
        const key = toDateKey(d);
        cells.push({
          date: d,
          dateKey: key,
          inCurrentMonth: false,
          dayRaces: racesByDate.get(key) || [],
        });
      }
    }

    return cells;
  }, [currentMonth, racesByDate]);

  const monthRaces = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    return races
      .filter((r) => {
        const d = new Date(r.race_date);
        return !Number.isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month;
      })
      .sort((a, b) => new Date(a.race_date).getTime() - new Date(b.race_date).getTime());
  }, [currentMonth, races]);

  const monthLabel = useMemo(() => {
    const label = new Intl.DateTimeFormat('fr-FR', {
      month: 'long',
      year: 'numeric',
    }).format(currentMonth);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [currentMonth]);

  const todayKey = toDateKey(new Date());

  const handlePrevMonth = () => {
    setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    setFocusedDateKey(null);
  };

  const handleNextMonth = () => {
    setCurrentMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    setFocusedDateKey(null);
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setFocusedDateKey(toDateKey(now));
  };

  const statusText = (status: Race['status']) => {
    if (status === 'completed') return 'Terminé';
    if (status === 'upcoming') return 'À venir';
    return 'Annulé';
  };

  const statusColor = (status: Race['status']) => {
    if (status === 'completed') return 'text-[#9EE600]';
    if (status === 'upcoming') return 'text-[#FF6A00]';
    return 'text-slate-500';
  };

  const focusedRaces = focusedDateKey ? racesByDate.get(focusedDateKey) || [] : [];

  return (
    <section
      aria-labelledby="race-calendar-heading"
      className="rounded-lg border border-white/10 bg-[#0E0F13] p-6"
    >
      {/* Header & Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FF6A00]">
            <CalendarIcon className="h-3.5 w-3.5" />
            <span>Calendrier des courses</span>
          </div>
          <h2
            id="race-calendar-heading"
            className="mt-1 font-display text-2xl font-extrabold uppercase tracking-wide text-white"
          >
            {monthLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="font-semibold text-[#FF6A00]">À venir</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#9EE600]">Terminé</span>
          </div>

          <div className="flex items-center gap-1 rounded border border-white/10 bg-[#07070A] p-1">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Mois précédent"
              className="rounded p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="rounded px-3 py-1 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
            >
              Aujourd’hui
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Mois suivant"
              className="rounded p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Calendar Grid */}
        <div className="lg:col-span-8">
          <div className="grid grid-cols-7 border-b border-white/10 pb-2 text-center text-xs font-semibold uppercase tracking-wider text-slate-500">
            {WEEKDAYS.map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell) => {
              const hasRace = cell.dayRaces.length > 0;
              const primaryRace = cell.dayRaces[0];
              const isSelectedRace =
                hasRace && cell.dayRaces.some((r) => r.id === selectedRaceId);
              const isFocused = focusedDateKey === cell.dateKey;
              const isToday = cell.dateKey === todayKey;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setFocusedDateKey(cell.dateKey);
                    if (primaryRace) {
                      onSelectRace(primaryRace.id);
                    }
                  }}
                  className={`min-h-[76px] rounded border p-2 text-left transition-colors flex flex-col justify-between ${
                    isSelectedRace || isFocused
                      ? 'border-[#9EE600] bg-[#141821]'
                      : hasRace
                      ? 'border-white/20 bg-[#11131A] hover:border-white/35'
                      : 'border-white/5 bg-[#07070A] hover:border-white/15'
                  } ${!cell.inCurrentMonth ? 'opacity-40' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isToday ? 'font-bold text-[#9EE600]' : 'text-slate-400'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>
                  </div>

                  {hasRace && primaryRace && (
                    <div className="mt-1 space-y-0.5">
                      <div className="truncate text-[11px] font-semibold text-white">
                        {primaryRace.title}
                      </div>
                      <div className={`text-[10px] font-semibold ${statusColor(primaryRace.status)}`}>
                        {statusText(primaryRace.status)}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Sidebar: Races scheduled in the displayed month */}
        <div className="lg:col-span-4 flex flex-col justify-between gap-4 border-t border-white/10 pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <div>
            <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
              Courses de {monthLabel}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Sélectionnez une manche pour consulter les détails et résultats
            </p>

            {monthRaces.length === 0 ? (
              <div className="mt-4 rounded border border-white/10 bg-[#07070A] p-4 text-xs text-slate-500">
                Aucune course programmée sur ce mois.
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {monthRaces.map((race) => {
                  const isSelected = race.id === selectedRaceId;
                  const raceDateObj = new Date(race.race_date);
                  const dateKey = toDateKey(raceDateObj);
                  const formattedDay = new Intl.DateTimeFormat('fr-FR', {
                    weekday: 'short',
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(raceDateObj);

                  return (
                    <button
                      key={race.id}
                      type="button"
                      onClick={() => {
                        setFocusedDateKey(dateKey);
                        onSelectRace(race.id);
                      }}
                      className={`w-full rounded border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-[#9EE600] bg-[#141821]'
                          : 'border-white/10 bg-[#07070A] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono capitalize tabular-nums text-slate-300">
                          {formattedDay}
                        </span>
                        <span className={`font-semibold ${statusColor(race.status)}`}>
                          {statusText(race.status)}
                        </span>
                      </div>

                      <div className="mt-1.5 truncate text-sm font-semibold text-white">
                        {race.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                        <Flag className="h-3 w-3 text-[#9EE600] shrink-0" />
                        <span className="truncate">
                          {race.track_name} · {race.car_class}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {focusedDateKey && focusedRaces.length > 0 && (
            <div className="rounded border border-white/10 bg-[#07070A] p-3 text-xs text-slate-300">
              <div className="font-semibold text-white">{focusedRaces[0].title}</div>
              <div className="mt-1 font-mono tabular-nums text-slate-400">
                {formatDateFr(focusedRaces[0].race_date)}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
