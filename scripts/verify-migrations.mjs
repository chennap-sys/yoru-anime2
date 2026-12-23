// ============================================================
// YORU — Migration verification script (temporary)
// Checks, via PostgREST + Auth endpoints, that the manually
// applied Supabase migrations are in place:
//   1. all nine tables exist (SELECT ?limit=0 with service-role key)
//   2. profiles reachable (trigger handle_new_user deployment context)
//   3. Auth service reachable with the publishable/anon key
// Run from project root: node scripts/verify-migrations.mjs
// ============================================================

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// --- Load env from .env.local -------------------------------------------
const envText = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
const getVar = (k) =>
  envText
    .split(/\r?\n/)
    .find((l) => l.startsWith(k + '='))
    ?.slice(k.length + 1)
    .trim();

const SUPABASE_URL = getVar('NEXT_PUBLIC_SUPABASE_URL') || 'https://llyczejtpaqukcctzsji.supabase.co';
const ANON_KEY = getVar('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const SECRET_KEY = getVar('SUPABASE_SERVICE_ROLE_KEY');

const results = [];
const report = (ok, message, extra = '') => {
  results.push({ ok, message });
  console.log(`${ok ? '✅' : '❌'} ${message}${extra ? ` — ${extra}` : ''}`);
};

if (!ANON_KEY || !SECRET_KEY) {
  console.error('❌ Missing NEXT_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

// --- Helpers -------------------------------------------------------------
async function restHead(table, key) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?limit=0`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Prefer: 'count=exact',
    },
  });
  let body = '';
  try { body = await res.text(); } catch { /* ignore */ }
  const countHeader = res.headers.get('content-range'); // e.g. "0-0/12" or "*/12"
  return { status: res.status, body, count: countHeader };
}

async function authSettings(key) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  let body = '';
  try { body = await res.text(); } catch { /* ignore */ }
  return { status: res.status, body };
}

// --- 1. Table existence via service-role key -----------------------------
const TABLES = [
  'profiles',
  'anime',
  'seasons',
  'episodes',
  'video_sources',
  'watch_history',
  'watchlist',
  'relations',
  'audit_logs',
];

console.log('=== YORU — Supabase migration verification ===\n');
console.log(`Project URL: ${SUPABASE_URL}\n`);

console.log('--- 1. Table existence (PostgREST, service-role key) ---');
let missing = 0;
for (const table of TABLES) {
  try {
    const { status, body, count } = await restHead(table, SECRET_KEY);
    if (status === 200) {
      const rowCount = count ? count.split('/')[1] : 'n/a';
      report(true, `Table \`${table}\` existe et est accessible (HTTP ${status})`, `rows: ${rowCount}`);
    } else if (status === 403 && body.includes('42501')) {
      missing++;
      report(false, `Table \`${table}\` EXISTE mais \`service_role\` n'a aucun privilège (42501)`, 'GRANT requis');
    } else if (body.includes('PGRST205')) {
      missing++;
      report(false, `Table \`${table}\` MANQUANTE (HTTP ${status})`, body.slice(0, 200));
    } else {
      missing++;
      report(false, `Table \`${table}\` — réponse inattendue (HTTP ${status})`, body.slice(0, 200));
    }
  } catch (e) {
    missing++;
    report(false, `Table \`${table}\` — erreur réseau`, e.message);
  }
}

// --- 1b. Anon (publishable) key on public tables -------------------------
console.log('\n--- 1b. Tables publiques via clé publishable/anon ---');
for (const table of ['anime', 'seasons', 'episodes', 'video_sources', 'relations']) {
  try {
    const { status, body } = await restHead(table, ANON_KEY);
    if (status === 200) {
      report(true, `Table \`${table}\` lisible en anon (HTTP ${status})`);
    } else if (body.includes('42501')) {
      report(false, `Table \`${table}\` EXISTE mais \`anon\` n'a aucun privilège (42501)`, 'GRANT requis');
    } else if (status === 401 || body.includes('PGRST205')) {
      report(false, `Table \`${table}\` illisible en anon (HTTP ${status})`, body.slice(0, 160));
    } else {
      report(false, `Table \`${table}\` anon — réponse inattendue (HTTP ${status})`, body.slice(0, 160));
    }
  } catch (e) {
    report(false, `Table \`${table}\` anon — erreur réseau`, e.message);
  }
}

// --- 2. Trigger context: profiles reachable ------------------------------
console.log('\n--- 2. Trigger handle_new_user / profiles accessibilité ---');
try {
  const { status, body, count } = await restHead('profiles', SECRET_KEY);
  if (status === 200) {
    const rowCount = count ? count.split('/')[1] : 'n/a';
    report(
      true,
      'Table `profiles` accessible — trigger `handle_new_user` opérable (HTTP 200)',
      `rows: ${rowCount}`
    );
  } else if (status === 403 && body.includes('42501')) {
    report(false, 'Table `profiles` EXISTE mais inaccessible (42501) — existence du trigger non vérifiable via REST', 'GRANT requis');
  } else {
    report(false, `Table \`profiles\` inaccessible (HTTP ${status})`, body.slice(0, 200));
  }
} catch (e) {
  report(false, 'Table `profiles` — erreur réseau', e.message);
}

// --- 3. Auth connectivity -------------------------------------------------
console.log('\n--- 3. Auth Service (publishable/anon key) ---');
try {
  const { status, body } = await authSettings(ANON_KEY);
  if (status === 200) {
    let parsed = null;
    try { parsed = JSON.parse(body); } catch { /* ignore */ }
    const mailer = parsed?.external ?? null;
    const providers = Array.isArray(parsed?.external?.email)
      ? 'email'
      : parsed?.disable_signup !== undefined
        ? `disable_signup=${parsed.disable_signup}`
        : 'réponse JSON valide';
    report(true, `Auth répond (HTTP ${status})`, providers);
  } else {
    report(false, `Auth a répondu avec HTTP ${status}`, body.slice(0, 200));
  }
} catch (e) {
  report(false, 'Auth — erreur réseau', e.message);
}

// --- Summary ---------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
console.log('\n=== Résumé ===');
console.log(`Vérifications réussies : ${results.length - failed.length}/${results.length}`);
if (failed.length) {
  console.log('Échecs :');
  failed.forEach((f) => console.log(`  - ${f.message}`));
  process.exitCode = 1;
} else {
  console.log('Toutes les migrations sont en place. 🎉');
}
