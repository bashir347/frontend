import { useEffect, useRef, useState } from "react";
import {
  MierkhatError,
  accountSchema,
  formatAmount,
  type DeploymentBundle,
} from "@mierkhat/sdk";
import { bundles, knownDeployments, request } from "../api.js";
import { t } from "../copy.js";
import { Busy, ErrorNotice, PageHeading } from "../components/Shared.js";
import { WithdrawalReadiness } from "../components/WithdrawalReadiness.js";
import { validateAmount } from "../validation.js";
import {
  readWatchAccess,
  removeWatchAccess,
  readWatch,
  type WatchAccess,
  type WatchState,
} from "../components/Watches.js";
type NotificationState = "unsupported" | "default" | "denied" | "granted";
function browserNotificationState(): NotificationState {
  if (typeof Notification === "undefined") return "unsupported";
  const state = Notification.permission;
  return state === "granted" || state === "denied" ? state : "default";
}
export function WithdrawalTools({
  connectedOwner,
}: {
  connectedOwner?: string;
}) {
  const [address, setAddress] = useState(connectedOwner ?? ""),
    [owner, setOwner] = useState(""),
    [epoch, setEpoch] = useState(bundles[0]!.epoch),
    [error, setError] = useState<unknown>(),
    [targetText, setTargetText] = useState("");
  const bundle = bundles.find((b) => b.epoch === epoch)!;
  const settlement = bundle.tokens.find(
    (token) => token.address === bundle.profile.settlement,
  )!;
  const target = targetText.trim()
    ? validateAmount(targetText, settlement.decimals)
    : {};
  return (
    <main id="main" className="wrap standard-page tools-page">
      <PageHeading
        title={t("readiness.heading")}
        intro={t("readiness.intro")}
      />
      <form
        className="tool-panel"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = accountSchema.safeParse(address.trim());
          if (parsed.success) {
            setError(undefined);
            setOwner(parsed.data);
          } else setError(new MierkhatError("Address", "input.address"));
        }}
      >
        <label>
          {t("readiness.address")}
          <input
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setOwner("");
              setError(undefined);
            }}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? "address-error" : undefined}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label>
          {t("readiness.route")}
          <select value={epoch} onChange={(e) => setEpoch(e.target.value)}>
            {bundles.map((b) => (
              <option key={b.epoch} value={b.epoch}>
                {b.vaultName} ·{" "}
                {
                  b.tokens.find((t) => t.address === b.profile.settlement)!
                    .symbol
                }
              </option>
            ))}
          </select>
        </label>
        <p className="fine-print">{t("readiness.privacy")}</p>
        <label>
          {t("target.field")}
          <input
            value={targetText}
            onChange={(e) => setTargetText(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!target.issue || undefined}
            aria-describedby={target.issue ? "target-error" : "target-hint"}
          />
        </label>
        <p id="target-hint" className="fine-print">
          {t("target.field_hint")}
        </p>
        {target.issue && (
          <p id="target-error" className="field-error" role="alert">
            {t(target.issue)}
          </p>
        )}
        <button className="button" type="submit">
          {t("readiness.check")}
        </button>
        {!!error && <p id="address-error" className="field-error" role="alert">{t("input.address")}</p>}
      </form>
      {owner && (
        <WithdrawalReadiness
          key={owner + epoch}
          owner={owner}
          bundle={bundle}
          targetRaw={target.raw}
          autoCheck
        />
      )}
    </main>
  );
}
function outcomeCopy(observation: WatchState["watch"]["observation"]): string {
  switch (observation?.state) {
    case "met": return t("watch.met");
    case "unmet": return t("watch.unmet");
    case "unknown": return t("watch.unknown");
    default: return t("watch.pending");
  }
}
function WatchDetails({
  state,
  bundle,
  migration,
}: {
  state?: WatchState;
  bundle?: DeploymentBundle;
  migration: boolean;
}) {
  if (!state)
    return <p className="fine-print">{t("watch.details_unavailable")}</p>;
  const settlement = bundle?.tokens.find(
      (token) => token.address === bundle.profile.settlement,
    ),
    shareDecimals = bundle?.shareDecimals,
    thresholdDecimals = migration
      ? bundle?.migration?.destinationShareDecimals
      : settlement?.decimals,
    thresholdUnit = migration ? t("app.shares_unit") : settlement?.symbol,
    observation = state.watch.observation;
  return (
    <>
      <dl className="review-facts">
        <div>
          <dt>{t("watch.vault")}</dt>
          <dd>{bundle?.vaultName ?? t("watch.value_unknown")}</dd>
        </div>
        <div>
          <dt>{t("watch.route")}</dt>
          <dd>{t(migration ? "watch.migration" : "watch.exit")}</dd>
        </div>
        <div>
          <dt>{t("watch.shares")}</dt>
          <dd>
            {shareDecimals !== undefined
              ? `${formatAmount(state.watch.shares_raw, shareDecimals)} ${t("app.shares_unit")}`
              : t("watch.value_unknown")}
          </dd>
        </div>
        <div>
          <dt>{t("watch.threshold")}</dt>
          <dd>
            {thresholdDecimals !== undefined
              ? [formatAmount(state.watch.minimum_raw, thresholdDecimals), thresholdUnit]
                  .filter(Boolean).join(" ")
              : t("watch.value_unknown")}
          </dd>
        </div>
        <div>
          <dt>{t("watch.movement")}</dt>
          <dd>{t("withdrawal.preset", { percent: String(state.watch.movement_bps / 100) })}</dd>
        </div>
        <div>
          <dt>{t("watch.outcome")}</dt>
          <dd>{outcomeCopy(observation)}</dd>
        </div>
      </dl>
      {observation && (
        <p className="fine-print">
          {t("watch.checked", { date: new Date(observation.checkedAt).toLocaleString() })}
        </p>
      )}
      {observation?.ledger !== undefined && (
        <p className="fine-print">
          {t("watch.ledger", { ledger: observation.ledger })}
        </p>
      )}
      <p className="fine-print">{t("watch.read_only")}</p>
    </>
  );
}
type AlertStatus = "met" | "unmet" | "unknown" | "pending" | "unavailable";
type AlertStatusFilter = "all" | AlertStatus;
type AlertSort = "recent" | "oldest";
type AlertRow = { access: WatchAccess; state?: WatchState; error?: unknown };
function alertStatus(row: AlertRow): AlertStatus {
  if (!row.state) return "unavailable";
  return row.state.watch.observation?.state ?? "pending";
}
function alertCheckedAt(row: AlertRow): number | undefined {
  const checkedAt = row.state?.watch.observation?.checkedAt;
  if (!checkedAt) return undefined;
  const value = Date.parse(checkedAt);
  return Number.isFinite(value) ? value : undefined;
}
export function Alerts() {
  const [rows, setRows] = useState<AlertRow[]>([]),
    [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(true),
    [statusFilter, setStatusFilter] = useState<AlertStatusFilter>("all"),
    [sortOrder, setSortOrder] = useState<AlertSort>("recent"),
    [permission, setPermission] = useState<NotificationState>(browserNotificationState),
    [notificationFailed, setNotificationFailed] = useState(false),
    [permissionBusy, setPermissionBusy] = useState(false),
    [actions, setActions] = useState<Set<string>>(new Set()),
    [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const notified = useRef(new Set<string>()), mounted = useRef(true),
    generation = useRef(0), readFlight = useRef(false), queuedRefresh = useRef(false), actionFlight = useRef(new Set<string>());
  async function refresh() {
    if (readFlight.current || actionFlight.current.size) return;
    readFlight.current = true;
    const state = browserNotificationState();
    if (mounted.current) {
      setPermission(state);
      if (state !== "granted") setNotificationFailed(false);
    }
    const g = ++generation.current;
    setBusy(true);
    try {
      const access = readWatchAccess();
      const loaded = await Promise.all(access.map(async a => {
        try { return { access: a, state: await readWatch(a) }; }
        catch (error) { return { access: a, error }; }
      }));
      if (!mounted.current || g !== generation.current) return;
      setRows(loaded); setError(undefined);
      if (state === "granted") {
        for (const r of loaded) for (const n of r.state?.notifications ?? []) {
          if (!n.seen_at && !notified.current.has(n.id)) {
            try { new Notification(t("watch.alert_title"), { tag: n.id }); notified.current.add(n.id); }
            catch { if (mounted.current && g === generation.current) setNotificationFailed(true); }
          }
        }
      }
    } catch (e) { if (mounted.current && g === generation.current) setError(e); }
    finally {
      readFlight.current = false;
      if (mounted.current && g === generation.current) setBusy(false);
      if (mounted.current && queuedRefresh.current && !actionFlight.current.size) { queuedRefresh.current = false; void refresh(); }
    }
  }
  useEffect(() => {
    mounted.current = true; void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    return () => { mounted.current = false; generation.current++; clearInterval(timer); };
  }, []);
  async function action(a: WatchAccess, op: string, body: unknown = {}) {
    if (actionFlight.current.has(a.id)) return;
    actionFlight.current.add(a.id); generation.current++;
    setActions(new Set(actionFlight.current)); setError(undefined);
    let completed = false;
    try {
      try { await request("/watches/" + a.id + "/" + op, body, { "X-Watch-Key": a.key }); }
      catch (e) { if (!(op === "remove" && e instanceof MierkhatError && e.code === "NotFound")) throw e; }
      if (op === "remove") await removeWatchAccess(a.id);
      completed = true;
    } catch (e) { if (mounted.current) setError(e); }
    finally {
      actionFlight.current.delete(a.id);
      if (mounted.current) {
        setActions(new Set(actionFlight.current)); setBusy(false);
        setConfirmRemove(current => (current === a.id ? null : current));
        // Wait for any invalidated read before publishing a refreshed list.
        if (completed) {
          if (readFlight.current) queuedRefresh.current = true;
          else await refresh();
        }
      }
    }
  }
  async function enableNotifications() {
    if (permissionBusy || browserNotificationState() === "unsupported") return;
    setPermissionBusy(true);
    try {
      const result = await Notification.requestPermission();
      if (!mounted.current) return;
      setNotificationFailed(false);
      setPermission(result === "granted" ? "granted" : result === "denied" ? "denied" : "default");
    }
    catch { if (mounted.current) setNotificationFailed(true); }
    finally { if (mounted.current) setPermissionBusy(false); }
  }
  function review(row: WatchState["watch"]) {
    try {
      sessionStorage.setItem("mierkhat.watchReview", JSON.stringify(row));
    } catch {}
    location.assign(
      (row.kind === "migration" ? "/migrate" : "/app") +
        "?epoch=" +
        encodeURIComponent(row.epoch),
    );
  }
  function notice(): string {
    if (notificationFailed) return t("watch.notification_failed");
    switch (permission) {
      case "unsupported": return t("watch.notification_unsupported");
      case "denied": return t("watch.permission_denied");
      case "granted": return t("watch.notification_enabled");
      default: return t("watch.permission_note");
    }
  }
  function clearFilters() {
    setStatusFilter("all");
    setSortOrder("recent");
  }
  const visibleRows = rows
    .map((row, index) => ({
      row,
      index,
      status: alertStatus(row),
      checkedAt: alertCheckedAt(row),
    }))
    .filter(
      (entry) => statusFilter === "all" || entry.status === statusFilter,
    )
    .sort((a, b) => {
      if (a.checkedAt === undefined && b.checkedAt === undefined)
        return a.index - b.index;
      if (a.checkedAt === undefined) return 1;
      if (b.checkedAt === undefined) return -1;
      if (a.checkedAt !== b.checkedAt)
        return sortOrder === "recent"
          ? b.checkedAt - a.checkedAt
          : a.checkedAt - b.checkedAt;
      return a.index - b.index;
    })
    .map((entry) => entry.row);
  return (
    <main id="main" className="wrap standard-page tools-page">
      <PageHeading title={t("watch.heading")} intro={t("watch.intro")} />
      <p>{t("watch.note")}</p>
      <div className="tool-actions">
        <button
          className="button secondary small"
          disabled={busy || actions.size > 0}
          onClick={() => void refresh()}
        >
          {t("watch.refresh")}
        </button>
        {permission === "default" && (
          <button
            className="text-button"
            disabled={permissionBusy}
            onClick={() => void enableNotifications()}
          >
            {t("watch.permission")}
          </button>
        )}
      </div>
      <p className="fine-print">{notice()}</p>
      <ErrorNotice error={error} />
      {busy && !rows.length && <Busy label={t("watch.loading")} />}
      {!rows.length && !busy && !error && <div className="empty-state"><p>{t("watch.empty")}</p>
        <a className="button secondary" href="/withdrawals">{t("readiness.check")}</a></div>}
      {rows.length > 0 && (
        <>
          <div
            className="alert-filters vault-selectors"
            role="group"
            aria-label={t("watch.filters")}
          >
            <label>
              <span>{t("watch.filter_label")}</span>
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as AlertStatusFilter)
                }
              >
                <option value="all">{t("watch.filter_all")}</option>
                <option value="met">{t("watch.status_met")}</option>
                <option value="unmet">{t("watch.status_unmet")}</option>
                <option value="unknown">{t("watch.status_unknown")}</option>
                <option value="pending">{t("watch.status_pending")}</option>
                <option value="unavailable">
                  {t("watch.status_unavailable")}
                </option>
              </select>
            </label>
            <label>
              <span>{t("watch.sort_label")}</span>
              <select
                value={sortOrder}
                onChange={(event) =>
                  setSortOrder(event.target.value as AlertSort)
                }
              >
                <option value="recent">{t("watch.sort_recent")}</option>
                <option value="oldest">{t("watch.sort_oldest")}</option>
              </select>
            </label>
          </div>
          <p
            className="fine-print"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {t("watch.results", {
              shown: visibleRows.length,
              total: rows.length,
            })}
          </p>
        </>
      )}
      {rows.length > 0 && visibleRows.length === 0 && (
        <div className="empty-state">
          <p>{t("watch.no_results")}</p>
          <button className="button secondary" onClick={clearFilters}>
            {t("watch.clear_filters")}
          </button>
        </div>
      )}
      {visibleRows.map(({ access, state, error }) => {
        const b = knownDeployments.find((b) => b.epoch === state?.watch.epoch),
          m = state?.watch.kind === "migration",
          decimals = m
            ? b?.migration?.destinationShareDecimals
            : b?.tokens.find((t) => t.address === b.profile.settlement)
                ?.decimals;
        return (
          <section className="tool-panel watch-card" key={access.id} aria-busy={actions.has(access.id)}>
            {actions.has(access.id) && <Busy label={t("watch.updating")} />}
            <h2>{b ? b.vaultName : t("watch.load_failed")}</h2>
            <ErrorNotice error={error} />
            {!state && <h3>{t("watch.status_unavailable")}</h3>}
            {state && (
              <>
                <h3>{outcomeCopy(state.watch.observation)}</h3>
                <p>{t(m ? "watch.migration" : "watch.exit")}</p>
                <p>
                  {t("watch.threshold")}:{" "}
                  {decimals !== undefined
                    ? formatAmount(state.watch.minimum_raw, decimals)
                    : t("watch.value_unknown")}{" "}
                  {m
                    ? t("app.shares_unit")
                    : b?.tokens.find(
                        (token) => token.address === b.profile.settlement,
                      )?.symbol}
                </p>
                <p className="fine-print">
                  {t("watch.expires", {
                    date: new Date(state.watch.expires_at).toLocaleString(),
                  })}
                </p>
                <button
                  className="button small"
                  disabled={actions.has(access.id)}
                  onClick={() => review(state.watch)}
                >
                  {t("watch.open")}
                </button>
                <button
                  className="text-button"
                  disabled={actions.has(access.id)}
                  onClick={() => void action(access, "rearm")}
                >
                  {t("watch.rearm")}
                </button>
                <h3>{t("watch.notifications")}</h3>
                {state.notifications.map((n) => (
                  <div className="watch-update" key={n.id}>
                    <p>
                      {t("watch.met")} {new Date(n.created_at).toLocaleString()}
                    </p>
                    <p className="fine-print">
                      {t("watch.checked", {
                        date: new Date(n.observation.checkedAt).toLocaleString(),
                      })}
                      {typeof n.observation.ledger === "number" && (
                        <> · {t("readiness.checked", { ledger: n.observation.ledger })}</>
                      )}
                    </p>
                    {!n.seen_at && (
                      <button
                        className="text-button"
                        disabled={actions.has(access.id)}
                        onClick={() =>
                          void action(access, "seen", { notification: n.id })
                        }
                      >
                        {t("watch.seen")}
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
            <details className="review-details watch-details">
              <summary>{t("watch.details")}</summary>
              <WatchDetails state={state} bundle={b} migration={!!m} />
            </details>
            <button
              className="text-button"
              disabled={actions.has(access.id)}
              onClick={() => void action(access, "remove")}
            >
              {t("watch.remove")}
            </button>
          </section>
        );
      })}
    </main>
  );
}
