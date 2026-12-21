import { createContext, useContext, useEffect } from "react";
import { t } from "./copy.js";

/**
 * Reports that the code for the current route could not be fetched, so the
 * shell can title the tab for what actually happened instead of for the page
 * that never loaded.
 */
export const ChunkLoadContext = createContext<() => void>(() => {});

/**
 * Shown when a lazily loaded page module fails to arrive. This is not an
 * unknown address: the address is valid, the code for it is missing, so the
 * only recovery that fetches it again is a full reload of the current URL.
 */
export function UnavailableChunk() {
  const reportUnavailable = useContext(ChunkLoadContext);
  useEffect(() => {
    reportUnavailable();
  }, [reportUnavailable]);
  return (
    <main
      id="main"
      className="wrap standard-page route-recovery"
      role="alert"
      aria-labelledby="route-chunk-heading"
    >
      <h1 id="route-chunk-heading">{t("route.chunk_heading")}</h1>
      <p>{t("route.chunk_body")}</p>
      <div className="route-recovery-actions">
        <button
          className="button"
          type="button"
          onClick={() => location.reload()}
        >
          {t("route.chunk_reload")}
        </button>
        <a className="button secondary" href="/app">
          {t("route.chunk_workspace")}
        </a>
      </div>
      <p className="fine-print">{t("route.chunk_note")}</p>
    </main>
  );
}

/**
 * Shown for an address the application does not serve. The code is present and
 * nothing failed to download, so the recovery is to navigate to a known page
 * rather than to reload.
 */
export function UnknownRoute() {
  return (
    <main
      id="main"
      className="wrap standard-page route-recovery"
      aria-labelledby="route-unknown-heading"
    >
      <h1 id="route-unknown-heading">{t("route.unknown_heading")}</h1>
      <p>{t("app.not_found")}</p>
      <div className="route-recovery-actions">
        <a className="button" href="/app">
          {t("route.unknown_workspace")}
        </a>
        <a className="button secondary" href="/">
          {t("route.unknown_home")}
        </a>
      </div>
      <p className="fine-print">{t("route.unknown_note")}</p>
    </main>
  );
}
