// results.mjs — pure per-operation result model and formatting for Gifscythe web.
//
// Implements docs/planning/W32_RESULT_CONTRACT.md:
//   - Preserves operation cardinality (Batch: N->N, Merge: N->1, Explode: 1->N, Auto: 1->1)
//   - Enforces the §4 honesty rule: non-succeeded rows carry NO byte figures
//     (afterBytes === null, formatChange === "").
//   - Pure (DOM-free and Node-API-free) so server.mjs, app.js, and unit tests
//     share one source of truth.

export function makeOperation({
  operationId,
  file,
  inputs = [],
  outputs = [],
  state,
  reason = null,
  detail = "",
  command = null,
  exitCode = null,
}) {
  const normInputs = inputs.map((x) => ({
    name: String(x.name),
    bytes: Number.isFinite(x.bytes) ? x.bytes : 0,
  }));
  const isSucceeded = state === "succeeded";
  const normOutputs = isSucceeded
    ? outputs.map((x) => ({
        name: String(x.name),
        bytes: Number.isFinite(x.bytes) ? x.bytes : 0,
      }))
    : [];
  const beforeBytes = normInputs.length
    ? normInputs.reduce((sum, x) => sum + x.bytes, 0)
    : null;
  const afterBytes = isSucceeded
    ? normOutputs.reduce((sum, x) => sum + x.bytes, 0)
    : null;

  return {
    operationId: String(operationId),
    file: String(file),
    inputs: normInputs,
    outputs: normOutputs,
    beforeBytes,
    afterBytes,
    state,
    reason: isSucceeded ? null : (reason || state),
    detail: String(detail || ""),
    command: command ? String(command) : null,
    exitCode: exitCode === undefined ? null : exitCode,
  };
}

export function summarizeOperations(operations) {
  const totals = {
    total: operations.length,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    refused: 0,
    succeededInBytes: 0,
    succeededOutBytes: 0,
  };
  for (const op of operations) {
    if (op.state === "succeeded") {
      totals.succeeded += 1;
      totals.succeededInBytes += Number.isFinite(op.beforeBytes) ? op.beforeBytes : 0;
      totals.succeededOutBytes += Number.isFinite(op.afterBytes) ? op.afterBytes : 0;
    } else if (op.state === "failed") {
      totals.failed += 1;
    } else if (op.state === "skipped") {
      totals.skipped += 1;
    } else if (op.state === "refusedBeforeRun") {
      totals.refused += 1;
    }
  }
  return totals;
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "";
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

// W-32 §4 rule: never show zero or a dash that reads as zero when state !== "succeeded".
export function formatAfterBytes(op) {
  if (!op || op.state !== "succeeded" || !Number.isFinite(op.afterBytes)) return "";
  return formatBytes(op.afterBytes);
}

export function formatChange(op) {
  if (!op || op.state !== "succeeded") return "";
  if (!Number.isFinite(op.beforeBytes) || op.beforeBytes <= 0 || !Number.isFinite(op.afterBytes)) {
    return "";
  }
  const diff = op.afterBytes - op.beforeBytes;
  const pct = (diff / op.beforeBytes) * 100;
  const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
  const pctSign = pct >= 0 ? "+" : "";
  return `${sign}${formatBytes(Math.abs(diff))} (${pctSign}${pct.toFixed(1)}%)`;
}

export function formatStateLabel(state) {
  switch (state) {
    case "succeeded": return "Succeeded";
    case "failed": return "Failed";
    case "skipped": return "Skipped";
    case "refusedBeforeRun": return "Refused";
    case "cancelled": return "Cancelled";
    default: return String(state || "");
  }
}

export function formatTotalsSummary(totals) {
  if (!totals) return "";
  const parts = [];
  if (totals.succeeded > 0) parts.push(`${totals.succeeded} succeeded`);
  if (totals.failed > 0) parts.push(`${totals.failed} failed`);
  if (totals.skipped > 0) parts.push(`${totals.skipped} skipped`);
  if (totals.refused > 0) parts.push(`${totals.refused} refused`);
  if (!parts.length) return "0 operations";
  if (totals.succeeded > 0 && totals.succeededInBytes > 0) {
    const pct = ((totals.succeededOutBytes - totals.succeededInBytes) / totals.succeededInBytes) * 100;
    const pctStr = `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
    parts.push(`${formatBytes(totals.succeededInBytes)} → ${formatBytes(totals.succeededOutBytes)} (${pctStr})`);
  }
  return parts.join(" · ");
}
