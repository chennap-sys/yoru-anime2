// ============================================================
// YORU — Catalogue page (ISR, 24 animes per page)
// Requirements: 1.6, 1.7, 2.6, 2.7, 15.9
// ============================================================

import { Suspense } from 'react'
import Link from 'next/link'
import { listAnime } from '@/lib/tenrai/catalogue'
import { SearchBar } from '@/components/catalogue/SearchBar'
import { FilterBar } from '@/components/catalogue/FilterBar'
import { CatalogueGrid } from '@/components/catalogue/CatalogueGrid'
import { Spinner } from '@/components/ui/Spinner'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import type { CatalogueQuery, TenraiAnime } from '@/lib/tenrai/types'

export const revalidate = 300

const PAGE_SIZE = 24

interface SearchParams {
  page?:   string | string[]
  q?:      string | string[]
  genre?:  string | string[]
  type?:   string | string[]
  year?:   string | string[]
  status?: string | string[]
  sort?:   string | string[]
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

function buildHref(page: number, sp: SearchParams): string {
  const p = new URLSearchParams()
  const add = (k: string, v: string | string[] | undefined) => {
    const val = first(v)
    if (val) p.set(k, val)
  }
  add('q', sp.q)
  add('genre', sp.genre)
  add('type', sp.type)
  add('year', sp.year)
  add('status', sp.status)
  add('sort', sp.sort)
  if (page > 1) p.set('page', String(page))
  const qs = p.toString()
  return qs ? `/catalogue?${qs}` : '/catalogue'
}

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const rawPage = Number(first(searchParams.page) ?? '1')
  const page    = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1
  const rawYear = Number(first(searchParams.year))
  const year    = Number.isFinite(rawYear) && rawYear >= 1900 ? rawYear : undefined

  const rawStatus = first(searchParams.status)
  const rawSort   = first(searchParams.sort)
  const rawType   = first(searchParams.type)
  const rawGenre  = first(searchParams.genre) // Jikan genre ID

  const query: CatalogueQuery = {
    page,
    limit: PAGE_SIZE,
    q:      first(searchParams.q) || undefined,
    genre:  rawGenre || undefined,
    type:   rawType  || undefined,
    year,
    status:
      rawStatus === 'ongoing' || rawStatus === 'finished' || rawStatus === 'upcoming' ||
      rawStatus === 'airing'  || rawStatus === 'complete' || rawStatus === 'upcoming'
        ? rawStatus as CatalogueQuery['status']
        : undefined,
    sort:
      rawSort === 'title' || rawSort === 'popularity' || rawSort === 'rating' ||
      rawSort === 'score' || rawSort === 'start_date' || rawSort === 'rank'
        ? rawSort as CatalogueQuery['sort']
        : undefined,
  }

  const { data, error } = await listAnime(query)

  const items: TenraiAnime[] = data?.items ?? []
  const totalPages  = data?.totalPages ?? 1
  const currentPage = data?.page ?? page
  const prevHref = currentPage > 1 ? buildHref(currentPage - 1, searchParams) : null
  const nextHref = currentPage < totalPages ? buildHref(currentPage + 1, searchParams) : null

  const hasFilters = !!(rawGenre || rawType || rawStatus || year || rawSort || first(searchParams.q))

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-7xl px-4 space-y-6">

        <header className="space-y-2">
          <h1 className="text-3xl font-bold text-white">Catalogue</h1>
          {data && (
            <p className="text-white/40 text-sm">
              {data.total.toLocaleString('fr-FR')} anime{data.total > 1 ? 's' : ''} trouvé{data.total > 1 ? 's' : ''}
            </p>
          )}
        </header>

        {/* Barre de recherche */}
        <SearchBar />

        {/* Filtres — composant client, Suspense requis car useSearchParams */}
        <Suspense fallback={null}>
          <FilterBar />
        </Suspense>

        {/* Résultats */}
        {error ? (
          <ErrorMessage message="Impossible de charger le catalogue pour le moment. Réessayez plus tard." />
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center py-20 space-y-3">
            <span className="text-5xl">🌙</span>
            <p className="text-white/50">Aucun anime ne correspond à ces filtres.</p>
            {hasFilters && (
              <Link href="/catalogue" className="text-yoru-pink hover:underline text-sm">
                Réinitialiser les filtres
              </Link>
            )}
          </div>
        ) : (
          <>
            <CatalogueGrid animes={items} />

            {/* Pagination */}
            <nav className="flex items-center justify-center gap-6 pt-4" aria-label="Pagination">
              {prevHref ? (
                <Link href={prevHref} className="rounded-lg bg-yoru-surface border border-white/10 px-4 py-2 text-sm font-semibold text-white hover:border-yoru-pink transition">
                  ← Précédent
                </Link>
              ) : (
                <span className="rounded-lg bg-yoru-surface/50 border border-white/5 px-4 py-2 text-sm font-semibold text-white/30">
                  ← Précédent
                </span>
              )}
              <span className="text-sm text-white/60">
                {currentPage} / {Math.max(totalPages, 1)}
              </span>
              {nextHref ? (
                <Link href={nextHref} className="rounded-lg bg-yoru-surface border border-white/10 px-4 py-2 text-sm font-semibold text-white hover:border-yoru-pink transition">
                  Suivant →
                </Link>
              ) : (
                <span className="rounded-lg bg-yoru-surface/50 border border-white/5 px-4 py-2 text-sm font-semibold text-white/30">
                  Suivant →
                </span>
              )}
            </nav>
          </>
        )}
      </div>
    </main>
  )
}
