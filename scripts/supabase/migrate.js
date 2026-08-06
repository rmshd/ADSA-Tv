/* ADSA Updates - Controlled Supabase migration
 *
 * Modes:
 *   --plan     READ ONLY. Creates a migration plan report.
 *   --execute  Uploads media and writes core data after an exact confirmation.
 *
 * Activity logs are deliberately deferred to a later migration step.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dotenv = require("dotenv");
const { createClient } = require("@supabase/supabase-js");

const SERVER_DIR = path.resolve(__dirname, "..", "..");
const ENV_PATH = path.join(SERVER_DIR, ".env.supabase.local");
const DATA_DIR = path.join(SERVER_DIR, "data");
const UPLOADS_DIR = path.join(SERVER_DIR, "uploads");
const LOGS_DIR = path.join(SERVER_DIR, "logs");
const BACKUPS_DIR = path.resolve(SERVER_DIR, "..", "backups");

const PLAN_REPORT = path.join(LOGS_DIR, "supabase-migration-plan.txt");
const PLAN_JSON = path.join(LOGS_DIR, "supabase-migration-plan.json");
const EXEC_REPORT = path.join(LOGS_DIR, "supabase-migration-result.txt");
const EXEC_JSON = path.join(LOGS_DIR, "supabase-migration-result.json");

const MAX_FILE_BYTES = 50 * 1024 * 1024;

const MIME_BY_EXTENSION = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const FOLDER_BY_TYPE = {
  image: "images",
  video: "videos",
  poster: "posters",
  background: "backgrounds",
  reusable: "posters",
};

function parseArguments(argv) {
  const args = new Set(argv.slice(2));
  const confirmArg = argv
    .slice(2)
    .find((item) => item.startsWith("--confirm="));

  return {
    plan: args.has("--plan"),
    execute: args.has("--execute"),
    confirmation: confirmArg ? confirmArg.slice("--confirm=".length) : "",
  };
}

function fail(message) {
  throw new Error(message);
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    fail(`Unable to read valid JSON: ${filePath}\n${error.message}`);
  }
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isEmptyObject(value) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}

function formatBytes(bytes) {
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

function timestampForFileName() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function projectRefFromUrl(urlString) {
  const host = new URL(urlString).hostname;
  const suffix = ".supabase.co";
  if (!host.endsWith(suffix)) {
    fail("SUPABASE_URL does not use the expected supabase.co hostname.");
  }
  return host.slice(0, -suffix.length);
}

function getLocalMediaPath(mediaItem) {
  const folder = FOLDER_BY_TYPE[mediaItem.type];
  if (!folder) {
    fail(`Unsupported media type: ${mediaItem.type}`);
  }
  return path.join(UPLOADS_DIR, folder, mediaItem.fileName);
}

function getStoragePath(mediaItem) {
  const folder = FOLDER_BY_TYPE[mediaItem.type];
  if (!folder) {
    fail(`Unsupported media type: ${mediaItem.type}`);
  }
  return `${folder}/${mediaItem.fileName}`;
}

function getMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const mimeType = MIME_BY_EXTENSION[extension];
  if (!mimeType) {
    fail(`Unsupported media extension: ${path.basename(filePath)}`);
  }
  return mimeType;
}

function parseActivityLogCount() {
  const activityPath = path.join(SERVER_DIR, "logs", "activity.jsonl");
  if (!fs.existsSync(activityPath)) return 0;
  return fs
    .readFileSync(activityPath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean).length;
}

async function exactCount(supabase, tableName) {
  const { count, error } = await supabase
    .from(tableName)
    .select("*", { count: "exact", head: true });

  if (error) fail(`Unable to count ${tableName}: ${error.message}`);
  return count ?? 0;
}

async function getSingleton(supabase, tableName, columns) {
  const { data, error } = await supabase
    .from(tableName)
    .select(columns)
    .eq("id", 1)
    .maybeSingle();

  if (error) fail(`Unable to read ${tableName}: ${error.message}`);
  return data;
}

async function listStorageFolder(supabase, bucket, folder) {
  const { data, error } = await supabase.storage
    .from(bucket)
    .list(folder, {
      limit: 1000,
      sortBy: { column: "name", order: "asc" },
    });

  if (error) {
    fail(`Unable to list Storage folder ${folder}: ${error.message}`);
  }
  return data || [];
}

async function buildCloudSnapshot(supabase, bucket) {
  const tableNames = [
    "profiles",
    "app_state",
    "published_state",
    "message_presets",
    "special_message",
    "media",
    "activity_logs",
  ];

  const counts = {};
  for (const tableName of tableNames) {
    counts[tableName] = await exactCount(supabase, tableName);
  }

  const appState = await getSingleton(
    supabase,
    "app_state",
    "id, state_json, updated_at"
  );
  const publishedState = await getSingleton(
    supabase,
    "published_state",
    "id, version, state_json, published_at"
  );

  const storage = {};
  for (const folder of ["images", "videos", "posters", "backgrounds"]) {
    storage[folder] = await listStorageFolder(supabase, bucket, folder);
  }

  return { counts, appState, publishedState, storage };
}

function validateInitialCloud(snapshot) {
  const errors = [];

  if (snapshot.counts.profiles !== 2) {
    errors.push(
      `profiles should contain exactly 2 users, found ${snapshot.counts.profiles}`
    );
  }
  if (snapshot.counts.app_state !== 1) {
    errors.push(`app_state should contain 1 singleton row`);
  }
  if (snapshot.counts.published_state !== 1) {
    errors.push(`published_state should contain 1 singleton row`);
  }
  if (snapshot.counts.special_message !== 1) {
    errors.push(`special_message should contain 1 singleton row`);
  }
  if (snapshot.counts.message_presets !== 0) {
    errors.push(
      `message_presets is not empty (${snapshot.counts.message_presets})`
    );
  }
  if (snapshot.counts.media !== 0) {
    errors.push(`media is not empty (${snapshot.counts.media})`);
  }
  if (snapshot.counts.activity_logs !== 0) {
    errors.push(
      `activity_logs is not empty (${snapshot.counts.activity_logs})`
    );
  }

  if (
    snapshot.appState &&
    !isEmptyObject(snapshot.appState.state_json || {})
  ) {
    errors.push("app_state already contains non-empty cloud data");
  }

  if (
    snapshot.publishedState &&
    Number(snapshot.publishedState.version) !== 0
  ) {
    errors.push(
      `published_state version is not zero (${snapshot.publishedState.version})`
    );
  }

  if (
    snapshot.publishedState &&
    !isEmptyObject(snapshot.publishedState.state_json || {})
  ) {
    errors.push("published_state already contains non-empty cloud data");
  }

  const objectCount = Object.values(snapshot.storage).reduce(
    (sum, entries) => sum + entries.length,
    0
  );
  if (objectCount !== 0) {
    errors.push(`Storage bucket already contains ${objectCount} objects`);
  }

  return errors;
}

function loadLocalProject() {
  const state = readJson(path.join(DATA_DIR, "state.json"));
  const published = readJson(path.join(DATA_DIR, "published.json"));
  const media = readJson(path.join(DATA_DIR, "media.json"));

  if (!Array.isArray(state.slides)) fail("state.json slides must be an array.");
  if (!Array.isArray(state.presets)) fail("state.json presets must be an array.");
  if (!Array.isArray(state.wings)) fail("state.json wings must be an array.");
  if (!Array.isArray(media)) fail("media.json must contain an array.");

  const mediaPlan = media.map((item) => {
    const localPath = getLocalMediaPath(item);
    if (!fs.existsSync(localPath)) {
      fail(`Media file is missing: ${localPath}`);
    }

    const stat = fs.statSync(localPath);
    if (stat.size > MAX_FILE_BYTES) {
      fail(
        `Media file exceeds 50 MB: ${item.fileName} (${formatBytes(stat.size)})`
      );
    }

    const mimeType = getMimeType(localPath);
    const storagePath = getStoragePath(item);

    return {
      ...item,
      localPath,
      storagePath,
      mimeType,
      actualSizeBytes: stat.size,
      sha256: sha256File(localPath),
      uploadMethod: "STANDARD",
    };
  });

  return {
    state,
    published,
    media,
    mediaPlan,
    activityLogCount: parseActivityLogCount(),
  };
}

function createPresetRows(state) {
  return state.presets.map((preset, index) => ({
    id: preset.id,
    type: preset.type || "message",
    name: preset.name || "",
    title: preset.title || "",
    caption: preset.caption || "",
    display_time: preset.time || "",
    icon: preset.icon || "",
    sort_order: index,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }));
}

function createSpecialMessageRow(state) {
  const message = state.specialMessage || {};
  return {
    id: 1,
    preset_id:
      message.presetId && message.presetId !== "Custom Message"
        ? message.presetId
        : null,
    title: message.title || "",
    caption: message.caption || "",
    display_time: message.time || "",
    active: Boolean(message.active),
    updated_at: message.updatedAt || new Date().toISOString(),
    updated_by: null,
  };
}

function createCloudMediaRow(item, bucket, publicUrl) {
  return {
    id: item.id,
    name: item.name,
    type: item.type,
    size_bytes: item.actualSizeBytes,
    bucket,
    storage_path: item.storagePath,
    mime_type: item.mimeType,
    created_at: item.createdAt || new Date().toISOString(),
    updated_at: item.updatedAt || item.createdAt || new Date().toISOString(),
    uploaded_by: null,
    publicUrl,
  };
}

function transformPublishedState(
  published,
  mediaRows,
  supabaseUrl
) {
  const output = deepClone(published);
  const publicMedia = mediaRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    size: formatBytes(row.size_bytes),
    sizeBytes: row.size_bytes,
    url: row.publicUrl,
    fileName: path.basename(row.storage_path),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    storagePath: row.storage_path,
    bucket: row.bucket,
    mimeType: row.mime_type,
  }));

  output.media = publicMedia;
  output.mediaMap = Object.fromEntries(
    publicMedia.map((item) => [item.id, item])
  );
  output.publicBaseUrl = supabaseUrl;
  return output;
}

function createPlanReport(local, cloud, configuration) {
  const totalBytes = local.mediaPlan.reduce(
    (sum, item) => sum + item.actualSizeBytes,
    0
  );
  const standardCount = local.mediaPlan.length;
  const resumableCount = 0;

  return {
    generatedAt: new Date().toISOString(),
    mode: "READ_ONLY_MIGRATION_PLAN",
    writesPerformed: false,
    configuration: {
      supabaseUrl: configuration.supabaseUrl,
      bucket: configuration.bucket,
    },
    local: {
      slides: local.state.slides.length,
      presets: local.state.presets.length,
      wings: local.state.wings.length,
      mediaFiles: local.mediaPlan.length,
      totalMediaBytes: totalBytes,
      totalMediaSize: formatBytes(totalBytes),
      publishedVersion: Number(local.published.version),
      activityLogsDeferred: local.activityLogCount,
    },
    uploads: {
      standardCount,
      resumableCount,
      files: local.mediaPlan.map((item) => ({
        id: item.id,
        name: item.name,
        type: item.type,
        sizeBytes: item.actualSizeBytes,
        size: formatBytes(item.actualSizeBytes),
        storagePath: item.storagePath,
        mimeType: item.mimeType,
        uploadMethod: item.uploadMethod,
        sha256: item.sha256,
      })),
    },
    cloudBeforeMigration: cloud,
    plannedWrites: {
      storageObjects: local.mediaPlan.length,
      mediaRows: local.mediaPlan.length,
      presetRows: local.state.presets.length,
      appStateRows: 1,
      publishedStateRows: 1,
      specialMessageRows: 1,
      activityLogRows: 0,
    },
    deferred: [
      `${local.activityLogCount} historical activity log rows`,
      "Admin/TV frontend integration",
      "Cloud hosting and Android URL changes",
    ],
    result: "READY_FOR_CONTROLLED_EXECUTION",
  };
}

function writePlanFiles(plan) {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
  fs.writeFileSync(PLAN_JSON, JSON.stringify(plan, null, 2) + "\n");

  const lines = [
    "ADSA Updates — Supabase Migration Plan",
    "======================================",
    "",
    `Result: ${plan.result}`,
    "Mode: READ ONLY — no cloud writes or uploads were performed",
    `Generated: ${plan.generatedAt}`,
    "",
    "Local data to migrate",
    "---------------------",
    `Slides: ${plan.local.slides}`,
    `Message presets: ${plan.local.presets}`,
    `Wings: ${plan.local.wings}`,
    `Media files: ${plan.local.mediaFiles}`,
    `Total media: ${plan.local.totalMediaSize}`,
    `Published version: ${plan.local.publishedVersion}`,
    "",
    "Upload method",
    "-------------",
    `Standard uploads (6 MB or smaller): ${plan.uploads.standardCount}`,
    `TUS resumable uploads (over 6 MB): ${plan.uploads.resumableCount}`,
    "",
    "Media plan",
    "----------",
    ...plan.uploads.files.map(
      (file) =>
        `${file.uploadMethod.padEnd(13)} ${file.size.padStart(9)}  ${file.storagePath}`
    ),
    "",
    "Planned cloud writes",
    "--------------------",
    `Storage objects: ${plan.plannedWrites.storageObjects}`,
    `Media table rows: ${plan.plannedWrites.mediaRows}`,
    `Message preset rows: ${plan.plannedWrites.presetRows}`,
    `App state singleton: ${plan.plannedWrites.appStateRows}`,
    `Published state singleton: ${plan.plannedWrites.publishedStateRows}`,
    `Special message singleton: ${plan.plannedWrites.specialMessageRows}`,
    "",
    "Deferred to later steps",
    "-----------------------",
    ...plan.deferred.map((item) => `- ${item}`),
    "",
    "READY: The controlled execute command may be run after review.",
    "",
  ];

  fs.writeFileSync(PLAN_REPORT, lines.join("\n"));
  console.log(lines.join("\n"));
  console.log(`Plan reports saved to:`);
  console.log(`- ${PLAN_REPORT}`);
  console.log(`- ${PLAN_JSON}`);
}

async function findExistingObject(
  supabase,
  bucket,
  storagePath
) {
  const folder = path.posix.dirname(storagePath);
  const fileName = path.posix.basename(storagePath);
  const entries = await listStorageFolder(supabase, bucket, folder);
  return entries.find((entry) => entry.name === fileName) || null;
}

async function uploadStandard(
  supabase,
  bucket,
  item
) {
  const body = fs.readFileSync(item.localPath);
  const { error } = await supabase.storage
    .from(bucket)
    .upload(item.storagePath, body, {
      contentType: item.mimeType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (error) {
    fail(`Standard upload failed for ${item.name}: ${error.message}`);
  }
}

async function uploadMedia(
  supabase,
  projectRef,
  bucket,
  item
) {
  const existing = await findExistingObject(
    supabase,
    bucket,
    item.storagePath
  );

  if (existing) {
    const existingSize = Number(existing.metadata?.size ?? NaN);
    if (
      Number.isFinite(existingSize) &&
      existingSize !== item.actualSizeBytes
    ) {
      fail(
        `Cloud object exists with a different size: ${item.storagePath}`
      );
    }

    console.log(`SKIP existing object: ${item.storagePath}`);
    return "SKIPPED_EXISTING";
  }

  console.log(
    `UPLOAD ${item.uploadMethod}: ${item.storagePath} (${formatBytes(item.actualSizeBytes)})`
  );

  // One-time migration uses Supabase standard upload for every current file.
  // All current files are below the bucket's 50 MB limit.
  await uploadStandard(supabase, bucket, item);

  return "UPLOADED";
}

async function saveLocalMigrationBackup(local) {
  const backupDir = path.join(
    BACKUPS_DIR,
    `supabase-migration-${timestampForFileName()}`
  );
  fs.mkdirSync(backupDir, { recursive: true });

  const files = [
    path.join(DATA_DIR, "state.json"),
    path.join(DATA_DIR, "published.json"),
    path.join(DATA_DIR, "media.json"),
  ];
  for (const source of files) {
    fs.copyFileSync(
      source,
      path.join(backupDir, path.basename(source))
    );
  }

  const manifest = {
    createdAt: new Date().toISOString(),
    publishedVersion: local.published.version,
    media: local.mediaPlan.map((item) => ({
      id: item.id,
      localPath: path.relative(SERVER_DIR, item.localPath),
      storagePath: item.storagePath,
      bytes: item.actualSizeBytes,
      sha256: item.sha256,
    })),
  };

  fs.writeFileSync(
    path.join(backupDir, "migration-manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );

  return backupDir;
}

async function executeMigration(
  supabase,
  projectRef,
  bucket,
  supabaseUrl,
  local
) {
  const backupDir = await saveLocalMigrationBackup(local);

  const uploadResults = [];
  const cloudMediaRows = [];

  for (const item of local.mediaPlan) {
    const result = await uploadMedia(
      supabase,
      projectRef,
      bucket,
      item
    );

    const { data: publicUrlData } = supabase.storage
      .from(bucket)
      .getPublicUrl(item.storagePath);

    const publicUrl = publicUrlData?.publicUrl;
    if (!publicUrl) {
      fail(`Unable to generate public URL: ${item.storagePath}`);
    }

    uploadResults.push({
      id: item.id,
      storagePath: item.storagePath,
      result,
      publicUrl,
    });

    cloudMediaRows.push(
      createCloudMediaRow(item, bucket, publicUrl)
    );
  }

  const databaseMediaRows = cloudMediaRows.map(
    ({ publicUrl, ...row }) => row
  );

  const { error: mediaError } = await supabase
    .from("media")
    .upsert(databaseMediaRows, { onConflict: "id" });

  if (mediaError) {
    fail(`Unable to migrate media rows: ${mediaError.message}`);
  }

  const presetRows = createPresetRows(local.state);
  if (presetRows.length) {
    const { error: presetError } = await supabase
      .from("message_presets")
      .upsert(presetRows, { onConflict: "id" });

    if (presetError) {
      fail(`Unable to migrate presets: ${presetError.message}`);
    }
  }

  const { error: appStateError } = await supabase
    .from("app_state")
    .upsert(
      {
        id: 1,
        state_json: local.state,
        updated_at:
          local.state.updatedAt || new Date().toISOString(),
        updated_by: null,
      },
      { onConflict: "id" }
    );

  if (appStateError) {
    fail(`Unable to migrate app state: ${appStateError.message}`);
  }

  const cloudPublished = transformPublishedState(
    local.published,
    cloudMediaRows,
    supabaseUrl
  );

  const { error: publishedError } = await supabase
    .from("published_state")
    .upsert(
      {
        id: 1,
        version: Number(local.published.version),
        state_json: cloudPublished,
        published_at:
          local.published.publishedAt ||
          new Date().toISOString(),
        published_by: null,
      },
      { onConflict: "id" }
    );

  if (publishedError) {
    fail(
      `Unable to migrate published state: ${publishedError.message}`
    );
  }

  const { error: specialMessageError } = await supabase
    .from("special_message")
    .upsert(createSpecialMessageRow(local.state), {
      onConflict: "id",
    });

  if (specialMessageError) {
    fail(
      `Unable to migrate special message: ${specialMessageError.message}`
    );
  }

  return {
    backupDir,
    uploadResults,
    cloudMediaRows,
    cloudPublished,
  };
}

async function verifyCoreMigration(
  supabase,
  bucket,
  local
) {
  const counts = {
    media: await exactCount(supabase, "media"),
    message_presets: await exactCount(
      supabase,
      "message_presets"
    ),
  };

  const published = await getSingleton(
    supabase,
    "published_state",
    "id, version, state_json, published_at"
  );
  const appState = await getSingleton(
    supabase,
    "app_state",
    "id, state_json, updated_at"
  );

  const storageCount = (
    await Promise.all(
      ["images", "videos", "posters", "backgrounds"].map(
        (folder) => listStorageFolder(supabase, bucket, folder)
      )
    )
  ).reduce((sum, entries) => sum + entries.length, 0);

  const errors = [];
  if (counts.media !== local.mediaPlan.length) {
    errors.push(
      `Expected ${local.mediaPlan.length} media rows; found ${counts.media}`
    );
  }
  if (counts.message_presets !== local.state.presets.length) {
    errors.push(
      `Expected ${local.state.presets.length} presets; found ${counts.message_presets}`
    );
  }
  if (Number(published?.version) !== Number(local.published.version)) {
    errors.push(
      `Expected published version ${local.published.version}; found ${published?.version}`
    );
  }
  if (
    !appState ||
    !appState.state_json ||
    !Array.isArray(appState.state_json.slides)
  ) {
    errors.push("Cloud app_state does not contain slides");
  }
  if (storageCount !== local.mediaPlan.length) {
    errors.push(
      `Expected ${local.mediaPlan.length} Storage objects; found ${storageCount}`
    );
  }

  return {
    passed: errors.length === 0,
    errors,
    counts,
    storageCount,
    publishedVersion: Number(published?.version),
  };
}

async function main() {
  const args = parseArguments(process.argv);

  if (!args.plan && !args.execute) {
    fail(
      "Choose one mode: --plan or --execute. Use npm scripts from package.json."
    );
  }
  if (args.plan && args.execute) {
    fail("Choose only one mode.");
  }
  if (
    args.execute &&
    args.confirmation !== "ADSA-MIGRATE-TO-SUPABASE"
  ) {
    fail(
      "Execution confirmation is missing. Use the provided npm script."
    );
  }

  fs.mkdirSync(LOGS_DIR, { recursive: true });

  if (!fs.existsSync(ENV_PATH)) {
    fail(`Missing local secret file: ${ENV_PATH}`);
  }

  dotenv.config({ path: ENV_PATH, override: true });

  const supabaseUrl = String(
    process.env.SUPABASE_URL || ""
  ).trim();
  const secretKey = String(
    process.env.SUPABASE_SECRET_KEY || ""
  ).trim();
  const bucket = String(
    process.env.SUPABASE_MEDIA_BUCKET || "adsa-media"
  ).trim();

  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(supabaseUrl)) {
    fail("SUPABASE_URL is missing or invalid.");
  }
  if (!secretKey.startsWith("sb_secret_")) {
    fail("SUPABASE_SECRET_KEY is missing or invalid.");
  }
  if (bucket !== "adsa-media") {
    fail('SUPABASE_MEDIA_BUCKET must be exactly "adsa-media".');
  }

  const projectRef = projectRefFromUrl(supabaseUrl);
  const supabase = createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const local = loadLocalProject();
  const cloud = await buildCloudSnapshot(supabase, bucket);
  const initialErrors = validateInitialCloud(cloud);

  if (args.plan) {
    if (initialErrors.length) {
      fail(
        `Cloud is not in the expected empty migration state:\n- ${initialErrors.join("\n- ")}`
      );
    }

    const plan = createPlanReport(local, cloud, {
      supabaseUrl,
      bucket,
    });
    writePlanFiles(plan);
    return;
  }

  // Execute mode allows a clean start or a resume after a partially completed run.
  // It refuses to overwrite an unrelated published version.
  if (
    Number(cloud.publishedState?.version || 0) !== 0 &&
    Number(cloud.publishedState?.version || 0) !==
      Number(local.published.version)
  ) {
    fail(
      `Cloud published version is ${cloud.publishedState?.version}; local version is ${local.published.version}. Refusing to overwrite.`
    );
  }

  const execution = await executeMigration(
    supabase,
    projectRef,
    bucket,
    supabaseUrl,
    local
  );
  const verification = await verifyCoreMigration(
    supabase,
    bucket,
    local
  );

  const result = {
    generatedAt: new Date().toISOString(),
    mode: "CONTROLLED_EXECUTION",
    result: verification.passed ? "PASS" : "FAIL",
    writesPerformed: true,
    localBackupDirectory: execution.backupDir,
    uploaded: execution.uploadResults,
    database: {
      mediaRows: local.mediaPlan.length,
      presetRows: local.state.presets.length,
      appStateRows: 1,
      publishedStateRows: 1,
      specialMessageRows: 1,
    },
    verification,
    activityLogsDeferred: local.activityLogCount,
  };

  fs.writeFileSync(
    EXEC_JSON,
    JSON.stringify(result, null, 2) + "\n"
  );

  const lines = [
    "ADSA Updates — Supabase Core Migration Result",
    "=============================================",
    "",
    `Result: ${result.result}`,
    `Generated: ${result.generatedAt}`,
    `Local backup: ${result.localBackupDirectory}`,
    "",
    "Storage",
    "-------",
    ...result.uploaded.map(
      (item) => `${item.result.padEnd(16)} ${item.storagePath}`
    ),
    "",
    "Database",
    "--------",
    `Media rows: ${result.database.mediaRows}`,
    `Message presets: ${result.database.presetRows}`,
    `App state rows: ${result.database.appStateRows}`,
    `Published state rows: ${result.database.publishedStateRows}`,
    `Special message rows: ${result.database.specialMessageRows}`,
    "",
    "Verification",
    "------------",
    `Storage objects: ${verification.storageCount}`,
    `Cloud media rows: ${verification.counts.media}`,
    `Cloud presets: ${verification.counts.message_presets}`,
    `Published version: ${verification.publishedVersion}`,
    "",
    `Historical activity logs deferred: ${result.activityLogsDeferred}`,
    "",
  ];

  if (verification.errors.length) {
    lines.push("Errors:");
    lines.push(...verification.errors.map((error) => `- ${error}`));
  } else {
    lines.push(
      "PASS: Core data and media were migrated successfully."
    );
  }
  lines.push("");

  fs.writeFileSync(EXEC_REPORT, lines.join("\n"));
  console.log(lines.join("\n"));
  console.log(`Result reports saved to:`);
  console.log(`- ${EXEC_REPORT}`);
  console.log(`- ${EXEC_JSON}`);

  if (!verification.passed) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("\nMIGRATION STOPPED\n");
  console.error(error.message || error);
  console.error(
    "\nNo automatic destructive cleanup was performed."
  );
  process.exitCode = 1;
});
