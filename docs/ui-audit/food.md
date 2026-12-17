# Area 2: Food logging

Walked on 15 Dec 2026, signed in as Frans with `scripts/seed-ui-audit.mjs` data (today normal, yesterday empty,
13 Dec over target with huge numbers, 12 Dec incomplete, a month of history, a recipe, nutrient targets), at 320,
375 (phone, dark), 1366 (desktop, light). Screens: day view, week strip, food search, food detail, entry editor,
Quick add, Library, ⋯ menu, Nutrients sheet, Expenditure and goal sheet. The calendar opens the native date picker on
touch (not visible in screenshots); on desktop it is the kit `DatePicker`.

References (from how the apps behave; not re-researched online in this pass, to save usage):
- MacroFactor: the timeline log Bloom copies; a logged food appears in place, the daily dashboard stays above the log,
  "copy from a day" is one tap, and expenditure is shown as a trend tied to the goal.
- Cronometer: nutrients grouped, with foods showing only what their data source has.

Severity: Nielsen 4 blocks, 3 major, 2 minor, 1 cosmetic. Reach: **all** = everyone who logs food,
**some** = a subset.

---

## Day view (phone)

### F1. Removing a food has no undo · phone and desktop · **3**
Reach: all. ![](shots/food-entry-edit--phone-dark.jpg)
- **What's wrong:** the entry sheet's **Remove** (and the row's hidden "Remove …" button) deletes at once. No confirm,
  no toast, no undo. Remove also sits first, as a big tile next to Duplicate, with the same weight.
- **Why it hurts:** a miss-tap costs a re-search and re-weigh. The logbook already learned this (L1/L21).
- **Fix:** reuse `ToastContext` like the logbook: "Removed Rolled oats · **Undo**". Move Remove to the far left as
  `danger-ghost` (RULES §2), Duplicate as `soft`.

### F2. Logging a food gives no feedback, and the new row lands off-screen · phone · **3**
Reach: all, several times a day. ![](shots/food-after-log--phone-dark.jpg)
- **What's wrong:** **Log 1 food · 223 kcal** closes the sheet; the totals change, but the new row (11:03) is below
  the fold and nothing says it worked.
- **Why it hurts:** the most-repeated action in this area ends in silence; you scroll to check it is there.
- **Fix:** a toast "Logged Rolled oats · 223 kcal · **Undo**", scroll the new row into view and flash it once
  (`prefers-reduced-motion`: no flash). MacroFactor does both.

### F3. The page opens scrolled to the first meal, hiding the day's totals · phone · **2**
Reach: all phone users, every visit. ![](shots/food-opens-scrolled--phone-dark.jpg)
- **What's wrong:** `FoodTimeline` scrolls the first hour with food to the top on phones. On a past day (13 Dec,
  first entry at 00:00) the week strip and macro bars are scrolled away on open; the folded summary only appears after
  you touch the page.
- **Why it hurts:** "how much is left?" is the first question, and the answer is the part that's hidden.
- **Fix:** Should scroll to the current section with the header still open up top, when scrolling it dissaprears, there is a thing for this, like sticky and a scroll scrools it away

### F4. The header jumps between days · phone · **2**
Reach: all. ![](shots/food-empty-day--phone-dark.jpg)
- **What's wrong:** "TODAY" fits next to Nutrients/⋯/calendar; "YESTERDAY" and "SUN 13 DEC" push them onto a second
  row, so everything under it moves ~44 px when you tap a day.
- **Fix:** keep the actions on the title row at every title length (shorter title: "Sun 13 Dec", smaller title size
  at ≤480, or the actions in the page header's right slot that never wraps).

### F5. The picked day is hard to see; today's ring wins · phone · **2**
- **What's wrong:** on 14 Dec, the picked day only gets bold text, while 15 (today) keeps its green ring and dot. The
  eye reads 15 as picked.
- **Fix:** the picked day gets the filled capsule (as 13 does when it's today), today keeps just the dot.

## Add food (search, detail, quick add, library)

### F10. Search ranks fast food and giblets above "Chicken" · all breakpoints · **3**
Reach: all, every search. ![](shots/food-search--phone-dark.jpg)
- **What's wrong:** "chick" → Your foods first (good), then Generic: CHICK-FIL-A hash browns, Chick-n-Strips, a
  Chick Pea soup, then "Chicken, ground, raw", giblets, hearts, livers. "Chicken breast" isn't among the generic
  results. USDA names are shouted in capitals and every row says "Verified, USDA".
- **Why it hurts:** search is the main path; if the obvious food isn't on top, you scroll or give up and quick-add.
- **Fix:** rank whole foods over branded (USDA Foundation/SR Legacy before Branded), prefix-of-word over substring,
  common cuts (breast, thigh) over offal; title-case the USDA names; one small "Common" badge on the section, not each row. The suggestions for food search should be the picks for that time, rank users usual foods higher, common and OFF then, find a good user firnedly way to do this and grill me.

### F16. Before you type, the same meal shows three times · phone · **3** (missed in the first pass)
Reach: everyone on a day with room left. ![](shots/food-usual-after--phone.png)
- **What's wrong:** "Fits what's left" ("Your usual lunch, a bit bigger (1.4×): 736 kcal, 66 g protein" plus macro bars
  whose labels wrap), "Your usual" (the same meal again) and "Picks for 12:00" (its foods again); cards cut at the edge,
  "Save as meal" links floating under them; on past days too.
- **Fix (built):** one "Your usual" row like the picks: tap adds the meal; today, a small `Segmented` (1× / 1.4× fits) picks the size and the kcal follows (Carbon-style amount chips). Was: a "×1.4 fits what's left" `AddChip`
  only on today when a scaled version fits, Save as meal in its ⋯ `Menu`. Then the picks.

### F13. On desktop the search field sits at the bottom of a centred dialog · desktop · **2**
- **What's wrong:** right for thumbs on a phone, odd with a keyboard: you type at the bottom, results grow at the top.
- **Fix:** at >768 put the `SearchField` under the tabs (Cronometer, MacroFactor web), keep it at the bottom on phones.

## Sheets and menus

### F14. Expenditure and goal: a number without context · all · **2**
![](shots/food-expenditure--phone-dark.jpg)
- **What's wrong:** "Protein this week: 4.4 g per kg" (no target range, inflated here by a test day), "~1,790 kcal
  how sure: medium", "No goal yet · Set goal", while the day target says 2,150. Nothing says why the target is 360
  above expenditure.
- **Fix:** Should not be there, protein g/kg a week is useless here, expenditure too, only the goals stuff should be there

### F15. "Not everything is logged" is a toggle with no state · **1**
The ⋯ item doesn't show whether the day is already marked. Use a check (`ui-menu-item` check) and "Day is incomplete".

---

## What the area should become
1. **Every log and delete confirms itself and can be undone** (toast + scroll to the row), like the logbook.
2. **Search that puts the obvious food first.**


## Not covered here
- Scan (camera) was not driven; a recipe was not edited; the Select (bulk) mode and copy dialog were opened only in
  code. Tablet (768) was checked only by the overflow sweep; no second `ui-reviewer` pass (usage budget).
- Console errors seen (`useAuth must be used within AuthProvider`) come from Vite hot reloads, not from Food.
