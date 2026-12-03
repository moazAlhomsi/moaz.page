import { Link } from "react-router-dom";

export type EditorialMeta = { label: string; value: string };

/**
 * Oversized project card: underscore title, metadata rows, and a visual pane whose
 * inner plate scales on hover. The plate is drawn, so nothing waits on an image.
 */
export default function EditorialCard({
  index,
  title,
  tagline,
  meta,
  status,
  href,
  to,
  accent = "cyan",
}: {
  index: number;
  title: string;
  tagline: string;
  meta: EditorialMeta[];
  status: string;
  href?: string;
  to?: string;
  accent?: "cyan" | "emerald" | "amber";
}) {
  const accentText =
    accent === "emerald" ? "text-emerald" : accent === "amber" ? "text-amber" : "text-cyan";

  const body = (
    <div className="grid gap-6 md:grid-cols-[1.45fr_1fr] md:items-stretch">
      <div className="flex flex-col justify-between">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-[10px] text-dim">
              {String(index).padStart(2, "0")}
            </span>
            <span className={`flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] ${accentText}`}>
              <span className="h-1 w-1 rounded-full bg-current" />
              {status}
            </span>
          </div>
          <h3 className="mt-5 text-[clamp(1.7rem,3.4vw,2.7rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
            {title}
            <span className={accentText}>_</span>
          </h3>
          <p className="mt-3 max-w-[42ch] text-[13.5px] leading-relaxed text-muted">{tagline}</p>
        </div>

        <dl className="mt-8 border-t border-hairline">
          {meta.map((row) => (
            <div
              key={row.label}
              className="flex items-baseline justify-between gap-4 border-b border-hairline py-2.5"
            >
              <dt className="label">{row.label}</dt>
              <dd className="text-right font-mono text-[11px] text-ink">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-hairline bg-obsidian">
        <div className="editorial-visual absolute inset-0 grid-bg">
          <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_80%_0%,rgba(46,211,232,0.14),transparent_60%)]" />
        </div>
        <span
          aria-hidden
          className="editorial-visual absolute bottom-2 right-3 font-display text-[clamp(4rem,9vw,7rem)] font-semibold leading-none tracking-[-0.06em] text-ink/[0.08]"
        >
          {String(index).padStart(2, "0")}
        </span>
        <span className="absolute bottom-4 left-4 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/70">
          Open →
        </span>
      </div>
    </div>
  );

  const shell = "group block border-t border-hairline py-8 md:py-10";

  if (to) {
    return (
      <Link to={to} className={shell}>
        {body}
      </Link>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={shell}
    >
      {body}
    </a>
  );
}
