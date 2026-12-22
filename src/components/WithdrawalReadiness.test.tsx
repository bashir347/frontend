// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WithdrawalReadiness as Result } from "@mierkhat/sdk";
import { WithdrawalReadiness } from "./WithdrawalReadiness.js";
import { api, bundles } from "../api.js";
import { t } from "../copy.js";
vi.mock("../api.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../api.js")>();
  return { ...real, api: { ...real.api, readiness: vi.fn() } };
});
let host: HTMLDivElement, root: Root;
const bundle = bundles[0]!;
const token = bundle.tokens.find((t) => t.address === bundle.profile.settlement)!;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear(); vi.clearAllMocks();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(() => root.unmount()); host.remove(); });
function base(status: Result["status"]): Result {
  return {
    owner: "owner",
    epoch: bundle.epoch,
    status,
    observedLedger: 12345,
    observedAt: new Date().toISOString(),
    checkedAt: new Date().toISOString(),
    reason: "",
    testedCandidates: 1,
  };
}
it("shows an ordinary full result with the feasible estimate", async () => {
  vi.mocked(api.readiness).mockResolvedValue({
    ...base("full"),
    holdingsRaw: "1000000000",
    testedSharesRaw: "1000000000",
    estimatedReceiveRaw: "5000000000",
    minimumReceiveRaw: "4999999000",
    feeMaximumStroops: "10000",
  });
  await act(() => root.render(createElement(WithdrawalReadiness, { owner: "owner", bundle, autoCheck: true })));
  expect(host.textContent).toContain(t("readiness.full"));
  expect(host.textContent).toContain(t("readiness.feasible"));
  expect(host.textContent).toContain("500");
});
it("compares feasible tested shares against the infeasible full position for a partial result", async () => {
  vi.mocked(api.readiness).mockResolvedValue({
    ...base("partial"),
    holdingsRaw: "1000000000",
    testedSharesRaw: "250000000",
    estimatedReceiveRaw: "1250000000",
    minimumReceiveRaw: "1249999000",
    feeMaximumStroops: "10000",
  });
  await act(() => root.render(createElement(WithdrawalReadiness, { owner: "owner", bundle, autoCheck: true })));
  expect(host.textContent).toContain(t("readiness.partial"));
  expect(host.textContent).toContain(
    t("readiness.partial_compare", { holdings: "100", tested: "25" }),
  );
  expect(host.textContent).toContain(t("readiness.feasible"));
});
it("keeps a blocked result distinct from a zero target and offers a change", async () => {
  vi.mocked(api.readiness).mockResolvedValue({
    ...base("blocked"),
    holdingsRaw: "1000000000",
  });
  await act(() => root.render(createElement(WithdrawalReadiness, { owner: "owner", bundle, autoCheck: true })));
  expect(host.textContent).toContain(t("readiness.blocked"));
  expect(host.textContent).toContain(t("readiness.blocked_compare"));
  expect(host.textContent).not.toContain(t("readiness.feasible"));
  expect(host.textContent).toContain(t("readiness.no_candidate"));
});
it("keeps an unknown result distinct from a zero target without an estimate", async () => {
  vi.mocked(api.readiness).mockResolvedValue({
    ...base("unknown"),
    holdingsRaw: "1000000000",
  });
  await act(() => root.render(createElement(WithdrawalReadiness, { owner: "owner", bundle, autoCheck: true })));
  expect(host.textContent).toContain(t("readiness.unknown"));
  expect(host.textContent).toContain(t("readiness.unknown_not_zero"));
  expect(host.textContent).toContain(t("readiness.unavailable"));
  expect(host.textContent).not.toContain(t("readiness.feasible"));
});
