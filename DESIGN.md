---
name: iGames
description: Official live basketball for iAcademy's intramurals, presented like a sports broadcast.
colors:
  arena-well: "#0b0e13"
  arena-charcoal: "#0f1217"
  arena-surface: "#161b22"
  arena-raised: "#1e2530"
  arena-hover: "#242c39"
  story-stage: "#181818"
  broadcast-ink: "#f1f5f9"
  broadcast-secondary: "#cbd5e1"
  broadcast-muted: "#8b99ae"
  program-ink: "#f0ebe1"
  hairline: "rgba(241, 245, 249, 0.12)"
  hairline-strong: "rgba(241, 245, 249, 0.24)"
  game-changer-blue: "#0b6bcb"
  game-changer-blue-deep: "#0959aa"
  game-changer-blue-text: "#5cb0ff"
  on-air-red: "#f43f5e"
  on-air-red-ink: "#fda4af"
  watch-live-red: "#dc2626"
  watch-live-red-deep: "#b91c1c"
  shot-clock-amber: "#fbbf24"
  shot-clock-red: "#ff4d4f"
  court-green: "#22c55e"
  court-green-ink: "#86efac"
  bonus-amber: "#d97706"
  bonus-amber-ink: "#fde68a"
typography:
  display:
    fontFamily: "'Big Shoulders Display', 'Arial Narrow', sans-serif"
    fontSize: "clamp(2.4rem, 5.2vw, 4.6rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "'Big Shoulders Display', 'Arial Narrow', sans-serif"
    fontSize: "clamp(2.1rem, 4.4vw, 3.8rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.02em"
  hero-matchup:
    fontFamily: "'Big Shoulders Display', 'Arial Narrow', sans-serif"
    fontSize: "clamp(2rem, 5vw, 4.5rem)"
    fontWeight: 900
    lineHeight: 0.9
    letterSpacing: "0em"
  story-body:
    fontFamily: "'Atkinson Hyperlegible', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  app-title:
    fontFamily: "'Schibsted Grotesk', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "clamp(1.85rem, 3vw, 2.75rem)"
    fontWeight: 500
    letterSpacing: "-0.03em"
  app-body:
    fontFamily: "'Schibsted Grotesk', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.90625rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "'Schibsted Grotesk', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.78125rem"
    fontWeight: 500
  data:
    fontFamily: "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace"
    fontSize: "0.84375rem"
    fontWeight: 500
    fontFeature: "'tnum' 1"
rounded:
  hairline: "1px"
  sharp: "2px"
  sharp-lg: "3px"
  pill: "999px"
spacing:
  s-1: "4px"
  s-2: "8px"
  s-3: "12px"
  s-4: "16px"
  s-5: "20px"
  s-6: "24px"
  s-7: "32px"
  s-8: "44px"
components:
  button-primary:
    backgroundColor: "{colors.game-changer-blue}"
    textColor: "{colors.broadcast-ink}"
    rounded: "{rounded.sharp}"
    padding: "0 16px"
    height: "38px"
  button-primary-hover:
    backgroundColor: "{colors.game-changer-blue-deep}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.broadcast-ink}"
    rounded: "{rounded.sharp}"
    padding: "0 16px"
    height: "38px"
  button-secondary-hover:
    backgroundColor: "{colors.arena-raised}"
  button-live:
    backgroundColor: "{colors.watch-live-red}"
    textColor: "#ffffff"
    rounded: "{rounded.sharp}"
    padding: "12px 22px"
    height: "44px"
  button-live-hover:
    backgroundColor: "{colors.watch-live-red-deep}"
  input:
    backgroundColor: "{colors.arena-well}"
    textColor: "{colors.broadcast-ink}"
    typography: "{typography.app-body}"
    rounded: "{rounded.sharp}"
    padding: "0 10px"
    height: "38px"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.broadcast-muted}"
    rounded: "{rounded.sharp}"
    padding: "0 12px"
    height: "34px"
  tab-active:
    backgroundColor: "{colors.game-changer-blue}"
    textColor: "{colors.broadcast-ink}"
  panel:
    backgroundColor: "{colors.arena-surface}"
    rounded: "{rounded.sharp}"
    padding: "16px"
  jersey-pill:
    textColor: "#f8fafc"
    typography: "{typography.data}"
    rounded: "{rounded.sharp}"
    padding: "0 5px"
    height: "22px"
---

# Design System: iGames

## Overview

**Creative North Star: "The Arena Broadcast"**

iGames looks like a live sports broadcast running in a school gym. The set is dark charcoal-slate, every edge is a crisp 1px hairline, corners are cut almost square, and nothing floats on a shadow. Color is telemetry: blue marks the one action, red means on air, amber is the clock, green means on court. The numbers do the shouting, in tabular figures that never jitter as the clock runs.

The system speaks in two registers on one set. **Operate** surfaces (console, scorer phones, admin, big-screen board) are dense and fast: Schibsted Grotesk for words, JetBrains Mono for data, a compact type scale and large, confident touch targets for decisions made under game pressure. **Public story** surfaces (the landing page and players) switch to an event-program voice: condensed athletic headlines in Big Shoulders Display, Atkinson Hyperlegible for reading, warm program ink on dark, and a faint film grain. Both registers share the same base colors, hairlines, corners and signals, so they read as one broadcast.

The ISO bear crest in `public/iso.jpg` is the official mark. It appears unaltered in the nav (on a light 2px-rounded tile) and as a low-contrast watermark behind the landing hero.

**Key Characteristics:**
- Dark charcoal-slate base with no pure black anywhere.
- 1px hairlines and 2px corners; no drop shadows.
- Color is reserved for state: action, live, clock, on court, bonus.
- Tabular numerals for every score, clock and stat column.
- Two type registers (operate and story) on one shared palette.
- Controls tuned for quick, confident taps.

## Colors

A dark broadcast set where color only appears when it carries game state.

### Primary
- **Game Changer Blue** (`game-changer-blue`): the one action color. Primary buttons, the active segmented tab, and the selected state. Its hover is **Game Changer Blue Deep**, and on dark text it becomes **Game Changer Blue Text** (`game-changer-blue-text`), used for links on hover, the active nav underline and every focus ring.

### Secondary
- **On-Air Red** (`on-air-red`): live status. The live dot, live badges, destructive outlines and error alerts, with **On-Air Red Ink** for text on dark. The landing page's "Watch live" button uses the stronger **Watch Live Red** (`watch-live-red`) so it reads as the page's single loudest control.

### Tertiary
- **Shot-Clock Amber** (`shot-clock-amber`): the game clock and possession. **Shot-Clock Red** (`shot-clock-red`) is the shot clock itself.
- **Court Green** (`court-green`): players on court and success states.
- **Bonus Amber** (`bonus-amber`): team-foul bonus and warnings.
- **Team colors** come from the data (each team's own color), shown as a 4px vertical swatch beside the team name, a 3px top rule on standout cards, and the jersey-number pill fill. They are never hard-coded.

### Neutral
- **Arena Well** (`arena-well`): recessed surfaces such as inputs and segmented-tab tracks.
- **Arena Charcoal** (`arena-charcoal`): the page background everywhere.
- **Arena Surface** (`arena-surface`): panels, cards, the top nav.
- **Arena Raised** (`arena-raised`): panel headers and secondary-button hover. **Arena Hover** sits one step above it.
- **Story Stage** (`story-stage`): the landing hero's slightly warmer near-black.
- **Broadcast Ink** (`broadcast-ink`): primary text in operate surfaces, with **Broadcast Secondary** and **Broadcast Muted** for supporting text and labels.
- **Program Ink** (`program-ink`): the warm off-white for text on the public story and players canvases, with alpha steps (0.64 for italic asides, 0.08 and lower for faint rules).
- **Hairline** and **Hairline Strong**: every border and divider.

### Named Rules
**The Telemetry Rule.** A color other than a neutral appears only when it reports state: an action, live, the clock, on court, bonus or a team. Decoration never gets a signal color.

**The No Pure Black Rule.** The darkest value is Arena Well (#0b0e13). Never #000.

## Typography

**Operate font:** Schibsted Grotesk (with -apple-system, sans-serif)
**Data font:** JetBrains Mono (with ui-monospace)
**Story headline font:** Big Shoulders Display (with Arial Narrow)
**Story body font:** Atkinson Hyperlegible (with system-ui)

**Character:** The operate pairing is a clean grotesk next to a technical mono, like an on-screen graphics package. The story pairing is a condensed athletic gothic with a highly legible humanist sans, like a game-night program. Arvo and Sreda are still loaded in `index.html` and named in tokens, but every surface overrides them.

### Hierarchy
- **Display** (Big Shoulders Display 700, clamp(2.4rem → 4.6rem), 1.08): chapter headlines on the landing story. Italic asides inside them switch to Atkinson Hyperlegible at Program Ink 0.64.
- **Headline** (Big Shoulders Display 700, clamp(2.1rem → 3.8rem), 1.08): section titles on story and players, plus giant scores and stat figures.
- **Hero matchup** (Big Shoulders Display 900, uppercase, clamp(2rem → 4.5rem), 0.9; 1.25rem → 2rem on phones): the two team names over their sides of the center court, each in its own lifted team color.
- **App title** (Schibsted Grotesk 500, clamp(1.85rem → 2.75rem), -0.03em): page titles on operate surfaces.
- **Body** (Schibsted Grotesk 400, 0.906rem, 1.45 in operate; Atkinson Hyperlegible 1rem, 1.5 in story): running text.
- **Label** (Schibsted Grotesk 500, 0.781rem): field labels, badges, nav metadata. Story eyebrows are uppercase with wide tracking.
- **Data** (JetBrains Mono 500, 0.844rem, tabular): box-score columns, clocks, jersey numbers.

### Named Rules
**The Steady Numbers Rule.** Every score, clock and stat uses tabular figures (`font-variant-numeric: tabular-nums`). Digits never shift width as values change.

**The Two Registers Rule.** Operate surfaces use the grotesk and mono; public story surfaces use the condensed gothic and Atkinson Hyperlegible. Don't mix them on one surface.

## Layout

Content sits in a centered wrap, max 1360px wide, with fluid gutters of clamp(16px, 3vw, 40px). The top nav is a 56px sticky bar. Spacing follows a dense 4px-based scale (4, 8, 12, 16, 20, 24, 32, 44px). Operate surfaces pack tightly in tables and panels; the public story spaces out generously between chapters.

The landing page is one long scroll story: a full-height hero, then pinned chapters that scrub with scroll (opening play, quarter-by-quarter court, standouts), followed by the box score ledger, the games archive and a leaders finale. A 2px progress rail runs under the nav. Under reduced motion, every pinned chapter falls back to a static layout.

On phones, the nav words move into a full-screen menu sheet, multi-column grids collapse to one column, and touch targets are at least 44px.

## Elevation & Depth

The system is flat. There are no drop shadows; depth comes from tonal steps (Well → Charcoal → Surface → Raised → Hover) and 1px hairlines. The public story adds a fixed film-grain texture at 4% opacity and a low-contrast crest watermark for atmosphere, not elevation.

### Named Rules
**The Flat Set Rule.** Surfaces never float. To separate a layer, step its tone or add a hairline; don't add a shadow.

## Shapes

Corners are nearly square: 2px on buttons, inputs, panels, tabs and pills, 1px on team swatches, 3px at most. Only status dots and avatar-like marks are fully round. Borders are 1px hairlines; team identity uses 3–4px colored rules.

### Named Rules
**The Razor Corner Rule.** Corners stay at 2px. A softly rounded card reads like a generic app, not a broadcast.

## Components

Fast and confident: sharp shapes tuned for quick taps under pressure, with clear press feedback.

### Buttons
- **Shape:** sharp corners (2px), 38px tall (32px for small), 44px wherever the button is a primary touch target.
- **Primary:** Game Changer Blue fill with Broadcast Ink text, 16px horizontal padding, 500 weight.
- **Secondary:** transparent with a Hairline Strong border; on hover it fills Arena Raised and the border turns Broadcast Ink.
- **Danger outline:** On-Air Red Ink text with a translucent red border, filling the soft red on hover.
- **Watch live:** the landing hero's one loud control. Watch Live Red fill, white 700-weight text, a pulsing live dot, 44px tall.
- **Motion:** lifts 1px on hover (fine pointers only), presses down 1px and scales to 0.985 in 80ms, eases on the standard curve in 140ms. Disabled drops to 40% opacity.

### Text Links
- Inline, 500 weight, with a 1px Hairline Strong underline that turns Game Changer Blue Text on hover. On 44px-tall links the underline sits 5px under the text, not at the bottom of the hit area.

### Segmented Tabs
- A recessed Arena Well track with a 1px hairline frame and 2px padding. Tabs are 34px tall in Broadcast Muted. The active tab fills Game Changer Blue.

### Inputs / Fields
- **Style:** Arena Well fill, 1px Hairline Strong border, 2px corners, 38px tall, label above in Broadcast Secondary.
- **Focus:** the border turns Game Changer Blue Text; no glow.
- **Alerts:** tinted soft fill plus a 1px border in the signal color (red error, green success, amber warning).

### Panels / Cards
- **Corner Style:** 2px.
- **Background:** Arena Surface, with an Arena Raised header strip separated by a hairline.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px Hairline. Standout cards add a 3px top rule in the team's color.
- **Internal Padding:** 16px (18px on standout cards).

### Navigation
- A 56px sticky, opaque bar on Arena Surface with a bottom hairline, laid out as three columns: crest tile and 20px "iGames" wordmark on the left edge (with "iAcademy" set off by a hairline divider), the words exactly centred, and the account word on the right edge.
- Words are 15px/500 in Broadcast Muted and rest bare. Hover turns them Broadcast Ink and draws a 1px line 4px under the word, left to right. The current page gets a 2px Game Changer Blue Text bar on the bar's bottom hairline (`aria-current="page"`). Sign in / Sign out is a plain word with the same treatment, never a button.
- **Live chip:** while a game is live, the public bar shows a small On-Air Red chip (pulsing dot, "LIVE", the score in tabular mono) linking to that game. It is hidden on the home page and on that game's own page, which already lead with it.
- **Phones (768px and below):** the words and the account word move into a full-screen sheet behind a 44px menu button in the secondary-button look, whose bars turn into a cross when open. The sheet sits under the bar on Arena Charcoal with 56px hairline-separated rows in the operate display face (current page in Game Changer Blue Text) and the account word at its foot. It fades in with a 6px drop (200ms), closes on any tap, on Escape and on navigation, locks the page scroll and returns focus to the button. There is no bottom bar.

### Team & Jersey Marks
- Team names carry a 4px × 16px swatch in the team color. Jersey numbers sit in a 22px pill filled with the team color, set in JetBrains Mono 600 with tabular figures.

### Center court with face-off (landing hero)
The hero's signature: the matchup as a contest, seen from the broadcast camera.
- **Court:** home on the left, away on the right, split by a half-court hairline. Each side has its name with a 6px rule in the raw team color, its score (the leader in Broadcast Ink, the trailer muted) and its fouls and timeouts. The center circle holds the ISO crest, the period, the clock and the shot clock.
- **Names:** each in its team color lifted to at least 0.72 OKLCH lightness so dark team colors stay readable, breaking only between words. After a final, the losing side drops to 50% opacity.
- **Tug bar:** a 10px bar under the court. Each side fills from its edge in its lifted team color, sized by its share of the points scored (50/50 before tipoff), and meets the other at a seam tagged "+margin" (or "Even") in the leader's color. It carries an accessible label stating the lead and score.
- **Motion:** on entrance, both fills surge in from the edges and collide at the seam (900ms), then the tag appears. Live score changes slide the seam. None of this runs under reduced motion.

### Status Badge
- Label-size, 600 weight. Live shows a 7px On-Air Red dot with On-Air Red Ink text; Scheduled is Broadcast Muted; Final is Broadcast Secondary.

## Do's and Don'ts

### Do:
- **Do** use tabular figures for every score, clock and stat.
- **Do** separate layers with tone steps and 1px hairlines.
- **Do** keep corners at 2px.
- **Do** reserve signal colors for state: blue for action, red for live, amber for the clock and bonus, green for on court.
- **Do** take team colors from game data.
- **Do** keep touch targets at 44px or larger on phones and courtside screens.
- **Do** give every scroll-driven chapter a static fallback under `prefers-reduced-motion`.
- **Do** show the ISO crest unaltered.

### Don't:
- **Don't** add drop shadows or glows to lift surfaces.
- **Don't** use pure black (#000) or pure white page backgrounds.
- **Don't** use rounded, soft cards beyond 3px.
- **Don't** use a signal color as decoration.
- **Don't** mix the operate type pair (Schibsted Grotesk and JetBrains Mono) with the story pair (Big Shoulders Display and Atkinson Hyperlegible) on one surface.
- **Don't** recolor, crop or restyle the ISO crest.
