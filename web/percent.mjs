// percent.mjs — Pure percentage-to-engine conversion helpers for universal batch controls.
//
// Lets users adjust Resolution (%), Quality (%), and Colors (%) with universal
// 100%-based percentages instead of guessing file-specific pixel widths or
// fixed color counts across mixed GIF batches.

export function clampPercent(value, min = 1, max = 100, fallback = 100) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

// 100% quality -> lossless (lossy = -1).
// 1%..99% quality -> linear gifsicle --lossy (2..198, with 0% -> 200).
export function qualityPercentToLossy(qualityPct) {
  const q = clampPercent(qualityPct, 1, 100, 100);
  if (q >= 100) return -1;
  return Math.max(1, Math.min(200, Math.round(((100 - q) / 100) * 200)));
}

// 100% colors -> full 256 / unmodified palette (color_count = -1).
// 1%..99% colors -> proportional 2..256 colors (-k N).
export function colorsPercentToCount(colorsPct) {
  const c = clampPercent(colorsPct, 1, 100, 100);
  if (c >= 100) return -1;
  return Math.max(2, Math.min(256, Math.round((c / 100) * 256)));
}

// Resolution percentage (1%..400%, default 100%).
// 100% x 100% -> omit --scale unless an explicit pixel resize mode is chosen.
export function scalePercentToFactors(scaleXPct, scaleYPct = scaleXPct) {
  const xPct = clampPercent(scaleXPct, 1, 400, 100);
  const yPct = clampPercent(scaleYPct, 1, 400, 100);
  if (xPct === 100 && yPct === 100) {
    return { active: false, scale_x: 1, scale_y: 1 };
  }
  return {
    active: true,
    scale_x: Number((xPct / 100).toFixed(4)),
    scale_y: Number((yPct / 100).toFixed(4)),
  };
}

export function formatQualityHint(qualityPct) {
  const q = clampPercent(qualityPct, 1, 100, 100);
  if (q >= 100) return "100% (lossless)";
  return `${q}% (lossy ${qualityPercentToLossy(q)})`;
}

export function formatColorsHint(colorsPct) {
  const c = clampPercent(colorsPct, 1, 100, 100);
  if (c >= 100) return "100% (original / up to 256)";
  return `${c}% (max ${colorsPercentToCount(c)} colors)`;
}

export function formatScaleHint(scaleXPct, scaleYPct = scaleXPct) {
  const x = clampPercent(scaleXPct, 1, 400, 100);
  const y = clampPercent(scaleYPct, 1, 400, 100);
  if (x === 100 && y === 100) return "100% (original size)";
  if (x === y) return `${x}% (${(x / 100).toFixed(2).replace(/\.?0+$/, "")}×)`;
  return `${x}% × ${y}%`;
}
