"""Granger causality and the Facebook CausalImpact study, recomputed from raw data.

Two studies, one script, no invented numbers:

1. Thurstone's annual US chicken-and-egg series. ADF on levels and first
   differences, then bidirectional Granger F-tests at lags 1-8, then a VAR on
   the differenced series for the lag order and impulse responses.
2. The March 2018 Cambridge Analytica week, treated as an intervention on META.
   Weekly closes from 2015-12-28 to 2018-07-16, five pre-period correlated
   controls, a 52-week seasonal component, and a Bayesian structural time
   series counterfactual.

The BSTS is fitted with statsmodels' UnobservedComponents (local level +
seasonal + regression). That is the model family Google's CausalImpact fits;
this version uses the Kalman filter and MLE rather than TensorFlow
Probability's MCMC, because TFP is not installed here. The difference is
documented in the artifact notes and it is a real difference: parameter
uncertainty is not propagated, only state and observation uncertainty.

Run:
    .venv/Scripts/python.exe analysis_pipelines/applied_studies/granger_causal.py
"""
from __future__ import annotations

import json
import math
import platform
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "analysis_pipelines" / "data"
LOCAL = ROOT / "research_notebooks" / "data"
OUT = ROOT / "analysis_artifacts"

CONTROLS = ["CARL-B.CO", "GS", "MCD", "NVS", "WMT"]
FETCH_START = "2015-12-01"
FETCH_END = "2018-07-31"

PRE = ("2015-12-28", "2018-03-05")
POST = ("2018-03-12", "2018-07-16")
PLACEBO_PRE = ("2015-12-28", "2017-09-04")
PLACEBO_POST = ("2017-09-11", "2017-12-04")

WEEKLY_CACHE = DATA / "causalimpact_weekly.csv"


def json_safe(obj):
    if isinstance(obj, dict):
        return {k: json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [json_safe(v) for v in obj]
    if isinstance(obj, (np.floating, float)):
        value = float(obj)
        return value if math.isfinite(value) else None
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, np.ndarray):
        return [json_safe(v) for v in obj.tolist()]
    return obj


def write(name: str, payload: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(
        json.dumps(json_safe(payload), indent=2, allow_nan=False), encoding="utf-8"
    )
    print("wrote", name)


def environment() -> dict:
    return {
        "python": platform.python_version(),
        "platform": platform.platform(),
        "generated_at": pd.Timestamp.utcnow().isoformat(),
    }


# ---------------------------------------------------------------------------
# 1. granger
# ---------------------------------------------------------------------------
def granger_study() -> dict:
    from statsmodels.tsa.api import VAR
    from statsmodels.tsa.stattools import adfuller, grangercausalitytests

    raw = pd.read_csv(LOCAL / "chicken_egg.csv")
    raw.columns = [c.strip().lower() for c in raw.columns]
    df = raw.dropna().reset_index(drop=True)
    # The CSV has no date column. This is Thurstone's annual series, 1930-1983,
    # which is how it is distributed in the lmtest/urca examples.
    df["year"] = 1930 + df.index
    df["degg"] = df["egg"].diff()
    df["dchicken"] = df["chicken"].diff()
    diff = df.dropna(subset=["degg", "dchicken"]).reset_index(drop=True)

    def adf(series: pd.Series) -> dict:
        stat, p, lags, nobs, crit, _ = adfuller(series.to_numpy(), autolag="AIC")
        return {
            "adf": round(float(stat), 4),
            "p": round(float(p), 6),
            "lags": int(lags),
            "nobs": int(nobs),
            "critical": {k: round(float(v), 4) for k, v in crit.items()},
        }

    stationarity = {
        "levels": {"eggs": adf(df["egg"]), "chickens": adf(df["chicken"])},
        "differences": {"deggs": adf(diff["degg"]), "dchickens": adf(diff["dchicken"])},
    }

    heat = []
    for lag in range(1, 9):
        e2c = grangercausalitytests(diff[["chicken", "egg"]], maxlag=[lag], verbose=False)[lag][0][
            "ssr_ftest"
        ]
        c2e = grangercausalitytests(diff[["egg", "chicken"]], maxlag=[lag], verbose=False)[lag][0][
            "ssr_ftest"
        ]
        heat.append(
            {
                "lag": lag,
                "eggs_to_chickens": {"f": round(float(e2c[0]), 3), "p": round(float(e2c[1]), 6)},
                "chickens_to_eggs": {"f": round(float(c2e[0]), 3), "p": round(float(c2e[1]), 6)},
            }
        )

    var = VAR(diff[["chicken", "egg"]])
    order = var.select_order(maxlags=8)
    lag_order = int(order.aic) if order.aic else 1
    fit = var.fit(lag_order, ic=None)
    irf = fit.irf(8)

    e2c_sig = [row["lag"] for row in heat if row["eggs_to_chickens"]["p"] < 0.05]
    c2e_sig = [row["lag"] for row in heat if row["chickens_to_eggs"]["p"] < 0.05]
    if e2c_sig and not c2e_sig:
        reading = (
            f"Eggs lead chickens: the no-causality null is rejected at lags {e2c_sig} "
            "and never in the reverse direction."
        )
    elif c2e_sig and not e2c_sig:
        reading = (
            f"Chickens lead eggs: the null is rejected at lags {c2e_sig} in the reverse "
            "direction only."
        )
    elif e2c_sig and c2e_sig:
        reading = (
            f"Both directions reject at some lags (eggs to chickens {e2c_sig}, "
            f"chickens to eggs {c2e_sig}), so the series does not give a clean one-way story."
        )
    else:
        reading = "Neither direction rejects the no-causality null at 5% at any lag from 1 to 8."

    return {
        "schema_version": "2.0.0",
        "study": "granger",
        "title": "Does the egg come before the chicken?",
        "dataset": {
            "name": "Thurstone's annual US chicken-and-egg series",
            "source": "research_notebooks/data/chicken_egg.csv (Thurstone, distributed with lmtest/urca)",
            "span": f"{int(df['year'].min())}-{int(df['year'].max())}",
            "n": int(len(df)),
            "note": "The CSV carries no dates; 1930-1983 is the standard attribution for this series.",
        },
        "stationarity": stationarity,
        "heatmap": heat,
        "var": {
            "lag_order": lag_order,
            "aic": round(float(order.aic), 4) if order.aic is not None else None,
            "bic": round(float(order.bic), 4) if order.bic is not None else None,
            "hqic": round(float(order.hqic), 4) if order.hqic is not None else None,
            "irf_eggs_to_chickens": [round(float(v), 5) for v in irf.irfs[:, 0, 1]],
            "irf_chickens_to_eggs": [round(float(v), 5) for v in irf.irfs[:, 1, 0]],
        },
        "series": {
            "period": [int(y) for y in df["year"]],
            "eggs": [int(v) for v in df["egg"]],
            "chickens": [int(v) for v in df["chicken"]],
            "deggs": [None] + [int(v) for v in df["degg"].dropna()],
            "dchickens": [None] + [int(v) for v in df["dchicken"].dropna()],
        },
        "reading": reading,
        "notes": [
            "All Granger tests are run on first differences: both series are I(1), and testing levels that share a trend produces spurious causality.",
            "statsmodels reads the first column as the target and the second as the candidate cause, so the eggs-to-chickens test passes [chickens, eggs].",
            "Lag p in each row is the joint F-test for lags 1..p, not the marginal contribution of lag p alone.",
            "Toda-Yamamoto would fit the VAR in levels with p + d_max lags and test only the first p; that robustness check is not run here, so the table is a screen, not a proof.",
        ],
        "environment": environment(),
    }


# ---------------------------------------------------------------------------
# 2. causal impact
# ---------------------------------------------------------------------------
def weekly_prices() -> pd.DataFrame:
    import yfinance as yf

    if WEEKLY_CACHE.exists():
        cached = pd.read_csv(WEEKLY_CACHE, parse_dates=["date"]).set_index("date")
        return cached.sort_index()

    frames = {}
    for ticker in ["META"] + CONTROLS:
        raw = yf.download(
            ticker,
            start=FETCH_START,
            end=FETCH_END,
            interval="1d",
            progress=False,
            auto_adjust=True,
            threads=False,
        )
        close = raw["Close"]
        if isinstance(close, pd.DataFrame):
            close = close.iloc[:, 0]
        close.index = pd.to_datetime(close.index).tz_localize(None)
        close = close.dropna()
        if close.empty:
            raise RuntimeError(f"yfinance returned no rows for {ticker}")
        frames[ticker] = close

    daily = pd.DataFrame(frames).dropna()
    weekly = daily.resample("W-FRI").last().dropna()
    weekly.index.name = "date"
    weekly.to_csv(WEEKLY_CACHE)
    return weekly


def _fit_impact(
    y: np.ndarray,
    X: np.ndarray,
    n_pre: int,
    n_post: int,
    seasonal: int | None,
    nsim: int = 1200,
    seed: int = 7,
    stochastic_level: bool = True,
) -> dict:
    """Fit the BSTS on the pre-period and draw counterfactual paths for the post-period."""
    import statsmodels.api as sm

    endog = pd.Series(np.asarray(y, dtype=float)[:n_pre])
    exog = pd.DataFrame(np.asarray(X, dtype=float)[:n_pre])
    model = sm.tsa.UnobservedComponents(
        endog,
        level=True,
        seasonal=seasonal,
        exog=exog,
        stochastic_level=stochastic_level,
        stochastic_seasonal=False,
    )
    res = model.fit(disp=False, maxiter=500)

    exog_post = pd.DataFrame(np.asarray(X, dtype=float)[n_pre : n_pre + n_post])
    forecast = res.get_forecast(steps=n_post, exog=exog_post)
    mean = np.asarray(forecast.predicted_mean, dtype=float)

    params = res.params
    sigma_level = math.sqrt(max(float(params.get("sigma2.level", 0.0) or 0.0), 0.0))
    sigma_irregular = math.sqrt(max(float(params.get("sigma2.irregular", 0.0) or 0.0), 0.0))

    rng = np.random.default_rng(seed)
    level_shocks = rng.normal(0.0, sigma_level, size=(nsim, n_post))
    obs_shocks = rng.normal(0.0, sigma_irregular, size=(nsim, n_post))
    # A local level makes forecast errors cumulate: e_h = sum_{j<=h} eta_j + eps_h.
    error = np.cumsum(level_shocks, axis=1) + obs_shocks

    try:
        names = list(res.model.state_names)
        idx = names.index("level")
        level_var = float(res.filter_results.filtered_cov[idx, idx, -1])
        error = error + rng.normal(0.0, math.sqrt(max(level_var, 0.0)), size=(nsim, 1))
    except Exception:
        pass

    return {
        "mean": mean,
        "draws": mean[None, :] + error,
        "sigma_level": sigma_level,
        "sigma_irregular": sigma_irregular,
    }


def _summarise(y: np.ndarray, fit: dict, n_pre: int, n_post: int) -> dict:
    actual = np.asarray(y, dtype=float)[n_pre : n_pre + n_post]
    mean = fit["mean"]
    draws = fit["draws"]

    effect = actual[None, :] - draws
    cumulative = np.cumsum(effect, axis=1)
    cumulative_total = cumulative[:, -1]
    average_effect = effect.mean(axis=1)

    rel = (actual.sum() / mean.sum() - 1.0) * 100.0 if mean.sum() else 0.0
    p_value = float(min(1.0, 2.0 * min((cumulative_total <= 0).mean(), (cumulative_total >= 0).mean())))

    return {
        "actual_mean": float(actual.mean()),
        "predicted_mean": float(mean.mean()),
        "effect_mean": float((actual - mean).mean()),
        "effect_lower": float(np.percentile(average_effect, 2.5)),
        "effect_upper": float(np.percentile(average_effect, 97.5)),
        "effect_path": (actual - mean),
        "cumulative": float((actual - mean).sum()),
        "cumulative_lower": float(np.percentile(cumulative_total, 2.5)),
        "cumulative_upper": float(np.percentile(cumulative_total, 97.5)),
        "rel_effect_pct": float(rel),
        "p_value": p_value,
        "point_lower": np.percentile(draws, 2.5, axis=0),
        "point_upper": np.percentile(draws, 97.5, axis=0),
        "cum_path": cumulative,
    }


def causal_impact() -> dict:
    weekly = weekly_prices()
    index = weekly.index
    pre_mask = (index >= PRE[0]) & (index <= PRE[1])
    post_mask = (index >= POST[0]) & (index <= POST[1])
    window = weekly.loc[pre_mask | post_mask]
    n_pre = int(pre_mask.sum())
    n_post = int(post_mask.sum())
    if n_pre < 60 or n_post < 10:
        raise RuntimeError(f"window too short: pre={n_pre}, post={n_post}")

    y = window["META"].to_numpy(dtype=float)
    X = window[CONTROLS].to_numpy(dtype=float)
    n = n_pre + n_post

    pre_returns = np.log(window[["META"] + CONTROLS]).diff().iloc[1:n_pre]
    control_correlation = {
        key: round(float(value), 4)
        for key, value in pre_returns.corr()["META"].drop("META").items()
    }

    main_fit = _fit_impact(y, X, n_pre, n_post, seasonal=52, seed=7)
    main = _summarise(y, main_fit, n_pre, n_post)
    post_dates = [str(d.date()) for d in window.index[n_pre:n]]

    pointwise = {
        "dates": post_dates,
        "actual": [round(float(v), 4) for v in y[n_pre:n]],
        "predicted": [round(float(v), 4) for v in main_fit["mean"]],
        "lower": [round(float(v), 4) for v in main["point_lower"]],
        "upper": [round(float(v), 4) for v in main["point_upper"]],
        "effect": [round(float(v), 4) for v in main["effect_path"]],
    }
    cumulative = {
        "dates": post_dates,
        "effect": [round(float(v), 4) for v in main["cum_path"].mean(axis=0)],
        "lower": [round(float(v), 4) for v in np.percentile(main["cum_path"], 2.5, axis=0)],
        "upper": [round(float(v), 4) for v in np.percentile(main["cum_path"], 97.5, axis=0)],
    }

    # --- robustness -------------------------------------------------------
    no_season = _summarise(
        y, _fit_impact(y, X, n_pre, n_post, seasonal=None, nsim=800, seed=11), n_pre, n_post
    )

    returns = np.log(weekly[["META"] + CONTROLS]).diff().dropna()
    r_pre = (returns.index >= PRE[0]) & (returns.index <= PRE[1])
    r_post = (returns.index >= POST[0]) & (returns.index <= POST[1])
    r_window = returns.loc[r_pre | r_post]
    r_n_pre = int(r_pre.sum())
    r_n_post = int(r_post.sum())
    ry = r_window["META"].to_numpy(dtype=float)
    rX = r_window[CONTROLS].to_numpy(dtype=float)
    ret_fit = _summarise(
        ry, _fit_impact(ry, rX, r_n_pre, r_n_post, seasonal=None, nsim=800, seed=13), r_n_pre, r_n_post
    )

    pl_pre = (index >= PLACEBO_PRE[0]) & (index <= PLACEBO_PRE[1])
    pl_post = (index >= PLACEBO_POST[0]) & (index <= PLACEBO_POST[1])
    pl_window = weekly.loc[pl_pre | pl_post]
    pl_n_pre = int(pl_pre.sum())
    pl_n_post = int(pl_post.sum())
    py = pl_window["META"].to_numpy(dtype=float)
    pX = pl_window[CONTROLS].to_numpy(dtype=float)
    placebo = _summarise(
        py, _fit_impact(py, pX, pl_n_pre, pl_n_post, seasonal=52, nsim=800, seed=17), pl_n_pre, pl_n_post
    )

    # The four-month window averages over the recovery. Cut it to the four weeks
    # around the event so the immediate reaction is not diluted.
    short_end = "2018-04-06"
    s_post = (index >= POST[0]) & (index <= short_end)
    s_window = weekly.loc[pre_mask | s_post]
    s_n_post = int(s_post.sum())
    sy = s_window["META"].to_numpy(dtype=float)
    sX = s_window[CONTROLS].to_numpy(dtype=float)
    short = _summarise(
        sy,
        _fit_impact(sy, sX, n_pre, s_n_post, seasonal=52, nsim=800, seed=19),
        n_pre,
        s_n_post,
    )

    # A deterministic level is the tight-prior variant: no random walk in the
    # counterfactual, so the band cannot widen with the horizon.
    fixed = _summarise(
        y,
        _fit_impact(y, X, n_pre, n_post, seasonal=52, nsim=800, seed=23, stochastic_level=False),
        n_pre,
        n_post,
    )

    return {
        "schema_version": "2.0.0",
        "study": "causal_impact",
        "title": "What the Cambridge Analytica week cost, as far as a counterfactual can say",
        "design": {
            "series": "META weekly close, USD (ticker renamed from FB in 2022-06)",
            "controls": CONTROLS,
            "pre": list(PRE),
            "post": list(POST),
            "seasonality": "52 weeks",
            "frequency": "weekly, W-FRI last close",
            "n_pre": n_pre,
            "n_post": n_post,
            "control_correlation": control_correlation,
            "method": (
                "Bayesian structural time series: local level + deterministic 52-week seasonal + "
                "five regressors, fitted with statsmodels UnobservedComponents (Kalman filter, MLE)."
            ),
        },
        "summary": {
            "actual_mean": round(main["actual_mean"], 4),
            "predicted_mean": round(main["predicted_mean"], 4),
            "effect_mean": round(main["effect_mean"], 4),
            "effect_lower": round(main["effect_lower"], 4),
            "effect_upper": round(main["effect_upper"], 4),
            "cumulative": round(main["cumulative"], 2),
            "cumulative_lower": round(main["cumulative_lower"], 2),
            "cumulative_upper": round(main["cumulative_upper"], 2),
            "rel_effect_pct": round(main["rel_effect_pct"], 4),
            "p_value": round(main["p_value"], 4),
        },
        "pointwise": pointwise,
        "cumulative": cumulative,
        "robustness": {
            "price_level": {
                "label": "Price level, no seasonal component",
                "effect": round(no_season["effect_mean"], 4),
                "cumulative": round(no_season["cumulative"], 2),
                "rel_effect_pct": round(no_season["rel_effect_pct"], 4),
                "p": round(no_season["p_value"], 4),
            },
            "return_based": {
                "label": "Log returns, no seasonal component",
                "effect": round(ret_fit["effect_mean"], 6),
                "cumulative": round(ret_fit["cumulative"], 6),
                "rel_effect_pct": round(ret_fit["rel_effect_pct"], 4),
                "p": round(ret_fit["p_value"], 4),
            },
            "placebo": {
                "label": f"Placebo: fake intervention {PLACEBO_POST[0]} to {PLACEBO_POST[1]}",
                "effect": round(placebo["effect_mean"], 4),
                "cumulative": round(placebo["cumulative"], 2),
                "rel_effect_pct": round(placebo["rel_effect_pct"], 4),
                "p": round(placebo["p_value"], 4),
            },
            "short_window": {
                "label": f"Event window {POST[0]} to {short_end}, same pre-period",
                "effect": round(short["effect_mean"], 4),
                "cumulative": round(short["cumulative"], 2),
                "rel_effect_pct": round(short["rel_effect_pct"], 4),
                "p": round(short["p_value"], 4),
            },
            "fixed_level": {
                "label": "Deterministic level (no random walk in the counterfactual)",
                "effect": round(fixed["effect_mean"], 4),
                "cumulative": round(fixed["cumulative"], 2),
                "rel_effect_pct": round(fixed["rel_effect_pct"], 4),
                "p": round(fixed["p_value"], 4),
            },
        },
        "window_note": (
            "The headline window ends four months after the event, by which point META had "
            "recovered. The short_window row isolates the immediate reaction; read the two together."
        ),
        "notes": [
            "BSTS fitted with the statsmodels simulation path (Kalman filter + MLE). It is the same model family as Google's CausalImpact, without the TensorFlow Probability dependency.",
            "Counterfactual bands use the fitted level and irregular variances: 1,200 draws, forecast errors cumulated as a local level requires, plus the filtered uncertainty in the level at the end of the pre-period. Parameter uncertainty is not propagated, so the intervals are slightly narrow.",
            "The pre-period holds two 52-week seasonal cycles. That is thin for a seasonal state; the no-seasonal robustness row exists to show what the choice is worth.",
            "The p-value is a two-sided posterior tail probability on the cumulative effect, not a sampling p-value.",
            "A placebo window is a stronger test than any prior: if a quiet period also shows a large effect, the design is reading drift.",
        ],
        "environment": environment(),
    }


def main() -> int:
    write("study_granger.json", granger_study())
    write("study_causalimpact.json", causal_impact())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
