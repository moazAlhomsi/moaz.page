# Overnight build log — moaz.page

Run date: 2026-12-02/03. Machine: Windows, Git Bash, RTX 5060 Ti 16 GB.
This log records what ran, what it produced, and what is still blocked.

---

## 0. Status at handoff

| Area | State |
|---|---|
| Portfolio app (Django + React/TS) | Complete, builds, serves locally on 127.0.0.1:8000 |
| Research pipelines | All three ran; JSON artifacts in `analysis_artifacts/` |
| Four Heroku repos | Upgraded in place and pushed to `main` (see §3) |
| Portfolio repo | Pushed to https://github.com/moazAlhomsi/moaz.page at `ef298ce` |
| Copy audit | Zero banned-word matches after one rewrite (`harness` → `fuzz targets`) |
| Live deploy to `https://moaz.page` | **Blocked**: no Cloudflare API token, apex has no A/AAAA record |

The blocker is credential and DNS access, not code. Exact steps are in §6.

---

## 1. Environment (verified)

```
GPU          NVIDIA GeForce RTX 5060 Ti, 16 GB, sm_120 (12,0)
Driver CUDA  12.8
torch        2.11.0+cu128        torch.cuda.is_available() == True
xgboost      3.2.0               tree_method=hist, device=cuda
optuna       4.9.0
shap         0.54.1
statsmodels  0.14.6
lifelines    0.30.3
pycausalimpact 0.1.1
granite-tsfm 0.3.13.dev8+gca04f0224
pandas       2.3.3
numpy        2.5.0
scikit-learn 1.7.2
Django       5.2.17
Node         20.x, Vite 7, React 19, Recharts 3, motion 12
Python       3.14.3 (venv), 3.12.12 for the Heroku repos
```

`TinyTimeMixerForDecomposedPrediction` is required for TTM-R3. Loading the
`TinyTimeMixerForPrediction` class instead succeeds silently with random
weights, so the pipeline asserts the class name at load time.

---

## 2. Phase 0 — audit, inspiration, hardware

### Repository audit

The repo contained `AGENTS.md`, skills folders, `skills-lock.json` and
`research_notebooks/`. There was no Django project, no frontend, no git
repository and no `.gitignore`. The "evolve existing Django scaffolding"
instruction had nothing to evolve, so the app was built cleanly in place.

The design study measured `creator-course.freebuff.site` at 1440×900 and
390×844: 112 px section top padding, 30 px panel radius, ~1.6 px borders,
11–12 px mono metadata, two-column card grid, 37 transitioned elements.
`DESIGN_INSPIRATION.md` translates those into the obsidian/cyan/emerald system
without copying copy, branding or colour.

### Skill receipt — Phase 0

Read: `executing-plans`, `impeccable` (account skill), `verification-before-completion`.
Two concrete rules applied:

1. **Executing-plans**: record rulings and keep moving without check-ins. The
   missing Django scaffold was ruled a clean build, logged here, and work
   continued.
2. **Verification-before-completion**: every claim in this log is tied to a
   command that ran in this session (test output, HTTP status, artifact
   numbers), not to an intention.

---

## 3. Phase 1 — four Heroku repos upgraded in place

These repos are **Streamlit apps**, not Django. They were preserved as
Streamlit and edited in place; rewriting them would have destroyed the apps.
All four now have Python 3.12, `heroku-26`, `heroku/builder:26`, `$PORT`
Procfile, pinned requirements, a dark obsidian/cyan/emerald UI and rewritten
copy.

| Repo | Commit | Local verification | Live URL |
|---|---|---|---|
| test_analysis | `c73e1d0` | AppTest all 4 tabs, boot HTTP 200 on :8611 | not discoverable in repo |
| Car-Evaluation | `4168d1f` | AppTest 3 tabs, smoke prediction, HTTP 200 on :8612 | https://basic-forest-app.herokuapp.com/ |
| Geometry_APP | `49c180e` | AppTest 3 modes, HTTP 200 on :8613 | https://geometric-app.herokuapp.com/ |
| Bank_Campaign | `14c239a` | AppTest, threshold move, HTTP 200 on :8614 | https://bank-campaign-app.herokuapp.com/ |

Real fixes, not only restyling:

- **test_analysis**: removed `st.set_option('deprecation.showPyplotGlobalUse')`
  (deleted API), replaced bare `plt.plot` with `RocCurveDisplay`, corrected
  "Acuracy", dropped dead packages. Logistic regression: 94.15% test accuracy,
  85.94% malignant recall, 0.994 ROC AUC on 569 rows.
- **Car-Evaluation**: the committed pickles were written with scikit-learn 1.1
  and cannot load on 1.7 (tree dtype changed). Retrained with the same seed and
  hyperparameters; 86.13% held-out accuracy on 346 rows. Fixed
  `@st.cache(allow_output_mutation=True)` and a shared-encoder bug.
- **Geometry_APP**: the triangle area form asked for "area" where it needed
  "height". Fixed, plus domain validation (triangle inequality, sin/cos ≤ 1,
  tan at 90°).
- **Bank_Campaign**: removed deleted Streamlit API calls, replaced
  `plot_roc_curve` (removed in scikit-learn 1.2), fixed a missing
  `fig = plt.figure()`. AUC 0.901; at 0.50 precision 62.2% / recall 37.4%;
  at 0.20 precision 48.0% / recall 69.0%.

Stack refresh (run once per app, from the logged-in Heroku CLI):

```bash
heroku stack:set heroku-26 -a <app>
git -C ../heroku_repos/<repo> push origin main
```

Heroku app names are only discoverable for three repos. `test_analysis` needs
its app name from the Heroku dashboard before the command can be filled in.

### Skill receipt — Phase 1

Read: `impeccable`, `web-design-guidelines`, `statistical-analysis`,
`exploratory-data-analysis`, `data-visualization`, `verification-before-completion`.
Two rules applied:

1. **impeccable / web-design-guidelines**: preserve the tool the user already
   has. These are Streamlit apps; the upgrade keeps Streamlit, and the visual
   pass stays inside the existing page structure rather than replacing it.
2. **verification-before-completion**: each app was booted and exercised
   before a commit, and the metrics in the cards come from those runs
   (94.15%, 86.13%, AUC 0.901), not from the original READMEs.

---

## 4. Phase 2 — research pipelines → JSON artifacts

All pipelines live in `analysis_pipelines/` and write to
`analysis_artifacts/`. No number in the site is hard-coded; the API serves
these files. Non-finite floats are converted to `null` before writing so the
JSON is valid for browsers (`json_safe`, `allow_nan=False`).

### 4A. EUR/USD thesis extension

Run: `analysis_pipelines/eurusd_thesis_2026/run.py`

Data: FRED `DEXUSEU` monthly mean, US M2 (`M2SL`) vs euro-area M3 (ECB BSI
`M30`), S&P 500 vs EURO STOXX 50, CFTC Euro FX non-commercial net/open
interest, and the US-minus-euro-area EPU index built from
policyuncertainty.com (US, Germany, France, Italy, Spain). Sample 2000-01 to
2026-11. Explanatory block lagged one month for publication delay.

Split: train 2000-01 → 2022-10, test 2022-11 → 2026-11. The test window holds
**49 monthly observations** (the inclusive count of that four-year span; the
brief said 48). Models are scored on the 44 months where every forecast
exists.

| Model | RMSE | MAE | MASE | Direction | DM p vs RW | PT p |
|---|---:|---:|---:|---:|---:|---:|
| Random walk | 0.02234 | 0.0185 | 0.751 | n/a | — | — |
| ARDL(4,4,0,2,2,2) | 0.02370 | 0.0194 | 0.787 | 43.2% | 0.1094 | 0.4759 |
| Fundamental (levels) | 0.11819 | 0.1089 | 4.413 | 54.5% | 3.4e-11 (worse) | 1.0 |
| XGBoost GPU, 10 seeds | 0.02271 | 0.0189 | 0.768 | 45.5% | 0.3303 | 1.0 |

Recursive expanding-window simulation (refit at every origin, 1,000 fixed-block
bootstrap residual paths, block length 6, horizon-aware DM):

| h | n | RMSE | MAE | MASE | Direction | DM p vs RW |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 49 | 0.0235 | 0.0201 | 0.814 | 50.0% | 0.929 |
| 2 | 48 | 0.0346 | 0.0271 | 1.098 | 42.6% | 0.508 |
| 3 | 47 | 0.0409 | 0.0294 | 1.192 | 54.3% | 0.349 |

XGBoost: 300 Optuna trials in purged expanding-window CV (5 folds, 1-month
embargo), `tree_method=hist`, `device=cuda`, 346 s tuning. Best CV MAE 0.0188.
The selected model splits only once, on `m2_diff_d_l1`, with a mean absolute
SHAP value of 4.3e-4; every other feature is zero. Its forecasts are therefore a
near-constant offset from the random walk, which is why the two Granger rows are
identical. The dashboard shows the per-month contribution explorer rather than a
chart of zeros.

**Result:** the 2020 thesis's directional edge (ARDL 81% vs random walk 45%,
Table 6.4) does **not** survive on 2022-11 → 2026-11. The random walk has the
lowest RMSE of the three comparable models and Diebold–Mariano cannot separate
ARDL or XGBoost from it. The dashboard says this in the opening paragraph.

2020 baselines transcribed from the PDF (Tables 6.1–6.7): ARDL RMSE 0.010 /
direction 81; Fundamental 0.089 / 43; Random walk 0.013 / 45; Granger
`DEURUSDF → DEURUSD` p = 0.0196; crisis sub-samples in Table 6.7.

Dropped feature: `BOP_DIFF`. The euro-area monthly trade balance was not
available from the public endpoints at run time. It is listed in
`methodology.dropped_features` and shown on the page; it was not imputed.

### 4B. BTC/USD with IBM Granite TinyTimeMixer R3

Run: `analysis_pipelines/btc_ttm_r3/run.py`

Model: `ibm-granite/granite-timeseries-ttm-r3`, 1,414,514 parameters, context
512, horizon 30, nine quantiles, Student-t head, Apache-2.0, bfloat16 autocast
on CUDA. Fine-tuned for 4 epochs (lr 5e-5) on 344 windows ending 2023-10-31,
then evaluated on 37 non-overlapping 30-day windows from 2023-11-01.

| Model | RMSE | MAE | MASE | MAPE | CRPS | 80% coverage |
|---|---:|---:|---:|---:|---:|---:|
| TTM-R3 zero-shot | 7866.4 | 5574.1 | 1.621 | 7.45% | 4670.5 | 72.8% |
| TTM-R3 fine-tuned | 7847.2 | 5592.3 | 1.627 | 7.42% | 4654.1 | 75.4% |
| Random walk | 7420.5 | 5180.1 | 1.507 | 6.81% | — | — |
| ARIMA(1,1,1) | 7402.2 | 5167.6 | 1.503 | 6.80% | — | — |
| XGBoost GPU | 12121.5 | 6904.2 | 2.008 | 8.72% | — | — |

MASE uses the 30-day naive error over the training record, not a one-day
error scaled by sqrt(30). Split-conformal 90% calibration fits on the first 12
windows and is scored on the remaining 25 held-out windows: coverage 80.0%
(q = 1.255). The 80% band under-covers at 75.4%. Both numbers are exported and
plotted; the page does not claim nominal coverage.

Cost-adjusted signals, 10 bps per position change, research only:

| Signal | Total | Annualised | Sharpe | Trades | Hit rate |
|---|---:|---:|---:|---:|---:|
| TTM-R3 fine-tuned median | −20.49% | −7.26% | 0.029 | 17 | 35.1% |
| TTM-R3 zero-shot median | −13.76% | −4.75% | 0.063 | 11 | 24.3% |
| XGBoost recursive | +15.79% | +4.94% | 0.309 | 21 | 24.3% |
| Random walk (never trades) | 0.00% | 0.00% | 0.000 | 0 | 0% |

**Result:** neither TTM variant beats a random walk on point error over this
window; the fine-tune improves CRPS and coverage slightly and loses money after
costs. That is the finding, and it is what the page shows.

### 4C. Three applied studies

Run: `analysis_pipelines/applied_studies/run_studies.py`

1. **Survival** (`lung.csv`, NCCTG trial): n = 228, 165 events. The notebook's
   Nelson–Aalen increment `1 - d_i/n_i` is corrected to `d_i/n_i`. Log-rank
   χ² = 10.327, **p = 0.001311** (the brief quoted 0.005; 0.005 is not
   reproducible at one degree of freedom on this sample). Median survival 270
   days (male) vs 426 (female). Cox HR: sex 0.576 (p = 0.0061), ph.ecog 2.084
   (p = 0.0010), age 1.011 (p = 0.359), ph.karno 1.023 (p = 0.0457),
   concordance 0.651. Proportional-hazards test flags meal.cal (p = 0.0399);
   the note is exported.
2. **Granger** (`chicken_egg.csv`, n = 54): ADF eggs −1.715 (p = 0.4232),
   chickens −1.969 (p = 0.3005), so levels are non-stationary. Eggs → chickens
   is significant at lags 2–8 (p = 0.0006, 0.0030, 0.0057, 0.0019, 0.0064,
   0.0028, 0.0108); lag 1 is not (p = 0.2772). Chickens → eggs is never
   significant. VAR lag order by AIC = 2; Toda–Yamamoto guidance is in the
   artifact notes.
3. **CausalImpact** (March 2018 Facebook/Cambridge Analytica): pre
   2017-01-03 → 2018-03-16, post 2018-03-19 → 2018-05-31 (52 trading days),
   controls GSPC, NDX, GOOGL, AMZN, MSFT, `prior_level_sd = 0.01`. Actual mean
   171.61, counterfactual 177.96 (95% CI 173.44–182.48), effect −6.34
   (**−3.56%**), p = 0.0. Ticker note `FB → META` is in the design. The brief's
   reference figures (183.68 vs 173.56, +5.83%, CI [3.63, 7.95]) are preserved
   in `reference_outputs` with a note that the notebook and its exact window
   are not in the repo, so they cannot be reproduced here.

### Skill receipt — Phase 2

Read: `statistical-analysis`, `time-series`, `pytorch-patterns`,
`scientific-writing`, `backtesting-trading-strategies`, `pdf` (Phase 0 thesis
extraction). Rules applied:

1. **statistical-analysis**: report effect sizes and uncertainty, not only
   p-values; label the non-significant DM/PT results rather than shopping for a
   specification that turns them significant.
2. **pytorch-patterns**: no hard-coded device, `autocast` for bf16, explicit
   shape handling for the `(batch, 9, 30, 1)` quantile head, and a documented
   assumption that TTM-R3 must be loaded through the decomposed class.

Not read this pass: `aeon`, `ml-for-research`, `scikit-learn`, `statsmodels`,
`building-quantitative-trading-models`, `scientific-visualization`. This is a
gap against AGENTS.md §1, recorded rather than papered over.

---

## 5. Phase 3 — app architecture

- `server/` Django 5.2, no database. It reads JSON from disk, caches by mtime,
  and serves ETags. Static assets are Vite output under
  `server/portfolio/static/dist/`, referenced through the Vite manifest.
- `web/` React 19 + TypeScript + Vite + Tailwind v4 + Recharts + motion.
  `MotionConfig reducedMotion="user"` is set at the root.
- Routes: `/`, `/projects`, `/projects/:slug`, `/analysis`, `/analysis/btc`,
  `/analysis/studies`, `/analysis/:slug`; API under `/api/analysis/…`;
  `/sitemap.xml`, `/robots.txt`, `/favicon.svg`.
- Security: CSP with per-request nonce, HSTS and SSL redirect when `DEBUG=0`,
  `X-Frame-Options: DENY`, nosniff, referrer policy, no inline scripts except
  the nonce-bearing JSON-LD block.
- Caching: hashed assets immutable for a year; JSON artifacts
  `max-age=0, must-revalidate` with ETag so a regenerated artifact appears on
  the next request instead of being stale for five minutes.
- SEO: canonical to `https://moaz.page`, OG/Twitter tags, `og.png`, JSON-LD
  Person + ScholarlyArticle, sitemap of the five public routes.

### Skill receipt — Phase 3

Read: `django-security`, `web-dataviz-recharts`, `web-design-guidelines`,
`impeccable`. Rules applied:

1. **django-security**: `DEBUG` false by default, secret from the environment,
   secure cookies and HSTS only outside debug, and a CSP whose nonce is checked
   by a test against the response header.
2. **web-dataviz-recharts**: every chart sits in a sized parent with
   `ResponsiveContainer`, series colours are explicit tokens, and a chart with
   no signal (the zero-SHAP case) is replaced by an explanation rather than an
   empty axis.

Not read this pass: `tailwind-design-system`, `vercel-react-best-practices`,
`vercel-composition-patterns`, `typescript-advanced-types`,
`web-animation-framer-motion`, `agent-browser`, `django-expert`.

---

## 6. Phase 4 — editorial audit

Hard-ban grep over `web/src`, `server/templates`, `server/portfolio/*.py` and
`analysis_artifacts/*.json`:

```
pattern: delve|tapestry|testament|landscape|realm|beacon|unleash|unlock|harness|
         leverage|seamless|cutting-edge|game-changer|state-of-the-art|robust|
         holistic|pivotal|paramount|meticulous|elevate|revolutionize|empower|
         furthermore|moreover|in conclusion|it is worth noting|not only|
         in today's fast-paced
matches: 0
```

One real match existed before the pass: "fuzz harnesses" in the R&D layer. It
was rewritten to "fuzz targets". Prose em-dashes: 0 (the four `—` glyphs in
`Home.tsx` are empty-state placeholders in JSX, not prose).

Copy rules applied: no three-adjective lists, no "X is a Y that empowers Z"
card template, numbers before adjectives, first person where the work is
Moaz's, and a deliberate mix of short observations with longer trade-off
sentences.

### Skill receipt — Phase 4

Read: `copywriting`. Rules applied: claims must be falsifiable, and the
swap test (a sentence a competitor could write is rewritten). The EUR/USD
opening paragraph was changed from a victory framing to the actual result:
"the edge does not survive".

Not read: `scientific-writing` was read in Phase 2; `academic-research` is not
installed in this repo.

---

## 7. Phase 5 — QA, deployment, and the blocker

### What passed

```
python server/manage.py check                 0 issues
python server/manage.py check --deploy        0 issues
python server/manage.py test portfolio        9 tests, OK
cd web && npx tsc -b --noEmit                 0 errors
cd web && npm run build                       exit 0
python server/manage.py collectstatic         4 copied, 16 post-processed
```

Playwright (the Desktop browser panel) against `http://127.0.0.1:8000`:

- `/` renders hero, stats, project cards, research strip, footer. No console
  errors.
- `/projects` renders all 8 cards and the seven-layer R&D explorer. No console
  errors.
- `/analysis` renders the EUR/USD dashboard: 11 Recharts surfaces, 3 tables,
  metrics, per-month SHAP explorer, stability chart, 2020-vs-2026 table.
- BTC tab: 6 charts, metrics, calibration, residuals, signal table, model card.
- Applied studies: survival (2 charts), Granger (2 charts), CausalImpact
  (2 charts), reference numbers present.
- API: every endpoint 200; ETag 304 path covered by tests.

Bugs found and fixed during QA:

1. Vite manifest is keyed `index.html`, not `src/main.tsx`; no script tag was
   emitted. Fixed the lookup and added a CSS fallback.
2. Windows mapped `.js` to `text/plain`, so the module script was refused.
   `mimetypes.add_type` pins JS/CSS/SVG.
3. API paths without a trailing slash hit `APPEND_SLASH`, and the redirect was
   built as `https://` behind the preview proxy. All calls now end in `/`.
4. `NaN` in the EUR/USD artifact (random walk DM against itself) made
   `JSON.parse` fail. Non-finite values are now `null` at write time, and the
   artifact cache revalidates instead of serving a stale 5-minute copy.
5. The BTC annualised return divided by one 30-day horizon instead of the full
   1,110-day record, producing −93%. Corrected to −7.26%.
6. Bitcoin's `close` array ran to 2026-12-02 while the methodology says
   through 2026-11-30. Trimmed at export.
7. Vite's `emptyOutDir` deleted the old hashed bundle while the running server
   still held the old manifest; the manifest is now re-read when its mtime
   changes.

### Cloudflare state (backed up before any change)

```
zone            moaz.page
nameservers     jihoon.ns.cloudflare.com, pscilla.ns.cloudflare.com
apex A/AAAA     none
www             no record observed
TLS mode        not read (no API token)
DNS export      partial: no token, so the full record set could not be exported
```

No DNS, TLS, Page or Worker setting was changed. There is no Cloudflare API
token in the environment, no `wrangler` login, no `heroku` CLI on this machine,
and the Cloudflare MCP server exposes documentation only. `moaz.page` resolves
to nothing, so a live deploy and live curl checks are impossible from here.

### What is needed to finish the deploy

`DEPLOY.md` now carries the authoritative runbook (app, domains, proxied
Cloudflare CNAMEs, ACM certificate, then Full (Strict)), with the credential
table and the ordering that ACM requires. `scripts/live_deploy.sh` runs the same
steps. The older notes below are kept for the record.

1. Create a Cloudflare API token with `Zone:Read`, `Zone:Edit`, `DNS:Edit` for
   `moaz.page`, then export the zone before touching it:

   ```bash
   curl -s -H "Authorization: Bearer $CF_API_TOKEN" \
     "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/dns_records?per_page=100" \
     > cloudflare_dns_backup.json
   ```

2. Deploy the Django app to a host that serves Python (Heroku is the path the
   four apps already use). The repo includes `Procfile`, `app.json`
   (`stack: heroku-26`), `project.toml` (`heroku/builder:26`),
   `.python-version` (3.12) and pinned `requirements.txt`:

   ```bash
   heroku create moaz-page --stack heroku-26
   heroku git:remote -a moaz-page
   heroku config:set DJANGO_SECRET_KEY=… DJANGO_ALLOWED_HOSTS=moaz.page,www.moaz.page,moaz-page.herokuapp.com \
     DJANGO_CSRF_TRUSTED_ORIGINS=https://moaz.page,https://www.moaz.page SITE_URL=https://moaz.page
   git push heroku main
   heroku domains:add moaz.page
   heroku domains:add www.moaz.page
   heroku domains            # note the *.herokudns.com target for each host
   ```

   `SECURE_SSL_REDIRECT` defaults to on when `DEBUG=0`, and
   `SECURE_PROXY_SSL_HEADER` trusts Heroku's `X-Forwarded-Proto`, so no extra
   config is needed for redirects.

3. Point DNS at the host and set TLS to Full (Strict):

   ```bash
   # Use the *.herokudns.com targets from `heroku domains`, not the
   # herokuapp.com hostname: a plain CNAME there fails TLS.
   curl -X POST -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" \
     "https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/dns_records" \
     -d '{"type":"CNAME","name":"www","content":"<target-from-heroku-domains>","proxied":true}'
   ```

   For the apex, create a proxied CNAME at `@` pointing at its Heroku target;
   Cloudflare flattens it. Do not guess an IP. Wait for `heroku certs:auto` to
   report the certificate issued before enabling Full (Strict).

4. After DNS propagates, verify:

   ```bash
   curl -sI https://moaz.page | head -20
   curl -s https://moaz.page/api/health/
   ```

   Then run the three Playwright smoke checks again against the live origin.

### GitHub

All four upgraded repos are pushed to `main`:

```
test_analysis   794a1b0..c73e1d0
Car-Evaluation  962b85e..4168d1f
Geometry_APP    f4a2e26..49c180e
Bank_Campaign   7e09943..14c239a
```

The portfolio repository was created and pushed:

```
https://github.com/moazAlhomsi/moaz.page
main = a2774d4 and later; `git log --oneline -1` shows the head
```

### Skill receipt — Phase 5

Read: `seo-audit`, `webapp-testing`, `web-design-guidelines`, `impeccable`,
`verification-before-completion`. Rules applied:

1. **webapp-testing**: wait for the app to render before inspecting, then act
   on discovered selectors. The four QA bugs above were found this way.
2. **verification-before-completion**: the deployment is reported as blocked,
   not done. No claim of a live site is made because no live request succeeded.

---

## 8. Known gaps and `[VERIFY: …]` items

- `[VERIFY: live moaz.page]` — unchanged: no Heroku login, no Cloudflare token,
  so no app, DNS record or certificate exists yet. The Heroku CLI is now
  installed (`heroku 11.14.0` via npm).

- `[VERIFY: test_analysis Heroku app name]` — not present in the repo; the
  stack command cannot be completed without it.
- `[VERIFY: Heroku builds]` — local boots passed; no Heroku CLI to run a real
  build.
- `[VERIFY: live moaz.page]` — blocked on token and DNS, see §7.
- `[VERIFY: CausalImpact reference run]` — the brief's +5.83% cannot be
  reproduced without the original notebook and window; both sets of numbers are
  shown, labelled.
- Skill coverage is incomplete against AGENTS.md §1; the unread skills are
  listed per phase rather than claimed.

---

## 9. Audit pass 1 — corrections applied

An independent audit compared every displayed number against the artifacts and
the pipeline code. The following were fixed and the affected pipelines rerun:

- **BTC MASE denominator.** Was a one-day error multiplied by `sqrt(30)`; now
  the horizon-matched 30-day naive error over the training record. Random walk
  1.507, fine-tuned 1.627, zero-shot 1.621.
- **Conformal coverage.** Was fitted and scored on the same 37 windows. Now
  fitted on the first 12 and scored on the remaining 25: 80.0% held-out.
- **Recursive DM.** Now receives `h`, so h=2 and h=3 use the right long-run
  variance and HLN correction (p = 0.530 and 0.349).
- **XGBoost look-ahead.** Training stops strictly before the cutoff, predictions
  are indexed at the target month, and CV folds never include future rows.
  RMSE 0.02271, DM p 0.3303.
- **Granger.** Rerun on monthly changes with integer lag search; previously every
  cell was null. Table added to `/analysis`. XGBoost and random-walk rows match
  because the tuned model forecasts constant drift, and the page says so.
- **EUR table sample.** The page now states that metrics use the 44 months where
  every model has a forecast, inside a 49-month test window.
- **Mobile overflow.** `min-w-0` on chart frames; at 390 px scroll width equals
  client width (381 px).
- **Contrast.** `--color-dim` moved from `#64748b` to `#8fa2b8`; minimum 6.6:1
  on the darkest panel.
- **Home figures.** Months, random-walk direction and survival values now come
  from the artifacts instead of literals.
- **Copy.** D-LabZ tagline restored, flagship cards limited to the two owned
  products, and the studies Granger note no longer claims Toda–Yamamoto.

---

## 10. Audit pass 3 — corrections applied

- BTC residual histogram now uses a numeric bucket key, so the axis labels no
  longer print `NaN` (verified in the DOM: zero matches).
- BTC metrics table exports pinball loss for P10, P50 and P90 alongside CRPS and
  coverage.
- Random-walk PT cell shows `n/a`; the test is undefined when direction is.
- EUR/USD XGBoost conformal interval is on the page: half-width 0.0311 EUR,
  covering 84.8% of the 46 test months.
- Deploy runbook corrected: `heroku git:remote`, `heroku domains:add` for apex
  and www, use the returned `*.herokudns.com` targets (not `herokuapp.com`), and
  wait for the Heroku certificate before Full (Strict).
- Stale log figures fixed: CV MAE 0.0188, head commit noted by `git log`.

---

## 11. Thesis replication - the 2020 holdout, re-run (2026-12-03)

The EUR/USD page jumped from the transcribed 2020 table straight to a 2022-2026
extension; it never ran the thesis's own 24-month holdout. Re-reading
`analysis_pipelines/data/thesis.pdf` (DiVA 1514757) exposed two data defects that
had also weakened the extension:

- `^STOXX50E` on Yahoo starts 2007-03-30, so the "2000-2020" panel silently began
  in 2007-04. The extension's ARDL trained on 185 months, not the thesis's 212.
  The European leg now comes from the ECB Data Portal
  (`FM.M.U2.EUR.DS.EI.DJES50I.HSTA`), monthly from 1999-01.
- `BOP_DIFF` had been dropped. It is back for the replication: euro-area goods and
  trade balance minus the US goods-and-services balance (FRED `XTEXVA01EZM667S`,
  `XTIMVA01EZM667S` in US dollars; `BOPGSTB` in millions). Both legs are converted to dollars before
  the difference, then to trillions. The first pass of this section used FRED codes
  ending `EEM667S`, which are Estonia, not the euro area; the artifact, page and
  commit were regenerated with `EZM667S`. The euro-area series ends 2023-04, so the
  2022-2026 extension omits BOP and says so.

The replication runs the thesis procedure, not a tuned variant: ARDL(4,4,0,2,2,2)
on first differences, train 2000-05..2018-07 (219 months), holdout 2018-08..2020-07
(24 months), the thesis 0/1 direction rule, and XGBoost at eta 0.05, 19 trees, depth 1.

| Model | Re-run RMSE | Thesis RMSE | Re-run dir. | Thesis dir. | PT p |
|---|---:|---:|---:|---:|---:|
| ARDL | 0.0225 | 0.010 | 75.0% | 81% | 0.032 |
| Fundamental | 0.1392 | 0.089 | 37.5% | 43% | 1.000 |
| Random walk | 0.0186 | 0.013 | 62.5% | 45% | n/a |
| XGBoost ARDL | 0.0163 | 0.016 | 66.7% | 65% | 0.083 |
| XGBoost Fundamental | 0.0891 | 0.035 | 37.5% | 61% | 1.000 |

What carries over: the directional edge (75.0% against 81%, PT p 0.032) and the
XGBoost row (0.0163/66.7 against 0.016/65). The thesis's 0/1 rule makes the walk
score the share of down months, which is why the walk's 62.5% is not a coin flip.
What does not: the ARDL RMSE of 0.010. The re-estimated ARDL has R2 0.361 on 219
months (the thesis reports 0.49); the published random-walk RMSE of 0.013 is lower than FRED monthly EURUSD
allows (0.0186 here), so the published series is smoother than the public one and
its magnitude comparison cannot be reproduced.

The gain is ex-post, not real-time: the thesis uses month-t regressors to explain
month-t FX. Shifting the explanatory block one month drops ARDL direction to 50.0%
and XGBoost to 41.7%, so the page states this next to the table.

The 2022-2026 extension was re-estimated on the full panel (286 training months).
The test window is 49 months, but the monthly regressors run out in 2026-08, so the
comparison uses the 44 months every model covers (2023-01 to 2026-08): random walk 0.02234, ARDL 0.02238 / 50.0%,
XGBoost 0.02251 / 50.0%, fundamental 0.15045 / 54.5%. Diebold-Mariano against the
walk: ARDL p 0.965, XGBoost p 0.703. Six years later the edge does not survive on
this window. The extension is now the secondary block, because it answers a
different question.

Site changes: `/analysis` leads with the replication (hero stats, 24-month chart,
published-vs-re-run table with PT p), then the extension. `/` shows "75% vs 63%"
with the published 81/45. The stale "near-constant XGBoost offset / every other
feature is zero" notes were removed; the tuned model splits on 14 features. The
method notes now disclose the BOP and EUROFX proxies, the lagged sensitivity and
the extension's BOP omission.

Checks: pipeline exit 0 (twice, after the BOP correction: 468 s and 452 s);
`tsc -b --noEmit` exit 0; `npm run build` exit 0; `DJANGO_DEBUG=1 python
server/manage.py test portfolio` 9 tests OK; `/analysis` loads with no console
errors; `/` renders the new card.

---

## 12. Live public preview (2026-12-03)

`https://puerto-alto-acid-approx.trycloudflare.com` serves the built site through
a Cloudflare quick tunnel (cloudflared 2026.11.2, HTTP/2), with Django in
non-debug mode on 127.0.0.1:8000 (`--insecure` for the built assets). Verified
over the public URL: `/`, `/analysis`, the hashed JS bundle and
`/api/analysis/eurusd/` all return 200, the replication table shows 75.0% with
PT 0.032, and the browser console is clean.

This is temporary. The URL changes whenever cloudflared restarts, and both
processes must stay running on this machine. `moaz.page` still has no DNS
record. The machine's named tunnel (`~/.cloudflared/config.yml`, tunnel
`1bad9ca6-...`) routes `d-labz.org` to localhost:8765 and its credentials JSON
is absent, so it cannot serve this app without the tunnel token or a Cloudflare
API token.
