'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

function runGit(args, options = {}) {
  try {
    return execFileSync('git', args, {
      cwd: PROJECT_ROOT,
      encoding: options.encoding || 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (error) {
    const stderr = String(error.stderr || '').trim();
    throw new Error(stderr || error.message);
  }
}

function normalize(filePath) {
  return String(filePath).replace(/\\/g, '/').replace(/^\.\//, '');
}

function isForbidden(filePath) {
  const file = normalize(filePath);
  const lower = file.toLowerCase();

  if (
    lower === '.env' ||
    lower.startsWith('.env.') && lower !== '.env.example' ||
    lower === 'server/.env' ||
    lower.startsWith('server/.env.') && lower !== 'server/.env.example'
  ) return true;

  const forbiddenPrefixes = [
    'server/data/',
    'server/uploads/',
    'server/logs/',
    'server/cache/',
    'backups/',
    'node_modules/',
    'server/node_modules/',
    'adsa-tv-player/',
    'android-admin-app/'
  ];
  if (forbiddenPrefixes.some((prefix) => lower.startsWith(prefix))) return true;

  if (lower.endsWith('.jks') || lower.endsWith('.keystore')) return true;
  return false;
}

function stagedFiles() {
  const output = runGit(['diff', '--cached', '--name-only', '-z'], { encoding: 'buffer' });
  return Buffer.from(output)
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .map(normalize);
}

function isTextLike(filePath) {
  const excluded = [
    '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico',
    '.mp4', '.webm', '.mov', '.zip', '.pdf', '.woff', '.woff2'
  ];
  return !excluded.includes(path.extname(filePath).toLowerCase());
}

function scanForSecrets(files) {
  const findings = [];
  const patterns = [
    {
      label: 'Supabase secret key',
      regex: /sb_secret_[A-Za-z0-9._-]{20,}/g
    },
    {
      label: 'Supabase secret assignment',
      regex: /SUPABASE_SECRET_KEY\s*=\s*["']?sb_secret_[A-Za-z0-9._-]+/g
    },
    {
      label: 'Private key block',
      regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g
    }
  ];

  for (const file of files) {
    if (!isTextLike(file)) continue;
    const absolute = path.join(PROJECT_ROOT, file);
    if (!fs.existsSync(absolute)) continue;
    const stat = fs.statSync(absolute);
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) continue;

    const text = fs.readFileSync(absolute, 'utf8');
    for (const pattern of patterns) {
      if (pattern.regex.test(text)) {
        findings.push(`${pattern.label}: ${file}`);
      }
      pattern.regex.lastIndex = 0;
    }
  }
  return findings;
}

function ensureIgnored(targets) {
  const failures = [];
  for (const target of targets) {
    if (!fs.existsSync(path.join(PROJECT_ROOT, target))) continue;
    try {
      runGit(['check-ignore', '-q', '--', target]);
    } catch {
      failures.push(target);
    }
  }
  return failures;
}

function main() {
  try {
    runGit(['rev-parse', '--is-inside-work-tree']);
  } catch {
    throw new Error('Git repository is not initialized. Run: git init -b main');
  }

  const files = stagedFiles();
  if (!files.length) {
    throw new Error('No files are staged. Run: git add .');
  }

  const forbidden = files.filter(isForbidden);
  const secretFindings = scanForSecrets(files);
  const ignoredFailures = ensureIgnored([
    'server/.env.supabase.local',
    'server/data',
    'server/uploads',
    'server/logs',
    'server/cache',
    'backups'
  ]);

  const required = [
    'render.yaml',
    'server/server.js',
    'server/server-supabase.js',
    'server/server-local.js',
    'server/package.json',
    'server/package-lock.json',
    'server/admin-src/src/App.tsx',
    'server/public/tv/index.html'
  ];
  const missingRequired = required.filter((item) => !files.includes(item));

  console.log('ADSA Updates — GitHub Safety Check');
  console.log('==================================');
  console.log('');
  console.log(`Staged files: ${files.length}`);
  console.log(`Forbidden staged files: ${forbidden.length}`);
  console.log(`Secret-pattern findings: ${secretFindings.length}`);
  console.log(`Ignore-rule failures: ${ignoredFailures.length}`);
  console.log(`Required deployment files missing: ${missingRequired.length}`);
  console.log('');

  if (forbidden.length) {
    console.log('Forbidden staged paths:');
    forbidden.forEach((item) => console.log(`- ${item}`));
  }
  if (secretFindings.length) {
    console.log('Secret-pattern findings:');
    secretFindings.forEach((item) => console.log(`- ${item}`));
  }
  if (ignoredFailures.length) {
    console.log('Paths that should be ignored but are not:');
    ignoredFailures.forEach((item) => console.log(`- ${item}`));
  }
  if (missingRequired.length) {
    console.log('Required deployment files missing from staging:');
    missingRequired.forEach((item) => console.log(`- ${item}`));
  }

  const passed =
    forbidden.length === 0 &&
    secretFindings.length === 0 &&
    ignoredFailures.length === 0 &&
    missingRequired.length === 0;

  if (!passed) {
    console.log('');
    console.log('FAIL: Do not commit or push.');
    process.exitCode = 1;
    return;
  }

  console.log('PASS: Staged files are ready for a safe first GitHub commit.');
}

try {
  main();
} catch (error) {
  console.error('');
  console.error(`FAIL: ${error.message}`);
  console.error('Do not commit or push.');
  process.exitCode = 1;
}
