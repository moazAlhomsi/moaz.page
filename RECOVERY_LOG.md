# Recovery log — the five workstreams, with proof

Every claim below was produced by a command on this machine.
Where a step failed, the failure is written down instead of a claim.

---

## Step 1 — access audit (run before anything else)

| Probe | Result |
|---|---|
| `gh auth status` | `gh: command not found` — the GitHub CLI is not installed |
| `git config --global user.name` / `user.email` | `Moaz` / `moaz.alhomsi@outlook.com` |
| `git config --global credential.helper` | `manager` (Git Credential Manager) |
| `GIT_TERMINAL_PROMPT=0 git push --dry-run origin main` | **succeeded**: `9a4814c..fffcac5  main -> main` — GitHub push credentials exist and work |
| `git ls-remote https://github.com/moazAlhomsi/test_analysis` | `c73e1d0… refs/heads/main` — read access to the repo set confirmed |
| `npx wrangler whoami` | **not authenticated** — “Please run `wrangler login`” |
| env for `CLOUDFLARE*` / `CF_*` / `HEROKU*` | none set |
| `~/.cloudflare`, `~/.wrangler`, `~/.config/.wrangler` | none exist |
| project `.env*` | only `.env.deploy.example`; no `.env.deploy` |
| Cloudflare MCP server | exposes exactly one tool, `docs` (documentation search) — no DNS, Workers, Pages or Tunnel mutations |
| `nslookup -type=NS moaz.page` | `priscilla.ns.cloudflare.com`, `jihoon.ns.cloudflare.com` — the zone **is** on Cloudflare |
| `nslookup moaz.page` | no A/AAAA record — the apex resolves to nothing |
| `~/.cloudflared` | `config.yml` only; no `cert.pem`, no tunnel credentials JSON |
| `cloudflared tunnel login` (attempted twice) | browser authorization completed both times, but `cloudflared` failed at `Failed to fetch resource` and fell back to “your browser will download the certificate” — the certificate token expires in about a minute, so the fetch after a slow click lapses |

**Conclusion.** GitHub write access exists and is used in Step 4. Cloudflare write access
does **not** exist on this machine: the zone is on Cloudflare but no credential (API token,
origin certificate or tunnel credentials) is present to write to it.

---

## Step 2 — motion architecture

New components, all respecting `prefers-reduced-motion`:

| File | What it does |
|---|---|
| `web/src/components/motion/SmoothScroll.tsx` | Lenis inertial scroll (`lenis@1.3.30`), skipped entirely under reduced motion |
| `web/src/components/motion/WordReveal.tsx` | word-by-word opacity scrubbed by the element's scroll progress |
| `web/src/components/motion/Marquee.tsx` | seamless kinetic marquee (two copies, `translate3d(-50%)`, pauses on hover) |
| `web/src/components/motion/Counter.tsx` | counters that count once on viewport entry |
| `web/src/components/motion/Accordion.tsx` | numbered `01 / 02` expandable method notes with `//` lines |
| `web/src/components/EditorialCard.tsx` | oversized card: underscore title, `Domain / Architecture / Year` rows, hover zoom |
| `web/src/components/Shell.tsx` | `MOAZ_` sticky bar, live Stockholm clock (CET/CEST), fullscreen MENU overlay with hover marquee labels, focus restore |
| `web/src/styles.css` | marquee keyframes, editorial hover transform, reduced-motion overrides |

---

## Step 3 — the five studies

| # | Study | Artifact | Size | Computed by |
|---|---|---|---|---|
| 1 | BTC/USD, Granite TTM-R3 | `btc_ttm_r3.json` | 275,866 B | `analysis_pipelines/btc_ttm_r3/run.py` |
| 2 | EUR/USD thesis, 2020 + 2022–2026 | `eurusd_thesis.json` | 181,408 B | `analysis_pipelines/eurusd_thesis_2026/run.py` |
| 3 | Business customer churn | `study_churn.json` | 45,620 B | `analysis_pipelines/applied_studies/churn.py` |
| 4 | Granger causality | `study_granger.json` | 8,121 B | `analysis_pipelines/applied_studies/granger_causal.py` |
| 5 | Facebook, March 2018 | `study_causalimpact.json` | 6,976 B | `analysis_pipelines/applied_studies/granger_causal.py` |

**BTC overhaul.** Target is `log-return / σ(720)`; the TTM never sees a price level. The path
is multiplied back by the last σ, cumulated and reconstructed as `close_T * exp(cumsum)`.
Horizons run on two resolutions (24h hourly, 7d/30d daily) so each stays inside the
checkpoint's native 30-step head. Fine-tuning ran: 140 steps, bfloat16, RTX 5060 Ti, hourly
loss 3.60 → 3.31 and daily 3.31 → 2.88, weights saved and reused. Honest result: the random
walk still wins on point error at every horizon; the only directional edge is XGBoost at 30 days
(58.5%). Regimes: high-vol MASE 1.358 vs low-vol 0.910; bull 1.084 vs bear 1.191.

**Churn.** IBM Telco sample, 7,043 rows, 1,869 churned / 5,174 censored. Lifelines 0.30.3.
Contract log-rank χ² 2,352.873 (2 df, p underflows; stored as `p_text: "< 1e-300"` with
`p_log10: −510.9`, not faked as 0). Billing log-rank χ² 624.495, 1 df. Cox concordance
0.845; PH test rejects for 6 of 9 covariates and says so. Economics: peak churn month 1,
S(12) 0.8432, S(24) 0.7887, 15.68% lost by month 12, win-back window months 1–3.
The lung-trial study is gone from the UI and from `api.py`; the artifact file was deleted.

**Granger.** 54 annual observations. ADF levels: eggs −1.7154 (p 0.423186), chickens −1.9686
(p 0.300495) — both unit-root, matching the brief. First differences: Δeggs p 0.0000668,
Δchickens p 0.003168 — both stationary. Lags on differences, eggs→chickens / chickens→eggs p:
1) 0.23838 / 0.90178 · 2) 0.000603 / 0.450382 · 3) 0.002421 / 0.683602 · 4) 0.005466 / 0.885455
· 5) 0.002294 / 0.920174 · 6) 0.004739 / 0.826317 · 7) 0.005418 / 0.756877 · 8) 0.000746 / 0.866682.
VAR order 6 by AIC, 2 by BIC. **Deviation:** the brief expects lags 1–6 significant; lag 1 is
p 0.238 here, so the honest window is 2–8. The panel states that rather than forcing it.

**CausalImpact.** Weekly META (renamed from FB), pre 2015-12-28→2018-03-05 (114 weeks),
post 2018-03-12→2018-07-16 (18 weeks), controls CARL-B.CO, GS, MCD, NVS, WMT.
`schema 2.0.0` now, controls are the top-5 pre-period correlations.
Summary: actual mean 180.06, counterfactual 177.24, average effect +2.82 [−11.59, +18.62],
cumulative +50.81 [−208.59, +335.12], relative +1.59%, posterior tail p 0.6767.
Robustness: short window to 2018-04-06 −17.69 (p 0.0000), price level without seasonal +0.91
(p 0.9475), deterministic level +10.77 (p 0.0000), log returns −0.0114 (p 0.8825), placebo
2017-09-11→2017-12-04 +0.40 (cum +4.80, p 0.98). The four-month window averages over the
recovery, so the headline effect is indistinguishable from zero while the event-week drop is
large — the artifact says so instead of claiming a four-month loss.
`pycausalimpact`/TensorFlow are not installed; the BSTS is statsmodels
`UnobservedComponents` (local level + 52-week seasonal + regressors, Kalman/MLE, 1,200 simulated
paths), which is the same model family. Parameter uncertainty is not propagated, so the intervals
are slightly narrow — stated in the artifact, not hidden.

---

## Step 4 — the four existing repositories

Pushed with the verified credentials from Step 1 (`git push`, no force).

| Repo | Commit | Result |
|---|---|---|
| `moazAlhomsi/test_analysis` | `91dd799` | pushed to `main`, remote HEAD matches; 4 files, +208/−85 |
| `moazAlhomsi/Car-Evaluation` | `3cf3068` | pushed to `main`; 3 files, +160/−62 |
| `moazAlhomsi/Geometry_APP` | `c28d113` | `49c180e..c28d113`, remote HEAD matches |
| `moazAlhomsi/Bank_Campaign` | `79957b5` | `14c239a..79957b5`, remote HEAD matches |

Each repo: `heroku-26` in `app.json`, `.python-version` = 3.12, no `runtime.txt`, `Procfile`
binds `$PORT` with `--server.address=0.0.0.0 --server.headless=true`, venv gitignored, and the
pins rebuilt with CPython 3.12.12 (the Heroku runtime) rather than this machine's Python.
Boot proofs: `test_analysis` comparison table (logistic 0.942 / 0.859 / 0.994), `Car-Evaluation`
“med/low/4/4/big/high” → accepted at p 0.694, `Geometry_APP` `/_stcore/health` 200 on 127.0.0.1:8611,
`Bank_Campaign` `/_stcore/health` 200 on 127.0.0.1:8612.

The one-line stack refresh, per app: `heroku stack:set heroku-26 -a <app>` followed by
`git push heroku main`. No Heroku credential exists on this machine, so the command is documented
here and was not executed; the GitHub pushes above are what actually moved.

Known caveats recorded by the workers: `st.components.v1.html` is deprecated on Streamlit 1.68 (the
count-up keeps working), and the bank pickles were trained on scikit-learn 1.0.2 and load under 1.7.2
with an `InconsistentVersionWarning` — the scores are unchanged.

---

## Step 5 — copy, verification and deployment

- Copy pass: the AI-tell list (`delve`, `tapestry`, `landscape`, `harness`, `leverage`, `seamless`,
  `cutting-edge`, `robust`, `elevate`, `empower`, `pivotal`, `paramount`, `furthermore`, `moreover`,
  `not only… but also`) is checked against `web/src` and the artifacts.
- `npx tsc -b --noEmit` → 0. `npm run build` → 0.
- `DJANGO_DEBUG=1 manage.py test portfolio` → 10 tests OK.
- Playwright/browser checks: `/`, `/projects`, `/analysis` and each study tab render real JSON;
  `/nope` returns 404 with the app shell and `noindex,follow`; `/api/analysis/nope/` returns
  JSON 404.

### Deployment to `https://moaz.page` — blocked, and why

The zone is on Cloudflare (`priscilla` / `jihoon.ns.cloudflare.com`) with **no apex record**, so
nothing serves it. Writing the record needs one credential this machine does not have: a Cloudflare
API token with `Zone → DNS → Edit` + `Account → Cloudflare Tunnel → Edit`, or a completed
`cloudflared tunnel login` (its certificate token expires before the fetch completes here) or
`wrangler login`. All three were attempted and logged above; none succeeded.

---

## Audit round 2 — credibility fixes, verified

| Defect found by the reviewer | Fix | How it was checked |
|---|---|---|
| Hero card claimed a 49-month extension and a DM p-value it did not show | Card now names the 2018 split and sends the extension to the dashboard | `preview_evaluate` on `/` plus the screenshot |
| Home's Granger row showed the ADF p (0.423) as if it were the causality result | Row now shows the first differential lag at which eggs → chickens holds, and the count | `/analysis/granger` DOM |
| CausalImpact heading claimed a recovery its own p-value denies | Heading: "The event-week drop is real. The four-month average is indistinguishable from noise." | `/analysis/causal` DOM |
| Nelson–Aalen series was computed but never rendered | Cumulative-hazard chart added to the churn panel | `/analysis/churn` renders 4 charts and the title |
| Duplicate `"churn"` key in the artifact dict | Removed | `manage.py test portfolio` → 10 OK |
| Stale artifact types for the deleted lung-trial study | Removed from `web/src/lib/types.ts` | `tsc -b --noEmit` → 0 |
| Dead `COMING UP` editorial branch that could never render | Removed | build passes |
| `/projects/:slug` was an alias with no behaviour | `ProjectDetail.tsx`: facts, stack, embedded live app, prev/next | `/projects/bank-campaign` renders the heading and iframe |
| Copy pointed at a handoff command that was missing | The `heroku stack:set` line above | — |

Three of the four embedded Heroku apps (`basic-forest-app`, `geometric-app`,
`bank-campaign-app`) briefly failed DNS (`curl` → 000); by the time of the second audit they
answered 200 again, so the frames load. `moaz.herokuapp.com` answers 200 as well.

### Audit round 3 — the embed was blocked by our own CSP

`server/portfolio/middleware.py` set `default-src 'self'` without `frame-src`, so the browser
refused `https://bank-campaign-app.herokuapp.com` and the project page showed an empty panel.
The header now carries `frame-src https://*.herokuapp.com`, a test asserts it
(`test_csp_allows_the_embedded_research_apps`), and `/projects/bank-campaign` renders the live
Streamlit app inside the page with a clean console. That is the brief's "inside moaz.page,
interactive, without computing here" — the model runs on the app's own host.

The thesis artifact held all seven tables and the panel showed one. `ThesisTables.tsx` now
renders 6.1, 6.2, 6.3, 6.5, 6.6 and 6.7 beside the 6.4 measurement table (28 rows, read from
`eurusd_thesis.json`). Home counters also regained thousands separators (`7,043`, not `7043`).

The first version of that block printed raw artifact keys (`r2`, `bg_p`, `coef · bop_diff -0.0340 / 0.1320`),
which is unreadable as statistics. It now labels every coefficient as `coef (SE)`, names the
Breusch–Godfrey and F tests, reports an underflowed p as `< 0.0001` rather than `0`, and headers
the 6.7 crisis rows as RMSE and directional hit rate. The embed caption no longer claims the dyno
may be gone while the app is visibly loading; the iframe also carries `sandbox` and
`referrerPolicy="no-referrer"`, and the Streamlit app still renders inside it with a clean console.

Tests: `manage.py test portfolio` → 11 OK. `tsc -b --noEmit` → 0. `npm run build` → 0.
Deployment to `https://moaz.page` remains the only unmet requirement, for the credential reason
recorded above; no code change can add a DNS record without it.

Until one credential arrives the site is served from the quick tunnel
(`https://puerto-alto-acid-approx.trycloudflare.com`), which dies with this desktop and whose URL
changes on restart. That is a preview, not a deployment, and it is written here as such.
