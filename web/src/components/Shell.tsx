import { useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";

const nav = [
  { to: "/", label: "Index" },
  { to: "/projects", label: "Projects" },
  { to: "/analysis", label: "Analysis" },
];

export default function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-obsidian"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-hairline bg-obsidian/85 backdrop-blur-xl">
        <div className="shell flex h-14 items-center justify-between gap-4">
          <Link to="/" className="group flex items-baseline gap-3" onClick={() => setOpen(false)}>
            <span className="text-[14px] font-semibold tracking-[-0.012em] text-ink">
              Moaz Al Homsi
            </span>
            <span className="label hidden text-[10px] sm:inline">Econometrics · AI systems</span>
          </Link>

          <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `relative py-2 text-[13px] transition-colors ${
                    isActive ? "text-ink" : "text-muted hover:text-ink"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {item.label}
                    <span
                      aria-hidden
                      className={`absolute inset-x-0 -bottom-[9px] h-px bg-ink transition-opacity ${
                        isActive ? "opacity-100" : "opacity-0"
                      }`}
                    />
                  </>
                )}
              </NavLink>
            ))}
            <a
              className="btn btn-ghost ml-1 h-8 px-3 text-[12px]"
              href="mailto:moaz.alhomsi@outlook.com"
            >
              Email
            </a>
          </nav>

          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-md border border-hairline text-muted md:hidden"
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="relative block h-3 w-4">
              <span
                className={`absolute left-0 h-px w-4 bg-current transition-transform ${open ? "top-1.5 rotate-45" : "top-0.5"}`}
              />
              <span
                className={`absolute left-0 top-1.5 h-px w-4 bg-current transition-opacity ${open ? "opacity-0" : ""}`}
              />
              <span
                className={`absolute left-0 h-px w-4 bg-current transition-transform ${open ? "top-1.5 -rotate-45" : "top-2.5"}`}
              />
            </span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden border-t border-hairline bg-obsidian md:hidden"
            >
              <div className="shell flex flex-col py-3">
                {nav.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      `border-b border-hairline/60 py-3 text-[14px] last:border-0 ${
                        isActive ? "text-ink" : "text-muted"
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
                <a
                  href="mailto:moaz.alhomsi@outlook.com"
                  className="py-3 text-[14px] text-cyan"
                  onClick={() => setOpen(false)}
                >
                  Email
                </a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main id="content" key={location.pathname} className="flex-1">
        {children}
      </main>

      <footer className="border-t border-hairline">
        <div className="shell grid gap-10 py-12 md:grid-cols-[1.6fr_1fr_1fr]">
          <div>
            <p className="text-[14px] font-semibold tracking-[-0.01em]">Moaz Al Homsi</p>
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-muted">
              Econometrics, AI systems and the occasional Heroku app that refuses to retire. Based
              in Borås, working across the Nordics and MENA.
            </p>
            <p className="mt-4 flex items-center gap-2 text-[12px] text-dim">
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
    </div>
  );
}
