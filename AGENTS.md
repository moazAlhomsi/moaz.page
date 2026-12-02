# AGENTS.md — Autonomous Overnight Execution & Skill Contract

## 1. Non-Negotiable Skill Execution Rule
Before editing files or running code in ANY phase, you MUST:
1. Open and read the full `SKILL.md` (plus relevant `references/` or `scripts/`) for every skill assigned to that phase from the installed project skills directory (`npx skills list`).
2. Append a **Skill Receipt** to `OVERNIGHT_LOG.md` listing each `SKILL.md` read and 2 concrete rules applied in that phase.
3. Never claim a skill was used unless you actually read its `SKILL.md`.

## 2. Phase-to-Skill Routing Matrix
- **Phase 0 (Audit, Inspiration Study, RTX 5060 Ti Check):** `executing-plans`, `agent-browser`, `django-expert`, `pytorch-patterns`
- **Phase 1 (Direct In-Place Heroku-26 Upgrades of 4 GitHub Repos):** `impeccable`, `web-design-guidelines`, `statistical-analysis`, `exploratory-data-analysis`, `data-visualization`, `verification-before-completion`
- **Phase 2 (Local RTX 5060 Ti Quant & Research Pipelines → JSON Artifacts):** `pdf`, `statistical-analysis`, `statsmodels`, `time-series`, `aeon`, `ml-for-research`, `scikit-learn`, `pytorch-patterns`, `building-quantitative-trading-models`, `backtesting-trading-strategies`, `scientific-writing`, `scientific-visualization`
- **Phase 3 (Design System, Django APIs, React+TS UI, `/projects` & `/analysis`):** `impeccable`, `tailwind-design-system`, `web-design-guidelines`, `vercel-react-best-practices`, `vercel-composition-patterns`, `typescript-advanced-types`, `web-animation-framer-motion`, `web-dataviz-recharts`, `django-expert`, `django-security`, `agent-browser`
- **Phase 4 (100% Humanized Editorial Rewrite & AI-Tell Elimination):** `copywriting`, `scientific-writing`, `academic-research`
- **Phase 5 (Playwright QA, SEO, GitHub Push & Cloudflare `moaz.page` Deploy):** `webapp-testing`, `seo-audit`, `web-design-guidelines`, `impeccable`, `verification-before-completion`

## 3. Autonomous Overnight Safety & Recovery Rules
- **Do NOT pause or wait for user input.** Run Phases 0 through 5 continuously to completion.
- **Retry Cap:** If any command, scraper, or build step fails, diagnose and retry up to **3 times**. If still blocked, isolate the failure, implement a clean fallback without fabricating data, log the exact error in `OVERNIGHT_LOG.md`, and continue.
- **Git Safety:** Never `git push --force`, never delete remote branches, never overwrite secrets/env files. Commit cleanly after every completed phase.
- **Cloudflare Safety:** Before modifying any DNS/SSL/Pages/Workers/Tunnel setting for `moaz.page`, export the current Cloudflare zone state into `OVERNIGHT_LOG.md` so every change is 100% reversible.
- **Hardware:** Local GPU is **NVIDIA RTX 5060 Ti 16GB (Blackwell `sm_120`)**. PyTorch MUST use CUDA 12.8+ (`cu128`). Verify `torch.cuda.is_available() == True` before GPU training/inference.
- **Zero Fabrication:** Never invent RMSE, p-values, Sharpe ratios, forecast values, or metrics. All `/analysis` numbers MUST come from real Python execution artifacts saved in `analysis_artifacts/`.