import { Link } from "react-router-dom";
import type { Project } from "../lib/content";

const statusTone: Record<Project["status"], string> = {
  LIVE: "text-emerald",
  UPGRADED: "text-cyan",
  "COMING UP": "text-amber",
};

export default function ProjectCard({
  project,
  onOpen,
}: {
  project: Project;
  onOpen?: (p: Project) => void;
}) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="label">{project.role}</p>
          <h3 className="mt-2 text-[18px] font-semibold tracking-[-0.02em]">{project.name}</h3>
        </div>
        <span
          className={`flex shrink-0 items-center gap-1.5 pt-1 font-mono text-[9px] uppercase tracking-[0.14em] ${statusTone[project.status]}`}
        >
          <span className="h-1 w-1 rounded-full bg-current" />
          {project.status}
        </span>
      </div>

      <p className="mt-3 text-[13px] leading-relaxed text-muted">{project.tagline}</p>

      <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 font-mono text-[10px] text-dim">
        {project.facts.map((f) => (
          <li key={f} className="flex items-center gap-1.5">
            <span className="h-0.5 w-0.5 rounded-full bg-cyan/70" />
            {f}
          </li>
        ))}
      </ul>

      <div className="mt-6 flex items-center justify-between border-t border-hairline pt-3.5">
        <span className="font-mono text-[10px] text-dim">{project.stack.slice(0, 2).join(" · ")}</span>
        <span className="text-[11.5px] text-cyan">Open →</span>
      </div>
    </>
  );

  if (onOpen) {
    return (
      <button
        id={project.slug}
        type="button"
        onClick={() => onOpen(project)}
        className="panel group w-full scroll-mt-20 p-5 text-left transition-colors hover:border-[#2a3644]"
      >
        {inner}
      </button>
    );
  }

  return (
    <Link
      to={`/projects#${project.slug}`}
      id={project.slug}
      className="panel group block scroll-mt-20 p-5 transition-colors hover:border-[#2a3644]"
    >
      {inner}
    </Link>
  );
}
