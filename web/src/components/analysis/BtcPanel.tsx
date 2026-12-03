import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmt, useApi } from "../../lib/api";
import {
  ChartFrame,
  DataNote,
  ErrorBox,
  Loading,
  Toggle,
  axisProps,
  chartColors,
  tooltipStyle,
} from "../ui";

type Horizon = "24h" | "7d" | "30d";

type MetricRow = {
  n: number;
  mae: number;
  rmse: number;
  mase: number | null;
  crps: number;
  pinball_mean: number;
  direction_accuracy: number;
  coverage_80: number;
};

type Fan = {
  dates: string[];
  actual: number[];
  p10: number[];
  p25: number[];
  p50: number[];
  p75: number[];
  p90: number[];
  anchor?: string;
  anchor_price?: number;
};

type Walk = {
  dates: string[];
  actual: number[];
  random_walk: (number | null)[];
  ttm_zero_shot: (number | null)[];
  ttm_finetuned: (number | null)[];
  xgboost: (number | null)[];
};

type BtcArtifact = {
  generated_at: string;
  methodology: {
    target: string;
    reconstruction: string;
    features: string[];
    horizons_hours: number[];
    context_bars: number;
    quantiles: number[];
    walk_forward: {
      windows: Record<Horizon, number>;
      test_start: Record<Horizon, string | null>;
      test_end: Record<Horizon, string | null>;
      scheme: string;
    };
    finetune: { status: string; reason: string; epochs: number; dtype: string };
    intervals: Record<string, string>;
    data: Record<string, string>;
    crps: string;
  };
  environment: Record<string, string | number | boolean | null>;
  metrics: Record<Horizon, Record<string, MetricRow | null>>;
  fan: Record<Horizon, Fan | Record<string, never>>;
  walkforward: Record<Horizon, Walk>;
  regimes: { buckets: { family?: string; name: string; n: number; mase: number }[]; split: string };
  residuals: {
    horizon: string;
    model: string;
    hist: { counts: number[]; edges: number[] };
    acf: number[];
  };
  failure_modes: string[];
  notes: string[];
};

const HORIZONS: { value: Horizon; label: string }[] = [
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
];

const MODELS: { key: string; label: string; colour: string }[] = [
  { key: "ttm_finetuned", label: "TTM-R3 fine-tuned", colour: chartColors.cyan },
  { key: "ttm_zero_shot", label: "TTM-R3 zero-shot", colour: "#7C8FA4" },
  { key: "xgboost", label: "XGBoost quantile", colour: chartColors.emerald },
  { key: "random_walk", label: "Random walk", colour: chartColors.amber },
];

const priceTick = (value: number) =>
  value >= 1000 ? `$${Math.round(value / 1000)}k` : `$${Math.round(value)}`;

export default function BtcPanel() {
  const state = useApi<BtcArtifact>("/analysis/btc/");
  const [horizon, setHorizon] = useState<Horizon>("24h");

  const metrics = state.status === "ready" ? state.data.metrics[horizon] : null;
  const fan = state.status === "ready" ? (state.data.fan[horizon] as Fan) : null;
  const walk = state.status === "ready" ? state.data.walkforward[horizon] : null;

  const rows = useMemo(() => {
    if (!metrics) return [];
    return MODELS.filter((m) => metrics[m.key]).map((m) => ({
      ...m,
      row: metrics[m.key] as MetricRow,
    }));
  }, [metrics]);

  const fanData = useMemo(() => {
    if (!fan?.dates?.length) return [];
    return fan.dates.map((date, i) => ({
      date: date.slice(5),
      p10: fan.p10?.[i],
      p25: fan.p25?.[i],
      p50: fan.p50?.[i],
      p75: fan.p75?.[i],
      p90: fan.p90?.[i],
      actual: fan.actual?.[i],
    }));
  }, [fan]);

  const walkData = useMemo(() => {
    if (!walk?.dates?.length) return [];
    return walk.dates.map((date, i) => ({
      date: date.slice(0, 7),
      actual: walk.actual[i],
      random_walk: walk.random_walk[i],
      ttm_zero_shot: walk.ttm_zero_shot[i],
      ttm_finetuned: walk.ttm_finetuned[i],
      xgboost: walk.xgboost[i],
    }));
  }, [walk]);

  const residualBars = useMemo(() => {
    if (state.status !== "ready") return [];
    const { counts, edges } = state.data.residuals.hist;
    return counts.map((count, i) => ({
      mid: ((edges[i] + edges[i + 1]) / 2).toFixed(4),
      count,
    }));
  }, [state]);

  if (state.status === "loading") return <Loading label="Loading BTC artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;

  const data = state.data;
  if (!rows.length) {
    return <ErrorBox message="This artifact has no scored windows for the selected horizon" />;
  }
  const best = {
    mase: rows.reduce((a, b) => ((a.row.mase ?? 9) <= (b.row.mase ?? 9) ? a : b), rows[0]!),
    direction: rows.reduce((a, b) => (a.row.direction_accuracy >= b.row.direction_accuracy ? a : b), rows[0]!),
    coverage: rows.reduce(
      (a, b) => (Math.abs(a.row.coverage_80 - 80) <= Math.abs(b.row.coverage_80 - 80) ? a : b),
      rows[0]!,
    ),
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">Horizon</p>
          <div className="mt-2">
            <Toggle options={HORIZONS} value={horizon} onChange={setHorizon} />
          </div>
        </div>
        <div className="flex flex-wrap gap-x-8 gap-y-2">
          <div>
            <p className="label">Walk-forward windows</p>
            <p className="kpi mt-1 text-[22px]">{data.methodology.walk_forward.windows[horizon]}</p>
          </div>
          <div>
            <p className="label">Test window</p>
            <p className="mt-1 font-mono text-[11.5px] text-muted">
              {data.methodology.walk_forward.test_start[horizon]} → {data.methodology.walk_forward.test_end[horizon]}
            </p>
          </div>
          <div>
            <p className="label">Target</p>
            <p className="mt-1 font-mono text-[11.5px] text-muted">z = log-return / σ</p>
          </div>
        </div>
      </div>

      <ChartFrame
        title={`Live fan chart, ${HORIZONS.find((h) => h.value === horizon)?.label} ahead`}
        caption={
          fan?.anchor
            ? `Anchor ${fan.anchor} at ${priceTick(fan.anchor_price ?? 0)}. P10-P90 outer band, P25-P75 inner band, P50 median. Quantiles are the model's own, cumulated under a comonotone approximation.`
            : "No fan available for this horizon."
        }
      >
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={fanData} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={chartColors.line} vertical={false} />
              <XAxis dataKey="date" {...axisProps} minTickGap={24} />
              <YAxis
                {...axisProps}
                width={56}
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => priceTick(v)}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                labelStyle={{ color: chartColors.muted }}
                formatter={(value, name) => [
                  typeof value === "number" ? `$${fmt.int(value)}` : String(value),
                  String(name),
                ]}
              />
              <Area
                type="monotone"
                dataKey="p90"
                name="P90"
                stroke="none"
                fill="rgba(46,211,232,0.16)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="p10"
                name="P10"
                stroke="none"
                fill="#0B1118"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="p75"
                name="P75"
                stroke="none"
                fill="rgba(46,211,232,0.24)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="p25"
                name="P25"
                stroke="none"
                fill="#0B1118"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="p50"
                name="P50"
                stroke={chartColors.cyan}
                strokeWidth={1.6}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="actual"
                name="Actual"
                stroke={chartColors.ink}
                strokeWidth={1.2}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ChartFrame>

      <ChartFrame
        title="Walk-forward: predicted versus realised price"
        caption={`Every evaluated window on this horizon. ${data.methodology.walk_forward.scheme}`}
      >
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={walkData} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={chartColors.line} vertical={false} />
              <XAxis dataKey="date" {...axisProps} minTickGap={30} />
              <YAxis
                {...axisProps}
                width={56}
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => priceTick(v)}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                labelStyle={{ color: chartColors.muted }}
                formatter={(value, name) => [
                  typeof value === "number" ? `$${fmt.int(value)}` : String(value),
                  String(name),
                ]}
              />
              <Line
                type="monotone"
                dataKey="actual"
                name="Actual"
                stroke={chartColors.ink}
                strokeWidth={1.4}
                dot={false}
                isAnimationActive={false}
              />
              {MODELS.map((m) => (
                <Line
                  key={m.key}
                  type="monotone"
                  dataKey={m.key}
                  name={m.label}
                  stroke={m.colour}
                  strokeWidth={m.key === "random_walk" ? 1 : 1.2}
                  strokeDasharray={m.key === "random_walk" ? "3 3" : undefined}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ChartFrame>

      <div className="panel p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold tracking-tight">Benchmarks</h3>
          <p className="text-[11.5px] text-dim">
            Lower is better for MASE, CRPS, pinball and RMSE. Direction and coverage are percentages.
          </p>
        </div>
        <div className="table-wrap mt-3">
          <table className="data">
            <thead>
              <tr>
                <th>Model</th>
                <th>MASE</th>
                <th>CRPS</th>
                <th>Pinball</th>
                <th>RMSE (log)</th>
                <th>Direction</th>
                <th>Coverage 80</th>
                <th>n</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, label, row }) => (
                <tr key={key}>
                  <td>{label}</td>
                  <td className={key === best.mase.key ? "text-cyan" : ""}>
                    {row.mase === null ? "—" : fmt.num(row.mase, 3)}
                  </td>
                  <td>{fmt.num(row.crps, 4)}</td>
                  <td>{fmt.num(row.pinball_mean, 4)}</td>
                  <td>{fmt.num(row.rmse, 4)}</td>
                  <td className={key === best.direction.key ? "text-cyan" : ""}>
                    {fmt.pct(row.direction_accuracy, 1)}
                  </td>
                  <td className={key === best.coverage.key ? "text-cyan" : ""}>
                    {fmt.pct(row.coverage_80, 1)}
                  </td>
                  <td className="dim">{row.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          On this horizon the lowest MASE is <span className="text-ink">{best.mase.label}</span> at{" "}
          {best.mase.row.mase === null ? "—" : fmt.num(best.mase.row.mase, 3)}; the best directional hit rate is{" "}
          <span className="text-ink">{best.direction.label}</span> at {fmt.pct(best.direction.row.direction_accuracy, 1)}.
          Coverage closest to the nominal 80% is {best.coverage.label} at {fmt.pct(best.coverage.row.coverage_80, 1)}.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel p-4 md:p-5">
          <h3 className="text-[15px] font-semibold tracking-tight">Regime filter</h3>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">{data.regimes.split}</p>
          <div className="mt-4 space-y-3">
            {data.regimes.buckets.map((b) => (
              <div
                key={`${b.family ?? "regime"}-${b.name}`}
                className="flex items-baseline justify-between gap-3 border-t border-hairline pt-2.5"
              >
                <span className="flex items-baseline gap-2">
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
                    {b.family ?? "regime"}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink">{b.name}</span>
                </span>
                <span className="text-[12px] text-muted">{b.n} windows</span>
                <span className="num font-mono text-[12.5px] text-ink">MASE {fmt.num(b.mase, 3)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel p-4 md:p-5">
          <h3 className="text-[15px] font-semibold tracking-tight">
            Residuals, {data.residuals.horizon} {data.residuals.model.replace(/_/g, " ")}
          </h3>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            Forecast error in log-return units. A flat ACF means the model left no obvious serial structure.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="h-[130px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={residualBars} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
                  <XAxis dataKey="mid" {...axisProps} interval={5} />
                  <YAxis {...axisProps} width={30} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" fill={chartColors.cyan} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="h-[130px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.residuals.acf.map((v, i) => ({ lag: i + 1, acf: v }))}
                  margin={{ top: 4, right: 4, bottom: 0, left: -18 }}
                >
                  <XAxis dataKey="lag" {...axisProps} />
                  <YAxis {...axisProps} width={30} domain={[-0.3, 0.3]} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="acf" fill={chartColors.emerald} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.1em] text-dim">
            left: error histogram · right: ACF lags 1-12
          </p>
        </div>
      </div>

      <div className="panel p-4 md:p-5">
        <h3 className="text-[15px] font-semibold tracking-tight">Where this breaks</h3>
        <ul className="mt-3 space-y-2">
          {data.failure_modes.map((f) => (
            <li key={f} className="flex gap-2 text-[12.5px] leading-relaxed text-muted">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-amber" />
              {f}
            </li>
          ))}
        </ul>
      </div>

      <DataNote>
        Fine-tuning: {data.methodology.finetune.status} — {data.methodology.finetune.reason}. Intervals: TTM{" "}
        {data.methodology.intervals.ttm}; XGBoost {data.methodology.intervals.xgboost}; random walk{" "}
        {data.methodology.intervals.random_walk}. CRPS is {data.methodology.crps}. Reconstructed as{" "}
        <span className="text-ink">{data.methodology.reconstruction}</span>. Features:{" "}
        {data.methodology.features.join(", ")}. Generated {data.generated_at}.
      </DataNote>
    </div>
  );
}
