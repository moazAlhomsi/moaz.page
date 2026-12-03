import { useMemo } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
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
  Stat,
  axisProps,
  chartColors,
  tooltipStyle,
} from "../ui";

type RobustRow = {
  label: string;
  effect: number;
  cumulative: number;
  rel_effect_pct: number;
  p: number;
};

type CausalArtifact = {
  design: {
    series: string;
    controls: string[];
    pre: [string, string];
    post: [string, string];
    seasonality: string;
    frequency: string;
    n_pre: number;
    n_post: number;
    method: string;
  };
  summary: {
    actual_mean: number;
    predicted_mean: number;
    effect_mean: number;
    effect_lower: number;
    effect_upper: number;
    cumulative: number;
    cumulative_lower: number;
    cumulative_upper: number;
    rel_effect_pct: number;
    p_value: number;
  };
  pointwise: {
    dates: string[];
    actual: number[];
    predicted: number[];
    lower: number[];
    upper: number[];
    effect: number[];
  };
  cumulative: { dates: string[]; effect: number[]; lower: number[]; upper: number[] };
  robustness: Record<string, RobustRow>;
  window_note?: string;
  notes: string[];
};

const ROBUSTNESS_ORDER = ["short_window", "price_level", "fixed_level", "return_based", "placebo"];

function smart(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "n/a";
  return Math.abs(value) < 1 ? value.toFixed(4) : value.toFixed(digits);
}

export default function CausalPanel() {
  const state = useApi<CausalArtifact>("/analysis/studies/causal_impact/");

  const rows = useMemo(() => {
    if (state.status !== "ready") return [];
    const d = state.data;
    return d.pointwise.dates.map((date, i) => ({
      date,
      actual: d.pointwise.actual[i],
      predicted: d.pointwise.predicted[i],
      band: [d.pointwise.lower[i], d.pointwise.upper[i]],
      effect: d.pointwise.effect[i],
      cumulative: d.cumulative.effect[i],
      cumulativeBand: [d.cumulative.lower[i], d.cumulative.upper[i]],
    }));
  }, [state]);

  if (state.status === "loading") return <Loading label="Loading CausalImpact artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;

  const d = state.data;
  const short = d.robustness.short_window;
  const headlineP = d.summary.p_value;

  const robustnessKeys = [
    ...ROBUSTNESS_ORDER.filter((key) => key in d.robustness),
    ...Object.keys(d.robustness).filter((key) => !ROBUSTNESS_ORDER.includes(key)),
  ];

  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <p className="label">Bayesian structural time series · Facebook, March 2018</p>
        <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em]">
          The event-week drop is real. The four-month average is indistinguishable from noise.
        </h3>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
          Weekly closes, {d.design.pre[0]} to {d.design.post[1]}. The counterfactual is a local
          level plus a 52-week seasonal and five pre-period controls (
          {d.design.controls.join(", ")}). {d.design.n_pre} weeks of pre-period,{" "}
          {d.design.n_post} of post-period.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-5 border-t border-hairline pt-4 md:grid-cols-4">
          <Stat label="Actual mean" value={`$${fmt.num(d.summary.actual_mean, 2)}`} />
          <Stat
            label="Counterfactual"
            value={`$${fmt.num(d.summary.predicted_mean, 2)}`}
            note={`95% ${fmt.num(d.summary.effect_lower + d.summary.predicted_mean, 2)}–${fmt.num(
              d.summary.effect_upper + d.summary.predicted_mean,
              2,
            )}`}
          />
          <Stat
            label="Average effect"
            value={`${d.summary.effect_mean >= 0 ? "+" : ""}$${fmt.num(d.summary.effect_mean, 2)}`}
            note={`${fmt.pct(d.summary.rel_effect_pct, 2)} of the counterfactual`}
          />
          <Stat
            label="Posterior tail"
            value={fmt.p(headlineP)}
            note={headlineP < 0.05 ? "effect distinguishable from zero" : "not distinguishable from zero"}
          />
        </div>
      </div>

      <div className="panel border-amber/25 p-5">
        <p className="label text-amber">Read the window before the number</p>
        <p className="mt-2 max-w-3xl text-[13.5px] leading-relaxed text-ink">
          In the four weeks around the event the average effect is{" "}
          <span className="font-mono text-amber">{smart(short?.effect ?? d.summary.effect_mean)}</span>{" "}
          {`(p = ${short ? fmt.p(short.p) : "n/a"})`}, while the full four-month window averages{" "}
          <span className="font-mono">
            {d.summary.effect_mean >= 0 ? "+" : ""}
            {smart(d.summary.effect_mean)}
          </span>{" "}
          {`(p = ${fmt.p(headlineP)})`}. Both are true. The short window measures the shock; the
          long window measures whether it persisted.
        </p>
        {d.window_note && (
          <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-muted">{d.window_note}</p>
        )}
      </div>

      <ChartFrame
        title="Actual against counterfactual"
        caption="The band is the model's uncertainty about a world where the Cambridge Analytica story did not break."
      >
        <div className="h-[320px] w-full">
          <ResponsiveContainer>
            <ComposedChart data={rows} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis
                dataKey="date"
                {...axisProps}
                tickLine={false}
                minTickGap={30}
                tickFormatter={(value: string) => value.slice(5)}
              />
              <YAxis domain={["auto", "auto"]} {...axisProps} tickLine={false} width={54} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value) =>
                  Array.isArray(value)
                    ? value.map((n) => `$${Number(n).toFixed(2)}`).join(" – ")
                    : typeof value === "number"
                      ? `$${value.toFixed(2)}`
                      : "—"
                }
              />
              <Area
                type="monotone"
                dataKey="band"
                name="95% band"
                stroke="none"
                fill={chartColors.cyan}
                fillOpacity={0.13}
              />
              <Line
                type="monotone"
                dataKey="predicted"
                name="Counterfactual"
                stroke={chartColors.cyan}
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="actual"
                name="Actual"
                stroke={chartColors.ink}
                strokeWidth={1.9}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ChartFrame>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartFrame
          title="Pointwise effect"
          caption="Actual minus counterfactual, week by week. Negative means the price sat below the model's expectation."
        >
          <div className="h-[230px] w-full">
            <ResponsiveContainer>
              <LineChart data={rows} margin={{ top: 6, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="date"
                  {...axisProps}
                  tickLine={false}
                  minTickGap={30}
                  tickFormatter={(value: string) => value.slice(5)}
                />
                <YAxis {...axisProps} tickLine={false} width={50} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => (typeof value === "number" ? `$${value.toFixed(2)}` : "—")}
                />
                <ReferenceLine y={0} stroke={chartColors.muted} strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="effect"
                  name="Effect"
                  stroke={chartColors.amber}
                  strokeWidth={1.8}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>

        <ChartFrame
          title="Cumulative effect"
          caption="Effects summed week by week. The band widens with the horizon, which is what a random-walk counterfactual does."
        >
          <div className="h-[230px] w-full">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis
                  dataKey="date"
                  {...axisProps}
                  tickLine={false}
                  minTickGap={30}
                  tickFormatter={(value: string) => value.slice(5)}
                />
                <YAxis {...axisProps} tickLine={false} width={54} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) =>
                    Array.isArray(value)
                      ? value.map((n) => `$${Number(n).toFixed(1)}`).join(" – ")
                      : typeof value === "number"
                        ? `$${value.toFixed(1)}`
                        : "—"
                  }
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeBand"
                  name="95% band"
                  stroke="none"
                  fill={chartColors.amber}
                  fillOpacity={0.1}
                />
                <ReferenceLine y={0} stroke={chartColors.muted} strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="cumulative"
                  name="Cumulative"
                  stroke={chartColors.amber}
                  strokeWidth={1.8}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>
      </div>

      <ChartFrame
        title="Robustness: five ways to read the same event"
        caption="A conclusion that survives one specification and dies in the next is a specification, not a finding."
      >
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Specification</th>
                <th>Avg effect</th>
                <th>Cumulative</th>
                <th>Relative</th>
                <th>p</th>
              </tr>
            </thead>
            <tbody>
              {robustnessKeys.map((key) => {
                const row = d.robustness[key];
                return (
                  <tr key={key}>
                    <td>{row.label}</td>
                    <td>{smart(row.effect)}</td>
                    <td className="dim">{smart(row.cumulative)}</td>
                    <td className="dim">
                      {Math.abs(row.rel_effect_pct) > 100 ? "n/a" : fmt.pct(row.rel_effect_pct, 2)}
                    </td>
                    <td className={row.p < 0.05 ? "text-cyan" : "text-muted"}>{fmt.p(row.p)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <DataNote>
          The log-return specification is reported in log-return units, not dollars; its relative
          figure is meaningless when the counterfactual mean is near zero and is suppressed above.
        </DataNote>
      </ChartFrame>

      <div className="panel p-5">
        <p className="label">Where this design is weak</p>
        <ul className="mt-4 space-y-3 text-[12.5px] leading-relaxed text-muted">
          {d.notes.map((note, i) => (
            <li key={i} className="flex gap-2">
              <span className="font-mono text-[10px] text-amber">{String(i + 1).padStart(2, "0")}</span>
              <span>{note}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
