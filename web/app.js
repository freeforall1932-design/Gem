// app.js — Gifscythe Web Studio.
// XnConvert-inspired 4-tab workflow (Input, Actions + Preview, Output, Status)
// backed by the shared command builder (command.mjs), universal 100%-based
// controls (percent.mjs), optimization presets (presets.mjs), and W-32 result
// table (results.mjs).

import { buildArgs, numOrNull, shellQuote } from "./command.mjs";
import { stemOf } from "./stem.mjs";
import { createRequestGuard } from "./request-guard.mjs";
import {
  formatAfterBytes,
  formatBytes,
  formatChange,
  formatStateLabel,
  formatTotalsSummary,
} from "./results.mjs";
import {
  clampPercent,
  colorsPercentToCount,
  formatColorsHint,
  formatQualityHint,
  formatScaleHint,
  qualityPercentToLossy,
  scalePercentToFactors,
} from "./percent.mjs";
import { PRESETS, getPreset } from "./presets.mjs";

const $ = (id) => document.getElementById(id);

let currentFiles = []; // { file: File, thumbUrl: string }
let selectedIndex = 0;
let beforeUrl = null;
let resultUrls = [];
let previewUrl = null;
let lastOutputItems = [];
let activeTab = "input";
const guard = createRequestGuard();

function humanSize(bytes) {
  return formatBytes(bytes) || "0 B";
}

// ---- Tabs ----
function switchTab(tab) {
  activeTab = tab;
  for (const name of ["input", "actions", "output", "status"]) {
    const btn = $(`tabBtn-${name}`);
    const panel = $(`panel-${name}`);
    const on = name === tab;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
    panel.hidden = !on;
  }
}

for (const name of ["input", "actions", "output", "status"]) {
  $(`tabBtn-${name}`).addEventListener("click", () => switchTab(name));
}

// ---- Action cards: collapse / enable / reset ----
function updateActionCounts() {
  const cardIds = ["optimize", "resize", "colors", "geometry", "animation", "metadata"];
  let enabled = 0;
  for (const id of cardIds) {
    const on = $(`cardEn-${id}`).checked;
    if (on) enabled += 1;
    const card = document.querySelector(`.action-card[data-card="${id}"]`);
    if (card) card.classList.toggle("card-disabled", !on);
  }
  $("tabActionsCount").textContent = `${enabled}/${cardIds.length}`;
  $("actionsCounterText").textContent = `${enabled} of ${cardIds.length} enabled`;
}

function setCardCollapsed(id, collapsed) {
  const body = $(`cardBody-${id}`);
  const toggle = document.querySelector(`[data-collapse="${id}"]`);
  if (!body || !toggle) return;
  body.hidden = collapsed;
  toggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
  toggle.textContent = collapsed ? "▸" : "▾";
}

document.querySelectorAll("[data-collapse]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.collapse;
    const body = $(`cardBody-${id}`);
    setCardCollapsed(id, !body.hidden);
  });
});

$("expandAllBtn").addEventListener("click", () => {
  const cardIds = ["optimize", "resize", "colors", "geometry", "animation", "metadata"];
  const anyCollapsed = cardIds.some((id) => $(`cardBody-${id}`).hidden);
  for (const id of cardIds) setCardCollapsed(id, !anyCollapsed);
  $("expandAllBtn").textContent = anyCollapsed ? "Collapse all" : "Expand all";
});

function resetCard(id) {
  if (id === "optimize") {
    $("cardEn-optimize").checked = true;
    $("optimize").value = "3";
    setQualityPercent(100);
  } else if (id === "resize") {
    $("cardEn-resize").checked = true;
    $("resize").value = "scale";
    $("scaleLock").checked = true;
    setScalePercent(100, 100);
    $("w").value = "";
    $("h").value = "";
    $("resizeMethod").value = "lanczos3";
  } else if (id === "colors") {
    $("cardEn-colors").checked = true;
    setColorsPercent(100);
    $("dither").value = "none";
    $("colorMethod").value = "";
    $("gamma").value = "";
  } else if (id === "geometry") {
    $("cardEn-geometry").checked = false;
    $("rotation").value = "none";
    $("flipH").checked = false;
    $("flipV").checked = false;
    $("interlace").checked = false;
    $("cropOn").checked = false;
    $("cropX").value = "0";
    $("cropY").value = "0";
    $("cropW").value = "0";
    $("cropH").value = "0";
  } else if (id === "animation") {
    $("cardEn-animation").checked = true;
    $("loop").value = "keep";
    $("loopN").value = "3";
    $("delayOn").checked = false;
    $("delay").value = "10";
  } else if (id === "metadata") {
    $("cardEn-metadata").checked = false;
    $("rmComments").checked = false;
    $("rmNames").checked = false;
    $("rmExtensions").checked = false;
  }
  updateControlState();
  refreshCommand();
}

document.querySelectorAll("[data-reset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    $("presetSelect").value = "custom";
    $("presetSummary").textContent = getPreset("custom").summary;
    clearResults();
    resetCard(btn.dataset.reset);
  });
});

// ---- Universal 100% slider/number sync helpers ----
function setQualityPercent(val) {
  const q = clampPercent(val, 1, 100, 100);
  $("qualityRange").value = String(q);
  $("qualityPct").value = String(q);
  $("qualityHint").textContent = formatQualityHint(q);
}

function setColorsPercent(val) {
  const c = clampPercent(val, 1, 100, 100);
  $("colorsRange").value = String(c);
  $("colorsPct").value = String(c);
  $("colorsHint").textContent = formatColorsHint(c);
}

function setScalePercent(vx, vy = vx) {
  const x = clampPercent(vx, 1, 400, 100);
  const y = $("scaleLock").checked ? x : clampPercent(vy, 1, 400, 100);
  $("scaleRangeX").value = String(Math.min(200, Math.max(5, x)));
  $("scalePctX").value = String(x);
  $("scaleRangeY").value = String(Math.min(200, Math.max(5, y)));
  $("scalePctY").value = String(y);
  $("scaleHint").textContent = formatScaleHint(x, y);
}

$("resetQualityBtn").addEventListener("click", () => {
  $("presetSelect").value = "custom";
  setQualityPercent(100);
  clearResults();
  refreshCommand();
});
$("resetScaleBtn").addEventListener("click", () => {
  $("presetSelect").value = "custom";
  setScalePercent(100, 100);
  clearResults();
  refreshCommand();
});
$("resetColorsBtn").addEventListener("click", () => {
  $("presetSelect").value = "custom";
  setColorsPercent(100);
  clearResults();
  refreshCommand();
});

// ---- Presets ----
for (const p of PRESETS) {
  const opt = document.createElement("option");
  opt.value = p.id;
  opt.textContent = p.label;
  $("presetSelect").appendChild(opt);
}

function applyPreset(id) {
  const p = getPreset(id);
  $("presetSummary").textContent = p.summary;
  if (!p.values) return;
  const v = p.values;

  $("cardEn-optimize").checked = Boolean(v.optimizeEnabled);
  $("optimize").value = String(v.optimize_level);
  setQualityPercent(v.quality_pct);

  $("cardEn-resize").checked = true;
  $("resize").value = v.resize_kind || "scale";
  $("scaleLock").checked = v.scale_lock !== false;
  setScalePercent(v.scale_pct_x ?? 100, v.scale_pct_y ?? 100);
  $("resizeMethod").value = v.resize_method || "lanczos3";

  $("cardEn-colors").checked = true;
  setColorsPercent(v.colors_pct ?? 100);
  $("colorMethod").value = v.color_method || "";
  $("dither").value = v.dither || "none";
  $("gamma").value = v.gamma || "";

  $("cardEn-metadata").checked = Boolean(v.metadataEnabled);
  $("rmComments").checked = Boolean(v.remove_comments);
  $("rmNames").checked = Boolean(v.remove_names);
  $("rmExtensions").checked = Boolean(v.remove_extensions);
  if (v.metadataEnabled) setCardCollapsed("metadata", false);

  updateControlState();
  clearResults();
  refreshCommand();
}

$("presetSelect").addEventListener("change", () => applyPreset($("presetSelect").value));
$("resetDefaultsBtn").addEventListener("click", () => {
  $("presetSelect").value = "max-quality";
  for (const id of ["optimize", "resize", "colors", "geometry", "animation", "metadata"]) {
    resetCard(id);
  }
  applyPreset("max-quality");
});

// ---- Settings extraction (mirrors gs::Settings) ----
function settings(overrideMode = null) {
  const optOn = $("cardEn-optimize").checked;
  const resizeOn = $("cardEn-resize").checked;
  const colorsOn = $("cardEn-colors").checked;
  const geomOn = $("cardEn-geometry").checked;
  const animOn = $("cardEn-animation").checked;
  const metaOn = $("cardEn-metadata").checked;

  const qPct = clampPercent($("qualityPct").value, 1, 100, 100);
  const cPct = clampPercent($("colorsPct").value, 1, 100, 100);
  const scaleFactors = scalePercentToFactors(
    $("scalePctX").value,
    $("scaleLock").checked ? $("scalePctX").value : $("scalePctY").value,
  );

  const resizeVal = $("resize").value;
  let resize_kind = "none";
  if (resizeOn) {
    if (resizeVal === "scale") {
      resize_kind = scaleFactors.active ? "scale" : "none";
    } else {
      resize_kind = resizeVal;
    }
  }

  const loop = $("loop").value;
  const ditherVal = $("dither").value;
  const activeColors = colorsOn ? colorsPercentToCount(cPct) : -1;

  return {
    mode: overrideMode || $("mode").value,
    explode_by_name: $("explodeByName").checked,
    output_template: $("outputTemplate").value.trim(),
    optimize_level: optOn ? (numOrNull($("optimize").value) ?? -1) : -1,
    lossy: optOn ? qualityPercentToLossy(qPct) : -1,
    color_count: activeColors,
    dither: colorsOn && ditherVal !== "none",
    dither_method: colorsOn && ditherVal !== "none" ? ditherVal : "",
    color_method: colorsOn ? $("colorMethod").value : "",
    gamma_str: colorsOn ? $("gamma").value : "",
    resize_kind,
    resize_w: resizeOn && resizeVal !== "scale" ? numOrNull($("w").value) : null,
    resize_h: resizeOn && resizeVal !== "scale" ? numOrNull($("h").value) : null,
    scale_x: scaleFactors.scale_x,
    scale_y: scaleFactors.scale_y,
    resize_method: resize_kind !== "none" ? $("resizeMethod").value : "",
    rotation: geomOn ? $("rotation").value : "none",
    flip_horizontal: geomOn && $("flipH").checked,
    flip_vertical: geomOn && $("flipV").checked,
    interlace: geomOn && $("interlace").checked,
    crop: geomOn && $("cropOn").checked,
    crop_x: numOrNull($("cropX").value) ?? 0,
    crop_y: numOrNull($("cropY").value) ?? 0,
    crop_w: numOrNull($("cropW").value) ?? 0,
    crop_h: numOrNull($("cropH").value) ?? 0,
    loopcount: !animOn ? -1 : (loop === "keep" ? -1 : loop === "forever" ? 0 : loop === "once" ? -2 : numOrNull($("loopN").value)),
    delay_cs: animOn && $("delayOn").checked ? numOrNull($("delay").value) : -1,
    remove_comments: metaOn && $("rmComments").checked,
    remove_names: metaOn && $("rmNames").checked,
    remove_extensions: metaOn && $("rmExtensions").checked,
  };
}

function renderTemplateName(name, idx) {
  const stem = stemOf(name);
  const raw = $("outputTemplate").value.trim();
  if (!raw) return `${stem}_opt.gif`;
  let rendered = raw
    .replaceAll("{Filename With Ext}", stem)
    .replaceAll("{Filename}", stem)
    .replaceAll("{File Index}", String(idx + 1))
    .replaceAll("{File Type}", "gif")
    .trim();
  if (/\.gif$/i.test(rendered)) rendered = rendered.slice(0, -4);
  return `${rendered || `${stem}_opt`}.gif`;
}

function updateTemplatePreview() {
  const sample = currentFiles[0]?.file.name || "example.gif";
  const mode = $("mode").value;
  if (mode === "merge") {
    $("templatePreview").innerHTML = `Output: <code>merged.gif</code>`;
  } else if (mode === "explode") {
    $("templatePreview").innerHTML = `Frames: <code>${stemOf(sample)}_frame.000</code>…`;
  } else {
    $("templatePreview").textContent = `Preview: ${sample} → ${renderTemplateName(sample, 0)}`;
  }
}

// ---- Live Command & Control Visibility ----
function refreshCommand() {
  const pre = $("command");
  updateTemplatePreview();
  if (!currentFiles.length) {
    pre.textContent = "Add a GIF to inspect the exact gifsicle command…";
    return;
  }
  const s = settings();
  const names = currentFiles.map((item) => item.file.name);
  const lines = [];
  if (s.mode === "batch") {
    names.forEach((name, idx) => {
      const one = { ...s, mode: "auto", inputs: [name], output: renderTemplateName(name, idx) };
      lines.push("gifsicle " + buildArgs(one).map(shellQuote).join(" "));
    });
  } else if (s.mode === "merge") {
    lines.push("gifsicle " + buildArgs({ ...s, inputs: names, output: "merged.gif" }).map(shellQuote).join(" "));
  } else if (s.mode === "explode") {
    lines.push("gifsicle " + buildArgs({ ...s, inputs: [names[0]], output: `${stemOf(names[0])}_frame` }).map(shellQuote).join(" "));
    if (names.length > 1) lines.push("# Explode processes one file per run.");
  } else {
    lines.push("gifsicle " + buildArgs({ ...s, mode: "auto", inputs: [names[0]], output: renderTemplateName(names[0], 0) }).map(shellQuote).join(" "));
    if (names.length > 1) lines.push("# Auto processes one file per run — switch Output mode to Batch or Merge.");
  }
  pre.textContent = lines.join("\n");
}

function updateControlState() {
  updateActionCounts();
  const resize = $("resize").value;
  const isScale = resize === "scale";
  $("scalePctGroup").hidden = !isScale;
  $("pixelResizeGroup").hidden = isScale;
  $("scaleYRow").hidden = !isScale || $("scaleLock").checked;
  $("wRow").hidden = !["fit", "touch", "exact", "width"].includes(resize);
  $("hRow").hidden = !["fit", "touch", "exact", "height"].includes(resize);

  $("cropFields").hidden = !$("cropOn").checked;
  $("loopNRow").hidden = $("loop").value !== "n";
  $("delay").disabled = !$("delayOn").checked;
  $("explodeByNameRow").hidden = $("mode").value !== "explode";

  setQualityPercent($("qualityPct").value);
  setColorsPercent($("colorsPct").value);
  setScalePercent($("scalePctX").value, $("scalePctY").value);
}

// ---- Queue management (Tab 1: Input) ----
function renderFileList() {
  const ul = $("fileList");
  ul.textContent = "";
  const filter = $("queueFilter").value.trim().toLowerCase();
  const sortMode = $("queueSort").value;

  const items = currentFiles.map((entry, idx) => ({ entry, idx }));
  if (sortMode === "name") {
    items.sort((a, b) => a.entry.file.name.localeCompare(b.entry.file.name));
  } else if (sortMode === "size-desc") {
    items.sort((a, b) => b.entry.file.size - a.entry.file.size);
  } else if (sortMode === "size-asc") {
    items.sort((a, b) => a.entry.file.size - b.entry.file.size);
  }

  const visible = filter
    ? items.filter(({ entry }) => entry.file.name.toLowerCase().includes(filter))
    : items;

  const empty = currentFiles.length === 0;
  ul.hidden = visible.length === 0;
  $("clearQueue").disabled = empty;
  $("tabInputCount").textContent = String(currentFiles.length);

  if (empty) {
    $("queueCount").textContent = "0 files queued";
  } else {
    const total = currentFiles.reduce((n, item) => n + item.file.size, 0);
    $("queueCount").textContent = `${currentFiles.length} file(s) queued (${humanSize(total)})`;
  }

  for (const { entry, idx } of visible) {
    const li = document.createElement("li");
    li.className = "file-tile" + (idx === selectedIndex ? " selected" : "");

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "file-thumb-wrap";
    thumbWrap.title = "Select for Before preview";
    thumbWrap.addEventListener("click", () => {
      selectedIndex = idx;
      updateBeforePreview();
      renderFileList();
    });
    const img = document.createElement("img");
    img.src = entry.thumbUrl;
    img.alt = entry.file.name;
    img.referrerPolicy = "no-referrer";
    thumbWrap.appendChild(img);

    const meta = document.createElement("div");
    meta.className = "file-tile-meta";
    const text = document.createElement("div");
    text.className = "file-tile-text";
    const name = document.createElement("span");
    name.className = "file-tile-name";
    name.textContent = entry.file.name;
    name.title = entry.file.name;
    const size = document.createElement("span");
    size.className = "file-tile-size";
    size.textContent = humanSize(entry.file.size);
    text.append(name, size);

    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "icon-btn";
    rm.textContent = "×";
    rm.title = `Remove ${entry.file.name}`;
    rm.setAttribute("aria-label", `Remove ${entry.file.name}`);
    rm.addEventListener("click", () => {
      URL.revokeObjectURL(entry.thumbUrl);
      currentFiles.splice(idx, 1);
      if (selectedIndex >= currentFiles.length) selectedIndex = Math.max(0, currentFiles.length - 1);
      onQueueChanged();
    });

    meta.append(text, rm);
    li.append(thumbWrap, meta);
    ul.appendChild(li);
  }
}

function updateBeforePreview() {
  if (beforeUrl) { URL.revokeObjectURL(beforeUrl); beforeUrl = null; }
  const sel = currentFiles[selectedIndex] || currentFiles[0];
  if (sel) {
    beforeUrl = URL.createObjectURL(sel.file);
    $("before").src = beforeUrl;
    $("previewTargetName").textContent = `${sel.file.name} (${humanSize(sel.file.size)})`;
  } else {
    $("before").removeAttribute("src");
    $("previewTargetName").textContent = "No file queued";
  }
}

function revokeResults() {
  for (const u of resultUrls) URL.revokeObjectURL(u);
  resultUrls = [];
  if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
  lastOutputItems = [];
}

function resetResultElements() {
  revokeResults();
  $("outputs").hidden = true;
  $("downloadAllWrap").hidden = true;
  $("progressWrap").hidden = true;
  $("progressBar").style.width = "0%";
  $("resultTotals").textContent = "";
  $("resultBody").textContent = "";
  $("outputList").textContent = "";
  $("after").removeAttribute("src");
  $("savings").textContent = "";
}

function clearResults(statusText) {
  guard.invalidate();
  resetResultElements();
  if (statusText !== undefined) $("status").textContent = statusText;
}

function onQueueChanged() {
  clearResults();
  renderFileList();
  updateBeforePreview();
  const hasFiles = currentFiles.length > 0;
  $("run").disabled = !hasFiles;
  $("applyPreviewBtn").disabled = !hasFiles;
  $("status").textContent = hasFiles
    ? `${currentFiles.length} file(s) ready — click Convert.`
    : "Queue GIF files on the Input tab and click Convert.";
  refreshCommand();
}

function addFiles(list) {
  let added = 0;
  for (const f of list) {
    if (currentFiles.some((x) => x.file.name === f.name)) continue;
    currentFiles.push({ file: f, thumbUrl: URL.createObjectURL(f) });
    added += 1;
  }
  if (added) onQueueChanged();
}

$("pick").addEventListener("click", () => $("file").click());
$("clearQueue").addEventListener("click", () => {
  if (!currentFiles.length) return;
  for (const item of currentFiles) URL.revokeObjectURL(item.thumbUrl);
  currentFiles = [];
  selectedIndex = 0;
  onQueueChanged();
});
$("file").addEventListener("change", () => {
  addFiles([...($("file").files || [])]);
  $("file").value = "";
});

const drop = $("drop");
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  addFiles([...(e.dataTransfer?.files || [])]
    .filter((x) => /\.gif$/i.test(x.name) || x.type === "image/gif"));
});

$("queueFilter").addEventListener("input", renderFileList);
$("queueSort").addEventListener("change", renderFileList);

// ---- Sync sliders, inputs, and live command ----
const wireSliderPair = (rangeId, inputId, setter) => {
  $(rangeId).addEventListener("input", () => {
    $("presetSelect").value = "custom";
    $("presetSummary").textContent = getPreset("custom").summary;
    setter($(rangeId).value);
    clearResults();
    refreshCommand();
  });
  $(inputId).addEventListener("input", () => {
    $("presetSelect").value = "custom";
    $("presetSummary").textContent = getPreset("custom").summary;
    setter($(inputId).value);
    clearResults();
    refreshCommand();
  });
};
wireSliderPair("qualityRange", "qualityPct", (v) => setQualityPercent(v));
wireSliderPair("colorsRange", "colorsPct", (v) => setColorsPercent(v));
wireSliderPair("scaleRangeX", "scalePctX", (v) => setScalePercent(v, $("scalePctY").value));
wireSliderPair("scaleRangeY", "scalePctY", (v) => setScalePercent($("scalePctX").value, v));

for (const id of [
  "cardEn-optimize", "cardEn-resize", "cardEn-colors", "cardEn-geometry", "cardEn-animation", "cardEn-metadata",
  "optimize", "resize", "scaleLock", "w", "h", "resizeMethod",
  "dither", "colorMethod", "gamma",
  "rotation", "flipH", "flipV", "interlace", "cropOn", "cropX", "cropY", "cropW", "cropH",
  "loop", "loopN", "delayOn", "delay",
  "rmComments", "rmNames", "rmExtensions",
  "mode", "explodeByName", "outputTemplate",
]) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener("input", () => {
    clearResults(guard.busy ? "Settings changed — in-flight result discarded." : undefined);
    if (id !== "mode" && id !== "explodeByName" && id !== "outputTemplate") {
      $("presetSelect").value = "custom";
      $("presetSummary").textContent = getPreset("custom").summary;
    }
    refreshCommand();
  });
  el.addEventListener("change", () => {
    updateControlState();
    refreshCommand();
  });
}

// ---- Preview view segmented switch ----
document.querySelectorAll("[data-preview-view]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-preview-view]").forEach((b) => b.classList.toggle("active", b === btn));
    const stage = $("previewStage");
    stage.classList.remove("view-split", "view-before", "view-after");
    stage.classList.add(`view-${btn.dataset.previewView}`);
  });
});

// ---- Encoding / transport helpers ----
function bufToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBlob(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/gif" });
}

function renderRunResults(body) {
  resetResultElements();
  const operations = Array.isArray(body?.operations) ? body.operations : [];
  const outputs = Array.isArray(body?.outputs) ? body.outputs : [];

  if (body?.totals) {
    $("resultTotals").textContent = formatTotalsSummary(body.totals);
  }

  const tbody = $("resultBody");
  for (const op of operations) {
    const tr = document.createElement("tr");
    const tdFile = document.createElement("td");
    tdFile.textContent = op.file;
    const tdBefore = document.createElement("td");
    tdBefore.className = "num";
    tdBefore.textContent = formatBytes(op.beforeBytes);
    const tdAfter = document.createElement("td");
    tdAfter.className = "num";
    tdAfter.textContent = formatAfterBytes(op);
    const tdChange = document.createElement("td");
    tdChange.className = "num";
    tdChange.textContent = formatChange(op);
    const tdState = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "state-badge";
    badge.dataset.state = op.state;
    badge.textContent = formatStateLabel(op.state);
    tdState.appendChild(badge);
    const tdDetail = document.createElement("td");
    tdDetail.className = "detail";
    tdDetail.textContent = op.detail || "";
    tr.append(tdFile, tdBefore, tdAfter, tdChange, tdState, tdDetail);
    tbody.appendChild(tr);
  }

  const ul = $("outputList");
  for (const o of outputs) {
    const blob = base64ToBlob(o.data);
    const u = URL.createObjectURL(blob);
    resultUrls.push(u);
    lastOutputItems.push({ url: u, name: o.name });
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = u;
    a.download = o.name;
    a.textContent = o.name;
    const size = document.createElement("span");
    size.className = "size";
    size.textContent = humanSize(o.bytes);
    li.append(a, size);
    ul.appendChild(li);
  }

  $("outputs").hidden = operations.length === 0 && outputs.length === 0;
  $("downloadAllWrap").hidden = outputs.length < 2;
  $("progressWrap").hidden = false;
  $("progressBar").style.width = "100%";

  if (resultUrls.length) {
    $("after").src = resultUrls[0];
    const totals = body?.totals;
    if (totals && totals.succeededInBytes > 0) {
      const pct = ((totals.succeededOutBytes - totals.succeededInBytes) / totals.succeededInBytes) * 100;
      $("savings").textContent =
        `${outputs.length} result(s) · ${humanSize(totals.succeededInBytes)} → ${humanSize(totals.succeededOutBytes)}`
        + ` (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)`;
    }
  }
  if (Array.isArray(body?.commands) && body.commands.length) {
    $("command").textContent = body.commands.join("\n");
  }
}

$("downloadAllBtn").addEventListener("click", () => {
  for (const item of lastOutputItems) {
    const a = document.createElement("a");
    a.href = item.url;
    a.download = item.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
});

// ---- On-demand mirror preview inside Actions tab ----
$("applyPreviewBtn").addEventListener("click", async () => {
  const sel = currentFiles[selectedIndex] || currentFiles[0];
  if (!sel) return;
  const btn = $("applyPreviewBtn");
  btn.disabled = true;
  const origText = btn.textContent;
  btn.textContent = "Previewing…";
  const s = settings("auto");
  const token = guard.begin(s);
  try {
    const payload = {
      settings: s,
      files: [{ name: sel.file.name, data: bufToBase64(await sel.file.arrayBuffer()) }],
    };
    if (!guard.isCurrent(token)) return;
    const resp = await fetch("/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: token.signal,
    });
    if (!guard.isCurrent(token)) return;
    const body = await resp.json().catch(() => null);
    if (!guard.isCurrent(token)) return;
    if (!resp.ok || !body || !body.ok || !body.outputs?.length) {
      const msg = body?.error || body?.stderr || `HTTP ${resp.status}`;
      $("savings").textContent = `Preview failed — ${msg}`;
      return;
    }
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    previewUrl = URL.createObjectURL(base64ToBlob(body.outputs[0].data));
    $("after").src = previewUrl;
    const inB = body.inBytes;
    const outB = body.outBytes;
    const pct = inB > 0 ? ((outB - inB) / inB) * 100 : 0;
    $("savings").textContent = `Preview: ${humanSize(inB)} → ${humanSize(outB)} (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)`;
    if (Array.isArray(body.commands) && body.commands.length) {
      $("command").textContent = body.commands.join("\n");
    }
  } catch (e) {
    if (!guard.isCurrent(token) || (e && e.name === "AbortError")) return;
    $("savings").textContent = `Preview failed — ${e?.message || e}`;
  } finally {
    guard.finish(token);
    btn.textContent = origText;
    if (!guard.busy) btn.disabled = currentFiles.length === 0;
  }
});

// ---- Primary Convert run ----
$("run").addEventListener("click", async () => {
  if (!currentFiles.length) return;
  switchTab("status");
  const run = $("run");
  run.disabled = true;
  const s = settings();
  $("status").textContent = `Converting ${currentFiles.length} file(s) in ${s.mode} mode…`;
  $("progressWrap").hidden = false;
  $("progressBar").style.width = "35%";

  const token = guard.begin(s);
  try {
    const payload = { settings: s, files: [] };
    for (const item of currentFiles) {
      payload.files.push({ name: item.file.name, data: bufToBase64(await item.file.arrayBuffer()) });
    }
    if (!guard.isCurrent(token)) return;
    const resp = await fetch("/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: token.signal,
    });
    if (!guard.isCurrent(token)) return;
    const body = await resp.json().catch(() => null);
    if (!guard.isCurrent(token)) return;
    if (!resp.ok || !body || !body.ok) {
      if (resp.status === 413) {
        resetResultElements();
        $("status").textContent = "Failed — Upload exceeds the server request size limit (32 MB proxy / 48 MB engine envelope).";
        return;
      }
      const issues = body && Array.isArray(body.issues) && body.issues.length
        ? body.issues.map((i) => `${i.field}=${i.value}: ${i.reason}`).join("; ")
        : "";
      if (body && Array.isArray(body.operations) && body.operations.length) {
        renderRunResults(body);
      } else {
        resetResultElements();
      }
      $("status").textContent =
        `Failed — ${body ? (issues || body.error || body.stderr || ("HTTP " + resp.status)) : ("HTTP " + resp.status)}`;
      return;
    }
    renderRunResults(body);
    $("status").textContent = `Done (${body.mode}) — ${body.outputs.length} output file(s) ready.`;
  } catch (e) {
    if (!guard.isCurrent(token) || (e && e.name === "AbortError")) return;
    resetResultElements();
    $("status").textContent = "Failed — " + (e && e.message ? e.message : e);
  } finally {
    guard.finish(token);
    if (!guard.busy) run.disabled = currentFiles.length === 0;
  }
});

// ---- Initial hydration (version sync + control state) ----
fetch("/health")
  .then((r) => (r.ok ? r.json() : null))
  .then((info) => {
    if (info?.version) {
      $("aboutAppVersion").textContent = `v${info.version}`;
      $("footerVersion").textContent = `v${info.version}`;
    }
    if (info?.engineVersion) {
      $("aboutEngineVersion").textContent = `LCDF Gifsicle ${info.engineVersion}`;
    }
  })
  .catch(() => {});

updateControlState();
refreshCommand();
