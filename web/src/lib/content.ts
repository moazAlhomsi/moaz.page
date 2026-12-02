export type Metric = { label: string; value: string; note?: string };

export type Project = {
  slug: string;
  name: string;
  role: string;
  status: "LIVE" | "UPGRADED" | "COMING UP";
  tagline: string;
  body: string;
  facts: string[];
  stack: string[];
  href?: string;
  repo?: string;
  tier: 1 | 2 | 3;
};

export const projects: Project[] = [
  {
    slug: "d-labz",
    name: "D-LabZ",
    role: "Multi-agent operations for commerce",
    status: "LIVE",
    tagline: "Five AI operators. One approval desk.",
    body:
      "Care, Social, Marketing, Concierge and Ops read the inbox, the order book and the calendar. Each one drafts inside its own brief. Nothing leaves unsigned: every send, refund and stock write waits for a human at the boundary. Tenant rows are isolated in Postgres, and every claim in a draft points back to a record or a tool result.",
    facts: ["5 agents, 1 queue", "24 channels, 7 categories", "Row-level tenant isolation"],
    stack: ["Next.js", "PostgreSQL RLS", "Tool-calling agents", "Stripe"],
    href: "https://d-labz.org",
    tier: 3,
  },
  {
    slug: "kropt",
    name: "KROPT Shape Up",
    role: "Private strength and nutrition coaching",
    status: "LIVE",
    tagline: "Train with intent. Build what lasts.",
    body:
      "A coaching product in English, Arabic and Swedish. Foundation, Shape and Performance programmes, weekly check-ins, direct chat with the coach, and a journal written from the floor rather than a content mill. The Prozis partner shelf pays for the free articles.",
    facts: ["3 languages: EN / AR / SV", "3 programmes", "1:1 coach chat"],
    stack: ["Next.js", "Supabase", "Stripe", "next-intl"],
    href: "https://kropt.app",
    tier: 3,
  },
  {
    slug: "test-analysis",
    name: "test_analysis",
    role: "Breast-cancer classifier bench",
    status: "UPGRADED",
    tagline: "Three classifiers, one fixed split.",
    body:
      "Logistic regression, a decision tree and a random forest on the UCI breast cancer set, scored on one stratified 70/30 split. The page leads with malignant recall and precision because a model that calls every mass benign still scores 63% accuracy and helps nobody. Logistic regression reaches 94.15% test accuracy, 85.94% malignant recall and 0.994 ROC AUC.",
    facts: ["569 samples", "212 malignant / 357 benign", "94.15% test accuracy"],
    stack: ["Streamlit", "scikit-learn", "Python 3.12"],
    repo: "https://github.com/moazAlhomsi/test_analysis",
    tier: 1,
  },
  {
    slug: "car-evaluation",
    name: "Car Evaluation",
    role: "Purchase verdict from six attributes",
    status: "UPGRADED",
    tagline: "A random forest that shows its work.",
    body:
      "A random forest scores a car configuration as accepted or unacceptable from six price and technical attributes. The held-out accuracy is 86.13% on 346 rows. The app also prints the encoded feature matrix, so a prediction can be traced instead of taken on faith. The original pickle was written with scikit-learn 1.1 and no longer loads, so the model is retrained from the same seed and hyperparameters at build time.",
    facts: ["86.13% held-out accuracy", "346 test rows", "Retrained, not patched"],
    stack: ["Streamlit", "scikit-learn", "pandas"],
    href: "https://basic-forest-app.herokuapp.com/",
    repo: "https://github.com/moazAlhomsi/Car-Evaluation",
    tier: 1,
  },
  {
    slug: "geometry-app",
    name: "Geometry APP",
    role: "Triangle, square and right-triangle solver",
    status: "UPGRADED",
    tagline: "The formula sits beside the answer.",
    body:
      "A geometry calculator that prints the formula next to every result. Inputs are validated, so an impossible triangle, a sine above 1 or a zero hypotenuse returns a sentence instead of a number. The old triangle form asked for area where it needed height; that is fixed.",
    facts: ["3 modes", "Input validation", "Formula shown"],
    stack: ["Streamlit", "Python 3.12"],
    href: "https://geometric-app.herokuapp.com/",
    repo: "https://github.com/moazAlhomsi/Geometry_APP",
    tier: 1,
  },
  {
    slug: "bank-campaign",
    name: "Bank Campaign",
    role: "Term-deposit response model",
    status: "UPGRADED",
    tagline: "Move the threshold, watch the trade.",
    body:
      "A response model over 45,211 Portuguese bank contacts with logistic regression and a small MLP. AUC is 0.901. A threshold slider shows what the campaign actually buys: at 0.50, precision is 62.2% and recall 37.4%; at 0.20, precision falls to 48.0% while recall rises to 69.0%. Call duration is flagged as leakage rather than quietly left in the feature set.",
    facts: ["45,211 contacts", "AUC 0.901", "Threshold trade-off"],
    stack: ["Streamlit", "scikit-learn", "pandas"],
    href: "https://bank-campaign-app.herokuapp.com/",
    repo: "https://github.com/moazAlhomsi/Bank_Campaign",
    tier: 1,
  },
  {
    slug: "valor-up",
    name: "Valor-Up",
    role: "AI customer operations",
    status: "LIVE",
    tagline: "Support that answers with the record open.",
    body:
      "The platform behind my day job. Customer conversations routed to AI agents with the order, plan and history attached, then handed to a person when the case needs one.",
    facts: ["Production", "Multi-tenant", "Swedish and English"],
    stack: ["Next.js", "Python", "PostgreSQL"],
    href: "https://valor-up.com",
    tier: 3,
  },
  {
    slug: "datascience",
    name: "DevLab Analytics",
    role: "The 2025 portfolio that started this rebuild",
    status: "LIVE",
    tagline: "Data science, in plain language.",
    body:
      "The first version of this site. It still hosts the older notebooks and the consulting page. The rebuild you are reading replaces its structure, not its history.",
    facts: ["Live since 2021", "Heroku", "Archive"],
    stack: ["Django", "Bootstrap", "Plotly"],
    href: "https://moaz.herokuapp.com/datascience/",
    tier: 3,
  },
];

export type Layer = {
  id: string;
  name: string;
  subsystem: string;
  claim: string;
  controls: string[];
  metric: string;
};

export const layers: Layer[] = [
  {
    id: "checkmate",
    name: "Policy enforcement",
    subsystem: "CheckMate PEP + causal DAG",
    claim:
      "Every tool call passes a policy enforcement point that evaluates the action against a causal graph of what it can affect, not a flat allow-list.",
    controls: ["Action-level PEP", "Causal DAG of side effects", "Deny by default"],
    metric: "0 unmediated tool calls",
  },
  {
    id: "mirror",
    name: "Adversarial reasoning",
    subsystem: "Red-MIRROR SRMM + dual-phase reflection",
    claim:
      "A red-team model proposes exploit chains, reflects on its own plan, then hands the surviving paths to the assurance layer as testable hypotheses.",
    controls: ["Structured reasoning memory", "Two-phase critique", "Chain replay"],
    metric: "Every chain carries its evidence",
  },
  {
    id: "neurosploit",
    name: "Exploit assurance",
    subsystem: "NeuroSploit P1–P5",
    claim:
      "Five assurance gates from reachability to proof of exploit. A finding without a reproducible trigger never reaches the queue.",
    controls: ["P1 reachability", "P3 trigger", "P5 proof"],
    metric: "No finding without a repro",
  },
  {
    id: "code",
    name: "Code intelligence",
    subsystem: "Joern CPG + IRIS taint + CodeQL/Semgrep",
    claim:
      "Source is lifted into a code property graph, taint is traced across function and process boundaries, and rules from CodeQL and Semgrep fill the gaps that graph queries miss.",
    controls: ["CPG", "Interprocedural taint", "Rule packs"],
    metric: "Path, not pattern",
  },
  {
    id: "oracles",
    name: "Runtime oracles",
    subsystem: "KLEE / OSS-Fuzz-Gen + Cilium Tetragon eBPF",
    claim:
      "Symbolic execution and generated fuzz targets test the static claim. eBPF observes what the process actually did, so a mismatch is a finding on its own.",
    controls: ["Symbolic execution", "Generated fuzz targets", "Kernel-level observation"],
    metric: "Static claim vs runtime fact",
  },
  {
    id: "remediation",
    name: "Remediation",
    subsystem: "Agentless + SWE-agent",
    claim:
      "Patches are produced against the repository, run through the test suite, and opened as a reviewable diff. The agent never merges.",
    controls: ["Repo-scoped patching", "Test gate", "Human merge"],
    metric: "Patch plus proof",
  },
  {
    id: "governance",
    name: "Governance",
    subsystem: "Sovereign GRPO MoE + EU CRA SBOM/VEX",
    claim:
      "An aligned GLM-5.3 mixture-of-experts runs inside the tenant boundary. Every release ships CycloneDX SBOM and VEX so the CRA evidence exists before the auditor asks.",
    controls: ["GRPO alignment", "Sovereign serving", "CycloneDX SBOM/VEX"],
    metric: "Evidence at release time",
  },
];

export const eurusdNotes = [
  "The 2020 thesis found ARDL beat the random walk on direction: 81% against 45%.",
  "This run re-estimates the same specification through November 2026 and adds a recursive simulation.",
];
