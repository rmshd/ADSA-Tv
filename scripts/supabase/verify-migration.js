/* ADSA Updates - Verify core Supabase migration (read only) */

const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");
const { createClient } = require("@supabase/supabase-js");

const SERVER_DIR = path.resolve(__dirname, "..", "..");
dotenv.config({
  path: path.join(SERVER_DIR, ".env.supabase.local"),
  override: true,
});

const supabaseUrl = process.env.SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const bucket = process.env.SUPABASE_MEDIA_BUCKET || "adsa-media";

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function countRows(client, table) {
  const { count, error } = await client
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

async function listFolder(client, folder) {
  const { data, error } = await client.storage
    .from(bucket)
    .list(folder, { limit: 1000 });
  if (error) throw error;
  return data || [];
}

async function main() {
  const localMedia = readJson(
    path.join(SERVER_DIR, "data", "media.json")
  );
  const localState = readJson(
    path.join(SERVER_DIR, "data", "state.json")
  );
  const localPublished = readJson(
    path.join(SERVER_DIR, "data", "published.json")
  );

  const client = createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const mediaCount = await countRows(client, "media");
  const presetCount = await countRows(client, "message_presets");
  const storageLists = await Promise.all(
    ["images", "videos", "posters", "backgrounds"].map((folder) =>
      listFolder(client, folder)
    )
  );
  const storageCount = storageLists.reduce(
    (sum, entries) => sum + entries.length,
    0
  );

  const { data: published, error } = await client
    .from("published_state")
    .select("version, state_json")
    .eq("id", 1)
    .single();
  if (error) throw error;

  const checks = [
    ["Media rows", mediaCount, localMedia.length],
    ["Storage objects", storageCount, localMedia.length],
    ["Preset rows", presetCount, localState.presets.length],
    [
      "Published version",
      Number(published.version),
      Number(localPublished.version),
    ],
  ];

  let passed = true;
  console.log("ADSA Updates — Migration Verification\n");
  for (const [label, actual, expected] of checks) {
    const ok = actual === expected;
    passed = passed && ok;
    console.log(
      `${ok ? "PASS" : "FAIL"}  ${label}: ${actual} (expected ${expected})`
    );
  }

  if (!Array.isArray(published.state_json?.media)) {
    passed = false;
    console.log("FAIL  Published state media list is missing");
  } else {
    console.log(
      `PASS  Published state media list: ${published.state_json.media.length}`
    );
  }

  process.exitCode = passed ? 0 : 1;
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
