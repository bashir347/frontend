// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { api } from "./api.js";
import { t } from "./copy.js";
vi.mock("./api.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("./api.js")>();
  return { ...real, api: { ...real.api, network: vi.fn() } };
});
vi.mock("./motion.js", () => ({ usePageMotion: () => {} }));
// Simulate a build where the Activity/Receipt page chunk is not available.
vi.mock("./pages/Activity.js", () => {
  throw new Error("missing chunk");
});
let host: HTMLDivElement, root: Root;
async function open(path: string) {
  window.history.pushState({}, "", path);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(() => root.render(createElement(App)));
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  vi.resetAllMocks();
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
});
it("loads the normal route", async () => {
  await open("/help");
  expect(host.textContent).toContain(t("help.title"));
  expect(host.textContent).not.toContain(t("route.load_heading"));
});
it("shows a chunk load failure instead of a stale transaction page", async () => {
  await open("/receipt/" + "a".repeat(64));
  expect(host.textContent).toContain(t("route.load_heading"));
  expect(host.textContent).toContain(t("route.load_retry"));
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  // A failed chunk must not be presented as a loaded transaction.
  expect(host.textContent).not.toContain(t("receipt.heading"));
  expect(host.textContent).not.toContain(t("route.unknown_heading"));
});
it("shows a distinct recovery for an unknown route", async () => {
  await open("/not-a-mierkhat-page");
  expect(host.textContent).toContain(t("route.unknown_heading"));
  expect(host.textContent).toContain(t("route.unknown_body"));
  expect(host.textContent).not.toContain(t("route.load_heading"));
});
