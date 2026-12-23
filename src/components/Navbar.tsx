'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'

interface Profile { username: string; role: string }

export default function Navbar() {
  const router = useRouter()
  const pathname = usePathname()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const initialized = useRef(false)

  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  const refresh = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setProfile(null); return }
    const { data } = await supabase
      .from('profiles')
      .select('username, role')
      .eq('id', user.id)
      .single()
    setProfile(data ?? null)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true
      refresh()
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') {
        refresh()
      }
    })
    return () => subscription.unsubscribe()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { refresh() }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleLogout() {
    await supabase.auth.signOut()
    setProfile(null)
    setMenuOpen(false)
    window.location.href = '/'
  }

  if (pathname?.startsWith('/login') || pathname?.startsWith('/register') || pathname?.startsWith('/reset-password')) {
    return null
  }

  return (
    <nav className="sticky top-0 z-50 bg-yoru-bg/95 backdrop-blur border-b border-white/5">
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
        <Link href="/" className="text-xl font-black text-white shrink-0">
          夜 <span className="text-yoru-pink">YORU</span>
        </Link>

        <div className="hidden md:flex items-center gap-6 text-sm text-white/70">
          <Link href="/" className="hover:text-white transition">Accueil</Link>
          <Link href="/catalogue" className="hover:text-white transition">Catalogue</Link>
          <Link href="/calendrier" className="hover:text-white transition">Calendrier</Link>
          {profile && (
            <>
              <Link href="/library" className="hover:text-white transition">Ma liste</Link>
              <Link href="/history" className="hover:text-white transition">Historique</Link>
            </>
          )}
          {profile?.role === 'admin' && (
            <Link href="/studio" className="text-yoru-pink hover:text-yoru-pink-light transition font-semibold">
              ⚙ Studio
            </Link>
          )}
        </div>

        <div className="flex items-center gap-3">
          {profile ? (
            <div className="relative">
              <button
                onClick={() => setMenuOpen(o => !o)}
                className="flex items-center gap-2 text-sm text-white/70 hover:text-white transition"
              >
                <span className="w-8 h-8 rounded-full bg-yoru-violet/40 border border-yoru-violet/60 flex items-center justify-center text-yoru-violet-light font-bold text-xs">
                  {profile.username[0].toUpperCase()}
                </span>
                <span className="hidden sm:block">{profile.username}</span>
                {profile.role === 'admin' && (
                  <span className="hidden sm:block text-xs text-yoru-pink font-semibold">ADMIN</span>
                )}
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-10 w-48 bg-yoru-surface border border-white/10 rounded-xl shadow-xl overflow-hidden">
                  <Link href="/profile" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-sm text-white hover:bg-white/10 transition">Mon profil</Link>
                  <Link href="/library" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-sm text-white hover:bg-white/10 transition">Ma bibliothèque</Link>
                  {profile.role === 'admin' && (
                    <Link href="/studio" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-sm text-yoru-pink hover:bg-white/10 transition">⚙ YORU Studio</Link>
                  )}
                  <hr className="border-white/10" />
                  <button onClick={handleLogout} className="w-full text-left px-4 py-3 text-sm text-red-400 hover:bg-white/10 transition">
                    Se déconnecter
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login" className="text-sm text-white/70 hover:text-white transition">Connexion</Link>
              <Link href="/register" className="text-sm bg-yoru-pink hover:bg-yoru-pink-light text-white px-3 py-1.5 rounded-lg transition">
                S&apos;inscrire
              </Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  )
}
