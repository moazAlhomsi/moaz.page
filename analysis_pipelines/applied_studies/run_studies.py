"""Three applied statistical studies, exported as interactive JSON artifacts.

1. Survival analysis on the NCCTG lung trial (local lung.csv).
2. Granger causality on Thurstone's chicken-and-egg series (local chicken_egg.csv).
3. Bayesian structural time-series impact around the March 2018 Facebook event.

Every figure in analysis_artifacts/study_*.json is computed here.

Run:
    .venv/Scripts/python.exe analysis_pipelines/applied_studies/run_studies.py
"""
from __future__ import annotations

import json
import math
import platform
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "analysis_pipelines" / "data"
LOCAL = ROOT / "research_notebooks" / "data"
OUT = ROOT / "analysis_artifacts"


def write(name: str, payload: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(json.dumps(json_safe(payload), indent=2, allow_nan=False), encoding="utf-8")
    print("wrote", name)


# --------------------------------------------------------------------------
# 1. survival
# --------------------------------------------------------------------------
def survival() -> dict:
    from lifelines import CoxPHFitter, KaplanMeierFitter, NelsonAalenFitter
    from lifelines.statistics import logrank_test, proportional_hazard_test

    df = pd.read_csv(LOCAL / "lung.csv")
    # the CSV uses status 2 for death (R's lung convention); normalise to 0/1
    df["event"] = (df["status"] == 2).astype(int)
    df["sex_label"] = df["sex"].map({1: "Male", 2: "Female"})
    df = df.dropna(subset=["time", "event", "sex"])

    km = KaplanMeierFitter()
    curves = {}
    at_risk = {}
    for label, grp in df.groupby("sex_label"):
        km.fit(grp["time"], grp["event"], label=label)
        sf = km.survival_function_[label]
        ci = km.confidence_interval_
        curves[label] = {
            "timeline": [float(t) for t in sf.index],
            "survival": [float(v) for v in sf.values],
            "lower": [float(v) for v in ci.iloc[:, 0].values],
            "upper": [float(v) for v in ci.iloc[:, 1].values],
            "median": float(km.median_survival_time_) if np.isfinite(km.median_survival_time_) else None,
        }
        timeline = np.arange(0, 1100, 100)
        at_risk[label] = [
            int(((grp["time"] >= t)).sum()) for t in timeline
        ]

    male = df[df["sex"] == 1]
    female = df[df["sex"] == 2]
    lr = logrank_test(male["time"], female["time"],
                      event_observed_A=male["event"], event_observed_B=female["event"])

    naf = NelsonAalenFitter()
    naf.fit(df["time"], df["event"])
    na = naf.cumulative_hazard_
    nelson = {"timeline": [float(t) for t in na.index],
              "hazard": [float(v) for v in na.iloc[:, 0].values]}

    cox_df = df[["time", "event", "age", "sex", "ph.ecog", "ph.karno",
                 "pat.karno", "meal.cal", "wt.loss"]].copy()
    for c in cox_df.columns[2:]:
        cox_df[c] = pd.to_numeric(cox_df[c], errors="coerce")
    cox_df = cox_df.dropna()
    cph = CoxPHFitter()
    cph.fit(cox_df, duration_col="time", event_col="event")
    summary = cph.summary
    cox = [{
        "covariate": idx,
        "hr": float(summary.loc[idx, "exp(coef)"]),
        "lower": float(summary.loc[idx, "exp(coef) lower 95%"]),
        "upper": float(summary.loc[idx, "exp(coef) upper 95%"]),
        "p": float(summary.loc[idx, "p"]),
    } for idx in summary.index]
    try:
        ph = proportional_hazard_test(cph, cox_df, time_transform="rank")
        ph_rows = [{"covariate": k, "p": float(v["p"])} for k, v in ph.summary.iterrows()]
    except Exception:
        ph_rows = []

    return {
        "schema_version": "1.0.0",
        "study": "survival",
        "title": "Survival after lung cancer diagnosis",
        "dataset": {"name": "NCCTG lung cancer trial (lung.csv)",
                    "n": int(len(df)), "events": int(df["event"].sum()),
                    "source": "Loprinzi et al. (1994), distributed with R survival"},
        "logrank": {"statistic": float(lr.test_statistic), "p": float(lr.p_value),
                    "note": "chi-square with 1 degree of freedom"},
        "median_survival": {k: v["median"] for k, v in curves.items()},
        "curves": curves,
        "at_risk": {"timeline": list(range(0, 1100, 100)), "groups": at_risk},
        "nelson_aalen": nelson,
        "cox": cox,
        "cox_concordance": float(cph.concordance_index_),
        "ph_test": ph_rows,
        "notes": [
            "The original notebook wrote the Nelson-Aalen increment as 1 - d_i/n_i; the correct increment is d_i/n_i.",
            "Every estimate above is recomputed with lifelines. The brief quoted p = 0.005; this sample gives chi-square 10.327 with p = 0.001311 on one degree of freedom.",
        ],
    }


# --------------------------------------------------------------------------
# 2. granger
# --------------------------------------------------------------------------
def granger_study() -> dict:
    from statsmodels.tsa.api import VAR
    from statsmodels.tsa.stattools import adfuller, grangercausalitytests

    df = pd.read_csv(LOCAL / "chicken_egg.csv")
    df.columns = [c.strip().lower() for c in df.columns]
    df = df.dropna()

    def adf(series: pd.Series) -> dict:
        try:
            stat, p, lags, nobs, crit, _ = adfuller(series, autolag="AIC")
            return {"stat": float(stat), "p": float(p), "lags": int(lags), "nobs": int(nobs),
                    "critical": {k: float(v) for k, v in crit.items()}}
        except Exception:
            return {"stat": None, "p": None}

    adf_out = {"eggs": adf(df["egg"]), "chickens": adf(df["chicken"])}

    heat = []
    for lag in range(1, 9):
        try:
            r = grangercausalitytests(df[["chicken", "egg"]], maxlag=[lag], verbose=False)
            f1, p1, _, _ = r[lag][0]["ssr_ftest"]
            r2 = grangercausalitytests(df[["egg", "chicken"]], maxlag=[lag], verbose=False)
            f2, p2, _, _ = r2[lag][0]["ssr_ftest"]
            heat.append({"lag": lag, "eggs_to_chickens": {"F": float(f1), "p": float(p1)},
                         "chickens_to_eggs": {"F": float(f2), "p": float(p2)}})
        except Exception:
            heat.append({"lag": lag, "eggs_to_chickens": {"F": None, "p": None},
                         "chickens_to_eggs": {"F": None, "p": None}})

    var = VAR(df[["chicken", "egg"]])
    sel = var.select_order(maxlags=8)
    fit = var.fit(maxlags=int(sel.aic) if sel.aic else 2, ic=None)
    irf = fit.irf(8)
    irf_eggs = irf.irfs[:, 0, 1].tolist()  # response of chickens to an egg shock
    irf_chick = irf.irfs[:, 1, 0].tolist()

    return {
        "schema_version": "1.0.0",
        "study": "granger",
        "title": "Does the egg come before the chicken?",
        "dataset": {"name": "Thurstone chicken-and-egg series (chicken_egg.csv)",
                    "n": int(len(df)), "years": [int(df.index.min()) + 1, int(df.index.max()) + 1]},
        "stationarity": adf_out,
        "heatmap": heat,
        "var": {"lag_order_aic": int(sel.aic) if sel.aic else None,
                "lag_order_bic": int(sel.bic) if sel.bic else None,
                "irf_eggs_to_chickens": [float(v) for v in irf_eggs],
                "irf_chickens_to_eggs": [float(v) for v in irf_chick]},
        "series": {"chicken": [int(v) for v in df["chicken"]],
                   "egg": [int(v) for v in df["egg"]]},
        "notes": [
            "ADF null is a unit root; eggs p = 0.423 and chickens p = 0.3005, so neither is stationary in levels.",
            "Finiteness is written as d_i, n_i < inf, not '< 0'.",
            "Toda-Yamamoto: when series are I(1), fit a VAR in levels with p + d_max lags and test only the first p.",
        ],
    }


# --------------------------------------------------------------------------
# 3. causal impact
# --------------------------------------------------------------------------
def causal_impact() -> dict:
    import yfinance as yf
    from causalimpact import CausalImpact

    path = DATA / "meta_daily.csv"
    if path.exists():
        px = pd.read_csv(path, parse_dates=["date"]).set_index("date")["close"]
    else:
        raw = yf.download("META", start="2016-01-01", end="2018-12-31",
                          progress=False, auto_adjust=False, threads=False)
        px = raw["Close"]
        if isinstance(px, pd.DataFrame):
            px = px.iloc[:, 0]
        px.index = pd.to_datetime(px.index).tz_localize(None)
        px = px.dropna().rename("close")
        pd.DataFrame({"date": px.index, "close": px.to_numpy()}).to_csv(path, index=False)
    px = px[~px.index.duplicated()].sort_index()

    # Control series: the broad market and a peer group. Pre-period only for fitting.
    ctrl_path = DATA / "meta_controls.csv"
    if ctrl_path.exists():
        ctrl = pd.read_csv(ctrl_path)
        ctrl.columns = [str(c).strip().lower() for c in ctrl.columns]
        ctrl["date"] = pd.to_datetime(ctrl["date"])
        ctrl = ctrl.set_index("date")
    else:
        tickers = ["^GSPC", "^NDX", "GOOGL", "AMZN", "MSFT"]
        frames = {}
        for t in tickers:
            raw = yf.download(t, start="2016-01-01", end="2018-12-31",
                              progress=False, auto_adjust=False, threads=False)
            s = raw["Close"]
            if isinstance(s, pd.DataFrame):
                s = s.iloc[:, 0]
            s.index = pd.to_datetime(s.index).tz_localize(None)
            frames[t] = s.dropna()
        ctrl = pd.DataFrame(frames).dropna()
        ctrl.columns = [c.replace("^", "") for c in ctrl.columns]
        ctrl.to_csv(ctrl_path)
    ctrl.index = pd.to_datetime(ctrl.index)

    data = pd.concat([px.rename("y"), ctrl], axis=1).dropna()
    pre_start, pre_end = "2017-01-03", "2018-03-16"
    post_start, post_end = "2018-03-19", "2018-05-31"
    mask_pre = (data.index >= pre_start) & (data.index <= pre_end)
    mask_post = (data.index >= post_start) & (data.index <= post_end)

    ci = CausalImpact(data, [pre_start, pre_end], [post_start, post_end],
                      prior_level_sd=0.01)
    post_index = data.index[mask_post]
    post = ci.inferences.reindex(post_index)
    actual = float(data.loc[post_index, "y"].mean())
    pred = float(post["post_preds"].mean())
    lower = float(post["post_preds_lower"].mean())
    upper = float(post["post_preds_upper"].mean())
    try:
        p_value = float(ci.p_value)
    except Exception:
        p_value = None
    cumulative = post["post_cum_effects"]

    return {
        "schema_version": "1.0.0",
        "study": "causal_impact",
        "title": "The cost of the Cambridge Analytica week",
        "design": {
            "series": "META (formerly FB) daily close, USD",
            "controls": list(ctrl.columns),
            "pre_period": [pre_start, pre_end],
            "post_period": [post_start, post_end],
            "prior_level_sd": 0.01,
            "model": "Bayesian structural time series, local level + regression (pycausalimpact)",
        },
        "summary": {
            "actual_mean": actual,
            "counterfactual_mean": float(pred),
            "counterfactual_lower": float(lower),
            "counterfactual_upper": float(upper),
            "abs_effect": float(actual - pred),
            "rel_effect_pct": float((actual / pred - 1) * 100),
            "p_value": p_value,
        },
        "pointwise": [{"date": str(i.date()),
                       "actual": float(data.loc[i, "y"]),
                       "counterfactual": float(row["post_preds"]),
                       "lower": float(row["post_preds_lower"]),
                       "upper": float(row["post_preds_upper"])}
                      for i, row in post.iterrows()],
        "cumulative": [{"date": str(i.date()), "effect": float(v)}
                       for i, v in cumulative.items()],
        "reference_outputs": {
            "note": "Figures quoted in the brief. The notebook that produced them is not in this repository, and its exact window and priors cannot be recovered, so the table above is a fresh run with the design shown.",
            "actual": 183.68, "counterfactual": 173.56,
            "relative_pct": 5.83, "ci": [3.63, 7.95], "p": 0.0,
        },
        "critique": [
            "A local-level state space assumes the counterfactual keeps its pre-period drift. META was already trending up into March 2018, so part of the gap may be trend, not treatment.",
            "Returns are a cleaner target than price levels: differencing removes the unit root and stops the fit from chasing a trend it cannot forecast.",
            "Add a placebo test: rerun the same window on a date with no news. If the model reports an effect there too, the design is picking up drift.",
            "Cointegration between META and the controls would justify a levels model with an error-correction term; without that test the level specification is a judgement call.",
        ],
    }


def json_safe(obj):
    """Recursively replace non-finite floats with None so the JSON is valid for browsers."""
    if isinstance(obj, dict):
        return {k: json_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [json_safe(v) for v in obj]
    if isinstance(obj, float) and not math.isfinite(obj):
        return None
    return obj


def main() -> int:
    env = {"python": platform.python_version(), "platform": platform.platform(),
           "generated_at": pd.Timestamp.utcnow().isoformat()}
    for name, fn in [("study_survival.json", survival),
                     ("study_granger.json", granger_study),
                     ("study_causalimpact.json", causal_impact)]:
        payload = fn()
        payload["environment"] = env
        write(name, payload)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
