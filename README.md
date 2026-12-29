# LetsBunk

LetsBunk is a plain static attendance and bunk planner website for **SY** and **TY** students at Pillai College of Engineering, New Panvel (even semester 2026–27):

- **SY:** Computers (Divisions A, B, C) and IT (Divisions A, B)
- **TY:** Computers (Divisions A, B, C) and IT (Divisions A, B)

No framework, no build step, no backend, and no accounts. Everything runs directly in the browser and saves automatically to `localStorage` (mirrored to IndexedDB) on your device.

## Attendance Rules

- **Lecture hours:** Every hour sat through counts as 1 lecture; a 2-hour lab, tutorial, or project block counts as 2.
- **75% requirement:** You need at least 75% in every subject and overall, checked with exact integers (`4 * attended >= 3 * held`, never rounded percentages).
- **Whole-semester limit:** Maximum allowed misses = `floor(total / 4)`, so semester budget left = `max(0, floor(total / 4) - missed)`.
- **Immediate headroom and verdicts:** Available bunks left = `min(max(0, floor((4 * attended - 3 * held) / 3)), semesterBunks)`. An upcoming lecture is judged **Not safe to bunk** if overall attendance is below 75%, the subject is below 75%, or `bunksLeft < h`; **Can bunk N** (showing the attendance drop and bunks left afterward) if `bunksLeft - h < 2`; or **Above 75%, about N bunks left** (with the same drop summary) otherwise. If no lectures have been held yet (`held = 0`), LetsBunk shows **No data yet** and no verdict.
- **Mass bunks:** A mass-bunked lecture is removed from that subject's semester total and held count because no attendance is recorded.
- **Unmarked past lectures:** Any lecture that has finished and isn't marked yet counts as missed until you mark it.
- **Saturdays & Placement Activity:** 1st and 3rd Saturdays follow `sat13`, 2nd and 4th follow `sat24`, and a 5th Saturday has no counted lectures. For SY, `Placement Activity` (Sat 10–11 AM) counts as 1 lecture on every lecture-day Saturday (9 lectures from 7 Dec to 31 Mar, with winter break extended through 3 Jan 2027). Saturday afternoon Student Chapter Activity stays blank and is not counted.
- **IL-OC option (TY IT):** TY IT divisions include generic `IL-OC` slots (3 hours/week) controlled by the **I attend an IL-OC** switch (on by default). Turning it off excludes `IL-OC` from totals, held counts, and daily views.
- **6:00 AM day rollover:** The new day starts at 6:00 AM, not midnight. Before 6:00 AM, yesterday is still treated as today with all of its lectures finished; after 6:00 AM, today's lectures become markable only once each lecture ends.

## Editing Timetable Data & Term Calendar

All schedule and calendar constants live in [js/data.js](js/data.js):

- **Year-specific calendars (`CALENDARS` & `EVEN_SEM_OFF_R`):** `CALENDARS.SY` and `CALENDARS.TY` hold `start` (`"2026-12-07"`), `last` (`"2027-03-31"`), visible `months`, and `offRanges` (`[startDate, endDate, reason]` arrays built from `EVEN_SEM_OFF_R`). Christmas and winter break runs `"2026-12-25"` through `"2027-01-03"` (classes resume Monday `"2027-01-04"`). Legacy SY aliases `START`, `LAST`, and `OFF_R` stay exported for compatibility.
- **Structured schedule (`ACADEMIC_YEARS` -> `TIMETABLES`):** Organized as `ACADEMIC_YEARS > year > branches > branch > divisions > division`, compiled into `TIMETABLES` (`Year > Branch > Division > Batch > Weekday`):
  - `year`: `"SY"` or `"TY"` (`YEARS` lists `Object.keys(ACADEMIC_YEARS)`).
  - `label` / `shortLabel`: display names (e.g. `"Computers"` / `"Comp"`, `"IT"` / `"IT"`).
  - `start` / `end`: optional per-branch or per-division date overrides (`"YYYY-MM-DD"`).
  - `batches`: batch codes such as `["A1", "A2", "A3"]`, or `[]` if the division has no batch-wise slots.
  - `weekdays`: keys `1` (Monday) through `5` (Friday), each an array of slot objects:
    ```js
    { start: 10, end: 12, sub: "WP LAB", fac: "CHR", room: "S-301", type: "lab", batches: ["A2"] }
    ```
    Use `batches: "all"` for whole-division lectures, `type` in `"lecture" | "lab" | "tutorial" | "placement" | "other"`, and omit break slots.
  - `sat13`, `sat24`: Saturday slots for 1st/3rd and 2nd/4th Saturdays.

## Adding a year, branch, division, or batch

Adding a new academic year, branch, division, or batch requires editing only [js/data.js](js/data.js) (`CALENDARS` + `ACADEMIC_YEARS`):

```js
ACADEMIC_YEARS.TY.branches.IT.divisions.C = {
  year: "TY",
  room: "P-402",
  batches: ["C1", "C2", "C3"], // use [] to skip batch selection if no slots are batch-wise
  weekdays: {
    1: [
      { start: 11, end: 12, sub: "ML", fac: "SSM", room: "P-402", type: "lecture", batches: "all" }
    ]
    // 2..5
  },
  sat13: [ /* 1st & 3rd Saturdays */ ],
  sat24: [ /* 2nd & 4th Saturdays */ ]
};
```

- Onboarding (`Year -> Branch -> Division -> Batch`), calendar cells, attendance math, quick-mark paint, and migrations read directly from `ACADEMIC_YEARS` and `CALENDARS`.
- Saved mark keys in `letsbunk:v2` stay isolated across classes: `SY Computers` keeps legacy `"div|batch|date|hour"`, other `SY` branches use `"branch|div|batch|date|hour"`, and non-SY years (such as `TY`) use `"year|branch|div|batch|date|hour"`. Switching selections later asks for confirmation without wiping past marks.

## Adding a one-off schedule change

When a college circular revises the timetable for specific dates and divisions, add an entry to `SCHEDULE_OVERRIDES` in [js/data.js](js/data.js):

```js
const SCHEDULE_OVERRIDES = {
  "2026-12-10": {
    B: [[11, 1, "DAA|-"], [12, 1, "EN|-"], [14, 1, "CGVR|-"], [15, 1, "AM-IV|-"]]
  },
  "2027-01-20": {
    IT: {
      A: [{ start: 11, end: 12, sub: "CNS", fac: "PGT", room: "R-301", type: "lecture", batches: "all" }]
    },
    TY: {
      IT: {
        A: [{ start: 11, end: 12, sub: "DMBI", fac: "PPN", room: "P-401", type: "lecture", batches: "all" }]
      }
    }
  }
};
```

- Top-level division keys (`A`, `B`, `C`) apply to `SY Computers` only; keys under `IT: { ... }` / `Computers: { ... }` apply to `SY`; nest under `TY: { IT: { A: [...] } }` to target another year and branch on a specific `"YYYY-MM-DD"` date.
- An override replaces that entire day's usual timetable for all batches of that division only; unlisted dates follow the usual timetable.

## Running Locally

- **Double-click:** Open `index.html` directly in your browser (works over `file://` with no server or ES modules).
- **Local static server:**
  ```sh
  npx serve
  ```
- **Tests:**
  ```sh
  node tests/logic.test.js
  ```

## Deploying to Vercel / GitHub Pages

1. Push the repository to GitHub.
2. On [vercel.com](https://vercel.com), choose **Add New**, then **Project**, and import the repository (or enable GitHub Pages on the repo's `main` root).
3. For Vercel, set **Framework Preset** to **Other**, leave **Build Command** and **Output Directory** empty, then click **Deploy**.
4. Every push to `main` redeploys automatically.
