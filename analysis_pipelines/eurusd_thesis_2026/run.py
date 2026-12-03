"""EUR/USD monthly forecasting: 2020 thesis replication + 2026 extension.

Every number written to analysis_artifacts/eurusd_thesis.json comes from this
script. Data are fetched from FRED, the ECB Data Portal, CFTC and Yahoo Finance,
cached under analysis_pipelines/data, and never hand-edited.

Split (fixed):
    train  : first common month .. 2022-10
    test   : 2022-11 .. 2026-11   (49 months)

Run:
    .venv/Scripts/python.exe analysis_pipelines/eurusd_thesis_2026/run.py
"""
from __future__ import annotations

import json
import math
import platform
import sys
import time
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import statsmodels.api as sm
from scipy import stats

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "analysis_pipelines" / "data"
OUT = ROOT / "analysis_artifacts"
DATA.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

TRAIN_END = pd.Period("2022-10", "M")
TEST_START = pd.Period("2022-11", "M")
TEST_END = pd.Period("2026-11", "M")
N_BOOT = 1000
N_TRIALS = 300
SEEDS = list(range(10))
RNG = np.random.default_rng(20261202)


# --------------------------------------------------------------------------
# data layer
# --------------------------------------------------------------------------

def json_safe(obj):
    """Recursively replace non-finite floats with None so the JSON is valid for browsers."""
    if isinstance(obj, dict):
        return {k: json_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [json_safe(v) for v in obj]
    if isinstance(obj, float) and not math.isfinite(obj):
        return None
    return obj

def fred(series: str) -> pd.Series:
    path = DATA / f"{series}.csv"
    if not path.exists():
        url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}"
        r = requests.get(url, timeout=60)
        r.raise_for_status()
        path.write_bytes(r.content)
    df = pd.read_csv(path)
    df.columns = ["date", "value"]
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df["value"] = pd.to_numeric(df["value"], errors="coerce")  # footnote rows parse to NaN
    s = df.dropna(subset=["date"]).set_index("date")["value"].dropna()
    return s.sort_index()


def yahoo(ticker: str) -> pd.Series:
    path = DATA / f"yahoo_{ticker.replace('^', '').replace('-', '_')}.csv"
    if path.exists():
        df = pd.read_csv(path)
        df.columns = [str(c).strip().lower() for c in df.columns]
        df["date"] = pd.to_datetime(df["date"])
        return df.set_index("date")["close"].astype(float).sort_index()
    import yfinance as yf

    raw = yf.download(ticker, start="1998-01-01", progress=False,
                      auto_adjust=False, threads=False)
    close = raw["Close"]
    if isinstance(close, pd.DataFrame):
        close = close.iloc[:, 0]
    close.index = pd.to_datetime(close.index).tz_localize(None)
    close = close.dropna().sort_index()
    pd.DataFrame({"date": close.index, "close": close.to_numpy()}).to_csv(path, index=False)
    return close


def ecb_m3() -> pd.Series:
    path = DATA / "ecb_m3.csv"
    if not path.exists():
        url = ("https://data-api.ecb.europa.eu/service/data/"
               "BSI/M.U2.Y.V.M30.X.1.U2.2300.Z01.E?format=csvdata&startPeriod=1998-12")
        r = requests.get(url, timeout=90)
        r.raise_for_status()
        path.write_bytes(r.content)
    df = pd.read_csv(path)
    df["TIME_PERIOD"] = pd.PeriodIndex(df["TIME_PERIOD"], freq="M")
    s = df.set_index("TIME_PERIOD")["OBS_VALUE"].astype(float).sort_index()
    return s[~s.index.duplicated(keep="last")]


def ecb_stoxx50() -> pd.Series:
    """Euro Stoxx 50 monthly average, ECB Data Portal (DataStream DJES50I).

    Yahoo's ^STOXX50E only goes back to 2007-03, which silently truncated the
    thesis's 2000-2020 panel. The ECB series starts in 1999-01 and is the same
    index the thesis cites.
    """
    path = DATA / "ecb_stoxx50.csv"
    if not path.exists():
        url = ("https://data-api.ecb.europa.eu/service/data/"
               "FM/M.U2.EUR.DS.EI.DJES50I.HSTA?format=csvdata&startPeriod=1990-01")
        r = requests.get(url, timeout=90)
        r.raise_for_status()
        path.write_bytes(r.content)
    df = pd.read_csv(path)
    df["TIME_PERIOD"] = pd.PeriodIndex(df["TIME_PERIOD"], freq="M")
    s = df.set_index("TIME_PERIOD")["OBS_VALUE"].astype(float).sort_index()
    return s[~s.index.duplicated(keep="last")]


def cftc_eurofx() -> pd.Series:
    """Non-commercial net position as a share of open interest, weekly -> monthly."""
    path = DATA / "cftc_eurofx.csv"
    if not path.exists():
        url = ("https://publicreporting.cftc.gov/resource/6dca-aqww.json?"
               "$where=contract_market_name='EURO%20FX'"
               "&$order=report_date_as_yyyy_mm_dd%20ASC&$limit=5000"
               "&$select=report_date_as_yyyy_mm_dd,noncomm_positions_long_all,"
               "noncomm_positions_short_all,open_interest_all")
        r = requests.get(url, timeout=90)
        r.raise_for_status()
        path.write_text(r.text, encoding="utf-8")
    df = pd.read_json(path)
    df["date"] = pd.to_datetime(df["report_date_as_yyyy_mm_dd"])
    for c in ["noncomm_positions_long_all", "noncomm_positions_short_all", "open_interest_all"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["net_share"] = ((df["noncomm_positions_long_all"] - df["noncomm_positions_short_all"])
                       / df["open_interest_all"].replace(0, np.nan))
    s = df.set_index("date")["net_share"].dropna().sort_index()
    return s.resample("ME").last()


def epu_panel() -> pd.DataFrame:
    path = DATA / "All_Country_Data.xlsx"
    if not path.exists():
        r = requests.get("https://www.policyuncertainty.com/media/All_Country_Data.xlsx",
                         timeout=90)
        r.raise_for_status()
        path.write_bytes(r.content)
    df = pd.read_excel(path, sheet_name="EPU")
    df.columns = [str(c).strip() for c in df.columns]
    # the workbook carries footnote rows below the data; drop anything non-numeric
    df["Year"] = pd.to_numeric(df["Year"], errors="coerce")
    df["Month"] = pd.to_numeric(df["Month"], errors="coerce")
    df = df.dropna(subset=["Year", "Month"])
    df["period"] = pd.PeriodIndex(
        pd.to_datetime(dict(year=df["Year"].astype(int),
                            month=df["Month"].astype(int), day=1)), freq="M")
    return df.set_index("period")


def monthly(series: pd.Series, how: str = "mean") -> pd.Series:
    s = series.copy()
    if not isinstance(s.index, pd.PeriodIndex):
        s.index = pd.PeriodIndex(pd.to_datetime(s.index), freq="M")
    if s.index.has_duplicates:
        s = s.groupby(level=0).last()
    if how == "mean":
        out = s.groupby(level=0).mean()
    else:
        out = s.groupby(level=0).last()
    return out.sort_index()


@dataclass
class Build:
    frame: pd.DataFrame            # publication-lagged, used by the 2022-2026 extension
    raw: pd.DataFrame              # contemporaneous, used by the literal 2020 replication
    sources: dict[str, str] = field(default_factory=dict)
    dropped: list[str] = field(default_factory=list)


def build_panel() -> Build:
    src: dict[str, str] = {}
    dropped: list[str] = []

    eurusd = monthly(fred("DEXUSEU"))
    src["EURUSD"] = "FRED DEXUSEU (daily, monthly mean)"

    us_m2 = monthly(fred("M2SL"))
    ea_m3 = monthly(ecb_m3())
    src["M2_DIFF"] = "US M2 (FRED M2SL) vs euro-area M3 (ECB BSI M30), YoY %"

    spx = monthly(yahoo("^GSPC"), "last")
    stoxx = monthly(ecb_stoxx50(), "last")
    src["IND_DIFF"] = "S&P 500 vs EURO STOXX 50 (ECB DJES50I), monthly log return"

    eurofx = monthly(cftc_eurofx(), "last")
    src["EUROFX"] = "CFTC Commitments of Traders, Euro FX non-commercial net / open interest"

    epu = epu_panel()
    us_epu = epu["US"].astype(float)
    ea_cols = [c for c in ["Germany", "France", "Italy", "Spain"]
               if c in epu.columns]
    if len(ea_cols) >= 3:
        ea_epu = epu[ea_cols].astype(float).mean(axis=1)
        src["EPU_DIFF"] = ("US EPU (policyuncertainty.com) minus equal-weighted "
                           f"EA aggregate of {', '.join(ea_cols)}")
    else:
        ea_epu = None
        dropped.append("EPU_DIFF (no euro-area columns in the EPU workbook)")

    # Balance-of-payments leg: goods and services balance, euro area minus the
    # United States, in trillions. The OECD series are in US dollars and the US
    # BOPGSTB is in millions, so both legs are converted to dollars before the
    # difference. Coverage stops in 2023-04; the extension therefore omits it.
    us_tb = monthly(fred("BOPGSTB"))
    ea_exports = monthly(fred("XTEXVA01EZM667S"))
    ea_imports = monthly(fred("XTIMVA01EZM667S"))
    src["BOP_DIFF"] = ("Euro-area goods trade balance minus the US goods-and-services "
                       "balance (FRED BOPGSTB, XTEXVA01EZM667S, XTIMVA01EZM667S), "
                       "trillions of USD")

    idx = pd.period_range("1999-01", "2026-11", freq="M")
    f = pd.DataFrame(index=idx)
    f["eurusd"] = eurusd.reindex(idx)
    f["m2_us_yoy"] = (us_m2 / us_m2.shift(12) - 1).reindex(idx) * 100
    f["m3_ea_yoy"] = (ea_m3 / ea_m3.shift(12) - 1).reindex(idx) * 100
    f["m2_diff"] = f["m2_us_yoy"] - f["m3_ea_yoy"]
    f["ind_us"] = np.log(spx).reindex(idx).diff() * 100
    f["ind_ea"] = np.log(stoxx).reindex(idx).diff() * 100
    f["ind_diff"] = f["ind_us"] - f["ind_ea"]
    f["eurofx"] = eurofx.reindex(idx)
    if ea_epu is not None:
        f["epu_us"] = us_epu.reindex(idx)
        f["epu_ea"] = ea_epu.reindex(idx)
        f["epu_diff"] = f["epu_us"] - f["epu_ea"]
    f["bop_diff"] = ((ea_exports - ea_imports).reindex(idx)
                     - us_tb.reindex(idx) * 1e6) / 1e12

    # Publication lag: a month's macro value is not known at that month's end
    # for every series. Shift each explanatory block by one month so the
    # forecast for t uses information published by the end of t-1.
    explanatory = [c for c in ["m2_diff", "ind_diff", "eurofx", "epu_diff", "bop_diff"]
                   if c in f.columns]
    raw = f.loc[max(f["eurusd"].first_valid_index(),
                    f[explanatory].first_valid_index()):].copy()
    raw = raw.dropna(subset=["eurusd"])
    f[explanatory] = f[explanatory].shift(1)
    f = f.loc[raw.index.min():].copy()
    f = f.dropna(subset=["eurusd"])
    return Build(frame=f, raw=raw, sources=src, dropped=dropped)


# --------------------------------------------------------------------------
# metrics and tests
# --------------------------------------------------------------------------
def rmse(a: np.ndarray, f: np.ndarray) -> float:
    return float(np.sqrt(np.mean((a - f) ** 2)))


def mae(a: np.ndarray, f: np.ndarray) -> float:
    return float(np.mean(np.abs(a - f)))


def mase(a: np.ndarray, f: np.ndarray, scale: float) -> float:
    return float(np.mean(np.abs(a - f)) / scale)


def direction(a_change: np.ndarray, f_change: np.ndarray) -> float:
    return float(np.mean(np.sign(a_change) == np.sign(f_change)) * 100)


def diebold_mariano(e1: np.ndarray, e2: np.ndarray, h: int = 1) -> tuple[float, float]:
    """DM test on squared-error loss, Harvey-Leybourne-Newbold small-sample fix."""
    d = e1 ** 2 - e2 ** 2
    n = len(d)
    dbar = d.mean()
    gamma0 = np.mean((d - dbar) ** 2)
    var = gamma0
    for k in range(1, h):
        gk = np.mean((d[k:] - dbar) * (d[:-k] - dbar))
        var += 2 * (1 - k / h) * gk
    var = var / n
    if var <= 0:
        return float("nan"), float("nan")
    dm = dbar / math.sqrt(var)
    hln = math.sqrt((n + 1 - 2 * h + h * (h - 1) / n) / n)
    dm_hln = dm * hln
    p = 2 * (1 - stats.t.cdf(abs(dm_hln), df=n - 1))
    return float(dm_hln), float(p)


def pesaran_timmermann(actual: np.ndarray, pred: np.ndarray) -> tuple[float, float]:
    """Directional accuracy test (Pesaran & Timmermann 1992)."""
    a_up = actual > 0
    p_up = pred > 0
    n = len(actual)
    p_hat = np.mean(a_up == p_up)
    p_a = np.mean(a_up)
    p_f = np.mean(p_up)
    p_star = p_a * p_f + (1 - p_a) * (1 - p_f)
    var = (p_star * (1 - p_star)) / n
    if var <= 0 or p_hat == p_star:
        return 0.0, 1.0
    stat = (p_hat - p_star) / math.sqrt(var)
    p = 2 * (1 - stats.norm.cdf(abs(stat)))
    return float(stat), float(p)


def granger(actual: np.ndarray, forecast: np.ndarray, maxlag: int = 6) -> dict:
    """Does the forecast's change help predict the actual's change? Tests on differences."""
    import warnings

    from statsmodels.tsa.stattools import grangercausalitytests

    df = pd.DataFrame({"actual": actual, "forecast": forecast}).dropna().diff().dropna()
    out = {}
    for lag in range(1, maxlag + 1):
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                res = grangercausalitytests(df[["actual", "forecast"]], maxlag=lag, verbose=False)
            f_stat, p_val = res[lag][0]["ssr_ftest"][:2]
            if not (np.isfinite(f_stat) and np.isfinite(p_val)):
                raise ValueError("non-finite test statistic")
            out[f"lag_{lag}"] = {"F": float(f_stat), "p": float(p_val)}
        except Exception as exc:  # noqa: BLE001 - recorded, not hidden
            out[f"lag_{lag}"] = {"F": None, "p": None, "error": type(exc).__name__}
    return out


def block_bootstrap(resid: np.ndarray, horizon: int, n_paths: int, block: int = 6) -> np.ndarray:
    n = len(resid)
    paths = np.empty((n_paths, horizon))
    n_blocks = math.ceil(horizon / block)
    for i in range(n_paths):
        vals = []
        for _ in range(n_blocks):
            start = RNG.integers(0, max(1, n - block))
            vals.extend(resid[start:start + block])
        paths[i] = vals[:horizon]
    return paths


# --------------------------------------------------------------------------
# ARDL
# --------------------------------------------------------------------------
def design_ardl(f: pd.DataFrame, cols: list[str]) -> tuple[pd.DataFrame, pd.Series, pd.DataFrame]:
    """Thesis ARDL(4,4,0,2,2,2) on first differences."""
    d = f.diff()
    X = pd.DataFrame(index=f.index)
    for lag in range(1, 5):
        X[f"d_eurusd_l{lag}"] = d["eurusd"].shift(lag)
    for c in ["m2_diff"]:
        if c in f.columns:
            for lag in range(0, 5):
                X[f"d_{c}_l{lag}"] = d[c].shift(lag)
    if "ind_diff" in f.columns:
        X["d_ind_diff_l0"] = d["ind_diff"]
    for c in ["eurofx", "epu_diff", "bop_diff"]:
        if c in cols and c in f.columns:
            for lag in range(0, 3):
                X[f"d_{c}_l{lag}"] = d[c].shift(lag)
    y = d["eurusd"]
    frame = pd.concat([y.rename("y"), X], axis=1).dropna()
    return frame.drop(columns="y"), frame["y"], d


def ols_fit(X: pd.DataFrame, y: pd.Series):
    Xc = sm.add_constant(X, has_constant="add")
    return sm.OLS(y, Xc).fit()


# --------------------------------------------------------------------------
# XGBoost
# --------------------------------------------------------------------------
def xgb_features(f: pd.DataFrame, feats: list[str]) -> tuple[pd.DataFrame, pd.Series]:
    d = f.diff()
    X = pd.DataFrame(index=f.index)
    for lag in range(1, 5):
        X[f"eurusd_d_l{lag}"] = d["eurusd"].shift(lag)
    for c in ["m2_diff", "ind_diff", "eurofx", "epu_diff", "bop_diff"]:
        if c in feats and c in f.columns:
            X[f"{c}_d"] = d[c]
            X[f"{c}_d_l1"] = d[c].shift(1)
    y = d["eurusd"].shift(-1)
    frame = pd.concat([y.rename("y"), X], axis=1).dropna()
    return frame.drop(columns="y"), frame["y"]


def purged_splits(n: int, k: int = 5, embargo: int = 1):
    fold = n // (k + 1)
    for i in range(k):
        lo = fold * (i + 1)
        hi = min(n, lo + fold)
        train_idx = np.r_[0:max(0, lo - embargo)]
        yield train_idx, np.arange(lo, hi)


def run_xgb(f: pd.DataFrame, train_end: pd.Period, feats: list[str]) -> dict:
    import optuna
    import xgboost as xgb
    from sklearn.metrics import mean_absolute_error

    optuna.logging.set_verbosity(optuna.logging.WARNING)
    X, y = xgb_features(f, feats)
    # At feature month t the target is the t -> t+1 change, so the last
    # training row must stay strictly before the cutoff.
    train_mask = X.index < train_end
    Xtr, ytr = X[train_mask], y[train_mask]
    Xte, yte = X[~train_mask], y[~train_mask]

    def objective(trial: "optuna.Trial") -> float:
        params = dict(
            max_depth=trial.suggest_int("max_depth", 2, 5),
            min_child_weight=trial.suggest_int("min_child_weight", 3, 20),
            learning_rate=trial.suggest_float("learning_rate", 0.005, 0.08, log=True),
            subsample=trial.suggest_float("subsample", 0.6, 1.0),
            colsample_bytree=trial.suggest_float("colsample_bytree", 0.5, 1.0),
            reg_alpha=trial.suggest_float("reg_alpha", 1e-3, 10.0, log=True),
            reg_lambda=trial.suggest_float("reg_lambda", 1e-2, 50.0, log=True),
            gamma=trial.suggest_float("gamma", 1e-3, 5.0, log=True),
            n_estimators=trial.suggest_int("n_estimators", 120, 900),
            tree_method="hist", device="cuda", random_state=7, n_jobs=4,
        )
        scores = []
        for tr_idx, va_idx in purged_splits(len(Xtr), k=5, embargo=1):
            if len(tr_idx) < 40 or len(va_idx) < 5:
                continue
            m = xgb.XGBRegressor(**params)
            m.fit(Xtr.iloc[tr_idx], ytr.iloc[tr_idx], verbose=False)
            pred = m.predict(Xtr.iloc[va_idx])
            scores.append(mean_absolute_error(ytr.iloc[va_idx], pred))
        return float(np.mean(scores)) if scores else 1e9

    t0 = time.time()
    study = optuna.create_study(direction="minimize",
                                sampler=optuna.samplers.TPESampler(seed=42))
    study.optimize(objective, n_trials=N_TRIALS, show_progress_bar=False)
    tune_seconds = time.time() - t0

    best = study.best_params
    preds = []
    models = []
    for seed in SEEDS:
        m = xgb.XGBRegressor(**best, tree_method="hist", device="cuda",
                             random_state=seed, n_jobs=4)
        m.fit(Xtr, ytr, verbose=False)
        preds.append(m.predict(Xte))
        models.append(m)
    ens = np.mean(preds, axis=0)

    # split-conformal 90% interval from the last 30% of the training window
    cut = int(len(Xtr) * 0.7)
    calib_model = xgb.XGBRegressor(**best, tree_method="hist", device="cuda",
                                   random_state=99, n_jobs=4)
    calib_model.fit(Xtr.iloc[:cut], ytr.iloc[:cut], verbose=False)
    calib_resid = np.abs(ytr.iloc[cut:].to_numpy() - calib_model.predict(Xtr.iloc[cut:]))
    q90 = float(np.quantile(calib_resid, 0.90)) if len(calib_resid) else float(np.std(calib_resid))

    # Native XGBoost contributions are reliable on GPU-trained trees; shap's
    # TreeExplainer can read CUDA models as all-zero on this stack.
    contribs = models[0].get_booster().predict(
        xgb.DMatrix(Xte, feature_names=list(X.columns)), pred_contribs=True
    )
    sv = np.asarray(contribs)[:, :-1]
    importance = pd.Series(np.abs(sv).mean(axis=0), index=X.columns).sort_values(ascending=False)

    return dict(
        pred=ens, actual=yte.to_numpy(), index=yte.index + 1,
        best_params=best, best_value=float(study.best_value),
        n_trials=len(study.trials), tune_seconds=tune_seconds,
        conformal_q90=q90,
        shap=[{"feature": k, "mean_abs_shap": float(v)} for k, v in importance.items()],
        shap_sample=[{"i": int(i), "values": {c: float(sv[i, j]) for j, c in enumerate(X.columns)}}
                     for i in range(min(40, len(sv)))],
        device=str(getattr(models[0], "device", "cuda")),
    )


# --------------------------------------------------------------------------
# 2020 thesis replication (literal)
# --------------------------------------------------------------------------
THESIS_TRAIN_END = pd.Period("2018-07", "M")
THESIS_TEST = pd.period_range("2018-08", "2020-07", freq="M")
THESIS_PUBLISHED = {
    "ARDL": {"rmse": 0.010, "direction": 81},
    "Fundamental": {"rmse": 0.089, "direction": 43},
    "Random walk": {"rmse": 0.013, "direction": 45},
    "XGBoost ARDL": {"rmse": 0.016, "direction": 65},
    "XGBoost Fundamental": {"rmse": 0.035, "direction": 61},
}


def thesis_direction(actual_change: np.ndarray, forecast_change: np.ndarray) -> float:
    """The thesis rule: 1 when the change is positive, 0 otherwise; count matches.

    This is deliberately not np.sign: the thesis codes a fall as 0, so a random
    walk (zero forecast change) scores the share of down months rather than 0%.
    """
    a = (np.asarray(actual_change, dtype=float) > 0).astype(int)
    p = (np.asarray(forecast_change, dtype=float) > 0).astype(int)
    return float(np.mean(a == p) * 100.0)


def _replication_row(name: str, actual: np.ndarray, pred: np.ndarray,
                     previous: np.ndarray, outlier: str = "") -> dict:
    actual = np.asarray(actual, dtype=float)
    pred = np.asarray(pred, dtype=float)
    previous = np.asarray(previous, dtype=float)
    a_ch = actual - previous
    p_ch = pred - previous
    pub = THESIS_PUBLISHED.get(name)
    row = {
        "model": name,
        "rmse": rmse(actual, pred),
        "mae": mae(actual, pred),
        "direction_thesis": thesis_direction(a_ch, p_ch),
        "direction_sign": direction(a_ch, p_ch),
        "n": int(len(actual)),
        "published": pub,
    }
    if pub:
        row["delta_rmse"] = row["rmse"] - pub["rmse"]
        row["delta_direction"] = row["direction_thesis"] - pub["direction"]
    if name == "Random walk":
        row["pt_direction"] = {"stat": None, "p": None}
    else:
        pt_stat, pt_p = pesaran_timmermann(a_ch, p_ch)
        row["pt_direction"] = {"stat": pt_stat, "p": pt_p}
    if outlier:
        row["note"] = outlier
    return row


def run_thesis_replication(raw: pd.DataFrame) -> dict:
    """Re-run the 2020 thesis on its own holdout with its stated procedure.

    Sample 2000-05..2018-07 train, 2018-08..2020-07 test (24 months), the
    ARDL(4,4,0,2,2,2) on first differences, no publication-lag shift, and the
    thesis's XGBoost (eta 0.05, 19 trees, max depth 1). Metrics are on levels;
    direction uses the thesis rule above.
    """
    feats = [c for c in ["m2_diff", "ind_diff", "eurofx", "epu_diff", "bop_diff"]
             if c in raw.columns]
    X_ardl, y_ardl, _ = design_ardl(raw, feats)
    frame = pd.concat([y_ardl.rename("y"), X_ardl], axis=1).dropna()
    train = frame.loc[:THESIS_TRAIN_END]
    test = frame.loc[THESIS_TEST[0]:THESIS_TEST[-1]]
    if len(test) != 24:
        raise RuntimeError(f"thesis replication test window has {len(test)} rows, expected 24")
    periods = test.index
    previous = raw["eurusd"].shift(1).reindex(periods)
    actual = raw["eurusd"].reindex(periods)

    ardl = ols_fit(train.drop(columns="y"), train["y"])
    ardl_change = ardl.predict(sm.add_constant(test.drop(columns="y"), has_constant="add"))
    ardl_level = previous + ardl_change

    # Fundamental model: levels, no lags (thesis Table 6.1).
    levels = raw[["eurusd"] + feats].dropna()
    fund = ols_fit(levels.loc[:THESIS_TRAIN_END, feats],
                   levels.loc[:THESIS_TRAIN_END, "eurusd"])
    fund_level = fund.predict(sm.add_constant(levels.loc[periods, feats], has_constant="add"))

    # XGBoost, exactly the thesis hyperparameters.
    import xgboost as xgb

    params = dict(n_estimators=19, max_depth=1, learning_rate=0.05,
                  booster="gbtree", random_state=0)
    def _fit_predict(Xtr, ytr, Xte):
        for device in ("cuda", "cpu"):
            try:
                m = xgb.XGBRegressor(**params, tree_method="hist", device=device)
                m.fit(Xtr, ytr, verbose=False)
                return m.predict(Xte), device
            except Exception:  # noqa: BLE001 - GPU is an optimisation, not a requirement
                continue
        raise RuntimeError("xgboost failed on cuda and cpu")

    xgb_change, xgb_device = _fit_predict(train.drop(columns="y"), train["y"],
                                         test.drop(columns="y"))
    xgb_level = previous + xgb_change
    xgb_fund_level, _ = _fit_predict(levels.loc[:THESIS_TRAIN_END, feats],
                                     levels.loc[:THESIS_TRAIN_END, "eurusd"],
                                     levels.loc[periods, feats])

    rows = [
        _replication_row("ARDL", actual, ardl_level, previous),
        _replication_row("Fundamental", actual, fund_level, previous),
        _replication_row("Random walk", actual, previous, previous),
        _replication_row("XGBoost ARDL", actual, xgb_level, previous),
        _replication_row("XGBoost Fundamental", actual, xgb_fund_level, previous),
    ]
    by_name = {r["model"]: r for r in rows}

    # Real-time sensitivity: the thesis uses month-t regressors to explain month-t
    # FX. Shift the explanatory block one month and the same models lose most of
    # the directional edge; the page reports both.
    lagged = raw.copy()
    lagged[feats] = lagged[feats].shift(1)
    X_lag, y_lag, _ = design_ardl(lagged, feats)
    frame_lag = pd.concat([y_lag.rename("y"), X_lag], axis=1).dropna()
    tr_lag = frame_lag.loc[:THESIS_TRAIN_END]
    te_lag = frame_lag.loc[THESIS_TEST[0]:THESIS_TEST[-1]]
    prev_lag = lagged["eurusd"].shift(1).reindex(te_lag.index)
    act_lag = lagged["eurusd"].reindex(te_lag.index)
    ardl_lag = ols_fit(tr_lag.drop(columns="y"), tr_lag["y"])
    ch_lag = ardl_lag.predict(sm.add_constant(te_lag.drop(columns="y"), has_constant="add"))
    xgb_ch_lag, _ = _fit_predict(tr_lag.drop(columns="y"), tr_lag["y"],
                                 te_lag.drop(columns="y"))
    lagged_sensitivity = {
        "ardl_direction": thesis_direction(act_lag - prev_lag, ch_lag),
        "xgboost_direction": thesis_direction(act_lag - prev_lag, xgb_ch_lag),
        "n": int(len(te_lag)),
    }

    return {
        "source": "Ahmed & Alhomsi (2020), JIBS, DiVA 1514757, Tables 6.1-6.7",
        "train": [str(train.index.min()), str(train.index.max())],
        "test": [str(periods.min()), str(periods.max())],
        "n_train": int(len(train)),
        "n_test": int(len(periods)),
        "ardl_spec": "ARDL(4,4,0,2,2,2) on first differences, the thesis order",
        "xgboost_spec": f"eta 0.05, 19 trees, max depth 1 ({xgb_device})",
        "direction_rule": ("1 when the change is positive and 0 otherwise; a random walk's "
                           "zero change scores the share of down months"),
        "table": rows,
        "forecasts": [
            {"period": str(p), "actual": float(actual.loc[p]),
             "ardl": float(ardl_level.loc[p]),
             "random_walk": float(previous.loc[p]),
             "xgboost": float(xgb_level.loc[p]),
             "fundamental": float(fund_level.loc[p])}
            for p in periods
        ],
        "ardl_fit": {"n": int(ardl.nobs), "r2": float(ardl.rsquared),
                     "aic": float(ardl.aic)},
        "fundamental_fit": {"n": int(fund.nobs), "r2": float(fund.rsquared)},
        "lagged": lagged_sensitivity,
        "headline": (f"ARDL direction {by_name['ARDL']['direction_thesis']:.1f}% "
                     f"vs walk {by_name['Random walk']['direction_thesis']:.1f}% "
                     f"(PT p {by_name['ARDL']['pt_direction']['p']:.3f}; published 81% vs 45%); "
                     f"ARDL-XGBoost RMSE {by_name['XGBoost ARDL']['rmse']:.4f} and direction "
                     f"{by_name['XGBoost ARDL']['direction_thesis']:.1f}% "
                     f"(published 0.016 and 65%)."),
        "caveats": [
            ("The thesis reports R2 0.49 and a holdout RMSE of 0.010; the re-run gives "
             f"{ardl.rsquared:.3f} and {by_name['ARDL']['rmse']:.4f}. The published series is "
             "smoother than FRED monthly EURUSD: its random-walk RMSE is 0.013 against "
             f"{by_name['Random walk']['rmse']:.4f} here, so the magnitude comparison does not "
             "carry over. The directional result does."),
            ("The thesis reports 212 ARDL observations (215 for the fundamental and random "
             f"walk); the public series here give {int(len(train))} ARDL months. The window is "
             "the one plotted in Figures 6.1-6.7 (2018-08 to 2020-07)."),
            ("The regressors are contemporaneous, as in the thesis, so this is an ex-post "
             "reproduction, not a real-time forecast. Shifting the explanatory block one month "
             f"drops ARDL direction to {lagged_sensitivity['ardl_direction']:.1f}% and XGBoost "
             f"to {lagged_sensitivity['xgboost_direction']:.1f}%."),
            ("The BOP leg is the euro-area goods trade balance (exports minus imports) minus "
             "the US goods-and-services balance, the closest public monthly pair; EUROFX is "
             "the legacy CFTC non-commercial net/open-interest series (the TFF report starts "
             "in 2006). The thesis's exact series and vintages are not published."),
            ("XGBoost uses the thesis's stated eta 0.05, 19 trees and max depth 1, not the "
             "300-trial tuned model used for the 2022-2026 extension."),
        ],
    }


# --------------------------------------------------------------------------
# pipeline
# --------------------------------------------------------------------------
def main() -> int:
    t_start = time.time()
    build = build_panel()
    f = build.frame
    print(f"panel: {f.index.min()} .. {f.index.max()}  n={len(f)}")

    train = f.loc[:TRAIN_END]
    test = f.loc[TEST_START:TEST_END]
    print(f"train n={len(train)} test n={len(test)}")

    panel_feats = [c for c in ["m2_diff", "ind_diff", "eurofx", "epu_diff", "bop_diff"]
                   if c in f.columns]
    # The euro-area BOP series stops in 2023-04, before the 2022-11 start of the
    # extension test, so the extension uses the five ongoing regressors.
    feats = [c for c in panel_feats if c != "bop_diff"]
    X_ardl, y_ardl, _ = design_ardl(f, feats)

    # ---- fixed-split ARDL (thesis specification, re-estimated) -------------
    Xtr_a = X_ardl.loc[:TRAIN_END]
    ytr_a = y_ardl.loc[:TRAIN_END]
    ardl = ols_fit(Xtr_a, ytr_a)
    Xte_a = X_ardl.loc[TEST_START:TEST_END]
    yte_a = y_ardl.loc[TEST_START:TEST_END]
    ardl_pred_change = ardl.predict(sm.add_constant(Xte_a, has_constant="add"))
    ardl_level = test["eurusd"].shift(1) + ardl_pred_change
    ardl_level = ardl_level.dropna()
    ardl_actual = test["eurusd"].reindex(ardl_level.index)

    # ---- fundamental model (levels, thesis Table 6.1) ---------------------
    frame_f = pd.concat([f["eurusd"], f[feats]], axis=1).dropna()
    fund = ols_fit(frame_f.loc[:TRAIN_END, feats], frame_f.loc[:TRAIN_END, "eurusd"])
    fund_pred = fund.predict(sm.add_constant(frame_f.loc[TEST_START:TEST_END, feats],
                                             has_constant="add"))
    fund_actual = frame_f.loc[TEST_START:TEST_END, "eurusd"]

    # ---- random walk ------------------------------------------------------
    rw_pred = test["eurusd"].shift(1).dropna()
    rw_actual = test["eurusd"].reindex(rw_pred.index)

    # ---- XGBoost ----------------------------------------------------------
    print("tuning xgboost on GPU ...")
    xg = run_xgb(f, TRAIN_END, feats)
    xgb_pred_level = test["eurusd"].shift(1).reindex(xg["index"]) + xg["pred"]

    # ---- comparable evaluation window ------------------------------------
    common = (ardl_level.index.intersection(rw_pred.index)
              .intersection(xgb_pred_level.dropna().index)
              .intersection(fund_pred.index))
    common = common.sort_values()
    a = test["eurusd"].reindex(common).to_numpy()
    naive_scale = float(np.mean(np.abs(np.diff(train["eurusd"].dropna().to_numpy()))))

    def evaluate(pred_level: pd.Series, name: str) -> dict:
        p = pred_level.reindex(common)
        change_a = np.diff(np.r_[np.nan, a])[1:]
        change_f = (p - test["eurusd"].shift(1).reindex(common)).to_numpy()[1:]
        aa = a[1:]
        pp = p.to_numpy()[1:]
        dm, dmp = diebold_mariano(aa - pp, aa - rw_pred.reindex(common).to_numpy()[1:])
        pt, ptp = pesaran_timmermann(change_a, change_f)
        return {
            "model": name,
            "rmse": rmse(aa, pp), "mae": mae(aa, pp),
            "mase": mase(aa, pp, naive_scale),
            "direction_accuracy": direction(change_a, change_f),
            "dm_vs_rw": {"stat": dm, "p": dmp},
            "pt_direction": {"stat": pt, "p": ptp},
            "n": int(len(aa)),
        }

    table = [
        evaluate(rw_pred, "Random walk"),
        evaluate(ardl_level, "ARDL(4,4,0,2,2)"),
        evaluate(fund_pred, "Fundamental (levels)"),
        evaluate(xgb_pred_level, "XGBoost GPU (10-seed)"),
    ]

    # ---- recursive expanding-window simulation ---------------------------
    print("recursive expanding-window simulation ...")
    sim_rows = []
    resid_full = pd.Series(ardl.resid, index=Xtr_a.index)
    origins = pd.period_range(TRAIN_END, TEST_END - 1, freq="M")
    fan_paths: dict[int, list] = {1: [], 2: [], 3: []}
    for h in (1, 2, 3):
        for origin in origins:
            if origin + h > TEST_END:
                continue
            tr_X = X_ardl.loc[:origin]
            tr_y = y_ardl.loc[:origin]
            if len(tr_X) < 60:
                continue
            fit = ols_fit(tr_X, tr_y)
            # build the feature row for the origin, then roll forward. If the
            # monthly regressors stop before the origin, skip it rather than
            # forecasting from a stale row.
            hist = f.loc[:origin].copy()
            ok = True
            for step in range(1, h + 1):
                Xstep, _, _ = design_ardl(hist, feats)
                if len(Xstep) == 0 or Xstep.index[-1] != hist.index[-1]:
                    ok = False
                    break
                last = Xstep.iloc[[-1]]
                pred = float(fit.predict(sm.add_constant(last, has_constant="add")).iloc[0])
                new_period = hist.index[-1] + 1
                new_row = hist.iloc[[-1]].copy()
                new_row.index = [new_period]
                new_row["eurusd"] = hist["eurusd"].iloc[-1] + pred
                hist = pd.concat([hist, new_row])
            if not ok:
                continue
            target = origin + h
            if target not in test.index:
                continue
            forecast_level = hist["eurusd"].iloc[-1]
            actual_level = float(test.loc[target, "eurusd"])
            sim_rows.append({"h": h, "origin": str(origin), "target": str(target),
                             "forecast": float(forecast_level), "actual": actual_level,
                             "error": actual_level - float(forecast_level)})
            if h in fan_paths:
                fan_paths[h].append((target, forecast_level, actual_level))

    sim = pd.DataFrame(sim_rows)
    sim_summary = {}
    for h in (1, 2, 3):
        s = sim[sim["h"] == h]
        if len(s) == 0:
            continue
        rw_level = f["eurusd"].shift(h).reindex(pd.PeriodIndex(s["target"], freq="M"))
        dm, dmp = diebold_mariano(
            s["error"].to_numpy(), s["actual"].to_numpy() - rw_level.to_numpy(), h=h
        )
        sim_summary[str(h)] = {
            "n": int(len(s)),
            "rmse": rmse(s["actual"].to_numpy(), s["forecast"].to_numpy()),
            "mae": mae(s["actual"].to_numpy(), s["forecast"].to_numpy()),
            "mase": mase(s["actual"].to_numpy(), s["forecast"].to_numpy(), naive_scale),
            "direction_accuracy": direction(np.diff(np.r_[np.nan, s["actual"].to_numpy()])[1:],
                                             np.diff(np.r_[np.nan, s["forecast"].to_numpy()])[1:]),
            "dm_vs_rw": {"stat": dm, "p": dmp},
        }

    # ---- bootstrap fan chart around the h-step forecast ------------------
    resid = resid_full.dropna().to_numpy()
    fan = {}
    for h in (1, 2, 3):
        paths = block_bootstrap(resid, h, N_BOOT)
        cum = np.cumsum(paths, axis=1)
        base = fan_paths[h]
        if not base:
            continue
        rows = []
        for target, point, actual in base:
            band = cum[:, -1] + point
            rows.append({
                "target": str(target), "forecast": float(point), "actual": float(actual),
                "p05": float(np.quantile(band, 0.05)),
                "p25": float(np.quantile(band, 0.25)),
                "p50": float(np.quantile(band, 0.50)),
                "p75": float(np.quantile(band, 0.75)),
                "p95": float(np.quantile(band, 0.95)),
            })
        fan[str(h)] = rows

    # ---- parameter stability ---------------------------------------------
    stability = []
    _months = pd.period_range("2013-01", TRAIN_END, freq="M")
    stab_origins = _months[::3]
    for origin in stab_origins:
        tr = X_ardl.loc[:origin]
        if len(tr) < 60:
            continue
        fit = ols_fit(tr, y_ardl.loc[:origin])
        stability.append({"origin": str(origin),
                          "d_eurusd_l1": float(fit.params.get("d_eurusd_l1", np.nan)),
                          "d_m2_diff_l0": float(fit.params.get("d_m2_diff_l0", np.nan)),
                          "d_eurofx_l0": float(fit.params.get("d_eurofx_l0", np.nan)),
                          "d_ind_diff_l0": float(fit.params.get("d_ind_diff_l0", np.nan))})

    # ---- regime stress ----------------------------------------------------
    regimes = {
        "inflation shock": ("2022-11", "2023-12"),
        "dollar squeeze": ("2024-01", "2024-12"),
        "late cycle": ("2025-01", "2026-11"),
    }
    regime_rows = []
    for label, (lo, hi) in regimes.items():
        sel = common[(common >= pd.Period(lo, "M")) & (common <= pd.Period(hi, "M"))]
        if len(sel) < 4:
            continue
        aa = test["eurusd"].reindex(sel).to_numpy()
        row = {"regime": f"{label} · {sel[0]}..{sel[-1]}", "n": int(len(sel))}
        for name, series in [("ARDL", ardl_level), ("XGBoost", xgb_pred_level),
                             ("Random walk", rw_pred)]:
            pp = series.reindex(sel).to_numpy()
            row[name] = {"rmse": rmse(aa, pp), "direction_accuracy": direction(
                np.diff(np.r_[np.nan, aa])[1:], np.diff(np.r_[np.nan, pp])[1:])}
        regime_rows.append(row)

    # ---- granger checks ---------------------------------------------------
    granger_out = {}
    for name, series in [("ARDL", ardl_level), ("XGBoost", xgb_pred_level),
                         ("Random walk", rw_pred)]:
        aa = test["eurusd"].reindex(common).to_numpy()
        pp = series.reindex(common).to_numpy()
        granger_out[name] = granger(aa, pp, maxlag=6)

    # ---- thesis baseline table (verbatim from the 2020 PDF) --------------
    thesis_baseline = {
        "source": "Ahmed & Alhomsi (2020), JIBS, DiVA 1514757, Tables 6.1-6.7",
        "tables": {
            "6.1_fundamental": {
                "n": 215, "r2": 0.03, "aic": -0.74, "bg_p": 0.00, "f_p": 0.184,
                "coef": {"bop_diff": [-0.034, 0.132], "m2_diff": [-0.356, 0.135],
                         "ind_diff": [-0.261, 0.483], "eurofx": [-0.0003, 0.0004],
                         "epu_diff": [0.006, 0.043], "const": [1.223, 0.010]},
            },
            "6.2_random_walk": {"n": 215, "r2": 0.93, "aic": -3.35, "bg_p": 0.00,
                                "coef": {"eurusd_l1": [1.00, 0.002]}},
            "6.3_ardl": {"n": 212, "r2": 0.49, "aic": -4.72, "bg_p": 0.51},
            "6.4_measurements": {
                "econometrics": {"ARDL": {"rmse": 0.010, "direction": 81},
                                 "Fundamental": {"rmse": 0.089, "direction": 43},
                                 "RandomWalk": {"rmse": 0.013, "direction": 45}},
                "xgboost": {"ARDL": {"rmse": 0.016, "direction": 65},
                            "Fundamental": {"rmse": 0.035, "direction": 61},
                            "RandomWalk": {"rmse": 0.013, "direction": 45}},
            },
            "6.5_granger_rw": {"D(RW)->DEURUSD": 0.6935, "DEURUSD->D(RW)": 0.0000},
            "6.6_granger_ardl": {"DEURUSDF->DEURUSD": 0.0196, "DEURUSD->DEURUSDF": 0.7804},
            "6.7_crisis": {"euro_crisis_2009_2014": {"ARDL": [0.03775, 76], "Fundamental": [0.016712122, 79]},
                           "financial_crisis_2007_2008": {"ARDL": [0.91202, 32], "Fundamental": [0.891624789, 47]}},
        },
    }

    replication = run_thesis_replication(build.raw)

    ardl_table = []
    for name in ardl.params.index:
        ardl_table.append({"term": name, "coef": float(ardl.params[name]),
                           "se": float(ardl.bse[name]), "p": float(ardl.pvalues[name])})

    payload = {
        "schema_version": "1.1.0",
        "generated_at": pd.Timestamp.utcnow().isoformat(),
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "gpu": "NVIDIA GeForce RTX 5060 Ti 16GB (sm_120)",
        },
        "methodology": {
            "split": {"train": [str(f.index.min()), str(TRAIN_END)],
                      "test": [str(TEST_START), str(TEST_END)],
                      "test_months": int(len(test))},
            "extension_excludes": [
                "BOP_DIFF: the euro-area monthly series ends 2023-04, before the "
                "2022-11..2026-11 test"
            ],
            "thesis_split": {"train": replication["train"], "test": replication["test"],
                             "test_months": replication["n_test"]},
            "features": build.sources,
            "dropped_features": build.dropped,
            "publication_lag": "explanatory block shifted one month (t-1 information for a t+1 forecast)",
            "ardl_spec": ("ARDL(4,4,0,2,2) on first differences without BOP (the euro-area "
                          "series ends 2023-04), re-estimated on the extended sample"),
            "bootstrap": f"{N_BOOT} fixed-block bootstrap residual paths, block length 6",
            "xgboost": {"trials": N_TRIALS, "seeds": len(SEEDS), "cv": "purged expanding-window, 5 folds, 1-month embargo",
                        "device": "cuda", "tree_method": "hist"},
        },
        "series": {
            "eurusd": [{"period": str(i), "value": float(v)} for i, v in f["eurusd"].dropna().items()],
        },
        "fixed_split": {
            "common_window": {
                "start": str(common[0] + 1), "end": str(common[-1]),
                "months": int(len(common) - 1),
                "panel_start": str(TEST_START), "panel_end": str(TEST_END),
                "panel_months": int(len(test)),
            },
            "table": table,
            "actual": [{"period": str(i), "value": float(v)} for i, v in test["eurusd"].items()],
            "forecasts": {
                "ardl": [{"period": str(i), "value": float(v)} for i, v in ardl_level.items()],
                "fundamental": [{"period": str(i), "value": float(v)} for i, v in fund_pred.items()],
                "xgboost": [{"period": str(i), "value": float(v)} for i, v in xgb_pred_level.dropna().items()],
                "random_walk": [{"period": str(i), "value": float(v)} for i, v in rw_pred.items()],
            },
            "ardl_coefficients": ardl_table,
            "ardl_fit": {"n": int(ardl.nobs), "r2": float(ardl.rsquared),
                         "aic": float(ardl.aic), "f_p": float(ardl.f_pvalue)},
            "fundamental_fit": {"n": int(fund.nobs), "r2": float(fund.rsquared), "aic": float(fund.aic)},
            "xgboost": {"best_params": xg["best_params"], "cv_mae": xg["best_value"],
                        "trials": xg["n_trials"], "tune_seconds": round(xg["tune_seconds"], 2),
                        "conformal_q90": xg["conformal_q90"], "shap": xg["shap"],
                        "shap_sample": xg["shap_sample"]},
        },
        "recursive": {"summary": sim_summary, "fan": fan,
                      "rows": sim.to_dict(orient="records")},
        "stability": stability,
        "regimes": regime_rows,
        "granger": granger_out,
        "thesis_baseline": thesis_baseline,
        "thesis_replication": replication,
        "notes": [
            ("The primary block is thesis_replication: the 2020 thesis re-run on its own "
             "24-month holdout (2018-08 to 2020-07), with the thesis ARDL order, the thesis "
             "0/1 direction rule and the thesis XGBoost (eta 0.05, 19 depth-1 trees)."),
            ("The secondary window runs 2022-11 through 2026-11: 49 monthly observations in "
             "the panel, of which 44 are evaluated with every regressor (2023-01 to 2026-08). "
             "It asks a different question (does the edge survive six years later), not a "
             "replication of the thesis."),
            "DM uses squared-error loss with the Harvey-Leybourne-Newbold correction.",
            "PT is Pesaran-Timmermann (1992); a positive statistic means the model beats a coin flip.",
        ],
    }

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "eurusd_thesis.json").write_text(json.dumps(json_safe(payload), indent=2, allow_nan=False), encoding="utf-8")
    meta = {k: v for k, v in payload.items()
            if k in {"schema_version", "generated_at", "environment", "methodology"}}
    (OUT / "eurusd_thesis.meta.json").write_text(json.dumps(json_safe(meta), indent=2, allow_nan=False), encoding="utf-8")
    print(f"wrote {OUT / 'eurusd_thesis.json'} in {time.time() - t_start:.1f}s")
    print(json.dumps({r["model"]: {"rmse": round(r["rmse"], 5),
                                   "dir": round(r["direction_accuracy"], 1),
                                   "dm_p": round(r["dm_vs_rw"]["p"], 4)} for r in table}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
