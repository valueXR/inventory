---
name: "LedgerStock Design System"
description: "Minimalist, high-legibility SaaS design system for a Business Inventory Management System with restrained forest-teal accents, crisp white surfaces, and tabular financial data."
---

## Overview

LedgerStock is a production-grade business inventory and point-of-sale platform designed for clarity, speed, and financial accuracy. The interface adopts a **Minimalist Corporate SaaS** aesthetic: a cool, neutral light-gray canvas (`#F7FAF8`) paired with pure white elevated cards (`#FFFFFF`), dark charcoal typography (`#181C1C`), subtle hairline borders, and a restrained deep forest-teal primary accent (`#005C55`) reserved for primary actions and active navigation states.

Target users—Administrators, Inventory Managers, Sales Staff, and Viewers—rely on dense operational tables, real-time stock indicators, and rapid POS workflows. Every design decision prioritizes scannability, WCAG AA contrast, and zero decorative clutter.

## Colors

The palette anchors on a deep forest-teal primary (`#005C55`) that conveys financial trust and operational calm, paired with crisp neutral surfaces and semantic status colors reserved strictly for stock health, payment states, and validation feedback.

- **Primary:** Deep forest-teal (`#005C55`) for primary buttons, active sidebar indicators, and key focus rings.
- **Surfaces:** Cool off-white background (`#F7FAF8`) with pure white (`#FFFFFF`) cards and subtle container steps (`#F1F4F3`, `#EBEFED`).
- **Semantic Status:** Emerald green (`#15803D`) for healthy stock and completed sales; amber (`#B45309`) for low-stock warnings; crimson (`#BA1A1A`) for out-of-stock alerts and destructive actions.

```yaml
colors:
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  light:
    primary: "#005C55"
    on-primary: "#FFFFFF"
    primary-container: "#0F766E"
    on-primary-container: "#A3FAEF"
    secondary: "#466460"
    on-secondary: "#FFFFFF"
    secondary-container: "#C5E6E1"
    on-secondary-container: "#173532"
    tertiary: "#7F4025"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#9C573A"
    on-tertiary-container: "#FFE5DB"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F7FAF8"
    on-background: "#181C1C"
    surface: "#F7FAF8"
    surface-dim: "#D7DBD9"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F4F3"
    surface-container: "#EBEFED"
    surface-container-high: "#E5E9E7"
    surface-container-highest: "#E0E3E1"
    on-surface: "#181C1C"
    surface-variant: "#D9E5E2"
    on-surface-variant: "#3E4947"
    outline: "#6E7977"
    outline-variant: "#BDC9C6"
    inverse-surface: "#2D3130"
    inverse-on-surface: "#EEF1F0"
    inverse-primary: "#80D5CB"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#80D5CB"
    on-primary: "#003733"
    primary-container: "#0F766E"
    on-primary-container: "#A3FAEF"
    secondary: "#ACCDC8"
    on-secondary: "#173532"
    secondary-container: "#304E4B"
    on-secondary-container: "#C5E6E1"
    tertiary: "#FFB598"
    on-tertiary: "#552007"
    tertiary-container: "#9C573A"
    on-tertiary-container: "#FFE5DB"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#101414"
    on-background: "#E0E3E1"
    surface: "#101414"
    surface-dim: "#101414"
    surface-bright: "#363A39"
    surface-container-lowest: "#0B0F0E"
    surface-container-low: "#181C1C"
    surface-container: "#1C2020"
    surface-container-high: "#262B2A"
    surface-container-highest: "#313635"
    on-surface: "#E0E3E1"
    surface-variant: "#3E4947"
    on-surface-variant: "#BDC9C6"
    outline: "#889391"
    outline-variant: "#3E4947"
    inverse-surface: "#E0E3E1"
    inverse-on-surface: "#2D3130"
    inverse-primary: "#006A63"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

**Albert Sans** provides geometric clarity for page titles, KPI figures, and section headings. **Commissioner** delivers high x-height legibility for dense tables, form labels, and navigation items. **Source Code Pro** is used for SKUs, barcodes, receipt numbers, and purchase references. All financial figures and quantities use `tabular-nums`.

```yaml
typography:
  display-md:
    fontFamily: "Albert Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-md-mobile:
    fontFamily: "Albert Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Albert Sans"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Albert Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Albert Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The application uses a persistent `256px` left sidebar on desktop (`lg:` and above) that collapses into a slide-over drawer on tablet and mobile, paired with a fluid main content area (`max-w-7xl`) on a strict `4px` / `8px` spacing grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface contrast and crisp 1px hairline borders** (`border-light-outline-variant`) rather than heavy drop shadows. Primary cards sit on `surface-container-lowest` (`#FFFFFF`) over the `background` (`#F7FAF8`) canvas with a subtle `shadow-sm` and 1px border. Modals and dropdowns use slightly higher elevation and a clean scrim.

## Shapes

Corners are crisp and understated—soft enough to feel modern, structured enough for enterprise data tables.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 10px
  lg: 12px
  xl: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are fast, crisp, and strictly functional. Interactive controls respond within `100ms` to feel immediate during rapid POS and inventory entry. Nothing loops or animates purely for decoration.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, operational, and unambiguous. Copy prioritizes clarity over personality ("Record Sale", "Adjust Stock", "Low Stock Alert").
- **Capitalisation:** Sentence case for headings, form labels, and table headers; concise verb-noun labels for action buttons (`Add Product`, `Export CSV`, `Complete Sale`).
- **Numbers & Currency:** Default Nigerian Naira (`₦`) formatted with commas and two decimal places (`₦1,450,200.00`) in `tabular-nums`. Dates use `02 Dec 2026` format.
- **Empty & Error States:** Clearly state what is missing and provide a single primary action to resolve it.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
