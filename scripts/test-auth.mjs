// ============================================================
// YORU — Test d'inscription de bout en bout (script temporaire)
//   1. Charge .env.local
//   2. Client Supabase avec la clé publishable (anon)
//   3. signUp(email, password)
//   4. Vérifie la création automatique de la ligne `profiles`
//      (trigger handle_new_user) via un client service-role
//   5. Nettoie : suppression du user de test via l'API admin
// Run: node scripts/test-auth.mjs
// ============================================================

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

// --- 1. Chargement des variables .env.local ------------------------------
const envText = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
const getVar = (k) =>
  envText
    .split(/\r?\n/)
    .find((l) => l.startsWith(k + '='))
    ?.slice(k.length + 1)
    .trim();

const SUPABASE_URL = getVar('NEXT_PUBLIC_SUPABASE_URL');
const ANON_KEY = getVar('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const SECRET_KEY = getVar('SUPABASE_SERVICE_ROLE_KEY');

if (!SUPABASE_URL || !ANON_KEY || !SECRET_KEY) {
  console.error('❌ Variables Supabase manquantes dans .env.local');
  process.exit(1);
}

// NB: Supabase rejette les adresses @example.com (domaine sans MX — « Email address is invalid »).
// On conserve le préfixe demandé sur un domaine jetable à MX valide.
const TEST_EMAIL = 'test-yoru-verify@mailinator.com';
const TEST_PASSWORD = 'yoru-test-123';

const results = [];
const report = (ok, message, extra = '') => {
  results.push({ ok, message });
  console.log(`${ok ? '✅' : '❌'} ${message}${extra ? ` — ${extra}` : ''}`);
};

// --- 2. Clients -----------------------------------------------------------
const anonClient = createClient(SUPABASE_URL, ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const serviceClient = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// --- Nettoyage préalable (au cas où un user de test pré-existerait) -------
async function deleteTestUser(userId) {
  const { data, error } = await serviceClient.auth.admin.deleteUser(userId);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data };
}

async function findExistingTestUser() {
  let page = 1;
  for (;;) {
    const { data, error } = await serviceClient.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) return null;
    const users = data.users ?? [];
    const hit = users.find((u) => u.email === TEST_EMAIL);
    if (hit) return hit;
    if (page >= (data.totalPages ?? page)) return null;
    page += 1;
  }
}

console.log('=== YORU — Test d’inscription + trigger profiles ===\n');

// --- 3. signUp avec la clé publishable ------------------------------------
let userId = null;
let signUpInfo = '';

const preExisting = await findExistingTestUser();
if (preExisting) {
  report(true, `Un user de test pré-existant a été détecté (${TEST_EMAIL})`, 'il sera remplacé');
  const del = await deleteTestUser(preExisting.id);
  if (del.ok) {
    report(true, 'User de test pré-existant supprimé (nettoyage initial)');
  } else {
    report(false, 'Échec de suppression du user pré-existant', del.error);
  }
}

const { data: signUpData, error: signUpError } = await anonClient.auth.signUp({
  email: TEST_EMAIL,
  password: TEST_PASSWORD,
});

if (signUpError) {
  report(false, `signUp a échoué`, signUpError.message);
  console.log('\n=== Résumé ===');
  console.log(`Vérifications réussies : ${results.filter((r) => r.ok).length}/${results.length}`);
  process.exit(1);
}

userId = signUpData?.user?.id ?? null;
signUpInfo = signUpData?.session
  ? 'session retournée (email confirmation désactivée)'
  : 'aucune session (email confirmation probablement activée)';
report(true, `signUp réussi pour ${TEST_EMAIL}`, `user id: ${userId} — ${signUpInfo}`);

// --- 4. Vérification de la ligne profiles (trigger handle_new_user) -------
let profileRow = null;
let profileFound = false;
for (let attempt = 1; attempt <= 6 && !profileFound; attempt++) {
  const { data: rows, error: selError } = await serviceClient
    .from('profiles')
    .select('id, username, role, created_at')
    .eq('id', userId);
  if (selError) {
    report(false, 'SELECT sur `profiles` a échoué', selError.message);
    break;
  }
  if (rows && rows.length > 0) {
    profileRow = rows[0];
    profileFound = true;
  } else {
    await new Promise((r) => setTimeout(r, 1000)); // le trigger peut être légèrement différé
  }
}

if (profileFound) {
  report(
    true,
    'Trigger `handle_new_user` : ligne `profiles` créée automatiquement',
    `username=${JSON.stringify(profileRow.username)} role=${JSON.stringify(profileRow.role)}`
  );
} else if (!results.some((r) => !r.ok)) {
  report(false, 'Aucune ligne `profiles` trouvée pour le user de test', 'trigger absent ou en erreur');
}

// --- 5. Nettoyage : suppression du user de test --------------------------
const cleanup = await deleteTestUser(userId);
if (cleanup.ok) {
  report(true, 'Nettoyage : user de test supprimé via l’API admin (clé secrète)');
} else {
  report(false, 'Nettoyage impossible (API admin)', cleanup.error);
}

// Vérifie le cascade : la ligne profiles doit disparaître avec le user
if (cleanup.ok) {
  await new Promise((r) => setTimeout(r, 1000));
  const { data: rows } = await serviceClient
    .from('profiles')
    .select('id')
    .eq('id', userId);
  if (!rows || rows.length === 0) {
    report(true, 'Cascade confirmée : ligne `profiles` supprimée avec le user (ON DELETE CASCADE)');
  } else {
    report(false, 'La ligne `profiles` subsiste après suppression du user');
  }
}

// --- Résumé ---------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
console.log('\n=== Résumé ===');
console.log(`Vérifications réussies : ${results.length - failed.length}/${results.length}`);
if (failed.length) {
  failed.forEach((f) => console.log(`  - ${f.message}`));
  process.exitCode = 1;
} else {
  console.log('Inscription + trigger + nettoyage : tout est conforme. 🎉');
}
