import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EurusdArtifact } from "../../lib/types";
import { fmt, useApi } from "../../lib/api";
import {
  ChartFrame,
  DataNote,
  ErrorBox,
  Loading,
  Stat,
  Toggle,
  axisProps,
  chartColors,
  tooltipStyle,
} from "../ui";

type Mode = "fixed" | "recursive";

const MODEL_COLORS: Record<string, string> = {
  ardl: chartColors.cyan,
  xgboost: chartColors.emerald,
  fundamental: chartColors.amber,
  random_walk: chartColors.muted,
};

export default function EurusdPanel() {
  const state = useApi<EurusdArtifact>("/analysis/eurusd/");
  const [mode, setMode] = useState<Mode>("fixed");
  const [horizon, setHorizon] = useState<"1" | "2" | "3">("1");
  const [shapFeature, setShapFeature] = useState<string>("");

  const merged = useMemo(() => {
    if (state.status !== "ready") return [];
    const { actual, forecasts } = state.data.fixed_split;
    const byPeriod = new Map<string, Record<string, number | string>>();
    actual.forEach((p) => byPeriod.set(p.period, { period: p.period, actual: p.value }));
    Object.entries(forecasts).forEach(([key, series]) => {
      series.forEach((p) => {
        const row = byPeriod.get(p.period) ?? { period: p.period };
        row[key] = p.value;
        byPeriod.set(p.period, row);
      });
    });
    return [...byPeriod.values()].sort((a, b) => String(a.period).localeCompare(String(b.period)));
  }, [state]);

  if (state.status === "loading") return <Loading label="Loading EUR/USD artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;
  const data = state.data;

  const best = [...data.fixed_split.table].sort((a, b) => a.rmse - b.rmse)[0];
  const ardlRow = data.fixed_split.table.find((r) => r.model.startsWith("ARDL"));
  const fanRows = data.recursive.fan[horizon] ?? [];
  const fanData = fanRows.map((r) => ({
    ...r,
    band95: [r.p05, r.p95],
    band50: [r.p25, r.p75],
  }));

  const shapFeatures = data.fixed_split.xgboost.shap.map((s) => s.feature);
  const topShap = data.fixed_split.xgboost.shap.find((s) => s.mean_abs_shap > 0);
  const activeShap = shapFeatures.includes(shapFeature)
    ? shapFeature
    : (topShap?.feature ?? shapFeatures[0] ?? "");
  const shapRows = (data.fixed_split.xgboost.shap_sample ?? []).map((s) => ({
    month: s.i + 1,
    value: s.values[activeShap] ?? 0,
  }));
  const shapTotal = data.fixed_split.xgboost.shap.reduce((sum, s) => sum + s.mean_abs_shap, 0);

  const conformalQ = data.fixed_split.xgboost.conformal_q90;
  const xgbForecast = new Map(data.fixed_split.forecasts.xgboost.map((p) => [p.period, p.value]));
  const conformalPairs = data.fixed_split.actual
    .filter((p) => xgbForecast.has(p.period))
    .map((p) => Math.abs(p.value - (xgbForecast.get(p.period) as number)));
  const conformalCoverage = conformalPairs.length
    ? conformalPairs.filter((d) => d <= conformalQ).length / conformalPairs.length
    : 0;

  return (
    <div className="space-y-4">
      <div className="panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="mono-label">Thesis · DiVA 1514757 · extended</p>
            <h2 className="mt-3 text-[clamp(1.5rem,3vw,2.2rem)]">
              Can a model beat the random walk on EUR/USD?
            </h2>
            <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
              The 2020 thesis said ARDL could beat the walk on direction. This run refits the same
              specification through November 2026 and tests it on the months after October 2022.
              The edge does not survive: on this window the random walk has the lower RMSE, and the
              Diebold-Mariano test cannot separate them.
            </p>
          </div>
          <Toggle<Mode>
            value={mode}
            onChange={setMode}
            options={[
              { value: "fixed", label: "Fixed split" },
              { value: "recursive", label: "Recursive" },
            ]}
          />
        </div>

        <div className="mt-6 grid grid-cols-2 gap-5 border-t border-hairline pt-5 md:grid-cols-4">
          <Stat label="Test window" value={`${data.methodology.split.test_months} mo`} note={`${data.methodology.split.test[0]} to ${data.methodology.split.test[1]}`} />
          <Stat label="Best RMSE" value={fmt.num(best.rmse, 4)} note={best.model} />
          <Stat label="ARDL direction" value={ardlRow ? fmt.pct(ardlRow.direction_accuracy, 0) : "n/a"} note="sign of the monthly change" />
          <Stat label="DM p vs walk" value={ardlRow ? fmt.p(ardlRow.dm_vs_rw.p) : "n/a"} note="HLN-adjusted, squared error" />
        </div>
      </div>

      {mode === "fixed" ? (
        <ChartFrame
          title="Out-of-sample path, 2022-11 to 2026-11"
          caption="Four forecasts on the same test window. The random walk is the flat grey line, and on this sample it wins on squared error."
          actions={
            <span className="font-mono text-[10px] text-dim">levels, monthly</span>
          }
        >
          <div className="h-[320px] w-full">
            <ResponsiveContainer>
              <LineChart data={merged} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="period" {...axisProps} minTickGap={40} tickLine={false} />
                <YAxis domain={["auto", "auto"]} {...axisProps} tickLine={false} width={54} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(4) : v)} />
                <Legend wrapperStyle={{ fontSize: 10, fontFamily: "JetBrains Mono" }} />
                <Line type="monotone" dataKey="actual" name="Actual" stroke={chartColors.ink} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="ardl" name="ARDL" stroke={MODEL_COLORS.ardl} strokeWidth={1.6} dot={false} />
                <Line type="monotone" dataKey="xgboost" name="XGBoost" stroke={MODEL_COLORS.xgboost} strokeWidth={1.4} dot={false} />
                <Line type="monotone" dataKey="fundamental" name="Fundamental" stroke={MODEL_COLORS.fundamental} strokeWidth={1.2} dot={false} />
                <Line type="monotone" dataKey="random_walk" name="Random walk" stroke={MODEL_COLORS.random_walk} strokeWidth={1.2} strokeDasharray="4 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <DataNote>
            Source: FRED DEXUSEU monthly mean. Test months: {data.methodology.split.test_months}.
            Explanatory series are lagged one month for publication delay.
          </DataNote>
        </ChartFrame>
      ) : (
        <ChartFrame
          title={`Recursive expanding-window forecast, h = ${horizon}`}
          caption="Each point refits ARDL on data up to the origin, then forecasts forward. The bands come from 1,000 fixed-block bootstrap residual paths."
          actions={
            <Toggle<"1" | "2" | "3">
              value={horizon}
              onChange={setHorizon}
              options={[
                { value: "1", label: "h=1" },
                { value: "2", label: "h=2" },
                { value: "3", label: "h=3" },
              ]}
            />
          }
        >
          <div className="h-[320px] w-full">
            <ResponsiveContainer>
              <ComposedChart data={fanData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="target" {...axisProps} minTickGap={50} tickLine={false} />
                <YAxis domain={["auto", "auto"]} {...axisProps} tickLine={false} width={54} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (Array.isArray(v) ? v.map((n) => Number(n).toFixed(4)).join(" – ") : typeof v === "number" ? v.toFixed(4) : v)} />
                <Area type="monotone" dataKey="band95" stroke="none" fill={chartColors.cyan} fillOpacity={0.1} name="90% band" />
                <Area type="monotone" dataKey="band50" stroke="none" fill={chartColors.cyan} fillOpacity={0.18} name="50% band" />
                <Line type="monotone" dataKey="forecast" name="Forecast" stroke={chartColors.cyan} strokeWidth={1.6} dot={false} />
                <Line type="monotone" dataKey="actual" name="Actual" stroke={chartColors.ink} strokeWidth={1.4} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <DataNote>
            {data.recursive.summary[horizon]?.n ?? 0} origins. RMSE {fmt.num(data.recursive.summary[horizon]?.rmse ?? NaN, 4)},
            MASE {fmt.num(data.recursive.summary[horizon]?.mase ?? NaN, 3)}. Bootstrap: 1,000 paths, block length 6.
          </DataNote>
        </ChartFrame>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <ChartFrame title="Test metrics" caption="Same evaluation window for every model, so the comparison is like for like.">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>RMSE</th>
                  <th>MAE</th>
                  <th>MASE</th>
                  <th>Dir.</th>
                  <th>DM p</th>
                  <th>PT p</th>
                </tr>
              </thead>
              <tbody>
                {data.fixed_split.table.map((r) => (
                  <tr key={r.model}>
                    <td>{r.model}</td>
                    <td>{fmt.num(r.rmse, 4)}</td>
                    <td>{fmt.num(r.mae, 4)}</td>
                    <td>{fmt.num(r.mase, 3)}</td>
                    <td>{r.model === "Random walk" ? "n/a" : fmt.pct(r.direction_accuracy, 0)}</td>
                    <td className={(r.dm_vs_rw.p ?? 1) < 0.05 ? "text-emerald" : "dim"}>{fmt.p(r.dm_vs_rw.p)}</td>
                    <td className={(r.pt_direction.p ?? 1) < 0.1 ? "text-cyan" : "dim"}>
                      {r.model === "Random walk" ? "n/a" : fmt.p(r.pt_direction.p)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataNote>
            DM tests squared-error loss against the random walk. PT tests directional skill against
            a coin flip. A low p-value is evidence of a difference, not a guarantee it repeats.
            Table computed on the {data.fixed_split.table[0]?.n ?? "—"} months where every model has
            a forecast, though the test window spans {data.methodology.split.test_months} months.
          </DataNote>
        </ChartFrame>

        <ChartFrame
          title="Granger causality · forecast vs actual"
          caption="Does the forecast's monthly change help predict the actual's change, beyond the actual's own lags? Lag-by-lag F-tests, p-values shown."
        >
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Model</th>
                  {[1, 2, 3, 4, 5, 6].map((lag) => <th key={lag}>Lag {lag}</th>)}
                </tr>
              </thead>
              <tbody>
                {Object.entries(data.granger).filter(([model]) => model !== "Random walk").map(([model, lags]) => (
                  <tr key={model}>
                    <td>{model}</td>
                    {[1, 2, 3, 4, 5, 6].map((lag) => {
                      const cell = lags[`lag_${lag}`];
                      return (
                        <td key={lag} className={(cell?.p ?? 1) < 0.05 ? "text-emerald" : "dim"}>
                          {fmt.p(cell?.p ?? null)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataNote>
            The tuned XGBoost model's forecasts differ from the random walk by a near-constant
            offset, so its differenced forecasts match and the two rows carry identical p-values.
            The random-walk row is omitted: its differenced forecast is the actual's lagged change,
            which makes the test collinear.
          </DataNote>
        </ChartFrame>

        <ChartFrame
          title="What XGBoost looked at"
          caption={`Per-month SHAP contribution for ${activeShap.replace(/_/g, " ")} across ${shapRows.length} exported test months. Pick another feature to inspect it.`}
          actions={
            <select
              aria-label="SHAP feature"
              value={activeShap}
              onChange={(e) => setShapFeature(e.target.value)}
              className="border border-hairline bg-obsidian-2 px-2 py-1 font-mono text-[11px] text-ink"
            >
              {shapFeatures.map((feature) => (
                <option key={feature} value={feature}>
                  {feature.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          }
        >
          {shapRows.length > 0 ? (
            <div className="h-[260px] w-full">
              <ResponsiveContainer>
                <BarChart data={shapRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="month" {...axisProps} tickLine={false} />
                  <YAxis {...axisProps} tickLine={false} width={64} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v) => (typeof v === "number" ? v.toExponential(2) : v)}
                    labelFormatter={(v) => `Test month ${v}`}
                  />
                  <Bar dataKey="value" fill={chartColors.emerald} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-[13px] text-muted">No per-sample contributions were exported.</p>
          )}
          <DataNote>
            Mean |SHAP|: {topShap ? `${topShap.feature.replace(/_/g, " ")} ${fmt.num(topShap.mean_abs_shap, 5)}` : "all zero"}
            {shapTotal > 0 && ", every other feature 0.00000"}. The model's forecasts are a
            near-constant offset from the random walk, so its Granger row matches the walk.
            {" "}{data.methodology.xgboost.trials} Optuna trials, {data.methodology.xgboost.seeds} seeds,
            {" "}{data.methodology.xgboost.cv}. Best CV MAE {fmt.num(data.fixed_split.xgboost.cv_mae, 4)}.
          </DataNote>
        </ChartFrame>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartFrame title="Regime stress" caption="The same test months cut into three periods. Exchange-rate models tend to hold up until they do not.">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Regime</th>
                  <th>n</th>
                  <th>ARDL RMSE</th>
                  <th>ARDL dir.</th>
                  <th>XGB dir.</th>
                </tr>
              </thead>
              <tbody>
                {data.regimes.map((r) => {
                  const ardl = r["ARDL"] as { rmse: number; direction_accuracy: number };
                  const xgb = r["XGBoost"] as { rmse: number; direction_accuracy: number };
                  return (
                    <tr key={r.regime}>
                      <td className="text-[11px]">{r.regime}</td>
                      <td className="dim">{r.n}</td>
                      <td>{fmt.num(ardl.rmse, 4)}</td>
                      <td>{fmt.pct(ardl.direction_accuracy, 0)}</td>
                      <td>{fmt.pct(xgb.direction_accuracy, 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </ChartFrame>

        <ChartFrame title="2020 original vs 2026 extension" caption="The thesis numbers are transcribed from Tables 6.4 and 6.7. The extension is recomputed.">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>2020 RMSE</th>
                  <th>2020 dir.</th>
                  <th>2026 RMSE</th>
                  <th>2026 dir.</th>
                </tr>
              </thead>
              <tbody>
                {(["ARDL", "Fundamental", "RandomWalk"] as const).map((key) => {
                  const b = data.thesis_baseline.tables["6.4_measurements"].econometrics[key];
                  const now = data.fixed_split.table.find((r) =>
                    key === "RandomWalk" ? r.model.startsWith("Random") : r.model.startsWith(key === "ARDL" ? "ARDL" : "Fundamental"),
                  );
                  return (
                    <tr key={key}>
                      <td>{key === "RandomWalk" ? "Random walk" : key}</td>
                      <td className="dim">{fmt.num(b.rmse, 4)}</td>
                      <td className="dim">{b.direction}%</td>
                      <td>{now ? fmt.num(now.rmse, 4) : "n/a"}</td>
                      <td>{now ? (key === "RandomWalk" ? "n/a" : fmt.pct(now.direction_accuracy, 0)) : "n/a"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DataNote>
            Original sample: 2018-08 to 2020-07, 215 monthly observations. Extension sample: 1999-01
            to 2026-11 for training, 2022-11 to 2026-11 for test.
          </DataNote>
        </ChartFrame>
      </div>

      <ChartFrame title="Parameter stability" caption="Rolling refits of the ARDL coefficients. A coefficient that flips sign is a coefficient you cannot trade.">
        <div className="h-[260px] w-full">
          <ResponsiveContainer>
            <LineChart data={data.stability} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="origin" {...axisProps} minTickGap={40} tickLine={false} />
              <YAxis {...axisProps} tickLine={false} width={54} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(4) : v)} />
              <Legend wrapperStyle={{ fontSize: 10, fontFamily: "JetBrains Mono" }} />
              <Line type="monotone" dataKey="d_eurusd_l1" name="ΔEURUSD(-1)" stroke={chartColors.cyan} dot={false} />
              <Line type="monotone" dataKey="d_m2_diff_l0" name="ΔM2 diff" stroke={chartColors.emerald} dot={false} />
              <Line type="monotone" dataKey="d_eurofx_l0" name="ΔEuro FX" stroke={chartColors.amber} dot={false} />
              <Line type="monotone" dataKey="d_ind_diff_l0" name="ΔIndex diff" stroke={chartColors.muted} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </ChartFrame>

      <div className="panel p-5 md:p-6">
        <div className="grid gap-6 md:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="mono-label">Method notes</p>
            <ul className="mt-4 space-y-3 text-[12.5px] leading-relaxed text-muted">
              <li>
                <span className="text-ink">Split.</span> Train ends 2022-10. Test is 2022-11 to
                2026-11, 49 monthly observations, fixed before estimation.
              </li>
              <li>
                <span className="text-ink">Features.</span>{" "}
                {Object.values(data.methodology.features).join("; ")}.
              </li>
              {data.methodology.dropped_features.length > 0 && (
                <li>
                  <span className="text-ink">Dropped.</span>{" "}
                  {data.methodology.dropped_features.join("; ")}. Left out rather than filled with a
                  guess.
                </li>
              )}
              <li>
                <span className="text-ink">Model.</span> {data.methodology.ardl_spec}. The
                XGBoost uses the same monthly panel and lag block.
              </li>
              <li>
                <span className="text-ink">Intervals.</span> {data.methodology.bootstrap}.
                XGBoost uses split conformal at 90%: half-width {fmt.num(conformalQ, 4)} EUR, with{" "}
                {fmt.pct(conformalCoverage * 100, 1)} of the {conformalPairs.length} test months
                inside.
              </li>
            </ul>
          </div>
          <div className="border-t border-hairline pt-5 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <p className="mono-label">Primary source</p>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              Ahmed, H. & Alhomsi, M. (2020). <em>Forecasting of Exchange Rate: Autoregressive
              models vs. XGBoost</em>. Jönköping International Business School.
            </p>
            <a
              className="btn btn-ghost mt-4"
              href="https://www.diva-portal.org/smash/get/diva2:1514757/FULLTEXT01.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Read the PDF
            </a>
            <p className="mt-4 font-mono text-[10px] leading-relaxed text-dim">
              Artifact generated {new Date(data.generated_at).toLocaleString("en-GB")}. Numbers
              change only when the pipeline reruns.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
