type Table = Record<string, unknown>;

const TITLES: Record<string, string> = {
  "6.1_fundamental": "Fundamental model, levels",
  "6.2_random_walk": "Random walk, levels",
  "6.3_ardl": "ARDL(4,4,0,2,2,2)",
  "6.5_granger_rw": "Granger tests, random-walk model",
  "6.6_granger_ardl": "Granger tests, ARDL model",
  "6.7_crisis": "Crisis windows",
};

function asTable(value: unknown): Table {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Table)
    : {};
}

function num(value: unknown, digits = 4): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(digits);
}

function int(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "—";
}

/** A p-value that underflowed is reported as a bound, never as an exact zero. */
function pValue(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "—";
  if (n < 0.0001) return "< 0.0001";
  return n.toFixed(4);
}

function pair(value: unknown): [number, number] | null {
  if (Array.isArray(value) && value.length >= 2) {
    const a = Number(value[0]);
    const b = Number(value[1]);
    if (Number.isFinite(a) && Number.isFinite(b)) return [a, b];
  }
  return null;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-hairline/60 py-1 last:border-0">
      <dt className="font-mono text-[10.5px] text-dim">{label}</dt>
      <dd className="font-mono text-[10.5px] text-ink">{value}</dd>
    </div>
  );
}

function Block({ code, table }: { code: string; table: Table }) {
  const coefficients = (table.coef ?? {}) as Record<string, unknown>;
  const entries = Object.entries(coefficients);
  const crisis = code === "6.7_crisis" ? Object.entries(table) : [];
  const isGranger = code.startsWith("6.5") || code.startsWith("6.6");

  return (
    <div className="border-t border-hairline pt-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-cyan">
        Table {code.replace("_", " · ")}
      </p>
      <p className="mt-1 text-[12.5px] font-medium text-ink">{TITLES[code] ?? "Recomputed block"}</p>

      <dl className="mt-2">
        {code === "6.7_crisis"
          ? crisis.map(([window, value]) => {
              const cells = asTable(value);
              const ardl = pair(cells.ARDL);
              const fundamental = pair(cells.Fundamental);
              return (
                <div key={window} className="border-b border-hairline/60 py-1.5 last:border-0">
                  <dt className="text-[11px] text-ink">{window.replace(/_/g, " ")}</dt>
                  <dd className="mt-0.5 font-mono text-[10.5px] leading-relaxed text-muted">
                    ARDL: RMSE {ardl ? num(ardl[0]) : "—"} · direction{" "}
                    {ardl ? `${int(ardl[1])}%` : "—"}
                    <br />
                    Fundamental: RMSE {fundamental ? num(fundamental[0]) : "—"} · direction{" "}
                    {fundamental ? `${int(fundamental[1])}%` : "—"}
                  </dd>
                </div>
              );
            })
          : null}

        {isGranger &&
          Object.entries(table).map(([direction, value]) => (
            <Row
              key={direction}
              label={direction.replace("->", " → ")}
              value={pValue(value)}
            />
          ))}

        {code !== "6.7_crisis" && !isGranger && (
          <>
            <Row label="Observations" value={int(table.n)} />
            <Row label="R²" value={num(table.r2)} />
            <Row label="AIC" value={num(table.aic, 2)} />
            <Row label="Breusch–Godfrey p" value={pValue(table.bg_p)} />
            {table.f_p !== undefined && <Row label="F-test p" value={pValue(table.f_p)} />}
          </>
        )}
      </dl>

      {entries.length > 0 && (
        <dl className="mt-2 border-t border-hairline/60 pt-1">
          <p className="pb-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-dim">
            Coefficient (standard error)
          </p>
          {entries.map(([name, value]) => {
            const coefficientsPair = pair(value);
            return (
              <Row
                key={name}
                label={name.replace(/_/g, " ")}
                value={
                  coefficientsPair
                    ? `${num(coefficientsPair[0])} (${num(coefficientsPair[1])})`
                    : "—"
                }
              />
            );
          })}
        </dl>
      )}

      {code === "6.5_granger_rw" && (
        <p className="mt-2 text-[10.5px] leading-relaxed text-dim">
          F-test p-values on first differences. The row that rejects is the one that matters:
          ΔEURUSD does not lead the random walk.
        </p>
      )}
      {code === "6.6_granger_ardl" && (
        <p className="mt-2 text-[10.5px] leading-relaxed text-dim">
          Same tests on the ARDL residuals. Neither direction survives at 5%.
        </p>
      )}
      {code === "6.7_crisis" && (
        <p className="mt-2 text-[10.5px] leading-relaxed text-dim">
          RMSE in EUR/USD levels and directional hit rate inside each window, ARDL against the
          fundamental equation.
        </p>
      )}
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
        the random-walk benchmark, the Granger directions and the two crisis windows. Every number
        is read from{" "}
        <span className="font-mono text-[11px] text-ink">analysis_artifacts/eurusd_thesis.json</span>,
        computed on the ECB monthly panel; nothing here is typed in.
      </p>

      <div className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2">
        {entries.map(([key, table]) => (
          <Block key={key} code={key} table={asTable(table)} />
        ))}
      </div>
    </section>
  );
}
