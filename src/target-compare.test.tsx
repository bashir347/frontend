// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  MierkhatError,
  formatAmount,
  type WithdrawalPlan,
  type WithdrawalReadiness,
} from "@mierkhat/sdk";
import { WithdrawalTools } from "./pages/WithdrawalTools.js";
import { api, bundles } from "./api.js";
import { t } from "./copy.js";
vi.mock("./api.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("./api.js")>();
  return { ...real, api: { ...real.api, plan: vi.fn(), readiness: vi.fn() } };
});
const owner = "GDLAZY5STEPNQRWLO2YNA4HQCIJX7AXHSFXY5IDNFWXKFMKZ6IPX762E";
let host: HTMLDivElement, root: Root;
function enter(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  vi.resetAllMocks();
  vi.mocked(api.readiness).mockResolvedValue({
    status: "empty",
  } as unknown as WithdrawalReadiness);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
});
async function open(plan: () => Promise<WithdrawalPlan>) {
  vi.mocked(api.plan).mockImplementation(plan);
  await act(() => root.render(createElement(WithdrawalTools)));
  const form = host.querySelector("form")!;
  enter(host.querySelector("input")!, owner);
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}
const settle = () => host.querySelector(".target-compare")!;
it("reports the tested share spend when the position can reach the target", async () => {
  const shareDecimals = bundles[0]!.shareDecimals;
  await open(
    async () =>
      ({ quote: { sharesRaw: "15000000" } }) as unknown as WithdrawalPlan,
  );
  enter(settle().querySelector("input")!, "10");
  await act(async () => {
    (settle().querySelector("button") as HTMLButtonElement).click();
  });
  expect(api.plan).toHaveBeenCalledWith(owner, bundles[0]!.epoch, "100000000", 50);
  expect(host.textContent).toContain(t("plan.feasible"));
  expect(host.textContent).toContain(
    t("plan.result", { amount: formatAmount("15000000", shareDecimals) }),
  );
  expect(host.textContent).not.toContain(t("plan.infeasible"));
});
it("keeps an unreachable target distinct from a zero target", async () => {
  await open(async () => {
    throw new MierkhatError("TargetUnavailable", "plan.unavailable");
  });
  const input = settle().querySelector("input")!;
  const action = settle().querySelector("button") as HTMLButtonElement;
  // A zero target is rejected before a plan request, so it never reads as unavailable.
  enter(input, "0");
  await act(async () => {
    action.click();
  });
  expect(api.plan).not.toHaveBeenCalled();
  expect(host.textContent).toContain(t("input.positive"));
  expect(host.textContent).not.toContain(t("plan.infeasible"));
  // An amount the position cannot currently reach reports a distinct state and a next step.
  enter(input, "10");
  await act(async () => {
    action.click();
  });
  expect(api.plan).toHaveBeenCalledTimes(1);
  expect(host.textContent).toContain(t("plan.infeasible"));
  expect(host.textContent).toContain(t("plan.unavailable"));
  expect(host.textContent).not.toContain(t("plan.feasible"));
});
it("clears the previous comparison when the target changes", async () => {
  await open(
    async () =>
      ({ quote: { sharesRaw: "15000000" } }) as unknown as WithdrawalPlan,
  );
  const input = settle().querySelector("input")!;
  enter(input, "10");
  await act(async () => {
    (settle().querySelector("button") as HTMLButtonElement).click();
  });
  expect(host.textContent).toContain(t("plan.feasible"));
  await act(async () => {
    enter(input, "11");
  });
  expect(host.textContent).not.toContain(t("plan.feasible"));
});
