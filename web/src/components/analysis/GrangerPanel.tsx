import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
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
  Toggle,
  axisProps,
  chartColors,
  tooltipStyle,
} from "../ui";

type AdfBlock = {
  adf: number;
  p: number;
  lags: number;
  nobs: number;
  critical: Record<string, number>;
};

type LagRow = {
  lag: number;
  eggs_to_chickens: { f: number; p: number };
  chickens_to_eggs: { f: number; p: number };
};

type GrangerArtifact = {
  dataset: { name: string; source: string; span: string; n: number; note?: string };
  stationarity: {
    levels: { eggs: AdfBlock; chickens: AdfBlock };
    differences: { deggs: AdfBlock; dchickens: AdfBlock };
  };
  heatmap: LagRow[];
  var: {
    lag_order: number;
    aic: number | null;
    bic: number | null;
    hqic: number | null;
    irf_eggs_to_chickens: number[];
    irf_chickens_to_eggs: number[];
  };
  series: {
    period: number[];
    eggs: number[];
    chickens: number[];
    deggs: (number | null)[];
    dchickens: (number | null)[];
  };
  reading: string;
  notes: string[];
};

type Mode = "levels" | "differences";

function heatClass(p: number): string {
  if (p < 0.01) return "border-emerald/45 bg-emerald/20 text-emerald";
  if (p < 0.05) return "border-emerald/25 bg-emerald/10 text-emerald";
  if (p < 0.1) return "border-amber/30 bg-amber/10 text-amber";
  return "border-hairline bg-obsidian-3 text-dim";
}

export default function GrangerPanel() {
  const state = useApi<GrangerArtifact>("/analysis/studies/granger/");
  const [mode, setMode] = useState<Mode>("levels");

  const chartData = useMemo(() => {
    if (state.status !== "ready") return [];
    const s = state.data.series;
    return s.period.map((year, i) => ({
      year,
      eggs: mode === "levels" ? s.eggs[i] : s.deggs[i],
      chickens: mode === "levels" ? s.chickens[i] : s.dchickens[i],
    }));
  }, [state, mode]);

  if (state.status === "loading") return <Loading label="Loading Granger artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;

  const d = state.data;
  const levels = d.stationarity.levels;
  const diffs = d.stationarity.differences;
  const eggsLags = d.heatmap.filter((r) => r.eggs_to_chickens.p < 0.05).map((r) => r.lag);
  const chickenLags = d.heatmap.filter((r) => r.chickens_to_eggs.p < 0.05).map((r) => r.lag);
  const strongest = d.heatmap.reduce(
    (best, row) => (row.eggs_to_chickens.p < best.eggs_to_chickens.p ? row : best),
    d.heatmap[0],
  );

  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <p className="label">Granger causality · Thurstone series</p>
        <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em]">
          {d.dataset.n} years of chickens and eggs, tested in the direction the data allows.
        </h3>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
          {d.dataset.name}, {d.dataset.span}. Both series are integrated of order one, so every
          causality test below runs on first differences. A Granger test asks whether past eggs
          improve a forecast of chickens beyond chickens' own past — not whether eggs cause
          chickens.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-5 border-t border-hairline pt-4 md:grid-cols-4">
          <Stat
            label="ADF eggs (levels)"
            value={fmt.p(levels.eggs.p)}
            note="unit root not rejected"
          />
          <Stat
            label="ADF chickens (levels)"
            value={fmt.p(levels.chickens.p)}
            note="unit root not rejected"
          />
          <Stat label="VAR lag (AIC)" value={String(d.var.lag_order)} note="on differences" />
          <Stat
            label="Eggs → chickens"
            value={`${eggsLags.length}/8 lags`}
            note={
              eggslengthLabel(eggsLags) + (chickenLags.length ? ` · reverse ${chickenLags.length}/8` : "")
            }
          />
        </div>
      </div>

      <div className="panel border-cyan/25 p-5">
        <p className="label text-cyan">What the tests say</p>
        <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-ink">{d.reading}</p>
        <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-muted">
          Strongest single lag: {strongest.lag}, F = {fmt.num(strongest.eggs_to_chickens.f, 2)}, p ={" "}
          {fmt.p(strongest.eggs_to_chickens.p)}. Reverse direction at that lag: F ={" "}
          {fmt.num(strongest.chickens_to_eggs.f, 2)}, p = {fmt.p(strongest.chickens_to_eggs.p)}.
        </p>
      </div>

      <ChartFrame
        title="The two series"
        caption="Levels share a strong upward drift, which is exactly why the causality tests use differences."
        actions={
          <Toggle<Mode>
            value={mode}
            onChange={setMode}
            options={[
              { value: "levels", label: "Levels" },
              { value: "differences", label: "First differences" },
            ]}
          />
        }
      >
        <div className="h-[320px] w-full">
          <ResponsiveContainer>
            <LineChart data={chartData} margin={{ top: 6, right: 10, left: -8, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="year" {...axisProps} tickLine={false} minTickGap={24} />
              <YAxis {...axisProps} tickLine={false} width={58} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value) =>
                  typeof value === "number" ? value.toLocaleString("en-US") : "—"
                }
              />
              <Line
                type="monotone"
                dataKey="chickens"
                name="Chickens (millions)"
                stroke={chartColors.amber}
                strokeWidth={1.6}
                dot={false}
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="eggs"
                name="Eggs (millions)"
                stroke={chartColors.emerald}
                strokeWidth={1.6}
                dot={false}
                connectNulls={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <DataNote>
          {mode === "levels"
            ? "Thurstone's series as recorded. The two lines move together because both are driven by the same 80-year expansion."
            : "Year-over-year change in levels. The first year is blank by construction: a difference needs two observations."}
        </DataNote>
      </ChartFrame>

      <ChartFrame
        title="Lag-by-lag F-tests, lags 1 to 8"
        caption="Each cell is the joint F-test for lags 1..p. Green rejects the null of no causality at 5%; amber at 10%."
      >
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            <div className="grid grid-cols-[150px_repeat(8,minmax(0,1fr))] gap-1.5">
              <div />
              {d.heatmap.map((row) => (
                <div
                  key={`h-${row.lag}`}
                  className="text-center font-mono text-[10px] uppercase tracking-[0.1em] text-dim"
                >
                  lag {row.lag}
                </div>
              ))}

              <div className="flex items-center pr-2 text-[11.5px] text-muted">Eggs → chickens</div>
              {d.heatmap.map((row) => (
                <div
                  key={`e2c-${row.lag}`}
                  className={`rounded-md border px-1.5 py-2 text-center ${heatClass(row.eggs_to_chickens.p)}`}
                >
                  <p className="font-mono text-[11px] leading-tight">F {fmt.num(row.eggs_to_chickens.f, 2)}</p>
                  <p className="font-mono text-[10px] leading-tight opacity-80">
                    p {fmt.p(row.eggs_to_chickens.p)}
                  </p>
                </div>
              ))}

              <div className="flex items-center pr-2 text-[11.5px] text-muted">Chickens → eggs</div>
              {d.heatmap.map((row) => (
                <div
                  key={`c2e-${row.lag}`}
                  className={`rounded-md border px-1.5 py-2 text-center ${heatClass(row.chickens_to_eggs.p)}`}
                >
                  <p className="font-mono text-[11px] leading-tight">F {fmt.num(row.chickens_to_eggs.f, 2)}</p>
                  <p className="font-mono text-[10px] leading-tight opacity-80">
                    p {fmt.p(row.chickens_to_eggs.p)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </ChartFrame>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <ChartFrame
          title="Stationarity, before and after differencing"
          caption="ADF null: the series has a unit root. Differencing once is enough here."
        >
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Series</th>
                  <th>ADF stat</th>
                  <th>p</th>
                  <th>Lags</th>
                  <th>1% crit.</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Eggs (level)", levels.eggs],
                  ["Chickens (level)", levels.chickens],
                  ["Δ Eggs", diffs.deggs],
                  ["Δ Chickens", diffs.dchickens],
                ].map(([label, block]) => {
                  const b = block as AdfBlock;
                  return (
                    <tr key={label as string}>
                      <td>{label as string}</td>
                      <td>{fmt.num(b.adf, 3)}</td>
                      <td className={b.p < 0.05 ? "text-cyan" : "text-muted"}>{fmt.p(b.p)}</td>
                      <td className="dim">{b.lags}</td>
                      <td className="dim">{fmt.num(b.critical["1%"], 3)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DataNote>
            VAR on the differenced series selects {d.var.lag_order} lags by AIC
            {d.var.bic !== null ? ` and ${d.var.bic} by BIC` : ""}; the reported lag is the AIC
            choice.
          </DataNote>
        </ChartFrame>

        <ChartFrame
          title="Impulse responses"
          caption="A one-unit egg shock traced through the fitted VAR, and the reverse."
        >
          <div className="h-[210px] w-full">
            <ResponsiveContainer>
              <LineChart
                data={d.var.irf_eggs_to_chickens.map((value, i) => ({
                  step: i + 1,
                  eggs_shock: value,
                  chickens_shock: d.var.irf_chickens_to_eggs[i] ?? 0,
                }))}
                margin={{ top: 4, right: 10, left: -12, bottom: 0 }}
              >
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="step" {...axisProps} tickLine={false} />
                <YAxis {...axisProps} tickLine={false} width={48} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(2) : "—")} />
                <Line type="monotone" dataKey="eggs_shock" name="Shock: eggs" stroke={chartColors.cyan} strokeWidth={1.6} dot={false} />
                <Line type="monotone" dataKey="chickens_shock" name="Shock: chickens" stroke={chartColors.amber} strokeWidth={1.6} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <DataNote>Impulse responses are messy at this sample size. They illustrate the VAR, not a structural claim.</DataNote>
        </ChartFrame>
      </div>

      <DataNote>{d.notes.join(" ")}</DataNote>
    </div>
  );
}

function eggslengthLabel(lags: number[]): string {
  if (!lags.length) return "no lag rejects the null";
  if (lags.length === 1) return `significant at lag ${lags[0]}`;
  return `significant at lags ${lags[0]}–${lags[lags.length - 1]}`;
}
