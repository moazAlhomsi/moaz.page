export type SeriesPoint = { period: string; value: number };
export type DatePoint = { date: string; close: number };

export type FixedSplitRow = {
  model: string;
  rmse: number;
  mae: number;
  mase: number;
  direction_accuracy: number;
  dm_vs_rw: { stat: number | null; p: number | null };
  pt_direction: { stat: number | null; p: number | null };
  n: number;
};

export type FanRow = {
  target: string;
  forecast: number;
  actual: number;
  p05: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
};

export type ThesisReplicationRow = {
  model: string;
  rmse: number;
  mae: number;
  direction_thesis: number;
  direction_sign: number;
  n: number;
  published: { rmse: number; direction: number } | null;
  pt_direction: { stat: number | null; p: number | null };
  delta_rmse?: number;
  delta_direction?: number;
  note?: string;
};

export type ThesisReplication = {
  source: string;
  train: [string, string];
  test: [string, string];
  n_train: number;
  n_test: number;
  ardl_spec: string;
  xgboost_spec: string;
  direction_rule: string;
  table: ThesisReplicationRow[];
  forecasts: {
    period: string;
    actual: number;
    ardl: number;
    random_walk: number;
    xgboost: number;
    fundamental: number;
  }[];
  ardl_fit: { n: number; r2: number; aic: number };
  fundamental_fit: { n: number; r2: number };
  lagged: { ardl_direction: number; xgboost_direction: number; n: number };
  headline: string;
  caveats: string[];
};

export type EurusdArtifact = {
  generated_at: string;
  methodology: {
    split: { train: [string, string]; test: [string, string]; test_months: number };
    thesis_split?: { train: [string, string]; test: [string, string]; test_months: number };
    extension_excludes?: string[];
    features: Record<string, string>;
    dropped_features: string[];
    ardl_spec: string;
    bootstrap: string;
    xgboost: { trials: number; seeds: number; cv: string; device: string; tree_method: string };
  };
  series: { eurusd: SeriesPoint[] };
  fixed_split: {
    common_window?: {
      start: string;
      end: string;
      months: number;
      panel_start: string;
      panel_end: string;
      panel_months: number;
    };
    table: FixedSplitRow[];
    actual: SeriesPoint[];
    forecasts: Record<"ardl" | "fundamental" | "xgboost" | "random_walk", SeriesPoint[]>;
    ardl_coefficients: { term: string; coef: number; se: number; p: number }[];
    ardl_fit: { n: number; r2: number; aic: number; f_p: number };
    fundamental_fit: { n: number; r2: number; aic: number };
    xgboost: {
      best_params: Record<string, number>;
      cv_mae: number;
      trials: number;
      tune_seconds: number;
      conformal_q90: number;
      shap: { feature: string; mean_abs_shap: number }[];
      shap_sample: { i: number; values: Record<string, number> }[];
    };
  };
  recursive: { summary: Record<string, { n: number; rmse: number; mae: number; mase: number; direction_accuracy: number }>; fan: Record<string, FanRow[]>; rows: unknown[] };
  stability: { origin: string; [k: string]: number | string }[];
  regimes: {
    regime: string;
    n: number;
    [k: string]: unknown;
  }[];
  granger: Record<string, Record<string, { F: number | null; p: number | null }>>;
  thesis_baseline: {
    source: string;
    tables: {
      "6.4_measurements": {
        econometrics: Record<string, { rmse: number; direction: number }>;
        xgboost: Record<string, { rmse: number; direction: number }>;
      };
      [k: string]: unknown;
    };
  };
  thesis_replication: ThesisReplication;
};

export type Manifest = {
  artifacts: {
    id: string;
    title: string;
    generated_at: string;
    size_bytes: number;
    endpoint: string;
  }[];
};
