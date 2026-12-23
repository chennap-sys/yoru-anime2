// ============================================================
// YORU — Catalog_Service + Pagination_Service
// Requirements: 1.1, 1.2, 1.3, 1.6, 1.7, 4.2
// ============================================================

import { tenraiFetch } from './client'
import type {
  TenraiAnime,
  TenraiEpisode,
  TenraiRelation,
  TenraiPaginatedResponse,
  TenraiSingleResponse,
  CatalogueQuery,
  CataloguePage,
  EpisodePage,
  ApiResult,
} from './types'

const DEFAULT_PAGE_SIZE = 24
const EPISODE_PAGE_SIZE = 50

// ---- Pagination helper (Pagination_Service) ----
export function buildCataloguePage(
  items: TenraiAnime[],
  total: number,
  page: number,
  pageSize: number
): CataloguePage {
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  }
}

const STATUS_TO_TENRAI: Record<string, string> = {
  ongoing:  'airing',
  finished: 'complete',
  upcoming: 'upcoming',
  airing:   'airing',
  complete: 'complete',
}

const SORT_TO_TENRAI: Record<string, string> = {
  title:      'title',
  popularity: 'popularity',
  rating:     'score',
  score:      'score',
  start_date: 'start_date',
  rank:       'rank',
}

// ---- Catalog_Service ----

export async function listAnime(query: CatalogueQuery): Promise<ApiResult<CataloguePage>> {
  const page  = query.page  ?? 1
  const limit = query.limit ?? DEFAULT_PAGE_SIZE

  const params: Record<string, string> = {
    page:  String(page),
    limit: String(limit),
  }
  if (query.q)      params.q          = query.q
  if (query.genre)  params.genres     = query.genre   // Jikan genre ID
  if (query.type)   params.type       = query.type
  if (query.year)   params.start_date = `${query.year}-01-01`
  if (query.status) params.status     = STATUS_TO_TENRAI[query.status] ?? query.status
  if (query.sort)   params.order_by   = SORT_TO_TENRAI[query.sort]    ?? query.sort

  const result = await tenraiFetch<TenraiPaginatedResponse<TenraiAnime>>('/anime', params)
  if (result.error) return result

  const body = result.data
  return {
    data: buildCataloguePage(
      body.data ?? [],
      body.pagination?.items?.total ?? body.data?.length ?? 0,
      body.pagination?.current_page ?? page,
      limit
    ),
    error: null,
  }
}

export async function getAnimeById(id: number): Promise<ApiResult<TenraiAnime>> {
  const result = await tenraiFetch<TenraiSingleResponse<TenraiAnime>>(`/anime/${id}`)
  if (result.error) return result
  return { data: result.data.data, error: null }
}

export async function getAnimeRelations(id: number): Promise<ApiResult<TenraiRelation[]>> {
  const result = await tenraiFetch<{ data: TenraiRelation[] }>(`/anime/${id}/relations`)
  if (result.error) return result
  return { data: result.data.data, error: null }
}

export async function getSeasonEpisodes(
  animeId: number,
  page: number = 1
): Promise<ApiResult<EpisodePage>> {
  const result = await tenraiFetch<TenraiPaginatedResponse<TenraiEpisode>>(
    `/anime/${animeId}/episodes`,
    { page: String(page) }
  )
  if (result.error) return result

  const body = result.data
  const total      = body.pagination?.items?.total      ?? body.data?.length ?? 0
  const totalPages = body.pagination?.last_visible_page ?? 1
  const currentPage = body.pagination?.current_page     ?? page

  return {
    data: {
      items:      body.data ?? [],
      total,
      page:       currentPage,
      pageSize:   EPISODE_PAGE_SIZE,
      totalPages,
    },
    error: null,
  }
}

export async function getTopAnime(limit = 24): Promise<ApiResult<TenraiAnime[]>> {
  const result = await tenraiFetch<TenraiPaginatedResponse<TenraiAnime>>(
    '/top/anime',
    { limit: String(limit) }
  )
  if (result.error) return result
  return { data: result.data.data, error: null }
}

export async function getCurrentSeasonAnime(): Promise<ApiResult<TenraiAnime[]>> {
  const result = await tenraiFetch<TenraiPaginatedResponse<TenraiAnime>>('/seasons/now')
  if (result.error) return result
  return { data: result.data.data, error: null }
}

export async function getSchedule(): Promise<ApiResult<TenraiAnime[]>> {
  // Récupère les animes en cours de diffusion avec leur jour de broadcast
  const result = await tenraiFetch<TenraiPaginatedResponse<TenraiAnime>>(
    '/anime',
    { status: 'airing', limit: '25', order_by: 'score', sort: 'desc' }
  )
  if (result.error) return result
  return { data: result.data.data ?? [], error: null }
}
