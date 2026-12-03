import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";

export type AccordionEntry = {
  id: string;
  title: string;
  body: string;
  items?: string[];
};

/** Numbered 01 / 02 disclosure list with a mono `//` item run. */
export default function Accordion({ entries }: { entries: AccordionEntry[] }) {
  const [open, setOpen] = useState<string | null>(entries[0]?.id ?? null);

  return (
    <div className="border-t border-hairline">
      {entries.map((entry, index) => {
        const isOpen = open === entry.id;
        return (
          <div key={entry.id} className="border-b border-hairline">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : entry.id)}
              aria-expanded={isOpen}
              aria-controls={`${entry.id}-panel`}
              className="flex w-full items-baseline gap-4 py-5 text-left transition-colors hover:text-ink"
            >
              <span className="font-mono text-[10px] text-cyan">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="flex-1 text-[15.5px] font-medium leading-snug tracking-[-0.015em] text-ink">
                {entry.title}
              </span>
              <span
                aria-hidden
                className={`font-mono text-[14px] text-dim transition-transform duration-200 ${
                  isOpen ? "rotate-45" : ""
                }`}
              >
                +
              </span>
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  id={`${entry.id}-panel`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="pb-6 pl-9 pr-8">
                    <p className="max-w-[62ch] text-[13.5px] leading-relaxed text-muted">
                      {entry.body}
                    </p>
                    {entry.items && entry.items.length > 0 && (
                      <ul className="mt-4 space-y-2">
                        {entry.items.map((item) => (
                          <li
                            key={item}
                            className="flex items-baseline gap-2 font-mono text-[11px] leading-relaxed text-dim"
                          >
                            <span className="text-cyan/70">//</span>
                            {item}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
