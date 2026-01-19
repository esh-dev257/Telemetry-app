import "dotenv/config";
import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import chokidar from "chokidar";
import admin from "firebase-admin";
import iconv from "iconv-lite";

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 8080;

const FILE = process.env.TELEMETRY_FILE
  ? path.resolve(process.cwd(), process.env.TELEMETRY_FILE)
  : null;

const servicePath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
  ? path.resolve(process.cwd(), process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
  : null;

if (!FILE) throw new Error("TELEMETRY_FILE missing");
if (!servicePath || !fs.existsSync(servicePath))
  throw new Error(`Service account JSON not found at: ${servicePath}`);

admin.initializeApp({
  credential: admin.credential.cert(
    JSON.parse(fs.readFileSync(servicePath, "utf8"))
  ),
  projectId: process.env.FIREBASE_PROJECT_ID,
});

const db = admin.firestore();
const col = db.collection("telemetry");

// ---------------- SSE ----------------
const clients = new Set();

function sseSend(res, event, data) {
  try {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch (e) {
    clients.delete(res);
  }
}

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  clients.add(res);
  sseSend(res, "hello", { ok: true, ts: Date.now() });

  req.on("close", () => clients.delete(res));
});

// ------------- REST -------------
app.get("/api/telemetry", async (req, res) => {
  try {
    const snap = await col.get();
    res.json(snap.docs.map((d) => ({ Id: d.id, ...d.data() })));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

// ---------------- Ingestion ----------------
let watcher = null;
let running = false;
const lastById = new Map();

async function upsertRecord(obj) {
  if (obj == null || obj.Id == null) return;

  const id = String(obj.Id);
  const payload = { ...obj, Id: id };

  const comparable = JSON.stringify(payload);
  if (lastById.get(id) === comparable) return;

  await col.doc(id).set(payload, { merge: true });
  lastById.set(id, comparable);

  const evt = { type: "upsert", ...payload };
  for (const res of clients) sseSend(res, "telemetry", evt);
  
  console.log(`✓ Upserted Id=${id}`);
}

// Detect encoding and convert to string
function decodeFile(buffer) {
  // UTF-16 LE BOM (FF FE) - Windows Notepad "Unicode"
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    console.log("📄 Detected: UTF-16 LE (Windows Notepad Unicode)");
    return iconv.decode(buffer, "utf-16le");
  }

  // UTF-16 BE BOM (FE FF)
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    console.log("📄 Detected: UTF-16 BE");
    return iconv.decode(buffer, "utf-16be");
  }

  // UTF-8 BOM (EF BB BF)
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    console.log("📄 Detected: UTF-8 with BOM");
    return buffer.toString("utf8").slice(1);
  }

  // Check for UTF-16 without BOM (null bytes between characters)
  let nullCount = 0;
  const checkLength = Math.min(100, buffer.length);
  for (let i = 0; i < checkLength; i++) {
    if (buffer[i] === 0x00) nullCount++;
  }

  if (nullCount > checkLength * 0.3) {
    console.log("📄 Detected: UTF-16 LE (no BOM)");
    return iconv.decode(buffer, "utf-16le");
  }

  // Default: UTF-8
  console.log("📄 Detected: UTF-8");
  return buffer.toString("utf8");
}

async function reloadWholeFileAndUpsert() {
  if (!fs.existsSync(FILE)) {
    console.error("File does not exist:", FILE);
    return;
  }

  try {
    const buffer = await fs.promises.readFile(FILE);
    
    // Decode with auto-detection
    let text = decodeFile(buffer);

    // Clean up the text
    text = text
      .replace(/^\uFEFF/, "")      // Remove BOM character
      .replace(/^\uFFFE/, "")      // Remove reverse BOM
      .replace(/\x00/g, "")        // Remove any remaining null bytes
      .replace(/\r\n/g, "\n")      // Normalize Windows line endings
      .replace(/\r/g, "\n");       // Normalize old Mac line endings

    const lines = text.split("\n").filter((line) => line.trim() !== "");

    console.log(`\n📊 Processing ${lines.length} lines...`);

    let success = 0;
    let failed = 0;

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;

      try {
        const obj = JSON.parse(trimmed);
        await upsertRecord(obj);
        success++;
      } catch (e) {
        console.error(`❌ Line ${i + 1}: ${e.message}`);
        console.error(`   Content: "${trimmed.substring(0, 50)}..."`);
        failed++;
      }
    }

    console.log(`✅ Done: ${success} success, ${failed} failed\n`);
  } catch (e) {
    console.error("Error reading file:", e.message);
  }
}

// Debounce
let reading = false;
let pending = false;

async function safeReload() {
  if (reading) {
    pending = true;
    return;
  }
  reading = true;
  try {
    await reloadWholeFileAndUpsert();
  } finally {
    reading = false;
    if (pending) {
      pending = false;
      await safeReload();
    }
  }
}

function startWatching() {
  if (running) return;
  running = true;

  console.log(`\n🚀 Starting watcher for: ${FILE}\n`);

  watcher = chokidar.watch(FILE, {
    ignoreInitial: false,
    usePolling: true,
    interval: 100,
    awaitWriteFinish: {
      stabilityThreshold: 300,
      pollInterval: 100,
    },
  });

  let t = null;
  const trigger = () => {
    if (!running) return;
    clearTimeout(t);
    t = setTimeout(() => safeReload().catch(console.error), 100);
  };

  watcher.on("add", trigger);
  watcher.on("change", trigger);
  watcher.on("error", (err) => console.error("Watcher error:", err));

  safeReload().catch(console.error);
}

async function stopWatching() {
  running = false;
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  console.log("🛑 Watcher stopped");
}

app.post("/api/start", (req, res) => {
  startWatching();
  res.json({ ok: true, running: true, file: FILE });
});

app.post("/api/stop", async (req, res) => {
  await stopWatching();
  res.json({ ok: true, running: false });
});

app.listen(PORT, () => {
  console.log(`\n========================================`);
  console.log(`🖥️  Backend: http://localhost:${PORT}`);
  console.log(`📁 File: ${FILE}`);
  console.log(`========================================\n`);
});