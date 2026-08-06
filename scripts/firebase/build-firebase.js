'use strict';

const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const SERVER_DIR = path.resolve(__dirname, '..', '..');
const ENV_PATH = path.join(SERVER_DIR, '.env.supabase.local');
const args = process.argv.slice(2);
const targetArg = args.find(arg => arg.startsWith('--target='));
const checkOnly = args.includes('--check-only');
const TARGET_DIR = targetArg
  ? path.resolve(targetArg.slice('--target='.length).replace(/^"|"$/g, ''))
  : path.resolve(SERVER_DIR, '..', '..', 'ADSA-FIREBASE-SUPABASE', 'firebase-dist');

function fail(message) {
  throw new Error(message);
}

function copyDir(source, destination) {
  if (!fs.existsSync(source)) fail(`Missing source directory: ${source}`);
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const src = path.join(source, entry.name);
    const dst = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}

function findSupabaseUmd() {
  const candidates = [
    path.join(SERVER_DIR, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.js'),
    path.join(SERVER_DIR, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.min.js')
  ];
  return candidates.find(fs.existsSync) || '';
}

function validate() {
  if (!fs.existsSync(ENV_PATH)) fail(`Missing local environment file: ${ENV_PATH}`);
  dotenv.config({ path: ENV_PATH, override: true });
  const url = String(process.env.SUPABASE_URL || '').trim();
  const publishableKey = String(process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const secretKey = String(process.env.SUPABASE_SECRET_KEY || '').trim();
  const bucket = String(process.env.SUPABASE_MEDIA_BUCKET || 'adsa-media').trim();

  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) fail('SUPABASE_URL is missing or invalid.');
  if (!publishableKey.startsWith('sb_publishable_')) fail('SUPABASE_PUBLISHABLE_KEY is missing or invalid.');
  if (bucket !== 'adsa-media') fail('SUPABASE_MEDIA_BUCKET must be adsa-media.');
  if (!secretKey.startsWith('sb_secret_')) fail('SUPABASE_SECRET_KEY is missing or invalid in the local file.');

  const adminDir = path.join(SERVER_DIR, 'public', 'admin');
  const tvDir = path.join(SERVER_DIR, 'public', 'tv');
  const assetsDir = path.join(SERVER_DIR, 'public', 'assets');
  const supabaseUmd = findSupabaseUmd();
  if (!fs.existsSync(path.join(adminDir, 'index.html'))) fail('Admin build is missing. Run npm run build:admin.');
  if (!fs.existsSync(path.join(tvDir, 'index.html'))) fail('TV files are missing.');
  if (!fs.existsSync(path.join(assetsDir, 'logo.png'))) fail('Dars logo is missing.');
  if (!supabaseUmd) fail('Supabase browser bundle was not found. Run npm install.');

  return { url, publishableKey, bucket, adminDir, tvDir, assetsDir, supabaseUmd };
}

function main() {
  const config = validate();
  if (checkOnly) {
    console.log('PASS: Firebase static build prerequisites are ready.');
    console.log(`Target: ${TARGET_DIR}`);
    return;
  }

  fs.rmSync(TARGET_DIR, { recursive: true, force: true });
  fs.mkdirSync(TARGET_DIR, { recursive: true });

  copyDir(config.adminDir, path.join(TARGET_DIR, 'admin'));
  copyDir(config.tvDir, path.join(TARGET_DIR, 'tv'));
  copyDir(config.assetsDir, path.join(TARGET_DIR, 'assets'));

  fs.copyFileSync(config.supabaseUmd, path.join(TARGET_DIR, 'assets', 'supabase.js'));

  const browserConfig = {
    url: config.url,
    publishableKey: config.publishableKey,
    bucket: config.bucket
  };
  const configJs = `window.__ADSA_SUPABASE_CONFIG__ = ${JSON.stringify(browserConfig)};\n`;
  if (configJs.includes('sb_secret_')) fail('Safety stop: secret key detected in browser config.');
  fs.writeFileSync(path.join(TARGET_DIR, 'assets', 'adsa-config.js'), configJs, 'utf8');

  fs.writeFileSync(
    path.join(TARGET_DIR, 'index.html'),
    '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/admin"><title>ADSA Updates</title><a href="/admin">Open ADSA Updates</a>\n',
    'utf8'
  );

  const report = [
    'ADSA Updates — Firebase Static Build',
    '====================================',
    '',
    'Result: PASS',
    `Generated: ${new Date().toISOString()}`,
    `Target: ${TARGET_DIR}`,
    `Supabase URL: ${config.url}`,
    `Bucket: ${config.bucket}`,
    'Secret key included in output: NO',
    '',
    'Routes:',
    '- /admin',
    '- /usthad',
    '- /tv',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(TARGET_DIR, 'firebase-build-report.txt'), report, 'utf8');
  console.log(report);
}

try {
  main();
} catch (error) {
  console.error(`\nFIREBASE BUILD STOPPED\n\n${error.message || error}`);
  process.exitCode = 1;
}
