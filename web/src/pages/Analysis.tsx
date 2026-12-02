import { useNavigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
import EurusdPanel from "../components/analysis/EurusdPanel";
import BtcPanel from "../components/analysis/BtcPanel";
import StudiesPanel from "../components/analysis/StudiesPanel";
import { Eyebrow } from "../components/ui";

const tabs = [
  { id: "thesis", label: "EUR/USD thesis", note: "2020 vs 2026" },
  { id: "btc", label: "BTC × TTM-R3", note: "quantile forecasts" },
  { id: "studies", label: "Applied studies", note: "survival, Granger, causal" },
] as const;

type TabId = (typeof tabs)[number]["id"];

export default function Analysis() {
  const { tab } = useParams();
  const navigate = useNavigate();
  const active: TabId = tabs.some((t) => t.id === tab) ? (tab as TabId) : "thesis";

  return (
    <>
      <section className="relative overflow-hidden border-b border-hairline">
        <div className="pointer-events-none absolute inset-0 grid-bg" aria-hidden />
        <div className="shell relative py-16 md:py-20">
          <Eyebrow>Research · computed offline, served as JSON</Eyebrow>
          <h1 className="mt-5 max-w-3xl text-[clamp(2.3rem,5vw,3.8rem)] font-semibold">
            The numbers, with the test that decides whether they mean anything.
          </h1>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted">
            Three research programmes ran on a local RTX 5060 Ti and exported the results you see
            here. The browser never touches a GPU, and no figure on this page is typed by hand.
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(t.id === "thesis" ? "/analysis" : `/analysis/${t.id}`)}
                className={`group rounded-lg border px-4 py-3 text-left transition-colors ${
                  active === t.id
                    ? "border-cyan/40 bg-cyan/[0.06]"
                    : "border-hairline bg-obsidian-2/60 hover:border-[#33465c]"
                }`}
                aria-pressed={active === t.id}
              >
                <span className={`block text-[13px] font-medium ${active === t.id ? "text-ink" : "text-muted"}`}>
                  {t.label}
                </span>
                <span className="mt-0.5 block font-mono text-[9.5px] uppercase tracking-wider text-dim">
                  {t.note}
                </span>
              </button>
            ))}
          </div>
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
          {active === "studies" && <StudiesPanel />}
        </motion.div>
      </section>

      <section className="shell pb-16">
        <div className="panel-flat p-6">
          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <p className="mono-label">How the artifacts are built</p>
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
                Python scripts in analysis_pipelines fetch raw data, fit the models and write JSON
                into analysis_artifacts. They are reproducible from a clean clone, given network
                access to FRED, the ECB, CFTC, Binance and Yahoo Finance.
              </p>
            </div>
            <div>
              <p className="mono-label">What the API does</p>
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
                Django reads the JSON files once, caches them in memory and serves them with an
                ETag. A browser refresh is cheap, and a GPU is never in the request path.
              </p>
            </div>
            <div>
              <p className="mono-label">What this is not</p>
              <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
                Not investment advice, and not a claim that a 49-month window settles a question
                about exchange rates. It is a record of what the models did on data they had not
                seen.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
