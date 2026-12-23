// Confirm the sb_secret key is a valid service-role key (auth admin) and
// check whether any server-key management endpoints accept it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const env = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
const g = (k) => env.split(/\r?\n/).find((l) => l.startsWith(k + '='))?.slice(k.length + 1).trim();
const SECRET = g('SUPABASE_SERVICE_ROLE_KEY');
const REF = 'llyczejtpaqukcctzsji';

async function probe(label, url, method = 'GET', body) {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', apikey: SECRET, Authorization: `Bearer ${SECRET}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    console.log(`\n[${label}] ${res.status}\n${text.slice(0, 400)}`);
  } catch (e) {
    console.log(`\n[${label}] ERROR ${e.message}`);
  }
}

// Validity: auth admin endpoint (service-role only)
await probe('auth admin users', `https://${REF}.supabase.co/auth/v1/admin/users?per_page=1`);

// New-format server keys: role introspection
await probe('auth token introspect', `https://${REF}.supabase.co/auth/v1/token?grant_type=none`, 'POST', {});

// Management API variants that may accept server keys
await probe('mgmt project', `https://api.supabase.com/v1/projects/${REF}`, 'GET');
await probe('mgmt db settings', `https://api.supabase.com/v1/projects/${REF}/database/settings`, 'GET');
await probe('mgmt connection', `https://api.supabase.com/v1/projects/${REF}/database/connection`, 'GET');
