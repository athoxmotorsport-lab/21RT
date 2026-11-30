import { useState } from 'react';
import { Camera, ImageIcon, X } from 'lucide-react';
import type { Race, RaceMedia } from '../types/racing';
import { formatDateFr } from '../utils/formatters';

interface MediaViewProps {
  media: RaceMedia[];
  races: Race[];
}

export function MediaView({ media, races }: MediaViewProps) {
  const [selectedRaceId, setSelectedRaceId] = useState<string>('all');
  const [lightboxItem, setLightboxItem] = useState<RaceMedia | null>(null);

  const filteredMedia =
    selectedRaceId === 'all'
      ? media
      : media.filter((item) => item.race_id === selectedRaceId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-white">
            Galerie Médias des Courses
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Photos officielles et moments forts publiés par le fondateur
          </p>
        </div>

        {races.length > 0 && (
          <select
            value={selectedRaceId}
            onChange={(e) => setSelectedRaceId(e.target.value)}
            aria-label="Filtrer par course"
            className="rounded border border-white/15 bg-[#0E0F13] px-3.5 py-2 text-xs font-semibold text-white focus:border-[#9EE600] focus:outline-none"
          >
            <option value="all">Toutes les courses</option>
            {races.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} ({r.track_name})
              </option>
            ))}
          </select>
        )}
      </div>

      {filteredMedia.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#0E0F13] p-8">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[#FF6A00]">
            <Camera className="h-4 w-4" />
            <span>Aucune photo publiée pour le moment</span>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            Le fondateur peut ajouter des photos et médias associés aux courses depuis son espace
            Fondateur.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMedia.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxItem(item)}
              className="group relative overflow-hidden rounded-lg border border-white/10 bg-[#0E0F13] text-left transition-colors hover:border-[#9EE600]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9EE600]"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#15171E]">
                <img
                  src={item.image_url}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <h2 className="font-display text-lg font-bold uppercase text-white">
                    {item.title}
                  </h2>
                  <div className="mt-0.5 text-xs text-slate-300">
                    {item.race?.title ? `${item.race.title} · ` : ''}
                    {formatDateFr(item.created_at)}
                  </div>
                </div>
              </div>
              {item.caption && (
                <div className="p-4 text-xs leading-relaxed text-slate-400 line-clamp-2">
                  {item.caption}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Lightbox modal */}
      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-6 backdrop-blur-sm"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden rounded-lg border border-white/15 bg-[#0E0F13]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <ImageIcon className="h-4 w-4 text-[#9EE600]" />
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  {lightboxItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Fermer l’aperçu"
                className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={lightboxItem.image_url}
              alt={lightboxItem.title}
              referrerPolicy="no-referrer"
              className="max-h-[72vh] w-full bg-black object-contain"
            />
            {(lightboxItem.caption || lightboxItem.race) && (
              <div className="border-t border-white/10 px-5 py-4 text-sm text-slate-300">
                {lightboxItem.race && (
                  <div className="text-xs font-semibold text-[#9EE600]">
                    {lightboxItem.race.title} — {lightboxItem.race.track_name}
                  </div>
                )}
                {lightboxItem.caption && <p className="mt-1">{lightboxItem.caption}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
