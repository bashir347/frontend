// @vitest-environment happy-dom
import { act, createElement, Suspense } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t } from "./copy.js";

vi.mock("./motion.js", () => ({ usePageMotion: () => {} }));

/**
 * A resource that suspends until `release()` is called, used to simulate a
 * lazy chunk that is still downloading. Throwing the promise from render is
 * what React.lazy does internally while the import is pending.
 */
function makePending() {
  let release!: () => void;
  const promise = new Promise<void>((r) => {
    release = r;
  });
  let thrown = false;
  return {
    read() {
      if (!thrown) {
        thrown = true;
        throw promise;
      }
    },
    release,
  };
}

const pendingActivity = makePending();

// Help and Contracts are both exported from Information.js, so mock that module
// instead of a non-existent Help.js.
vi.mock("./pages/Information.js", () => ({
  Help: () => createElement("h1", null, "Help Page"),
  Contracts: () => createElement("h1", null, "Contracts Page"),
}));
vi.mock("./pages/Activity.js", () => ({
  Activity: () => {
    pendingActivity.read();
    return createElement("h1", null, "Activity Page");
  },
  ReceiptPage: () => createElement("h1", null, "Receipt Page"),
}));
// The Alerts route shares the WithdrawalTools module. Forcing the mock factory
// to throw makes the dynamic import reject, exactly like a missing chunk.
vi.mock("./pages/WithdrawalTools.js", () => {
  throw new Error("chunk load failed");
});

let host: HTMLDivElement, root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  sessionStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
});

async function loadApp() {
  const { App } = await import("./App.js");
  await act(() => root.render(createElement(App)));
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

it("renders a known route once its chunk has loaded", async () => {
  location.href = "http://localhost/help";
  await loadApp();
  await flush();
  expect(host.textContent).toContain("Help Page");
});

it("shows the loading fallback while a chunk is delayed, then the page", async () => {
  location.href = "http://localhost/activity";
  await loadApp();
  // While the chunk is pending the Suspense fallback is shown, not the page.
  expect(host.textContent).toContain(t("common.checking"));
  expect(host.textContent).not.toContain("Activity Page");
  pendingActivity.release();
  await flush();
  expect(host.textContent).toContain("Activity Page");
  expect(host.textContent).not.toContain(t("route.chunk_unavailable"));
});

it("replaces a failed chunk with the failure UI and never shows stale content", async () => {
  // Load a normal page first so there is content that could go stale.
  location.href = "http://localhost/help";
  await loadApp();
  await flush();
  expect(host.textContent).toContain("Help Page");

  // Navigate to a route whose chunk fails to load.
  location.href = "http://localhost/alerts";
  await loadApp();
  await flush();

  // The failure UI is shown, not the previous Help page and not a success.
  expect(host.textContent).toContain(t("route.chunk_unavailable"));
  expect(host.textContent).toContain(t("route.chunk_retry"));
  expect(host.textContent).not.toContain("Help Page");
  expect(host.textContent).not.toContain("Alerts Page");
});

it("keeps an unknown route distinct from a chunk failure", async () => {
  location.href = "http://localhost/this-is-not-a-real-route";
  await loadApp();
  await flush();
  expect(host.textContent).toContain(t("app.not_found"));
  expect(host.textContent).toContain(t("home.open"));
  expect(host.textContent).not.toContain(t("route.chunk_unavailable"));
});
