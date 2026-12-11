import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampPercent,
  colorsPercentToCount,
  formatColorsHint,
  formatQualityHint,
  formatScaleHint,
  qualityPercentToLossy,
  scalePercentToFactors,
} from "../percent.mjs";
import { PRESETS, getPreset } from "../presets.mjs";
import { buildArgs } from "../command.mjs";
import { validate } from "../validate.mjs";

describe("web/percent.mjs & web/presets.mjs", () => {
  it("maps 100% quality/colors/resolution cleanly to lossless/original engine defaults", () => {
    assert.equal(qualityPercentToLossy(100), -1);
    assert.equal(colorsPercentToCount(100), -1);
    assert.deepEqual(scalePercentToFactors(100, 100), { active: false, scale_x: 1, scale_y: 1 });
    assert.equal(formatQualityHint(100), "100% (lossless)");
    assert.equal(formatColorsHint(100), "100% (original / up to 256)");
    assert.equal(formatScaleHint(100, 100), "100% (original size)");
  });

  it("maps percentage reductions deterministically across mixed file sizes", () => {
    assert.equal(qualityPercentToLossy(80), 40);
    assert.equal(qualityPercentToLossy(50), 100);
    assert.equal(qualityPercentToLossy(1), 198);
    assert.equal(colorsPercentToCount(50), 128);
    assert.equal(colorsPercentToCount(25), 64);
    assert.equal(colorsPercentToCount(1), 3);
    assert.equal(clampPercent("abc", 1, 100, 100), 100);
    assert.equal(clampPercent(500, 1, 100, 100), 100);
    assert.deepEqual(scalePercentToFactors(75, 75), { active: true, scale_x: 0.75, scale_y: 0.75 });
    assert.equal(formatScaleHint(50, 75), "50% × 75%");
  });

  it("exposes all 7 requested ready-to-use presets with valid gifsicle settings", () => {
    const required = [
      "max-quality",
      "quality-smaller",
      "balanced",
      "small-reasonable",
      "max-compression",
      "2d-optimize",
      "3d-optimize",
    ];
    for (const id of required) {
      const preset = getPreset(id);
      assert.equal(preset.id, id);
      const v = preset.values;
      assert.ok(v, `preset ${id} missing values`);

      const scale = scalePercentToFactors(v.scale_pct_x, v.scale_pct_y);
      const settings = {
        mode: "auto",
        inputs: ["clip.gif"],
        output: "clip_opt.gif",
        optimize_level: v.optimize_level,
        lossy: qualityPercentToLossy(v.quality_pct),
        color_count: colorsPercentToCount(v.colors_pct),
        color_method: v.color_method || "",
        dither_method: v.dither && v.dither !== "none" ? v.dither : "",
        gamma_str: v.gamma || "",
        resize_kind: scale.active ? "scale" : "none",
        scale_x: scale.scale_x,
        scale_y: scale.scale_y,
        resize_method: scale.active ? v.resize_method : "",
        remove_comments: v.remove_comments,
        remove_names: v.remove_names,
        remove_extensions: v.remove_extensions,
      };
      const issues = validate(settings);
      assert.deepEqual(issues, [], `preset ${id} failed validation: ${JSON.stringify(issues)}`);
      const argv = buildArgs(settings);
      assert.ok(argv.includes("-O3"), `preset ${id} should include -O3`);
    }
  });
});
