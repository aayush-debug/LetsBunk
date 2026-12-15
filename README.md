# Bunk Master

Attendance and bunk planner for SY Computer-B (Pillai University School of Engineering, even sem 2026-27).

Open `index.html` in a browser. No build step, no backend. Attendance is stored in the browser's localStorage, per batch.

## How it works
- Every hour sat through counts as one lecture, so a 2-hour lab counts as 2.
- Total lectures come from the timetable and the term calendar (holidays, IA days and exams are skipped).
- You need 75% in every subject, so the most you can miss is floor(total / 4). "Bunks left" is that minus what you've missed.
- Mass bunk: no attendance is recorded, so that lecture is removed from the total.
- Unmarked past lectures count as missed until you mark them in Catch-up.

## Data to edit
All data is at the top of the script in `index.html`: `OFF_R` (non-lecture days), `TT` (weekly timetable), `SAT*` (Saturday pattern).

## Not done yet
- Student Chapter Activity (Sat 2-5 pm)
- Other divisions

## Deploy
Push to GitHub, then Settings > Pages > Deploy from branch (main, root).
