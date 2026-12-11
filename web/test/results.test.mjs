import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatAfterBytes,
  formatBytes,
  formatChange,
  formatStateLabel,
  formatTotalsSummary,
  makeOperation,
  summarizeOperations,
} from "../results.mjs";

describe("web/results.mjs — W-32 per-operation result model", () => {
  it("R1: Batch 3 succeeded rows compute independent byte deltas and exact totals", () => {
    const ops = [
      makeOperation({
        operationId: "op-1",
        file: "a.gif",
        inputs: [{ name: "a.gif", bytes: 1000 }],
        outputs: [{ name: "a_opt.gif", bytes: 800 }],
        state: "succeeded",
        command: "gifsicle -O2 in0.gif -o a_opt.gif",
        exitCode: 0,
      }),
      makeOperation({
        operationId: "op-2",
        file: "b.gif",
        inputs: [{ name: "b.gif", bytes: 2000 }],
        outputs: [{ name: "b_opt.gif", bytes: 1500 }],
        state: "succeeded",
        command: "gifsicle -O2 in1.gif -o b_opt.gif",
        exitCode: 0,
      }),
      makeOperation({
        operationId: "op-3",
        file: "c.gif",
        inputs: [{ name: "c.gif", bytes: 500 }],
        outputs: [{ name: "c_opt.gif", bytes: 500 }],
        state: "succeeded",
        command: "gifsicle -O2 in2.gif -o c_opt.gif",
        exitCode: 0,
      }),
    ];

    assert.equal(ops[0].beforeBytes, 1000);
    assert.equal(ops[0].afterBytes, 800);
    assert.equal(ops[0].reason, null);
    assert.equal(formatAfterBytes(ops[0]), "800 B");
    assert.equal(formatChange(ops[0]), "-200 B (-20.0%)");
    assert.equal(formatChange(ops[2]), "0 B (+0.0%)");

    const totals = summarizeOperations(ops);
    assert.deepEqual(totals, {
      total: 3,
      succeeded: 3,
      failed: 0,
      skipped: 0,
      refused: 0,
      succeededInBytes: 3500,
      succeededOutBytes: 2800,
    });
    assert.equal(
      formatTotalsSummary(totals),
      "3 succeeded · 3.4 KB → 2.7 KB (-20.0%)",
    );
  });

  it("R2 & §4 honesty: partial batch failure omits all byte figures for failed/skipped rows", () => {
    const ops = [
      makeOperation({
        operationId: "op-1",
        file: "good.gif",
        inputs: [{ name: "good.gif", bytes: 1200 }],
        outputs: [{ name: "good_opt.gif", bytes: 900 }],
        state: "succeeded",
        command: "gifsicle in0.gif -o good_opt.gif",
        exitCode: 0,
      }),
      makeOperation({
        operationId: "op-2",
        file: "bad.gif",
        inputs: [{ name: "bad.gif", bytes: 600 }],
        // Deliberately pass bogus outputs to confirm makeOperation strips them when state !== "succeeded"
        outputs: [{ name: "bad_opt.gif", bytes: 0 }],
        state: "failed",
        reason: "engineFailed",
        detail: "gifsicle: bad.gif: trailing garbage",
        command: "gifsicle in1.gif -o bad_opt.gif",
        exitCode: 1,
      }),
      makeOperation({
        operationId: "op-3",
        file: "never_run.gif",
        inputs: [{ name: "never_run.gif", bytes: 800 }],
        state: "skipped",
        reason: "skipped",
        detail: "Not started — previous file failed",
      }),
    ];

    assert.equal(ops[0].afterBytes, 900);
    assert.equal(ops[1].afterBytes, null);
    assert.deepEqual(ops[1].outputs, []);
    assert.equal(ops[1].reason, "engineFailed");
    assert.equal(formatAfterBytes(ops[1]), "");
    assert.equal(formatChange(ops[1]), "");

    assert.equal(ops[2].afterBytes, null);
    assert.deepEqual(ops[2].outputs, []);
    assert.equal(formatAfterBytes(ops[2]), "");
    assert.equal(formatChange(ops[2]), "");

    const totals = summarizeOperations(ops);
    assert.deepEqual(totals, {
      total: 3,
      succeeded: 1,
      failed: 1,
      skipped: 1,
      refused: 0,
      succeededInBytes: 1200,
      succeededOutBytes: 900,
    });
    assert.equal(
      formatTotalsSummary(totals),
      "1 succeeded · 1 failed · 1 skipped · 1.2 KB → 900 B (-25.0%)",
    );
  });

  it("R3: Merge combines N inputs into one row without double-counting", () => {
    const op = makeOperation({
      operationId: "op-1",
      file: "merged.gif (3 files)",
      inputs: [
        { name: "a.gif", bytes: 400 },
        { name: "b.gif", bytes: 600 },
        { name: "c.gif", bytes: 1000 },
      ],
      outputs: [{ name: "merged.gif", bytes: 1500 }],
      state: "succeeded",
      exitCode: 0,
    });

    assert.equal(op.beforeBytes, 2000);
    assert.equal(op.afterBytes, 1500);
    assert.equal(formatChange(op), "-500 B (-25.0%)");
    assert.equal(summarizeOperations([op]).succeededInBytes, 2000);
  });

  it("R4: Explode sums all frame outputs into one row", () => {
    const frames = Array.from({ length: 12 }, (_, idx) => ({
      name: `clip_frame.${String(idx).padStart(3, "0")}`,
      bytes: 100,
    }));
    const op = makeOperation({
      operationId: "op-1",
      file: "clip.gif (all frames)",
      inputs: [{ name: "clip.gif", bytes: 1000 }],
      outputs: frames,
      state: "succeeded",
      exitCode: 0,
    });

    assert.equal(op.beforeBytes, 1000);
    assert.equal(op.afterBytes, 1200);
    assert.equal(formatAfterBytes(op), "1.2 KB");
    assert.equal(formatChange(op), "+200 B (+20.0%)");
  });

  it("R6, R7, R8, R11 & refusedBeforeRun honor distinct named reasons and empty metrics", () => {
    const refused = makeOperation({
      operationId: "op-1",
      file: "clip.gif",
      inputs: [{ name: "clip.gif", bytes: 512 }],
      state: "refusedBeforeRun",
      reason: "refusedBeforeRun",
      detail: "collision detected",
    });
    assert.equal(refused.afterBytes, null);
    assert.equal(formatAfterBytes(refused), "");
    assert.equal(formatChange(refused), "");
    assert.equal(formatStateLabel(refused.state), "Refused");

    const outMissing = makeOperation({
      operationId: "op-1",
      file: "a.gif",
      inputs: [{ name: "a.gif", bytes: 512 }],
      state: "failed",
      reason: "outputMissing",
      exitCode: 0,
    });
    assert.equal(outMissing.reason, "outputMissing");
    assert.equal(outMissing.afterBytes, null);

    const outInvalid = makeOperation({
      operationId: "op-2",
      file: "b.gif",
      inputs: [{ name: "b.gif", bytes: 512 }],
      state: "failed",
      reason: "outputInvalid",
      exitCode: 0,
    });
    assert.equal(outInvalid.reason, "outputInvalid");
    assert.equal(formatAfterBytes(outInvalid), "");

    const totals = summarizeOperations([refused, outMissing, outInvalid]);
    assert.deepEqual(totals, {
      total: 3,
      succeeded: 0,
      failed: 2,
      skipped: 0,
      refused: 1,
      succeededInBytes: 0,
      succeededOutBytes: 0,
    });
    assert.equal(formatTotalsSummary(totals), "2 failed · 1 refused");
  });

  it("R13 & formatting helpers handle empty and edge inputs safely", () => {
    assert.equal(formatBytes(null), "");
    assert.equal(formatBytes(undefined), "");
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(1024), "1.0 KB");
    assert.equal(formatBytes(1048576), "1.00 MB");
    assert.equal(formatAfterBytes(null), "");
    assert.equal(formatChange({ state: "cancelled", beforeBytes: 100, afterBytes: 50 }), "");
    assert.equal(formatChange({ state: "succeeded", beforeBytes: 0, afterBytes: 50 }), "");
    assert.equal(formatStateLabel("succeeded"), "Succeeded");
    assert.equal(formatStateLabel("failed"), "Failed");
    assert.equal(formatStateLabel("skipped"), "Skipped");
    assert.equal(formatStateLabel("cancelled"), "Cancelled");
    assert.equal(formatTotalsSummary(summarizeOperations([])), "0 operations");
  });
});
