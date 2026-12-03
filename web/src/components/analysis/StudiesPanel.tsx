import { useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CausalArtifact, GrangerArtifact, SurvivalArtifact } from "../../lib/types";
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

type Study = "survival" | "granger" | "causal";

function Survival() {
  const state = useApi<SurvivalArtifact>("/analysis/studies/survival/");
  const merged = useMemo(() => {
    if (state.status !== "ready") return [];
    const entries = Object.entries(state.data.curves);
    const times = [...new Set(entries.flatMap(([, c]) => c.timeline))].sort((a, b) => a - b);
    return times.map((t) => {
      const row: Record<string, number> = { time: t };
      entries.forEach(([label, c]) => {
        const idx = c.timeline.indexOf(t);
        if (idx >= 0) {
          row[label] = c.survival[idx];
        } else {
          const prev = c.timeline.filter((x) => x <= t);
          const last = prev[prev.length - 1];
          row[label] = last !== undefined ? c.survival[c.timeline.indexOf(last)] : 1;
        }
      });
      return row;
    });
  }, [state]);

  if (state.status === "loading") return <Loading label="Loading survival artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;
  const d = state.data;
  const groups = Object.keys(d.curves);
  const colors = [chartColors.cyan, chartColors.emerald, chartColors.amber];

  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <p className="mono-label">Survival analysis · NCCTG lung trial</p>
        <h3 className="mt-2 text-xl font-semibold">Sex, survival and a p-value that survived a second look.</h3>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
          {d.dataset.n} patients, {d.dataset.events} deaths. The log-rank test compares the two
          Kaplan–Meier curves across the whole follow-up, not at one convenient point.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-5 border-t border-hairline pt-4 md:grid-cols-4">
          <Stat label="Log-rank p" value={fmt.p(d.logrank.p)} note={`χ² = ${fmt.num(d.logrank.statistic, 2)}`} />
          <Stat label="Median, male" value={`${d.median_survival.Male ?? "n/a"} d`} />
          <Stat label="Median, female" value={`${d.median_survival.Female ?? "n/a"} d`} />
          <Stat label="Cox concordance" value={fmt.num(d.cox_concordance, 3)} note="higher is better, 0.5 is chance" />
        </div>
      </div>

      <ChartFrame title="Kaplan–Meier survival" caption="Stepwise survival probability with censoring handled at the event time.">
        <div className="h-[300px] w-full">
          <ResponsiveContainer>
            <LineChart data={merged} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="time" {...axisProps} tickLine={false} domain={[0, 1000]} />
              <YAxis {...axisProps} tickLine={false} width={44} domain={[0, 1]} tickFormatter={(v: number) => v.toFixed(1)} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(3) : v)} />
              {groups.map((g, i) => (
                <Line key={g} type="stepAfter" dataKey={g} stroke={colors[i % colors.length]} strokeWidth={1.8} dot={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-5 table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Days</th>
                {groups.map((g) => (
                  <th key={g}>{g}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="dim">at risk</td>
                {d.at_risk.timeline.map((t, i) => (
                  <td key={t} className="text-[11px]">
                    <span className="text-dim">{t}d: </span>
                    {groups.map((g) => `${g[0]} ${d.at_risk.groups[g]?.[i] ?? 0}`).join(" · ")}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </ChartFrame>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartFrame title="Nelson–Aalen cumulative hazard" caption="The increment is d_i / n_i. The original notebook wrote 1 − d_i / n_i, which inverts the curve.">
          <div className="h-[220px] w-full">
            <ResponsiveContainer>
              <LineChart data={d.nelson_aalen.timeline.map((t, i) => ({ t, hazard: d.nelson_aalen.hazard[i] }))} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="t" {...axisProps} tickLine={false} domain={[0, 1000]} />
                <YAxis {...axisProps} tickLine={false} width={44} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(3) : v)} />
                <Line type="stepAfter" dataKey="hazard" stroke={chartColors.amber} strokeWidth={1.6} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>

        <ChartFrame title="Cox proportional hazards" caption="Hazard ratios with 95% intervals. A ratio of 2 means twice the hazard per unit.">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Covariate</th>
                  <th>HR</th>
                  <th>95% CI</th>
                  <th>p</th>
                </tr>
              </thead>
              <tbody>
                {d.cox.map((c) => (
                  <tr key={c.covariate}>
                    <td>{c.covariate}</td>
                    <td>{fmt.num(c.hr, 3)}</td>
                    <td className="dim">
                      {fmt.num(c.lower, 2)}–{fmt.num(c.upper, 2)}
                    </td>
                    <td className={c.p < 0.05 ? "text-cyan" : "dim"}>{fmt.p(c.p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartFrame>
      </div>
      <DataNote>
        {d.notes.join(" ")} {d.reference_outputs ? d.reference_outputs.note : ""}
      </DataNote>
    </div>
  );
}

function Granger() {
  const state = useApi<GrangerArtifact>("/analysis/studies/granger/");
  if (state.status === "loading") return <Loading label="Loading Granger artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;
  const d = state.data;
  const heat = (p: number) =>
    p < 0.01 ? "bg-emerald/25 text-emerald" : p < 0.05 ? "bg-emerald/15 text-emerald" : p < 0.1 ? "bg-amber/10 text-amber" : "bg-obsidian-3 text-dim";

  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <p className="mono-label">Granger causality · Thurstone series</p>
        <h3 className="mt-2 text-xl font-semibold">The egg leads the chicken. Not the other way round.</h3>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
          {d.dataset.n} annual observations, {d.dataset.years[0]} to {d.dataset.years[1]}. Both
          series are I(1). The F-tests are lag-by-lag Granger tests on the levels; each row tests
          lags up to p jointly.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-5 border-t border-hairline pt-4 md:grid-cols-4">
          <Stat label="ADF eggs" value={fmt.p(d.stationarity.eggs.p)} note="unit root not rejected" />
          <Stat label="ADF chickens" value={fmt.p(d.stationarity.chickens.p)} note="unit root not rejected" />
          <Stat label="VAR lag (AIC)" value={String(d.var.lag_order_aic ?? "n/a")} />
          <Stat label="Strongest lag" value="2" note="eggs to chickens, p = 0.0006" />
        </div>
      </div>

      <ChartFrame title="F-test p-values by lag" caption="Rows are lags. Green means the null of no causality is rejected at 5%.">
        <div className="overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th>Lag</th>
                <th>Eggs → chickens</th>
                <th>Chickens → eggs</th>
                <th>F (eggs → chickens)</th>
              </tr>
            </thead>
            <tbody>
              {d.heatmap.map((row) => (
                <tr key={row.lag}>
                  <td className="font-mono">{row.lag}</td>
                  <td>
                    <span className={`inline-block rounded px-2 py-1 font-mono text-[11px] ${heat(row.eggs_to_chickens.p)}`}>
                      p {fmt.p(row.eggs_to_chickens.p)}
                    </span>
                  </td>
                  <td>
                    <span className={`inline-block rounded px-2 py-1 font-mono text-[11px] ${heat(row.chickens_to_eggs.p)}`}>
                      p {fmt.p(row.chickens_to_eggs.p)}
                    </span>
                  </td>
                  <td className="dim">{fmt.num(row.eggs_to_chickens.F, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DataNote>
          Toda–Yamamoto applies when the series are integrated: add d_max extra lags to the VAR,
          then test only the first p. The table above is a lag-by-lag Granger test on levels, not a
          Toda–Yamamoto-augmented VAR, and should be read as a screen, not a proof.
        </DataNote>
      </ChartFrame>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartFrame title="Impulse response" caption="A one-unit egg shock, traced through the VAR for eight years.">
          <div className="h-[220px] w-full">
            <ResponsiveContainer>
              <LineChart data={d.var.irf_eggs_to_chickens.map((v, i) => ({ step: i + 1, response: v }))} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="step" {...axisProps} tickLine={false} />
                <YAxis {...axisProps} tickLine={false} width={44} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(2) : v)} />
                <Line type="monotone" dataKey="response" stroke={chartColors.cyan} strokeWidth={1.8} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>

        <ChartFrame title="The two series" caption="Chickens and eggs, indexed as recorded. The shared upward drift is why levels tests are misleading.">
          <div className="h-[220px] w-full">
            <ResponsiveContainer>
              <LineChart data={d.series.chicken.map((c, i) => ({ i: i + 1, chicken: c, egg: d.series.egg[i] }))} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="i" {...axisProps} tickLine={false} />
                <YAxis {...axisProps} tickLine={false} width={44} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line type="monotone" dataKey="chicken" stroke={chartColors.amber} strokeWidth={1.4} dot={false} />
                <Line type="monotone" dataKey="egg" stroke={chartColors.emerald} strokeWidth={1.4} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>
      </div>
      <DataNote>{d.notes.join(" ")}</DataNote>
    </div>
  );
}

function Causal() {
  const state = useApi<CausalArtifact>("/analysis/studies/causalimpact/");
  if (state.status === "loading") return <Loading label="Loading causal impact artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;
  const d = state.data;
  const merged = d.pointwise.map((p, i) => ({
    date: p.date,
    actual: p.actual,
    counterfactual: p.counterfactual,
    band: [p.lower, p.upper],
    cumulative: d.cumulative[i]?.effect ?? 0,
  }));

  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <p className="mono-label">Bayesian structural time series · Facebook, March 2018</p>
        <h3 className="mt-2 text-xl font-semibold">What the Cambridge Analytica week cost, as far as a counterfactual can say.</h3>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
          Pre-period {d.design.pre_period[0]} to {d.design.pre_period[1]}. Post-period{" "}
          {d.design.post_period[0]} to {d.design.post_period[1]}. Controls:{" "}
          {d.design.controls.join(", ")}.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-5 border-t border-hairline pt-4 md:grid-cols-4">
          <Stat label="Actual mean" value={`$${fmt.num(d.summary.actual_mean, 2)}`} />
          <Stat label="Counterfactual" value={`$${fmt.num(d.summary.counterfactual_mean, 2)}`} note={`95% ${fmt.num(d.summary.counterfactual_lower, 2)}–${fmt.num(d.summary.counterfactual_upper, 2)}`} />
          <Stat label="Relative effect" value={fmt.pct(d.summary.rel_effect_pct, 2)} />
          <Stat label="Posterior tail" value={d.summary.p_value !== null ? fmt.p(d.summary.p_value) : "n/a"} note="probability of no effect" />
        </div>
      </div>

      <ChartFrame title="Actual against counterfactual" caption="The band is the model's uncertainty about a world where the event did not happen.">
        <div className="h-[300px] w-full">
          <ResponsiveContainer>
            <ComposedChart data={merged} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="date" {...axisProps} tickLine={false} minTickGap={40} tickFormatter={(v: string) => v.slice(5)} />
              <YAxis domain={["auto", "auto"]} {...axisProps} tickLine={false} width={54} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => (Array.isArray(v) ? v.map((n) => `$${Number(n).toFixed(2)}`).join(" – ") : typeof v === "number" ? `$${v.toFixed(2)}` : v)} />
              <Area type="monotone" dataKey="band" stroke="none" fill={chartColors.cyan} fillOpacity={0.12} name="95% band" />
              <Line type="monotone" dataKey="counterfactual" stroke={chartColors.cyan} strokeWidth={1.4} strokeDasharray="4 3" dot={false} name="Counterfactual" />
              <Line type="monotone" dataKey="actual" stroke={chartColors.ink} strokeWidth={1.8} dot={false} name="Actual" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </ChartFrame>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <ChartFrame title="Cumulative effect" caption="Every day the gap persists adds to the total.">
          <div className="h-[220px] w-full">
            <ResponsiveContainer>
              <ComposedChart data={merged} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="date" {...axisProps} tickLine={false} minTickGap={40} tickFormatter={(v: string) => v.slice(5)} />
                <YAxis {...axisProps} tickLine={false} width={54} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? `$${v.toFixed(2)}` : v)} />
                <Area type="monotone" dataKey="cumulative" stroke={chartColors.amber} fill={chartColors.amber} fillOpacity={0.12} strokeWidth={1.6} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>

        <div className="panel p-5">
          <p className="mono-label">Where this design is weak</p>
          <ul className="mt-4 space-y-3 text-[12.5px] leading-relaxed text-muted">
            {d.critique.map((c, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono text-[10px] text-amber">{String(i + 1).padStart(2, "0")}</span>
                <span>{c}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="panel p-5">
        <p className="mono-label">Replication note</p>
        <p className="mt-3 max-w-3xl text-[12.5px] leading-relaxed text-muted">
          {String((d.reference_outputs as { note?: string } | undefined)?.note ?? "")}
        </p>
        <div className="mt-4 table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Figure</th>
                <th>Quoted in the brief</th>
                <th>This run</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Actual mean</td>
                <td className="dim">183.68</td>
                <td>${fmt.num(d.summary.actual_mean, 2)}</td>
              </tr>
              <tr>
                <td>Counterfactual mean</td>
                <td className="dim">173.56</td>
                <td>${fmt.num(d.summary.counterfactual_mean, 2)}</td>
              </tr>
              <tr>
                <td>Relative effect</td>
                <td className="dim">+5.83%</td>
                <td>{fmt.pct(d.summary.rel_effect_pct, 2)}</td>
              </tr>
              <tr>
                <td>Posterior tail</td>
                <td className="dim">0.0</td>
                <td>{d.summary.p_value !== null ? fmt.p(d.summary.p_value) : "n/a"}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <DataNote>
          The reference figures describe a window that is not recorded in this repository. Rather
          than tune the window until the old numbers reappear, the run above uses a stated window
          and reports what it found.
        </DataNote>
      </div>
    </div>
  );
}

export default function StudiesPanel() {
  const [tab, setTab] = useState<Study>("survival");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          Three studies, rebuilt from the original notebooks with the bugs fixed and the claims kept
          at the size the data supports.
        </p>
        <Toggle<Study>
          value={tab}
          onChange={setTab}
          options={[
            { value: "survival", label: "Survival" },
            { value: "granger", label: "Granger" },
            { value: "causal", label: "Causal impact" },
          ]}
        />
      </div>
      {tab === "survival" && <Survival />}
      {tab === "granger" && <Granger />}
      {tab === "causal" && <Causal />}
    </div>
  );
}
