---
name: Chronometer Deck
colors:
  surface: '#131315'
  surface-dim: '#131315'
  surface-bright: '#39393b'
  surface-container-lowest: '#0e0e10'
  surface-container-low: '#1c1b1d'
  surface-container: '#201f22'
  surface-container-high: '#2a2a2c'
  surface-container-highest: '#353437'
  on-surface: '#e5e1e4'
  on-surface-variant: '#d0c5af'
  inverse-surface: '#e5e1e4'
  inverse-on-surface: '#313032'
  outline: '#99907c'
  outline-variant: '#4d4635'
  surface-tint: '#e9c349'
  primary: '#f2ca50'
  on-primary: '#3c2f00'
  primary-container: '#d4af37'
  on-primary-container: '#554300'
  inverse-primary: '#735c00'
  secondary: '#ffca45'
  on-secondary: '#3f2e00'
  secondary-container: '#e4ae00'
  on-secondary-container: '#5b4400'
  tertiary: '#ffc56b'
  on-tertiary: '#442c00'
  tertiary-container: '#eba62c'
  on-tertiary-container: '#5f3f00'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#ffe088'
  primary-fixed-dim: '#e9c349'
  on-primary-fixed: '#241a00'
  on-primary-fixed-variant: '#574500'
  secondary-fixed: '#ffdf9a'
  secondary-fixed-dim: '#f7be1d'
  on-secondary-fixed: '#251a00'
  on-secondary-fixed-variant: '#5a4300'
  tertiary-fixed: '#ffddb0'
  tertiary-fixed-dim: '#ffba46'
  on-tertiary-fixed: '#281800'
  on-tertiary-fixed-variant: '#614000'
  background: '#131315'
  on-background: '#e5e1e4'
  surface-variant: '#353437'
typography:
  display:
    fontFamily: Space Grotesk
    fontSize: 3.5rem
    fontWeight: '600'
    lineHeight: '1.1'
    letterSpacing: -0.03em
  display-mobile:
    fontFamily: Space Grotesk
    fontSize: 2.25rem
    fontWeight: '600'
    lineHeight: '1.15'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: 2.25rem
    fontWeight: '500'
    lineHeight: '1.2'
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Space Grotesk
    fontSize: 1.75rem
    fontWeight: '500'
    lineHeight: '1.25'
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Space Grotesk
    fontSize: 1.5rem
    fontWeight: '500'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Space Grotesk
    fontSize: 1.125rem
    fontWeight: '500'
    lineHeight: '1.4'
    letterSpacing: 0em
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 1.125rem
    fontWeight: '400'
    lineHeight: '1.6'
    letterSpacing: -0.01em
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 0.9375rem
    fontWeight: '400'
    lineHeight: '1.5'
    letterSpacing: 0em
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 0.8125rem
    fontWeight: '400'
    lineHeight: '1.5'
    letterSpacing: 0.01em
  label-lg:
    fontFamily: JetBrains Mono
    fontSize: 0.875rem
    fontWeight: '500'
    lineHeight: '1.4'
    letterSpacing: 0.04em
  label-md:
    fontFamily: JetBrains Mono
    fontSize: 0.75rem
    fontWeight: '500'
    lineHeight: '1.3'
    letterSpacing: 0.06em
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 0.6875rem
    fontWeight: '400'
    lineHeight: '1.2'
    letterSpacing: 0.08em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1.25rem
  gutter-desktop: 1.75rem
  margin: 1rem
  margin-tablet: 2rem
  margin-desktop: 3rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

<!--
  Downloaded from the Stitch project "AI Interview Platform Design", design system "Chronometer Deck"
  (assets/a2323e351a5a4acca328c4d21a3c7900) on 2026-11-13. Kept as the visual reference, unchanged below.

  The app ADAPTS this design; it doesn't copy it. Where they disagree, the code wins:
  - Tokens live in apps/web/src/styles.css, one set per theme (Swiss :root, Haute .dark, Graphite
    .graphite), not in the hex values below.
  - Sentence-case labels; no all-caps monospace labels. JetBrains Mono only for timers and scores.
  - Body text is Inter in Swiss and Graphite and Plus Jakarta Sans in Haute. Controls use --r-md
    (0px / 0px / 6px) and cards --r-xl (0px / 2px / 10px) in Swiss / Haute / Graphite.
  - No telemetry, hashes, deciles, latency readouts, camera feeds or corner reticles: show only
    data the app really has.
-->

## Brand & Style

This design system blends Swiss haute horlogerie with orbital telemetry deck instrumentation to deliver sovereign-tier AI interview intelligence. Engineered for executive leadership, talent intelligence architects, and board-level reviewers, the interface commands absolute authority through surgical precision, zero-waste density, and architectural discipline.

### Style Archetype
- **Aerospace Chronometry & High-Contrast Precision:** Surfaces are forged from deep matte obsidian and volcanic charcoal, framed by 1-pixel champagne gold hairlines and structural corner reticles.
- **Instrumental Pragmatism:** Every UI element behaves like an aerospace diagnostic panel or physical chronograph complication—tactile micro-controls, distinct decile matrices, and real-time spectral meters.
- **Atmospheric Presence:** A discreet, deep field of dark glass creates layered spatial containment, punctuated by warm metallic luminescence rather than arbitrary decorative glows.

## Colors

The palette operates under an uncompromising dark mode framework, mimicking military radar consoles and bespoke mechanical timepieces.

### Palette Architecture
- **Primary Base Surfaces:** Obsidian (`#09090b`), Volcanic Charcoal (`#0d0e12`), and Elevated Console Plate (`#14161d`). These matte, light-absorbing foundations eliminate glare and frame critical interview metrics.
- **Telemetry Metals (Primary Accents):** Hairline Champagne Gold (`#d4af37`) for structural divisions and primary active states. Warm Brass (`#eab308`) and Deep Bronze (`#ca8a04`) serve as contextual telemetry indicators and real-time computation states.
- **Structural Framing:** Hairline Gold Alpha (`rgba(212, 175, 55, 0.18)`) is used for all perimeter borders, tabular crosshairs, and corner tick brackets.
- **Typography Tiers:** Stark White (`#ffffff`) delivers uncompromised legibility for primary telemetry and candidate scoring. Zinc (`#a1a1aa`) and Muted Stone (`#71717a`) provide hierarchy for secondary transcripts and baseline metadata.

## Typography

The typographic hierarchy enforces high-velocity data parsing through a tri-font framework:

1. **Space Grotesk (Command & Headlines):** Delivers geometric confidence, sharp ink-traps, and balanced mechanical proportions for executive summaries and candidate evaluation titles.
2. **Plus Jakarta Sans (Narrative Body):** Provides low fatigue reading across extended transcript logs, behavioral evaluations, and contextual feedback.
3. **JetBrains Mono (Technical Instrumentation):** Mandated for all numerical ratings, timestamps, decile rankings, audio latency parameters, and coordinates.

All monospaced labels must be set in uppercase with deliberate letter-spacing (`0.04em` to `0.08em`) to guarantee immediate visual classification against running prose.

## Layout & Spacing

The layout is grounded in a synchronized 12-column telemetry grid engineered for asymmetric command dashboards.

### Grid Architecture
- **Desktop (1200px+):** 12-column layout, 28px (`1.75rem`) gutters, 48px (`3rem`) outer framing margins. The viewport employs a master-detail split screen: a fixed telemetry and spectrographic index module (4 columns) paired with an analytical deep-dive stream (8 columns).
- **Tablet (768px – 1199px):** 8-column layout, 20px (`1.25rem`) gutters, 32px (`2rem`) outer margins. Critical diagnostic readouts pin to a persistent secondary sub-header.
- **Mobile (< 768px):** 4-column layout, 16px (`1rem`) gutters, 16px (`1rem`) outer margins. Multi-metric instrument clusters stack into unified, accordion-driven chronometer modules.

Components scale strictly along the 4px baseline rhythm. Dense console panels use `space-xs` and `space-sm` for parameter metadata groupings, reserving `space-lg` and `space-xl` for boundary demarcations between diagnostic cards.

## Elevation & Depth

Spatial layering relies on precision light management and structural framing rather than heavy blurred drop shadows:

- **Tonal Substrates:** 
  - Ground Level (`#09090b`): Underlying workspace canvas.
  - Plate Level (`#0d0e12`): Grouping bays and table substrates.
  - Instrument Level (`#14161d`): Interactive chronometer modules and active analytical inspection panels.
- **Hairline Cadence:** Elevation steps are signaled through 1px border demarcations using `rgba(212, 175, 55, 0.18)`. Active or focused panels step forward with an amplified hairline border of `#d4af37`.
- **Dark Glass & Specular Illumination:** Transient overlays (flyouts, modal diagnostics) utilize `rgba(13, 14, 18, 0.88)` with an 8px backdrop blur and a continuous 1px perimeter rim (`rgba(212, 175, 55, 0.25)`).
- **Horological Reticles:** Crucial data pods use simulated machined brackets via CSS pseudo-elements: four 4px x 4px gold corner ticks (`#d4af37`) framing the bounding box, evoking precision chronometer bezels.

## Shapes

The interface embraces an architectural, near-chiseled aesthetic using controlled low-radius geometry (Level 1 - Soft):

- **Standard Containers & Data Modules:** 4px (`0.25rem`) corner radius. This prevents structural grid decay and reinforces machine-tooled rigidity.
- **Pill States (Micro-Tags & Active Selectors):** Fully rounded pill geometry is reserved exclusively for interactive mode switches, decile chips, and live status beacons to contrast directly against rigid panel framing.
- **Corner Notches:** High-priority cards may replace standard borders with a 45-degree, 6px chamfered top-right corner, signaling high-level analytical authority.

## Components

### Buttons & Console Controls
- **Primary Chrono Action:** Metallic Champagne Gold fill (`#d4af37`) with solid Obsidian typography (`#09090b`, Space Grotesk medium), zero blur, 4px border radius. On hover: shifts to Warm Brass (`#eab308`).
- **Telemetry Action (Secondary):** Volcanic Charcoal surface (`#14161d`), 1px hairline gold border (`rgba(212, 175, 55, 0.3)`), White text (`#ffffff`). Hover triggers an interior metallic sheen transition via subtle top-border brightening.
- **Console Pill Toggles:** Segmented track (`#09090b`) with a moving micro-pill indicator (`#d4af37`) displaying JetBrains Mono technical labels.

### Instrument Cards & Telemetry Panels
- Matte surface (`#0d0e12`), 1px border (`rgba(212, 175, 55, 0.18)`), 4px border-radius.
- Every container features an upper instrumentation ledge: a monospaced tracking label on the left (e.g., `DEC-09 // LATENCY 14MS`) and an operational status beacon on the right.
- Mechanical corner reticles (1px tick marks) delineate internal sections.

### Data Tables & Evaluation Matrices
- Borderless rows separated exclusively by 1px hairline horizontal rules (`rgba(212, 175, 55, 0.1)`).
- Column headers set in JetBrains Mono (`label-sm`), stone tone (`#71717a`), tracking `0.08em`.
- Real-time scoring values display in high-contrast stark white, accompanied by micro-bar indicators filled with Champagne Gold.

### Metric Chips & Indicators
- Compact capsules: 20px total height, horizontal padding of 8px.
- Decile scoring chips feature a split design: an obsidian sub-cell housing the category title, adjacent to an amber/gold indicator displaying the numerical index.

### Form Fields & Search Terminals
- Deep inset background (`#09090b`), 1px border (`rgba(255, 255, 255, 0.1)`).
- On focus: border transitions to Champagne Gold (`#d4af37`) with a 0 0 0 1px inset ring. No soft external halo.
- Monospaced placeholder text in stone (`#71717a`).

### Spectrographic & Radar Gauges
- Specialized visualizer displays monitoring candidate voice modulation, speech latency, and sentiment coherence.
- Rendered using razor-thin vector waveforms, circular radar sweeps, and decile heat markers calibrated along the Gold-to-Bronze tonal axis.
