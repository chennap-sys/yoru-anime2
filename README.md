# YORU Anime Platform

Plateforme de streaming d'animes — Next.js 14, Supabase, Tenrai API.

## Stack

- **Frontend** : Next.js 14 App Router, TypeScript, Tailwind CSS, Framer Motion
- **Backend** : Supabase (PostgreSQL + Auth)
- **Catalogue** : Tenrai API (Jikan v4 / MAL)
- **Player** : YORU Player (HLS.js, MP4 natif, iframes sandboxées)
- **Admin** : YORU Studio

## Développement local

```bash
npm install
npm run dev
```

Crée un `.env.local` à partir de `.env.example` et renseigne les clés Supabase + Tenrai.

## Déploiement

Le déploiement est continu via Vercel — chaque push sur `master` déclenche un build de production.

## Spec

Le plan de développement complet se trouve dans `.kiro/specs/yoru-anime-platform/`.
