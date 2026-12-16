# Eos: Eudaemon studio and factory

The in-store sales studio for Eudaemon Clothing. A stylist and a customer use it together on an iPad to build a made-to-measure shirt, jacket or trouser. They choose the garment, style, fabric, colour, collar, sleeves, details and fit, then review the catalogue-style drawings and spec, take measurements, and place the order.

After the order, the same app runs the workshop: an admin panel, a founder dashboard, merchandising, a planning board, inventory with QR labels, and a scan-to-start, scan-to-end screen for each department (see **The factory system**). It runs on Firebase when configured, or as an offline demo in the browser.

![Studio](screenshots/white-05-collar.png)

![Planning board](screenshots/ops-planning.png)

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
- **Sign in first.** Staff sign in with their username and password. The offline demo stays signed in for 12 hours, Firebase until sign-out; **Sign out** is in the menu (top left).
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

## The factory system

After the studio takes an order, the rest of Eudaemon works on it in the same app. Each person signs in and sees only their part.

| Who (role) | Sees | Does |
|---|---|---|
| Admin | Everything | Adds sign-in accounts and floor workers, prints badges, sets lines and standard minutes |
| Founder | Dashboard, orders, planning, production, inventory, costing, pay, studio | Watches the business and the margin on every order; can talk to customers |
| Sales | My dashboard, studio, messages | Takes orders; sees their sales, where their customers' garments are, and fabrics running out |
| Merchandising | Orders, dashboard | Tracks every order and its critical path, sends WhatsApp/SMS updates (logged), moves promised dates, marks handed over |
| Planning | Planning board, orders, production | Loads orders onto sewing lines (drag, or **Plan waiting**), edits capacity and standard minutes |
| Inventory (stores) | Inventory, orders | The full store. **Dashboard:** stock value, ABC classes, stock age, reorder suggestions, what is due in. **Stock:** free, set aside, on order, average cost, value, fabric rolls by shade, and where each item is kept. **Locations:** every rack, shelf, box and cabinet in the store, with its own code (L-F1) and a QR label to stick on it; a store map by zone shows what is kept where, scanning a location label shows its contents, items (and their fabric rolls) are moved from place to place with the move written in the ledger, and the pick list tells stores where to go. **Purchase orders:** to suppliers, made from the reorder suggestions, sent on WhatsApp, printed. **Incoming goods:** goods received notes against an order, each fabric roll with length, shade, width and 4-point score; failed rolls rejected; average cost updated; roll labels printed. **Issue and returns** (with who took it). **Stock count** with corrections. **Suppliers**, and the **ledger** of every movement (CSV export) |
| Maintenance | Maintenance, messages | **Adds machines** (name, department, place, make, serial, service interval) and **prints their QR stickers**; sees every machine running or stopped, fixes breakdowns reported from the floor, logs services, takes machines off the floor, tracks time lost. A sample sticker sheet is in `screenshots/machine-stickers.pdf` |
| Pattern, Cutting, Sewing, Finishing, Quality check | Their department | Each worker scans their **badge** and gets their own dashboard: pieces and hours today, efficiency this week, the job they are on. Scan the job card to **start**, scan again to **end**. Big buttons: **machine problem** (or scan the machine's QR), **need a needle**, **thread or supplies**, **apply for leave**, **complaint**. They see the answer on the same screen. QC passes or sends back with a reason |

**Fittings and alterations (made-to-measure).** On every order, and under **Orders > Fittings**:
- **Book** a trial fitting (before the garment is finished), a final fitting, or an alteration after delivery. WhatsApp sends the customer a reminder.
- **Record** the fitting: approved, or the changes area by area, for example *Waist: take in 1.5 cm*, *Sleeve length: shorten 1 cm*, with notes and photos. Choose the department that does it (usually sewing).
- The garment goes back there with an **alteration ticket** (A5, with the job QR). The tailor sees the list of changes on their screen, and it goes through finishing and QC again. QC passing clears it.
- The **Fittings board** shows today's fittings, what's coming up (tomorrow, week or month) with the style photo, anything not recorded, and the share of fittings that needed alterations. Sales has today's fittings on their dashboard.

**Costing per order.** The admin and the founder have a **Costing** screen, and a cost box on every order:
- **Standard cost** (the budget) is worked out when the order is made: the pick list from the tech pack's BOM at each item's cost price, plus each department's standard minutes x its rate per minute, plus overhead as a % of labour.
- **Actual cost** builds up as the garment moves: the material really handed over (and returned) at the cost on the day, and the minutes really scanned by each worker at the same rates.
- The screen shows margin on finished orders against the target, revenue, actual cost, budgeted margin, a margin-by-garment chart, where the money goes (material, labour, overhead), and every order with its difference from budget. An order more than 10% over its budget is flagged red.
- Each order opens a **cost sheet** line by line (standard, actual, difference), which can be printed.
- **Rates** (₹ a minute for each department, overhead %, target margin %, and the over-budget warning %) are set under Costing. Only the admin and the founder can change them. The starting rates in `src/ops/model.ts` (`DEFAULT_RATES`) are examples: put in your own from your books.

**Piece-rate pay.** The admin and the founder have a **Pay** screen, worked out from the same scans that time the work:
- **Rate card:** ₹ a piece for each garment and department. Leave a box empty and it uses the standard minutes x the costing rate, so pay and costing agree.
- **What pays:** each garment pays once per department. Quality check is paid for every check, pass or fail. A **repair after QC sends a piece back is not paid** (the first piece was), unless you tick *Pay repairs after QC*. Doing a step again after a **fitting asks for changes** pays the alteration share (50% to start with), and so does a later department going over a repaired piece again.
- **Minimum:** every day a worker scanned counts as a day worked, and the week pays at least the daily minimum for those days (₹650 to start with: set your state's minimum wage). The difference shows as a **top-up**.
- **Pay sheet** for the week (Monday to Sunday): pieces, repairs not paid, time, earned, days, minimum, top-up and pay for each person, a chart, a **pay slip** for each person (printed with signature lines), and **Export CSV** for the accounts.
- **Approve this week** (from the Monday after): the week is saved and locked; nobody can change it, and the database rules refuse a second write. If scans for that week change later, the screen shows the difference to pay the next week.
- On the floor, each worker sees **Earned this week** on their own screen when they scan their badge.

**Models (machine learning).** Admin, founder and planning have a **Models** screen (details and scores in `ml/README.md`):
- **Step time** learns from every scan how long each department really takes against standard minutes, by garment and by worker. **Train now on this computer** trains it on the CPU of the computer that presses the button, tests several versions on orders held back, keeps the best, and shares it with every device.
- **Late risk:** each open order's chance of missing its promise (400 simulated runs of the plan), shown on the plan board's order panel and hover card.
- **Worker pace:** faster or slower than average for the same work, to balance lines.
- **Line bad-day risk:** the chance each sewing line finishes more than 5 points under target tomorrow, from a model trained on public factory data.
- **Customer chat:** the merchandiser starts a link for an order and sends it on WhatsApp. The customer sees the order's progress and asks in English or Hinglish; the chat model works out the question and the reply comes from the order's own data. Anything that needs a person (rush, changes, cancelling, complaints, unclear questions) is flagged at the top of Orders; the merchandiser replies from the order with a drafted answer. There is also a helper to draft replies to messages pasted from WhatsApp.

**FastReact view.** **Open FastReact view** on Planning shows the planning board alone, full screen, with the pre-production plan one tab away. Esc closes it. It has FastReact's **menu bar** (File, Edit, View, Plan, What-if, Reports, Help) and **icon toolbar**:
- close and print;
- undo and redo (Ctrl+Z, Ctrl+Y);
- zoom out and in (− and +), back and forward a week, today, and go to a date;
- find (Ctrl+F);
- the traffic light (material view), status colours, colour by garment or customer;
- a load graph per line, and the order panel;
- lock the plan (a red *read only* banner shows), and plan the waiting orders;
- **check a delivery date:** the earliest a new shirt, trouser or jacket could be ready on each line, and whether the customer's date can be met;
- **what-if:** copy the plan and try changes (move orders, operators and overtime per line, test orders for a new quote or a rush), **compare** with the live plan (late orders, load, capacity, each order's ready date), then **release** it or **discard** it. Nothing changes the live plan until release;
- **daily production report** by customer (Reports menu), printable.

**Late reason codes.** On the pre-production plan, every late step (overdue, or done late) asks *Why late?*. The planner, merchandiser, founder or admin picks a reason code; Eos suggests one from its own records (material missing, a QC fail, a fitting with changes, a machine stopped). *Late events* shows only the steps that need a reason. **Why orders are late**, under the plan, adds the reasons up by days lost, biggest cause first, so the cause that costs the most gets fixed first. The reason also shows on the order's steps. The list of codes is under Calendar and lines.

Under the board, a **grand total** row shows each week's hours loaded and the hours spare (+) or short (−). Overtime per line is set under Calendar and lines. The hover card on a strip shows the style photo.

**Messages and tasks.** A **Messages** button at the top right of every screen opens a side panel, with unread and urgent items first and a reply box. The full Messages screen has the rest. People write to a team or a person, as the rules allow (for example, merchandising can write to the founder and mark it **urgent**: it shows in red at the top of the founder's dashboard until it is read). The founder, admin, merchandising and planning can also give **tasks** with a due date; the receiver marks them done. **Floor requests** go to the team the routing rules name: machine problems to maintenance, needles and supplies to inventory, leave and complaints to the admin. The admin can change this under **People and rules**, which also shows who can message whom and what each role can open.

**Dashboards** use one colour per department everywhere (pattern blue, cutting orange, sewing teal, finishing yellow, QC pink, ready green). They have a sales trend line against the 30 days before, a donut of sales by garment, orders per day, garments per department, and trend arrows against last month. Cards rise in, bars grow and numbers count up (GSAP); nothing moves for people who turn on reduced motion.

How an order moves:

1. The studio confirms an order. Fabric and buttons are set aside **in a database transaction**, so two iPads can never sell the same last metre.
2. The order gets a **job card** (Orders > Job card, A5) with a QR. It travels with the garment.
3. Its materials **blink in Inventory** until stores hands them over. Scanning a box QR goes straight to the hand-over. Stock goes down and the record keeps **who took it**.
4. Each department scans the card at start and end. The minutes go to that worker, and the job moves on: pattern, cutting, sewing, finishing, QC, ready.
5. Merchandising tells the customer and marks it handed over.

The **planning** screen follows FastReact (FastReactPlan by Coats Digital), checked against FastReact's own screenshots and product video (see `docs/apparel-erp-research.md`):
- **Plan board:** a yellow **holding line** for orders not yet placed, one row per sewing line, a yellow subtotal row, strips labelled `0012::NAV::1`, an order panel under the board, a material view, and one row per sewing line on a date scale that can zoom from weeks to hours. Weekly offs and holidays are shaded and skipped, a red line marks now, and a ▼ marks each promised date. Each order is a strip whose length is its standard minutes divided by the line's capacity at that line's efficiency for the garment (for example, Line A: shirts 80%, jackets 60%).
- **Strip colours** follow FastReact's board: grey is on time, pale blue is up to 5 days late, blue is more than 5 days late, yellow means material (a pre-production event) is late, and a red border means rework. Strips can also be coloured by garment or by customer.
- **Learning curve:** the first garment after a line changes garment type runs at a lower efficiency (85% by default), and its order number turns red. Right-click a strip (or press and hold on the iPad) to switch the start-up curve on or off, move the order to another line or to the front, or take it off the plan.
- **Material light** on every strip: green when issued, amber when in stock but not issued, red when missing.
- **Order book** of orders not yet planned, **Plan waiting** to load them automatically, the line load per day, and a hover card with start and finish times.
- **Critical path board:** every open order's steps (fabric, pattern, cut, sewn, finished, QC, delivered) planned back from the promised date. Days in hand to the next step are shown, and the most urgent order comes first.
- **Calendar and lines:** shift 9:30 to 6:30 with a 30-minute lunch (8 h 30 min a person), weekly off (Sunday), holidays, the learning-curve %, each line's people and efficiency by garment, and standard minutes. Planning and the admin can change these; the plan moves at once.

The **dashboard** shows sales, balance to collect, late orders, on-time %, orders per day, garments per department, low stock, and a **chart for each person**: pieces, hours and efficiency (standard minutes earned divided by minutes worked).

The starting values (standard minutes, line capacity, efficiencies) are in `src/ops/seed.ts` and can be changed in the app under Planning > Lines and minutes. Check them against your own floor.

## Data: Firebase or offline demo

With `VITE_FIREBASE_*` set, Eos uses **Firebase Realtime Database** and **Firebase Authentication**. Every iPad sees changes live. Without them, it runs as an **offline demo** in the browser, with sample orders, stock and the demo accounts below. The artifact link is this demo.

**Keys and secrets never go in code.** Put Firebase settings in a local `.env` or in Vercel's environment variables (see `.env.example`). `.env` is git-ignored.

### Turning on Firebase (one time)

1. Firebase console > **Authentication** > Sign-in method: enable **Email/Password**. Staff never use an email; Eos turns a username into a private address (`username@staff.eudaemon-eos.app`) that is never mailed.
2. Authentication > Settings > **Authorized domains**: add your Vercel domain (for example `eus-eight.vercel.app`).
3. **Realtime Database** > Rules: paste `database.rules.json` and publish (or run `firebase deploy --only database`). The rules let only active staff read, only the admin add accounts, only planning change the plan, only stores create stock items, and they keep stock from going below zero. Job and stock histories can be added to but never edited.
4. Vercel > Settings > **Environment Variables**: add each `VITE_FIREBASE_*` value from the Firebase web-app config, then redeploy.
5. Open the app. A new database asks you to **create the admin**: choose the username (`admin`) and a password of at least 6 characters. It also writes the starting stock (every catalogue colour as a fabric roll, all trims), lines, standard minutes and floor workers. Do this straight away: the first person to open a new database becomes the admin.
6. Signed in as admin, go to **People** and add an account for each department and each person who signs in.

Turning an account off signs it out on every device at once. To reset a password, use Firebase console > Authentication.

| Path | What |
|---|---|
| `users/{uid}` | Sign-in accounts and their role |
| `orders/{id}`, `customers/{id}` | Orders (with `updates` sent to the customer) and customers |
| `jobs/{id}` | One per garment: stage, who is working on it, minutes per department |
| `jobEvents/{job}/{id}` | Every start, end, pass, fail, hand-over (append only) |
| `picks/{job}/{code}` | What each order needs from stores, and who took it |
| `stock/items/{code}`, `stock/moves/{id}` | Stock with cost and selling price; every movement (append only) |
| `workers/{id}` | People on the floor (badge QR) |
| `machines/{id}`, `machineLog/{id}` | Machines (QR sticker), running or stopped, service dates and history |
| `requests/{id}` | Floor requests: machine, needle, supplies, leave, complaint |
| `threads/{id}`, `threadMsgs/{id}`, `reads/{uid}` | Messages and tasks, and what each person has read (private to them) |
| `settings/routing` | Which team handles each kind of request |
| `planning/lines`, `planning/sam`, `planning/assign` | Lines, standard minutes, the plan |

### Offline demo accounts

| Username | Role |
|---|---|
| `admin` | Admin |
| `manik` | Founder |
| `sales`, `merch`, `planning`, `stores`, `maintenance` | Studio, merchandising, planning, inventory, maintenance |
| `pattern`, `cutting`, `sewing`, `finishing`, `qc` | Departments |

The passwords are shared privately and are **not** in this repository. `src/ops/seed.ts` keeps only SHA-256 fingerprints of them. **People > Reset demo data** starts the demo again.

### Tests

`npm test` runs the unit tests (pricing, compatibility, tech pack, order flow, scanning, stock, planning, sign-in). The Firebase code and the rules were also tested against the Firebase emulators (`firebase.json`): first-time setup, accounts per role, rule refusals, three devices updating live, and turning an account off.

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
