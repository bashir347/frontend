import { formatAmount, type WithdrawalReadiness } from "@mierkhat/sdk";
import { t } from "../copy.js";
import { compareTargetEstimate } from "../target-estimate.js";

export function TargetComparison({
  result,
  targetRaw,
  token,
  shareDecimals,
}: {
  result?: WithdrawalReadiness;
  targetRaw?: string;
  token: { symbol: string; decimals: number };
  shareDecimals: number;
}) {
  const comparison = compareTargetEstimate(result, targetRaw);
  if (comparison.state === "none") return null;
  const amount = (raw: string) =>
    formatAmount(raw, token.decimals) + " " + token.symbol;
  const verdict =
    comparison.state === "zero"
      ? t("target.zero")
      : comparison.state === "feasible"
        ? t("target.feasible")
        : comparison.state === "unavailable"
          ? t(
              comparison.reason === "setup"
                ? "target.setup"
                : "target.unavailable",
            )
          : t("target.infeasible");
  const known =
    comparison.state === "feasible" || comparison.state === "infeasible"
      ? comparison
      : undefined;
  return (
    <div
      className="target-comparison"
      data-state={comparison.state}
      aria-live="polite"
    >
      <h3>{t("target.heading")}</h3>
      <dl className="tool-facts">
        <div>
          <dt>{t("target.requested")}</dt>
          <dd>{amount(comparison.targetRaw)}</dd>
        </div>
        {known && (
          <>
            <div>
              <dt>{t("target.reaches")}</dt>
              <dd>{amount(known.estimateRaw)}</dd>
            </div>
            <div>
              <dt>
                {known.state === "feasible"
                  ? t("target.headroom")
                  : t("target.shortfall")}
              </dt>
              <dd>{amount(known.differenceRaw)}</dd>
            </div>
          </>
        )}
      </dl>
      <p className="target-verdict">{verdict}</p>
      {known && result?.testedSharesRaw && (
        <p className="fine-print">
          {t("target.estimate_note", {
            shares:
              formatAmount(result.testedSharesRaw, shareDecimals) +
              " " +
              t("app.shares_unit"),
          })}
        </p>
      )}
      {comparison.state !== "feasible" && (
        <>
          <p className="target-change-heading">{t("target.change_heading")}</p>
          <ul className="target-options">
            <li>{t("target.change_amount")}</li>
            <li>{t("target.change_route")}</li>
            <li>{t("target.change_alert")}</li>
          </ul>
        </>
      )}
      <p className="fine-print">{t("target.advisory")}</p>
    </div>
  );
}
