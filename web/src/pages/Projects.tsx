import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { layers, projects, type Project } from "../lib/content";
import ProjectCard from "../components/ProjectCard";
import { Eyebrow, SectionHead } from "../components/ui";

function Drawer({ project, onClose }: { project: Project | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = project ? "hidden" : "";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [project, onClose]);

  return (
    <AnimatePresence>
      {project && (
        <motion.div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${project.name} details`}
            className="h-full w-full max-w-lg overflow-y-auto border-l border-hairline bg-obsidian-2 p-6 md:p-8"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="mono-label">{project.role}</p>
                <h2 className="mt-3 text-3xl font-semibold">{project.name}</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="grid h-9 w-9 place-items-center rounded-md border border-hairline text-muted hover:text-ink"
                aria-label="Close details"
              >
                ×
              </button>
            </div>

            <p className="mt-6 text-[15px] leading-relaxed text-ink/90">{project.body}</p>

            <dl className="mt-8 grid grid-cols-2 gap-4 border-y border-hairline py-5">
              {project.facts.map((f) => (
                <div key={f}>
                  <dt className="mono-label text-[9px]">Fact</dt>
                  <dd className="mt-1 text-[12px] text-ink">{f}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-6">
              <p className="mono-label">Stack</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {project.stack.map((s) => (
                  <li key={s} className="chip">
                    {s}
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              {project.href && (
                <a className="btn btn-primary" href={project.href} target="_blank" rel="noreferrer">
                  Open live site
                </a>
              )}
              {project.repo && (
                <a className="btn btn-ghost" href={project.repo} target="_blank" rel="noreferrer">
                  Source
                </a>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function LayerExplorer() {
  const [active, setActive] = useState(layers[0].id);
  const layer = layers.find((l) => l.id === active) ?? layers[0];

  return (
    <div className="mt-8 grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="panel-flat overflow-hidden">
        <ol>
          {layers.map((l, i) => {
            const isActive = l.id === active;
            return (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => setActive(l.id)}
                  className={`flex w-full items-start gap-3 border-b border-hairline px-4 py-3.5 text-left transition-colors last:border-0 ${
                    isActive ? "bg-amber/[0.06]" : "hover:bg-obsidian-3/50"
                  }`}
                  aria-current={isActive ? "true" : undefined}
                >
                  <span
                    className={`mt-0.5 font-mono text-[10px] ${isActive ? "text-amber" : "text-dim"}`}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    <span className={`block text-[13px] font-medium ${isActive ? "text-ink" : "text-muted"}`}>
                      {l.name}
                    </span>
                    <span className="mt-0.5 block font-mono text-[9.5px] leading-snug text-dim">
                      {l.subsystem}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="panel relative min-h-[320px] p-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={layer.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
          >
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-amber" />
              <p className="mono-label text-amber">Layer {layers.findIndex((l) => l.id === layer.id) + 1} of 7</p>
            </div>
            <h3 className="mt-4 text-2xl font-semibold">{layer.name}</h3>
            <p className="mt-1 font-mono text-[11px] text-cyan">{layer.subsystem}</p>
            <p className="mt-5 max-w-xl text-[14px] leading-relaxed text-muted">{layer.claim}</p>

            <div className="mt-7 grid gap-3 sm:grid-cols-3">
              {layer.controls.map((c) => (
                <div key={c} className="rounded-lg border border-hairline bg-obsidian px-3 py-2.5">
                  <p className="font-mono text-[10px] leading-snug text-ink/80">{c}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-3 border-t border-hairline pt-4">
              <span className="mono-label text-[9px]">Invariant</span>
              <span className="font-mono text-[11px] text-amber">{layer.metric}</span>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function Projects() {
  const [open, setOpen] = useState<Project | null>(null);
  const flagshipSlugs = ["d-labz", "kropt"];
  const flagships = projects.filter((p) => flagshipSlugs.includes(p.slug));
  const heroku = projects.filter((p) => p.tier === 1);

  return (
    <>
      <section className="relative overflow-hidden border-b border-hairline">
        <div className="pointer-events-none absolute inset-0 grid-bg" aria-hidden />
        <div className="shell relative py-16 md:py-20">
          <Eyebrow>Selected work · 2021 to 2026</Eyebrow>
          <h1 className="mt-5 max-w-3xl text-[clamp(2.3rem,5vw,3.8rem)] font-semibold">
            Seven products in production. One system still on the bench.
          </h1>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-muted">
            The live products are run by real teams. The four Heroku apps were built between 2021
            and 2023 for coursework and consulting, and I keep them online because people still
            use them. The last card is research I am not ready to sell.
          </p>
        </div>
      </section>

      <section className="shell py-14">
        <SectionHead
          eyebrow="Flagships"
          title="Products I own and operate."
          lead="Both are multi-tenant, both take payments, and both keep the model on a short leash."
        />
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {flagships.map((p) => (
            <ProjectCard key={p.slug} project={p} onOpen={setOpen} />
          ))}
        </div>
      </section>

      <section className="border-y border-hairline bg-obsidian-2/40">
        <div className="shell py-14">
          <SectionHead
            eyebrow="Tier 1 · heroku-26"
            title="The four apps moved to the current Heroku stack."
            lead="Same apps, same data, new runtime. Python 3.12, pinned requirements, no buildpacks that have been retired."
            aside={
              <span className="chip border-cyan/30 text-cyan">stack upgraded</span>
            }
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {heroku.map((p) => (
              <ProjectCard key={p.slug} project={p} onOpen={setOpen} />
            ))}
          </div>
          <p className="mt-6 max-w-2xl text-[12px] leading-relaxed text-dim">
            The exact commits and the one-line stack refresh command are in the handoff log. Each
            app was booted locally and exercised before the push.
          </p>
        </div>
      </section>

      <section className="shell py-14" id="coming-up">
        <div className="rounded-2xl border border-amber/25 bg-amber/[0.03] p-6 md:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-md border border-amber/40 bg-amber/10 px-2 py-1 font-mono text-[10px] tracking-[0.12em] text-amber">
              COMING UP · R&D
            </span>
            <span className="font-mono text-[10px] text-dim">Not for sale. Not deployed.</span>
          </div>
          <h2 className="mt-5 max-w-3xl text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold">
            Air-Gapped Enterprise Cyber-Defense Fabric
          </h2>
          <p className="mt-4 max-w-3xl text-[14px] leading-relaxed text-muted">
            Neuro-symbolic AppSec, autonomous pentesting and automated remediation, built to run
            inside a tenant boundary with no outbound dependency. Seven layers, each one with an
            invariant the layer below cannot fake. Alarm aggregators stop at the alert; this design
            stops at a patch with a test that proves it.
          </p>
          <LayerExplorer />
          <p className="mt-4 max-w-2xl text-[11px] leading-relaxed text-dim">
            The comparison point is the current class of AppSec products that aggregate scanner
            alerts into a risk score. This architecture treats a finding as a hypothesis that needs
            a trigger, a patch and a regression test before it counts.
          </p>
        </div>
      </section>

      <Drawer project={open} onClose={() => setOpen(null)} />
    </>
  );
}
