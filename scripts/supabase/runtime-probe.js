'use strict';
const path = require('path');
const dotenv = require('dotenv');
const { createClient } = require('@supabase/supabase-js');

dotenv.config({ path: path.join(__dirname, '..', '..', '.env.supabase.local'), override: true });
const url = process.env.SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const port = Number(process.env.PORT || 6060);

async function main() {
  const client = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: published, error } = await client.from('published_state').select('version, state_json').eq('id', 1).single();
  if (error) throw error;
  const health = await fetch(`http://127.0.0.1:${port}/api/health`).then(async (r) => ({ ok: r.ok, body: await r.json() }));
  const tv = await fetch(`http://127.0.0.1:${port}/api/tv-state`).then(async (r) => ({ ok: r.ok, body: await r.json() }));
  const checks = [
    ['Local API health', health.ok && health.body.backend === 'supabase'],
    ['Cloud published version', Number(published.version) > 0],
    ['TV API version matches cloud', Number(tv.body.version) === Number(published.version)],
    ['TV API media list', Array.isArray(tv.body.media) && tv.body.media.length > 0],
    ['TV API slide list', Array.isArray(tv.body.slides)]
  ];
  let pass = true;
  console.log('ADSA Updates — Supabase Runtime Probe\n');
  for (const [label, ok] of checks) { pass = pass && ok; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`); }
  console.log(`\nCloud/TV published version: ${published.version}`);
  console.log(`TV media items: ${tv.body.media?.length || 0}`);
  console.log(`TV active slides: ${tv.body.slides?.length || 0}`);
  process.exitCode = pass ? 0 : 1;
}
main().catch((error) => { console.error('RUNTIME PROBE FAILED'); console.error(error.message || error); process.exitCode = 1; });
