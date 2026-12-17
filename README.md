# LetsBunk

LetsBunk is a plain static attendance and bunk planner website for SY students (**Computers** Divisions A, B, and C, and **IT** Divisions A and B) at Pillai College of Engineering, New Panvel (even semester 2026–27).

No framework, no build step, no backend, and no accounts. Everything runs directly in the browser and saves automatically to `localStorage` on your device.

## Attendance Rules

- **Lecture hours:** Every hour sat through counts as 1 lecture; a 2-hour lab or tutorial counts as 2.
- **75% requirement:** You need at least 75% in every subject and overall, checked with exact integers (`4 * attended >= 3 * held`, never rounded percentages).
- **Whole-semester limit:** Maximum allowed misses = `floor(total / 4)`, so semester budget left = `max(0, floor(total / 4) - missed)`.
- **Immediate headroom and verdicts:** Available bunks left = `min(max(0, floor((4 * attended - 3 * held) / 3)), semesterBunks)`. An upcoming lecture is judged **Not safe to bunk** if overall attendance is below 75%, the subject is below 75%, or `bunksLeft < h`; **Can bunk N** (showing the attendance drop and bunks left afterward) if `bunksLeft - h < 2`; or **Above 75%, about N bunks left** (with the same drop summary) otherwise. If no lectures have been held yet (`held = 0`), LetsBunk shows **No data yet** and no verdict.
- **Mass bunks:** A mass-bunked lecture is removed from that subject's semester total and held count because no attendance is recorded.
- **Unmarked past lectures:** Any lecture that has finished and isn't marked yet counts as missed until you mark it.
- **Placement Activity & Saturdays:** `Placement Activity` (Sat 10–11 AM) counts as 1 lecture on every lecture-day Saturday (8 lectures in Computers from 7 Dec; 7 lectures in IT from 14 Dec). 1st and 3rd Saturdays follow `sat13`, 2nd and 4th follow `sat24`, and a 5th Saturday has no counted lectures. Saturday afternoon Student Chapter Activity stays blank and is not counted.
- **6:00 AM day rollover:** The new day starts at 6:00 AM, not midnight. Before 6:00 AM, yesterday is still treated as today with all of its lectures finished; after 6:00 AM, today's lectures become markable only once each lecture ends.

## Editing Timetable Data & Term Calendar

All schedule and calendar constants live in [js/data.js](js/data.js):

- **Term dates:** `START` (`"2026-12-07"`) and `LAST` (`"2027-04-02"`). Individual branches or divisions can set their own `start` date (for example, `IT` uses `"2026-12-14"`).
- **Non-lecture days (`OFF_R`):** Array of `[startDate, endDate, reason]` ranges for holidays, breaks, IA exams, and college events. Shared across all branches and divisions.
- **Structured schedule (`BRANCHES`):** Organized as `BRANCHES > branch > divisions > division`:
  - `year`: currently `"SY"` (`YEARS` list in `js/data.js`).
  - `label` / `shortLabel`: display names (e.g. `"Computers"` / `"Comp"`, `"IT"` / `"IT"`).
  - `start`: optional effective start date (`"YYYY-MM-DD"`).
  - `batches`: batch codes such as `["A1", "A2", "A3"]`, or `[]` if the division has no batch-wise slots.
  - `weekdays`: keys `1` (Monday) through `5` (Friday), each an array of slot objects:
    ```js
    { start: 10, end: 12, sub: "WP LAB", fac: "CHR", room: "S-301", type: "lab", batches: ["A2"] }
    ```
    Use `batches: "all"` for whole-division lectures, `type` in `"lecture" | "lab" | "tutorial" | "placement" | "other"`, and omit break slots.
  - `sat13`, `sat24`: Saturday slots for 1st/3rd and 2nd/4th Saturdays.

## Adding a branch, division, or batch

Adding a new branch, division, or batch requires editing only `BRANCHES` (and `YEARS` if adding another year) in [js/data.js](js/data.js):

```js
BRANCHES.IT.divisions.C = {
  year: "SY",
  room: "R-304",
  batches: ["C1", "C2", "C3"], // use [] to skip batch selection if no slots are batch-wise
  weekdays: {
    1: [
      { start: 11, end: 12, sub: "CNS", fac: "SW", room: "R-304", type: "lecture", batches: "all" }
    ]
    // 2..5
  },
  sat13: [ /* 1st & 3rd Saturdays */ ],
  sat24: [ /* 2nd & 4th Saturdays */ ]
};
```

- Onboarding, calendar cells, attendance math, quick-mark paint, and backups read directly from `BRANCHES`.
- Existing `"Computers"` attendance keys use `"div|batch|date|hour"`, while new branches automatically namespace keys as `"branch|div|batch|date|hour"`, so switching branches never overwrites another branch's marks.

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
    }
  }
};
```

- Top-level division keys (`A`, `B`, `C`) apply to `Computers` only; nest under `IT: { A: [...] }` (or `Computers: { ... }`) to target another branch on a specific `"YYYY-MM-DD"` date.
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
