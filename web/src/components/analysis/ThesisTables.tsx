const TITLES: Record<string, string> = {
  "6.1_fundamental": "Fundamental model, levels",
  "6.2_random_walk": "Random walk, levels",
  "6.3_ardl": "ARDL(4,4,0,2,2,2)",
  "6.5_granger_rw": "Granger tests, random-walk model",
  "6.6_granger_ardl": "Granger tests, ARDL model",
  "6.7_crisis": "Crisis windows",
};

const NOTES: Record<string, string> = {
  "6.1_fundamental": "In-sample fit of the five-regressor fundamental equation.",
  "6.2_random_walk": "The benchmark: last month's rate, nothing else.",
  "6.3_ardl": "The thesis specification, re-estimated on the same panel.",
  "6.5_granger_rw": "F-test p-values, both directions. The bottom row is the one that matters.",
  "6.6_granger_ardl": "Same tests on the ARDL residuals: the fundamental block adds no lead.",
  "6.7_crisis": "RMSE and directional hit rate inside each crisis window.",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fmtValue(value: unknown): string {
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? value.toLocaleString("en-US")
      : value.toFixed(4);
  }
  if (Array.isArray(value) && value.every((item) => typeof item === "number")) {
    return (value as number[]).map((n) => (Number.isInteger(n) ? n : n.toFixed(4))).join(" / ");
  }
  return String(value);
}

function Row({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-hairline/60 py-1 last:border-0">
      <dt className="font-mono text-[10.5px] text-dim">{label}</dt>
      <dd className="font-mono text-[10.5px] text-ink">{fmtValue(value)}</dd>
    </div>
  );
}

export default function ThesisTables({ tables }: { tables: Record<string, unknown> }) {
  const entries = Object.entries(tables).filter(([key]) => key !== "6.4_measurements");

  return (
    <section className="panel p-5">
      <p className="label">Tables 6.1–6.7 · recomputed against the thesis</p>
      <p className="mt-2 max-w-[64ch] text-[12.5px] leading-relaxed text-muted">
        Table 6.4 sits above. The other six are the specification checks behind it: in-sample fit,
        the random-walk benchmark, the Granger directions and the two crisis windows. Every value is
        read from{" "}
        <span className="font-mono text-[11px] text-ink">analysis_artifacts/eurusd_thesis.json</span>,
        computed on the ECB monthly panel; nothing here is typed in.
      </p>

      <div className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2">
        {entries.map(([key, table]) => (
          <div key={key} className="border-t border-hairline pt-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-cyan">
              Table {key.replace("_", " · ")}
            </p>
            <p className="mt-1 text-[12.5px] font-medium text-ink">{TITLES[key] ?? "Recomputed block"}</p>
            <dl className="mt-2">
              {isRecord(table)
                ? Object.entries(table).flatMap(([field, value]) =>
                    isRecord(value)
                      ? Object.entries(value).map(([inner, innerValue]) => (
                          <Row key={`${field}.${inner}`} label={`${field} · ${inner}`} value={innerValue} />
                        ))
                      : [<Row key={field} label={field} value={value} />],
                  )
                : [<Row key="value" label="value" value={table} />]}
            </dl>
            {NOTES[key] && (
              <p className="mt-2 text-[10.5px] leading-relaxed text-dim">{NOTES[key]}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
