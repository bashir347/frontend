import { WalletDialog } from "./components/WalletDialog.js";
import { SubmissionRecovery } from "./components/SubmissionRecovery.js";
import { lazy, Suspense, useCallback, useEffect, useState, useRef, type ComponentType } from "react";
import {
  ExitController,
  MierkhatError,
  loadDeployment,
  reviewLedger,
  verifyReview,
  rememberPending,
  type NetworkState,
  type Review,
  type RecoveryRecord,
  type SignedAttempt,
} from "@mierkhat/sdk";
import { api, bundles, knownDeployments, reader } from "./api.js";
import { connectWallet, wallet } from "./wallet.js";
import { t } from "./copy.js";
import { usePageMotion } from "./motion.js";
import {
  Header,
  Footer,
  ErrorNotice,
  PageHeading,
  Busy,
  WrongNetworkNotice,
} from "./components/Shared.js";
import { MigrationReviewPanel } from "./components/MigrationReview.js";
import { ReviewPanel } from "./components/Review.js";
import { isCurrentMigrationReview } from "./migration-review.js";
import { Home } from "./pages/Home.js";
import { type WalletIdentity } from "./pages/Workspace.js";
import {
  ChunkLoadContext,
  UnavailableChunk,
  UnknownRoute,
} from "./route-recovery.js";
export function loadPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy<ComponentType<P>>(async () => {
    try { return { default: await load() }; }
    catch { return { default: UnavailableChunk as ComponentType<P> }; }
  });
}
const PositionsWorkspace = loadPage(() => import("./pages/PositionsWorkspace.js").then(m => m.PositionsWorkspace));

const WithdrawalTools = loadPage(() => import("./pages/WithdrawalTools.js").then(m => m.WithdrawalTools));
const Alerts = loadPage(() => import("./pages/WithdrawalTools.js").then(m => m.Alerts));
const Migration = loadPage(() => import("./pages/Migration.js").then(m => m.Migration));
const Activity = loadPage(() => import("./pages/Activity.js").then(m => m.Activity));
const ReceiptPage = loadPage(() => import("./pages/Activity.js").then(m => m.ReceiptPage));
const Contracts = loadPage(() => import("./pages/Information.js").then(m => m.Contracts));
const Help = loadPage(() => import("./pages/Information.js").then(m => m.Help));
export { ReviewPanel } from "./components/Review.js";
export { ThemeMenu } from "./components/Shared.js";

const bundle = bundles.find((b) => b.environment === "testnet");
export function App() {
  const [network, setNetwork] = useState<NetworkState>(),
    [networkError, setNetworkError] = useState<unknown>(),
    [identity, setIdentity] = useState<WalletIdentity>(),
    [walletError, setWalletError] = useState<unknown>(),
    [walletPicker, setWalletPicker] = useState(false),
    [connecting, setConnecting] = useState(false),
    [wrongNetwork, setWrongNetwork] = useState(false),
    [chunkFailed, setChunkFailed] = useState(false);
  const reportChunkFailure = useCallback(() => setChunkFailed(true), []);

  const walletOpener = useRef<HTMLElement | null>(null);
  const networkGeneration = useRef(0),
    networkRequest = useRef<Promise<void> | undefined>(undefined);
  const connectionGeneration = useRef(0),
    connectionRequest = useRef<Promise<WalletIdentity> | undefined>(undefined);
  const path = location.pathname;
  usePageMotion(path);
  useEffect(() => {
    if (path === "/" && location.hash === "#conditions")
      document.getElementById("conditions")?.scrollIntoView({ block: "start" });
  }, [path]);
  const refresh = useCallback(() => {
    if (networkRequest.current) return networkRequest.current;
    const generation = networkGeneration.current;
    const request = (async () => {
      try {
        const next = await api.network();
        if (generation !== networkGeneration.current) return;
        setNetwork(next);
        setNetworkError(undefined);
      } catch (e) {
        if (generation !== networkGeneration.current) return;
        setNetworkError(e);
        setNetwork(undefined);
      }
    })();
    networkRequest.current = request;
    void request.finally(() => {
      if (networkRequest.current === request) networkRequest.current = undefined;
    });
    return request;
  }, []);
  useEffect(() => {
    if (path !== "/") return;
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => {
      clearInterval(timer);
      networkGeneration.current++;
      networkRequest.current = undefined;
    };
  }, [refresh, path]);
  useEffect(() => {
    let alive = true;
    try {
      if (localStorage.getItem("mierkhat.connected") === "freighter")
        void wallet
          .identity()
          .then((i) => {
            if (!alive) return;
            if (bundle && i.networkPassphrase !== bundle.networkPassphrase) {
              setWrongNetwork(true);
            } else {
              setIdentity(i);
            }
          })
          .catch(() => {});
    } catch {}
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!identity) return;
    let alive = true;
    const timer = setInterval(() => {
      void wallet
        .identity()
        .then((i) => {
          if (!alive) return;
          if (bundle && i.networkPassphrase !== bundle.networkPassphrase) {
            setIdentity(undefined);
            setWrongNetwork(true);
          } else if (
            i.address !== identity.address ||
            i.networkPassphrase !== identity.networkPassphrase
          ) {
            setIdentity(i);
          }
        })
        .catch(() => {
          if (alive) setIdentity(undefined);
        });
    }, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [identity?.address, identity?.networkPassphrase]);
  async function connect() {
    walletOpener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setWalletError(undefined);
    setWalletPicker(true);
  }
  function closeWalletPicker() {
    connectionGeneration.current++;
    const opener = walletOpener.current;
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus();
    });
    setWalletPicker(false);
    setConnecting(false);
    setWalletError(undefined);
  }
  async function selectFreighter() {
    if (connectionRequest.current) {
      setWalletError(
        new MierkhatError("WalletRequestOpen", "wallet.request_open"),
      );
      return;
    }
    const generation = ++connectionGeneration.current;
    setConnecting(true);
    setWalletError(undefined);
    const request = connectWallet();
    connectionRequest.current = request;
    void request.then(
      () => {
        if (connectionRequest.current === request)
          connectionRequest.current = undefined;
      },
      () => {
        if (connectionRequest.current === request)
          connectionRequest.current = undefined;
      },
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const identity = await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new MierkhatError("WalletTimeout", "wallet.timeout")),
            30000,
          );
        }),
      ]);
      if (generation !== connectionGeneration.current) return;
      if (identity.networkPassphrase !== bundle?.networkPassphrase)
        throw new MierkhatError("Network", "network.wrong");
      setIdentity(identity);
      setWrongNetwork(false);
      try {
        localStorage.setItem("mierkhat.connected", "freighter");
      } catch {}
      setWalletPicker(false);
    } catch (error) {
      if (generation === connectionGeneration.current) setWalletError(error);
    } finally {
      clearTimeout(timer);
      if (generation === connectionGeneration.current) setConnecting(false);
    }
  }
  function disconnect() {
    setIdentity(undefined);
    setWrongNetwork(false);
    try {
      localStorage.removeItem("mierkhat.connected");
    } catch {}
  }
  async function recheckNetwork() {
    if (!bundle) return;
    try {
      const i = await wallet.identity();
      if (i.networkPassphrase === bundle.networkPassphrase) {
        setIdentity(i);
        setWrongNetwork(false);
      }
    } catch {}
  }
  useEffect(() => {
    setChunkFailed(false);
  }, [path]);
  useEffect(() => {
    document.title = chunkFailed
      ? t("title.chunk_failed")
      : t(
          path === "/withdrawals"
            ? "title.withdrawals"
            : path === "/migrate"
              ? "title.migrate"
              : path === "/alerts"
                ? "title.alerts"
                : path === "/app"
                  ? "title.workspace"
                  : path.startsWith("/review/")
                    ? "title.review"
                    : path.startsWith("/receipt/")
                      ? "title.receipt"
                      : path === "/activity"
                        ? "title.activity"
                        : path === "/help"
                          ? "title.help"
                          : path === "/contracts"
                            ? "title.contracts"
                            : path === "/"
                              ? "title.home"
                              : "title.not_found",
        );
    document
      .querySelector('meta[property="og:title"]')
      ?.setAttribute("content", document.title);
  }, [path, chunkFailed]);
  let content;
  if (!bundle)
    content = (
      <main id="main" className="wrap standard-page">
        <h1>{t("app.no_deployment")}</h1>
      </main>
    );
  else if (path === "/withdrawals")
    content = <WithdrawalTools connectedOwner={identity?.address} />;
  else if (path === "/migrate")
    content = <Migration identity={identity} connect={connect} />;
  else if (path === "/alerts") content = <Alerts />;
  else if (path === "/")
    content = (
      <Home
        bundle={bundle}
        network={network}
        error={networkError}
        refresh={() => void refresh()}
      />
    );
  else if (path === "/app")
    content = (
      <PositionsWorkspace
        key={(identity?.address ?? "") + (identity?.networkPassphrase ?? "")}
        bundle={bundle}
        identity={
          identity?.networkPassphrase === bundle.networkPassphrase
            ? identity
            : undefined
        }
        connect={connect}
        disconnect={disconnect}
      />
    );
  else if (path === "/activity") content = <Activity />;
  else if (path.startsWith("/receipt/"))
    content = (
      <ReceiptPage bundle={bundle} hash={path.slice("/receipt/".length)} />
    );
  else if (path === "/contracts") {
    const epoch = new URLSearchParams(location.search).get("epoch");
    const selected = epoch
      ? knownDeployments.find(
          (b) => b.epoch === epoch && b.environment === "testnet",
        )
      : bundle;
    content = selected ? (
      <Contracts bundle={selected} />
    ) : (
      <main id="main" className="wrap standard-page">
        <h1>{t("route.unsupported")}</h1>
      </main>
    );
  } else if (path === "/help") content = <Help />;
  else if (path.startsWith("/review/"))
    content = (
      <SharedReview
        key={(identity?.address ?? "") + (identity?.networkPassphrase ?? "")}
        id={path.slice(8)}
        identity={identity}
        connect={connect}
      />
    );
  else content = <UnknownRoute />;
  return (
    <>
      <Header currentPath={path} />
      {walletPicker && (
        <WalletDialog
          connecting={connecting}
          error={walletError}
          onSelect={selectFreighter}
          onClose={closeWalletPicker}
        />
      )}
      {wrongNetwork && bundle && (
        <WrongNetworkNotice
          required={t("network.testnet")}
          onRecheck={() => void recheckNetwork()}
        />
      )}
      <Suspense fallback={<main id="main" className="wrap standard-page"><Busy /></main>}>
        <ChunkLoadContext.Provider value={reportChunkFailure}>
          {content}
        </ChunkLoadContext.Provider>
      </Suspense>
      <Footer />
    </>
  );
}
function SharedReview({
  id,
  identity,
  connect,
}: {
  id: string;
  identity?: WalletIdentity;
  connect: () => Promise<void>;
}) {
  const controller = useRef(new ExitController());
  useEffect(
    () => () => controller.current.invalidate(),
    [id, identity?.address, identity?.networkPassphrase],
  );
  const [review, setReview] = useState<Review>(),
    [error, setError] = useState<unknown>(),
    [confirmed, setConfirmed] = useState(false),
    [signing, setSigning] = useState(false),
    [unsent, setUnsent] = useState<{
      attempt: SignedAttempt;
      saved: boolean;
    }>();
  useEffect(() => {
    let active = true;
    void api
      .review(id)
      .then((r) => {
        if (active) setReview(r);
      })
      .catch((e) => {
        if (active) setError(e);
      });
    return () => {
      active = false;
    };
  }, [id]);
  const bundle = knownDeployments
    .filter((b) => b.enabled)
    .find(
      (b) =>
        b.epoch === review?.draft.epoch && b.profileHash === review.profileHash,
    );
  const ReviewComponent = bundle?.migration
    ? MigrationReviewPanel
    : ReviewPanel;
  async function sign() {
    if (!review || !bundle || signing) return;
    setSigning(true);
    try {
      if (
        !identity ||
        identity.networkPassphrase !== bundle.networkPassphrase ||
        (bundle.migration &&
          !isCurrentMigrationReview(review, bundle, identity.address))
      ) {
        setReview(undefined);
        setConfirmed(false);
        throw new MierkhatError("ReviewContext", "review.context_changed");
      }
      const c = controller.current;
      c.setDraft(review.draft);
      verifyReview(
        review,
        review.draft,
        bundle,
        await reviewLedger(reader, review.draft.intent.owner),
      );
      const a = await c.signExit(
        review,
        bundle,
        wallet,
        () => reviewLedger(reader, review.draft.intent.owner),
        () => loadDeployment(bundle, reader, review.draft.intent.owner),
      );
      if (a) {
        const record: RecoveryRecord = {
          environment: "testnet",
          epoch: bundle.epoch,
          hash: a.txHash,
          intentHash: review.intentHash,
          kind: "exit",
          owner: review.draft.intent.owner,
          createdAt: new Date().toISOString(),
        };
        let saved = false;
        try {
          saved = rememberPending(record, localStorage);
        } catch {}
        if (!saved) {
          setUnsent({ attempt: a, saved: false });
          return;
        }
        try {
          await api.submit(a);
          location.assign("/receipt/" + a.txHash);
        } catch {
          setUnsent({ attempt: a, saved: true });
        }
      }
    } catch (e) {
      setError(e);
    } finally {
      setSigning(false);
    }
  }
  return (
    <main id="main" className="wrap standard-page shared-review">
      <PageHeading
        title={t(
          bundle?.migration ? "migration.shared_heading" : "review.shared",
        )}
        intro={t("review.share_note")}
      />
      <ErrorNotice error={error} />
      {!review && !error && <Busy />}
      {unsent && (
        <SubmissionRecovery
          hash={unsent.attempt.txHash}
          saved={unsent.saved}
          retry={async () => {
            await api.submit(unsent.attempt);
            location.assign("/receipt/" + unsent.attempt.txHash);
          }}
        />
      )}
      {!unsent &&
        review &&
        bundle &&
        (identity?.address === review.draft.intent.owner ? (
          <ReviewComponent
            review={review}
            bundle={bundle}
            onEdit={() =>
              location.assign(
                bundle.migration
                  ? "/migrate?epoch=" + encodeURIComponent(bundle.epoch)
                  : "/app",
              )
            }
            onSign={() => void sign()}
            signing={signing}
            confirmed={confirmed}
            onConfirm={() => setConfirmed(!confirmed)}
          />
        ) : (
          <>
            <p>{t("app.review_other_owner")}</p>
            <button className="button" onClick={() => void connect()}>
              {t("wallet.connect")}
            </button>
          </>
        ))}
    </main>
  );
}
