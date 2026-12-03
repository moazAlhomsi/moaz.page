import type { ReactNode } from "react";

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="label flex items-center gap-2">
      <span className="h-1 w-1 rounded-full bg-cyan/80" />
      {children}
    </p>
  );
}

export function SectionHead({
  eyebrow,
  title,
  lead,
  aside,
}: {
  eyebrow: string;
  title: string;
  lead?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="border-t border-hairline pt-5">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 className="mt-4 text-[clamp(1.55rem,2.6vw,2.15rem)]">{title}</h2>
          {lead && <p className="mt-3 max-w-[54ch] text-[14px] leading-relaxed text-muted">{lead}</p>}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div>
      <p className="label">{label}</p>
      <p className="kpi mt-2.5 text-[clamp(1.5rem,2.2vw,1.85rem)]">{value}</p>
      {note && <p className="mt-1.5 text-[11.5px] leading-snug text-dim">{note}</p>}
    </div>
  );
}

export function ChartFrame({
  title,
  caption,
  children,
  actions,
}: {
  title: string;
  caption?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="panel min-w-0 p-4 md:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
          {caption && <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted">{caption}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function Toggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-obsidian-2 p-1">
      {label && <span className="px-2 text-[10px] uppercase tracking-wider text-dim">{label}</span>}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
            value === o.value ? "bg-obsidian-3 text-ink" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DataNote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 font-mono text-[10px] leading-relaxed text-dim">{children}</p>
  );
}

export function Loading({ label = "Loading artifact" }: { label?: string }) {
  return (
    <div className="panel flex h-64 items-center justify-center">
      <div className="flex items-center gap-3 text-[12px] text-muted">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan" />
        {label}
      </div>
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-amber/30 bg-amber/5 p-4 text-[12px] text-amber">
      Could not load this artifact: {message}. The JSON files live in analysis_artifacts/ and are
      served by the Django API.
    </div>
  );
}

export const chartColors = {
  cyan: "#2ED3E8",
  emerald: "#34D399",
  amber: "#F5B84B",
  muted: "#64748B",
  line: "#1A2431",
  ink: "#E9EFF6",
};

export const axisProps = {
  tick: { fill: "#7C8FA4", fontSize: 10, fontFamily: "JetBrains Mono, monospace" },
  stroke: "#1A2431",
} as const;

export const tooltipStyle = {
  backgroundColor: "#0B1118",
  border: "1px solid #1A2431",
  borderRadius: 10,
  fontSize: 11,
  color: "#E9EFF6",
} as const;
