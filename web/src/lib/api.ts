import { useEffect, useState } from "react";

const BASE = "/api";

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return (await res.json()) as T;
}

export type Async<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; error: string };

export function useApi<T>(path: string): Async<T> {
  const [state, setState] = useState<Async<T>>({ status: "loading" });
  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    getJson<T>(path)
      .then((data) => alive && setState({ status: "ready", data }))
      .catch((err: Error) => alive && setState({ status: "error", error: err.message }));
    return () => {
      alive = false;
    };
  }, [path]);
  return state;
}

export const fmt = {
  num(value: number, digits = 2): string {
    if (!Number.isFinite(value)) return "n/a";
    return value.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  },
  pct(value: number, digits = 1): string {
    if (!Number.isFinite(value)) return "n/a";
    return `${value.toFixed(digits)}%`;
  },
  p(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return "n/a";
    if (value < 0.0001) return "<0.0001";
    return value.toFixed(4);
  },
  int(value: number): string {
    return Math.round(value).toLocaleString("en-US");
  },
  compact(value: number): string {
    return Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  },
};
