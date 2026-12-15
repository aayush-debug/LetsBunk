# LetsBunk

LetsBunk is a plain static attendance and bunk planner website for SY Computer Engineering students (Divisions A, B, and C) at Pillai College of Engineering, New Panvel (even semester 2026–27).

No framework, no build step, no backend, and no accounts. Everything runs directly in the browser and saves automatically to `localStorage` on your device.

## Attendance Rules

- **Lecture hours:** Every hour sat through counts as 1 lecture; a 2-hour lab or tutorial counts as 2.
- **75% requirement:** You need at least 75% in every subject and overall, checked with exact integers (`4 * attended >= 3 * held`, never rounded percentages).
- **Whole-semester limit:** Maximum allowed misses = `floor(total / 4)`, so semester budget left = `max(0, floor(total / 4) - missed)`.
- **Immediate headroom and verdicts:** Available bunks left = `min(max(0, floor((4 * attended - 3 * held) / 3)), semesterBunks)`. An upcoming lecture is judged **Not safe to bunk** if overall attendance is below 75%, the subject is below 75%, or `bunksLeft < h`; **Can bunk N** (showing the attendance drop and bunks left afterward) if `bunksLeft - h < 2`; or **Above 75%, about N bunks left** (with the same drop summary) otherwise. If no lectures have been held yet (`held = 0`), LetsBunk shows **No data yet** and no verdict.
- **Mass bunks:** A mass-bunked lecture is removed from that subject's semester total and held count because no attendance is recorded.
- **Unmarked past lectures:** Any lecture that has finished and isn't marked yet counts as missed until you mark it.
- **Placement Activity & Saturdays:** `Placement Activity` (Sat 10–11 AM) counts as 1 lecture on every lecture-day Saturday (8 lectures total this semester, max 2 misses). 1st and 3rd Saturdays follow `sat13`, 2nd and 4th follow `sat24`, and a 5th Saturday has no lectures. Student Chapter Activity (Sat 2–5 PM) is not tracked yet.
- **6:00 AM day rollover:** The new day starts at 6:00 AM, not midnight. Before 6:00 AM, yesterday is still treated as today with all of its lectures finished; after 6:00 AM, today's lectures become markable only once each lecture ends.

## Editing Timetable Data & Term Calendar

All schedule and calendar constants live in [js/data.js](js/data.js):

- **Term dates:** `START` (`"2026-12-07"`) and `LAST` (`"2027-04-02"`).
- **Non-lecture days (`OFF_R`):** Array of `[startDate, endDate, reason]` ranges for holidays, breaks, IA exams, and college events. Shared across all divisions.
- **Divisions (`DIVS`):** Keys `A`, `B`, `C`, each with:
  - `batches`: e.g. `["B1", "B2", "B3"]`
  - `tt`: weekday keys `1` (Monday) through `5` (Friday)
  - `sat`, `sat13`, `sat24`: Saturday lecture blocks
- **Block format:** `[startHour24, hours, ...names]`
  - One name string applies to the whole division (e.g. `[12, 1, "DAA|KIR"]`).
  - Three name strings apply to batches 1, 2, 3 in order (e.g. `[10, 2, "OS Lab|SHC", "WP Lab|RAF", "AM-IV Tuts|ASM"]`).
  - Each name uses `"Subject|Faculty"`.

## Adding a one-off schedule change

When a college circular revises the timetable for specific dates and divisions, add an entry to `SCHEDULE_OVERRIDES` in [js/data.js](js/data.js):

```js
const SCHEDULE_OVERRIDES = {
  "2026-12-10": {
    B: [[11, 1, "DAA|-"], [12, 1, "EN|-"], [14, 1, "CGVR|-"], [15, 1, "AM-IV|-"]]
  }
};
```

- Keys are exact `"YYYY-MM-DD"` dates, mapped to division keys (`A`, `B`, `C`).
- An override replaces that entire day's usual timetable for **all batches** of that division only; other divisions and all unlisted dates follow the usual timetable.
- Use `[startHour24, hours, "Subject|Faculty"]` (use `"-"` if faculty isn't given, omit breaks, and reuse existing subject names like `"AM-IV"`).

## Running Locally

- **Double-click:** Open `index.html` directly in your browser (works over `file://` with no server or ES modules).
- **Local static server:**
  ```sh
  npx serve
  ```

## Deploying to Vercel

1. Push the repository to GitHub.
2. On [vercel.com](https://vercel.com), choose **Add New**, then **Project**, and import the repository.
3. Set **Framework Preset** to **Other**. Leave **Build Command** and **Output Directory** empty, then click **Deploy**.
4. Every push to `main` redeploys automatically.
5. Alternative (CLI): install the Vercel CLI with `npm i -g vercel`, run `vercel` in the project folder, and run `vercel --prod` for production.
6. Optional: add a custom domain under **Project Settings** > **Domains**.
