// ============================================================
// YORU — Calendrier de diffusion hebdomadaire (ISR)
// Données : animes en cours depuis Tenrai (broadcast.day)
// ============================================================

import { getSchedule } from '@/lib/tenrai/catalogue'
import { WeeklySchedule } from '@/components/catalogue/WeeklySchedule'
import { ErrorMessage } from '@/components/ui/ErrorMessage'

export const revalidate = 3600 // 1h — les horaires changent peu

export default async function CalendrierPage() {
  const { data: animes, error } = await getSchedule()

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-7xl px-4 space-y-8">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold text-white">Calendrier de diffusion</h1>
          <p className="text-white/40 text-sm">
            Animes en cours — horaires en heure japonaise (JST)
          </p>
        </header>

        {error ? (
          <ErrorMessage message="Impossible de charger le calendrier pour le moment." />
        ) : (
          <WeeklySchedule animes={animes ?? []} />
        )}
      </div>
    </main>
  )
}
