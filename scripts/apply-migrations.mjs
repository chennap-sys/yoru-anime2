// Temporary script: apply supabase/migrations/*.sql via the Supabase Management API.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const env = readFileSync(join(ROOT, '.env.local'), 'utf8');
const envLine = env.split(/\r?\n/).find((l) => l.startsWith('SUPABASE_SERVICE_ROLE_KEY='));
if (!envLine) {
  console.error('SUPABASE_SERVICE_ROLE_KEY not found in .env.local');
  process.exit(1);
}
const KEY = envLine.slice('SUPABASE_SERVICE_ROLE_KEY='.length).trim();

const PROJECT_REF = 'llyczejtpaqukcctzsji';
const QUERY_URL = `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`;

async function runQuery(query) {
  const res = await fetch(QUERY_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, ok: res.ok, body };
}

// Strip SQL comments-only blocks? No — send full file content as one query.
const migrationsDir = join(ROOT, 'supabase', 'migrations');
const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

console.log(`Found ${files.length} migration file(s): ${files.join(', ')}`);

const results = [];
for (const file of files) {
  const sql = readFileSync(join(migrationsDir, file), 'utf8');
  console.log(`\n=== Applying ${file} ===`);
  const r = await runQuery(sql);
  const bodyStr = typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
  const alreadyApplied = /already exists/i.test(bodyStr);
  console.log(`status=${r.status} ok=${r.ok}${alreadyApplied ? ' (already exists — treated as OK)' : ''}`);
  console.log(bodyStr.slice(0, 2000));
  results.push({ file, status: r.status, ok: r.ok || alreadyApplied, alreadyApplied });
}

// Verify tables
console.log('\n=== Verifying tables in public schema ===');
const verify = await runQuery(
  "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name;"
);
console.log(JSON.stringify(verify.body, null, 2));

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error(`\nFAILED migrations: ${failed.map((f) => f.file).join(', ')}`);
  process.exit(1);
}
console.log('\nAll migrations applied.');
