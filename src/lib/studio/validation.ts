// ============================================================
// YORU — Studio Zod Validation Schemas
// Requirements: 11.3, 11.6, 13.1
// ============================================================

import { z } from 'zod'

// ---- Anime ----
export const AnimeCreateSchema = z.object({
  title_fr:     z.string().min(1, 'French title is required'),
  title_en:     z.string().optional(),
  title_ja:     z.string().optional(),
  synopsis:     z.string().optional(),
  cover_url:    z.string().url('Invalid cover URL'),
  poster_url:   z.string().url('Invalid poster URL'),
  studio:       z.string().min(1, 'Studio is required'),
  release_year: z.number().int().min(1900).max(new Date().getFullYear() + 5),
  status:       z.enum(['ongoing', 'finished', 'upcoming']),
  genres:       z.array(z.string()).min(1, 'At least one genre is required'),
  rating:       z.number().min(0).max(10).optional(),
  tenrai_id:    z.number().int().optional(),
})

export const AnimeUpdateSchema = AnimeCreateSchema.partial()

export type AnimeCreate = z.infer<typeof AnimeCreateSchema>
export type AnimeUpdate = z.infer<typeof AnimeUpdateSchema>

// ---- Season ----
export const SeasonCreateSchema = z.object({
  anime_id:      z.number().int().positive(),
  season_number: z.number().int().positive(),
  title:         z.string().min(1),
  cover_url:     z.string().url().optional(),
  description:   z.string().optional(),
  order:         z.number().int().min(0).optional(),
})

export const SeasonUpdateSchema = SeasonCreateSchema.partial()

export type SeasonCreate = z.infer<typeof SeasonCreateSchema>
export type SeasonUpdate = z.infer<typeof SeasonUpdateSchema>

// ---- Episode ----
export const EpisodeCreateSchema = z.object({
  season_id:      z.number().int().positive(),
  episode_number: z.number().int().positive(),
  title:          z.string().min(1),
  air_date:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  thumbnail_url:  z.string().url().optional(),
  description:    z.string().optional(),
  duration_sec:   z.number().int().positive().optional(),
})

export const EpisodeUpdateSchema = EpisodeCreateSchema.partial()

export type EpisodeCreate = z.infer<typeof EpisodeCreateSchema>
export type EpisodeUpdate = z.infer<typeof EpisodeUpdateSchema>

// ---- Video Source ----
const VideoSourceFieldsSchema = z.object({
  episode_id:        z.number().int().positive(),
  provider:          z.string().min(1),
  source_type:       z.enum(['mp4', 'hls', 'iframe']),
  url:               z.string().url(),
  language:          z.string().min(1),
  priority:          z.enum(['primary', 'secondary', 'external', 'fallback']),
  active:            z.boolean(),
  iframe_authorised: z.boolean(),
})

export const VideoSourceCreateSchema = VideoSourceFieldsSchema.extend({
  active:            z.boolean().default(true),
  iframe_authorised: z.boolean().default(false),
}).refine(
  data => data.source_type !== 'iframe' || data.iframe_authorised,
  { message: 'iframe_authorised must be true for iframe sources', path: ['iframe_authorised'] }
)

export const VideoSourceUpdateSchema = VideoSourceFieldsSchema.partial().refine(
  data => data.source_type !== 'iframe' || data.iframe_authorised !== false,
  { message: 'iframe_authorised must be true for iframe sources', path: ['iframe_authorised'] }
)

export type VideoSourceCreate = z.infer<typeof VideoSourceCreateSchema>
export type VideoSourceUpdate = z.infer<typeof VideoSourceUpdateSchema>

// ---- User ----
export const UserUpdateSchema = z.object({
  role:      z.enum(['user', 'admin']).optional(),
  is_active: z.boolean().optional(),
})

export type UserUpdate = z.infer<typeof UserUpdateSchema>

// ---- Helpers ----

/** Parses a Zod schema; returns { success, data } or { success: false, errors } */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown) {
  const result = schema.safeParse(body)
  if (!result.success) {
    return {
      success: false as const,
      errors: result.error.flatten().fieldErrors,
    }
  }
  return { success: true as const, data: result.data }
}
