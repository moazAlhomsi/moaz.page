import { Link } from "react-router-dom";
import { projects } from "../lib/content";
import { fmt, useApi } from "../lib/api";
import EditorialCard from "../components/EditorialCard";
import Marquee from "../components/motion/Marquee";
import WordReveal from "../components/motion/WordReveal";
import Counter from "../components/motion/Counter";
import Accordion, { type AccordionEntry } from "../components/motion/Accordion";
import { Eyebrow, SectionHead } from "../components/ui";

type ReplicationRow = {
  model: string;
  direction_thesis: number;
  published: { direction: number } | null;
  pt_direction: { p: number | null } | null;
};

type Eurusd = {
  methodology: { split: { test_months: number } };
  fixed_split: { table: { model: string; rmse: number }[] };
  thesis_replication: {
    n_test: number;
    table: ReplicationRow[];
  };
};

type Btc = {
  methodology: {
    walk_forward: {
      test_end: Record<string, string>;
      windows: Record<string, number>;
    };
  };
};

type Churn = {
  economics: { peak_churn_month: number; survival_12: number; winback_window: string };
  logrank: { contract: { p: number } };
  dataset: { n: number; events: number };
};

type Granger = {
  stationarity: {
    levels: { eggs: { p: number } | null };
  };
  heatmap: { lag: number; eggs_to_chickens: { p: number } }[];
};

type Causal = {
  summary: { rel_effect_pct: number; p_value: number };
  design: { controls: string[] };
};

const notes: AccordionEntry[] = [
  {
    id: "caveats",
    title: "What a 24-month holdout can and cannot prove",
    body:
      "A directional hit rate moves with the window. The 2020 replication gives 75% against 62.5% for the random walk, on the same 24 months the thesis used. That is evidence for the model on that window, not for the next one.",
    items: [
      "Diebold-Mariano on the paired loss series, not on the hit rate",
      "Pesaran-Timmermann on the sign, which is the only test the direction claim needs",
      "Bootstrap intervals, because 24 monthly observations are not a lot",
    ],
  },
  {
    id: "churn",
    title: "Why the churn study is business data, not clinical data",
    body:
      "The survival machinery is identical, the question is not. A subscription business wants to know when a customer leaves and which segment leaves first, so the study runs on the IBM Telco churn sample: tenure in months, contract type and billing.",
    items: [
      "Kaplan-Meier by contract, with right-censored active customers",
      "Cox proportional hazards on tenure and billing, with a PH test",
      "Win-back window taken from the hazard peak, not from a guess",
    ],
  },
  {
    id: "compute",
    title: "Where the compute happens, and where it does not",
    body:
      "Every fit, every bootstrap and every forecast is computed offline by Python on the local machine and written to JSON. Django serves the JSON. The browser never fits a model, so a page load never waits on a GPU.",
    items: [
      "Torch 2.11 + cu128 on an RTX 5060 Ti",
      "lifelines, statsmodels and XGBoost for the estimators",
      "ETag on every artifact response, so a refresh is cheap",
    ],
  },
];

export default function Home() {
  const eur = useApi<Eurusd>("/analysis/eurusd/");
  const btc = useApi<Btc>("/analysis/btc/");
  const churn = useApi<Churn>("/analysis/studies/churn/");
  const granger = useApi<Granger>("/analysis/studies/granger/");
  const causal = useApi<Causal>("/analysis/studies/causal_impact/");

  const rep = eur.status === "ready" ? eur.data.thesis_replication : undefined;
  const repArdl = rep?.table.find((row) => row.model === "ARDL");
  const repWalk = rep?.table.find((row) => row.model === "Random walk");
  const months = rep?.n_test ?? null;

  const extensions =
    eur.status === "ready" ? eur.data.methodology.split.test_months : null;

  const churnSurvival = churn.status === "ready" ? churn.data.economics.survival_12 : null;
  const churnPeak = churn.status === "ready" ? churn.data.economics.peak_churn_month : null;
  const churnN = churn.status === "ready" ? churn.data.dataset.n : null;

  const eggsLags =
    granger.status === "ready"
      ? granger.data.heatmap.filter((row) => row.eggs_to_chickens.p < 0.05).length
      : null;
  const eggsFirstLag =
    granger.status === "ready"
      ? granger.data.heatmap.find((row) => row.eggs_to_chickens.p < 0.05)?.lag ?? null
      : null;

  const causalRel = causal.status === "ready" ? causal.data.summary.rel_effect_pct : null;
  const causalP = causal.status === "ready" ? causal.data.summary.p_value : null;

  const btcEnd =
    btc.status === "ready" ? btc.data.methodology.walk_forward.test_end["30d"] ?? null : null;
  const btcWindows =
    btc.status === "ready"
      ? Object.values(btc.data.methodology.walk_forward.windows).reduce((a, b) => a + b, 0)
      : 440;

  const flagships = projects.filter((p) => p.tier === 3 && p.slug !== "valor-up" && p.slug !== "datascience");

  const studied = [
    {
      to: "/analysis",
      n: "01",
      title: "EUR/USD thesis, re-run",
      value: repArdl ? fmt.pct(repArdl.direction_thesis, 1) : "—",
      foot: `against ${repWalk ? fmt.pct(repWalk.direction_thesis, 1) : "—"} for the walk`,
    },
    {
      to: "/analysis/btc",
      n: "02",
      title: "BTC/USD quantile forecasts",
      value: btcEnd ?? "—",
      foot: "last realised walk-forward target",
    },
    {
      to: "/analysis/churn",
      n: "03",
      title: "Customer churn survival",
      value: churnSurvival !== null ? fmt.pct(churnSurvival * 100, 1) : "—",
      foot: `month-12 retention, n = ${churnN ? fmt.int(churnN) : "—"}`,
    },
    {
      to: "/analysis/granger",
      n: "04",
      title: "Granger causality",
      value: eggsFirstLag !== null ? `${eggsFirstLag}–8` : "—",
      foot:
        eggsLags !== null
          ? `${eggsLags} of 8 lags reject at 5%, eggs → chickens`
          : "lags tested on first differences",
    },
    {
      to: "/analysis/causal",
      n: "05",
      title: "Facebook, March 2018",
      value: causalRel !== null ? `${causalRel > 0 ? "+" : ""}${causalRel.toFixed(2)}%` : "—",
      foot: `posterior tail p = ${causalP !== null ? causalP.toFixed(2) : "—"}`,
    },
  ];

  return (
    <>
      <section className="relative overflow-hidden border-b border-hairline">
        <div className="pointer-events-none absolute inset-0 grid-bg" aria-hidden />
        <div className="shell relative pb-14 pt-14 md:pb-16 md:pt-20">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(310px,0.6fr)] lg:items-start lg:gap-16">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Eyebrow>Economist · Systems engineer</Eyebrow>
                <span className="hidden h-3 w-px bg-hairline sm:block" />
                <span className="label">Borås, Sweden</span>
              </div>

              <h1 className="mt-7 max-w-[19ch] text-[clamp(2.35rem,4.6vw,3.95rem)]">
                I forecast currencies and build the software that uses them.
              </h1>

              <p className="mt-6 max-w-[52ch] text-[15.5px] leading-[1.72] text-muted">
                Economist by training, systems engineer by trade. I spent a thesis trying to beat the
                random walk on EUR/USD, and now I build AI operations platforms where an agent can
                draft anything and sign nothing.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/analysis" className="btn btn-primary">
                  Read the research
                  <span aria-hidden className="text-[13px]">
                    →
                  </span>
                </Link>
                <Link to="/projects" className="btn btn-ghost">
                  See what shipped
                </Link>
              </div>

              <dl className="mt-10 grid max-w-xl grid-cols-1 gap-x-8 gap-y-4 border-t border-hairline pt-5 sm:grid-cols-2">
                <div>
                  <dt className="label">Now</dt>
                  <dd className="mt-1 text-[12.5px] leading-snug text-ink">
                    CTO &amp; VP Business Development, Valor-Up
                  </dd>
                </div>
                <div>
                  <dt className="label">Also</dt>
                  <dd className="mt-1 text-[12.5px] leading-snug text-ink">
                    Founder, D-LabZ and KROPT Shape Up
                  </dd>
                </div>
              </dl>
            </div>

            <aside
              className="panel p-5 md:p-6"
              aria-label="Latest replication result"
            >
              <p className="label">EUR/USD · thesis re-run</p>

              <p className="kpi mt-5 text-[clamp(2.8rem,4.2vw,3.4rem)]">
                {repArdl ? fmt.pct(repArdl.direction_thesis, 1) : "—"}
              </p>
              <p className="mt-2 text-[11.5px] leading-snug text-muted">
                directional accuracy · {months ? `${months}-month holdout` : "holdout"}
              </p>

              <div className="mt-6 space-y-3.5">
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[12px] text-muted">ARDL(4,4,0,2,2,2)</span>
                    <span className="num font-mono text-[11.5px] text-ink">
                      {repArdl ? fmt.pct(repArdl.direction_thesis, 1) : "—"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-obsidian-3">
                    <div
                      className="h-full rounded-full bg-cyan"
                      style={{ width: `${repArdl ? repArdl.direction_thesis : 0}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[12px] text-muted">Random walk</span>
                    <span className="num font-mono text-[11.5px] text-ink">
                      {repWalk ? fmt.pct(repWalk.direction_thesis, 1) : "—"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-obsidian-3">
                    <div
                      className="h-full rounded-full bg-[#3b4a5c]"
                      style={{ width: `${repWalk ? repWalk.direction_thesis : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-dashed border-hairline pt-3">
                <span className="text-[11.5px] text-dim">Published in the thesis</span>
                <span className="num font-mono text-[11.5px] text-dim">
                  {repArdl?.published ? fmt.pct(repArdl.published.direction, 1) : "—"}
                </span>
              </div>

              <p className="mt-5 text-[11.5px] leading-relaxed text-dim">
                Rebuilt from first differences on the thesis's own 2018 split. The{" "}
                {extensions ?? 49}-month extension, the Diebold-Mariano test against the walk and the
                bootstrap intervals live in the dashboard, not in this card.
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-emerald">
                  {`Pesaran–Timmermann p = ${
                    repArdl?.pt_direction?.p != null ? repArdl.pt_direction.p.toFixed(3) : "—"
                  }`}
                </span>
                <Link
                  to="/analysis"
                  className="text-[12px] font-medium text-cyan transition-opacity hover:opacity-80"
                >
                  Read the test →
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </section>

      <Marquee items={["SELECTED WORK", "QUANTITATIVE RESEARCH", "APPLIED STATISTICS", "SYSTEMS ENGINEERING"]} />

      <section className="shell section">
        <WordReveal
          className="max-w-[30ch] text-[clamp(1.5rem,3vw,2.3rem)] font-semibold leading-[1.16] tracking-[-0.035em] text-ink"
          text="A forecast without its error bars is a rumour. Every model on this site ships with the test that decides whether the result means anything."
        />
      </section>

      <section className="shell section pt-0">
        <SectionHead
          eyebrow="Selected work"
          title="Two products with real users, and the research behind them."
          lead="The flagships pay rent. The analysis keeps me honest about what a model can actually claim."
          aside={
            <Link to="/projects" className="btn btn-ghost">
              All projects
            </Link>
          }
        />
        <div className="mt-4">
          {flagships.map((project, i) => (
            <EditorialCard
              key={project.slug}
              index={i + 1}
              title={project.name}
              tagline={project.tagline}
              status={project.status}
              href={project.href}
              meta={[
                { label: "Domain", value: project.role },
                { label: "Architecture", value: project.stack.slice(0, 2).join(" · ") },
                { label: "Year", value: "2025 — live" },
              ]}
              accent={i === 0 ? "cyan" : "emerald"}
            />
          ))}
        </div>
      </section>

      <section className="shell section pt-0">
        <SectionHead
          eyebrow="Five studies"
          title="Read the number, then read the test beside it."
          lead="Every module opens with the figure and the window it was computed on. The test that decides it is one click away."
          aside={
            <Link to="/analysis" className="btn btn-ghost">
              Open the dashboards
            </Link>
          }
        />
        <ol className="mt-4 border-t border-hairline">
          {studied.map((study) => (
            <li key={study.n} className="border-b border-hairline">
              <Link
                to={study.to}
                className="group grid grid-cols-[auto_1fr_auto] items-baseline gap-4 py-4 transition-colors hover:bg-white/[0.02] md:gap-6"
              >
                <span className="font-mono text-[10px] text-cyan">{study.n}</span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium tracking-[-0.015em] text-ink">
                    {study.title}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[10.5px] text-dim">
                    // {study.foot}
                  </span>
                </span>
                <span className="flex items-baseline gap-3">
                  <span className="num font-display text-[19px] font-semibold tracking-[-0.03em] text-ink">
                    {study.value}
                  </span>
                  <span
                    aria-hidden
                    className="text-[12px] text-dim transition-transform group-hover:translate-x-0.5 group-hover:text-cyan"
                  >
                    →
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="shell section pt-0">
        <div className="grid gap-x-10 gap-y-8 border-t border-hairline pt-8 md:grid-cols-3">
          <div>
            <p className="label">Discipline 01</p>
            <p className="mt-3 flex items-baseline gap-2">
              <Counter
                value={months ?? 24}
                suffix=" mo"
                className="font-display text-[clamp(2rem,3vw,2.6rem)] font-semibold tracking-[-0.04em] text-ink"
              />
              <span className="font-mono text-[10.5px] text-dim">out of sample</span>
            </p>
            <ul className="mt-4 space-y-1.5 font-mono text-[11px] text-dim">
              <li>
                <span className="text-cyan/70">//</span> ARDL + recursive windows
              </li>
              <li>
                <span className="text-cyan/70">//</span> 1,000 block-bootstrap paths
              </li>
            </ul>
          </div>
          <div>
            <p className="label">Discipline 02</p>
            <p className="mt-3 flex items-baseline gap-2">
              <Counter
                value={churnN ?? 7043}
                className="font-display text-[clamp(2rem,3vw,2.6rem)] font-semibold tracking-[-0.04em] text-ink"
              />
              <span className="font-mono text-[10.5px] text-dim">customers</span>
            </p>
            <ul className="mt-4 space-y-1.5 font-mono text-[11px] text-dim">
              <li>
                <span className="text-cyan/70">//</span> Kaplan-Meier by contract
              </li>
              <li>
                <span className="text-cyan/70">//</span> Cox PH, hazard peak month {churnPeak ?? "—"}
              </li>
            </ul>
          </div>
          <div>
            <p className="label">Discipline 03</p>
            <p className="mt-3 flex items-baseline gap-2">
              <Counter
                value={btcWindows}
                suffix="×"
                className="font-display text-[clamp(2rem,3vw,2.6rem)] font-semibold tracking-[-0.04em] text-ink"
              />
              <span className="font-mono text-[10.5px] text-dim">walk-forward windows</span>
            </p>
            <ul className="mt-4 space-y-1.5 font-mono text-[11px] text-dim">
              <li>
                <span className="text-cyan/70">//</span> Granite TTM-R3, fine-tuned
              </li>
              <li>
                <span className="text-cyan/70">//</span> P10–P90, three horizons
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="shell section pt-0">
        <SectionHead eyebrow="Method notes" title="The parts that are easy to get wrong." />
        <div className="mt-8">
          <Accordion entries={notes} />
        </div>
      </section>

      <section className="shell section pt-0">
        <div className="panel relative overflow-hidden p-8 md:p-12">
          <div className="pointer-events-none absolute inset-0 grid-bg opacity-70" aria-hidden />
          <div className="relative max-w-2xl">
            <Eyebrow>Next</Eyebrow>
            <h2 className="mt-4 text-[clamp(1.65rem,3.2vw,2.5rem)]">
              If you have a model nobody trusts, that is the interesting part.
            </h2>
            <p className="mt-4 max-w-[54ch] text-[14px] leading-relaxed text-muted">
              I take on forecasting, evaluation and agent-safety work. The first conversation is
              usually about what the current system cannot prove.
            </p>
            <a className="btn btn-primary mt-7" href="mailto:moaz.alhomsi@outlook.com">
              Start a conversation
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
