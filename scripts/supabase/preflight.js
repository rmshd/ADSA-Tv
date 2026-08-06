/* ADSA Updates - Supabase migration preflight
 *
 * This script is READ-ONLY:
 * - It does not upload media.
 * - It does not modify database rows.
 * - It does not change Auth users or Storage policies.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dotenv = require("dotenv");
const { createClient } = require("@supabase/supabase-js");

const SERVER_DIR = path.resolve(__dirname, "..", "..");
const ENV_FILE = path.join(SERVER_DIR, ".env.supabase.local");
const DATA_DIR = path.join(SERVER_DIR, "data");
const UPLOADS_DIR = path.join(SERVER_DIR, "uploads");
const LOGS_DIR = path.join(SERVER_DIR, "logs");
const REPORT_JSON = path.join(LOGS_DIR, "supabase-preflight-report.json");
const REPORT_TXT = path.join(LOGS_DIR, "supabase-preflight-report.txt");

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
]);

const EXTENSION_MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

function fail(message) {
  const error = new Error(message);
  error.isPreflightError = true;
  throw error;
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    fail(`Unable to read valid JSON: ${filePath}\n${error.message}`);
  }
}

function sanitizeUrl(value) {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "(invalid URL)";
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "0 B";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${bytes} B`;
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function findLocalFile(media) {
  const typeFolder = {
    image: "images",
    video: "videos",
    poster: "posters",
    background: "backgrounds",
    reusable: "posters",
  }[media.type];

  if (!typeFolder) return null;
  return path.join(UPLOADS_DIR, typeFolder, media.fileName || "");
}

async function countRows(supabase, table) {
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });

  if (error) fail(`Table check failed for ${table}: ${error.message}`);
  return count ?? 0;
}

async function main() {
  fs.mkdirSync(LOGS_DIR, { recursive: true });

  if (!fs.existsSync(ENV_FILE)) {
    fail(`Missing file: ${ENV_FILE}`);
  }

  dotenv.config({ path: ENV_FILE, override: true });

  const supabaseUrl = String(process.env.SUPABASE_URL || "").trim();
  const publishableKey = String(
    process.env.SUPABASE_PUBLISHABLE_KEY || ""
  ).trim();
  const secretKey = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  const bucket = String(
    process.env.SUPABASE_MEDIA_BUCKET || "adsa-media"
  ).trim();

  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(supabaseUrl)) {
    fail("SUPABASE_URL is missing or invalid.");
  }
  if (!publishableKey.startsWith("sb_publishable_")) {
    fail("SUPABASE_PUBLISHABLE_KEY is missing or invalid.");
  }
  if (!secretKey.startsWith("sb_secret_")) {
    fail("SUPABASE_SECRET_KEY is missing or invalid.");
  }
  if (bucket !== "adsa-media") {
    fail('SUPABASE_MEDIA_BUCKET must be exactly "adsa-media".');
  }

  const statePath = path.join(DATA_DIR, "state.json");
  const publishedPath = path.join(DATA_DIR, "published.json");
  const mediaPath = path.join(DATA_DIR, "media.json");

  const state = readJson(statePath);
  const published = readJson(publishedPath);
  const media = readJson(mediaPath);

  if (!Array.isArray(state.slides)) fail("state.json: slides must be an array.");
  if (!Array.isArray(state.presets)) fail("state.json: presets must be an array.");
  if (!Array.isArray(state.wings)) fail("state.json: wings must be an array.");
  if (!Array.isArray(media)) fail("media.json must contain an array.");
  if (!Number.isFinite(Number(published.version))) {
    fail("published.json: version is missing or invalid.");
  }

  const localMedia = [];
  const localErrors = [];

  for (const item of media) {
    const filePath = findLocalFile(item);
    if (!filePath || !fs.existsSync(filePath)) {
      localErrors.push(`Missing media file for ${item.id}: ${item.fileName}`);
      continue;
    }

    const stat = fs.statSync(filePath);
    const extension = path.extname(filePath).toLowerCase();
    const mimeType = EXTENSION_MIME[extension] || "application/octet-stream";

    if (stat.size > MAX_FILE_BYTES) {
      localErrors.push(
        `File exceeds 50 MB: ${item.fileName} (${formatBytes(stat.size)})`
      );
    }
    if (!ALLOWED_MIME.has(mimeType)) {
      localErrors.push(
        `Unsupported MIME type: ${item.fileName} (${mimeType})`
      );
    }
    if (
      Number.isFinite(Number(item.sizeBytes)) &&
      Number(item.sizeBytes) !== stat.size
    ) {
      localErrors.push(
        `Size mismatch: ${item.fileName}; JSON=${item.sizeBytes}, disk=${stat.size}`
      );
    }

    localMedia.push({
      id: item.id,
      name: item.name,
      type: item.type,
      fileName: item.fileName,
      bytes: stat.size,
      size: formatBytes(stat.size),
      mimeType,
      sha256: sha256File(filePath),
      localPath: path.relative(SERVER_DIR, filePath).replaceAll("\\", "/"),
    });
  }

  if (localErrors.length) {
    fail(`Local media validation failed:\n- ${localErrors.join("\n- ")}`);
  }

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const tableNames = [
    "profiles",
    "app_state",
    "published_state",
    "message_presets",
    "special_message",
    "media",
    "activity_logs",
  ];

  const tableCounts = {};
  for (const table of tableNames) {
    tableCounts[table] = await countRows(supabase, table);
  }

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("username, role")
    .in("username", ["admin", "usthad"])
    .order("username");

  if (profilesError) {
    fail(`Unable to verify roles: ${profilesError.message}`);
  }

  const roleMap = Object.fromEntries(
    (profiles || []).map((profile) => [profile.username, profile.role])
  );
  if (roleMap.admin !== "admin") {
    fail('Profile "admin" does not have the admin role.');
  }
  if (roleMap.usthad !== "usthad") {
    fail('Profile "usthad" does not have the usthad role.');
  }

  const { data: bucketInfo, error: bucketError } =
    await supabase.storage.getBucket(bucket);

  if (bucketError) {
    fail(`Unable to verify Storage bucket: ${bucketError.message}`);
  }
  if (!bucketInfo || bucketInfo.id !== bucket) {
    fail(`Storage bucket was not found: ${bucket}`);
  }
  if (!bucketInfo.public) {
    fail(`Storage bucket must be public: ${bucket}`);
  }

  const { data: existingObjects, error: listError } = await supabase.storage
    .from(bucket)
    .list("", { limit: 100, sortBy: { column: "name", order: "asc" } });

  if (listError) {
    fail(`Unable to list Storage bucket: ${listError.message}`);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    mode: "READ_ONLY_PREFLIGHT",
    supabase: {
      url: sanitizeUrl(supabaseUrl),
      bucket,
      bucketPublic: Boolean(bucketInfo.public),
      bucketFileSizeLimit: bucketInfo.file_size_limit ?? null,
      bucketAllowedMimeTypes: bucketInfo.allowed_mime_types ?? [],
      rootObjectCount: Array.isArray(existingObjects)
        ? existingObjects.length
        : 0,
      tableCounts,
      roles: roleMap,
    },
    local: {
      slides: state.slides.length,
      presets: state.presets.length,
      wings: state.wings.length,
      mediaRecords: media.length,
      publishedVersion: Number(published.version),
      totalMediaBytes: localMedia.reduce((sum, item) => sum + item.bytes, 0),
      totalMediaSize: formatBytes(
        localMedia.reduce((sum, item) => sum + item.bytes, 0)
      ),
      media: localMedia,
    },
    checks: {
      envFileFound: true,
      credentialsFormatValid: true,
      databaseReachable: true,
      expectedTablesReachable: true,
      rolesValid: true,
      bucketValid: true,
      localJsonValid: true,
      localMediaValid: true,
      writesPerformed: false,
    },
    result: "PASS",
  };

  fs.writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2) + "\n");

  const lines = [
    "ADSA Updates — Supabase Preflight",
    "=================================",
    "",
    `Result: ${report.result}`,
    "Mode: READ ONLY — no database or Storage writes were performed",
    `Generated: ${report.generatedAt}`,
    "",
    "Supabase",
    "--------",
    `URL: ${report.supabase.url}`,
    `Bucket: ${bucket}`,
    `Bucket public: ${report.supabase.bucketPublic}`,
    `Bucket root objects: ${report.supabase.rootObjectCount}`,
    `Roles: admin=${roleMap.admin}, usthad=${roleMap.usthad}`,
    "",
    "Current cloud row counts",
    "------------------------",
    ...Object.entries(tableCounts).map(([name, count]) => `${name}: ${count}`),
    "",
    "Local project",
    "-------------",
    `Slides: ${report.local.slides}`,
    `Presets: ${report.local.presets}`,
    `Wings: ${report.local.wings}`,
    `Media records/files: ${report.local.mediaRecords}`,
    `Total media: ${report.local.totalMediaSize}`,
    `Published version: ${report.local.publishedVersion}`,
    "",
    "Media files",
    "-----------",
    ...localMedia.map(
      (item) =>
        `${item.type.padEnd(6)} ${item.size.padStart(9)}  ${item.fileName}`
    ),
    "",
    "PASS: The project is ready for the controlled migration step.",
    "",
  ];

  fs.writeFileSync(REPORT_TXT, lines.join("\n"));

  console.log(lines.join("\n"));
  console.log(`Reports saved to:`);
  console.log(`- ${REPORT_TXT}`);
  console.log(`- ${REPORT_JSON}`);
}

main().catch((error) => {
  const message =
    error && error.message ? error.message : "Unknown preflight error";
  console.error("\nPREFLIGHT FAILED\n");
  console.error(message);
  console.error(
    "\nNo migration was performed. Correct the issue before continuing."
  );
  process.exitCode = 1;
});
