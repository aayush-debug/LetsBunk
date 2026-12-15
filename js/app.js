(function () {
  "use strict";

  const { KEY, LEGACY_KEYS, CLEARED_OVERRIDES_KEY, DIVS } = window.LetsBunkData;
  const {
    pad,
    D,
    addDays,
    nowInfo,
    getLecturesForDate,
    mk,
    ended,
    past,
    stats,
    overallStats,
    verdict,
    dayColor,
    emptyState,
    migrateState,
    serializeState,
    parseState,
    mergeBySavedAt,
    migrateLegacyEntries,
    applyOverrideClearMigration,
    overrideFor
  } = window.LetsBunkLogic;

  const MONTHS = ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"];
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DISCLAIMER = "Estimates from your marks and the timetable. Not a guarantee. Your college's records are the official ones.";

  const $ = q => document.querySelector(q);
  let st = emptyState();
  let today;
  let nowH;
  let pickerOpen = false;
  let pickerDiv = null;
  let selectedDay = null;
  let calMonth;

  let saveError = false;
  let saveErrorDismissed = false;
  let corruptNotice = null;
  let persistRequested = false;
  let mutatedAfterBoot = false;
  let heroAnimated = false;

  function svgIcon(name, small) {
    const cls = small ? "ico ico-sm" : "ico";
    if (name === "chevLeft") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5L5.5 8 10 12.5"/></svg>`;
    }
    if (name === "chevRight") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5"/></svg>`;
    }
    if (name === "check") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5L6.5 11.5 12.5 4.5"/></svg>`;
    }
    if (name === "cross") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5"/></svg>`;
    }
    if (name === "half") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.25"/><path d="M8 2.75A5.25 5.25 0 0 0 8 13.25Z" fill="currentColor" stroke="none"/></svg>`;
    }
    if (name === "alert") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.25"/><path d="M8 5.25V8.5M8 10.75v.01"/></svg>`;
    }
    if (name === "dash") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8H12"/></svg>`;
    }
    return "";
  }

  function calSymHTML(dc) {
    if (dc.color === "green") return svgIcon("check", true);
    if (dc.color === "orange") return svgIcon("half", true);
    if (dc.color === "red") return svgIcon("cross", true);
    if (dc.color === "mass") return `<span class="cal-sym-mb">MB</span>`;
    if (dc.color === "cancelled") return svgIcon("dash", true);
    return "";
  }

  function clampMonth(ym) {
    if (ym < MONTHS[0]) return MONTHS[0];
    if (ym > MONTHS[MONTHS.length - 1]) return MONTHS[MONTHS.length - 1];
    return ym;
  }

  function tick() {
    const info = nowInfo();
    today = info.today;
    nowH = info.nowH;
    if (!calMonth) calMonth = st.calMonth ? clampMonth(st.calMonth) : clampMonth(today.slice(0, 7));
  }

  function formatTimeHM(ts) {
    const d = new Date(ts);
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  // IndexedDB single-record mirror ("letsbunk" DB, "state" store, "current" key).
  function idbGet() {
    return new Promise(resolve => {
      try {
        if (typeof indexedDB === "undefined") return resolve(null);
        const req = indexedDB.open("letsbunk", 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("state")) db.createObjectStore("state");
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction("state", "readonly");
            const getReq = tx.objectStore("state").get("current");
            getReq.onsuccess = () => {
              db.close();
              const val = getReq.result;
              if (!val) return resolve(null);
              const parsed = typeof val === "string" ? parseState(val) : parseState(JSON.stringify(val));
              resolve(parsed.ok ? parsed.state : null);
            };
            getReq.onerror = () => {
              db.close();
              resolve(null);
            };
          } catch (e) {
            db.close();
            resolve(null);
          }
        };
      } catch (e) {
        resolve(null);
      }
    });
  }

  function idbSet(stateObj) {
    return new Promise(resolve => {
      try {
        if (typeof indexedDB === "undefined") return resolve(false);
        const req = indexedDB.open("letsbunk", 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("state")) db.createObjectStore("state");
        };
        req.onerror = () => resolve(false);
        req.onblocked = () => resolve(false);
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction("state", "readwrite");
            tx.objectStore("state").put(stateObj, "current");
            tx.oncomplete = () => {
              db.close();
              resolve(true);
            };
            tx.onerror = () => {
              db.close();
              resolve(false);
            };
            tx.onabort = () => {
              db.close();
              resolve(false);
            };
          } catch (e) {
            db.close();
            resolve(false);
          }
        };
      } catch (e) {
        resolve(false);
      }
    });
  }

  function idbGetWithTimeout(ms) {
    return Promise.race([
      idbGet(),
      new Promise(resolve => setTimeout(() => resolve(null), ms))
    ]);
  }

  function writeLocalStorage(json) {
    try {
      localStorage.setItem(KEY, json);
      return true;
    } catch (e) {
      return false;
    }
  }

  function requestPersistBestEffort() {
    if (persistRequested) return;
    persistRequested = true;
    try {
      if (navigator.storage && typeof navigator.storage.persist === "function") {
        navigator.storage.persist().catch(() => {});
      }
    } catch (e) {}
  }

  function save(opts) {
    const isMark = !!(opts && opts.isMark);
    const keepTimestamp = !!(opts && opts.keepTimestamp);
    if (!keepTimestamp) st.savedAt = Date.now();
    st.calMonth = calMonth || st.calMonth;

    let json;
    let payload;
    try {
      json = serializeState(st);
      payload = JSON.parse(json);
    } catch (e) {
      saveError = true;
      saveErrorDismissed = false;
      return;
    }

    const lsOk = writeLocalStorage(json);
    if (!lsOk) {
      saveError = true;
      saveErrorDismissed = false;
    } else if (saveError) {
      saveError = false;
    }

    idbSet(payload).then(idbOk => {
      if (!lsOk && !idbOk && !saveError) {
        saveError = true;
        saveErrorDismissed = false;
        render();
      }
    });

    if (isMark && lsOk) {
      requestPersistBestEffort();
    }
  }

  const label = d => D(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

  function card(b, S, allowMark, overallBelow75) {
    const m = mk(st.marks, b);
    const s = S[b.sub];
    const isMarkable = allowMark && (ended(b, today, nowH) || !!m);

    let tag;
    if (m === "P") {
      tag = `<span class="tag ok">${svgIcon("check", true)}<span>Attended</span></span>`;
    } else if (m === "A") {
      tag = `<span class="tag bad">${svgIcon("cross", true)}<span>Missed</span></span>`;
    } else if (m === "M") {
      tag = `<span class="tag">${svgIcon("dash", true)}<span>Mass bunk, not counted</span></span>`;
    } else if (!past(b, st.marks, today, nowH)) {
      const v = verdict(s, b.h, overallBelow75);
      const cls = v.tone === "bad" ? "tag bad" : v.tone === "warn" ? "tag warn" : "tag";
      const ico = v.tone === "bad" ? svgIcon("cross", true) : v.tone === "warn" ? svgIcon("alert", true) : "";
      tag = `<span class="${cls}">${ico}<span>${v.label}</span></span>`;
    } else {
      tag = `<span class="tag warn">${svgIcon("alert", true)}<span>Unmarked, counts as missed</span></span>`;
    }

    const btn = isMarkable
      ? `<div class="seg">${[["P", "Present", "check"], ["A", "Absent", "cross"], ["M", "Mass bunk", "dash"]].map(([k, t, ico]) =>
          `<button type="button" class="${m == k ? "on" : ""}" data-d="${b.date}" data-s="${b.s}" data-h="${b.h}" data-m="${k}">${m == k ? svgIcon(ico, true) : ""}<span>${t}</span></button>`
        ).join("")}</div>`
      : "";

    const detailParts = [];
    if (b.h > 1) detailParts.push(`Counts as ${b.h} lectures`);
    if (b.fac && b.fac != "-") detailParts.push(b.fac);

    return `<div class="lec-row">
      <div class="lec-main">
        <div class="lec-time">
          <div>${pad(b.s)}:00</div>
          <div>to ${pad(b.s + b.h)}:00</div>
        </div>
        <div class="lec-info">
          <div class="lec-sub">${b.sub}</div>
          ${detailParts.length ? `<div class="lec-detail">${detailParts.join(", ")}</div>` : ""}
        </div>
        <div class="lec-tag">${tag}</div>
      </div>
      ${btn}
    </div>`;
  }

  function subjSortKey(s) {
    if (s.below75) return -s.recover;
    if (s.held > 0) return s.bunksLeft;
    return 1e6 + s.semesterBunks;
  }

  function subjHTML(S) {
    const rows = Object.values(S).sort((a, b) => subjSortKey(a) - subjSortKey(b)).map(s => {
      let tag;
      if (!s.held) {
        tag = `<span class="tag">No data yet</span>`;
      } else if (s.below75) {
        tag = `<span class="tag bad">${svgIcon("cross", true)}<span>Below 75%</span></span>`;
      } else {
        tag = `<span class="tag">about ${s.bunksLeft} bunk${s.bunksLeft === 1 ? "" : "s"} left</span>`;
      }
      const exactPct = s.held ? Math.min(100, (100 * s.att) / s.held).toFixed(2) : "0";
      const rec = s.below75
        ? `Attend the next ${s.recover} lecture${s.recover === 1 ? "" : "s"} in a row to get back to 75%. `
        : "";
      const meta = `${rec}Semester total ${s.total}, miss at most ${s.max}.${s.mass ? " Mass bunks: " + s.mass + "." : ""}${s.unm ? " " + s.unm + " unmarked." : ""}`;
      return `<div class="sub-row">
        <div class="sub-top">
          <span class="sub-name">${s.sub}</span>
          <div class="sub-nums num">
            <span class="sub-frac">${s.held ? s.att + " of " + s.held : "0 of 0"}</span>
            <span class="sub-pct">${s.held ? s.pct + "%" : "&mdash;"}</span>
          </div>
        </div>
        <div class="sub-mid">
          <div class="meter-track meter-sub" aria-hidden="true">
            <div class="meter-fill${s.below75 ? " is-bad" : ""}" style="width: ${exactPct}%"></div>
            <span class="meter-tick" style="left: 75%"></span>
          </div>
          ${tag}
        </div>
        <div class="sub-meta">${meta}</div>
      </div>`;
    }).join("");

    return `<section class="dash-subjects">
      <h2 class="section-heading">Subjects, tightest first</h2>
      <div class="panel list-panel">${rows}</div>
    </section>`;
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
      const dc = dayColor(st.division, st.batch, date, st.marks);
      const cls = `cal-day cal-${dc.color}${date === today ? " cal-today" : ""}${date === selectedDay ? " cal-sel" : ""}`;
      const infoText = dc.reason || dc.color;
      const sym = calSymHTML(dc);
      cells += `<button type="button" class="${cls}" data-day="${date}" aria-label="${label(date)}, ${infoText}">
        <span class="cal-num">${day}</span>
        ${sym ? `<span class="cal-sym" aria-hidden="true">${sym}</span>` : ""}
      </button>`;
    }

    return `<aside class="dash-cal">
      <h2 class="section-heading">Calendar</h2>
      <div class="panel panel-shadow cal-card">
        <div class="cal-head">
          <button type="button" class="btn-ghost" data-cal-nav="-1"${idx <= 0 ? " disabled" : ""} aria-label="Previous month">${svgIcon("chevLeft")}</button>
          <b>${monthLabel}</b>
          <button type="button" class="btn-ghost" data-cal-nav="1"${idx >= MONTHS.length - 1 ? " disabled" : ""} aria-label="Next month">${svgIcon("chevRight")}</button>
        </div>
        <div class="cal-grid" role="grid" aria-label="${monthLabel}">${cells}</div>
        <div class="cal-legend">
          <span class="cal-legend-item"><i class="cal-dot cal-green">${svgIcon("check", true)}</i> Attended</span>
          <span class="cal-legend-item"><i class="cal-dot cal-orange">${svgIcon("half", true)}</i> Half attended</span>
          <span class="cal-legend-item"><i class="cal-dot cal-red">${svgIcon("cross", true)}</i> Missed</span>
          <span class="cal-legend-item"><i class="cal-dot cal-mass">MB</i> Mass bunk</span>
          <span class="cal-legend-item"><i class="cal-dot cal-neutral"></i> Unmarked</span>
          <span class="cal-legend-item"><i class="cal-dot cal-off"></i> Holiday or off</span>
          <span class="cal-legend-item"><i class="cal-dot cal-neutral cal-today"></i> Today</span>
        </div>
      </div>
    </aside>`;
  }

  function next7DaysHTML(S, overallBelow75) {
    let groups = "";
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i);
      const bl = getLecturesForDate(st.division, st.batch, date);
      const dc = dayColor(st.division, st.batch, date, st.marks);
      const dayBody = !bl.length
        ? `<div class="lec-empty">${dc.reason || "No lectures"}</div>`
        : bl.map(b => card(b, S, false, overallBelow75)).join("");
      groups += `<div class="day-group">
        <h3 class="day-label">${label(date)}${date === today ? " (today)" : ""}</h3>
        ${dayBody}
      </div>`;
    }
    return `<section class="dash-next7">
      <h2 class="section-heading">Next 7 days</h2>
      <div class="panel list-panel">${groups}</div>
      <p class="disclaimer">${DISCLAIMER}</p>
    </section>`;
  }

  function sheetHTML(S, overallBelow75) {
    if (!selectedDay) return "";
    const blocks = getLecturesForDate(st.division, st.batch, selectedDay);
    const dc = dayColor(st.division, st.batch, selectedDay, st.marks);
    const isToday = selectedDay === today;
    const isOverridden = !!overrideFor(st.division, selectedDay);
    const heading = `${label(selectedDay)}${isToday ? " (today)" : ""}`;

    let content = isOverridden
      ? `<p class="sheet-note">Revised schedule for this date (circular)</p>`
      : "";
    if (!blocks.length) {
      content += `<p class="mut">${dc.reason || "No lectures"}</p>`;
    } else {
      const endedBlocks = blocks.filter(b => ended(b, today, nowH));
      const hasEnded = endedBlocks.length > 0;
      const endedMarks = endedBlocks.map(b => mk(st.marks, b));
      const wholeDayMark = hasEnded && endedMarks.every(x => x && x === endedMarks[0]) ? endedMarks[0] : null;
      const quick = hasEnded
        ? `<div class="sheet-quick">
             <div class="mut">Mark whole day</div>
             <div class="seg">${[["P", "Present", "check"], ["A", "Absent", "cross"], ["M", "Mass bunk", "dash"]].map(([k, t, ico]) =>
               `<button type="button" class="${wholeDayMark === k ? "on" : ""}" data-day-mark="${k}">${wholeDayMark === k ? svgIcon(ico, true) : ""}<span>${t}</span></button>`
             ).join("")}</div>
           </div>`
        : "";
      const note = isToday && blocks.some(b => !ended(b, today, nowH))
        ? `<p class="sheet-note">Lectures for today become markable once they end.</p>`
        : "";
      content += quick + note + `<div class="panel list-panel sheet-list">${blocks.map(b => card(b, S, true, overallBelow75)).join("")}</div><p class="disclaimer">${DISCLAIMER}</p>`;
    }

    return `<div class="overlay sheet-wrap">
      <div class="overlay-back" data-close-sheet="1"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${heading}">
        <div class="row sheet-head">
          <h2>${heading}</h2>
          <button type="button" class="icon-btn btn-primary" data-close-sheet="1">Done</button>
        </div>
        ${content}
      </div>
    </div>`;
  }

  function pickerHTML() {
    if (!pickerOpen) return "";
    const canClose = !!(st.division && st.batch);
    const divKeys = Object.keys(DIVS);
    const activeDiv = pickerDiv && DIVS[pickerDiv] ? pickerDiv : null;
    const batches = activeDiv ? DIVS[activeDiv].batches : [];

    return `<div class="overlay">
      <div class="overlay-back"${canClose ? ' data-close-picker="1"' : ""}></div>
      <div class="modal" role="dialog" aria-modal="true" aria-label="Pick your division and batch">
        <div class="row">
          <h2>Pick your division &amp; batch</h2>
          ${canClose ? '<button type="button" class="icon-btn" data-close-picker="1">Close</button>' : ""}
        </div>
        <p class="modal-copy">Your timetable, lab, and tutorial slots depend on it.</p>
        <div class="seg seg-picker">${divKeys.map(x => `<button type="button" class="${activeDiv == x ? "on" : ""}" data-div="${x}">${x}</button>`).join("")}</div>
        ${batches.length ? `<div class="seg seg-picker">${batches.map(x => `<button type="button" class="${st.division === activeDiv && st.batch === x ? "on" : ""}" data-b="${x}">${x}</button>`).join("")}</div>` : ""}
      </div>
    </div>`;
  }

  function welcomeCardHTML() {
    if (st.welcomeDismissed) return "";
    return `<div class="panel welcome-card">
      <div class="row">
        <b class="welcome-title">Bunk smart, not blind</b>
        <button type="button" class="icon-btn" data-dismiss="1" aria-label="Dismiss welcome card">Got it</button>
      </div>
      <p class="welcome-copy">Tap any day on this website's calendar to mark what you've attended so your numbers stay real.</p>
    </div>`;
  }

  function noticesHTML() {
    let html = "";
    if (st.overrideNotice) {
      html += `<div class="note"><div class="row"><span>The schedule for Thu 10 Dec (Div B) and Fri 11 Dec (Div A and C) was corrected, so those days were cleared. Please mark them again.</span><button type="button" class="icon-btn" data-dismiss-override="1">Dismiss</button></div></div>`;
    }
    if (corruptNotice) {
      html += `<div class="note note-bad"><div class="row"><span>${corruptNotice}</span><button type="button" class="icon-btn" data-dismiss-corrupt="1">Dismiss</button></div></div>`;
    }
    if (saveError && !saveErrorDismissed) {
      html += `<div class="note note-bad"><div class="row"><span>Your browser isn't letting LetsBunk save your marks, so they'll be lost when you close this tab. Try a normal, non-private window.</span><button type="button" class="icon-btn" data-dismiss-save-err="1">Dismiss</button></div></div>`;
    }
    return html;
  }

  function render() {
    tick();
    const app = $("#app");
    const chipLabel = st.division && st.batch ? `SY Comp-${st.division}, ${st.batch}` : "Pick division &amp; batch";
    const header = `<header><h1 class="wordmark">LetsBunk</h1><button type="button" class="chip" data-open-picker="1">${chipLabel}</button></header>`;

    let body = noticesHTML() + welcomeCardHTML();
    let S = {};
    let ov = { below75: false, held: 0 };
    let didAnimateHero = false;

    if (st.division && st.batch) {
      S = stats(st.division, st.batch, st.marks, today, nowH);
      ov = overallStats(S);

      const exactPct = ov.held ? Math.min(100, (100 * ov.att) / ov.held).toFixed(2) : "0";
      const animateHero = ov.held > 0 && !heroAnimated;
      if (animateHero) didAnimateHero = true;

      let statusBlock = "";
      if (ov.below75) {
        statusBlock = `<p class="hero-status is-bad"><span class="status-dot" aria-hidden="true"></span><span>Your overall attendance is below 75%, so it's not safe to bunk anything right now.</span></p>
          <p class="hero-skip">Lecture hours you can still skip: <b>None right now</b>.</p>`;
      } else if (ov.held) {
        statusBlock = `<p class="hero-skip">You can still skip up to about <b>${ov.skip}</b> lecture hour${ov.skip === 1 ? "" : "s"} right now, spread across subjects.</p>`;
      } else {
        statusBlock = `<p class="hero-skip mut">No lectures have been held yet.</p>`;
      }

      const unmLine = ov.unm
        ? `<p class="hero-unm">${ov.unm} unmarked lecture${ov.unm === 1 ? "" : "s"} count${ov.unm === 1 ? "s" : ""} as missed. Marking ${ov.unm === 1 ? "it" : "them"} may raise this.</p>`
        : "";

      const heroPanel = `<section class="panel panel-shadow hero-panel">
        <div class="sub-heading">Overall attendance</div>
        <div class="big${ov.held ? "" : " big-empty"}">${ov.held ? ov.pct + "%" : "No data yet"}</div>
        <div class="hero-meter-wrap" aria-hidden="true">
          <div class="meter-track meter-hero">
            <div class="meter-fill${ov.below75 ? " is-bad" : ""}${animateHero ? " animate-once" : ""}" style="width: ${exactPct}%"></div>
            <span class="meter-tick" style="left: 75%"></span>
          </div>
          <div class="meter-marker-row">
            <span class="meter-chip">75%</span>
          </div>
        </div>
        ${statusBlock}
        ${unmLine}
        <div class="hero-figures">
          <div class="hero-fig">
            <span class="fig-num">${ov.att}</span>
            <span class="fig-lbl">Lectures attended</span>
          </div>
          <div class="hero-fig">
            <span class="fig-num">${ov.held}</span>
            <span class="fig-lbl">Lectures held</span>
          </div>
          <div class="hero-fig">
            <span class="fig-num">${ov.unm}</span>
            <span class="fig-lbl">Unmarked</span>
          </div>
        </div>
        <p class="hero-note">Mass bunks excluded.</p>
      </section>`;

      body += `<div class="dash-grid">
        ${heroPanel}
        ${calendarHTML()}
        ${next7DaysHTML(S, ov.below75)}
        ${subjHTML(S)}
      </div>`;
    } else {
      body += `<div class="dash-single">
        <section class="panel panel-shadow hero-panel">
          <div class="sub-heading">Overall attendance</div>
          <div class="big big-empty">&mdash;</div>
          <div class="mut">Pick your division and batch to see your attendance and timetable.</div>
        </section>
      </div>`;
    }

    const saveLine = saveError
      ? "Not saved on this device (storage blocked)."
      : st.savedAt
        ? "Saved on this device at " + formatTimeHM(st.savedAt)
        : "Saved on this device only.";

    const footer = `<footer>You need 75% in every subject. Student Chapter Activity (Sat 2 to 5) isn't tracked yet. ${saveLine}</footer>`;

    app.innerHTML = header + body + footer + sheetHTML(S, ov.below75) + pickerHTML();
    if (didAnimateHero) heroAnimated = true;
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("[data-open-picker],[data-close-picker],[data-div],[data-b],[data-dismiss],[data-dismiss-override],[data-dismiss-corrupt],[data-dismiss-save-err],[data-cal-nav],[data-day],[data-close-sheet],[data-day-mark],[data-m]");
    if (!t) return;
    e.preventDefault();
    const d = t.dataset;

    let shouldSave = false;
    let isMarkAction = false;

    if (d.openPicker) {
      pickerOpen = true;
      pickerDiv = st.division;
    } else if (d.closePicker) {
      if (st.division && st.batch) pickerOpen = false;
    } else if ("div" in d) {
      pickerDiv = d.div || null;
    } else if ("b" in d) {
      if (pickerDiv && DIVS[pickerDiv] && DIVS[pickerDiv].batches.includes(d.b)) {
        st.division = pickerDiv;
        st.batch = d.b;
        pickerOpen = false;
        selectedDay = null;
        mutatedAfterBoot = true;
        shouldSave = true;
      }
    } else if (d.dismiss) {
      st.welcomeDismissed = true;
      mutatedAfterBoot = true;
      shouldSave = true;
    } else if (d.dismissOverride) {
      st.overrideNotice = false;
      mutatedAfterBoot = true;
      shouldSave = true;
    } else if (d.dismissCorrupt) {
      corruptNotice = null;
    } else if (d.dismissSaveErr) {
      saveErrorDismissed = true;
    } else if (d.calNav) {
      const idx = MONTHS.indexOf(calMonth) + Number(d.calNav);
      if (idx >= 0 && idx < MONTHS.length) {
        calMonth = MONTHS[idx];
        st.calMonth = calMonth;
        if (st.division && st.batch) {
          mutatedAfterBoot = true;
          shouldSave = true;
        }
      }
    } else if (d.day) {
      selectedDay = d.day;
    } else if (d.closeSheet) {
      selectedDay = null;
    } else if (d.dayMark && selectedDay) {
      tick();
      for (const b of getLecturesForDate(st.division, st.batch, selectedDay)) {
        if (ended(b, today, nowH)) {
          b.ids.forEach(k => { st.marks[k] = d.dayMark; });
        }
      }
      mutatedAfterBoot = true;
      shouldSave = true;
      isMarkAction = true;
    } else if (d.m) {
      const s = +d.s;
      const h = +d.h;
      const k0 = st.division + "|" + st.batch + "|" + d.d + "|" + s;
      const cur = st.marks[k0];
      for (let i = 0; i < h; i++) {
        const k = st.division + "|" + st.batch + "|" + d.d + "|" + (s + i);
        if (cur == d.m) delete st.marks[k];
        else st.marks[k] = d.m;
      }
      mutatedAfterBoot = true;
      shouldSave = true;
      isMarkAction = true;
    }

    if (shouldSave) save({ isMark: isMarkAction });
    render();
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (selectedDay) {
        selectedDay = null;
        render();
      } else if (pickerOpen && st.division && st.batch) {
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
    const crossed = st.division && st.batch && getLecturesForDate(st.division, st.batch, today)
      .some(b => b.s + b.h > prevNowH && b.s + b.h <= nowH);
    if (crossed) render();
  }

  // Refresh "today" and lecture end boundaries when returning to the tab and once a minute.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) render();
  });
  setInterval(checkClock, 60 * 1000);

  function backupClearedOverrides(cleared) {
    if (!cleared || !Object.keys(cleared).length) return;
    try {
      let existing = {};
      const raw = localStorage.getItem(CLEARED_OVERRIDES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.marks === "object" && parsed.marks) existing = parsed.marks;
      }
      localStorage.setItem(CLEARED_OVERRIDES_KEY, JSON.stringify({
        clearedAt: Date.now(),
        marks: { ...existing, ...cleared }
      }));
    } catch (e) {}
  }

  function runOverrideMigration(candidate) {
    const mig = applyOverrideClearMigration(candidate);
    if (mig.didClear) backupClearedOverrides(mig.cleared);
    return mig;
  }

  async function boot() {
    tick();

    let lsRaw = null;
    try {
      lsRaw = localStorage.getItem(KEY);
    } catch (e) {
      lsRaw = null;
    }

    if (lsRaw) {
      const parsed = parseState(lsRaw);
      if (parsed.ok) {
        const lsMig = runOverrideMigration(parsed.state);
        st = lsMig.state;
        calMonth = st.calMonth ? clampMonth(st.calMonth) : clampMonth(today.slice(0, 7));
        pickerOpen = !(st.division && st.batch);
        pickerDiv = st.division;
        if (lsMig.didClear || !parsed.state["overrides-v2"]) {
          save({ keepTimestamp: !lsMig.didClear });
        }
        // Render immediately so returning users never see the picker or an empty dashboard.
        render();

        const idbState = await idbGetWithTimeout(500);
        if (!mutatedAfterBoot) {
          if (idbState) {
            const idbMig = runOverrideMigration(idbState);
            const best = mergeBySavedAt(st, idbMig.state);
            const idbWon = best && (best.savedAt > st.savedAt || (best.savedAt === st.savedAt && Object.keys(best.marks).length > Object.keys(st.marks).length));
            if (idbWon) {
              st = best;
              if (lsMig.didClear || idbMig.didClear) st.overrideNotice = true;
              calMonth = st.calMonth ? clampMonth(st.calMonth) : calMonth;
              pickerOpen = !(st.division && st.batch);
              pickerDiv = st.division;
              save({ keepTimestamp: !idbMig.didClear });
              render();
            } else if (idbMig.didClear || !idbState["overrides-v2"] || !idbState.savedAt || st.savedAt > idbState.savedAt) {
              if (idbMig.didClear && !st.overrideNotice) {
                st.overrideNotice = true;
                save({ keepTimestamp: false });
                render();
              } else {
                idbSet(JSON.parse(serializeState(st)));
              }
            }
          } else {
            idbSet(JSON.parse(serializeState(st)));
          }
        }
        return;
      }

      // Corrupt JSON in localStorage: preserve raw copy before checking IndexedDB mirror.
      const corruptKey = "letsbunk:corrupt:" + Date.now();
      try {
        localStorage.setItem(corruptKey, lsRaw);
      } catch (e) {}

      const idbState = await idbGetWithTimeout(500);
      if (idbState) {
        const mig = runOverrideMigration(idbState);
        st = mig.state;
        calMonth = st.calMonth ? clampMonth(st.calMonth) : clampMonth(today.slice(0, 7));
        pickerOpen = !(st.division && st.batch);
        pickerDiv = st.division;
        corruptNotice = `Saved data in this browser couldn't be read (raw copy kept in ${corruptKey}), so LetsBunk restored your marks from the local mirror.`;
        save({ keepTimestamp: !mig.didClear });
        render();
        return;
      }

      corruptNotice = `Saved data in this browser couldn't be read (raw copy kept in ${corruptKey}). Pick your division and batch to start fresh.`;
      calMonth = clampMonth(today.slice(0, 7));
      pickerOpen = false;
      render();
      return;
    }

    // No "letsbunk:v2" in localStorage: check IndexedDB mirror before showing anything.
    const idbState = await idbGetWithTimeout(500);
    if (idbState) {
      const mig = runOverrideMigration(idbState);
      st = mig.state;
      calMonth = st.calMonth ? clampMonth(st.calMonth) : clampMonth(today.slice(0, 7));
      pickerOpen = !(st.division && st.batch);
      pickerDiv = st.division;
      save({ keepTimestamp: !mig.didClear });
      render();
      return;
    }

    // Neither localStorage v2 nor IDB has data: try migrating legacy keys once, leaving them untouched.
    const legacyTexts = [];
    for (const k of LEGACY_KEYS) {
      try {
        const val = localStorage.getItem(k);
        if (val) legacyTexts.push(val);
      } catch (e) {}
    }
    const migrated = migrateLegacyEntries(legacyTexts);
    if (migrated) {
      const mig = runOverrideMigration(migrated);
      st = mig.state;
      if (!st.savedAt) st.savedAt = Date.now();
      calMonth = st.calMonth ? clampMonth(st.calMonth) : clampMonth(today.slice(0, 7));
      pickerOpen = !(st.division && st.batch);
      pickerDiv = st.division;
      save({ keepTimestamp: true });
      render();
      return;
    }

    // Brand-new visit.
    st = emptyState();
    st["overrides-v2"] = true;
    calMonth = clampMonth(today.slice(0, 7));
    pickerOpen = true;
    pickerDiv = null;
    render();
  }

  boot();
})();
