import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  axisProps,
  chartColors,
  tooltipStyle,
} from "../ui";

type Curve = {
  timeline: number[];
  survival: number[];
  lower: number[];
  upper: number[];
  median: number | null;
  at_risk: number[];
};

type PValue = number | null;

type ChurnArtifact = {
  schema_version: string;
  study: string;
  title: string;
  dataset: {
    name: string;
    n: number;
    events: number;
    censored: number;
    censoring_rate?: number;
    source: string;
    window?: string;
    note?: string;
  };
  segments: { name: string; groups: string[]; n: number[] }[];
  km: { overall: Curve; by_contract: Record<string, Curve> };
  logrank: {
    contract: { statistic: number; p: PValue; p_text?: string | null; p_log10?: number; dof: number; note?: string };
    billing: { statistic: number; p: PValue; p_text?: string | null; p_log10?: number; dof: number; note?: string };
  };
  nelson_aalen: { timeline: number[]; hazard: number[] };
  cox: { covariate: string; hr: number; lower: number; upper: number; p: number }[];
  cox_concordance: number;
  ph_test: { covariate: string; p: number }[];
  economics: {
    peak_churn_month: number;
    peak_hazard?: number;
    survival_12: number;
    survival_24: number;
    survival_36: number;
    lost_by_12: number;
    lost_by_24?: number;
    winback_window: string;
    winback_months?: number[];
    mean_monthly_hazard?: number;
    monthly_hazard: { month: number; hazard: number }[];
  };
  notes: string[];
  environment: Record<string, string>;
};

const CONTRACT_COLORS: Record<string, string> = {
  "Month-to-month": chartColors.amber,
  "One year": chartColors.cyan,
  "Two year": chartColors.emerald,
};

function pLabel(p: PValue, text?: string | null): string {
  if (text) return text;
  if (p === null || !Number.isFinite(p)) return "n/a";
  if (p < 0.0001) return "<0.0001";
  return p.toFixed(4);
}

/** Step function lookup: survival at month t, carrying the last observed value. */
function stepAt(curve: Curve, t: number): number {
  let value = 1;
  for (let i = 0; i < curve.timeline.length; i += 1) {
    if (curve.timeline[i] <= t) value = curve.survival[i];
    else break;
  }
  return value;
}

function KpiTile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="panel p-4">
      <p className="label">{label}</p>
      <p className="kpi mt-3 text-[clamp(1.5rem,2.2vw,1.85rem)]">{value}</p>
      <p className="mt-2 text-[11.5px] leading-snug text-dim">{note}</p>
    </div>
  );
}

export default function ChurnPanel() {
  const state = useApi<ChurnArtifact>("/analysis/studies/churn/");

  const merged = useMemo(() => {
    if (state.status !== "ready") return [] as Record<string, number>[];
    const { by_contract } = state.data.km;
    const months = Array.from({ length: 73 }, (_, i) => i);
    return months.map((month) => {
      const row: Record<string, number> = { month };
      Object.entries(by_contract).forEach(([name, curve]) => {
        row[name] = Number(stepAt(curve, month).toFixed(4));
      });
      return row;
    });
  }, [state]);

  if (state.status === "loading") return <Loading label="Loading churn artifact" />;
  if (state.status === "error") return <ErrorBox message={state.error} />;

  const d = state.data;
  const e = d.economics;
  const contracts = Object.keys(d.km.by_contract);
  const overallRows = d.km.overall.timeline.map((t, i) => ({
    month: t,
    survival: d.km.overall.survival[i],
    lower: d.km.overall.lower[i],
    upper: d.km.overall.upper[i],
  }));

  const hazardRows = e.monthly_hazard.filter((row) => row.month <= 36);
  const coxRows = [...d.cox].sort((a, b) => b.hr - a.hr);
  const naRows = d.nelson_aalen.timeline.map((t, i) => ({
    month: t,
    cumulative: d.nelson_aalen.hazard[i],
  }));
  const naEnd = naRows[naRows.length - 1];

  return (
    <div className="space-y-4">
      <div className="panel p-5 md:p-6">
        <p className="label">Business survival · {d.dataset.n.toLocaleString("en-US")} accounts</p>
        <h2 className="mt-3 text-[clamp(1.4rem,2.4vw,1.9rem)]">
          Churn is front-loaded, and the contract is the whole story.
        </h2>
        <p className="mt-3 max-w-[62ch] text-[13.5px] leading-relaxed text-muted">
          {d.dataset.events.toLocaleString("en-US")} of {d.dataset.n.toLocaleString("en-US")}{" "}
          accounts left during the observation window; the other{" "}
          {d.dataset.censored.toLocaleString("en-US")} were still active when the snapshot was taken
          and are right-censored. That is exactly the shape Kaplan-Meier is built for: an account
          that has not churned yet is not a survivor forever, it is a customer we stopped watching.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiTile
            label="Peak churn month"
            value={`M${e.peak_churn_month}`}
            note={`${fmt.pct((e.peak_hazard ?? 0) * 100, 1)} of the remaining base leaves in that month`}
          />
          <KpiTile
            label="Survival at 12 months"
            value={fmt.pct(e.survival_12 * 100, 1)}
            note={`${fmt.pct(e.lost_by_12 * 100, 1)} of the book is gone inside the first year`}
          />
          <KpiTile
            label="Survival at 24 months"
            value={fmt.pct(e.survival_24 * 100, 1)}
            note={`${fmt.pct(e.survival_36 * 100, 1)} still active at three years`}
          />
          <KpiTile
            label="Win-back window"
            value={e.winback_window.replace("months ", "M")}
            note="Months whose hazard is at least twice the average — where a save offer earns its budget"
          />
        </div>
      </div>

      <ChartFrame
        title="Kaplan-Meier survival by contract"
        caption="Month-to-month accounts fall away through their third year; annual and two-year contracts are still far above 50% when the data ends, so their median is never reached."
      >
        <div className="h-[320px] w-full">
          <ResponsiveContainer>
            <LineChart data={merged} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis
                dataKey="month"
                {...axisProps}
                tickLine={false}
                domain={[0, 72]}
                ticks={[0, 12, 24, 36, 48, 60, 72]}
                label={{
                  value: "months since signup",
                  position: "insideBottomRight",
                  offset: -2,
                  fill: "#7C8FA4",
                  fontSize: 10,
                }}
              />
              <YAxis
                {...axisProps}
                tickLine={false}
                width={44}
                domain={[0, 1]}
                tickFormatter={(v: number) => v.toFixed(1)}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(v) => (typeof v === "number" ? v.toFixed(3) : v)}
                labelFormatter={(l) => `month ${l}`}
              />
              {contracts.map((name) => (
                <Line
                  key={name}
                  type="stepAfter"
                  dataKey={name}
                  stroke={CONTRACT_COLORS[name] ?? chartColors.muted}
                  strokeWidth={1.9}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          {contracts.map((name) => (
            <span key={name} className="flex items-center gap-2 text-[11.5px] text-muted">
              <span
                className="h-[2px] w-4"
                style={{ backgroundColor: CONTRACT_COLORS[name] ?? chartColors.muted }}
              />
              {name}
              <span className="font-mono text-[10px] text-dim">
                {d.km.by_contract[name].median === null
                  ? "median not reached"
                  : `median ${d.km.by_contract[name].median} mo`}
              </span>
            </span>
          ))}
        </div>
        <DataNote>
          At risk at 0 / 12 / 24 / 36 / 48 / 60 / 72 months —{" "}
          {d.km.overall.at_risk.join(" / ")} across the whole book.
        </DataNote>
      </ChartFrame>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <ChartFrame
          title="Pooled survival with 95% confidence band"
          caption="The book as a whole never crosses 50% inside the window, which is why the median is a poor headline for a subscription business with a long-tenured tail."
        >
          <div className="h-[230px] w-full">
            <ResponsiveContainer>
              <LineChart data={overallRows} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="month" {...axisProps} tickLine={false} domain={[0, 72]} ticks={[0, 12, 24, 36, 48, 60, 72]} />
                <YAxis {...axisProps} tickLine={false} width={44} domain={[0, 1]} tickFormatter={(v: number) => v.toFixed(1)} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(3) : v)} />
                <Line type="stepAfter" dataKey="upper" stroke={chartColors.muted} strokeDasharray="3 3" strokeWidth={1} dot={false} isAnimationActive={false} />
                <Line type="stepAfter" dataKey="lower" stroke={chartColors.muted} strokeDasharray="3 3" strokeWidth={1} dot={false} isAnimationActive={false} />
                <Line type="stepAfter" dataKey="survival" stroke={chartColors.cyan} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <DataNote>
            Solid: Kaplan-Meier estimate. Dashed: Greenwood 95% interval. Censoring is handled at
            the event time, not by dropping active accounts.
          </DataNote>
        </ChartFrame>

        <ChartFrame
          title="Monthly churn hazard"
          caption="Share of the accounts still present at the start of the month that leave during it. The first months dominate everything after them."
        >
          <div className="h-[230px] w-full">
            <ResponsiveContainer>
              <BarChart data={hazardRows} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="month" {...axisProps} tickLine={false} ticks={[1, 3, 6, 12, 18, 24, 30, 36]} />
                <YAxis {...axisProps} tickLine={false} width={44} tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v) => (typeof v === "number" ? `${(v * 100).toFixed(2)}%` : v)}
                  labelFormatter={(l) => `month ${l}`}
                />
                <Bar dataKey="hazard" radius={[2, 2, 0, 0]} isAnimationActive={false}>
                  {hazardRows.map((row) => (
                    <Cell
                      key={row.month}
                      fill={row.month === e.peak_churn_month ? chartColors.amber : "#243244"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <DataNote>
            Amber marks the peak month used for the win-back window ({e.winback_window}).
          </DataNote>
        </ChartFrame>
      </div>

      <ChartFrame
        title="Nelson–Aalen cumulative hazard"
        caption="The sum of the monthly hazards. It climbs fastest in the first quarter and never flattens, because the remaining base still holds customers who will leave."
      >
        <div className="h-[230px] w-full">
          <ResponsiveContainer>
            <LineChart data={naRows} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.line} strokeDasharray="2 4" vertical={false} />
              <XAxis
                dataKey="month"
                {...axisProps}
                tickLine={false}
                ticks={[0, 12, 24, 36, 48, 60, 72]}
              />
              <YAxis {...axisProps} tickLine={false} width={44} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(v) => (typeof v === "number" ? v.toFixed(3) : v)}
                labelFormatter={(l) => `month ${l}`}
              />
              <Line
                type="monotone"
                dataKey="cumulative"
                stroke="#10B981"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <DataNote>
          {naRows.length} monthly steps; H({naEnd?.month ?? 0}) = {fmt.num(naEnd?.cumulative ?? 0, 3)}{" "}
          expected exits per customer by the end of the window.
        </DataNote>
      </ChartFrame>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel p-5">
          <p className="label">Log-rank tests</p>
          <dl className="mt-4 space-y-4">
            <div>
              <dt className="text-[12.5px] text-ink">Contract type</dt>
              <dd className="mt-1 text-[12px] leading-relaxed text-muted">
                χ² = {fmt.num(d.logrank.contract.statistic, 1)} on {d.logrank.contract.dof} df,
                p {pLabel(d.logrank.contract.p, d.logrank.contract.p_text)}
                {typeof d.logrank.contract.p_log10 === "number" ? (
                  <span className="text-dim"> (log₁₀ p = {d.logrank.contract.p_log10.toFixed(1)})</span>
                ) : null}
                . A statistic in the thousands is not a rounding artefact; the three contracts are
                different populations.
              </dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-ink">Automatic vs manual payment</dt>
              <dd className="mt-1 text-[12px] leading-relaxed text-muted">
                χ² = {fmt.num(d.logrank.billing.statistic, 1)} on {d.logrank.billing.dof} df, p{" "}
                {pLabel(d.logrank.billing.p, d.logrank.billing.p_text)}. Card and bank-transfer
                customers stay materially longer than electronic-check customers.
              </dd>
            </div>
          </dl>
          <p className="mt-4 border-t border-hairline pt-4 text-[11.5px] leading-relaxed text-dim">
            The log-rank test compares whole curves. A p-value this small says the gap is real, not
            that it is large; the hazard ratios below carry the size.
          </p>
        </div>

        <div className="panel p-5">
          <p className="label">Cox proportional hazards</p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            Hazard ratios hold the other covariates fixed. Concordance{" "}
            <span className="font-mono text-ink">{fmt.num(d.cox_concordance, 3)}</span> — the model
            ranks who leaves before whom correctly{" "}
            {fmt.pct(d.cox_concordance * 100, 1)} of the time.
          </p>
          <div className="mt-4 table-wrap">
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
                {coxRows.map((row) => (
                  <tr key={row.covariate}>
                    <td>
                      <span className="font-mono text-[11px] text-ink">{row.covariate}</span>
                    </td>
                    <td>{fmt.num(row.hr, 2)}</td>
                    <td className="dim">
                      {fmt.num(row.lower, 2)}–{fmt.num(row.upper, 2)}
                    </td>
                    <td className="dim">{pLabel(row.p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataNote>
            Month-to-month is the reference contract, DSL the reference service, manual payment the
            reference billing mode. HR &gt; 1 means faster churn.
          </DataNote>
        </div>
      </div>

      <div className="panel p-5">
        <p className="label">What a retention team should do with this</p>
        <div className="mt-3 grid gap-5 md:grid-cols-3">
          <div>
            <p className="text-[13px] font-medium text-ink">Spend the save budget in the band</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              The hazard is highest in {e.winback_window}. A discount offered at month 9 competes
              with a decision the customer already made.
            </p>
          </div>
          <div>
            <p className="text-[13px] font-medium text-ink">Price the contract, not the discount</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              A two-year contract carries a hazard ratio of{" "}
              {fmt.num(d.cox.find((r) => r.covariate === "contract_two_year")?.hr ?? 0, 3)} against
              month-to-month. Moving a customer onto one is worth more than any retention voucher.
            </p>
          </div>
          <div>
            <p className="text-[13px] font-medium text-ink">Watch fibre and manual billing</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              Fibre optic service multiplies the hazard by{" "}
              {fmt.num(d.cox.find((r) => r.covariate === "internet_fiber")?.hr ?? 0, 2)}; automatic
              payment cuts it to{" "}
              {fmt.num(d.cox.find((r) => r.covariate === "auto_pay")?.hr ?? 0, 2)}. Both are
              operational levers, not marketing ones.
            </p>
          </div>
        </div>
        <p className="mt-5 border-t border-hairline pt-4 text-[11.5px] leading-relaxed text-dim">
          Proportional-hazards check:{" "}
          {d.ph_test.length > 0
            ? `${d.ph_test.filter((row) => row.p < 0.05).length} of ${d.ph_test.length} covariates reject the PH assumption at 5%. Where it fails, read the curve rather than the single ratio.`
            : "the test could not be computed on this sample."}
        </p>
        <DataNote>
          Source: {d.dataset.name}. {d.dataset.note} Recomputed with lifelines{" "}
          {d.environment?.lifelines ?? ""} on this machine; every figure on this page comes from
          analysis_artifacts/study_churn.json.
        </DataNote>
      </div>
    </div>
  );
}
