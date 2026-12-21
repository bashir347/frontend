import { describe, expect, it } from "vitest";
import { compareTargetEstimate } from "./target-estimate.js";

const readiness = (over: Record<string, unknown> = {}) =>
  ({
    status: "partial",
    holdingsRaw: "4000000000",
    testedSharesRaw: "1000000000",
    estimatedReceiveRaw: "18500000",
    minimumReceiveRaw: "18000000",
    feeMaximumStroops: "100",
    testedCandidates: ["1000000000"],
    ...over,
  }) as never;

describe("compareTargetEstimate", () => {
  it("treats a reachable amount as feasible and states the margin", () => {
    expect(compareTargetEstimate(readiness(), "15000000")).toEqual({
      state: "feasible",
      targetRaw: "15000000",
      estimateRaw: "18500000",
      differenceRaw: "3500000",
    });
  });

  it("treats an unreachable amount as infeasible and states the shortfall", () => {
    expect(compareTargetEstimate(readiness(), "25000000")).toEqual({
      state: "infeasible",
      targetRaw: "25000000",
      estimateRaw: "18500000",
      differenceRaw: "6500000",
    });
  });

  it("calls an amount equal to the estimate feasible with no margin", () => {
    expect(compareTargetEstimate(readiness(), "18500000")).toMatchObject({
      state: "feasible",
      differenceRaw: "0",
    });
  });

  it("reports no comparison when no amount was entered", () => {
    expect(compareTargetEstimate(readiness(), undefined)).toEqual({ state: "none" });
    expect(compareTargetEstimate(readiness(), "   ")).toEqual({ state: "none" });
  });

  it("keeps a zero target distinct from an unknown estimate", () => {
    expect(compareTargetEstimate(readiness(), "0")).toEqual({
      state: "zero",
      targetRaw: "0",
    });
    expect(compareTargetEstimate(undefined, "0")).toMatchObject({ state: "zero" });
  });

  it("never reports an unavailable estimate as zero", () => {
    for (const result of [
      undefined,
      readiness({ status: "unknown", testedSharesRaw: undefined, estimatedReceiveRaw: undefined }),
      readiness({ status: "blocked", testedSharesRaw: undefined, estimatedReceiveRaw: undefined }),
      readiness({ status: "empty", testedSharesRaw: undefined, estimatedReceiveRaw: undefined }),
      readiness({ estimatedReceiveRaw: undefined }),
    ]) {
      const comparison = compareTargetEstimate(result, "25000000");
      expect(comparison.state).toBe("unavailable");
      expect(comparison).not.toHaveProperty("estimateRaw");
    }
  });

  it("separates a setup result from a check that found no estimate", () => {
    expect(compareTargetEstimate(readiness({ status: "setup" }), "25000000")).toEqual({
      state: "unavailable",
      targetRaw: "25000000",
      reason: "setup",
    });
    expect(compareTargetEstimate(readiness({ status: "unknown" }), "25000000")).toEqual({
      state: "unavailable",
      targetRaw: "25000000",
      reason: "no_estimate",
    });
    expect(compareTargetEstimate(readiness({ status: "blocked" }), "25000000")).toEqual({
      state: "unavailable",
      targetRaw: "25000000",
      reason: "no_estimate",
    });
  });

  it("re-compares against the same check when only the amount changes", () => {
    const result = readiness();
    expect(compareTargetEstimate(result, "10000000").state).toBe("feasible");
    expect(compareTargetEstimate(result, "30000000").state).toBe("infeasible");
  });

  it("ignores text that is not an integer amount", () => {
    expect(compareTargetEstimate(readiness(), "12.5")).toEqual({ state: "none" });
    expect(compareTargetEstimate(readiness(), "abc")).toEqual({ state: "none" });
  });
});
