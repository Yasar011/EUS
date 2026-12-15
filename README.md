# Eos Sales Studio: Module 1

The in-store sales studio for Eudaemon Clothing. A stylist and a customer use it together on an iPad to build a made-to-measure shirt, jacket or trouser. They choose the garment, style, fabric, colour, collar, sleeves, details and fit, then review the catalogue-style drawings and spec, take measurements, and place the order.

This is **front end only**. Inventory, orders and the current draft are mock data kept in the browser (localStorage). No server or Firebase connection is needed yet.

![Studio](screenshots/white-05-collar.png)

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

- **Brand film.** The Eudaemon film (`public/intro/`) plays full screen when the app opens and after **5 seconds** untouched, on the sign-in screen and while signed in. It never covers a text field someone is typing in. One touch returns to exactly where the iPad was; nobody is signed out and nothing is lost. The timings are at the top of `src/IdleIntro.tsx`. To skip the film on a device (for testing), set localStorage `eos-no-intro` to `1`.
- **Sign in first.** Staff sign in with their username and password. The iPad stays signed in for 12 hours; **Sign out** is in the menu (top left).
- **Customer view by default.** Stock, Orders and Sign out sit behind the menu icon in the top left. Stock metres on the Colour step show only while that menu is open.
- **Option pictures.** Every collar, cuff, pocket, lapel, vent, waistband and hem choice shows a close-up drawing, in the customer's chosen cloth colour.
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

### Tech pack for production

After an order is placed, **Tech pack for production** (on the confirmation screen, and in Staff > Orders for every order) opens the order's tech pack as A4 landscape pages:

| Page | For | What it holds |
|---|---|---|
| Cover | Everyone | Order, style code, fit, fabric, customer, stylist, dates, revision, front and back drawings in the cloth colour |
| Measurement spec and pattern | Pattern | Each point of measure: body, base size, difference, customer's feel, ease, finished measurement, tolerance; base pattern; alterations from body shape and posture; stylist notes; photos |
| Fabric and cutting | Cutting | Fabric, composition, colour, consumption; cutting instructions for the cloth; pattern pieces and quantities; cutting ticket |
| Technical drawing and Construction | Sewing | Line drawings, every detail with how it is made, standard stitch and seam specs, monogram |
| Bill of materials | Stores | Fabric, interlining or canvas, lining, buttons (with spares), thread, labels, packaging, with stock on hand |
| Quality check and sign-off | QC | Checklist, sign-off per department, customer's measurement approval |

Pick a department at the top to see and print only its pages (the cover always comes with them). **Print** uses the browser's print, so it can be saved as PDF. A sample is in `screenshots/sample-techpack.pdf`. The rules (ease per fit, tolerances, materials, construction notes) are in `src/logic/techpack.ts` and are unit-tested.

## Data and the future back end

| What | Where it lives now (localStorage key) |
|---|---|
| Current draft | `eos-draft` |
| Fabric and button stock | `eos-inventory` |
| Orders | `eos-orders` |
| Stylist name | `eos-stylist` |

The store logic in `src/store/` is the single place to swap for Firebase later.

**Keys and secrets never go in code.** Put Firebase settings in a local `.env` file as `VITE_FIREBASE_*` variables. `.env` is git-ignored; commit only a `.env.example` with empty values.

### Sign-in (temporary)

One staff user for now: **Manik**. The password is shared privately and is **not** written in this repository: `src/auth.ts` keeps only a SHA-256 fingerprint of it.

This sign-in runs in the browser only. It keeps casual hands off the iPad but is not real security: it will be replaced by Firebase Authentication (one admin and one sales user). To add a user, add a line to `USERS` in `src/auth.ts` with the SHA-256 of `username:password` (username in lower case), for example:

```bash
printf '%s' 'name:password' | sha256sum
```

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
