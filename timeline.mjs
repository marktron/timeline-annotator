#!/usr/bin/env node

import { execSync, exec } from "child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { readdirSync } from "fs";

// --- Config ---
const args = process.argv.slice(2);

if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
  console.log(`
  Timeline Annotator
  ──────────────────
  Extracts frames from a video and generates an interactive
  HTML timeline with sticky-note annotations.

  Usage:
    node timeline.mjs <video-file> [options]

  Options:
    --interval <seconds>   Time between frames (default: 5)
    --width <pixels>       Frame thumbnail width (default: 240)
    --output <file>        Output HTML path (default: timeline.html)
    --open                 Open in browser after generating
    -h, --help             Show this help

  Examples:
    node timeline.mjs recording.mov
    node timeline.mjs demo.mov --interval 2 --width 320 --open
    node timeline.mjs screen.mov --output review.html
  `);
  process.exit(0);
}

const videoPath = args[0];
const interval = Number(args[args.indexOf("--interval") + 1]) || 5;
const thumbSize = Number(args[args.indexOf("--width") + 1]) || 360;
const outputPath =
  args.includes("--output") ? args[args.indexOf("--output") + 1] : "timeline.html";
const shouldOpen = args.includes("--open");

// --- Check ffmpeg ---
try {
  execSync("ffmpeg -version", { stdio: "ignore" });
} catch {
  console.error("Error: ffmpeg is not installed or not in PATH.");
  console.error("Install it with: brew install ffmpeg");
  process.exit(1);
}

// --- Get video duration ---
console.log(`\n  Reading: ${videoPath}`);

let duration;
try {
  const probe = execSync(
    `ffprobe -v error -show_entries format=duration -of csv=p=0 "${videoPath}"`,
    { encoding: "utf-8" }
  ).trim();
  duration = parseFloat(probe);
} catch (e) {
  console.error("Error: Could not read video file.", e.message);
  process.exit(1);
}

if (!duration || !isFinite(duration)) {
  console.error("Error: Could not determine video duration.");
  process.exit(1);
}

// --- Get video dimensions ---
let videoWidth, videoHeight;
try {
  const dims = execSync(
    `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "${videoPath}"`,
    { encoding: "utf-8" }
  ).trim();
  [videoWidth, videoHeight] = dims.split("x").map(Number);
} catch (e) {
  console.error("Error: Could not determine video dimensions.", e.message);
  process.exit(1);
}

const isPortrait = videoHeight > videoWidth;
const frameWidth = isPortrait ? Math.round(thumbSize * (videoWidth / videoHeight)) : thumbSize;
const frameHeight = isPortrait ? thumbSize : Math.round(thumbSize * (videoHeight / videoWidth));

const formatTime = (s) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

console.log(`  Dimensions: ${videoWidth}x${videoHeight}${isPortrait ? " (portrait)" : ""}`);
console.log(`  Duration: ${formatTime(duration)}`);
console.log(`  Thumbnails: ${frameWidth}x${frameHeight}`);
console.log(`  Interval: every ${interval}s → ~${Math.ceil(duration / interval)} frames`);

// --- Extract frames ---
const tmpDir = mkdtempSync(join(tmpdir(), "timeline-"));
console.log(`  Extracting frames...`);

try {
  execSync(
    `ffmpeg -i "${videoPath}" -vf "fps=1/${interval},scale=${frameWidth}:${frameHeight}:force_original_aspect_ratio=increase,crop=${frameWidth}:${frameHeight}" -q:v 3 -y "${join(tmpDir, "frame-%04d.jpg")}"`,
    { stdio: "ignore" }
  );
} catch (e) {
  console.error("Error: ffmpeg frame extraction failed.", e.message);
  rmSync(tmpDir, { recursive: true });
  process.exit(1);
}

// --- Read frames as base64 ---
const frameFiles = readdirSync(tmpDir)
  .filter((f) => f.endsWith(".jpg"))
  .sort();

console.log(`  Extracted ${frameFiles.length} frames`);

const frames = frameFiles.map((f, i) => {
  const data = readFileSync(join(tmpDir, f));
  return {
    dataUrl: `data:image/jpeg;base64,${data.toString("base64")}`,
    time: i * interval,
  };
});

// --- Cleanup temp ---
rmSync(tmpDir, { recursive: true });

// --- Build HTML ---
console.log(`  Building HTML...`);

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Timeline — ${videoPath.split("/").pop()}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap');

  * { margin: 0; padding: 0; box-sizing: border-box; }

  :root {
    --bg: #0D0D0F;
    --surface: #17171A;
    --border: #2A2A30;
    --text: #E8E6E3;
    --text-dim: #6B6B70;
    --accent: #FFE566;
    --accent-bg: rgba(255,229,102,0.1);
  }

  body {
    font-family: 'JetBrains Mono', monospace;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }

  .header {
    padding: 20px 28px 14px;
    border-bottom: 1px solid var(--border);
  }
  .header h1 {
    font-size: 18px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .header .meta {
    font-size: 11px;
    color: var(--text-dim);
    margin-top: 4px;
  }

  .toolbar {
    padding: 10px 28px;
    display: flex;
    align-items: center;
    gap: 10px;
    border-bottom: 1px solid var(--border);
    flex-wrap: wrap;
  }
  .toolbar .sep {
    width: 1px;
    height: 18px;
    background: var(--border);
  }

  button {
    font-family: inherit;
    font-size: 11px;
    padding: 5px 12px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface);
    color: #A0A0A5;
    cursor: pointer;
    transition: all 0.15s;
  }
  button:hover { border-color: #444; color: var(--text); }
  button.active {
    border-color: var(--accent);
    background: var(--accent-bg);
    color: var(--accent);
  }

  .color-dot {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    cursor: pointer;
    border: 2px solid transparent;
    transition: border 0.15s;
  }
  .color-dot.active { border-color: #fff; }

  .strip-wrap {
    flex: 1;
    overflow-x: auto;
    overflow-y: visible;
    padding: 28px;
    position: relative;
  }
  .strip-wrap.crosshair { cursor: crosshair; }

  .strip {
    position: relative;
    display: flex;
    gap: 4px;
    padding-top: 140px;
    padding-bottom: 20px;
  }

  .frame-box { flex-shrink: 0; width: ${frameWidth}px; }
  .frame-box img {
    width: ${frameWidth}px;
    height: ${frameHeight}px;
    border-radius: 4px;
    display: block;
    border: 1px solid var(--border);
    object-fit: cover;
  }
  .frame-box .tc {
    font-size: 10px;
    color: #8A8A90;
    text-align: center;
    margin-top: 5px;
    letter-spacing: 0.05em;
  }

  .sticky {
    position: absolute;
    min-width: 160px;
    max-width: 240px;
    padding: 7px 9px;
    border-radius: 2px 7px 7px 7px;
    font-size: 11px;
    line-height: 1.4;
    cursor: grab;
    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    user-select: none;
    z-index: 10;
  }
  .sticky.editing {
    width: 200px;
    cursor: default;
    z-index: 20;
  }
  .sticky .del-btn {
    position: absolute;
    top: -6px;
    right: -6px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #FF4444;
    color: #FFF;
    font-size: 10px;
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .sticky:hover .del-btn {
    opacity: 1;
  }
  .sticky textarea {
    width: 100%;
    border: none;
    background: transparent;
    color: inherit;
    font-family: inherit;
    font-size: 11px;
    resize: vertical;
    outline: none;
    min-height: 40px;
  }
  .sticky .actions {
    display: flex;
    gap: 6px;
    margin-top: 4px;
    justify-content: flex-end;
  }
  .sticky .actions button {
    font-size: 10px;
    padding: 2px 8px;
    border: 1px solid rgba(0,0,0,0.2);
    background: rgba(255,255,255,0.25);
    color: inherit;
  }
  .sticky .time-label {
    font-size: 9px;
    margin-top: 3px;
    opacity: 0.6;
  }
  .sticky .placeholder {
    opacity: 0.5;
    font-style: italic;
  }

  .export-panel {
    padding: 16px 28px;
    border-top: 1px solid var(--border);
    display: none;
    background: var(--surface);
  }
  .export-panel.show { display: block; }
  .export-panel pre {
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 12px;
    font-size: 11px;
    color: var(--text-dim);
    max-height: 200px;
    overflow: auto;
    white-space: pre-wrap;
    margin-top: 8px;
  }
</style>
</head>
<body>

<div class="header">
  <h1>${videoPath.split("/").pop()}</h1>
  <div class="meta" id="meta">${frameFiles.length} frames · ${formatTime(duration)} · 0 notes</div>
</div>

<div class="toolbar" id="toolbar">
  <button id="addBtn" onclick="toggleAdd()">+ Add Note</button>
  <div class="sep"></div>
  <div class="color-dot active" data-idx="0" style="background:#FFE566" onclick="pickColor(0)"></div>
  <div class="color-dot" data-idx="1" style="background:#FF9F7F" onclick="pickColor(1)"></div>
  <div class="color-dot" data-idx="2" style="background:#A8E6CF" onclick="pickColor(2)"></div>
  <div class="color-dot" data-idx="3" style="background:#C5B3F5" onclick="pickColor(3)"></div>
  <div class="color-dot" data-idx="4" style="background:#F5B8D4" onclick="pickColor(4)"></div>
  <div class="sep"></div>
  <button onclick="exportNotes()">Export Notes</button>
</div>

<div class="strip-wrap" id="stripWrap">
  <div class="strip" id="strip"></div>
</div>

<div class="export-panel" id="exportPanel">
  <button onclick="document.getElementById('exportPanel').classList.remove('show')">Close</button>
  <pre id="exportContent"></pre>
</div>

<script>
const COLORS = [
  { bg:"#FFE566", border:"#E6C800", text:"#3D3000" },
  { bg:"#FF9F7F", border:"#E05C2A", text:"#3D1200" },
  { bg:"#A8E6CF", border:"#3DBE87", text:"#003D1F" },
  { bg:"#C5B3F5", border:"#7C5CDB", text:"#1E0066" },
  { bg:"#F5B8D4", border:"#DB5C93", text:"#660033" },
];

const FRAME_W = ${frameWidth};
const DURATION = ${duration};
const FRAMES = ${JSON.stringify(frames)};

let annotations = [];
let addMode = false;
let colorIdx = 0;
let editingId = null;
let dragging = null;
let dragOff = { x: 0, y: 0 };
let nextId = 1;

const strip = document.getElementById("strip");
const stripWrap = document.getElementById("stripWrap");
const addBtn = document.getElementById("addBtn");
const meta = document.getElementById("meta");

function fmt(s) {
  return Math.floor(s/60) + ":" + String(Math.floor(s%60)).padStart(2,"0");
}

function updateMeta() {
  meta.textContent = FRAMES.length + " frames · " + fmt(DURATION) + " · " + annotations.length + " notes";
}

// Render frames
FRAMES.forEach(f => {
  const box = document.createElement("div");
  box.className = "frame-box";
  box.innerHTML = '<img src="' + f.dataUrl + '" draggable="false"><div class="tc">' + fmt(f.time) + '</div>';
  strip.appendChild(box);
});

// --- Add mode ---
function toggleAdd() {
  addMode = !addMode;
  addBtn.className = addMode ? "active" : "";
  addBtn.textContent = addMode ? "✕ Cancel" : "+ Add Note";
  stripWrap.className = "strip-wrap" + (addMode ? " crosshair" : "");
}

function pickColor(i) {
  colorIdx = i;
  document.querySelectorAll(".color-dot").forEach((d, j) => {
    d.className = "color-dot" + (j === i ? " active" : "");
  });
}

// --- Click to add ---
stripWrap.addEventListener("click", (e) => {
  if (!addMode) return;
  if (e.target.closest(".sticky")) return;
  const rect = stripWrap.getBoundingClientRect();
  const x = e.clientX - rect.left + stripWrap.scrollLeft;
  const y = e.clientY - rect.top;
  const totalW = FRAMES.length * (FRAME_W + 4);
  const time = (x / totalW) * DURATION;
  const id = nextId++;
  annotations.push({ id, x, y: Math.min(y, 60), time, text: "", colorIdx });
  renderStickies();
  startEdit(id);
  toggleAdd();
  updateMeta();
});

// --- Render stickies ---
function renderStickies() {
  document.querySelectorAll(".sticky").forEach(s => s.remove());
  annotations.forEach(ann => {
    const c = COLORS[ann.colorIdx] || COLORS[0];
    const el = document.createElement("div");
    el.className = "sticky" + (editingId === ann.id ? " editing" : "");
    el.style.left = ann.x + "px";
    el.style.top = ann.y + "px";
    el.style.background = c.bg;
    el.style.border = "1px solid " + c.border;
    el.style.color = c.text;
    el.dataset.id = ann.id;

    if (editingId === ann.id) {
      el.innerHTML = '<textarea placeholder="Add a note...">' + escHtml(ann.text) + '</textarea>'
        + '<div class="actions"><button onclick="saveEdit(' + ann.id + ')">Save</button></div>';
      const ta = el.querySelector("textarea");
      setTimeout(() => ta.focus(), 10);
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveEdit(ann.id); }
      });
    } else {
      el.innerHTML = '<button class="del-btn" onclick="deleteNote(' + ann.id + ')">×</button>'
        + '<div>' + (ann.text ? escHtml(ann.text) : '<span class="placeholder">double-click to edit</span>') + '</div>'
        + '<div class="time-label">' + fmt(ann.time) + '</div>';
      el.addEventListener("dblclick", () => startEdit(ann.id));
      el.addEventListener("mousedown", (e) => startDrag(e, ann));
    }

    strip.appendChild(el);
  });
}

function escHtml(s) {
  return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function startEdit(id) {
  editingId = id;
  renderStickies();
}

function saveEdit(id) {
  const ta = document.querySelector('.sticky[data-id="' + id + '"] textarea');
  const ann = annotations.find(a => a.id === id);
  if (ann && ta) ann.text = ta.value;
  editingId = null;
  renderStickies();
}

function deleteNote(id) {
  annotations = annotations.filter(a => a.id !== id);
  if (editingId === id) editingId = null;
  renderStickies();
  updateMeta();
}

// --- Drag ---
function startDrag(e, ann) {
  if (editingId === ann.id) return;
  e.preventDefault();
  dragging = ann.id;
  const rect = stripWrap.getBoundingClientRect();
  dragOff.x = e.clientX - rect.left + stripWrap.scrollLeft - ann.x;
  dragOff.y = e.clientY - rect.top - ann.y;
}

window.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  const rect = stripWrap.getBoundingClientRect();
  const ann = annotations.find(a => a.id === dragging);
  if (!ann) return;
  ann.x = e.clientX - rect.left + stripWrap.scrollLeft - dragOff.x;
  ann.y = e.clientY - rect.top - dragOff.y;
  const el = document.querySelector('.sticky[data-id="' + dragging + '"]');
  if (el) { el.style.left = ann.x + "px"; el.style.top = ann.y + "px"; }
});

window.addEventListener("mouseup", () => { dragging = null; });

// --- Export ---
function exportNotes() {
  const sorted = [...annotations].sort((a,b) => a.time - b.time);
  const lines = sorted.map(a =>
    "[" + fmt(a.time) + "] " + (a.text || "(empty)")
  ).join("\\n");
  document.getElementById("exportContent").textContent = lines || "(no annotations yet)";
  document.getElementById("exportPanel").classList.add("show");
}

// --- Keyboard ---
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (editingId) { editingId = null; renderStickies(); }
    if (addMode) toggleAdd();
  }
});

renderStickies();
</script>
</body>
</html>`;

// --- Write output ---
writeFileSync(outputPath, html, "utf-8");

const sizeKB = Math.round(readFileSync(outputPath).length / 1024);
console.log(`\n  ✓ ${outputPath} (${sizeKB > 1024 ? (sizeKB / 1024).toFixed(1) + " MB" : sizeKB + " KB"})`);
console.log(`  Open in any browser to annotate.\n`);

// --- Open in browser ---
if (shouldOpen) {
  const { platform } = await import("os").then((m) => ({ platform: m.platform() }));
  const cmd =
    platform === "darwin" ? "open" : platform === "win32" ? "start" : "xdg-open";
  exec(`${cmd} "${outputPath}"`);
}
