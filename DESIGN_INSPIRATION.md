# Design inspiration: creator-course.freebuff.site

Audited live at desktop (1440×900) and mobile (390×844) in Phase 0. I took layout
craft and pacing from it. No copy, no branding, no colours.

## What it does well

**A settled first viewport.** The hero is one column of type on a plain ground,
not a stack of badges. The nav is a thin bar with four items; nothing competes
with the headline. That restraint is why the page reads as confident rather
than loud.

**Section rhythm measured in one unit.** Sections use `pt-28` (112px) of top
space, panels sit on a 30px radius with ~1.6px borders, and the gap between
cards is consistent. Because the spacing repeats, the eye learns the rhythm
after two sections and stops working.

**Mono for metadata, sans for argument.** Small labels (eyebrows, categories,
counts) are set in a monospace face at 11–12px with wide tracking. Body copy is
a calm sans at 16–18px with a 1.7 line height. The contrast between the two
voices does the hierarchy work that colour would otherwise have to do.

**Two-column card grid with uneven content.** Cards are not identical heights
and they do not need to be. Each one carries a short label, a claim, and one
piece of evidence. That is the pattern I reused for projects and studies.

**Motion that confirms, never performs.** 37 elements carry transitions, all of
them short and tied to hover or reveal. Nothing loops, nothing floats, nothing
pulses. Reduced motion is respected.

**A single conversion path.** Every section ends with the same next step. The
page never asks the reader to choose between three calls to action.

## Translation to this identity

| Their move | My implementation |
|---|---|
| Plain hero, one column | `/` opens with name, one sentence, two links (projects, analysis) |
| 112px section rhythm | `.section` uses `padding-block: clamp(64px, 9vw, 112px)` |
| 30px panels, hairline border | `--radius: 30px`, `1px solid var(--line)` at `#1E2938` |
| Mono metadata | JetBrains Mono at 11px, `letter-spacing: .14em`, uppercase |
| Two-column cards | `.grid-2` for projects, `.grid-3` for studies, collapsing at 900px |
| Short hover transitions | 160–220ms `ease-out` on border, background, translateY(-2px) |
| One CTA per section | Each section ends with a single inline link, no button walls |

## What I deliberately did not take

Their palette is a warm neutral scheme. Mine is obsidian (`#07090D`,
`#0D1219`, `#131B26`) with cyan (`#22D3EE`) for interactive and measured
elements and emerald (`#10B981`) for verified results. Amber (`#F59E0B`) is
reserved for `COMING UP · R&D` and appears nowhere else.

No glow, no gradient text, no particle canvas, no animated grid. The only
spectacle on the site is a chart that contains real numbers.
