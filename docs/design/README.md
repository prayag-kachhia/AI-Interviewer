# UI/UX design

This folder holds the visual design behind the web app: where it came from, what was chosen, and
how the code applies it.

## How the design was made

The screens were explored in Google Stitch, in the project "AI Interview Platform Design"
(11–17 Nov 2026):

1. **Landing page explorations.** An editorial landing page (desktop and mobile), then three
   variants (monochrome brutalism, warm editorial paper, atmospheric glass), five "radical"
   variants and five hybrids.
2. **The chosen direction.** "Hybrid 2: Chronometer Deck & Technical Sans": a dark,
   gold-on-black instrument look. Its design system is [`DESIGN.md`](DESIGN.md), downloaded
   unchanged.
3. **App screens in that direction.** Sign-in, interview setup (desktop and mobile), the live
   interview room with the voice orb, the candidate dashboard, and interview history.

## What the app actually uses

The app adapts the Stitch design rather than copying it; where they disagree, the code wins (see
the note at the top of `DESIGN.md`). It ships three themes, which the candidate switches from the
navbar:

| Theme | Feel | Ground and accent | Type |
|---|---|---|---|
| **Swiss** (light, default) | Clean, high-contrast print | Off-white `#f5f5f0`, black | Space Grotesk headings, Inter body, JetBrains Mono for timers and scores |
| **Haute** (dark) | The Stitch "Chronometer Deck" direction | Near-black `#0c0c0e`, champagne gold `#c5a059` | Cormorant Garamond headings, Plus Jakarta Sans body, Cinzel labels |
| **Graphite** (dark) | Neutral and quiet | Zinc `#09090b`, white | Inter throughout, JetBrains Mono for numbers |

Where it lives:
- **Tokens:** `apps/web/src/styles.css`, one block of CSS variables per theme (`:root`, `.dark`,
  `.graphite`).
- **Components:** `apps/web/src/components/ui/` (Button, Card, Badge, Alert, Input, Dialog,
  Progress and the rest). Screens are built only from these and the theme's Tailwind classes.
- **Switching:** `apps/web/src/context/ThemeContext.tsx`, plus a script in `apps/web/index.html`
  that applies the saved theme before the first paint.
- **Decision record:** [ADR-0011](../adr/0011-design-system.md).

## Design rules we kept

- Sentence-case labels; no all-caps monospace labels. Monospace only for timers and scores.
- Show only data the app really has: no fake telemetry, latency readouts or camera feeds.
- Non-audio screens target WCAG 2.1 AA (NFR-14); 13 component tests run an automated axe
  accessibility check (PN-5).
