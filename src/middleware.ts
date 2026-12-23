import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { buildLoginRedirect } from '@/lib/supabase/redirect'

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

  // Rafraîchir la session
  const { data: { user } } = await supabase.auth.getUser()

  // Rediriger les utilisateurs non authentifiés sur les routes protégées
  const pathname = request.nextUrl.pathname
  const isProtected = pathname.startsWith('/profile') ||
                      pathname.startsWith('/library') ||
                      pathname.startsWith('/history') ||
                      pathname.startsWith('/studio')

  if (isProtected && !user) {
    const target = buildLoginRedirect(pathname)
    const redirectUrl = request.nextUrl.clone()
    const [targetPath, targetSearch] = target.split('?')
    redirectUrl.pathname = targetPath
    redirectUrl.search = targetSearch ? `?${targetSearch}` : ''
    return NextResponse.redirect(redirectUrl)
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
