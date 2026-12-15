# Apparel ERP and FastReact: research notes for Eos

December 2026. These notes cover what was read, what it showed, and what Eos now does because of it.

## What was looked at

| Source | What it gave |
|---|---|
| Coats Digital: [FastReactPlan product page](https://www.coatsdigital.com/en/manufacturer/fastreactplan/) | Feature list: drag-and-drop board, standard minutes, efficiency profiles, start-up/training curves, material (MRP) view, pre-production critical path with colour-coded late events and failure reasons, KPI dashboard |
| The same page: three **real FastReact screenshots** (line loading, material view, pre-production plan) | The look of the board, described below |
| [FastReactPlan V5 (cloud)](https://web.coatsdigital.com/automate-garment-production-planning-with-fastreactplan) | New "pastel" planning board, personal landing page, real-time shop-floor (IoT) updates, REST APIs |
| FastReactPlan product video (Coats Digital, 2 min 25 s; frames reviewed) | Board with an order information panel underneath; "splitting styles across extra lines", overtime, material availability, pre-production priorities |
| [WFX: top 10 apparel ERP features](https://www.worldfashionexchange.com/blog/apparel-manufacturing-software-erp-features/) | Style record, BOM, costing tied to BOM, material planning, production planning, inventory, quality, orders to shipment |
| [BlueKaktus: top 10 ERP features](https://bluekaktus.com/blog/features-apparel-manufacturing-erp-software/) and [MES on the shop floor](https://bluekaktus.com/blog/the-future-of-the-shop-floor-why-your-factory-needs-an-mes-for-apparel-manufacturing/) | Style-colour-size matrix, multi-level BOM, WIP tracking, scanning each garment or bundle, in-line and end-line quality, live line boards and hourly targets |
| KPI guides ([TPCS](https://tpcstech.com/blog/blog-garment-factory-kpis/), [Textile Learner](https://textilelearner.net/kpi-key-performance-indicator-in-garment-industry/), [ScanERP](https://scanerp.pro/blog/garment-factory-kpi-metrics-production-manager.html)) | Standard formulas: line efficiency, DHU, right first time, on-time delivery, cut-to-ship |
| Shop-floor tracking ([Online Clothing Study](https://onlineclothingstudy.com/shop-floor-control-system-in-apparel/), Methods Pro-RFID) | Scan at start and end of each bundle; cycle time against SMV; line balancing |
| Made-to-measure tools (TailorOS, Tailor Tech) | Measurements, work orders, fittings, alterations, production kanban, QC checklists |

Not readable: the older FastReact user manual. The copy on Scribd is a printout of a paywall page, and idoc.pub no longer exists.

## What FastReact's planning board looks like (from the screenshots)

- **Rows are lines**, grouped by factory, with a **yellow subtotal row** per factory and a **"Holding Line"** row at the top for orders not yet placed.
- Left panel per line: line name in blue, factory beneath, a small coloured count box, and two numbers in red and blue.
- **Date scale:** week labels (`12/1/25`) on Mondays and day letters (`Mo Tu We Th Fr Sa Su`) beneath. **Weekends and holidays are cross-hatched in teal.** Red vertical lines mark weeks, and a purple line marks today.
- **Strips** are labelled `PO1001::BLU::1` (order :: colour :: split). Grey is normal. A **red label** marks an order with a start-up (learning) curve, which also gets a **black diagonal** at its start. Small green marks under strips show events done.
- Under each line, a **row of numbers per day** (operators).
- **Material view:** the same board with whole strips coloured by material status (green available, red shortage, yellow partial, blue in production).
- **Pre-production plan:** grouped by the person responsible ("Exec"), with a red bar for overdue up to today and a green bar for what is ahead. Each event row has a coloured status square, the event (Fabric Receipt, Fabric Inspection, Accessories Receipt…), the Exec and the item (`PO9534::GRN::1`), a mark on a timeline, then **Event target date** (red when late), expected date, date done and **event days** (negative when late).

## What Eos does now

| FastReact / ERP idea | In Eos |
|---|---|
| Line rows, holding line, subtotal | Plan board: holding line (yellow), Line A and Line B, sewing subtotal (yellow) with operators and % loaded per day |
| Date scale, hatched days off, today line | Week labels on Mondays, day letters, Sunday and holidays cross-hatched, purple now line, zoom Weeks / Days / Hours |
| `ORDER::COLOUR::SPLIT` labels | `0012::NAV::1` |
| Start-up curves | Per line and garment efficiency (product-type profile); first garment after a change runs at 85% by default; red label and black diagonal; switch on or off per order |
| Colour-coded status | Grey on time, pale blue up to 5 days late, blue over 5 days, yellow material late, red border rework |
| Material (MRP) view | "Material" colour mode: green issued, yellow in stock not issued, red missing, blue in production |
| Order information panel | Tap a strip: order, customer, line, sewing start and end, efficiency, promised date, material |
| Right-click menu | Move line, front of line, start-up on or off, back to holding line |
| Pre-production plan | Grouped by responsible department, red and green bars, status squares, target, expected, done, event days; group by order, or show all events |
| Calendar | Shift 9:30–18:30, 30 min lunch, weekly off, holidays; the plan moves with it |
| Shop-floor scanning (MES) | Badge, job card and machine QR; start and end per worker; machine problems, needles, leave, complaints |
| KPIs | Line efficiency, DHU, right first time, on-time delivery on the founder's dashboard |
| Inventory, BOM, costing basics | Stock with cost and selling price, pick list per order from the tech pack's BOM, QR labels |

## Not built yet (ideas from the research)

- **Splitting an order** across two lines (FastReact's `::2`). Eos makes one garment per job, so splitting matters less, but it would help for bulk or repeat orders.
- **Several factories** and a master "control tower" board.
- **What-if planning:** try a plan without saving it.
- **Failure reason codes** on late events, for analysis.
- **Purchase orders and suppliers** (MRP suggestions from the plan), and costing per order against actual material used.
- **Style-colour-size matrix** for ready-to-wear runs.
- **Fittings and alterations** steps for made-to-measure (trial date, fitting notes), as in TailorOS.
- **Hourly targets** and a big live line display on the floor.
