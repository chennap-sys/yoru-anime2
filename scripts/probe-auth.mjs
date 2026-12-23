// Probe which auth headers/endpoints accept the sb_secret service key.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const env = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
const get = (k) => env.split(/\r?\n/).find((l) => l.startsWith(k + '='))?.slice(k.length + 1).trim();
const SECRET = get('SUPABASE_SERVICE_ROLE_KEY');
const PUBLISHABLE = get('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const REF = 'llyczejtpaqukcctzsji';

async function probe(label, url, headers, body) {
  try {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    console.log(`\n[${label}] ${res.status}\n${text.slice(0, 400)}`);
  } catch (e) {
    console.log(`\n[${label}] ERROR ${e.message}`);
  }
}

const sql = 'select table_name from information_schema.tables where table_schema = \'public\' and table_type = \'BASE TABLE\' order by table_name;';

// 1. Management API, Bearer secret
await probe('mgmt bearer secret', `https://api.supabase.com/v1/projects/${REF}/database/query`, { Authorization: `Bearer ${SECRET}` }, { query: sql });

// 2. Management API, apikey header
await probe('mgmt apikey secret', `https://api.supabase.com/v1/projects/${REF}/database/query`, { apikey: SECRET, Authorization: `Bearer ${SECRET}` }, { query: sql });

// 3. Management API .io host
await probe('mgmt .io host', `https://api.supabase.io/v1/projects/${REF}/database/query`, { apikey: SECRET, Authorization: `Bearer ${SECRET}` }, { query: sql });

// 4. PostgREST rpc exec_sql variants
for (const fn of ['exec_sql', 'execute_sql', 'run_sql', 'query', 'sql']) {
  await probe(`rpc ${fn}`, `https://${REF}.supabase.co/rest/v1/rpc/${fn}`, { apikey: SECRET, Authorization: `Bearer ${SECRET}` }, { query: sql });
}

// 5. Whoami / project info to see if the key grants any management scope
await probe('mgmt projects list', `https://api.supabase.com/v1/projects`, { apikey: SECRET, Authorization: `Bearer ${SECRET}` });
