// ============================================================
// YORU — Tenrai API Type Definitions (Jikan v4 compatible)
// Requirements: 1.1, 18.6
// ============================================================

// Image URLs
export interface TenraiImages {
  jpg: {
    image_url: string | null
    small_image_url: string | null
    large_image_url: string | null
  }
  webp?: {
    image_url: string | null
    small_image_url: string | null
    large_image_url: string | null
  }
}

// Genre / demographic / theme tags
export interface TenraiTag {
  mal_id: number
  type: string
  name: string
  url: string
}

// Studio / producer info
export interface TenraiStudio {
  mal_id: number
  type: string
  name: string
  url: string
}

export interface TenraiBroadcast {
  day: string | null
  time: string | null
  timezone: string | null
  string: string | null
}

export interface TenraiAired {
  from: string | null
  to: string | null
  string: string | null
}

// Main anime object
export interface TenraiAnime {
  mal_id: number
  url: string
  images: TenraiImages
  trailer: {
    youtube_id: string | null
    url: string | null
    embed_url: string | null
  }
  approved: boolean
  titles: Array<{ type: string; title: string }>
  title: string
  title_english: string | null
  title_japanese: string | null
  title_synonyms: string[]
  type: 'TV' | 'Movie' | 'OVA' | 'ONA' | 'Special' | 'Music' | null
  source: string | null
  episodes: number | null
  status: 'Finished Airing' | 'Currently Airing' | 'Not yet aired' | null
  airing: boolean
  aired: TenraiAired
  duration: string | null
  rating: string | null
  score: number | null
  scored_by: number | null
  rank: number | null
  popularity: number | null
  members: number | null
  favorites: number | null
  synopsis: string | null
  background: string | null
  season: 'spring' | 'summer' | 'fall' | 'winter' | null
  year: number | null
  broadcast: TenraiBroadcast
  producers: TenraiStudio[]
  licensors: TenraiStudio[]
  studios: TenraiStudio[]
  genres: TenraiTag[]
  explicit_genres: TenraiTag[]
  themes: TenraiTag[]
  demographics: TenraiTag[]
  relations?: TenraiRelation[]
}

// Episode
export interface TenraiEpisode {
  mal_id: number
  url: string | null
  title: string
  title_japanese: string | null
  title_romanji: string | null
  score: number | null
  filler: boolean
  recap: boolean
  forum_url: string | null
  aired: string | null
  synopsis: string | null
}

// Season reference
export interface TenraiSeason {
  year: number
  season: 'spring' | 'summer' | 'fall' | 'winter'
}

// Relations
export interface TenraiRelationEntry {
  mal_id: number
  type: string
  name: string
  url: string
}

export interface TenraiRelation {
  relation: string
  entry: TenraiRelationEntry[]
}

// Paginated API response wrapper
export interface TenraiPaginatedResponse<T> {
  data: T[]
  pagination: {
    last_visible_page: number
    has_next_page: boolean
    current_page: number
    items: {
      count: number
      total: number
      per_page: number
    }
  }
}

// Single-item API response wrapper
export interface TenraiSingleResponse<T> {
  data: T
}

// ---- YORU internal domain types ----

export interface CatalogueQuery {
  page?: number
  limit?: number
  genre?: string
  type?: string
  year?: number
  status?: 'ongoing' | 'finished' | 'upcoming' | 'airing' | 'complete'
  sort?: 'title' | 'popularity' | 'rating' | 'score' | 'start_date' | 'rank'
  q?: string
}

export interface CataloguePage {
  items: TenraiAnime[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface EpisodePage {
  items: TenraiEpisode[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface ApiError {
  status: number
  message: string
}

export type ApiResult<T> =
  | { data: T; error: null }
  | { data: null; error: ApiError }

// Video source (from Supabase, not Tenrai)
export interface VideoSource {
  id: string
  type: 'mp4' | 'hls' | 'iframe'
  url: string
  language: string
  priority: 'primary' | 'secondary' | 'external' | 'fallback'
  active: boolean
  provider: string
  /** When true, mp4/hls sources must be loaded via /api/stream/<id> to inject upstream headers server-side. Iframe sources never use the proxy. */
  needsProxy?: boolean
}

// Subtitle / audio track
export interface Track {
  id: string
  label: string
  language: string
  src?: string
}
