// @vitest-environment happy-dom
import { createRoot } from "react-dom/client";
import { act } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { loadPage } from "./App.js";
import {
  ChunkLoadContext,
  UnavailableChunk,
  UnknownRoute,
} from "./route-recovery.js";

const mount = async (node: ReactNode) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  return host;
};

describe("route recovery", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("renders the missing-code page and reports the failure to the shell", async () => {
    let reported = 0;
    const Missing = loadPage<Record<string, never>>(() =>
      Promise.reject(new Error("chunk failed to load")),
    );
    const host = await mount(
      <ChunkLoadContext.Provider value={() => (reported += 1)}>
        <Missing />
      </ChunkLoadContext.Provider>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const text = host.textContent ?? "";
    expect(text).toContain("This page did not load");
    expect(text).toContain("Load this page again");
    expect(reported).toBeGreaterThan(0);
    // The failure is not the network-data copy, and it does not claim a page loaded.
    expect(text).not.toContain("unavailable");
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector("button")).not.toBeNull();
    expect(host.querySelector("button")?.getAttribute("type")).toBe("button");
  });

  it("does not describe an unknown address as a failed download", async () => {
    const host = await mount(<UnknownRoute />);
    const text = host.textContent ?? "";
    expect(text).toContain("No page at this address");
    expect(text).not.toContain("could not be downloaded");
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector('a[href="/app"]')).not.toBeNull();
    expect(host.querySelector('a[href="/"]')).not.toBeNull();
  });

  it("offers a reload as the only action that fetches missing code", async () => {
    const host = await mount(<UnavailableChunk />);
    const text = host.textContent ?? "";
    expect(text).toContain("Loading it again is the only action that fetches the missing code");
  });
});
