# Eos Sales Studio: Module 1

The in-store sales studio for Eudaemon Clothing. A stylist and a customer use it together on an iPad to build a made-to-measure shirt, jacket or trouser. They choose the garment, style, fabric, colour, collar, sleeves, details and fit, then review the catalogue-style drawings and spec, take measurements, and place the order.

This is **front end only**. Inventory, orders and the current draft are mock data kept in the browser (localStorage). No server or Firebase connection is needed yet.

![Measurements](screenshots/measure-features.png)

## Run it

You need Node.js 18 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints. To use it on an iPad on the same Wi-Fi, open the "Network" address, for example `http://192.168.1.20:5173`.

Other commands:

```bash
npm test
```

```bash
npm run build
```

The build goes into `dist/`. For a build that works from any folder or sub-path, run `npx vite build --base=./`.

## Using it in the store

- **Customer view by default.** Stock and Orders sit behind the **Staff** button in the top left.
- **New customer** (top right) clears the draft. Tap it twice to confirm.
- On iPad **landscape**, a large product preview sits beside the steps. In **portrait**, a slim bar at the top shows the piece, fabric and price, and the drawings appear on the Review step.
- The draft survives a refresh. Stock updates live across tabs on the same device.

### Measurements step

- Tap a line on the body figure to jump to that measurement and see how to place the tape.
- Each measurement has a Snug / Usual / Easy feel.
- The difference from the chosen standard size is shown; differences of 4 cm or more are highlighted.
- Body-shape pickers for shoulders, stance, stomach and seat.
- Front and side photos, shrunk before they are saved.
- "Measured by" is remembered on the device.
- Returning customers: find them by phone, then copy measurements from any past order.
- Customer sign-off: once every field is filled, the customer checks the table and signs. Changing any value clears the signature.

## Data and the future back end

| What | Where it lives now (localStorage key) |
|---|---|
| Current draft | `eos-draft` |
| Fabric and button stock | `eos-inventory` |
| Orders | `eos-orders` |
| Stylist name | `eos-stylist` |

The store logic in `src/store/` is the single place to swap for Firebase later.

**Keys and secrets never go in code.** Put Firebase settings in a local `.env` file as `VITE_FIREBASE_*` variables. `.env` is git-ignored; commit only a `.env.example` with empty values.

### Demo users (planned for the Firebase step)

There will be one admin and one sales demo user. Their login details are shared privately and are **not** stored in this repository.

## Project layout

```
src/
  App.tsx            header, step bar, preview, layout
  steps/             one file per step group (MeasureStep, OrderSteps, ...)
  components/        BodyDiagram, TechSheet (drawings + spec), shared UI
  preview/           Flats.tsx (SVG technical drawings), fabric textures
  data/catalogue.ts  the 10 styles, codes and options
  logic/             pricing, stock and rule checks (unit-tested)
  store/             Zustand stores: draft (studio), inventory, orders
  i18n/en.ts         all customer-facing text
public/styles/       product photos
screenshots/         reference screenshots
```

Stack: React 18, Vite 5, TypeScript (strict), Tailwind CSS, Framer Motion, Zustand, Vitest.
