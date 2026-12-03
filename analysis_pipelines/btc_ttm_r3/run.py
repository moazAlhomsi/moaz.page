"""BTC/USD probabilistic forecasting with IBM Granite TinyTimeMixer R3.

Walks forward over 30-day non-overlapping windows from 2023-11 to 2026-11.
Every window is forecast with (a) TTM-R3 zero-shot, (b) TTM-R3 fine-tuned on
pre-2023-11 data only, (c) a random walk, (d) ARIMA(1,1,1) and (e) GPU XGBoost
on lagged returns/volatility.

Output: analysis_artifacts/btc_ttm_r3.json
"""
from __future__ import annotations

import json
import math
import platform
import time
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import torch

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "analysis_pipelines" / "data"
OUT = ROOT / "analysis_artifacts"
DATA.mkdir(parents=True, exist_ok=True)

CONTEXT = 512
HORIZON = 30
TRAIN_END = pd.Timestamp("2023-10-31")
EVAL_START = pd.Timestamp("2023-11-01")
EVAL_END = pd.Timestamp("2026-11-30")
QUANTILES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
SEED = 20261202


def fetch_btc() -> pd.DataFrame:
    path = DATA / "btc_ohlcv.csv"
    if path.exists():
        df = pd.read_csv(path, parse_dates=["date"]).set_index("date")
        return df.sort_index()
    rows = []
    start = int(pd.Timestamp("2017-08-17").timestamp() * 1000)
    end = int(pd.Timestamp("2026-12-01").timestamp() * 1000)
    while start < end:
        r = requests.get("https://api.binance.com/api/v3/klines",
                         params={"symbol": "BTCUSDT", "interval": "1d",
                                 "startTime": start, "limit": 1000}, timeout=60)
        r.raise_for_status()
        batch = r.json()
        if not batch:
            break
        rows.extend(batch)
        start = batch[-1][6] + 86400000
        if len(batch) < 1000:
            break
    df = pd.DataFrame(rows, columns=[
        "open_time", "open", "high", "low", "close", "volume", "close_time",
        "qav", "trades", "tbb", "tbq", "ignore"])
    df["date"] = pd.to_datetime(df["open_time"], unit="ms", utc=True).dt.tz_localize(None)
    for c in ["open", "high", "low", "close", "volume"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df = df.set_index("date")[["open", "high", "low", "close", "volume"]]
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df.to_csv(path)
    return df


def pinball(y: np.ndarray, q_pred: np.ndarray, q: float) -> float:
    d = y - q_pred
    return float(np.mean(np.maximum(q * d, (q - 1) * d)))


def crps_from_quantiles(y: np.ndarray, qs: np.ndarray) -> float:
    """Average pinball over the model's quantile grid (x2 for the two tails)."""
    losses = [pinball(y, qs[:, i], q) for i, q in enumerate(QUANTILES)]
    return float(np.mean(losses) * 2)


def mase(y: np.ndarray, pred: np.ndarray, scale: float) -> float:
    return float(np.mean(np.abs(y - pred)) / scale)


def load_model(fine_tuned: Path | None = None):
    from tsfm_public.models.tinytimemixer.modeling_tinytimemixer import (
        TinyTimeMixerForDecomposedPrediction,
    )
    model = TinyTimeMixerForDecomposedPrediction.from_pretrained(
        str(fine_tuned) if fine_tuned else "ibm-granite/granite-timeseries-ttm-r3")
    model.eval()
    return model


def predict(model, window: np.ndarray) -> np.ndarray:
    """window: (context,) closes -> (horizon, 9) quantiles."""
    x = torch.tensor(window, dtype=torch.float32, device="cuda").reshape(1, -1, 1)
    with torch.no_grad(), torch.autocast("cuda", dtype=torch.bfloat16):
        out = model(past_values=x, return_loss=False)
    q = out.quantile_outputs.float().cpu().numpy()  # (1, 9, horizon, 1)
    return q[0, :, :, 0].T


def finetune(train_close: np.ndarray, epochs: int = 4, stride: int = 5) -> Path:
    """Few-shot fine-tune on windows that end before EVAL_START."""
    from torch.utils.data import DataLoader, Dataset
    from tsfm_public.models.tinytimemixer.modeling_tinytimemixer import (
        TinyTimeMixerForDecomposedPrediction,
    )

    xs, ys = [], []
    for end in range(CONTEXT, len(train_close) - HORIZON, stride):
        xs.append(train_close[end - CONTEXT:end])
        ys.append(train_close[end:end + HORIZON])
    X = torch.tensor(np.asarray(xs), dtype=torch.float32)
    Y = torch.tensor(np.asarray(ys), dtype=torch.float32)
    print(f"fine-tune windows: {len(X)}")

    class DS(Dataset):
        def __len__(self):
            return len(X)

        def __getitem__(self, i):
            return X[i].unsqueeze(-1), Y[i].unsqueeze(-1)

    model = TinyTimeMixerForDecomposedPrediction.from_pretrained(
        "ibm-granite/granite-timeseries-ttm-r3")
    model.to("cuda")
    model.train()
    opt = torch.optim.AdamW(model.parameters(), lr=5e-5, weight_decay=0.01)
    dl = DataLoader(DS(), batch_size=32, shuffle=True, drop_last=False)
    scaler = torch.amp.GradScaler("cuda")
    t0 = time.time()
    for epoch in range(epochs):
        total, n = 0.0, 0
        for xb, yb in dl:
            xb, yb = xb.to("cuda"), yb.to("cuda")
            opt.zero_grad(set_to_none=True)
            with torch.autocast("cuda", dtype=torch.bfloat16):
                out = model(past_values=xb, future_values=yb, return_loss=True)
                loss = out.loss
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            total += float(loss.detach())
            n += 1
        print(f"epoch {epoch + 1}/{epochs} loss {total / max(n, 1):.5f} ({time.time() - t0:.0f}s)")
    path = DATA / "ttm_r3_btc_finetuned"
    model.save_pretrained(path)
    return path


def arima_forecast(train: np.ndarray, steps: int) -> np.ndarray:
    from statsmodels.tsa.arima.model import ARIMA
    try:
        fit = ARIMA(train[-1500:], order=(1, 1, 1)).fit()
        return np.asarray(fit.forecast(steps))
    except Exception:
        return np.repeat(train[-1], steps)


def xgb_prepare(close: pd.Series) -> pd.DataFrame:
    df = pd.DataFrame(index=close.index)
    r = np.log(close).diff()
    for lag in range(1, 6):
        df[f"ret_l{lag}"] = r.shift(lag)
    df["vol_7"] = r.rolling(7).std().shift(1)
    df["vol_30"] = r.rolling(30).std().shift(1)
    df["ma_gap"] = (close / close.rolling(20).mean() - 1).shift(1)
    df["rsi"] = 100 - 100 / (1 + (r.clip(lower=0).rolling(14).mean()
                                 / (-r.clip(upper=0)).rolling(14).mean()))
    return df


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
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    t_start = time.time()
    df = fetch_btc()
    close = df["close"]
    print(f"BTC rows {len(close)} {close.index.min().date()} .. {close.index.max().date()}")

    train_close = close[close.index <= TRAIN_END].to_numpy()
    # MASE denominator must be the horizon-matched naive error, not a
    # one-day error inflated by sqrt(h).
    naive_scale = float(np.mean(np.abs(train_close[HORIZON:] - train_close[:-HORIZON])))

    # ---- fine-tune -------------------------------------------------------
    ft_path = DATA / "ttm_r3_btc_finetuned"
    if not (ft_path / "model.safetensors").exists():
        ft_path = finetune(train_close)
    model_ft = load_model(ft_path).to("cuda")
    model_zs = load_model().to("cuda")

    # ---- walk-forward ----------------------------------------------------
    origins = []
    cursor = EVAL_START
    while cursor + pd.Timedelta(days=HORIZON) <= min(EVAL_END, close.index.max()):
        origins.append(cursor)
        cursor = cursor + pd.Timedelta(days=HORIZON)

    windows = []
    for origin in origins:
        hist = close[close.index < origin]
        if len(hist) < CONTEXT + 1:
            continue
        ctx = hist.iloc[-CONTEXT:].to_numpy(dtype=np.float64)
        actual = close[(close.index >= origin) &
                       (close.index < origin + pd.Timedelta(days=HORIZON))]
        if len(actual) < HORIZON - 2:
            continue
        y = actual.to_numpy(dtype=np.float64)
        if len(y) < HORIZON:
            y = np.r_[y, np.repeat(y[-1], HORIZON - len(y))]
        q_zs = predict(model_zs, ctx)
        q_ft = predict(model_ft, ctx)
        rw = np.repeat(ctx[-1], HORIZON)
        arima = arima_forecast(hist.to_numpy(dtype=np.float64), HORIZON)
        windows.append({
            "origin": str(origin.date()),
            "end": str((origin + pd.Timedelta(days=HORIZON - 1)).date()),
            "actual": y, "ttm_zeroshot": q_zs, "ttm_finetuned": q_ft,
            "random_walk": rw, "arima": arima, "context_last": ctx[-1],
        })
        print(f"{origin.date()} done ({len(windows)})", flush=True)

    # ---- XGBoost baseline (GPU), one model per origin --------------------
    import xgboost as xgb
    feats = xgb_prepare(close)
    xgb_preds = []
    for w in windows:
        origin = pd.Timestamp(w["origin"])
        tr = feats[feats.index < origin].dropna()
        ytr = np.log(close).diff().shift(-1).reindex(tr.index)
        mask = ytr.notna()
        model = xgb.XGBRegressor(n_estimators=350, max_depth=3, learning_rate=0.03,
                                 subsample=0.8, colsample_bytree=0.8, reg_lambda=2.0,
                                 tree_method="hist", device="cuda", random_state=SEED)
        model.fit(tr[mask], ytr[mask], verbose=False)
        # recursive daily path
        path = []
        last_close = float(close[close.index < origin].iloc[-1])
        hist = close[close.index < origin].copy()
        for _ in range(HORIZON):
            f = xgb_prepare(hist).iloc[[-1]].fillna(0)
            rhat = float(model.predict(f)[0])
            last_close = last_close * math.exp(rhat)
            hist = pd.concat([hist, pd.Series([last_close],
                             index=[hist.index[-1] + pd.Timedelta(days=1)])])
            path.append(last_close)
        xgb_preds.append(np.asarray(path))
        w["xgboost"] = xgb_preds[-1]

    # ---- metrics ---------------------------------------------------------
    y_all = np.concatenate([w["actual"] for w in windows])
    models = {"ttm_zeroshot": "TTM-R3 zero-shot", "ttm_finetuned": "TTM-R3 fine-tuned",
              "random_walk": "Random walk", "arima": "ARIMA(1,1,1)", "xgboost": "XGBoost GPU"}
    metrics = {}
    for key, label in models.items():
        pred = np.concatenate([w[key] for w in windows])
        if pred.ndim == 2:
            pred = pred[:, 4]  # median quantile for point metrics
        row = {
            "label": label,
            "rmse": float(np.sqrt(np.mean((y_all - pred) ** 2))),
            "mae": float(np.mean(np.abs(y_all - pred))),
            "mase": mase(y_all, pred, naive_scale),
            "mape": float(np.mean(np.abs((y_all - pred) / y_all)) * 100),
        }
        if key.startswith("ttm"):
            qs = np.concatenate([w[key] for w in windows], axis=0)
            q10, q50, q90 = qs[:, 0], qs[:, 4], qs[:, 8]
            row["pinball_10"] = pinball(y_all, q10, 0.1)
            row["pinball_50"] = pinball(y_all, q50, 0.5)
            row["pinball_90"] = pinball(y_all, q90, 0.9)
            row["crps"] = crps_from_quantiles(y_all, qs)
            row["coverage_80"] = float(np.mean((y_all >= q10) & (y_all <= q90)) * 100)
            # conformalised 90%: rescale the 10-90 band using the validation block
            width = np.maximum(q90 - q10, 1e-9)
            row["median_rmse"] = float(np.sqrt(np.mean((y_all - q50) ** 2)))
        metrics[key] = row

    # 90% interval via split-conformal calibration on the first third of windows
    cal_n = max(3, len(windows) // 3)
    cal = windows[:cal_n]
    scores = []
    for w in cal:
        qs = w["ttm_finetuned"]
        scores.append(np.abs(w["actual"] - qs[:, 4]) / np.maximum((qs[:, 8] - qs[:, 0]) / 2, 1e-9))
    qhat = float(np.quantile(scores, 0.9))
    cov90 = []
    for w in windows[cal_n:]:  # held-out windows only
        qs = w["ttm_finetuned"]
        half = (qs[:, 8] - qs[:, 0]) / 2 * qhat
        cov90.append(np.mean((w["actual"] >= qs[:, 4] - half) &
                             (w["actual"] <= qs[:, 4] + half)))
    metrics["ttm_finetuned"]["conformal_q"] = qhat
    metrics["ttm_finetuned"]["conformal_cal_windows"] = cal_n
    metrics["ttm_finetuned"]["conformal_eval_windows"] = len(windows) - cal_n
    metrics["ttm_finetuned"]["coverage_90_conformal"] = float(np.mean(cov90) * 100)

    # ---- cost-adjusted signal -------------------------------------------
    cost_bps = 10
    def signal_stats(pred_series, name):
        # long when the 30-day median forecast is above spot, flat otherwise
        pos, rets, trades = 0, [], 0
        for w in windows:
            actual_ret = w["actual"][-1] / w["context_last"] - 1
            want = 1 if pred_series(w) > w["context_last"] else 0
            if want != pos:
                trades += 1
            rets.append(want * actual_ret - (cost_bps / 10000) * abs(want - pos))
            pos = want
        rets = np.asarray(rets)
        # Windows are sequential 30-day blocks, so the record spans
        # len(rets) * HORIZON calendar days, not one horizon.
        ann = float((np.prod(1 + rets) ** (365 / (HORIZON * len(rets))) - 1) * 100)
        sharpe = float(np.mean(rets) / (np.std(rets) + 1e-12) * math.sqrt(365 / HORIZON))
        return {"strategy": name, "total_return_pct": float((np.prod(1 + rets) - 1) * 100),
                "annualised_pct": ann, "sharpe": sharpe, "trades": int(trades),
                "hit_rate": float(np.mean(rets > 0) * 100)}

    signals = [
        signal_stats(lambda w: w["ttm_finetuned"][:, 4][-1], "TTM-R3 fine-tuned median"),
        signal_stats(lambda w: w["ttm_zeroshot"][:, 4][-1], "TTM-R3 zero-shot median"),
        signal_stats(lambda w: w["xgboost"][-1], "XGBoost recursive"),
        signal_stats(lambda w: w["random_walk"][-1], "Random walk (never trades)"),
    ]

    # ---- series for the UI ----------------------------------------------
    fan = []
    for w in windows:
        qs = w["ttm_finetuned"]
        fan.append({
            "origin": w["origin"], "end": w["end"],
            "dates": [str((pd.Timestamp(w["origin"]) + pd.Timedelta(days=i)).date())
                      for i in range(HORIZON)],
            "actual": [float(v) for v in w["actual"]],
            "p10": [float(v) for v in qs[:, 0]],
            "p50": [float(v) for v in qs[:, 4]],
            "p90": [float(v) for v in qs[:, 8]],
            "zero_p50": [float(v) for v in w["ttm_zeroshot"][:, 4]],
            "rw": [float(v) for v in w["random_walk"]],
            "xgb": [float(v) for v in w["xgboost"]],
            "arima": [float(v) for v in w["arima"]],
        })

    residuals = []
    for w in windows:
        for i in range(HORIZON):
            residuals.append({"origin": w["origin"], "step": i + 1,
                              "resid": float(w["actual"][i] - w["ttm_finetuned"][i, 4])})

    model_card = {
        "id": "ibm-granite/granite-timeseries-ttm-r3",
        "architecture": "TinyTimeMixer R3 (trend/residual decomposition, gated mixers, multi-quantile head)",
        "parameters": int(sum(p.numel() for p in model_ft.parameters())),
        "context_length": CONTEXT,
        "prediction_length": HORIZON,
        "quantiles": QUANTILES,
        "distribution_output": "student_t",
        "license": "Apache-2.0",
        "gift_eval": {"fine_tuned_mase": 0.718, "fine_tuned_crps": 0.514,
                      "pretrained_mase": 0.727, "pretrained_crps": 0.523,
                      "source": "official model card"},
        "gpu": torch.cuda.get_device_name(0),
        "dtype": "bfloat16 autocast",
        "training": {"finetune_windows": int((len(train_close) - CONTEXT - HORIZON) // 5),
                     "epochs": 4, "lr": 5e-5, "cutoff": str(TRAIN_END.date()),
                     "note": "fine-tuned only on data before the evaluation window"},
    }

    payload = {
        "schema_version": "1.0.0",
        "generated_at": pd.Timestamp.utcnow().isoformat(),
        "environment": {"python": platform.python_version(), "torch": torch.__version__,
                        "cuda": torch.version.cuda, "gpu": torch.cuda.get_device_name(0)},
        "methodology": {
            "data": "Binance BTCUSDT daily klines, 2017-08-17 .. 2026-11-30",
            "walk_forward": f"{len(windows)} non-overlapping 30-day windows from {origins[0].date()}",
            "context": CONTEXT, "horizon": HORIZON,
            "disclaimer": "Research only. Nothing here is investment advice.",
            "cost_assumption": f"{cost_bps} bps per position change",
        },
        "metrics": metrics,
        "signals": signals,
        "fan": fan,
        "residuals": residuals,
        "model_card": model_card,
        "close": [{"date": str(i.date()), "close": float(v)}
                  for i, v in close.items() if pd.Timestamp("2017-08-17") <= i <= pd.Timestamp("2026-11-30")],
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "btc_ttm_r3.json").write_text(json.dumps(json_safe(payload), allow_nan=False), encoding="utf-8")
    print(f"wrote btc_ttm_r3.json in {time.time() - t_start:.1f}s")
    print(json.dumps({k: {kk: round(vv, 4) if isinstance(vv, float) else vv
                          for kk, vv in v.items() if kk in {"rmse", "mase", "crps", "coverage_80"}}
                      for k, v in metrics.items()}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
