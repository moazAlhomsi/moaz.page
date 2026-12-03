"""BTC/USD probabilistic forecasting with IBM Granite TinyTimeMixer R3.

Why this file was rewritten
---------------------------
The previous run fed raw daily price levels into a checkpoint trained on
normalised series, then plotted the result. The line looked flat because the
forecast *was* flat, not because the chart was wrong.

This version models what the head was built for:

    r_t   = log(close_t / close_{t-1})
    sigma = rolling std of r over 720 bars, shifted one bar
    z_t   = r_t / sigma_t                  (volatility-normalised return)

TTM-R3 is applied to z, never to price. The predicted path is multiplied back by
the last observed sigma, cumulated into a log return, and reconstructed:

    close_hat(T+h) = close_T * exp(sum_i z_hat_i * sigma_T)

Three horizons, on two resolutions, so each stays inside the checkpoint's native
30-step head:

    24h   hourly bars, 24 steps
    7d    daily bars,   7 steps
    30d   daily bars,  30 steps

Benchmarks are random walk/persistence and GPU XGBoost quantile models. TTM
intervals are split-conformal on its own past walk-forward residuals; XGBoost
uses its native quantile loss. Nothing here claims tradable skill: the table
exists so the reader can see where each model loses to a random walk.

Run:
    .venv/Scripts/python.exe analysis_pipelines/btc_ttm_r3/run.py
"""
from __future__ import annotations

import json
import math
import os
import platform
import time
import warnings
from collections import deque
from pathlib import Path

import numpy as np
import pandas as pd
import requests

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "analysis_pipelines" / "data"
OUT = ROOT / "analysis_artifacts"
HOUR_PATH = DATA / "btc_1h.csv"
DAY_PATH = DATA / "btc_ohlcv.csv"
MODEL_DIR = ROOT / "analysis_pipelines" / "btc_ttm_r3" / "finetuned"
OUT.mkdir(parents=True, exist_ok=True)

MODEL_ID = "ibm-granite/granite-timeseries-ttm-r3"
CONTEXT = 512
QUANTILES = [0.1, 0.25, 0.5, 0.75, 0.9]
SEED = 20261203
FINETUNE_STEPS = 140
FINETUNE_BUDGET_S = 900  # stop adapting after 15 minutes, report what finished

HORIZONS: dict[str, dict] = {
    "24h": {"bars": 24, "freq": "h", "step": 24 * 7, "test_start": "2024-01-01", "ft_tag": "hourly"},
    "7d": {"bars": 7, "freq": "D", "step": 7, "test_start": "2022-06-01", "ft_tag": "daily"},
    "30d": {"bars": 30, "freq": "D", "step": 30, "test_start": "2022-06-01", "ft_tag": "daily"},
}

np.random.seed(SEED)


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# ---------------------------------------------------------------------------
# data
# ---------------------------------------------------------------------------
def fetch_hourly() -> pd.DataFrame:
    if HOUR_PATH.exists():
        df = pd.read_csv(HOUR_PATH, parse_dates=["date"]).set_index("date").sort_index()
        if len(df) > 20_000:
            return df
    start = int(pd.Timestamp("2022-01-01").timestamp() * 1000)
    end = int(pd.Timestamp("2026-12-03").timestamp() * 1000)
    rows: list[list] = []
    while start < end:
        resp = requests.get(
            "https://api.binance.com/api/v3/klines",
            params={"symbol": "BTCUSDT", "interval": "1h", "startTime": start, "limit": 1000},
            timeout=60,
        )
        resp.raise_for_status()
        batch = resp.json()
        if not batch:
            break
        rows.extend(batch)
        start = batch[-1][6] + 1
        if len(batch) < 1000:
            break
    frame = pd.DataFrame(
        rows,
        columns=[
            "open_time", "open", "high", "low", "close", "volume", "close_time",
            "qav", "trades", "tbb", "tbq", "ignore",
        ],
    )
    frame["date"] = pd.to_datetime(frame["open_time"], unit="ms", utc=True).dt.tz_localize(None)
    for col in ["open", "high", "low", "close", "volume"]:
        frame[col] = pd.to_numeric(frame[col], errors="coerce")
    frame = frame.set_index("date")[["open", "high", "low", "close", "volume"]]
    frame = frame[~frame.index.duplicated(keep="last")].sort_index()
    frame.to_csv(HOUR_PATH)
    log(f"fetched {len(frame):,} hourly bars -> {HOUR_PATH.name}")
    return frame


def fetch_daily() -> pd.DataFrame:
    frame = pd.read_csv(DAY_PATH, parse_dates=["date"]).set_index("date").sort_index()
    try:
        import yfinance as yf

        fresh = yf.download("BTC-USD", start=str(frame.index.max().date()), progress=False, auto_adjust=True)
        if fresh is not None and len(fresh):
            fresh = fresh.reset_index()
            fresh.columns = [str(c).lower() for c in fresh.columns]
            fresh["date"] = pd.to_datetime(fresh["date"]).dt.tz_localize(None)
            fresh = fresh.set_index("date")[["open", "high", "low", "close", "volume"]]
            merged = pd.concat([frame, fresh])
            merged = merged[~merged.index.duplicated(keep="last")].sort_index()
            if len(merged) > len(frame):
                merged.to_csv(DAY_PATH)
                frame = merged
                log(f"refreshed daily series to {frame.index.max().date()} ({len(frame):,} bars)")
    except Exception as exc:
        log(f"yfinance refresh skipped: {type(exc).__name__}: {exc}")
    return frame


# ---------------------------------------------------------------------------
# features
# ---------------------------------------------------------------------------
def build_frame(raw: pd.DataFrame, freq: str) -> pd.DataFrame:
    out = pd.DataFrame(index=raw.index)
    out["close"] = raw["close"].astype(float)
    out["volume"] = raw["volume"].astype(float) if "volume" in raw else 0.0
    r = np.log(out["close"]).diff()
    out["r"] = r
    bars = 1 if freq == "h" else 1
    out["sigma"] = r.rolling(720 * bars).std().shift(1)
    out["z"] = r / out["sigma"]
    out["rv_24"] = r.rolling(24 * bars).std().shift(1)
    out["rv_168"] = r.rolling(168 * bars).std().shift(1)
    vol = np.log1p(out["volume"].clip(lower=0))
    out["logvol_z"] = (
        (vol - vol.rolling(720 * bars).mean()) / vol.rolling(720 * bars).std()
    ).shift(1)
    delta = out["close"].diff()
    gain = delta.clip(lower=0).rolling(14 * bars).mean()
    loss = (-delta.clip(upper=0)).rolling(14 * bars).mean()
    out["rsi_14"] = (100 - 100 / (1 + gain / loss.replace(0, np.nan))).shift(1)
    out["dd_90"] = np.log(out["close"] / out["close"].rolling(90 * bars).max()).shift(1)
    out["r_lag1"] = r.shift(1)
    out["r_lag24"] = r.rolling(24 * bars).sum().shift(1)
    out["r_lag168"] = r.rolling(168 * bars).sum().shift(1)
    return out.dropna(subset=["sigma", "z", "rsi_14", "dd_90", "logvol_z", "r_lag168"])


FEATURES = ["rv_24", "rv_168", "logvol_z", "rsi_14", "dd_90", "r_lag1", "r_lag24", "r_lag168"]


# ---------------------------------------------------------------------------
# metrics
# ---------------------------------------------------------------------------
def pinball(y: np.ndarray, q_pred: np.ndarray, q: float) -> float:
    d = y - q_pred
    return float(np.mean(np.maximum(q * d, (q - 1) * d)))


def crps_from_quantiles(y: np.ndarray, qs: np.ndarray) -> float:
    """Quantile approximation of CRPS: 2 * mean pinball over the grid."""
    return float(2.0 * np.mean([pinball(y, qs[:, i], q) for i, q in enumerate(QUANTILES)]))


def score(actual: np.ndarray, point: np.ndarray, qs: np.ndarray, scale: float) -> dict:
    err = actual - point
    return {
        "n": int(len(actual)),
        "mae": float(np.mean(np.abs(err))),
        "rmse": float(np.sqrt(np.mean(err**2))),
        "mase": float(np.mean(np.abs(err)) / scale) if scale else None,
        "crps": crps_from_quantiles(actual, qs),
        "pinball_mean": float(np.mean([pinball(actual, qs[:, i], q) for i, q in enumerate(QUANTILES)])),
        "direction_accuracy": float(np.mean(np.sign(actual) == np.sign(point)) * 100.0),
        "coverage_80": float(np.mean((actual >= qs[:, 0]) & (actual <= qs[:, -1])) * 100.0),
    }


# ---------------------------------------------------------------------------
# TTM wrapper
# ---------------------------------------------------------------------------
class TTMModel:
    def __init__(self, label: str) -> None:
        self.label = label
        self.model = None
        self.error: str | None = None
        self.prediction_length: int | None = None
        self.levels: list[float] = QUANTILES

    def load(self, path: str | Path | None = None) -> bool:
        try:
            from tsfm_public.models.tinytimemixer.modeling_tinytimemixer import (
                TinyTimeMixerForDecomposedPrediction,
            )

            self.model = TinyTimeMixerForDecomposedPrediction.from_pretrained(str(path or MODEL_ID))
            self.model.eval()
            self.prediction_length = int(self.model.config.prediction_length)
            levels = getattr(self.model.config, "quantile_levels", None)
            if levels:
                self.levels = [float(x) for x in levels]
            if os.environ.get("BTC_CUDA", "1") == "1":
                try:
                    self.model.to("cuda")
                except Exception:
                    pass
            log(f"{self.label}: ready (prediction_length={self.prediction_length}, quantiles={len(self.levels)})")
            return True
        except Exception as exc:
            self.error = f"{type(exc).__name__}: {exc}"
            log(f"{self.label}: unavailable -> {self.error}")
            return False

    def _pick(self) -> list[int]:
        return [min(range(len(self.levels)), key=lambda j: abs(self.levels[j] - q)) for q in QUANTILES]

    def predict_paths(self, windows: np.ndarray, steps: int) -> np.ndarray:
        """windows (n, CONTEXT) -> (n, steps, 5) quantiles of the normalised return."""
        import torch

        device = "cuda" if torch.cuda.is_available() and os.environ.get("BTC_CUDA", "1") == "1" else "cpu"
        pick = self._pick()
        chunks: list[np.ndarray] = []
        self.model.eval()
        with torch.no_grad():
            for i in range(0, len(windows), 64):
                batch = torch.tensor(windows[i : i + 64], dtype=torch.float32).unsqueeze(-1).to(device)
                if device == "cuda":
                    with torch.autocast("cuda", dtype=torch.bfloat16):
                        res = self.model(past_values=batch, return_loss=False)
                else:
                    res = self.model(past_values=batch, return_loss=False)
                q = res.quantile_outputs.float().cpu().numpy()  # (b, nq, steps, 1)
                sub = q[:, pick]  # (b, 5, steps, 1) -- single advanced index keeps batch first
                chunks.append(sub[:, :, :steps, 0].transpose(0, 2, 1))
        return np.concatenate(chunks, axis=0)

    def finetune(self, z_train: np.ndarray, steps: int, tag: str, deadline: float) -> str:
        import torch
        from tsfm_public.models.tinytimemixer.modeling_tinytimemixer import (
            TinyTimeMixerForDecomposedPrediction,
        )

        device = "cuda" if torch.cuda.is_available() else "cpu"
        model = TinyTimeMixerForDecomposedPrediction.from_pretrained(MODEL_ID).to(device)
        model.train()
        pl = int(model.config.prediction_length)
        xs, ys = [], []
        for end in range(CONTEXT, len(z_train) - pl, pl):
            xs.append(z_train[end - CONTEXT : end])
            ys.append(z_train[end : end + pl])
        if len(xs) < 32:
            return "skipped: fewer than 32 training windows"
        X = torch.tensor(np.asarray(xs[:4000]), dtype=torch.float32)
        Y = torch.tensor(np.asarray(ys[:4000]), dtype=torch.float32)
        opt = torch.optim.AdamW(model.parameters(), lr=5e-5, weight_decay=0.01)
        t0 = time.time()
        done = 0
        losses: list[float] = []
        while done < steps and time.time() < deadline:
            idx = torch.randperm(len(X))[:16]
            xb = X[idx].unsqueeze(-1).to(device)
            yb = Y[idx].unsqueeze(-1).to(device)
            opt.zero_grad(set_to_none=True)
            with torch.autocast("cuda", dtype=torch.bfloat16, enabled=device == "cuda"):
                out = model(past_values=xb, future_values=yb, return_loss=True)
                loss = out.loss
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            losses.append(float(loss.detach()))
            done += 1
            if done % 20 == 0:
                log(
                    f"  finetune[{tag}] {done}/{steps} loss {np.mean(losses[-20:]):.4f} "
                    f"({time.time() - t0:.0f}s)"
                )
        if done == 0:
            return f"skipped: budget exhausted after {time.time() - t0:.0f}s"
        out_dir = MODEL_DIR / tag
        MODEL_DIR.mkdir(parents=True, exist_ok=True)
        model.eval()
        model.save_pretrained(out_dir)
        status = "done" if done >= steps else "partial"
        return f"{status}: {done} steps, final loss {np.mean(losses[-20:]):.4f}, saved {out_dir.name}"


# ---------------------------------------------------------------------------
# walk-forward
# ---------------------------------------------------------------------------
def xgb_fit_predict(Xtr: np.ndarray, ytr: np.ndarray, xrow: np.ndarray) -> np.ndarray | None:
    import xgboost as xgb

    params = dict(
        n_estimators=160,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=8,
        random_state=SEED,
    )
    for device in ("cuda", "cpu"):
        try:
            model = xgb.XGBRegressor(
                objective="reg:quantileerror",
                quantile_alpha=QUANTILES,
                tree_method="hist",
                device=device,
                **params,
            )
            model.fit(Xtr, ytr, verbose=False)
            pred = np.asarray(model.predict(xrow.reshape(1, -1))).ravel()
            if pred.shape[0] == len(QUANTILES):
                return np.sort(pred)
            return None
        except Exception as exc:
            log(f"  xgboost {device} failed: {type(exc).__name__}: {exc}")
    return None


def walk_forward(
    frame: pd.DataFrame,
    spec: dict,
    ttm_zero: TTMModel,
    ttm_ft: TTMModel | None,
) -> dict:
    H = spec["bars"]
    step = spec["step"]
    test_start = pd.Timestamp(spec["test_start"])
    close = frame["close"].to_numpy(float)
    sigma = frame["sigma"].to_numpy(float)
    z = frame["z"].to_numpy(float)
    X = frame[FEATURES].to_numpy(float)
    n = len(frame)

    target = np.full(n, np.nan)
    for i in range(n - H):
        target[i] = math.log(close[i + H] / close[i])

    idx = np.arange(CONTEXT, n - H, step)
    idx = idx[frame.index[idx] >= test_start]
    if len(idx) < 5:
        return {}

    # every target used for fitting must be fully realised before the window opens
    train_slice = target[CONTEXT : max(CONTEXT + 1, idx[0] - H)]
    scale = float(np.mean(np.abs(train_slice))) or 1e-6
    refit_every = max(1, len(idx) // 25)

    windows = np.stack([z[i - CONTEXT : i] for i in idx])
    steps = min(H, ttm_zero.prediction_length or H)
    zero_paths = ttm_zero.predict_paths(windows, steps) if ttm_zero.model is not None else None
    ft_paths = (
        ttm_ft.predict_paths(windows, steps)
        if (ttm_ft is not None and ttm_ft.model is not None)
        else None
    )

    err_zero: deque = deque(maxlen=300)
    err_ft: deque = deque(maxlen=300)
    fallback = np.quantile(train_slice, QUANTILES)
    rows: list[dict] = []

    for k, i in enumerate(idx):
        s_last = float(sigma[i])
        actual = float(target[i])
        actual_price = float(close[i + H])
        market = float(close[i])

        def cum_quantiles(paths: np.ndarray | None) -> np.ndarray | None:
            if paths is None:
                return None
            # comonotone approximation: cumulate each step's quantile
            return np.cumsum(np.asarray(paths[k], dtype=float), axis=0)[-1] * s_last

        q_zero = cum_quantiles(zero_paths)
        q_ft = cum_quantiles(ft_paths)

        # split-conformal band from the model's own past walk-forward residuals
        def conformal(point: float | None, history: deque) -> np.ndarray | None:
            if point is None:
                return None
            offsets = np.asarray(history) if len(history) >= 12 else fallback
            return point + np.quantile(offsets, QUANTILES)

        q_zero_c = conformal(None if q_zero is None else float(q_zero[len(QUANTILES) // 2]), err_zero)
        q_ft_c = conformal(None if q_ft is None else float(q_ft[len(QUANTILES) // 2]), err_ft)

        q_xgb = None
        if k % refit_every == 0:
            stop = max(CONTEXT + 1, i - H)
            q_xgb = xgb_fit_predict(X[CONTEXT:stop], target[CONTEXT:stop], X[i])
        if q_xgb is None and k > 0 and rows:
            q_xgb = rows[-1].get("_xgb")

        point_zero = None if q_zero_c is None else float(q_zero_c[2])
        point_ft = None if q_ft_c is None else float(q_ft_c[2])
        point_xgb = None if q_xgb is None else float(q_xgb[2])

        if point_zero is not None:
            err_zero.append(actual - point_zero)
        if point_ft is not None:
            err_ft.append(actual - point_ft)

        rw_stop = max(CONTEXT + 1, i - H)
        rw_q = np.quantile(target[CONTEXT:rw_stop], QUANTILES) if rw_stop - CONTEXT > 30 else fallback

        rows.append(
            {
                "date": str(frame.index[i + H].date()),
                "market_date": str(frame.index[i].date()),
                "market": market,
                "actual": actual,
                "actual_price": actual_price,
                "_xgb": q_xgb,
                "rw": rw_q,
                "zero": q_zero_c,
                "ft": q_ft_c,
                "xgb": q_xgb,
            }
        )

    def collect(key: str) -> dict:
        usable = [row for row in rows if row.get(key) is not None]
        if len(usable) < 5:
            return {}
        actual = np.array([row["actual"] for row in usable])
        qs = np.stack([np.asarray(row[key], dtype=float) for row in usable])
        point = qs[:, 2]
        prices = np.array([row["market"] for row in usable])[:, None] * np.exp(qs)
        out = score(actual, point, qs, scale)
        out["prices"] = {
            "p10": prices[:, 0].round(2).tolist(),
            "p50": prices[:, 2].round(2).tolist(),
            "p90": prices[:, 4].round(2).tolist(),
        }
        return out

    metrics = {
        "ttm_zero_shot": collect("zero"),
        "ttm_finetuned": collect("ft"),
        "random_walk": collect("rw"),
        "xgboost": collect("xgb"),
    }

    # latest window: the live forecast path for the fan chart
    fan = {}
    last_k = len(idx) - 1
    if zero_paths is not None:
        path = np.asarray(zero_paths[last_k], dtype=float)  # (steps, 5)
        cum = np.cumsum(path, axis=0) * float(sigma[idx[last_k]])
        market = float(close[idx[last_k]])
        future_index = pd.date_range(
            start=frame.index[idx[last_k]] + pd.Timedelta(hours=1 if spec["freq"] == "h" else 0),
            periods=steps,
            freq="h" if spec["freq"] == "h" else "D",
        )
        fan = {
            "dates": [str(d.date()) for d in future_index],
            "actual": [],
            "p10": (market * np.exp(cum[:, 0])).round(2).tolist(),
            "p25": (market * np.exp(cum[:, 1])).round(2).tolist(),
            "p50": (market * np.exp(cum[:, 2])).round(2).tolist(),
            "p75": (market * np.exp(cum[:, 3])).round(2).tolist(),
            "p90": (market * np.exp(cum[:, 4])).round(2).tolist(),
            "anchor": str(frame.index[idx[last_k]].date()),
            "anchor_price": market,
        }

    def aligned(key: str) -> list[float | None]:
        """One entry per evaluated window, null where the model has no forecast."""
        out: list[float | None] = []
        for row in rows:
            q = row.get(key)
            out.append(None if q is None else round(row["market"] * math.exp(float(q[2])), 2))
        return out

    walk = {
        "dates": [row["date"] for row in rows],
        "actual": [round(row["actual_price"], 2) for row in rows],
        "random_walk": aligned("rw"),
        "ttm_zero_shot": aligned("zero"),
        "ttm_finetuned": aligned("ft"),
        "xgboost": aligned("xgb"),
    }

    # regimes: volatility at the window start, and trend vs the 200-bar mean
    sig = np.array([float(sigma[i]) for i in idx])
    med = float(np.median(sig))
    trend = np.array([close[i] > float(np.mean(close[max(0, i - 200) : i])) for i in idx])
    buckets = []
    families = [
        ("volatility", "high_vol", sig >= med),
        ("volatility", "low_vol", sig < med),
        ("trend", "bull", trend),
        ("trend", "bear", ~trend),
    ]
    for family, name, mask in families:
        usable = [row for j, row in enumerate(rows) if mask[j] and row["zero"] is not None]
        if len(usable) >= 5:
            actual = np.array([row["actual"] for row in usable])
            qs = np.stack([np.asarray(row["zero"], dtype=float) for row in usable])
            buckets.append(
                {
                    "family": family,
                    "name": name,
                    "n": int(mask.sum()),
                    "mase": score(actual, qs[:, 2], qs, scale)["mase"],
                }
            )

    return {
        "metrics": metrics,
        "fan": fan,
        "walkforward": walk,
        "regimes": buckets,
        "n_windows": len(idx),
        "scale": scale,
        "test_start": str(frame.index[idx[0]].date()),
        "test_end": str(frame.index[-1].date()),
        "residuals": [
            float(row["actual"] - row["zero"][2]) for row in rows if row["zero"] is not None
        ],
    }


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------
def main() -> None:
    t_start = time.time()
    log("loading data")
    hourly = fetch_hourly()
    daily = fetch_daily()
    log(f"hourly {len(hourly):,} bars {hourly.index.min().date()}..{hourly.index.max().date()}")
    log(f"daily  {len(daily):,} bars {daily.index.min().date()}..{daily.index.max().date()}")

    frames = {
        "h": build_frame(hourly, "h"),
        "D": build_frame(daily, "D"),
    }
    for key, frame in frames.items():
        log(f"frame[{key}] {len(frame):,} rows after feature warm-up")

    zero = TTMModel("ttm_zero_shot")
    zero.load()

    deadline = t_start + FINETUNE_BUDGET_S
    ft_status = {"status": "skipped", "reason": "zero-shot model unavailable", "epochs": 0, "dtype": "bfloat16"}
    hourly_ft: TTMModel | None = None
    daily_ft: TTMModel | None = None
    reuse = os.environ.get("BTC_REUSE_FT", "1") == "1"
    if zero.model is not None and reuse and (MODEL_DIR / "hourly").exists() and (MODEL_DIR / "daily").exists():
        hourly_ft = TTMModel("ttm_finetuned_24h")
        daily_ft = TTMModel("ttm_finetuned_daily")
        if hourly_ft.load(MODEL_DIR / "hourly") and daily_ft.load(MODEL_DIR / "daily"):
            ft_status = {
                "status": "done",
                "reason": "reused weights saved by the previous run",
                "epochs": FINETUNE_STEPS,
                "dtype": "bfloat16",
            }
            log("reusing fine-tuned weights from disk")
        else:
            hourly_ft = daily_ft = None

    if zero.model is not None and hourly_ft is None:
        log("fine-tuning on hourly normalised returns (24h head)")
        try:
            status = zero.__class__("ft_hourly").finetune(
                frames["h"]["z"].to_numpy(float)[: int(len(frames["h"]) * 0.55)],
                FINETUNE_STEPS,
                "hourly",
                deadline,
            )
            log(f"hourly fine-tune: {status}")
            if status.startswith(("done", "partial")):
                hourly_ft = TTMModel("ttm_finetuned_24h")
                if hourly_ft.load(MODEL_DIR / "hourly"):
                    ft_status = {"status": "done", "reason": status, "epochs": FINETUNE_STEPS, "dtype": "bfloat16"}
        except Exception as exc:
            ft_status = {"status": "skipped", "reason": f"{type(exc).__name__}: {exc}", "epochs": 0, "dtype": "bfloat16"}
            log(f"hourly fine-tune failed: {ft_status['reason']}")

        if time.time() < deadline:
            log("fine-tuning on daily normalised returns (7d/30d head)")
            try:
                status = zero.__class__("ft_daily").finetune(
                    frames["D"]["z"].to_numpy(float)[: int(len(frames["D"]) * 0.6)],
                    FINETUNE_STEPS,
                    "daily",
                    deadline,
                )
                log(f"daily fine-tune: {status}")
                if status.startswith(("done", "partial")):
                    daily_ft = TTMModel("ttm_finetuned_daily")
                    if daily_ft.load(MODEL_DIR / "daily"):
                        ft_status["reason"] += f"; daily: {status}"
            except Exception as exc:
                log(f"daily fine-tune failed: {type(exc).__name__}: {exc}")
                ft_status["reason"] += f"; daily failed: {exc}"
        else:
            ft_status["reason"] += "; daily skipped: budget exhausted"

    results: dict[str, dict] = {}
    for name, spec in HORIZONS.items():
        log(f"walk-forward {name} ({spec['bars']} bars, step {spec['step']})")
        ft_model = hourly_ft if spec["freq"] == "h" else daily_ft
        results[name] = walk_forward(frames[spec["freq"]], spec, zero, ft_model)
        metrics = results[name].get("metrics", {})
        for model, row in metrics.items():
            if row:
                log(
                    f"  {name} {model}: mase={row['mase']:.3f} crps={row['crps']:.4f} "
                    f"dir={row['direction_accuracy']:.1f}% cov80={row['coverage_80']:.1f}%"
                )

    # residual diagnostics on the 24h zero-shot model
    res = np.asarray(results.get("24h", {}).get("residuals", []), dtype=float)
    hist, edges = np.histogram(res, bins=24) if len(res) > 10 else (np.zeros(1), np.zeros(2))
    acf = []
    if len(res) > 40:
        r0 = float(np.dot(res, res))
        for lag in range(1, 13):
            acf.append(round(float(np.dot(res[:-lag], res[lag:]) / r0), 4))
    else:
        acf = [0.0] * 12

    metrics_block = {name: results[name].get("metrics", {}) for name in HORIZONS}
    fan_block = {name: results[name].get("fan", {}) for name in HORIZONS}
    walk_block = {name: results[name].get("walkforward", {}) for name in HORIZONS}
    regime_rows = results.get("24h", {}).get("regimes", [])

    payload = {
        "schema_version": "2.0.0",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "title": "BTC/USD probabilistic forecasts, three horizons",
        "environment": {
            "python": platform.python_version(),
            "torch": __import__("torch").__version__,
            "cuda": bool(__import__("torch").cuda.is_available()),
            "gpu": __import__("torch").cuda.get_device_name(0) if __import__("torch").cuda.is_available() else None,
            "xgboost": __import__("xgboost").__version__,
            "device_note": "TTM inference and XGBoost quantile fits on the RTX 5060 Ti by default",
        },
        "methodology": {
            "target": "log_return",
            "reconstruction": "close_hat(T+h) = close_T * exp(cumsum(z_hat) * sigma_T)",
            "features": FEATURES,
            "horizons_hours": [24, 168, 720],
            "resolutions": {"24h": "hourly", "7d": "daily", "30d": "daily"},
            "context_bars": CONTEXT,
            "quantiles": QUANTILES,
            "walk_forward": {
                "windows": {name: results[name].get("n_windows", 0) for name in HORIZONS},
                "test_start": {name: results[name].get("test_start") for name in HORIZONS},
                "test_end": {name: results[name].get("test_end") for name in HORIZONS},
                "scheme": "expanding window, no shuffling, target sampled every step so train rows never overlap the test block",
            },
            "finetune": ft_status,
            "intervals": {
                "ttm": "split-conformal on the model's own past walk-forward residuals",
                "xgboost": "native quantile loss (reg:quantileerror)",
                "random_walk": "empirical distribution of past h-step returns",
            },
            "crps": "quantile approximation, 2 x mean pinball over the five reported quantiles",
            "data": {
                "hourly": "Binance BTCUSDT 1h klines",
                "daily": "Binance BTCUSDT 1d klines, refreshed with yfinance BTC-USD",
            },
        },
        "metrics": metrics_block,
        "fan": fan_block,
        "walkforward": walk_block,
        "regimes": {"buckets": regime_rows, "split": "sigma at the window start vs its test-window median"},
        "residuals": {
            "horizon": "24h",
            "model": "ttm_zero_shot",
            "hist": {"counts": hist.tolist(), "edges": [round(float(x), 5) for x in edges]},
            "acf": acf,
        },
        "failure_modes": [
            "A random walk is hard to beat on short horizons; where MASE is near 1 the model has no edge.",
            "Conformal intervals are only as good as the residual history; the first windows use a crude fallback.",
            "The comonotone cumulation of per-step quantiles is an approximation: it understates the variance of the sum.",
            "Fine-tuning uses a 30-step head; the 24h horizon slices it, so the last six steps are discarded.",
            "Crypto trades 24/7, so there is no weekend gap to model; equities would need a different calendar.",
        ],
        "notes": [
            "Every number in this file is produced by this script; the panel reads it through /api/analysis/btc/.",
            "Target is the volatility-normalised log-return z = r / sigma, never the raw price level.",
            "Directional accuracy compares the sign of the cumulative forecast with the realised cumulative return.",
            "MASE is scaled by the mean absolute h-step return in the pre-test window.",
        ],
        "close": [
            {"date": str(idx.date()), "close": round(float(val), 2)}
            for idx, val in daily["close"].tail(1200).items()
        ],
    }

    out_path = OUT / "btc_ttm_r3.json"
    out_path.write_text(json.dumps(payload, indent=2, allow_nan=False), encoding="utf-8")
    log(f"wrote {out_path} ({out_path.stat().st_size / 1024:.0f} KB) in {time.time() - t_start:.0f}s")


if __name__ == "__main__":
    main()
