# DESIGN.md — Farm AI Design System Specification
> **Repository:** AI Farm Intelligence System (`ai-farming-assistant-v4`)  
> **Status:** Canonical Design System Standard  
> **Target Audience:** Indian Farmers & Extension Workers (Desktop + Low-End Mobile Browsers)

---

## 1. Design Philosophy & Principles

1. **Utility-First & High Legibility**: Clear, high-contrast visual hierarchy (WCAG 2.1 AA compliant). Crucial agronomic data (weather alerts, soil deficiency, pesticide dosages) must be legible in bright outdoor sunlight on entry-level mobile screens.
2. **Zero "AI Slop"**: No generic purple/cyan gradient overlays, floating animated mesh blobs, or arbitrary rounded corners. All geometry is bound to a strict 4-tier radius system and 8px spatial grid.
3. **Harmonious Agricultural Emerald Palette**: Grounded in natural emerald and foliage greens (`#059669`, `#10b981`), backed by warm, calming slate neutrals (`#f8fafc`, `#0f172a`).
4. **Clean Iconography**: 100% `lucide-react` vector icons. Zero raw Unicode emojis (`🌾`, `🚜`, `🌧️`, `💬`, `⚡`, etc.) in buttons, navigation, table headers, or alerts. Emojis cause inconsistent platform rendering across Android/iOS/Windows.

---

## 2. Design Tokens Reference

### 2.1 Semantic Color Tokens (14 Standard Tokens)

```css
:root {
  /* Surface Tokens */
  --color-bg-canvas: #f8fafc;        /* Slate-50: Main app background */
  --color-bg-surface: #ffffff;       /* Pure white: Cards, modals, sheets */
  --color-bg-subtle: #f1f5f9;        /* Slate-100: Table headers, hover states, muted chips */
  --color-bg-muted: #e2e8f0;         /* Slate-200: Dividers, disabled backgrounds */

  /* Primary Agricultural Emerald Tokens */
  --color-primary-50: #ecfdf5;       /* Mint tint: Light badges, active nav background */
  --color-primary-100: #d1fae5;      /* Mint light: Border highlights, chip hover */
  --color-primary-500: #10b981;      /* Emerald vibrant: Success indicators, progress bars */
  --color-primary-600: #059669;      /* Emerald primary: Buttons, key actions, brand marks */
  --color-primary-700: #047857;      /* Emerald dark: Button active/hover state */

  /* Text & Typography Tokens */
  --color-text-primary: #0f172a;     /* Slate-900: High-contrast headings and body text */
  --color-text-secondary: #475569;   /* Slate-600: Subtitles, helper text, table content */
  --color-text-muted: #94a3b8;       /* Slate-400: Placeholders, timestamps, captions */

  /* Border & Stroke Tokens */
  --color-border-subtle: #e2e8f0;    /* Slate-200: Card borders, table dividers */
  --color-border-strong: #cbd5e1;    /* Slate-300: Input borders, active element borders */

  /* Semantic Feedback Tokens */
  --color-success-bg: #ecfdf5;
  --color-success-text: #065f46;
  --color-success-border: #a7f3d0;

  --color-warning-bg: #fffbeb;
  --color-warning-text: #92400e;
  --color-warning-border: #fde68a;

  --color-danger-bg: #fef2f2;
  --color-danger-text: #991b1b;
  --color-danger-border: #fecaca;

  --color-info-bg: #eff6ff;
  --color-info-text: #1e40af;
  --color-info-border: #bfdbfe;
}
```

---

### 2.2 Geometry & Border-Radius Tokens (4 Strict Tokens)

Every interactive or container element MUST bind to one of these 4 tokens:

| Token | Computed Value | Intended Usage |
| :--- | :--- | :--- |
| `--radius-sm` | `4px` | Small status badges, inline tags, small chips |
| `--radius-md` | `8px` | Buttons, text inputs, selects, dropdown menus, table rows |
| `--radius-lg` | `14px` | Content cards, dialogs, modals, floating action bars |
| `--radius-full` | `9999px` | Circular avatar holders, indicator dots, pill buttons |

---

### 2.3 Control Height Tokens (3 Strict Tokens)

| Token | Value | Primary Usage |
| :--- | :--- | :--- |
| `--control-h-sm` | `32px` | Compact table action buttons, inline filter chips |
| `--control-h-md` | `40px` | Standard inputs, standard action buttons, selects |
| `--control-h-lg` | `48px` | Touch-optimized mobile buttons, primary wizard CTAs |

---

### 2.4 Spatial Grid (8px Base System)

```css
:root {
  --space-1: 4px;   /* Micro spacing: icon-text gap */
  --space-2: 8px;   /* Standard compact padding */
  --space-3: 12px;  /* Intermediate padding */
  --space-4: 16px;  /* Standard container / card inner padding */
  --space-6: 24px;  /* Section spacing */
  --space-8: 32px;  /* Major block separation */
  --space-12: 48px; /* Page header / hero separation */
}
```

---

### 2.5 Typography Hierarchy

```css
:root {
  --font-sans: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  --text-xs: 0.75rem;     /* 12px */
  --text-sm: 0.875rem;    /* 14px */
  --text-base: 1rem;      /* 16px */
  --text-lg: 1.125rem;    /* 18px */
  --text-xl: 1.25rem;     /* 20px */
  --text-2xl: 1.5rem;     /* 24px */
  --text-3xl: 1.875rem;   /* 30px */

  --font-normal: 400;
  --font-medium: 500;
  --font-semibold: 600;
  --font-bold: 700;
}
```

---

## 3. Component Architecture Guidelines

### Buttons (`.btn`)
- Height bound strictly to `--control-h-sm` (`32px`), `--control-h-md` (`40px`), or `--control-h-lg` (`48px`).
- Radius is strictly `--radius-md` (`8px`) or `--radius-full` (`9999px` for pill icons).
- Interactive states:
  - `:hover`: background shifts to darker tier (`--color-primary-700`).
  - `:focus-visible`: clear 2px outline with 2px offset (`outline: 2px solid var(--color-primary-600); outline-offset: 2px;`).
  - `:disabled`: opacity `0.6`, cursor `not-allowed`.
  - Loading states must display localized descriptive progress text (e.g. `"Deleting..."` / `"हटाया जा रहा है..."`), never raw generic dots.

### Inputs & Selects (`.input`, `.select`)
- Height strictly `--control-h-md` (`40px`).
- Border: `1px solid var(--color-border-strong)`.
- Radius: `--radius-md` (`8px`).
- Background: `var(--color-bg-surface)`.
- Focus ring: Emerald `#059669` box-shadow and border color.

### Cards (`.card`)
- Background: `var(--color-bg-surface)`.
- Border: `1px solid var(--color-border-subtle)`.
- Radius: `--radius-lg` (`14px`).
- Padding: `--space-4` (`16px`) to `--space-6` (`24px`).
- Shadow: `0 1px 3px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.03)`.

### Badges (`.badge`)
- Height: `24px` to `28px`.
- Radius: `--radius-sm` (`4px`) or `--radius-full` (`9999px`).
- Variants: `default`, `success`, `warning`, `danger`, `info`.

### Modals & Dialogs (`.modal`)
- Overlay: `rgba(15, 23, 42, 0.5)` with `backdrop-filter: blur(4px)`.
- Card Radius: `--radius-lg` (`14px`).
- Max width: `540px` on desktop, `100%` on mobile with `16px` margin.

---

## 4. Mobile Responsiveness Standards (375px Viewport)

- **Touch Target Rule**: All touchable elements (buttons, inputs, farm select triggers, nav items) must have a minimum tap area of $44 \times 44$ pixels.
- **Header Layout**: On screens $< 768$px, the top navigation collapses the farm dropdown and language toggle into responsive chips or a clean action row, preventing `scrollWidth > innerWidth`.
- **Data Tables**: Wide tables (e.g. Mandi market prices) must either enable horizontal scroll with sticky primary column or refactor into stacked card layouts on viewports $< 640$px.
- **Bottom Navigation**: Sticky bottom navigation bar for mobile farmers (`--control-h-lg` icons + localized labels).
