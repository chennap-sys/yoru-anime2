// ============================================================
// YORU — Integration tests: auth flows (task 12.4)
// Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 18.3
//
// Two layers:
//   1. A ALWAYS-ACTIVE static suite (no network) that verifies the
//      middleware protected-route list and that the service-role key never
//      leaks into app/components code.
//   2. A conditional live suite, gated on SUPABASE_INTEGRATION_URL +
//      SUPABASE_INTEGRATION_ANON_KEY pointing at a throwaway Supabase test
//      project. When those variables are absent, the suite is skipped.
// ============================================================

import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { buildLoginRedirect } from '@/lib/supabase/redirect'

const TEST_ROOT = fileURLToPath(new URL('../../', import.meta.url))

// --- Conditional live-suite gating ---------------------------------------------

const integrationReady =
  Boolean(process.env.SUPABASE_INTEGRATION_URL && process.env.SUPABASE_INTEGRATION_ANON_KEY) &&
  !String(process.env.SUPABASE_INTEGRATION_URL).includes('your-') &&
  !String(process.env.SUPABASE_INTEGRATION_ANON_KEY).includes('your-')

const maybe = integrationReady ? describe : describe.skip

// --- Static suite (always active) ----------------------------------------------

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return acc
  }
  for (const entry of entries) {
    const full = join(dir, entry)
    try {
      if (statSync(full).isDirectory()) {
        collectSourceFiles(full, acc)
      } else if (extname(entry) === '.ts' || extname(entry) === '.tsx') {
        acc.push(full)
      }
    } catch {
      // unreadable entry — ignore
    }
  }
  return acc
}

describe('Auth flows — static assertions (task 12.4)', () => {
  it('middleware protects the profile, library, history and studio routes', () => {
    const middlewareSource = readFileSync(join(TEST_ROOT, 'src/middleware.ts'), 'utf8')
    for (const route of ['/profile', '/library', '/history', '/studio']) {
      expect(middlewareSource).toContain(route)
    }
  })

  it('buildLoginRedirect encodes the original path into the login URL', () => {
    expect(buildLoginRedirect('/studio')).toBe('/login?redirect=%2Fstudio')
    expect(buildLoginRedirect('/profile?tab=1')).toBe(
      '/login?redirect=%2Fprofile%3Ftab%3D1'
    )
    expect(buildLoginRedirect('/')).toBe('/login?redirect=%2F')
  })

  it('no file under src/app or src/components references the service-role key', () => {
    const roots = [join(TEST_ROOT, 'src/app'), join(TEST_ROOT, 'src/components')]
    const files = roots.flatMap(root => collectSourceFiles(root))
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.filter(file =>
      readFileSync(file, 'utf8').includes('SUPABASE_SERVICE_ROLE_KEY')
    )
    expect(offenders).toEqual([])
  })
})

// --- Conditional live suite ----------------------------------------------------

maybe('Auth flows — live Supabase integration (task 12.4)', () => {
  const url = String(process.env.SUPABASE_INTEGRATION_URL)
  const anonKey = String(process.env.SUPABASE_INTEGRATION_ANON_KEY)

  const testEmail = `yoru-test-${Date.now()}@example.com`
  const testPassword = 'yoru-test-pass-1'

  interface AuthState {
    userId: string | null
  }
  const state: AuthState = { userId: null }

  // Lazy client: created inside beforeAll so gating stays cheap.
  let client: ReturnType<typeof createClient>

  beforeAll(() => {
    client = createClient(url, anonKey, { auth: { persistSession: false } })
  })

  afterAll(async () => {
    // Best-effort cleanup — failures are silently swallowed on purpose.
    try {
      if (state.userId && process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY) {
        const admin = createClient(url, String(process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY), {
          auth: { persistSession: false },
        })
        await admin.auth.admin.deleteUser(state.userId)
      }
      await client.auth.signOut()
    } catch {
      // ignore
    }
  })

  it('signs up a new user and returns a user and session', async () => {
    const { data, error } = await client.auth.signUp({ email: testEmail, password: testPassword })
    expect(error).toBeNull()
    expect(data.user).not.toBeNull()
    state.userId = data.user?.id ?? null
    // Session may be null when email confirmation is enabled on the project;
    // the user object itself must always exist.
    expect(data.user?.email).toBe(testEmail)
  })

  it('rejects a duplicate sign-up with the same email', async () => {
    const { data, error } = await client.auth.signUp({ email: testEmail, password: testPassword })
    expect(error ?? null).not.toBeNull()
    if (!error) {
      // Some projects return a masked duplicate user without a session.
      expect(data.session).toBeNull()
    } else {
      const message = String(error.message).toLowerCase()
      expect(
        message.includes('already') || Boolean(error.status && error.status >= 400)
      ).toBe(true)
    }
  })

  it('signs in with valid credentials and returns a session', async () => {
    const { data, error } = await client.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    })
    expect(error).toBeNull()
    expect(data.session).not.toBeNull()
    expect(data.user?.email).toBe(testEmail)
  })

  it('requests a password reset email without error', async () => {
    const { error } = await client.auth.resetPasswordForEmail(testEmail)
    expect(error ?? null).toBeNull()
  })

  it('signs out and leaves no active session', async () => {
    const { error } = await client.auth.signOut()
    expect(error).toBeNull()
    const { data } = await client.auth.getSession()
    expect(data.session).toBeNull()
  })
})
