// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { bundles } from "./api.js";
import { connectWallet, getFreighterAvailability } from "./wallet.js";
import { t } from "./copy.js";
vi.mock("./api.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("./api.js")>();
  return { ...real, api: { ...real.api, network: vi.fn() } };
});
vi.mock("./motion.js", () => ({ usePageMotion: () => {} }));
vi.mock("./wallet.js", () => ({
  wallet: { identity: vi.fn(), sign: vi.fn() },
  connectWallet: vi.fn(),
  getFreighterAvailability: vi.fn(),
}));
let host: HTMLDivElement, root: Root;
const lateIdentity = {
  address: "GDLAZY5STEPNQRWLO2YNA4HQCIJX7AXHSFXY5IDNFWXKFMKZ6IPX762E",
  networkPassphrase: bundles[0]!.networkPassphrase,
};
const flush = async () => {
  for (let i = 0; i < 4; i++)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
};
const connectButton = () =>
  Array.from(host.querySelectorAll("button")).find(
    (b) => b.textContent === t("wallet.connect"),
  );
async function waitFor(predicate: () => boolean) {
  for (let i = 0; i < 50; i++) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  throw new Error("condition not reached");
}
async function openDialog() {
  window.history.pushState({}, "", "/migrate");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(() => root.render(createElement(App)));
  await waitFor(() => !!connectButton());
  await act(async () => {
    connectButton()!.click();
  });
  await flush();
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  vi.resetAllMocks();
  vi.mocked(getFreighterAvailability).mockResolvedValue("available");
  vi.mocked(connectWallet).mockImplementation(() => new Promise(() => {}));
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
});
it("keeps cancel usable when the extension check never answers", async () => {
  vi.mocked(getFreighterAvailability).mockImplementation(
    () => new Promise(() => {}),
  );
  await openDialog();
  const cancel = host.querySelector<HTMLButtonElement>(".wallet-cancel")!;
  expect(cancel).not.toBeNull();
  expect(cancel.disabled).toBe(false);
  // The wallet option stays disabled until the check answers, but cancel works.
  expect(
    host.querySelector<HTMLButtonElement>(".wallet-option")!.disabled,
  ).toBe(true);
  await act(async () => {
    cancel.click();
  });
  expect(host.querySelector(".wallet-dialog")).toBeNull();
});
it("ignores a late account reply after cancel", async () => {
  let resolveConnect!: (value: typeof lateIdentity) => void;
  vi.mocked(connectWallet).mockImplementation(
    () => new Promise((resolve) => {
      resolveConnect = resolve;
    }),
  );
  await openDialog();
  const option = host.querySelector<HTMLButtonElement>(".wallet-option")!;
  expect(option.disabled).toBe(false);
  await act(async () => {
    option.click();
  });
  await flush();
  expect(host.textContent).toContain(t("wallet.connecting"));
  const cancel = host.querySelector<HTMLButtonElement>(".wallet-cancel")!;
  expect(cancel.disabled).toBe(false);
  await act(async () => {
    cancel.click();
  });
  expect(host.querySelector(".wallet-dialog")).toBeNull();
  await act(async () => {
    resolveConnect(lateIdentity);
  });
  await flush();
  expect(localStorage.getItem("mierkhat.connected")).toBeNull();
  expect(host.textContent).toContain(t("migration.connect"));
  expect(host.textContent).not.toContain(t("wallet.disconnect"));
});
