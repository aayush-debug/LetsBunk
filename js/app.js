(function () {
  "use strict";

  const { KEY, DIVS } = window.LetsBunkData;
  const { pad, D, addDays, nowInfo, blocksOn, mk, ended, past, stats, dayColor, migrateState } = window.LetsBunkLogic;

  const MONTHS = ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"];
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const $ = q => document.querySelector(q);
  let st = { div: null, batch: null, marks: {}, welcomeDismissed: false };
  let today;
  let nowH;
  let pickerOpen = false;
  let pickerDiv = null;
  let selectedDay = null;
  let calMonth;

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch (e) {}
  }

  try {
    const rawText = localStorage.getItem(KEY);
    if (rawText) {
      const raw = JSON.parse(rawText);
      st = migrateState(raw);
      const hasLegacyMarks = raw && raw.marks && Object.keys(raw.marks).some(k => k.split("|").length === 3);
      const changedMeta = raw && ((raw.div || null) !== st.div || (raw.batch || null) !== st.batch);
      if (hasLegacyMarks || changedMeta) save();
    }
  } catch (e) {}

  function clampMonth(ym) {
    if (ym < MONTHS[0]) return MONTHS[0];
    if (ym > MONTHS[MONTHS.length - 1]) return MONTHS[MONTHS.length - 1];
    return ym;
  }

  function tick() {
    const info = nowInfo();
    today = info.today;
    nowH = info.nowH;
    if (!calMonth) calMonth = clampMonth(today.slice(0, 7));
  }

  tick();
  if (!st.div || !st.batch) {
    pickerOpen = true;
    pickerDiv = st.div;
  }

  const label = d => D(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  function card(b, S, allowMark) {
    const m = mk(st.marks, b);
    const s = S[b.sub];
    const isMarkable = allowMark && b.count && (ended(b, today, nowH) || !!m);

    let tag;
    if (!b.count) {
      tag = `<span class="tag">Not counted</span>`;
    } else if (m === "P") {
      tag = `<span class="tag ok">Attended</span>`;
    } else if (m === "A") {
      tag = `<span class="tag bad">Missed</span>`;
    } else if (m === "M") {
      tag = `<span class="tag">Mass bunk, not counted</span>`;
    } else if (!past(b, st.marks, today, nowH)) {
      const l = s ? s.left : 0;
      const a = l - b.h;
      const c = a < 0 ? "bad" : a < 2 ? "warn" : "ok";
      tag = `<span class="tag ${c}">${a < 0 ? "Don't bunk" : a < 2 ? "Risky" : "Safe to bunk"}, ${Math.max(l, 0)} left</span>`;
    } else {
      tag = `<span class="tag warn">Unmarked, counts as missed</span>`;
    }

    const btn = isMarkable
      ? `<div class="seg">${[["P", "Present"], ["A", "Absent"], ["M", "Mass bunk"]].map(([k, t]) =>
          `<button type="button" class="${m == k ? "on" : ""}" data-d="${b.date}" data-s="${b.s}" data-h="${b.h}" data-m="${k}">${t}</button>`
        ).join("")}</div>`
      : "";

    return `<div class="card"><div class="row"><b>${b.sub}</b>${tag}</div><div class="mut">${b.s}:00 to ${b.s + b.h}:00${b.h > 1 ? ", counts as " + b.h + " lectures" : ""}${b.fac && b.fac != "-" ? ", " + b.fac : ""}</div>${btn}</div>`;
  }

  function subjHTML(S) {
    return Object.values(S).sort((a, b) => a.left - b.left).map(s => {
      const c = s.left <= 0 ? "bad" : s.left <= 2 ? "warn" : "ok";
      return `<div class="card"><div class="row"><b>${s.sub}</b><span class="tag ${c}">${Math.max(s.left, 0)} bunks left</span></div>
      <div class="mut">${s.pct != null ? s.pct + "% attended (" + s.att + " of " + s.done + " held)" : "No lectures held yet"}. Semester total ${s.total}, miss at most ${s.max}.${s.mass ? " Mass bunks: " + s.mass + "." : ""}${s.unm ? " " + s.unm + " unmarked." : ""}</div></div>`;
    }).join("");
  }

  function calendarHTML() {
    const idx = MONTHS.indexOf(calMonth);
    const year = +calMonth.slice(0, 4);
    const month = +calMonth.slice(5, 7);
    const monthLabel = MONTH_NAMES[month - 1] + " " + year;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstWd = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const offset = (firstWd + 6) % 7;

    let cells = DOW.map(d => `<div class="cal-dow">${d}</div>`).join("");
    for (let i = 0; i < offset; i++) cells += `<div></div>`;
    for (let day = 1; day <= daysInMonth; day++) {
      const date = calMonth + "-" + pad(day);
      const dc = dayColor(st.div, st.batch, date, st.marks);
      const cls = `cal-day cal-${dc.color}${date === today ? " cal-today" : ""}${date === selectedDay ? " cal-sel" : ""}`;
      const infoText = dc.reason || dc.color;
      cells += `<button type="button" class="${cls}" data-day="${date}" aria-label="${label(date)}, ${infoText}">
        <span class="cal-num">${day}</span>
        <span class="cal-sym" aria-hidden="true">${dc.symbol}</span>
      </button>`;
    }

    return `<h3>Calendar</h3>
    <div class="card cal-card">
      <div class="cal-head">
        <button type="button" data-cal-nav="-1"${idx <= 0 ? " disabled" : ""} aria-label="Previous month">&lsaquo;</button>
        <b>${monthLabel}</b>
        <button type="button" data-cal-nav="1"${idx >= MONTHS.length - 1 ? " disabled" : ""} aria-label="Next month">&rsaquo;</button>
      </div>
      <div class="cal-grid" role="grid" aria-label="${monthLabel}">${cells}</div>
      <div class="cal-legend mut">
        <span><i class="cal-dot cal-green">&#10003;</i> Attended</span>
        <span><i class="cal-dot cal-orange">&#9680;</i> Half attended</span>
        <span><i class="cal-dot cal-red">&#10005;</i> Missed</span>
        <span><i class="cal-dot cal-mass">MB</i> Mass bunk</span>
        <span><i class="cal-dot cal-neutral"></i> Unmarked</span>
        <span><i class="cal-dot cal-off"></i> Holiday / off</span>
        <span><i class="cal-dot cal-neutral cal-today"></i> Today</span>
      </div>
    </div>`;
  }

  function next7DaysHTML(S) {
    let html = `<h3>Next 7 days</h3>`;
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i);
      const bl = blocksOn(st.div, st.batch, date);
      const dc = dayColor(st.div, st.batch, date, st.marks);
      html += `<h3 class="day-label">${label(date)}${date === today ? " (today)" : ""}</h3>`;
      if (!bl.length) {
        html += `<p class="mut">${dc.reason || "No lectures"}</p>`;
      } else {
        html += bl.map(b => card(b, S, false)).join("");
      }
    }
    return html;
  }

  function sheetHTML(S) {
    if (!selectedDay) return "";
    const blocks = blocksOn(st.div, st.batch, selectedDay);
    const dc = dayColor(st.div, st.batch, selectedDay, st.marks);
    const isToday = selectedDay === today;
    const heading = `${label(selectedDay)}${isToday ? " (today)" : ""}`;

    let content = "";
    if (!blocks.length) {
      content = `<p class="mut" style="margin-top:10px">${dc.reason || "No lectures"}</p>`;
    } else {
      const hasEndedCounted = blocks.some(b => b.count && ended(b, today, nowH));
      const quick = hasEndedCounted
        ? `<div class="mut" style="margin-top:10px">Mark whole day:</div>
           <div class="seg">${[["P", "Present"], ["A", "Absent"], ["M", "Mass bunk"]].map(([k, t]) =>
             `<button type="button" data-day-mark="${k}">${t}</button>`
           ).join("")}</div>`
        : "";
      const note = isToday && blocks.some(b => b.count && !ended(b, today, nowH))
        ? `<p class="mut">Lectures for today become markable once they end.</p>`
        : "";
      content = quick + note + blocks.map(b => card(b, S, true)).join("");
    }

    return `<div class="overlay sheet-wrap">
      <div class="overlay-back" data-close-sheet="1"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${heading}">
        <div class="row">
          <h2 style="margin:0">${heading}</h2>
          <button type="button" class="icon-btn btn-primary" data-close-sheet="1">Done</button>
        </div>
        ${content}
      </div>
    </div>`;
  }

  function pickerHTML() {
    if (!pickerOpen) return "";
    const canClose = !!(st.div && st.batch);
    const divKeys = Object.keys(DIVS);
    const activeDiv = pickerDiv && DIVS[pickerDiv] ? pickerDiv : null;
    const batches = activeDiv ? DIVS[activeDiv].batches : [];

    return `<div class="overlay">
      <div class="overlay-back"${canClose ? ' data-close-picker="1"' : ""}></div>
      <div class="modal" role="dialog" aria-modal="true" aria-label="Pick your division and batch">
        <div class="row">
          <h2 style="margin:0">Pick your division &amp; batch</h2>
          ${canClose ? '<button type="button" class="icon-btn" data-close-picker="1">Close</button>' : ""}
        </div>
        <p class="mut">Your timetable, lab, and tutorial slots depend on it.</p>
        <div class="seg">${divKeys.map(x => `<button type="button" class="${activeDiv == x ? "on" : ""}" data-div="${x}">${x}</button>`).join("")}</div>
        ${batches.length ? `<div class="seg">${batches.map(x => `<button type="button" class="${st.div === activeDiv && st.batch === x ? "on" : ""}" data-b="${x}">${x}</button>`).join("")}</div>` : ""}
      </div>
    </div>`;
  }

  function welcomeCardHTML() {
    if (st.welcomeDismissed) return "";
    return `<div class="card welcome-card">
      <div class="row">
        <b>Bunk smart, not blind</b>
        <button type="button" class="icon-btn btn-primary" data-dismiss="1" aria-label="Dismiss welcome card">Got it</button>
      </div>
      <p class="mut" style="margin:6px 0 0">Tap any day on this website's calendar to mark what you've attended so your numbers stay real.</p>
    </div>`;
  }

  function render() {
    tick();
    const app = $("#app");
    const chipLabel = st.div && st.batch ? `SY Comp-${st.div}, ${st.batch}` : "Pick division &amp; batch";
    const header = `<header><h1>LetsBunk</h1><button type="button" class="chip" data-open-picker="1">${chipLabel}</button></header>`;

    let body = welcomeCardHTML();
    let S = {};

    if (st.div && st.batch) {
      S = stats(st.div, st.batch, st.marks, today, nowH);
      const L = Object.values(S);
      const att = L.reduce((a, s) => a + s.att, 0);
      const done = L.reduce((a, s) => a + s.done, 0);
      const skip = L.reduce((a, s) => a + Math.max(s.left, 0), 0);
      const risk = L.filter(s => s.left <= 0).length;
      const un = L.reduce((a, s) => a + s.unm, 0);

      let leftCol = `<section class="card hero-card">
        <div class="eyebrow">Overall attendance</div>
        <div class="big${done ? "" : " big-empty"}">${done ? Math.round((100 * att) / done) + "%" : "None yet"}</div>
        <div class="mut">${done ? att + " of " + done + " lectures held (mass bunks excluded)" : "No lectures have been held yet"}</div>
        <p class="hero-skip">You can still skip up to <b>${skip}</b> lecture hour${skip == 1 ? "" : "s"} this semester, spread across subjects.${risk ? ` ${risk} subject${risk > 1 ? "s are" : " is"} at the limit, so don't bunk ${risk > 1 ? "those" : "that"}.` : ""}</p>
      </section>`;

      if (un) {
        leftCol += `<p class="note">${un} past lecture${un > 1 ? "s are" : " is"} unmarked and counted as missed until you mark ${un > 1 ? "them" : "it"} on the calendar.</p>`;
      }

      leftCol += `<h3>Subjects, tightest first</h3>${subjHTML(S)}`;

      const rightCol = calendarHTML() + next7DaysHTML(S);
      body += `<div class="dash-grid"><div class="col-left">${leftCol}</div><div class="col-right">${rightCol}</div></div>`;
    } else {
      body += `<section class="card hero-card">
        <div class="eyebrow">Overall attendance</div>
        <div class="big big-empty">&mdash;</div>
        <div class="mut">Pick your division and batch to see your attendance and timetable.</div>
      </section>`;
    }

    const footer = `<footer class="mut">You need 75% in every subject. Student Chapter Activity (Sat 2 to 5) isn't tracked yet. Saved on this device only.</footer>`;

    app.innerHTML = header + body + footer + sheetHTML(S) + pickerHTML();
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("[data-open-picker],[data-close-picker],[data-div],[data-b],[data-dismiss],[data-cal-nav],[data-day],[data-close-sheet],[data-day-mark],[data-m]");
    if (!t) return;
    e.preventDefault();
    const d = t.dataset;

    if (d.openPicker) {
      pickerOpen = true;
      pickerDiv = st.div;
    } else if (d.closePicker) {
      if (st.div && st.batch) pickerOpen = false;
    } else if ("div" in d) {
      pickerDiv = d.div || null;
    } else if ("b" in d) {
      if (pickerDiv && DIVS[pickerDiv] && DIVS[pickerDiv].batches.includes(d.b)) {
        st.div = pickerDiv;
        st.batch = d.b;
        pickerOpen = false;
        selectedDay = null;
      }
    } else if (d.dismiss) {
      st.welcomeDismissed = true;
    } else if (d.calNav) {
      const idx = MONTHS.indexOf(calMonth) + Number(d.calNav);
      if (idx >= 0 && idx < MONTHS.length) calMonth = MONTHS[idx];
    } else if (d.day) {
      selectedDay = d.day;
    } else if (d.closeSheet) {
      selectedDay = null;
    } else if (d.dayMark && selectedDay) {
      tick();
      for (const b of blocksOn(st.div, st.batch, selectedDay)) {
        if (b.count && ended(b, today, nowH)) {
          b.ids.forEach(k => { st.marks[k] = d.dayMark; });
        }
      }
    } else if (d.m) {
      const s = +d.s;
      const h = +d.h;
      const k0 = st.div + "|" + st.batch + "|" + d.d + "|" + s;
      const cur = st.marks[k0];
      for (let i = 0; i < h; i++) {
        const k = st.div + "|" + st.batch + "|" + d.d + "|" + (s + i);
        if (cur == d.m) delete st.marks[k];
        else st.marks[k] = d.m;
      }
    }

    save();
    render();
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (selectedDay) {
        selectedDay = null;
        render();
      } else if (pickerOpen && st.div && st.batch) {
        pickerOpen = false;
        render();
      }
      return;
    }

    const active = document.activeElement;
    if (!active || !active.dataset || !active.dataset.day) return;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in moves || e.key === "Home" || e.key === "End") {
      const cells = Array.from(document.querySelectorAll(".cal-grid .cal-day"));
      const idx = cells.indexOf(active);
      if (idx < 0) return;
      const nextIdx = e.key === "Home" ? 0 : e.key === "End" ? cells.length - 1 : idx + moves[e.key];
      if (nextIdx >= 0 && nextIdx < cells.length) {
        e.preventDefault();
        cells[nextIdx].focus();
      }
    }
  });

  function checkClock() {
    const prevToday = today;
    const prevNowH = nowH;
    tick();
    if (today !== prevToday) {
      render();
      return;
    }
    const crossed = st.div && st.batch && blocksOn(st.div, st.batch, today)
      .some(b => b.count && b.s + b.h > prevNowH && b.s + b.h <= nowH);
    if (crossed) render();
  }

  // Refresh "today" and lecture end boundaries when returning to the tab and once a minute.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) render();
  });
  setInterval(checkClock, 60 * 1000);

  render();
})();
