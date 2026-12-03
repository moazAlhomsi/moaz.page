import { Link, useParams } from "react-router-dom";
import { motion } from "motion/react";
import EurusdPanel from "../components/analysis/EurusdPanel";
import BtcPanel from "../components/analysis/BtcPanel";
import ChurnPanel from "../components/analysis/ChurnPanel";
import GrangerPanel from "../components/analysis/GrangerPanel";
import CausalPanel from "../components/analysis/CausalPanel";
import { Eyebrow } from "../components/ui";

const tabs = [
  { id: "thesis", label: "EUR/USD thesis", note: "2020 vs 2026" },
  { id: "btc", label: "BTC forecasts", note: "TTM-R3 · 3 horizons" },
  { id: "churn", label: "Churn survival", note: "business retention" },
  { id: "granger", label: "Granger causality", note: "eggs & chickens" },
  { id: "causal", label: "Facebook 2018", note: "CausalImpact" },
] as const;

type TabId = (typeof tabs)[number]["id"];

export default function Analysis() {
  const { tab } = useParams();
  const active: TabId = tabs.some((t) => t.id === tab) ? (tab as TabId) : "thesis";

  return (
    <>
      <section className="relative overflow-hidden border-b border-hairline">
        <div className="pointer-events-none absolute inset-0 grid-bg" aria-hidden />
        <div className="shell relative pb-6 pt-14 md:pt-20">
          <Eyebrow>Research · five studies, computed offline</Eyebrow>
          <h1 className="mt-5 max-w-[26ch] text-[clamp(2.2rem,4.6vw,3.4rem)]">
            The numbers, with the test that decides whether they mean anything.
          </h1>
          <p className="mt-5 max-w-[56ch] text-[15.5px] leading-[1.72] text-muted">
            Five programmes ran on a local RTX 5060 Ti and exported the results you see here. The
            browser never touches a GPU, and no figure on this page is typed by hand.
          </p>

          <nav
            aria-label="Research programmes"
            className="mt-10 flex gap-6 overflow-x-auto border-b border-hairline"
          >
            {tabs.map((t) => {
              const isActive = active === t.id;
              return (
                <Link
                  key={t.id}
                  to={t.id === "thesis" ? "/analysis" : `/analysis/${t.id}`}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative shrink-0 pb-3 transition-colors ${
                    isActive ? "text-ink" : "text-muted hover:text-ink"
                  }`}
                >
                  <span className="block whitespace-nowrap text-[13px] font-medium tracking-[-0.01em]">
                    {t.label}
                  </span>
                  <span className="mt-1 block whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.12em] text-dim">
                    {t.note}
                  </span>
                  <span
                    aria-hidden
                    className={`absolute inset-x-0 bottom-0 h-[2px] ${
                      isActive ? "bg-ink" : "bg-transparent"
                    }`}
                  />
                </Link>
              );
            })}
          </nav>
        </div>
      </section>

      <section className="shell py-8 md:py-10">
        <motion.div
          key={active}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          {active === "thesis" && <EurusdPanel />}
          {active === "btc" && <BtcPanel />}
          {active === "churn" && <ChurnPanel />}
          {active === "granger" && <GrangerPanel />}
          {active === "causal" && <CausalPanel />}
        </motion.div>
      </section>

      <section className="shell pb-20">
        <div className="grid gap-x-10 gap-y-8 border-t border-hairline pt-8 md:grid-cols-3">
          <div>
            <p className="label">How the artifacts are built</p>
            <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
              Python scripts in analysis_pipelines fetch raw data, fit the models and write JSON into
              analysis_artifacts. They are reproducible from a clean clone, given network access to
              FRED, the ECB, CFTC, Binance, Yahoo Finance and the IBM Telco sample.
            </p>
          </div>
          <div>
            <p className="label">What the API does</p>
            <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
              Django reads the JSON files once, caches them in memory and serves them with an ETag. A
              browser refresh is cheap, and a GPU is never in the request path.
            </p>
          </div>
          <div>
            <p className="label">What this is not</p>
            <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
              Not investment advice, and not a claim that a 49-month window settles a question about
              exchange rates. It is a record of what the models did on data they had not seen.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
