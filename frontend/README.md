# PR Pulse Dashboard

Vite + React + TypeScript + Tailwind, built to match the PR Pulse dashboard mockup design system.

## Setup

```bash
npm install
npm run dev
```

Then open the printed local URL (usually http://localhost:5173).

## Structure

```
src/
  components/layout/
    Sidebar.tsx      # left nav — matches mockup exactly, active-route highlighting via NavLink
    TopNav.tsx        # top search bar + sync status + avatar
    AppLayout.tsx      # wraps Sidebar + TopNav + <Outlet /> for routed pages
  pages/
    Dashboard.tsx     # home page: summary cards, Signal Feed, Opportunity Workspace (done)
    Projects.tsx       # placeholder — send section code to fill in
    CreativeLab.tsx    # placeholder
    Saved.tsx          # placeholder
    FeedsSources.tsx   # placeholder
    Settings.tsx       # placeholder
    HelpSupport.tsx    # placeholder
  data/
    mockData.ts       # sample signals + summary stats used on Dashboard
tailwind.config.js    # design tokens (colors, spacing, type scale) lifted 1:1 from the mockup HTML
```

## Design tokens

All colors, spacing, radius and font-size scales in `tailwind.config.js` are taken directly from
the mockup's inline Tailwind config, so classes like `bg-signal-blue-tint`, `text-slate`,
`font-section-header`, etc. work exactly as in the original HTML.

Icons use the **Material Symbols Outlined** font (loaded in `index.html`), matching the mockup —
not `lucide-react`, even though it's included as a dependency in case a later section needs it.

## Next steps

Send the next section's code (Saved, Creative Lab, Projects, Feeds & Sources, Settings, Help) one at a
time and each will be converted into its matching page component, replacing the placeholder.
