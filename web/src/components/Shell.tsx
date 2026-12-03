import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";

const nav = [
  { to: "/", label: "Index", meta: "01" },
  { to: "/projects", label: "Projects", meta: "02" },
  { to: "/analysis", label: "Analysis", meta: "03" },
];

function stockholmNow(): string {
  const now = new Date();
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Stockholm",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const zone =
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Stockholm",
      timeZoneName: "short",
    })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value ?? "CET";
  return `${time} ${zone}`;
}

function Clock() {
  const [label, setLabel] = useState(stockholmNow);
  useEffect(() => {
    const id = window.setInterval(() => setLabel(stockholmNow()), 15000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="font-mono text-[11px] tracking-[0.1em] text-dim" aria-label="Local time in Borås">
      {label} · Borås
    </span>
  );
}

function Wordmark() {
  return (
    <span className="font-mono text-[13px] font-semibold tracking-[0.16em] text-ink">
      MOAZ<span className="text-cyan">_</span>
    </span>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    openerRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      openerRef.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);

  useEffect(() => {
    setMenu(false);
  }, [location.pathname]);

  const close = () => setMenu(false);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-obsidian"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-hairline bg-obsidian/85 backdrop-blur-xl">
        <div className="shell flex h-14 items-center justify-between gap-4">
          <Link to="/" aria-label="Moaz Al Homsi, index">
            <Wordmark />
          </Link>

          <div className="hidden items-center gap-7 md:flex">
            <Clock />
            <a
              href="mailto:moaz.alhomsi@outlook.com"
              className="text-[12.5px] text-muted transition-colors hover:text-ink"
            >
              Email
            </a>
            <button
              type="button"
              onClick={() => setMenu(true)}
              aria-expanded={menu}
              className="flex items-center gap-2 font-mono text-[11px] tracking-[0.2em] text-ink transition-opacity hover:opacity-70"
            >
              MENU
              <span aria-hidden className="flex flex-col gap-[3px]">
                <span className="h-px w-4 bg-ink" />
                <span className="h-px w-3 bg-ink" />
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMenu(true)}
            aria-expanded={menu}
            className="font-mono text-[11px] tracking-[0.2em] text-ink md:hidden"
          >
            MENU
          </button>
        </div>
      </header>

      <main id="content" key={location.pathname} className="flex-1">
        {children}
      </main>

      <footer className="border-t border-hairline">
        <div className="shell grid gap-10 py-12 md:grid-cols-[1.6fr_1fr_1fr] md:gap-16">
          <div>
            <p className="text-[15px] font-semibold tracking-[-0.015em]">Moaz Al Homsi</p>
            <p className="mt-3 max-w-[42ch] text-[13px] leading-relaxed text-muted">
              Econometrics, AI systems and the occasional Heroku app that refuses to retire. Based in
              Borås, working across the Nordics and MENA.
            </p>
            <p className="mt-4 flex items-center gap-2 font-mono text-[11px] text-dim">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald" />
              Open to forecasting and evaluation work
            </p>
          </div>
          <div>
            <p className="label">Elsewhere</p>
            <ul className="mt-4 space-y-2 text-[13px] text-muted">
              <li>
                <a className="transition-colors hover:text-ink" href="https://github.com/moazAlhomsi">
                  GitHub
                </a>
              </li>
              <li>
                <a
                  className="transition-colors hover:text-ink"
                  href="https://www.linkedin.com/in/moazalhomsi"
                >
                  LinkedIn
                </a>
              </li>
              <li>
                <a className="transition-colors hover:text-ink" href="https://d-labz.org">
                  D-LabZ
                </a>
              </li>
              <li>
                <a className="transition-colors hover:text-ink" href="https://kropt.app">
                  KROPT
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="label">Contact</p>
            <ul className="mt-4 space-y-2 text-[13px] text-muted">
              <li>
                <a
                  className="transition-colors hover:text-ink"
                  href="mailto:moaz.alhomsi@outlook.com"
                >
                  moaz.alhomsi@outlook.com
                </a>
              </li>
              <li className="font-mono text-[12px]">+46 73 698 91 30</li>
              <li className="font-mono text-[12px] text-dim">Borås, Sweden</li>
            </ul>
          </div>
        </div>
        <div className="shell flex flex-col gap-2 border-t border-hairline py-5 text-[11px] text-dim md:flex-row md:items-center md:justify-between">
          <span>© {new Date().getFullYear()} Moaz Al Homsi. Built with Django and React.</span>
          <span className="font-mono">
            All research figures are computed offline and served as static JSON.
          </span>
        </div>
      </footer>

      <AnimatePresence>
        {menu && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-50 flex flex-col bg-obsidian"
          >
            <div className="shell flex h-14 shrink-0 items-center justify-between border-b border-hairline">
              <Wordmark />
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                className="font-mono text-[11px] tracking-[0.2em] text-muted transition-colors hover:text-ink"
              >
                CLOSE
              </button>
            </div>

            <nav aria-label="Menu" className="shell flex flex-1 flex-col justify-center">
              {nav.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={close}
                  className="group/row relative border-b border-hairline py-5 first:border-t md:py-7"
                >
                  <span className="flex items-baseline justify-between gap-6">
                    <span className="menu-row text-[clamp(1.9rem,5.4vw,3.6rem)] font-semibold leading-none tracking-[-0.045em] text-ink">
                      {item.label}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-dim">
                      // {item.meta}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 bottom-1.5 overflow-hidden opacity-0 transition-opacity duration-300 group-hover/row:opacity-100"
                  >
                    <span
                      className="marquee-track flex w-max gap-10"
                      style={{ animationDuration: "16s" }}
                    >
                      {Array.from({ length: 8 }).map((_, i) => (
                        <span
                          key={i}
                          className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.26em] text-cyan"
                        >
                          {`// View ${item.label} · `}
                        </span>
                      ))}
                    </span>
                  </span>
                </Link>
              ))}
            </nav>

            <div className="shell flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-hairline py-5">
              <a
                href="mailto:moaz.alhomsi@outlook.com"
                className="text-[13px] text-muted transition-colors hover:text-ink"
              >
                moaz.alhomsi@outlook.com
              </a>
              <Clock />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
