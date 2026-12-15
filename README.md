# LetsBunk

Attendance and bunk planner for SY Computer-B (Pillai University School of Engineering, even sem 2026-27).

No build step and no backend. Attendance is saved in the browser's localStorage, per batch.

## How it works
- Every hour sat through counts as one lecture, so a 2-hour lab counts as 2.
- Total lectures come from the timetable and the term calendar (holidays, IA days and exams are skipped).
- You need 75% in every subject, so the most you can miss is floor(total / 4). "Bunks left" is that minus what you've missed.
- Mass bunk: no attendance is recorded, so that lecture is removed from the total.
- Unmarked past lectures count as missed until you mark them in Catch-up.

## First run
Welcome screen, pick your batch, catch up on lectures since 7 Dec, then the dashboard shows overall attendance and bunks left per subject. Use the Log tab after lectures and Plan to decide what to skip.

## Install on a phone
- iPhone: open the link in Safari, tap Share, then Add to Home Screen.
- Android: open in Chrome, then Install app (or Add to Home screen).
Marks made in the browser don't carry over to the installed app on iOS, so install first, then mark.

## Data to edit
Top of the script in `index.html`: `OFF_R` (non-lecture days), `TT` (weekly timetable), `SAT*` (Saturday pattern).
After any change to `index.html`, bump `V` in `sw.js` so installed phones update.

## Not done yet
- Student Chapter Activity (Sat 2-5 pm)
- Other divisions

## Deploy
Push to GitHub, then Settings > Pages > Deploy from branch (main, root). It must be served over https for install and offline to work.
