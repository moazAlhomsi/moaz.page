import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BtcArtifact } from "../../lib/types";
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

type Overlay = "zero" | "xgb" | "rw" | "arima";

export default function BtcPanel() {
  const state = useApi<BtcArtifact>("/analysis/btc/");
  const [windowIndex, setWindowIndex] = useState(0);
  const [overlay, setOverlay] = useState<Overlay>("zero");

  const residuals = state.status === "ready" ? state.data.residuals : [];
  const histogram = useMemo(() => {
    if (!residuals.length) return [];
    const values = residuals.map((r) => r.resid);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const bins = 14;
    const width = (max - min) / bins || 1;
    const counts = Array.from({ length: bins }, (_, i) => ({
      count: 0,
      mid: min + (i + 0.5) * width,
    }));
    values.forEach((v) => {
      const idx = Math.min(bins - 1, Math.floor((v - min) / width));
      counts[idx].count += 1;
    });
    return counts;
  }, [residuals]);

  if (state.status === "loading") return <Loading label="Loading BTC artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;
  const data = state.data;
  const fan = data.fan[Math.min(windowIndex, data.fan.length - 1)];
  const fit = data.metrics.ttm_finetuned;

  const chartData = fan.dates.map((date, i) => ({
    date,
    actual: fan.actual[i],
    p50: fan.p50[i],
    band: [fan.p10[i], fan.p90[i]],
    zero: fan.zero_p50[i],
    xgb: fan.xgb[i],
    rw: fan.rw[i],
    arima: fan.arima[i],
  }));

  const overlayKey = overlay === "zero" ? "zero" : overlay;
  const overlayColor: Record<Overlay, string> = {
    zero: chartColors.amber,
    xgb: chartColors.emerald,
    rw: chartColors.muted,
    arima: "#A78BFA",
  };

  return (
    <div className="space-y-4">
      <div className="panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="mono-label">Granite TTM-R3 · zero-shot and fine-tuned</p>
            <h2 className="mt-3 text-[clamp(1.5rem,3vw,2.2rem)]">
              Probabilistic BTC/USD forecasts, 30 days at a time.
            </h2>
            <p className="mt-3 text-[13.5px] leading-relaxed text-muted">
              {data.methodology.walk_forward}. The model sees 512 days of close prices and returns
              nine quantiles. The fine-tuned weights were trained only on data before the first
              evaluation window.
            </p>
          </div>
          <span className="chip border-emerald/30 text-emerald">{data.methodology.disclaimer}</span>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-5 border-t border-hairline pt-5 md:grid-cols-4">
          <Stat label="Windows" value={String(data.fan.length)} note="non-overlapping, 30 days each" />
          <Stat label="MASE" value={fmt.num(fit.mase, 3)} note="fine-tuned, scaled by naive error" />
          <Stat label="CRPS" value={fmt.num(fit.crps ?? NaN, 2)} note="quantile approximation" />
          <Stat label="80% coverage" value={fmt.pct(fit.coverage_80 ?? NaN, 0)} note={`90% conformal: ${fmt.pct(fit.coverage_90_conformal ?? NaN, 0)}`} />
        </div>
      </div>

      <ChartFrame
        title={`Window ${windowIndex + 1} of ${data.fan.length} · ${fan.origin} to ${fan.end}`}
        caption="The band is the model's own P10–P90. The dashed line is the median forecast; the white line is what happened."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Toggle<Overlay>
              value={overlay}
              onChange={setOverlay}
              options={[
                { value: "zero", label: "Zero-shot" },
                { value: "xgb", label: "XGBoost" },
                { value: "arima", label: "ARIMA" },
                { value: "rw", label: "RW" },
              ]}
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="grid h-7 w-7 place-items-center rounded-md border border-hairline text-muted hover:text-ink"
                onClick={() => setWindowIndex((i) => Math.max(0, i - 1))}
                aria-label="Previous window"
              >
                ←
              </button>
              <button
                type="button"
                className="grid h-7 w-7 place-items-center rounded-md border border-hairline text-muted hover:text-ink"
                onClick={() => setWindowIndex((i) => Math.min(data.fan.length - 1, i + 1))}
                aria-label="Next window"
              >
                →
              </button>
            </div>
          </div>
        }
      >
        <div className="h-[330px] w-full">
          <ResponsiveContainer>
            <ComposedChart data={chartData} margin={{ top: 6, right: 8, left: 4, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="date" {...axisProps} minTickGap={40} tickLine={false} tickFormatter={(v: string) => v.slice(5)} />
              <YAxis domain={["auto", "auto"]} {...axisProps} tickLine={false} width={62} tickFormatter={(v: number) => fmt.compact(v)} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(v) =>
                  Array.isArray(v)
                    ? v.map((n) => `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`).join(" – ")
                    : typeof v === "number"
                      ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
                      : v
                }
              />
              <Legend wrapperStyle={{ fontSize: 10, fontFamily: "JetBrains Mono" }} />
              <Area type="monotone" dataKey="band" name="P10–P90" stroke="none" fill={chartColors.emerald} fillOpacity={0.14} />
              <Line type="monotone" dataKey="p50" name="TTM-R3 median" stroke={chartColors.emerald} strokeWidth={1.6} dot={false} />
              <Line type="monotone" dataKey="actual" name="Actual" stroke={chartColors.ink} strokeWidth={1.8} dot={false} />
              <Line type="monotone" dataKey={overlayKey} name={overlay === "zero" ? "Zero-shot median" : overlay.toUpperCase()} stroke={overlayColor[overlay]} strokeWidth={1.1} strokeDasharray="4 3" dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <DataNote>
          Fine-tuned model: {fmt.int(data.model_card.parameters)} parameters, context{" "}
          {data.model_card.context_length}, horizon {data.model_card.prediction_length},{" "}
          {data.model_card.dtype} on {data.model_card.gpu}.
        </DataNote>
      </ChartFrame>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <ChartFrame title="Walk-forward metrics" caption="Every model scored on the same 30-day windows and the same actual closes.">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>RMSE</th>
                  <th>MAE</th>
                  <th>MASE</th>
                  <th>MAPE</th>
                  <th>CRPS</th>
                  <th>P10 loss</th>
                  <th>P50 loss</th>
                  <th>P90 loss</th>
                  <th>80% cov.</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(data.metrics).map(([key, m]) => (
                  <tr key={key}>
                    <td>{m.label}</td>
                    <td>{fmt.int(m.rmse)}</td>
                    <td>{fmt.int(m.mae)}</td>
                    <td>{fmt.num(m.mase, 3)}</td>
                    <td>{fmt.pct(m.mape, 1)}</td>
                    <td className={m.crps ? "text-emerald" : "dim"}>{m.crps ? fmt.num(m.crps, 1) : "n/a"}</td>
                    <td className="dim">{m.pinball_10 !== undefined ? fmt.num(m.pinball_10, 1) : "n/a"}</td>
                    <td className="dim">{m.pinball_50 !== undefined ? fmt.num(m.pinball_50, 1) : "n/a"}</td>
                    <td className="dim">{m.pinball_90 !== undefined ? fmt.num(m.pinball_90, 1) : "n/a"}</td>
                    <td className={m.coverage_80 ? "text-cyan" : "dim"}>{m.coverage_80 ? fmt.pct(m.coverage_80, 0) : "n/a"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataNote>
            CRPS is approximated from the nine quantiles. Pinball loss is the quantile loss for
            P10/P50/P90; lower is better, and only the TTM rows export quantiles. Coverage counts
            the share of actual closes inside the P10–P90 band. A well-calibrated 80% band covers
            about 80%.
          </DataNote>
        </ChartFrame>

        <ChartFrame title="Calibration" caption="The model's nominal band against what actually happened.">
          <div className="space-y-5 py-2">
            {[
              { label: "P10–P90 band", nominal: 80, actual: fit.coverage_80 ?? 0, color: chartColors.cyan },
              { label: "Conformal 90%", nominal: 90, actual: fit.coverage_90_conformal ?? 0, color: chartColors.emerald },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex items-baseline justify-between text-[11px]">
                  <span className="text-muted">{row.label}</span>
                  <span className="font-mono text-ink">
                    {fmt.pct(row.actual, 0)}{" "}
                    <span className="text-dim">/ {row.nominal}% nominal</span>
                  </span>
                </div>
                <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-obsidian-3">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, row.actual)}%`, backgroundColor: row.color }}
                  />
                  <span
                    className="absolute top-0 h-full w-px bg-ink/60"
                    style={{ left: `${row.nominal}%` }}
                    aria-hidden
                  />
                </div>
              </div>
            ))}
            <p className="border-t border-hairline pt-4 text-[12px] leading-relaxed text-muted">
              A 90% band that covers 68% of outcomes is too narrow. The conformal step is fitted on
              the first 12 walk-forward windows and scored on the other 25, so the number above is
              held-out coverage, not calibration-set fit.
            </p>
          </div>
        </ChartFrame>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartFrame title="Residual distribution" caption="Actual minus median forecast, all windows. A fat right tail means the model underestimates rallies.">
          <div className="h-[220px] w-full">
            <ResponsiveContainer>
              <BarChart data={histogram} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="mid" {...axisProps} tickLine={false} minTickGap={20} tickFormatter={(v: number) => fmt.compact(v)} />
                <YAxis {...axisProps} tickLine={false} width={44} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" fill={chartColors.cyan} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>

        <ChartFrame title="Signal, after costs" caption="Long when the median forecast is above spot, flat otherwise. 10 bps per switch.">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th>Return</th>
                  <th>Annualised</th>
                  <th>Sharpe</th>
                  <th>Trades</th>
                  <th>Hit</th>
                </tr>
              </thead>
              <tbody>
                {data.signals.map((s) => (
                  <tr key={s.strategy}>
                    <td className="text-[11.5px]">{s.strategy}</td>
                    <td className={s.total_return_pct >= 0 ? "text-emerald" : "text-amber"}>
                      {fmt.pct(s.total_return_pct, 1)}
                    </td>
                    <td>{fmt.pct(s.annualised_pct, 1)}</td>
                    <td>{fmt.num(s.sharpe, 2)}</td>
                    <td className="dim">{s.trades}</td>
                    <td className="dim">{fmt.pct(s.hit_rate, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataNote>
            {data.methodology.cost_assumption}. {data.methodology.disclaimer} A 36-window sample
            cannot separate skill from luck; treat the Sharpe column as a description, not a forecast.
          </DataNote>
        </ChartFrame>
      </div>

      <div className="panel p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mono-label">Model card</p>
            <h3 className="mt-2 text-xl font-semibold">{data.model_card.id}</h3>
          </div>
          <span className="chip">{data.model_card.license}</span>
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Architecture", data.model_card.architecture],
            ["Parameters", fmt.int(data.model_card.parameters)],
            ["Quantiles", data.model_card.quantiles.join(", ")],
            ["Output", data.model_card.distribution_output],
          ].map(([k, v]) => (
            <div key={k}>
              <p className="mono-label text-[9px]">{k}</p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink/85">{v}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-3 border-t border-hairline pt-5 sm:grid-cols-3">
          {Object.entries(data.model_card.gift_eval).map(([k, v]) => (
            <div key={k} className="rounded-lg border border-hairline bg-obsidian px-3 py-2.5">
              <p className="mono-label text-[9px]">{k.replace(/_/g, " ")}</p>
              <p className="mt-1 font-mono text-[12px] text-ink">{String(v)}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[11px] leading-relaxed text-dim">
          GIFT-Eval figures are from IBM's model card, not from this run. My own numbers are in the
          table above and cover BTC/USD only.
        </p>
      </div>
    </div>
  );
}
