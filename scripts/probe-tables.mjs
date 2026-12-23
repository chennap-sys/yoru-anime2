// Temporary probe: list tables exposed by PostgREST and check known tables.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const env = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
const g = (k) => env.split(/\r?\n/).find((l) => l.startsWith(k + '='))?.slice(k.length + 1).trim();
const ANON = g('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const SECRET = g('SUPABASE_SERVICE_ROLE_KEY');
const BASE = 'https://llyczejtpaqukcctzsji.supabase.co';

for (const [label, key] of [['anon', ANON], ['secret', SECRET]]) {
  try {
    const res = await fetch(`${BASE}/rest/v1/`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    const text = await res.text();
    console.log(`\n--- OpenAPI root (${label}) status=${res.status}`);
    let tables = [];
    try {
      const spec = JSON.parse(text);
      tables = Object.keys(spec.paths || {}).filter((p) => p.startsWith('/'));
    } catch {}
    console.log('paths:', JSON.stringify(tables));
    console.log(text.slice(0, 300));
  } catch (e) {
    console.log(`root ${label} error: ${e.message}`);
  }
}

for (const tbl of ['profiles', 'anime', 'seasons', 'episodes', 'video_sources', 'watch_history', 'watchlist', 'relations', 'audit_logs']) {
  for (const [label, key] of [['anon', ANON], ['secret', SECRET]]) {
    try {
      const res = await fetch(`${BASE}/rest/v1/${tbl}?select=*&limit=1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      const text = await res.text();
      console.log(`table=${tbl} key=${label} status=${res.status} body=${text.slice(0, 200)}`);
    } catch (e) {
      console.log(`table=${tbl} key=${label} error=${e.message}`);
    }
  }
}
