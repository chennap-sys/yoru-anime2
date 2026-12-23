// ============================================================
// YORU — WeeklySchedule
// Calendrier hebdomadaire des animes en cours de diffusion.
// Données : Tenrai broadcast.day (en anglais) → traduit en FR.
// ============================================================

import Link from 'next/link'
import { ImageWithFallback } from '@/components/ui/ImageWithFallback'
import type { TenraiAnime } from '@/lib/tenrai/types'

// ── Mapping jour Tenrai → index + label français ─────────────

const DAY_MAP: Record<string, { index: number; label: string; short: string }> = {
  Mondays:    { index: 0, label: 'Lundi',    short: 'LUN' },
  Tuesdays:   { index: 1, label: 'Mardi',    short: 'MAR' },
  Wednesdays: { index: 2, label: 'Mercredi', short: 'MER' },
  Thursdays:  { index: 3, label: 'Jeudi',    short: 'JEU' },
  Fridays:    { index: 4, label: 'Vendredi', short: 'VEN' },
  Saturdays:  { index: 5, label: 'Samedi',   short: 'SAM' },
  Sundays:    { index: 6, label: 'Dimanche', short: 'DIM' },
}

const DAYS_ORDER = ['Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays','Sundays']

// Jour actuel (0 = lundi pour notre UI)
function getTodayIndex(): number {
  const jsDay = new Date().getDay() // 0=dim, 1=lun...
  return jsDay === 0 ? 6 : jsDay - 1
}

interface WeeklyScheduleProps {
  animes: TenraiAnime[]
}

export function WeeklySchedule({ animes }: WeeklyScheduleProps) {
  const todayIndex = getTodayIndex()

  // Regrouper les animes par jour
  const byDay: Record<string, TenraiAnime[]> = {}
  for (const day of DAYS_ORDER) {
    byDay[day] = []
  }
  const unknown: TenraiAnime[] = []

  for (const anime of animes) {
    const day = anime.broadcast?.day
    if (day && byDay[day]) {
      byDay[day].push(anime)
    } else {
      unknown.push(anime)
    }
  }

  return (
    <div className="space-y-6">
      {/* Onglets jours */}
      <div className="grid grid-cols-7 gap-1 rounded-xl bg-yoru-surface border border-white/10 p-1">
        {DAYS_ORDER.map((day, i) => {
          const info = DAY_MAP[day]
          const count = byDay[day].length
          const isToday = i === todayIndex
          return (
            <a
              key={day}
              href={`#day-${i}`}
              className={`flex flex-col items-center py-2 px-1 rounded-lg text-center transition-all ${
                isToday
                  ? 'bg-yoru-pink text-white'
                  : 'text-white/50 hover:text-white hover:bg-white/5'
              }`}
            >
              <span className="text-xs font-bold tracking-wide">{info.short}</span>
              {count > 0 && (
                <span className={`mt-0.5 text-xs rounded-full px-1.5 py-0.5 font-semibold ${
                  isToday ? 'bg-white/20 text-white' : 'bg-white/10 text-white/60'
                }`}>
                  {count}
                </span>
              )}
            </a>
          )
        })}
      </div>

      {/* Colonnes par jour */}
      <div className="space-y-8">
        {DAYS_ORDER.map((day, i) => {
          const info = DAY_MAP[day]
          const episodes = byDay[day]
          const isToday = i === todayIndex

          return (
            <section key={day} id={`day-${i}`} className="space-y-3 scroll-mt-6">
              <div className="flex items-center gap-3">
                <h3 className={`text-lg font-bold ${isToday ? 'text-yoru-pink' : 'text-white'}`}>
                  {info.label}
                </h3>
                {isToday && (
                  <span className="text-xs bg-yoru-pink/20 text-yoru-pink px-2 py-0.5 rounded-full font-semibold">
                    Aujourd&apos;hui
                  </span>
                )}
                {episodes.length === 0 && (
                  <span className="text-white/20 text-sm">— aucune diffusion</span>
                )}
              </div>

              {episodes.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                  {episodes.map(anime => {
                    const img = anime.images?.jpg?.image_url ?? null
                    const time = anime.broadcast?.time ?? null

                    return (
                      <Link
                        key={anime.mal_id}
                        href={`/anime/${anime.mal_id}`}
                        className="group flex flex-col rounded-xl overflow-hidden bg-yoru-surface border border-white/10 hover:border-yoru-pink transition-all"
                      >
                        {/* Poster */}
                        <div className="relative aspect-[2/3] bg-black/40 overflow-hidden">
                          <ImageWithFallback
                            src={img}
                            alt={anime.title}
                            fill
                            className="object-cover opacity-90 group-hover:opacity-100 group-hover:scale-105 transition-all duration-300"
                          />
                          {time && (
                            <div className="absolute bottom-1.5 right-1.5 bg-black/70 text-white/80 text-xs px-1.5 py-0.5 rounded font-mono">
                              {time}
                            </div>
                          )}
                          {anime.score && (
                            <div className="absolute top-1.5 left-1.5 bg-yoru-pink/90 text-white text-xs px-1.5 py-0.5 rounded font-semibold">
                              ★ {anime.score.toFixed(1)}
                            </div>
                          )}
                        </div>

                        {/* Titre */}
                        <div className="p-2">
                          <p className="text-white text-xs font-medium line-clamp-2 leading-tight">
                            {anime.title_english ?? anime.title}
                          </p>
                          {anime.broadcast?.string && (
                            <p className="text-white/30 text-xs mt-0.5 truncate">
                              {anime.broadcast.string}
                            </p>
                          )}
                        </div>
                      </Link>
                    )
                  })}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
