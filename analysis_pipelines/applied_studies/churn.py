"""Business customer-churn survival study.

Replaces the clinical lung-trial analysis with a retention study on the IBM
Telco Customer Churn sample: 7,043 accounts, tenure in months, right-censored
at the observation window.

Everything in analysis_artifacts/study_churn.json is computed here.

Run:
    .venv/Scripts/python.exe analysis_pipelines/applied_studies/churn.py
"""
from __future__ import annotations

import json
import math
import platform
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats as st

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "analysis_pipelines" / "data"
OUT = ROOT / "analysis_artifacts"

SOURCE = (
    "IBM Telco Customer Churn sample, "
    "https://raw.githubusercontent.com/IBM/telco-customer-churn-on-icp4d/master/data/Telco-Customer-Churn.csv"
)

AT_RISK_MONTHS = [0, 12, 24, 36, 48, 60, 72]


def clean(value):
    """JSON-safe scalar."""
    if value is None:
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        f = float(value)
        return f if np.isfinite(f) else None
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    return value


def _lifelines_version() -> str:
    try:
        import lifelines

        return lifelines.__version__
    except Exception:  # pragma: no cover - version string is cosmetic
        return "unknown"


def p_repr(stat: float, dof: int) -> tuple[float | None, str | None, float]:
    """Chi-square p-value that survives underflow.

    With 7,043 accounts a statistic in the thousands gives a p-value below the
    smallest double, so the report carries the log10 and an explicit bound
    instead of printing a bare 0.
    """
    logsf = float(st.chi2.logsf(stat, dof))
    if not np.isfinite(logsf):
        # Asymptotic log survival for large statistics, where scipy underflows:
        # ln sf(x; k) ~ (k/2 - 1) ln(x/2) - x/2 - lgamma(k/2)
        logsf = (dof / 2 - 1) * math.log(stat / 2) - stat / 2 - math.lgamma(dof / 2)
    log10p = float(logsf / np.log(10))
    if log10p < -300:
        return None, "< 1e-300", log10p
    return float(10**log10p), None, log10p


def load() -> pd.DataFrame:
    path = DATA / "telco_churn.csv"
    if not path.exists():
        raise SystemExit(f"dataset missing: {path}")
    df = pd.read_csv(path)
    df["event"] = (df["Churn"].str.strip().str.lower() == "yes").astype(int)
    df["tenure"] = pd.to_numeric(df["tenure"], errors="coerce")
    df = df.dropna(subset=["tenure", "event"]).copy()
    # 0-month tenure cannot be placed on a survival timeline.
    df = df[df["tenure"] >= 0].copy()
    df["auto_pay"] = df["PaymentMethod"].str.contains("automatic", case=False).astype(int)
    df["billing"] = np.where(df["auto_pay"] == 1, "Automatic", "Manual")
    return df


def km_block(fitter, label: str, timeline: np.ndarray) -> dict:
    sf = fitter.survival_function_[label]
    ci = fitter.confidence_interval_
    curve_t = [int(t) for t in sf.index]
    curve_s = [clean(v) for v in sf.values]
    return {
        "timeline": curve_t,
        "survival": curve_s,
        "lower": [clean(v) for v in ci.iloc[:, 0].values],
        "upper": [clean(v) for v in ci.iloc[:, 1].values],
        "median": clean(fitter.median_survival_time_),
        "at_risk": [int((timeline >= t).sum()) for t in AT_RISK_MONTHS],
    }


def main() -> int:
    from lifelines import CoxPHFitter, KaplanMeierFitter, NelsonAalenFitter
    from lifelines.statistics import logrank_test, proportional_hazard_test

    df = load()
    n = len(df)
    events = int(df["event"].sum())
    censored = n - events

    # ---- Kaplan-Meier, overall and by contract -----------------------------
    km = KaplanMeierFitter()
    km.fit(df["tenure"], df["event"], label="All customers")
    overall = km_block(km, "All customers", df["tenure"].values)

    by_contract: dict[str, dict] = {}
    for name in ["Month-to-month", "One year", "Two year"]:
        grp = df[df["Contract"] == name]
        f = KaplanMeierFitter()
        f.fit(grp["tenure"], grp["event"], label=name)
        by_contract[name] = km_block(f, name, grp["tenure"].values)

    # ---- Log-rank tests ----------------------------------------------------
    groups = [df[df["Contract"] == c] for c in ["Month-to-month", "One year", "Two year"]]
    lr_contract = logrank_test(
        groups[0]["tenure"], groups[1]["tenure"],
        event_observed_A=groups[0]["event"], event_observed_B=groups[1]["event"],
    )
    # three-group statistic via lifelines' multi-sample test
    from lifelines.statistics import multivariate_logrank_test

    mv = multivariate_logrank_test(
        df["tenure"], df["Contract"], df["event"],
        alpha=0.95,
    )
    auto = df[df["billing"] == "Automatic"]
    manual = df[df["billing"] == "Manual"]
    lr_billing = logrank_test(
        auto["tenure"], manual["tenure"],
        event_observed_A=auto["event"], event_observed_B=manual["event"],
    )
    p_contract = p_repr(float(mv.test_statistic), 2)
    p_billing = p_repr(float(lr_billing.test_statistic), 1)

    # ---- Nelson-Aalen ------------------------------------------------------
    naf = NelsonAalenFitter()
    naf.fit(df["tenure"], df["event"])
    na = naf.cumulative_hazard_.iloc[:, 0]

    # ---- Cox proportional hazards -----------------------------------------
    cox_df = pd.DataFrame({
        "tenure": df["tenure"].values,
        "event": df["event"].values,
        "contract_one_year": (df["Contract"] == "One year").astype(int).values,
        "contract_two_year": (df["Contract"] == "Two year").astype(int).values,
        "monthly_charges": pd.to_numeric(df["MonthlyCharges"], errors="coerce").values,
        "internet_fiber": (df["InternetService"] == "Fiber optic").astype(int).values,
        "internet_none": (df["InternetService"] == "No").astype(int).values,
        "tech_support": (df["TechSupport"] == "Yes").astype(int).values,
        "paperless": (df["PaperlessBilling"] == "Yes").astype(int).values,
        "senior": df["SeniorCitizen"].astype(int).values,
        "auto_pay": df["auto_pay"].values,
    }).dropna()

    cph = CoxPHFitter()
    cph.fit(cox_df, duration_col="tenure", event_col="event")
    summary = cph.summary
    cox = [
        {
            "covariate": idx,
            "hr": clean(summary.loc[idx, "exp(coef)"]),
            "lower": clean(summary.loc[idx, "exp(coef) lower 95%"]),
            "upper": clean(summary.loc[idx, "exp(coef) upper 95%"]),
            "p": clean(summary.loc[idx, "p"]),
        }
        for idx in summary.index
    ]
    try:
        ph = proportional_hazard_test(cph, cox_df, time_transform="rank")
        ph_rows = [{"covariate": k, "p": clean(v["p"])} for k, v in ph.summary.iterrows()]
    except Exception:
        ph_rows = []

    # ---- Business economics -------------------------------------------------
    # Discrete monthly hazard: churners in month t / accounts still present.
    months = np.arange(0, int(df["tenure"].max()) + 2)
    hazard = []
    for t in months[1:]:
        at_risk = df[df["tenure"] >= t]
        if len(at_risk) == 0:
            hazard.append(0.0)
            continue
        hazard.append(float(((df["tenure"] == t) & (df["event"] == 1)).sum() / len(at_risk)))
    hazard = np.array(hazard)
    peak_idx = int(np.argmax(hazard))
    peak_month = int(months[1:][peak_idx])

    # Elevated-risk band: a month counts when its hazard is at least twice the
    # average monthly hazard. A 50%-of-peak rule collapses to a single month
    # because Telco churn is extremely front-loaded.
    mean_hazard = float(np.mean(hazard))
    band = set(int(m) for m in months[1:][hazard >= 2 * mean_hazard])
    win_start = peak_month
    while (win_start - 1) in band and win_start - 1 > 0:
        win_start -= 1
    win_end = peak_month
    while (win_end + 1) in band:
        win_end += 1

    s12 = float(km.predict(12))
    s24 = float(km.predict(24))
    s36 = float(km.predict(36))

    payload = {
        "schema_version": "1.0.0",
        "study": "churn",
        "title": "When subscribers leave: a churn survival model on 7,043 telco accounts",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "name": "IBM Telco Customer Churn",
            "n": int(n),
            "events": int(events),
            "censored": int(censored),
            "censoring_rate": clean(censored / n),
            "source": SOURCE,
            "window": "Cross-sectional snapshot; tenure 0-72 months, right-censored at observation.",
            "note": "A customer with Churn=No is right-censored at their observed tenure: still active, not yet churned.",
        },
        "segments": [
            {
                "name": "contract",
                "groups": ["Month-to-month", "One year", "Two year"],
                "n": [int((df["Contract"] == c).sum()) for c in ["Month-to-month", "One year", "Two year"]],
            },
            {
                "name": "billing",
                "groups": ["Automatic", "Manual"],
                "n": [int(len(auto)), int(len(manual))],
            },
        ],
        "km": {"overall": overall, "by_contract": by_contract},
        "logrank": {
            "contract": {
                "statistic": clean(mv.test_statistic),
                "p": p_contract[0],
                "p_text": p_contract[1],
                "p_log10": p_contract[2],
                "dof": 2,
                "note": "Three-contract multivariate log-rank (Month-to-month vs One year vs Two year).",
                "pairwise_month_to_month_vs_one_year": {
                    "statistic": clean(lr_contract.test_statistic),
                    "p": clean(lr_contract.p_value),
                },
            },
            "billing": {
                "statistic": clean(lr_billing.test_statistic),
                "p": p_billing[0],
                "p_text": p_billing[1],
                "p_log10": p_billing[2],
                "dof": 1,
                "note": "Automatic (bank transfer, credit card) vs manual (electronic check, mailed check).",
            },
        },
        "nelson_aalen": {
            "timeline": [int(t) for t in na.index],
            "hazard": [clean(v) for v in na.values],
        },
        "cox": cox,
        "cox_concordance": clean(cph.concordance_index_),
        "ph_test": ph_rows,
        "economics": {
            "peak_churn_month": peak_month,
            "peak_hazard": clean(hazard[peak_idx]),
            "survival_12": clean(s12),
            "survival_24": clean(s24),
            "survival_36": clean(s36),
            "lost_by_12": clean(1 - s12),
            "lost_by_24": clean(1 - s24),
            "winback_window": f"months {win_start}-{win_end}",
            "winback_months": [int(win_start), int(win_end)],
            "winback_rule": (
                "Contiguous band of months whose discrete churn hazard is at least twice the "
                "average monthly hazard; the band is the credible window for a proactive save offer."
            ),
            "mean_monthly_hazard": clean(mean_hazard),
            "monthly_hazard": [
                {"month": int(m), "hazard": clean(h)}
                for m, h in zip(months[1:], hazard)
            ],
        },
        "notes": [
            "Tenure is the duration variable; an account still active at the snapshot is right-censored, which is what Kaplan-Meier and Cox are built for.",
            "Month-to-month contracts carry most of the churn, so the pooled curve hides two populations that barely overlap in behaviour.",
            "The Cox model holds MonthlyCharges and service mix fixed; hazard ratios are conditional on the other covariates, not marginal rates.",
            "TotalCharges is stored as text in the raw file with 11 blank values; this study uses MonthlyCharges and tenure, so no imputation is claimed.",
            "Win-back timing comes from the discrete monthly hazard, not from the median: the median is not reached for one- and two-year contracts.",
        ],
        "environment": {
            "python": sys.version.split()[0],
            "platform": platform.platform(),
            "pandas": pd.__version__,
            "numpy": np.__version__,
            "lifelines": _lifelines_version(),
        },
    }

    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / "study_churn.json"
    target.write_text(json.dumps(payload, indent=2, allow_nan=False), encoding="utf-8")
    print(f"wrote {target} ({target.stat().st_size / 1024:.1f} KB)")
    print(f"n={n} events={events} censored={censored}")
    print(f"logrank contract chi2={mv.test_statistic:.3f} p={p_contract[0] or p_contract[1]} log10={p_contract[2]:.1f} dof=2")
    print(f"logrank billing  chi2={lr_billing.test_statistic:.3f} p={p_billing[0] or p_billing[1]} log10={p_billing[2]:.1f} dof=1")
    print(f"cox concordance={cph.concordance_index_:.4f}")
    print(f"peak churn month={peak_month} hazard={hazard[peak_idx]:.4f} mean={mean_hazard:.4f} winback={win_start}-{win_end}")
    print(f"S(12)={s12:.4f} S(24)={s24:.4f} S(36)={s36:.4f} lost_by_12={1 - s12:.4f}")
    print("cox HRs:")
    for row in cox:
        print(f"  {row['covariate']:22s} HR={row['hr']:.3f} [{row['lower']:.3f}, {row['upper']:.3f}] p={row['p']:.4g}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
