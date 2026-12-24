// ============================================================
// YORU — Anime detail page (ISR)
// Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 16.3
// ============================================================

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getAnimeById, getAnimeRelations } from '@/lib/tenrai/catalogue'
import { createServerClient } from '@/lib/supabase/server'
import { ImageWithFallback } from '@/components/ui/ImageWithFallback'
import { Badge } from '@/components/ui/Badge'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import VideoPlayer from '@/components/player/VideoPlayer'
import EpisodePicker from '@/components/player/EpisodePicker'
import { FavoriteButton } from '@/components/favorites/FavoriteButton'
import type { TenraiAnime, TenraiRelation } from '@/lib/tenrai/types'

export const revalidate = 300

function statusLabel(status: TenraiAnime['status']): 'EN COURS' | 'TERMINÉ' | 'À VENIR' {
  if (status === 'Currently Airing') return 'EN COURS'
  if (status === 'Finished Airing') return 'TERMINÉ'
  return 'À VENIR'
}

export default async function AnimeDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const animeId = Number(params.id)
  if (!Number.isFinite(animeId)) notFound()

  const [tenraiResult, relationsResult] = await Promise.all([
    getAnimeById(animeId),
    getAnimeRelations(animeId),
  ])

  const { data: anime, error } = tenraiResult
  if (error || !anime) notFound()

  const relations: TenraiRelation[] = relationsResult.data ?? []

  // Chercher l'entrée Supabase correspondant à ce mal_id (pour EpisodePicker)
  const supabase = createServerClient()
  const { data: dbAnime } = await supabase
    .from('anime')
    .select('id')
    .eq('tenrai_id', animeId)
    .maybeSingle()

  const animeDbId: number | null = (dbAnime as { id?: number } | null)?.id ?? null

  // Read initial favorite state for authenticated users
  const { data: { user } } = await supabase.auth.getUser()
  const isAuthenticated = !!user

  let initialFavorited: boolean | null = false
  if (user) {
    const { data: wl } = await supabase
      .from('watchlist')
      .select('favorite')
      .eq('user_id', user.id)
      .eq('anime_id', animeId)
      .maybeSingle()
    initialFavorited = (wl as { favorite?: boolean } | null)?.favorite ?? false
  }

  const cover = anime.images?.jpg?.large_image_url ?? anime.images?.jpg?.image_url ?? null
  const poster = anime.images?.jpg?.image_url ?? cover
  const studios = anime.studios?.map(s => s.name) ?? []

  return (
    <main className="min-h-screen bg-yoru-bg">
      {/* Cover banner — hauteur réduite pour ne pas cacher le contenu */}
      <section className="relative h-40 sm:h-52 w-full overflow-hidden bg-yoru-surface">
        <div className="absolute inset-0">
          <ImageWithFallback src={cover} alt={`Bannière de ${anime.title}`} fill className="object-cover opacity-30" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-yoru-bg via-yoru-bg/70 to-transparent" aria-hidden />
      </section>

      <div className="mx-auto max-w-7xl px-4 -mt-20 pb-16">
        <div className="flex flex-col sm:flex-row gap-6">
          {/* Poster — taille réduite */}
          <div className="relative w-36 sm:w-44 shrink-0 aspect-[2/3] rounded-xl overflow-hidden bg-yoru-surface border border-white/10 shadow-2xl">
            <ImageWithFallback src={poster} alt={`Affiche de ${anime.title}`} fill className="object-cover" />
          </div>

          {/* Titles + badges */}
          <div className="space-y-4 pt-20 sm:pt-28">
            <div className="space-y-1">
              <h1 className="text-3xl sm:text-4xl font-bold text-white">{anime.title}</h1>
              {anime.title_english && anime.title_english !== anime.title && (
                <p className="text-white/60 text-sm">EN — {anime.title_english}</p>
              )}
              {anime.title_japanese && (
                <p className="text-white/60 text-sm">JA — {anime.title_japanese}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge label={statusLabel(anime.status)} color={anime.airing ? 'green' : 'gray'} />
              {anime.type && <Badge label={anime.type} color="pink" />}
              {anime.year && <Badge label={String(anime.year)} color="gray" />}
              {anime.score !== null && anime.score !== undefined && (
                <Badge label={`★ ${anime.score.toFixed(1)}`} color="violet" />
              )}
            </div>

            <FavoriteButton
              animeId={animeId}
              initialFavorited={initialFavorited}
              isAuthenticated={isAuthenticated}
            />

            <p className="text-white/70 text-sm">
              {anime.episodes !== null && anime.episodes !== undefined
                ? `${anime.episodes} épisode${anime.episodes > 1 ? 's' : ''}`
                : 'Nombre d&apos;épisodes inconnu'}
            </p>

            {studios.length > 0 && (
              <p className="text-white/70 text-sm">
                Studios : <span className="text-white">{studios.join(', ')}</span>
              </p>
            )}
          </div>
        </div>

        {/* Synopsis */}
        {anime.synopsis && (
          <section className="mt-10 space-y-3">
            <h2 className="text-xl font-bold text-white">Synopsis</h2>
            <p className="text-white/70 leading-relaxed whitespace-pre-line">{anime.synopsis}</p>
          </section>
        )}

        {/* Genres */}
        {anime.genres.length > 0 && (
          <section className="mt-10 space-y-3">
            <h2 className="text-xl font-bold text-white">Genres</h2>
            <div className="flex flex-wrap gap-2">
              {anime.genres.map(g => (
                <Badge key={g.mal_id} label={g.name} color="violet" />
              ))}
            </div>
          </section>
        )}

        {/* Lecteur vidéo — toujours en mode TRAILER sur la fiche anime (pas d'épisode) */}
        <section className="mt-10 space-y-3">
          <h2 className="text-xl font-bold text-white">Trailer</h2>
          <VideoPlayer
            sourceType="TRAILER"
            trailer={anime.trailer}
          />
        </section>

        {/* Bouton Regarder — pointe vers la nouvelle URL Tenrai-only */}
        {anime.episodes && anime.episodes > 0 && (
          <section className="mt-6">
            <a
              href={`/anime/${animeId}/episode/1`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-yoru-pink text-white font-semibold hover:bg-yoru-pink-light transition text-sm"
            >
              ▶ Regarder l&apos;épisode 1
            </a>
          </section>
        )}

        {/* EpisodePicker Supabase — affiché seulement si l'anime est en BDD */}
        {animeDbId !== null && (
          <section className="mt-10 space-y-3">
            <h2 className="text-xl font-bold text-white">Épisodes</h2>
            <EpisodePicker animeDbId={animeDbId} animeId={animeId} />
          </section>
        )}

        {/* Relations */}
        {relations.length > 0 && (
          <section className="mt-10 space-y-3">
            <h2 className="text-xl font-bold text-white">Œuvres liées</h2>
            {relationsResult.error ? (
              <ErrorMessage message="Impossible de charger les œuvres liées." />
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {relations.flatMap(rel =>
                  rel.entry.map(entry => (
                    <li key={`${rel.relation}-${entry.mal_id}`}>
                      <Link
                        href={`/anime/${entry.mal_id}`}
                        className="block rounded-xl bg-yoru-surface border border-white/10 px-4 py-3 hover:border-yoru-pink transition"
                      >
                        <span className="block text-xs uppercase tracking-wide text-yoru-violet-light">{rel.relation}</span>
                        <span className="block text-white font-medium">{entry.name}</span>
                        <span className="block text-white/50 text-xs">{entry.type}</span>
                      </Link>
                    </li>
                  ))
                )}
              </ul>
            )}
          </section>
        )}
      </div>
    </main>
  )
}
