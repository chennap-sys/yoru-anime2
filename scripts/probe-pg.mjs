// Probe internal pg-meta endpoints that may accept the sb_secret service key.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const env = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
const g = (k) => env.split(/\r?\n/).find((l) => l.startsWith(k + '='))?.slice(k.length + 1).trim();
const SECRET = g('SUPABASE_SERVICE_ROLE_KEY');
const BASE = 'https://llyczejtpaqukcctzsji.supabase.co';

async function probe(label, path, method = 'GET', body) {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        apikey: SECRET,
        Authorization: `Bearer ${SECRET}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    console.log(`\n[${label}] ${res.status}\n${text.slice(0, 500)}`);
  } catch (e) {
    console.log(`\n[${label}] ERROR ${e.message}`);
  }
}

const sql = "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1;";

await probe('pg tables GET', '/pg/tables');
await probe('pg query GET', '/pg/query');
await probe('pg query POST', '/pg/query', 'POST', { query: sql });
await probe('pg sql POST', '/pg/sql', 'POST', { query: sql });
await probe('pg meta query POST', '/pg/meta/query', 'POST', { query: sql });
await probe('pg policies', '/pg/policies');
await probe('pg schemas', '/pg/schemas');
await probe('admin status', '/admin/status');
