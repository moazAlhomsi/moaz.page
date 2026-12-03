import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { projects } from "../lib/content";
import { fmt, useApi } from "../lib/api";
import type { SurvivalArtifact } from "../lib/types";
import type { BtcArtifact, EurusdArtifact } from "../lib/types";
import ProjectCard from "../components/ProjectCard";
import { Eyebrow, Reveal, SectionHead, Stat } from "../components/ui";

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

export default function Home() {
  const eur = useApi<EurusdArtifact>("/analysis/eurusd/");
  const btc = useApi<BtcArtifact>("/analysis/btc/");
  const surv = useApi<SurvivalArtifact>("/analysis/studies/survival/");

  const ardl = eur.status === "ready" ? eur.data.fixed_split.table.find((r) => r.model.startsWith("ARDL")) : undefined;
  const rep = eur.status === "ready" ? eur.data.thesis_replication : undefined;
  const repArdl = rep?.table.find((r) => r.model === "ARDL");
  const repWalk = rep?.table.find((r) => r.model === "Random walk");
  const btcFt = btc.status === "ready" ? btc.data.metrics.ttm_finetuned : undefined;
  const months = rep?.n_test ?? (eur.status === "ready" ? eur.data.methodology.split.test_months : null);
  const survP = surv.status === "ready" ? surv.data.logrank.p : null;
  const survMedian = surv.status === "ready" ? surv.data.median_survival : null;

  const flagships = projects.filter((p) => p.tier === 3).slice(0, 2);

  return (
    <>
      <section className="relative overflow-hidden border-b border-hairline">
        <div className="pointer-events-none absolute inset-0 grid-bg" aria-hidden />
        <div className="shell relative grid gap-12 pb-16 pt-16 md:grid-cols-[1.55fr_1fr] md:pb-20 md:pt-24">
          <div>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            >
              <Eyebrow>Borås, Sweden · Open to hard problems</Eyebrow>
              <h1 className="mt-6 text-[clamp(2.6rem,6.2vw,4.6rem)] font-semibold">
                I forecast currencies
                <br />
                and build the software
                <br />
                <span className="text-cyan">that uses them.</span>
              </h1>
              <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-muted md:text-base">
                Economist by training, systems engineer by trade. I spent a thesis trying to beat
                the random walk on EUR/USD, and now I build AI operations platforms where an agent
                can draft anything and sign nothing.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/analysis" className="btn btn-primary">
                  Read the research
                  <span aria-hidden>→</span>
                </Link>
                <Link to="/projects" className="btn btn-ghost">
                  See what shipped
                </Link>
              </div>
            </motion.div>
          </div>

          <motion.aside
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="panel self-end p-5"
          >
            <div className="flex items-center justify-between">
              <p className="mono-label">Currently</p>
              <span className="flex items-center gap-1.5 font-mono text-[10px] text-emerald">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald" />
                LIVE
              </span>
            </div>
            <dl className="mt-5 space-y-4 text-[12.5px]">
              <div>
                <dt className="text-dim">CTO & VP Business Development</dt>
                <dd className="mt-0.5 text-ink">Valor-Up</dd>
              </div>
              <div>
                <dt className="text-dim">Founder</dt>
                <dd className="mt-0.5 text-ink">D-LabZ, KROPT Shape Up</dd>
              </div>
              <div>
                <dt className="text-dim">Toolchain</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-muted">
                  Django · React · PyTorch cu128 · XGBoost on GPU
                </dd>
              </div>
            </dl>
            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-hairline pt-4">
              <div>
                <p className="font-display text-xl font-semibold num">{months ?? "—"}</p>
                <p className="mono-label mt-1 text-[9px]">months out of sample</p>
              </div>
              <div>
                <p className="font-display text-xl font-semibold num">300</p>
                <p className="mono-label mt-1 text-[9px]">Optuna trials, GPU</p>
              </div>
            </div>
          </motion.aside>
        </div>

        <div className="shell relative border-t border-hairline py-6">
          <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
            <Stat label="Live products" value="7" note="D-LabZ, KROPT, five deployed apps" />
            <Stat label="Research artifacts" value="5" note="Computed offline, served as JSON" />
            <Stat label="GPU" value="5060 Ti" note="16 GB, sm_120, CUDA 12.8" />
            <Stat label="Languages" value="3" note="English, Arabic, Swedish" />
          </div>
        </div>
      </section>

      <section className="shell py-16 md:py-20">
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
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {flagships.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </div>
      </section>

      <section className="border-y border-hairline bg-obsidian-2/40">
        <div className="shell py-16 md:py-20">
          <SectionHead
            eyebrow="Research, live from the JSON"
            title="The 2020 thesis, re-run on its own holdout. Then extended six years."
            lead="Nothing here is typed by hand. Django serves the artifact the Python scripts wrote, including the 24-month replication."
            aside={
              <Link to="/analysis" className="btn btn-ghost">
                Open the dashboards
              </Link>
            }
          />
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <div className="panel p-5">
              <p className="mono-label">EUR/USD · 2020 thesis, re-run</p>
              <p className="mt-4 font-display text-3xl font-semibold num">
                {repArdl && repWalk ? `${fmt.pct(repArdl.direction_thesis, 0)} vs ${fmt.pct(repWalk.direction_thesis, 0)}` : "—"}
              </p>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                Directional accuracy on the thesis's 24-month holdout, published: 81% vs 45%.
                The 2022-2026 extension gives DM p ={" "}
                <span className="font-mono text-ink">{ardl ? fmt.p(ardl.dm_vs_rw.p) : "—"}</span>.
              </p>
            </div>
            <div className="panel p-5">
              <p className="mono-label">BTC/USD · TTM-R3 fine-tuned</p>
              <p className="mt-4 font-display text-3xl font-semibold num">
                {btcFt ? fmt.num(btcFt.mase, 3) : "—"}
              </p>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                MASE over 30-day walk-forward windows. 80% interval coverage:{" "}
                <span className="font-mono text-ink">
                  {btcFt?.coverage_80 ? fmt.pct(btcFt.coverage_80, 0) : "—"}
                </span>
              </p>
            </div>
            <div className="panel p-5">
              <p className="mono-label">Survival · log-rank</p>
              <p className="mt-4 font-display text-3xl font-semibold num">{survP !== null ? survP.toFixed(4) : "—"}</p>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                p-value for the sex difference in the NCCTG lung trial. Median survival{" "}
                {survMedian?.Male ?? "—"} days for men, {survMedian?.Female ?? "—"} for women.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="shell py-16 md:py-20">
        <SectionHead
          eyebrow="How I work"
          title="Three rules I keep breaking and then reinstating."
        />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {principles.map((p, i) => (
            <Reveal key={p.n} delay={i * 0.06}>
              <div className="panel h-full p-5">
                <p className="font-mono text-[10px] text-cyan">{p.n}</p>
                <h3 className="mt-3 text-[17px] font-semibold leading-snug">{p.title}</h3>
                <p className="mt-3 text-[13px] leading-relaxed text-muted">{p.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="shell pb-20">
        <div className="panel relative overflow-hidden p-8 md:p-12">
          <div className="pointer-events-none absolute inset-0 grid-bg opacity-60" aria-hidden />
          <div className="relative max-w-2xl">
            <Eyebrow>Next</Eyebrow>
            <h2 className="mt-4 text-[clamp(1.7rem,3.4vw,2.6rem)]">
              If you have a model nobody trusts, that is the interesting part.
            </h2>
            <p className="mt-4 text-[14px] leading-relaxed text-muted">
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
