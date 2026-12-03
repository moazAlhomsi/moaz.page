import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { projects } from "../lib/content";
import { fmt, useApi } from "../lib/api";
import type { BtcArtifact, EurusdArtifact, SurvivalArtifact } from "../lib/types";
import ProjectCard from "../components/ProjectCard";
import { Eyebrow, SectionHead, Stat } from "../components/ui";

const principles = [
  {
    n: "01",
    title: "The number comes with its caveats",
    body:
      "A forecast without its error bars is a rumour. Every model on this site ships with the test window, the loss function and the p-value that decides whether the result means anything.",
  },
  {
    n: "02",
    title: "A boundary beats a promise",
    body:
      "In agent systems I put the approval gate at the action, not in the prompt. Sends, refunds and writes wait for a signature. The agent can prepare the work; it cannot decide to release it.",
  },
  {
    n: "03",
    title: "Ship it, then measure it",
    body:
      "I have kept Heroku apps alive since 2021 because they still do a job. The rebuild here moves the compute offline, so a page load never waits on a GPU.",
  },
];

function ResultBar({
  label,
  value,
  tone = "dim",
}: {
  label: string;
  value: number | undefined;
  tone?: "cyan" | "dim";
}) {
  const width = value === undefined ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12px] text-muted">{label}</span>
        <span className="num font-mono text-[11.5px] text-ink">
          {value === undefined ? "—" : fmt.pct(value, 1)}
        </span>
      </div>
      <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-obsidian-3">
        <div
          className={`h-full rounded-full ${tone === "cyan" ? "bg-cyan" : "bg-[#3b4a5c]"}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

export default function Home() {
  const eur = useApi<EurusdArtifact>("/analysis/eurusd/");
  const btc = useApi<BtcArtifact>("/analysis/btc/");
  const surv = useApi<SurvivalArtifact>("/analysis/studies/survival/");

  const ardl =
    eur.status === "ready"
      ? eur.data.fixed_split.table.find((r) => r.model.startsWith("ARDL"))
      : undefined;
  const rep = eur.status === "ready" ? eur.data.thesis_replication : undefined;
  const repArdl = rep?.table.find((r) => r.model === "ARDL");
  const repWalk = rep?.table.find((r) => r.model === "Random walk");
  const btcFt = btc.status === "ready" ? btc.data.metrics.ttm_finetuned : undefined;
  const months = rep?.n_test ?? null;
  const trials = eur.status === "ready" ? eur.data.methodology.xgboost.trials : null;
  const survP = surv.status === "ready" ? surv.data.logrank.p : null;
  const survMedian = surv.status === "ready" ? surv.data.median_survival : null;

  const flagships = projects.filter((p) => p.tier === 3).slice(0, 2);

  return (
    <>
      <section className="relative overflow-hidden border-b border-hairline">
        <div className="pointer-events-none absolute inset-0 grid-bg" aria-hidden />
        <div className="shell relative pb-14 pt-14 md:pb-16 md:pt-20">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1.4fr)_minmax(310px,0.6fr)] lg:items-start lg:gap-16">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Eyebrow>Economist · Systems engineer</Eyebrow>
                <span className="hidden h-3 w-px bg-hairline sm:block" />
                <span className="label">Borås, Sweden</span>
              </div>

              <h1 className="mt-7 max-w-[19ch] text-[clamp(2.35rem,4.6vw,3.95rem)]">
                I forecast currencies and build the software that uses them.
              </h1>

              <p className="mt-6 max-w-[52ch] text-[15.5px] leading-[1.72] text-muted">
                Economist by training, systems engineer by trade. I spent a thesis trying to beat
                the random walk on EUR/USD, and now I build AI operations platforms where an agent
                can draft anything and sign nothing.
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
            </motion.div>

            <motion.aside
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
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
                <ResultBar label="ARDL(4,4,0,2,2,2)" value={repArdl?.direction_thesis} tone="cyan" />
                <ResultBar label="Random walk" value={repWalk?.direction_thesis} />
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-dashed border-hairline pt-3">
                <span className="text-[11.5px] text-dim">Published in the thesis</span>
                <span className="num font-mono text-[11.5px] text-dim">
                  {repArdl?.published?.direction != null
                    ? fmt.pct(repArdl.published.direction, 1)
                    : "—"}
                </span>
              </div>

              <p className="mt-5 text-[11.5px] leading-relaxed text-dim">
                Rebuilt from first differences on the thesis's own split. The 2022-2026 extension
                sits below it, with the Diebold-Mariano p-value attached.
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-emerald">
                  Pesaran–Timmermann p ={" "}
                  {repArdl?.pt_direction?.p != null ? repArdl.pt_direction.p.toFixed(3) : "—"}
                </span>
                <Link
                  to="/analysis"
                  className="text-[12px] font-medium text-cyan transition-opacity hover:opacity-80"
                >
                  Read the test →
                </Link>
              </div>
            </motion.aside>
          </div>
        </div>
      </section>

      <section className="border-b border-hairline bg-obsidian-2/30">
        <div className="shell grid grid-cols-2 gap-x-8 gap-y-7 py-9 md:grid-cols-3">
          <Stat
            label="Out of sample"
            value={months ? `${months} mo` : "—"}
            note={rep ? `Thesis holdout, ${rep.test[0]} to ${rep.test[1]}` : "Thesis holdout"}
          />
          <Stat
            label="Optuna trials"
            value={trials ? fmt.int(trials) : "—"}
            note="XGBoost search, run on the GPU"
          />
          <Stat
            label="Products shipped"
            value={String(projects.length)}
            note={`${projects.filter((p) => p.tier === 1).length} on the Heroku stack`}
          />
        </div>
      </section>

      <section className="shell section">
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
        <div className="mt-9 grid gap-4 md:grid-cols-2">
          {flagships.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </div>
      </section>

      <section className="border-y border-hairline bg-obsidian-2/30">
        <div className="shell section">
          <SectionHead
            eyebrow="Research, live from the JSON"
            title="The 2020 thesis, re-run on its own holdout. Then extended six years."
            lead={
              rep
                ? `Nothing here is typed by hand. Django serves the artifact the Python scripts wrote, including the ${rep.n_test}-month replication.`
                : "Nothing here is typed by hand. Django serves the artifact the Python scripts wrote."
            }
            aside={
              <Link to="/analysis" className="btn btn-ghost">
                Open the dashboards
              </Link>
            }
          />
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            <div className="panel p-5">
              <p className="label">EUR/USD · 2022-2026 extension</p>
              <p className="kpi mt-5 text-[clamp(1.7rem,2.4vw,2.1rem)]">
                {ardl ? fmt.num(ardl.rmse, 4) : "—"}
              </p>
              <p className="mt-3 text-[12px] leading-relaxed text-muted">
                ARDL RMSE over the extension window. Directional accuracy{" "}
                <span className="font-mono text-ink">
                  {ardl ? fmt.pct(ardl.direction_accuracy, 1) : "—"}
                </span>
                , Diebold-Mariano p ={" "}
                <span className="font-mono text-ink">{ardl ? fmt.p(ardl.dm_vs_rw.p) : "—"}</span>{" "}
                against the random walk.
              </p>
            </div>
            <div className="panel p-5">
              <p className="label">BTC/USD · TTM-R3 fine-tuned</p>
              <p className="kpi mt-5 text-[clamp(1.7rem,2.4vw,2.1rem)]">
                {btcFt ? fmt.num(btcFt.mase, 3) : "—"}
              </p>
              <p className="mt-3 text-[12px] leading-relaxed text-muted">
                MASE over 30-day walk-forward windows. 80% interval coverage:{" "}
                <span className="font-mono text-ink">
                  {btcFt?.coverage_80 ? fmt.pct(btcFt.coverage_80, 0) : "—"}
                </span>
              </p>
            </div>
            <div className="panel p-5">
              <p className="label">Survival · log-rank</p>
              <p className="kpi mt-5 text-[clamp(1.7rem,2.4vw,2.1rem)]">
                {survP !== null ? survP.toFixed(4) : "—"}
              </p>
              <p className="mt-3 text-[12px] leading-relaxed text-muted">
                p-value for the sex difference in the NCCTG lung trial. Median survival{" "}
                {survMedian?.Male ?? "—"} days for men, {survMedian?.Female ?? "—"} for women.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="shell section">
        <SectionHead eyebrow="How I work" title="Three rules I keep breaking and then reinstating." />
        <div className="mt-9 grid gap-4 md:grid-cols-3">
          {principles.map((p) => (
            <div key={p.n} className="h-full border-t border-hairline pt-5">
              <p className="font-mono text-[10px] text-cyan">{p.n}</p>
              <h3 className="mt-3 text-[17px] font-semibold leading-snug tracking-[-0.02em]">
                {p.title}
              </h3>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">{p.body}</p>
            </div>
          ))}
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
