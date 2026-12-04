# B2B Bundle Logic — Approval Note

**Scope:** `b2b-backend` + `b2bfrontend` only  
**Out of scope:** `central-backend`, POS, and other projects  
**Status:** Approved and implemented (b2b-backend + b2bfrontend)

---

## 1. Goala 

s

Sell and display products in **bundles** on the B2B storefront.

- Stock and MOQ remain stored in **pieces** in the product database.
- The website shows **bundles** as the main unit.
- Piece totals are shown as a **breakdown / info** next to quantity.

A new admin field on the catalogue page sets **pieces per bundle** per product.

---

## 2. Rounding rule

When converting pieces → bundles, use **normal round** (0.5 and above rounds up):

```text
bundles = round(pieces ÷ piecesPerBundle)
```

This applies to:

| Source (pieces) | Shown as |
|---|---|
| MOQ pieces | Minimum bundles |
| Available stock pieces | Available bundles |

If **pieces per bundle** is blank or `1`, behaviour stays as today (order by pieces).

---

## 3. UI behaviour

### Product list / cards
- Show: **Min N bundles**
- Optionally show available as bundles

### Product detail
- Minimum: **N bundles**
- Available: **N bundles** + info with piece count  
  Example: `8 bundles available` · info `80 pieces`
- Quantity control: increase/decrease in **bundles only**
- Nearby breakdown while changing qty:  
  Example: `8 bundles × 10 pcs/bundle = 80 pieces`

### Cart
- Qty in **bundles**
- Explicit breakdown: `8 bundles (80 pcs)`
- Enquiry / WhatsApp still based on **total pieces** (`bundles × piecesPerBundle`)

---

## 4. Worked examples

### Example A — clean numbers
| Field | Value |
|---|---|
| Pieces per bundle | 10 |
| MOQ | 70 pieces |
| Stock | 80 pieces |

| Shown | Calculation | Result |
|---|---|---|
| Minimum | round(70 ÷ 10) | **7 bundles** |
| Available | round(80 ÷ 10) | **8 bundles** |
| Allowed qty | — | **7–8 bundles** |
| User selects 7 | 7 × 10 | **70 pieces** |
| User selects 8 | 8 × 10 | **80 pieces** |

---

### Example B — odd MOQ / stock (round)
| Field | Value |
|---|---|
| Pieces per bundle | 10 |
| MOQ | 73 pieces |
| Stock | 76 pieces |

| Shown | Calculation | Result |
|---|---|---|
| Minimum | round(73 ÷ 10) = 7.3 → | **7 bundles** |
| Available | round(76 ÷ 10) = 7.6 → | **8 bundles** |
| User selects 8 | 8 × 10 | **80 pieces** |

**Note:** 80 pieces is **4 over** ledger stock (76). Business will adjust and still sell. Backend enquiry must allow this rounded quantity (not reject as “only 76 available”).

---

### Example C — leftover pieces (round down side)
| Field | Value |
|---|---|
| Pieces per bundle | 10 |
| MOQ | 70 pieces |
| Stock | 73 pieces |

| Shown | Calculation | Result |
|---|---|---|
| Minimum | round(70 ÷ 10) | **7 bundles** |
| Available | round(73 ÷ 10) = 7.3 → | **7 bundles** |
| Max buy | 7 × 10 | **70 pieces** |

3 leftover pieces are not sold as an 8th bundle.

---

## 5. Technical notes (for engineering)

1. Admin Catalogue: editable **pieces per bundle** field (saved on product in the business DB).
2. Storefront API returns: `bundlePieces`, `minBundles`, `availableBundles` (computed with `round`).
3. Cart / enquiry payload continues to send **pieces** = `bundles × bundlePieces`.
4. Stock validation on enquiry must accept the rounded piece total (may slightly exceed ledger).
5. No changes to `central-backend` or POS required for v1.

---

## 6. Edge cases — please confirm

| # | Case | Proposed default | Confirm? |
|---|---|---|---|
| 1 | Rounding formula | `round(pieces ÷ bundlePieces)` for both MOQ and available | Yes / No |
| 2 | Bundle blank or `1` | Keep current piece-based behaviour | Yes / No |
| 3 | Round-up may exceed ledger stock | Allow sell / enquiry (business adjusts) | Yes / No |
| 4 | `round(MOQ ÷ bundle)` becomes `0` (e.g. MOQ 4, bundle 10 → 0.4 → 0) | Use **minimum 1 bundle** | Yes / No |
| 5 | After round, min bundles **>** available bundles (e.g. MOQ 75→8, stock 73→7) | Treat as **out of stock** | Yes / No |
| 6 | Cart / WhatsApp message | Show both bundles and total pieces | Yes / No |

---

## 7. Approval

Please confirm sections **2–4** and tick the edge cases in **§6**.

| Role | Name | Date | Decision |
|---|---|---|---|
| TL | | | Approved / Changes needed |

**Comments / changes:**

_
_
_
