# DESIGN.md: 2048 Forge & Slate Design System

> **Design Read:** Reading this as a single-screen mobile puzzle-roguelike and 1v1 arena PWA for everyday and strategy players, in an enameled tabletop-forge visual language, dial **ENERGY 2 / RHYTHM 2 / MOTION 2**.

## 1. Identity & Creative Thesis

2048 combines four modes (Classic, Daily, Quest Roguelike, 1v1 Battle) with 8-bit chiptune audio and Neon cloud progression. Rather than copying generic SaaS cards or dark-purple neon tropes, the visual language treats every piece on screen as **physical tabletop forge hardware**: warm vellum or obsidian basalt surfaces, stamped enamel number tiles, chiseled 2px bottom-bevel keycaps, and crisp geometric SVG crests for every Boss, Relic, and Shrine Upgrade.

- **Brand Test (R-20):** Swap out the "2048" mark and the chiseled 4x4 board tray, ember-vermilion boss bar, brass shard counters, and custom geometric forge crests still read unmistakably as this specific tabletop roguelike game.
- **No Product Cloning (R-30):** Inspired by enameled board-game tiles and tactile mechanical switches, not Linear, Stripe, Vercel, or Notion.

## 2. Liveliness Dials & Levers

- **ENERGY 2 (Balanced Tactile):** High contrast on active game elements (tiles, Boss HP, primary CTAs) framed by calm stone/vellum chrome so eyes stay locked on the 4x4 grid.
- **RHYTHM 2 (Structured Hierarchy):** Compact 2-row utility header, full-width tactical Boss/Rival strip when in combat, dominant square board focal point, and physical 3-keycap power-up dock below. Camp and Lobby screens use flat hairline dividers instead of nested cards.
- **MOTION 2 (Impact-Choreographed):** Motion triggers strictly on user actions (135ms GPU tile glides, merge collision pop, Boss hit recoil, energy beams). Zero idle floating, zero infinite pulsing loops (R-19). All motion honors `prefers-reduced-motion: reduce`.

### Identity Motif
1. **Chiseled 2px Bottom Bevel:** Tiles, primary buttons, and Undo/Swap/Hammer keycaps sit on a crisp `2px` darker bottom edge (`box-shadow: 0 2px 0`) that depresses `1px` on press.
2. **Engraved Corner Ticks:** Subtle recessed corner brackets on the 4x4 board tray and Relic Draft cards anchor the dungeon-forge aesthetic without background grids or neon outlines.
3. **Zero OS Emojis in UI:** Every Boss, Relic, Shrine Upgrade, and hazard uses a bespoke 20x20 inline SVG crest from `src/icons.js`.

## 3. Color System (3 Core Tones + 1 Deliberate Accent)

All foreground/background pairs meet or exceed **WCAG AA** (`>= 4.5:1` body text, `>= 3:1` large display numerals).

### Light Theme: Vellum & Iron (`data-theme="light"`)
| Token | Hex | Role & Written Reason (R-31) |
|---|---|---|
| `--bg-page` | `#F2EDE2` | Warm sunlit vellum canvas that reduces glare during long puzzle runs. |
| `--bg-surface` | `#E6DFD0` | Carved stone chrome for tabs, score trays, and Boss HUD strip. |
| `--bg-surface-elevated` | `#FAF7F0` | Pressed ivory face for active tabs, keycaps, and modal sheets. |
| `--bg-board` | `#CEC4B0` | Recessed bronze-stone tray that frames tiles cleanly without borders. |
| `--bg-well` | `#C1B6A1` | Sunken empty grid slots giving spatial depth to the 4x4 grid. |
| `--ink-primary` | `#1D1A17` | Deep forged soot ink (`14.7:1` on page) for crisp numerals and labels. |
| `--ink-secondary` | `#554D44` | Warm iron grey (`7.1:1` on page) for supporting rules and hints. |
| `--ink-muted` | `#635A50` | Secondary metadata (`5.2:1` on surface, AA compliant). |
| `--accent-ember` | `#B83D1B` | **Single deliberate accent** (`5.6:1` with ivory text): primary CTA, Boss HP drain, crit flash. |
| `--accent-brass` | `#8F610E` | Forged brass (`5.0:1` text; `#B58322` fill) strictly for Shards, Relics, and 2048 milestones. |
| `--semantic-frost` | `#146682` | Strictly semantic for Boss/Battle Freeze hazards and ice-melt feedback. |
| `--semantic-jade` | `#226E47` | Strictly semantic for Cloud Synced dot, Daily Cleared marker, and Block shields. |

### Dark Theme: Obsidian Forge (`data-theme="dark"`)
| Token | Hex | Role & Written Reason (R-31) |
|---|---|---|
| `--bg-page` | `#141311` | Warm obsidian slate (zero blue/purple cast) for comfortable night play. |
| `--bg-surface` | `#1E1C19` | Basalt panel surface for HUD strips and tab wells. |
| `--bg-surface-elevated` | `#272420` | Raised forged iron face for keycaps, active tabs, and sheets. |
| `--bg-board` | `#191714` | Deep recessed forge tray separating tile colors cleanly. |
| `--bg-well` | `#25221E` | Sunken tile sockets inside the dark tray. |
| `--ink-primary` | `#F2ECE1` | Warm bone parchment (`15.8:1` on page) avoiding harsh pure-white halation. |
| `--ink-secondary` | `#B4AA9C` | Brushed pewter (`7.3:1` on surface) for descriptions. |
| `--ink-muted` | `#93897C` | Quiet metadata (`4.9:1` on surface, AA compliant). |
| `--accent-ember` | `#E05D34` | **Single deliberate accent** (`5.7:1` with obsidian ink): primary CTA and Boss combat focus. |
| `--accent-brass` | `#DFAA3B` | Tarnished gold (`8.9:1` on surface) for Shards, Relics, and 2048 gold sheen. |
| `--semantic-frost` | `#54BCE0` | High-legibility frost teal for Frozen tile overlays in dark mode. |
| `--semantic-jade` | `#4EB87A` | Crisp emerald-jade for synced status and shield blocks. |

## 4. Typography (R-06 Non-Default Pairing)

- **Display & Ceramic Tile Numerals:** `Bricolage Grotesque` (weights 700, 800) — chosen for its expressive, chunky ink-trap proportions that feel like stamped tabletop pieces rather than generic geometric SaaS sans.
- **Interface & Rules Copy:** `IBM Plex Sans` (weights 500, 600, 700) — engineered humanist legibility at compact mobile sizes (`12px` to `15px`).
- **Tabular Counters & Codes:** `Chivo Mono` (weights 600, 700) — crisp fixed-width numerals for Boss HP, Damage, Score, Timers, and Sync Codes, replacing AI-default `JetBrains Mono`.

## 5. Geometry, Elevation & Dose Caps

- **Radius Scale (R-11):**
  - `--radius-sm: 6px` — status tags, floor stamps, relic chips, intent badges (replaces `999px` pill soup).
  - `--radius-md: 10px` — tiles, buttons, inputs, power-up keycaps, Shrine rows.
  - `--radius-lg: 14px` — 4x4 board tray, lobby sheet, modal dialogs.
- **Elevation (R-12):** Shadows mark physical pressable hardware (`--shadow-key`, `--shadow-tile`) and recessed wells (`--shadow-tray`, `--shadow-well`). Static informational containers stay flat with `1px solid var(--border-subtle)`.
- **Blur Dose Cap (R-10):** `backdrop-filter` is used strictly on transient full-screen backdrops (`.modal-backdrop` and `.board-overlay`), never on persistent chrome.
- **Glow Dose Cap (R-13):** Zero idle glow; brief rim highlight fires only on high-tier merge collision (`>= 128`) or critical Boss hit.
- **Mobile Lock (R-03, R-39):** All inputs stay `16px` to prevent iOS Safari auto-zoom; active gameplay fits strictly inside `390x664` with zero overflow; icon controls expand touch targets cleanly.
