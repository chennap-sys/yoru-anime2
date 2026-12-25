import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { buildLoginRedirect } from '@/lib/supabase/redirect'

// Routes exclues : toujours accessibles, jamais redirigées
const EXCLUDED_PREFIXES = [
  '/login',
  '/register',
  '/reset-password',
  '/pending-approval',
  '/rejected',
  '/suspended',
]

// Routes nécessitant une session valide + statut approuvé
const PROTECTED_PREFIXES = [
  '/profile',
  '/library',
  '/history',
  '/studio',
]

// Routes vidéo protégées testées via regex
const PROTECTED_VIDEO_PATTERN = /\/anime\/[^/]+\/(episode|season)(\/|$)/

function isExcluded(pathname: string): boolean {
  return EXCLUDED_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

function isProtected(pathname: string): boolean {
  return (
    PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    PROTECTED_VIDEO_PATTERN.test(pathname)
  )
}

function redirect(request: NextRequest, destination: string): NextResponse {
  const url = request.nextUrl.clone()
  const [path, search] = destination.split('?')
  url.pathname = path
  url.search = search ? `?${search}` : ''
  return NextResponse.redirect(url)
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const pathname = request.nextUrl.pathname

  // 1. Routes exclues → passe toujours
  if (isExcluded(pathname)) {
    return supabaseResponse
  }

  // Rafraîchir la session (obligatoire selon @supabase/ssr)
  const { data: { user } } = await supabase.auth.getUser()

  // 2. Route protégée sans session → /login?redirect=<url>
  if (isProtected(pathname) && !user) {
    return redirect(request, buildLoginRedirect(pathname))
  }

  // 3. Utilisateur connecté → vérifier account_status et is_active
  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('account_status, is_active')
      .eq('id', user.id)
      .single()

    // Fail-open : si la requête échoue, on laisse passer
    if (profile) {
      if (profile.account_status === 'pending') {
        return redirect(request, '/pending-approval')
      }
      if (profile.account_status === 'rejected') {
        return redirect(request, '/rejected')
      }
      if (profile.is_active === false) {
        return redirect(request, '/suspended')
      }
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
