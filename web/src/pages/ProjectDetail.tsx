import { Link, useParams } from "react-router-dom";
import { projects } from "../lib/content";
import { Eyebrow } from "../components/ui";
import NotFound from "./NotFound";

export default function ProjectDetail() {
  const { slug } = useParams();
  const project = projects.find((p) => p.slug === slug);

  if (!project) return <NotFound />;

  const index = projects.findIndex((p) => p.slug === project.slug);
  const next = projects[(index + 1) % projects.length];
  const prev = projects[(index - 1 + projects.length) % projects.length];
  const embeddable = Boolean(project.href) && project.tier < 3;

  return (
    <div className="shell section">
      <Link to="/projects" className="label transition-colors hover:text-ink">
        ← All projects
      </Link>

      <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
        <div>
          <Eyebrow>{project.status} · {project.role}</Eyebrow>
          <h1 className="mt-4 text-[clamp(2rem,3.6vw,3rem)]">{project.name}</h1>
          <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-muted">{project.body}</p>

          <dl className="mt-8 grid gap-x-8 gap-y-4 border-t border-hairline pt-5 sm:grid-cols-2">
            <div>
              <dt className="label">Role</dt>
              <dd className="mt-1 text-[12.5px] text-ink">{project.role}</dd>
            </div>
            <div>
              <dt className="label">Status</dt>
              <dd className="mt-1 text-[12.5px] text-ink">{project.status}</dd>
            </div>
            {project.facts.map((fact) => (
              <div key={fact}>
                <dt className="label">Fact</dt>
                <dd className="mt-1 text-[12.5px] text-ink">{fact}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-6">
            <p className="label">Stack</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {project.stack.map((item) => (
                <li key={item} className="chip">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            {project.href && (
              <a className="btn btn-primary" href={project.href} target="_blank" rel="noreferrer">
                Open in a new tab
              </a>
            )}
            {project.repo && (
              <a className="btn btn-ghost" href={project.repo} target="_blank" rel="noreferrer">
                Source
              </a>
            )}
          </div>
        </div>

        {embeddable ? (
          <section className="panel overflow-hidden" aria-label={`${project.name} live app`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
                Live app · computed on its own host
              </p>
              {project.href && (
                <a
                  className="text-[11.5px] font-medium text-cyan transition-opacity hover:opacity-80"
                  href={project.href}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open full screen →
                </a>
              )}
            </div>
            <iframe
              src={project.href}
              title={`${project.name} live app`}
              loading="lazy"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
              className="h-[560px] w-full bg-obsidian-2"
            />
            <p className="border-t border-hairline px-4 py-3 text-[11px] leading-relaxed text-dim">
              The app runs on its own host and streams its page into this frame. This site only
              hosts the frame; the model on the other side does its own compute. If the frame stays
              blank, the free dyno is asleep or gone — the same model is retrained from source in
              the repository.
            </p>
          </section>
        ) : (
          <section className="panel p-5" aria-label={`${project.name} artefacts`}>
            <p className="label">Where the work lives</p>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              {project.repo
                ? "The code is in the repository linked on this page. The numbers behind the tagline were computed in that repo, not on this site."
                : "This is a closed product; the public description is all that exists outside the company."}
            </p>
          </section>
        )}
      </div>

      <nav className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-6">
        <Link to={`/projects/${prev.slug}`} className="group text-[12.5px] text-muted transition-colors hover:text-ink">
          <span className="label block">Previous</span>
          <span className="mt-1 block font-medium text-ink transition-transform group-hover:-translate-x-0.5">
            ← {prev.name}
          </span>
        </Link>
        <Link
          to={`/projects/${next.slug}`}
          className="group text-right text-[12.5px] text-muted transition-colors hover:text-ink"
        >
          <span className="label block">Next</span>
          <span className="mt-1 block font-medium text-ink transition-transform group-hover:translate-x-0.5">
            {next.name} →
          </span>
        </Link>
      </nav>
    </div>
  );
}
