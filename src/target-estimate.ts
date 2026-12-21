import type { WithdrawalReadiness } from "@mierkhat/sdk";

export type TargetEstimate =
  /** No amount was entered, so there is nothing to compare. */
  | { state: "none" }
  /** A target of zero is not a withdrawal, and is not the same as an unknown estimate. */
  | { state: "zero"; targetRaw: string }
  /**
   * The check produced no estimate to measure the amount against. This is never
   * reported as a zero estimate: an unknown result and a zero result are
   * different things.
   */
  | {
      state: "unavailable";
      targetRaw: string;
      reason: "not_checked" | "setup" | "no_estimate";
    }
  | {
      state: "feasible";
      targetRaw: string;
      estimateRaw: string;
      differenceRaw: string;
    }
  | {
      state: "infeasible";
      targetRaw: string;
      estimateRaw: string;
      differenceRaw: string;
    };

const RAW_INTEGER = /^\d+$/;

/**
 * Compares the largest tested withdrawal from a readiness check against an
 * amount the user needs to receive, so the two results are stated explicitly
 * instead of leaving the user to compare two figures themselves.
 */
export function compareTargetEstimate(
  result: WithdrawalReadiness | undefined,
  targetRaw: string | undefined,
): TargetEstimate {
  const target = targetRaw?.trim();
  if (!target || !RAW_INTEGER.test(target)) return { state: "none" };
  if (BigInt(target) === BigInt(0)) return { state: "zero", targetRaw: target };
  if (!result) return { state: "unavailable", targetRaw: target, reason: "not_checked" };
  // A status that is not a measured position has no estimate to compare, even if
  // stale or partial fields are present: unknown is not zero.
  if (result.status !== "full" && result.status !== "partial")
    return {
      state: "unavailable",
      targetRaw: target,
      reason: result.status === "setup" ? "setup" : "no_estimate",
    };
  const estimate = result.estimatedReceiveRaw;
  if (estimate === undefined || !RAW_INTEGER.test(estimate) || result.testedSharesRaw === undefined)
    return { state: "unavailable", targetRaw: target, reason: "no_estimate" };
  const estimateValue = BigInt(estimate);
  const targetValue = BigInt(target);
  if (estimateValue >= targetValue)
    return {
      state: "feasible",
      targetRaw: target,
      estimateRaw: estimate,
      differenceRaw: String(estimateValue - targetValue),
    };
  return {
    state: "infeasible",
    targetRaw: target,
    estimateRaw: estimate,
    differenceRaw: String(targetValue - estimateValue),
  };
}
