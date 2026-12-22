// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WithdrawalReadiness as Result } from "@mierkhat/sdk";
import { WithdrawalReadiness } from "./components/WithdrawalReadiness.js";
import { api, bundles } from "./api.js";
import { t } from "./copy.js";

vi.mock("./api.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("./api.js")>();
  return { ...real, api: { ...real.api, readiness: vi.fn() } };
});

let host: HTMLDivElement, root: Root;
const bundle = bundles[0]!;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
});

function base(overrides: Partial<Result>): Result {
  return {
    owner: "GTEST",
    epoch: bundle.epoch,
    status: "unknown",
    observedLedger: 1234,
    observedAt: new Date().toISOString(),
    checkedAt: new Date().toISOString(),
    reason: "ReadUnavailable",
    testedCandidates: 0,
    ...overrides,
  };
}

async function render(result: Result | Error) {
  vi.mocked(api.readiness).mockResolvedValueOnce(
    result instanceof Error ? Promise.reject(result) : result,
  );
  await act(() =>
    root.render(
      createElement(WithdrawalReadiness, {
        owner: "GTEST",
        bundle,
        autoCheck: true,
      }),
    ),
  );
  // Let the microtask queue flush so the mocked promise resolves.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

it("shows the feasible estimate and an open action when a candidate passes", async () => {
  await render(
    base({
      status: "full",
      holdingsRaw: "200000000",
      testedSharesRaw: "200000000",
      estimatedReceiveRaw: "50000000",
      minimumReceiveRaw: "49000000",
      feeMaximumStroops: "100000",
      reason: "FullFlowTested",
    }),
  );
  expect(host.textContent).toContain(t("readiness.full"));
  expect(host.textContent).toContain(t("readiness.feasible_note"));
  expect(host.textContent).toContain(t("readiness.open"));
  // The infeasible guidance must not appear for a passing result.
  expect(host.textContent).not.toContain(t("readiness.blocked_change"));
  expect(host.textContent).not.toContain(t("readiness.empty_note"));
});

it("keeps an unavailable result distinct from a zero target and offers no open action", async () => {
  await render(
    base({
      status: "unknown",
      holdingsRaw: "200000000",
      reason: "ReadUnavailable",
    }),
  );
  expect(host.textContent).toContain(t("readiness.unknown"));
  expect(host.textContent).toContain(t("readiness.unavailable"));
  // The unavailable copy explicitly says the balance is not being treated as zero.
  expect(host.textContent).toContain("not being treated as zero");
  expect(host.textContent).not.toContain(t("readiness.open"));
  expect(host.textContent).not.toContain(t("readiness.feasible_note"));
});

it("explains what to change when no candidate passes and links to the workspace", async () => {
  await render(
    base({
      status: "blocked",
      holdingsRaw: "200000000",
      testedCandidates: 4,
      reason: "NoCandidateTested",
    }),
  );
  expect(host.textContent).toContain(t("readiness.blocked"));
  expect(host.textContent).toContain(t("readiness.no_candidate"));
  expect(host.textContent).toContain(t("readiness.blocked_change"));
  const link = host.querySelector<HTMLAnchorElement>(
    'a[href^="/app?epoch="]',
  );
  expect(link).not.toBeNull();
  expect(link?.textContent).toBe(t("readiness.adjust"));
  expect(host.textContent).not.toContain(t("readiness.feasible_note"));
});

it("guides an empty position to deposit shares before checking again", async () => {
  await render(
    base({
      status: "empty",
      holdingsRaw: "0",
      reason: "NoShares",
    }),
  );
  expect(host.textContent).toContain(t("readiness.empty"));
  expect(host.textContent).toContain(t("readiness.empty_note"));
  const link = host.querySelector<HTMLAnchorElement>(
    'a[href^="/app?epoch="]',
  );
  expect(link?.textContent).toBe(t("readiness.adjust"));
});
