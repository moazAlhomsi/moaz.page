import { useReducedMotion } from "motion/react";

/**
 * Infinite horizontal marquee used as a section divider. The track holds two
 * identical copies and translates by exactly -50%, so the loop has no seam.
 */
export default function Marquee({
  items,
  duration = 42,
  className = "",
  tone = "ink",
}: {
  items: string[];
  duration?: number;
  className?: string;
  tone?: "ink" | "cyan";
}) {
  const reduce = useReducedMotion();
  const copy = [...items, ...items];

  return (
    <div
      className={`group relative flex overflow-hidden border-y border-hairline py-4 md:py-5 ${className}`}
      aria-hidden
    >
      <div
        className="marquee-track flex w-max items-center"
        style={reduce ? undefined : { animationDuration: `${duration}s` }}
      >
        {copy.map((item, i) => (
          <span key={`${item}-${i}`} className="flex items-center">
            <span
              className={`whitespace-nowrap px-6 text-[clamp(1.35rem,3.2vw,2.6rem)] font-semibold tracking-[-0.04em] ${
                tone === "cyan" ? "text-cyan" : "text-ink/70"
              }`}
            >
              {item}
            </span>
            <span className="text-[clamp(1rem,2vw,1.6rem)] text-cyan/70">/</span>
          </span>
        ))}
      </div>
    </div>
  );
}
