(function () {
  "use strict";

  const { KEY, LEGACY_KEYS, CLEARED_OVERRIDES_KEY, ACADEMIC_YEARS, BRANCHES, DIVS, DEFAULT_YEAR, DEFAULT_BRANCH } = window.LetsBunkData;
  const {
    pad,
    D,
    addDays,
    nowInfo,
    getYearList,
    getYearCalendar,
    getBranchList,
    getDivisionsForBranch,
    getBatchesForDivision,
    markKey,
    getLecturesForDate,
    hasIlocSlot,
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
    overrideFor,
    isFirstRun,
    applyBrush,
    restoreMarksSnapshot,
    fillUnmarkedPast,
    adjacentLectureDay
  } = window.LetsBunkLogic;

  const MONTHS = ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"];
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DISCLAIMER = "Estimates from your marks and the timetable. Not a guarantee. Your college's records are the official ones.";
  const UI_PREFS_KEY = "letsbunk:ui";

  const $ = q => document.querySelector(q);
  const phoneMQ = typeof window.matchMedia === "function"
    ? window.matchMedia("(max-width: 640px)")
    : { matches: false };
  const isPhone = () => !!phoneMQ.matches;

  let st = emptyState();
  let today;
  let nowH;
  let pickerOpen = false;
  let pickerYear = null;
  let pickerBranch = null;
  let pickerDiv = null;
  let pendingSwitch = null;
  let selectedDay = null;
  let confirmFillOpen = false;
  let calMonth;

  let saveError = false;
  let saveErrorDismissed = false;
  let corruptNotice = null;
  let persistRequested = false;
  let mutatedAfterBoot = false;
  let heroAnimated = false;

  // Phone speed-entry state (does not alter stored v2 schema).
  let quickMarkOn = false;
  let quickBrush = "P";
  const undoStack = [];
  const expandedSubs = new Set();
  let next7Expanded = loadUIPref("next7Expanded", false);
  let toastState = null;
  let toastTimer = null;
  let pushedOverlayHistory = false;
  let swipeStart = null;
  let sheetDragStartY = null;
  let lastSwipeAt = 0;

  function loadUIPref(name, fallback) {
    try {
      const raw = localStorage.getItem(UI_PREFS_KEY);
      if (!raw) return fallback;
      const obj = JSON.parse(raw);
      return obj && typeof obj === "object" && name in obj ? !!obj[name] : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveUIPref(name, val) {
    try {
      const raw = localStorage.getItem(UI_PREFS_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      const next = obj && typeof obj === "object" ? obj : {};
      next[name] = val;
      localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next));
    } catch (e) {}
  }

  function svgIcon(name, small) {
    const cls = small ? "ico ico-sm" : "ico";
    if (name === "chevLeft") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5L5.5 8 10 12.5"/></svg>`;
    }
    if (name === "chevRight") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5"/></svg>`;
    }
    if (name === "chevDown") {
      return `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6L8 10.5 12.5 6"/></svg>`;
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

  function activeYear() {
    const years = getYearList();
    return st.year && years.includes(st.year) ? st.year : (DEFAULT_YEAR || years[0] || "SY");
  }

  function activeMonths() {
    const cal = getYearCalendar(activeYear());
    return (cal && cal.months && cal.months.length) ? cal.months : MONTHS;
  }

  function clampMonth(ym) {
    const months = activeMonths();
    if (ym < months[0]) return months[0];
    if (ym > months[months.length - 1]) return months[months.length - 1];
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

  function showToast(msg, opts) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const ms = (opts && opts.duration) || 2800;
    toastState = { msg, undoPrev: (opts && opts.undoPrev) || null };
    toastTimer = setTimeout(() => {
      toastState = null;
      toastTimer = null;
      render();
    }, ms);
  }

  function clearToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastState = null;
  }

  function activeBranch() {
    const yr = activeYear();
    const list = getBranchList(yr);
    return st.branch && list.includes(st.branch) ? st.branch : (list[0] || DEFAULT_BRANCH);
  }

  function schedOpts() {
    return { attendIloc: st.attendIloc !== false };
  }

  function ilocToggleHTML(context) {
    const on = st.attendIloc !== false;
    return `<button type="button" class="iloc-row${context === "picker" ? " iloc-row-picker" : ""}" role="switch" aria-checked="${on}" data-toggle-iloc="1">
      <span class="iloc-copy">
        <span class="iloc-title">I attend an IL-OC</span>
        <span class="iloc-sub mut">Turn off to exclude IL-OC (3 hrs/wk)</span>
      </span>
      <span class="iloc-switch${on ? " is-on" : ""}" aria-hidden="true"><span class="iloc-thumb"></span></span>
    </button>`;
  }

  function isConfigured() {
    if (!st.year || !getYearList().includes(st.year)) return false;
    if (!st.branch || !getBranchList(st.year).includes(st.branch) || !st.division) return false;
    const divs = getDivisionsForBranch(st.year, st.branch);
    if (!divs.includes(st.division)) return false;
    const batches = getBatchesForDivision(st.year, st.branch, st.division);
    return batches.length === 0 || batches.includes(st.batch);
  }

  function profileLabel(year, branch, div, batch) {
    const yrCfg = year && ACADEMIC_YEARS && ACADEMIC_YEARS[year];
    const bCfg = (yrCfg && yrCfg.branches && yrCfg.branches[branch]) || (BRANCHES && BRANCHES[branch]);
    if (!year || !bCfg || !div) return "Pick year &amp; division";
    const shortB = bCfg.shortLabel || bCfg.label || branch;
    return `${year} ${shortB}-${div}${batch ? ", " + batch : ""}`;
  }

  function hasCloseableModal() {
    return !!(selectedDay || confirmFillOpen || (pickerOpen && isConfigured()));
  }

  function syncOverlayHistoryOnOpen() {
    if (hasCloseableModal() && !pushedOverlayHistory) {
      try {
        history.pushState({ lbOverlay: true }, "");
        pushedOverlayHistory = true;
      } catch (e) {}
    }
  }

  function closeModalUI() {
    selectedDay = null;
    confirmFillOpen = false;
    pendingSwitch = null;
    if (isConfigured()) pickerOpen = false;
    if (pushedOverlayHistory) {
      pushedOverlayHistory = false;
      try {
        history.back();
      } catch (e) {}
    }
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

  function card(b, S, allowMark, overallBelow75, firstRunPhone) {
    const m = mk(st.marks, b);
    const s = S[b.sub];
    const isMarkable = allowMark && (ended(b, today, nowH) || !!m);

    let tag;
    let effectLine = "";
    if (m === "P") {
      tag = `<span class="tag ok">${svgIcon("check", true)}<span>Attended</span></span>`;
    } else if (m === "A") {
      tag = `<span class="tag bad">${svgIcon("cross", true)}<span>Missed</span></span>`;
    } else if (m === "M") {
      tag = `<span class="tag">${svgIcon("dash", true)}<span>Mass bunk, not counted</span></span>`;
    } else if (firstRunPhone) {
      tag = `<span class="tag">${past(b, st.marks, today, nowH) ? "Unmarked" : "Upcoming"}</span>`;
    } else if (!past(b, st.marks, today, nowH)) {
      const v = verdict(s, b.h, overallBelow75);
      const cls = v.tone === "bad" ? "tag bad" : v.tone === "warn" ? "tag warn" : "tag";
      const ico = v.tone === "bad" ? svgIcon("cross", true) : v.tone === "warn" ? svgIcon("alert", true) : "";
      tag = `<span class="${cls}">${ico}<span>${v.label}</span></span>`;
      if (v.effect) effectLine = `<div class="lec-effect">${v.effect}</div>`;
    } else {
      tag = `<span class="tag warn">${svgIcon("alert", true)}<span>Unmarked, counts as missed</span></span>`;
    }

    const btn = isMarkable
      ? `<div class="seg">${[["P", "Present", "check"], ["A", "Absent", "cross"], ["M", "Mass bunk", "dash"]].map(([k, t, ico]) =>
          `<button type="button" class="${m == k ? "on" : ""}" data-d="${b.date}" data-s="${b.s}" data-h="${b.h}" data-m="${k}">${m == k ? svgIcon(ico, true) : ""}<span>${t}</span></button>`
        ).join("")}</div>`
      : "";

    const detailParts = [];
    const facValid = b.fac && b.fac !== "-";
    if (facValid && b.room) {
      detailParts.push(`${b.fac}, ${b.room}`);
    } else if (facValid) {
      detailParts.push(b.fac);
    } else if (b.room) {
      detailParts.push(b.room);
    }
    if (b.h > 1) detailParts.push(`Counts as ${b.h} lectures`);

    return `<div class="lec-row">
      <div class="lec-main">
        <div class="lec-time">
          <div>${pad(b.s)}:00</div>
          <div>to ${pad(b.s + b.h)}:00</div>
        </div>
        <div class="lec-info">
          <div class="lec-sub">${b.sub}</div>
          ${detailParts.length ? `<div class="lec-detail">${detailParts.join(", ")}</div>` : ""}
          ${effectLine}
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

  function subChipsHTML(s) {
    let chips = "";
    if (s.mass) chips += `<span class="meta-chip">${s.mass} mass bunk</span>`;
    if (s.unm) chips += `<span class="meta-chip">${s.unm} unmarked</span>`;
    return chips ? `<span class="meta-chips">${chips}</span>` : "";
  }

  function subjHTML(S, phone, firstRun) {
    const sorted = Object.values(S).sort((a, b) => subjSortKey(a) - subjSortKey(b));
    const showIlocToggle = hasIlocSlot(activeYear(), activeBranch(), st.division);
    const ilocRow = showIlocToggle ? ilocToggleHTML("subjects") : "";

    if (phone) {
      const rows = sorted.map(s => {
        const open = expandedSubs.has(s.sub);
        let tag;
        if (firstRun) {
          tag = `<span class="tag">Not marked yet</span>`;
        } else if (!s.held) {
          tag = `<span class="tag">No data yet</span>`;
        } else if (s.below75) {
          tag = `<span class="tag bad">${svgIcon("cross", true)}<span>Below 75%</span></span>`;
        } else {
          tag = `<span class="tag">about ${s.bunksLeft} bunk${s.bunksLeft === 1 ? "" : "s"} left</span>`;
        }

        const pctDisplay = firstRun || !s.held ? "&mdash;" : s.pct + "%";
        const barPct = firstRun || !s.held ? "0" : Math.min(100, (100 * s.att) / s.held).toFixed(2);
        const barBad = !firstRun && s.below75;
        const rec = !firstRun && s.below75
          ? `<div class="sub-rec">Attend the next ${s.recover} lecture${s.recover === 1 ? "" : "s"} in a row to get back to 75%.</div>`
          : "";
        const details = open
          ? `<div class="sub-details">
              <div class="sub-detail-line">${s.att} of ${s.held} held, semester total ${s.total}, miss at most ${s.max}.${subChipsHTML(s)}</div>
              ${rec}
            </div>`
          : "";

        return `<div class="sub-item${open ? " is-open" : ""}">
          <button type="button" class="sub-toggle" data-toggle-sub="${s.sub}" aria-expanded="${open}">
            <div class="sub-top">
              <span class="sub-name">${s.sub}</span>
              <div class="sub-top-right">
                <span class="sub-pct num">${pctDisplay}</span>
                <span class="sub-chev${open ? " is-open" : ""}">${svgIcon("chevDown", true)}</span>
              </div>
            </div>
            <div class="sub-mid">
              <div class="meter-track meter-sub" aria-hidden="true">
                <div class="meter-fill${barBad ? " is-bad" : ""}" style="width: ${barPct}%"></div>
                <span class="meter-tick" style="left: 75%"></span>
              </div>
              ${tag}
            </div>
          </button>
          ${details}
        </div>`;
      }).join("");

      return `<section class="dash-subjects phone-subjects">
        <h2 class="section-heading">Subjects</h2>
        <div class="panel list-panel">${rows}${ilocRow}</div>
      </section>`;
    }

    const rows = sorted.map(s => {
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
        <div class="sub-meta">${rec}Semester total ${s.total}, miss at most ${s.max}.${subChipsHTML(s)}</div>
      </div>`;
    }).join("");

    return `<section class="dash-subjects">
      <h2 class="section-heading">Subjects, tightest first</h2>
      <div class="panel list-panel">${rows}${ilocRow}</div>
    </section>`;
  }

  function calendarHTML(phone) {
    const months = activeMonths();
    const idx = months.indexOf(calMonth);
    const year = +calMonth.slice(0, 4);
    const month = +calMonth.slice(5, 7);
    const monthLabel = MONTH_NAMES[month - 1] + " " + year;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const firstWd = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const offset = (firstWd + 6) % 7;

    let cells = DOW.map(d => `<div class="cal-dow">${d}</div>`).join("");
    for (let i = 0; i < offset; i++) cells += `<div></div>`;
    const yr = activeYear();
    const br = activeBranch();
    const sOpts = schedOpts();
    for (let day = 1; day <= daysInMonth; day++) {
      const date = calMonth + "-" + pad(day);
      const dc = dayColor(yr, br, st.division, st.batch, date, st.marks, sOpts);
      const cls = `cal-day cal-${dc.color}${date === today ? " cal-today" : ""}${date === selectedDay && !quickMarkOn ? " cal-sel" : ""}`;
      const infoText = dc.reason || dc.color;
      const sym = calSymHTML(dc);
      cells += `<button type="button" class="${cls}" data-day="${date}" aria-label="${label(date)}, ${infoText}">
        <span class="cal-num">${day}</span>
        ${sym ? `<span class="cal-sym" aria-hidden="true">${sym}</span>` : ""}
      </button>`;
    }

    const headRow = phone
      ? `<div class="cal-bar">
          <h2 class="section-heading">Calendar</h2>
          <div class="cal-bar-btns">
            <button type="button" class="icon-btn cal-today-btn" data-jump-today="1">Today</button>
            <button type="button" class="chip qm-pill${quickMarkOn ? " is-active" : ""}" data-toggle-quick="1" aria-pressed="${quickMarkOn}">Quick mark</button>
          </div>
        </div>`
      : `<h2 class="section-heading">Calendar</h2>`;

    return `<aside class="dash-cal">
      ${headRow}
      <div class="panel panel-shadow cal-card">
        <div class="cal-head">
          <button type="button" class="btn-ghost" data-cal-nav="-1"${idx <= 0 ? " disabled" : ""} aria-label="Previous month">${svgIcon("chevLeft")}</button>
          <b>${monthLabel}</b>
          <button type="button" class="btn-ghost" data-cal-nav="1"${idx >= months.length - 1 ? " disabled" : ""} aria-label="Next month">${svgIcon("chevRight")}</button>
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

  function phoneTodayHTML(S, overallBelow75, firstRun) {
    const yr = activeYear();
    const br = activeBranch();
    const sOpts = schedOpts();
    const blocks = getLecturesForDate(yr, br, st.division, st.batch, today, sOpts);
    const dc = dayColor(yr, br, st.division, st.batch, today, st.marks, sOpts);
    const body = !blocks.length
      ? `<div class="lec-empty">${dc.reason || "No lectures today"}</div>`
      : blocks.map(b => card(b, S, true, overallBelow75, firstRun)).join("");
    const pendingToday = blocks.some(b => !ended(b, today, nowH));

    return `<section class="phone-today">
      <div class="phone-sec-head">
        <h2 class="section-heading">Today</h2>
        <span class="mut">${label(today)}</span>
      </div>
      <div class="panel list-panel">${body}</div>
      ${pendingToday ? `<p class="disclaimer">Lectures for today become markable once they end.</p>` : ""}
    </section>`;
  }

  function next7DaysHTML(S, overallBelow75, phone, firstRun) {
    const yr = activeYear();
    const br = activeBranch();
    const sOpts = schedOpts();
    let groups = "";
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i);
      const bl = getLecturesForDate(yr, br, st.division, st.batch, date, sOpts);
      const dc = dayColor(yr, br, st.division, st.batch, date, st.marks, sOpts);
      const dayBody = !bl.length
        ? `<div class="lec-empty">${dc.reason || "No lectures"}</div>`
        : bl.map(b => card(b, S, false, overallBelow75, firstRun)).join("");
      groups += `<div class="day-group">
        <h3 class="day-label">${label(date)}${date === today ? " (today)" : ""}</h3>
        ${dayBody}
      </div>`;
    }

    if (phone) {
      return `<section class="dash-next7 phone-next7">
        <div class="panel list-panel">
          <button type="button" class="collapse-head" data-toggle-next7="1" aria-expanded="${next7Expanded}">
            <span class="collapse-title">Next 7 days</span>
            <span class="collapse-right">
              <span class="mut">${next7Expanded ? "Hide" : "Show"}</span>
              <span class="sub-chev${next7Expanded ? " is-open" : ""}">${svgIcon("chevDown", true)}</span>
            </span>
          </button>
          ${next7Expanded ? `<div class="next7-body">${groups}</div>` : ""}
        </div>
        ${next7Expanded ? `<p class="disclaimer">${DISCLAIMER}</p>` : ""}
      </section>`;
    }

    return `<section class="dash-next7">
      <h2 class="section-heading">Next 7 days</h2>
      <div class="panel list-panel">${groups}</div>
      <p class="disclaimer">${DISCLAIMER}</p>
    </section>`;
  }

  function sheetHTML(S, overallBelow75, phone, firstRun) {
    if (!selectedDay) return "";
    const yr = activeYear();
    const br = activeBranch();
    const sOpts = schedOpts();
    const blocks = getLecturesForDate(yr, br, st.division, st.batch, selectedDay, sOpts);
    const dc = dayColor(yr, br, st.division, st.batch, selectedDay, st.marks, sOpts);
    const isToday = selectedDay === today;
    const isOverridden = !!overrideFor(yr, br, st.division, selectedDay);
    const heading = `${label(selectedDay)}${isToday ? " (today)" : ""}`;
    const prevLectureDay = phone ? adjacentLectureDay(yr, br, st.division, st.batch, selectedDay, -1, sOpts) : null;
    const nextLectureDay = phone ? adjacentLectureDay(yr, br, st.division, st.batch, selectedDay, 1, sOpts) : null;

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
      content += quick + note + `<div class="panel list-panel sheet-list">${blocks.map(b => card(b, S, true, overallBelow75, firstRun)).join("")}</div><p class="disclaimer">${DISCLAIMER}</p>`;
    }

    const headerBar = phone
      ? `<div class="sheet-handle" aria-hidden="true"><span></span></div>
         <div class="row sheet-head">
           <div class="sheet-nav-group">
             <button type="button" class="btn-ghost" data-sheet-nav="-1"${prevLectureDay ? "" : " disabled"} aria-label="Previous lecture day">${svgIcon("chevLeft")}</button>
             <h2 class="sheet-title">${heading}</h2>
             <button type="button" class="btn-ghost" data-sheet-nav="1"${nextLectureDay ? "" : " disabled"} aria-label="Next lecture day">${svgIcon("chevRight")}</button>
           </div>
           <button type="button" class="icon-btn btn-primary" data-close-sheet="1">Done</button>
         </div>`
      : `<div class="row sheet-head">
           <h2>${heading}</h2>
           <button type="button" class="icon-btn btn-primary" data-close-sheet="1">Done</button>
         </div>`;

    return `<div class="overlay sheet-wrap">
      <div class="overlay-back" data-close-sheet="1"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${heading}">
        ${headerBar}
        <div class="sheet-scroll">
          ${content}
        </div>
      </div>
    </div>`;
  }

  function confirmFillHTML(fillCount) {
    if (!confirmFillOpen) return "";
    return `<div class="overlay">
      <div class="overlay-back" data-close-confirm="1"></div>
      <div class="modal confirm-modal" role="dialog" aria-modal="true" aria-label="Confirm marking past lectures">
        <h2>Mark all past days as present</h2>
        <p class="modal-copy">This marks <b>${fillCount}</b> unmarked lecture${fillCount === 1 ? "" : "s"} as present.</p>
        <p class="mut" style="margin: 8px 0 0">Existing marks on any day are never overwritten.</p>
        <div class="confirm-actions">
          <button type="button" class="icon-btn" data-close-confirm="1">Cancel</button>
          <button type="button" class="icon-btn btn-primary" data-confirm-fill="1">Confirm</button>
        </div>
      </div>
    </div>`;
  }

  function quickMarkBarHTML(phone) {
    if (!quickMarkOn || !phone) return "";
    return `<div class="qm-bar" role="region" aria-label="Quick mark toolbar">
      <div class="qm-top">
        <span class="qm-hint">Tap past or today's days to paint</span>
        <div class="qm-actions">
          <button type="button" class="icon-btn" data-qm-undo="1"${undoStack.length ? "" : " disabled"}>Undo</button>
          <button type="button" class="icon-btn btn-primary" data-qm-done="1">Done</button>
        </div>
      </div>
      <div class="qm-brushes" role="radiogroup" aria-label="Brush">
        ${[["P", "Present", "check"], ["A", "Absent", "cross"], ["M", "Mass bunk", "dash"]].map(([k, t, ico]) =>
          `<button type="button" class="qm-brush${quickBrush === k ? " on" : ""}" data-qm-brush="${k}" aria-pressed="${quickBrush === k}">${svgIcon(ico, true)}<span>${t}</span></button>`
        ).join("")}
      </div>
    </div>`;
  }

  function toastHTML(phone) {
    if (!toastState) return "";
    const lift = quickMarkOn && phone ? " is-lifted" : "";
    return `<div class="toast${lift}" role="status" aria-live="polite">
      <span class="toast-msg">${toastState.msg}</span>
      ${toastState.undoPrev ? `<button type="button" class="icon-btn toast-undo" data-toast-undo="1">Undo</button>` : ""}
    </div>`;
  }

  function pickerHTML() {
    if (!pickerOpen) return "";
    const canClose = isConfigured();
    if (pendingSwitch && canClose) {
      return `<div class="overlay">
        <div class="overlay-back" data-close-picker="1"></div>
        <div class="modal confirm-modal" role="dialog" aria-modal="true" aria-label="Confirm changing year, branch, division, or batch">
          <div class="row">
            <h2>Change class?</h2>
            <button type="button" class="icon-btn" data-close-picker="1">Close</button>
          </div>
          <p class="modal-copy">Switch from <b>${profileLabel(st.year, st.branch, st.division, st.batch)}</b> to <b>${profileLabel(pendingSwitch.year, pendingSwitch.branch, pendingSwitch.division, pendingSwitch.batch)}</b>?</p>
          <p class="mut" style="margin: 8px 0 0">Your saved attendance marks are kept on this device and won't be wiped.</p>
          <div class="confirm-actions">
            <button type="button" class="icon-btn" data-cancel-switch="1">Back</button>
            <button type="button" class="icon-btn btn-primary" data-confirm-switch="1">Confirm</button>
          </div>
        </div>
      </div>`;
    }

    const yearKeys = getYearList();
    const activeYr = pickerYear && yearKeys.includes(pickerYear) ? pickerYear : null;
    const branchKeys = activeYr ? getBranchList(activeYr) : [];
    const activeBr = activeYr && pickerBranch && branchKeys.includes(pickerBranch) ? pickerBranch : null;
    const divKeys = activeBr ? getDivisionsForBranch(activeYr, activeBr) : [];
    const activeDiv = activeBr && pickerDiv && divKeys.includes(pickerDiv) ? pickerDiv : null;
    const batches = activeBr && activeDiv ? getBatchesForDivision(activeYr, activeBr, activeDiv) : [];
    const branchLabel = (br) => (ACADEMIC_YEARS[activeYr] && ACADEMIC_YEARS[activeYr].branches[br] && ACADEMIC_YEARS[activeYr].branches[br].label) || br;

    return `<div class="overlay">
      <div class="overlay-back"${canClose ? ' data-close-picker="1"' : ""}></div>
      <div class="modal" role="dialog" aria-modal="true" aria-label="Pick your year, branch, division and batch">
        <div class="row">
          <h2>Set up your timetable</h2>
          ${canClose ? '<button type="button" class="icon-btn" data-close-picker="1">Close</button>' : ""}
        </div>
        <p class="modal-copy">Choose your year, branch, division and batch. Your timetable and lab slots depend on your selection.</p>
        <div class="picker-label">Year</div>
        <div class="seg seg-picker">${yearKeys.map(x => `<button type="button" class="${activeYr === x ? "on" : ""}" data-year="${x}">${x}</button>`).join("")}</div>
        ${branchKeys.length ? `<div class="picker-label">Branch</div><div class="seg seg-picker">${branchKeys.map(x => `<button type="button" class="${activeBr === x ? "on" : ""}" data-branch="${x}">${branchLabel(x)}</button>`).join("")}</div>` : ""}
        ${divKeys.length ? `<div class="picker-label">Division</div><div class="seg seg-picker">${divKeys.map(x => `<button type="button" class="${activeDiv === x ? "on" : ""}" data-div="${x}">${x}</button>`).join("")}</div>` : (activeYr && activeBr ? `<p class="mut" style="margin: 12px 0 0">Timetable for ${activeYr} ${branchLabel(activeBr)} hasn't been added yet.</p>` : "")}
        ${activeYr && activeBr && activeDiv && hasIlocSlot(activeYr, activeBr, activeDiv) ? ilocToggleHTML("picker") : ""}
        ${batches.length ? `<div class="picker-label">Batch</div><div class="seg seg-picker">${batches.map(x => `<button type="button" class="${st.year === activeYr && st.branch === activeBr && st.division === activeDiv && st.batch === x ? "on" : ""}" data-b="${x}">${x}</button>`).join("")}</div>` : ""}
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

  function phoneStatusHTML(ov, firstRun, fillCount, animateHero, exactPct) {
    if (firstRun) {
      return `<section class="panel panel-shadow phone-status phone-first-run">
        <p class="pfr-head">Start here: tap the days you attended.</p>
        ${fillCount > 0 ? `<button type="button" class="icon-btn btn-primary pfr-btn" data-open-fill-confirm="1">Mark all past days as present</button>` : ""}
        <p class="pfr-copy">Then fix the days you missed. Until you mark lectures, every past lecture counts as missed.</p>
      </section>`;
    }

    const line = ov.below75
      ? `<span class="ps-line"><span class="status-dot" aria-hidden="true"></span><span>Below 75%. Not safe to bunk anything right now.</span></span>`
      : ov.held
        ? `<span class="ps-line">You can skip up to about <b>${ov.skip}</b> hr${ov.skip === 1 ? "" : "s"}.</span>`
        : `<span class="ps-line mut">No lectures held yet.</span>`;

    return `<section class="panel panel-shadow phone-status">
      <div class="ps-top">
        <div class="ps-num num">${ov.held ? ov.pct + "%" : "&mdash;"}</div>
        <div class="ps-msg">${line}</div>
        ${ov.unm ? `<span class="tag warn ps-unm">${ov.unm} unmarked</span>` : ""}
      </div>
      <div class="ps-meter-wrap" aria-hidden="true">
        <div class="meter-track meter-phone">
          <div class="meter-fill${ov.below75 ? " is-bad" : ""}${animateHero ? " animate-once" : ""}" style="width: ${exactPct}%"></div>
          <span class="meter-tick" style="left: 75%"></span>
        </div>
        <div class="ps-meter-labels">
          <span class="ps-75-chip num">75%</span>
        </div>
      </div>
    </section>`;
  }

  function render() {
    tick();
    const app = $("#app");
    const phone = isPhone();
    const configured = isConfigured();
    const chipLabel = configured ? profileLabel(st.year, st.branch, st.division, st.batch) : "Pick year &amp; division";
    const header = `<header><h1 class="wordmark">LetsBunk</h1><button type="button" class="chip" data-open-picker="1">${chipLabel}</button></header>`;

    let body = noticesHTML() + (phone ? "" : welcomeCardHTML());
    let S = {};
    let ov = { below75: false, held: 0 };
    let didAnimateHero = false;
    let firstRun = false;
    let fillPreview = { count: 0 };

    if (configured) {
      const yr = activeYear();
      const br = activeBranch();
      const sOpts = schedOpts();
      S = stats(yr, br, st.division, st.batch, st.marks, today, nowH, sOpts);
      ov = overallStats(S);
      firstRun = isFirstRun(yr, br, st.division, st.batch, st.marks);
      if (phone && (firstRun || confirmFillOpen)) {
        fillPreview = fillUnmarkedPast(yr, br, st.division, st.batch, st.marks, today, nowH, sOpts);
      }

      const exactPct = ov.held ? Math.min(100, (100 * ov.att) / ov.held).toFixed(2) : "0";
      const animateHero = ov.held > 0 && !heroAnimated;
      if (animateHero) didAnimateHero = true;

      if (phone) {
        body += `<div class="phone-stack">
          ${phoneStatusHTML(ov, firstRun, fillPreview.count, animateHero, exactPct)}
          ${calendarHTML(true)}
          ${phoneTodayHTML(S, ov.below75, firstRun)}
          ${subjHTML(S, true, firstRun)}
          ${next7DaysHTML(S, ov.below75, true, firstRun)}
        </div>`;
      } else {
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
          ${calendarHTML(false)}
          ${next7DaysHTML(S, ov.below75, false, false)}
          ${subjHTML(S, false, false)}
        </div>`;
      }
    } else {
      body += `<div class="dash-single">
        <section class="panel panel-shadow hero-panel">
          <div class="sub-heading">Overall attendance</div>
          <div class="big big-empty">&mdash;</div>
          <div class="mut">Pick your year, branch, division and batch to see your attendance and timetable.</div>
        </section>
      </div>`;
    }

    const saveLine = saveError
      ? "Not saved on this device (storage blocked)."
      : st.savedAt
        ? "Saved on this device at " + formatTimeHM(st.savedAt)
        : "Saved on this device only.";

    const footer = `<footer>You need 75% in every subject. Student Chapter Activity (Sat 2 to 5) isn't tracked yet. ${saveLine}</footer>`;

    app.classList.toggle("has-qm", !!(quickMarkOn && phone));
    const modalOpen = !!(selectedDay || pickerOpen || confirmFillOpen);
    document.documentElement.classList.toggle("has-modal", modalOpen);
    document.body.classList.toggle("has-modal", modalOpen);

    app.innerHTML = header + body + footer + quickMarkBarHTML(phone) + toastHTML(phone) + sheetHTML(S, ov.below75, phone, firstRun) + confirmFillHTML(fillPreview.count) + pickerHTML();
    if (didAnimateHero) heroAnimated = true;
  }

  function commitSelection(targetYear, targetBranch, targetDiv, targetBatch) {
    st.year = targetYear;
    st.branch = targetBranch;
    st.division = targetDiv;
    st.batch = targetBatch || null;
    calMonth = clampMonth(calMonth || today.slice(0, 7));
    st.calMonth = calMonth;
    undoStack.length = 0;
    expandedSubs.clear();
    clearToast();
    quickMarkOn = false;
    closeModalUI();
    mutatedAfterBoot = true;
    return true;
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("[data-open-picker],[data-close-picker],[data-year],[data-branch],[data-div],[data-b],[data-toggle-iloc],[data-cancel-switch],[data-confirm-switch],[data-dismiss],[data-dismiss-override],[data-dismiss-corrupt],[data-dismiss-save-err],[data-cal-nav],[data-jump-today],[data-toggle-quick],[data-qm-brush],[data-qm-undo],[data-qm-done],[data-day],[data-close-sheet],[data-sheet-nav],[data-day-mark],[data-m],[data-toggle-sub],[data-toggle-next7],[data-open-fill-confirm],[data-close-confirm],[data-confirm-fill],[data-toast-undo]");
    if (!t) return;
    e.preventDefault();
    const d = t.dataset;

    let shouldSave = false;
    let isMarkAction = false;

    if (d.openPicker) {
      if (toastState && !toastState.undoPrev) clearToast();
      pickerOpen = true;
      pickerYear = st.year || null;
      pickerBranch = st.branch || null;
      pickerDiv = st.division || null;
      pendingSwitch = null;
      syncOverlayHistoryOnOpen();
    } else if (d.closePicker) {
      if (isConfigured()) closeModalUI();
    } else if ("year" in d) {
      if (d.year && getYearList().includes(d.year)) {
        pickerYear = d.year;
        pickerBranch = null;
        pickerDiv = null;
        pendingSwitch = null;
      }
    } else if ("branch" in d) {
      if (pickerYear && d.branch && getBranchList(pickerYear).includes(d.branch)) {
        pickerBranch = d.branch;
        pickerDiv = null;
        pendingSwitch = null;
      }
    } else if ("div" in d) {
      if (pickerYear && pickerBranch && getDivisionsForBranch(pickerYear, pickerBranch).includes(d.div)) {
        pickerDiv = d.div;
        const batches = getBatchesForDivision(pickerYear, pickerBranch, pickerDiv);
        if (batches.length === 0) {
          if (!isConfigured()) {
            shouldSave = commitSelection(pickerYear, pickerBranch, pickerDiv, null);
          } else if (st.year === pickerYear && st.branch === pickerBranch && st.division === pickerDiv && !st.batch) {
            closeModalUI();
          } else {
            pendingSwitch = { year: pickerYear, branch: pickerBranch, division: pickerDiv, batch: null };
          }
        }
      }
    } else if ("b" in d) {
      if (pickerYear && pickerBranch && pickerDiv && getBatchesForDivision(pickerYear, pickerBranch, pickerDiv).includes(d.b)) {
        if (!isConfigured()) {
          shouldSave = commitSelection(pickerYear, pickerBranch, pickerDiv, d.b);
        } else if (st.year === pickerYear && st.branch === pickerBranch && st.division === pickerDiv && st.batch === d.b) {
          closeModalUI();
        } else {
          pendingSwitch = { year: pickerYear, branch: pickerBranch, division: pickerDiv, batch: d.b };
        }
      }
    } else if (d.cancelSwitch) {
      pendingSwitch = null;
    } else if (d.confirmSwitch) {
      if (pendingSwitch) {
        shouldSave = commitSelection(pendingSwitch.year, pendingSwitch.branch, pendingSwitch.division, pendingSwitch.batch);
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
      const months = activeMonths();
      const idx = months.indexOf(calMonth) + Number(d.calNav);
      if (idx >= 0 && idx < months.length) {
        calMonth = months[idx];
        st.calMonth = calMonth;
        if (isConfigured()) {
          mutatedAfterBoot = true;
          shouldSave = true;
        }
      }
    } else if (d.jumpToday) {
      tick();
      calMonth = clampMonth(today.slice(0, 7));
      st.calMonth = calMonth;
      if (isConfigured()) {
        mutatedAfterBoot = true;
        shouldSave = true;
      }
    } else if (d.toggleQuick) {
      quickMarkOn = !quickMarkOn;
      if (quickMarkOn) {
        quickBrush = quickBrush || "P";
        selectedDay = null;
      } else if (toastState && !toastState.undoPrev) {
        clearToast();
      }
    } else if (d.qmBrush) {
      quickBrush = d.qmBrush;
    } else if (d.qmUndo) {
      const prev = undoStack.pop();
      if (prev) {
        st.marks = restoreMarksSnapshot(st.marks, prev);
        mutatedAfterBoot = true;
        shouldSave = true;
        isMarkAction = true;
      }
    } else if (d.qmDone) {
      quickMarkOn = false;
      if (toastState && !toastState.undoPrev) clearToast();
    } else if (d.day) {
      if (Date.now() - lastSwipeAt < 350) return;
      if (quickMarkOn && isPhone()) {
        tick();
        const res = applyBrush(activeYear(), activeBranch(), st.division, st.batch, d.day, quickBrush, st.marks, today, nowH, schedOpts());
        if (!res.changed) {
          showToast(res.reason || "No lectures", { duration: 2400 });
        } else {
          undoStack.push(res.prev);
          if (undoStack.length > 25) undoStack.shift();
          st.marks = res.marks;
          mutatedAfterBoot = true;
          shouldSave = true;
          isMarkAction = true;
        }
      } else {
        if (toastState && !toastState.undoPrev) clearToast();
        selectedDay = d.day;
        syncOverlayHistoryOnOpen();
      }
    } else if (d.closeSheet) {
      closeModalUI();
    } else if (d.sheetNav && selectedDay) {
      const nextDay = adjacentLectureDay(activeYear(), activeBranch(), st.division, st.batch, selectedDay, Number(d.sheetNav), schedOpts());
      if (nextDay) {
        selectedDay = nextDay;
        calMonth = clampMonth(nextDay.slice(0, 7));
        st.calMonth = calMonth;
      }
    } else if (d.dayMark && selectedDay) {
      tick();
      for (const b of getLecturesForDate(activeYear(), activeBranch(), st.division, st.batch, selectedDay, schedOpts())) {
        if (ended(b, today, nowH)) {
          b.ids.forEach(k => { st.marks[k] = d.dayMark; });
        }
      }
      mutatedAfterBoot = true;
      shouldSave = true;
      isMarkAction = true;
    } else if (d.m) {
      const yr = activeYear();
      const br = activeBranch();
      const s = +d.s;
      const h = +d.h;
      const k0 = markKey(yr, br, st.division, st.batch, d.d, s);
      const cur = st.marks[k0];
      for (let i = 0; i < h; i++) {
        const k = markKey(yr, br, st.division, st.batch, d.d, s + i);
        if (cur == d.m) delete st.marks[k];
        else st.marks[k] = d.m;
      }
      mutatedAfterBoot = true;
      shouldSave = true;
      isMarkAction = true;
    } else if (d.toggleIloc) {
      st.attendIloc = !(st.attendIloc !== false);
      if (isConfigured()) {
        mutatedAfterBoot = true;
        shouldSave = true;
      }
    } else if (d.toggleSub) {
      if (expandedSubs.has(d.toggleSub)) expandedSubs.delete(d.toggleSub);
      else expandedSubs.add(d.toggleSub);
    } else if (d.toggleNext7) {
      next7Expanded = !next7Expanded;
      saveUIPref("next7Expanded", next7Expanded);
    } else if (d.openFillConfirm) {
      confirmFillOpen = true;
      syncOverlayHistoryOnOpen();
    } else if (d.closeConfirm) {
      closeModalUI();
    } else if (d.confirmFill) {
      tick();
      const res = fillUnmarkedPast(activeYear(), activeBranch(), st.division, st.batch, st.marks, today, nowH, schedOpts());
      closeModalUI();
      if (res.changed) {
        st.marks = res.marks;
        mutatedAfterBoot = true;
        shouldSave = true;
        isMarkAction = true;
        showToast(`Marked ${res.count} lecture${res.count === 1 ? "" : "s"} present.`, {
          duration: 8000,
          undoPrev: res.prev
        });
      }
    } else if (d.toastUndo) {
      if (toastState && toastState.undoPrev) {
        st.marks = restoreMarksSnapshot(st.marks, toastState.undoPrev);
        clearToast();
        mutatedAfterBoot = true;
        shouldSave = true;
        isMarkAction = true;
      }
    }

    if (shouldSave) save({ isMark: isMarkAction });
    render();
  });

  // Calendar horizontal swipe (threshold 50px; ignores vertical scroll swipes).
  document.addEventListener("touchstart", e => {
    const touch = e.touches && e.touches[0];
    if (!touch || e.touches.length !== 1) return;
    if (e.target.closest(".cal-grid")) {
      swipeStart = { x: touch.clientX, y: touch.clientY };
    } else if (e.target.closest(".sheet-handle") || e.target.closest(".sheet-head")) {
      sheetDragStartY = touch.clientY;
    }
  }, { passive: true });

  document.addEventListener("touchend", e => {
    const touch = e.changedTouches && e.changedTouches[0];
    if (!touch) {
      swipeStart = null;
      sheetDragStartY = null;
      return;
    }

    if (swipeStart && isPhone()) {
      const dx = touch.clientX - swipeStart.x;
      const dy = touch.clientY - swipeStart.y;
      swipeStart = null;
      if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        lastSwipeAt = Date.now();
        const months = activeMonths();
        const idx = months.indexOf(calMonth) + (dx < 0 ? 1 : -1);
        if (idx >= 0 && idx < months.length) {
          calMonth = months[idx];
          st.calMonth = calMonth;
          if (isConfigured()) {
            mutatedAfterBoot = true;
            save();
          }
          render();
        }
      }
      return;
    }
    swipeStart = null;

    if (sheetDragStartY != null && selectedDay && isPhone()) {
      const dy = touch.clientY - sheetDragStartY;
      sheetDragStartY = null;
      if (dy >= 68) {
        closeModalUI();
        render();
      }
      return;
    }
    sheetDragStartY = null;
  }, { passive: true });

  window.addEventListener("popstate", () => {
    if (selectedDay || confirmFillOpen || (pickerOpen && isConfigured())) {
      pushedOverlayHistory = false;
      selectedDay = null;
      confirmFillOpen = false;
      pendingSwitch = null;
      if (isConfigured()) pickerOpen = false;
      render();
    } else {
      pushedOverlayHistory = false;
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (selectedDay || confirmFillOpen || (pickerOpen && isConfigured())) {
        closeModalUI();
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

  if (typeof phoneMQ.addEventListener === "function") {
    phoneMQ.addEventListener("change", () => {
      if (!isPhone()) quickMarkOn = false;
      render();
    });
  }

  function checkClock() {
    const prevToday = today;
    const prevNowH = nowH;
    tick();
    if (today !== prevToday) {
      render();
      return;
    }
    const crossed = isConfigured() && getLecturesForDate(activeYear(), activeBranch(), st.division, st.batch, today, schedOpts())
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
        let hadSavedYear = false;
        let hadSavedBranch = false;
        try {
          const parsedRaw = JSON.parse(lsRaw);
          hadSavedYear = !!parsedRaw.year;
          hadSavedBranch = !!parsedRaw.branch;
        } catch (e) {}
        const lsMig = runOverrideMigration(parsed.state);
        st = lsMig.state;
        calMonth = st.calMonth ? clampMonth(st.calMonth) : clampMonth(today.slice(0, 7));
        pickerOpen = !isConfigured();
        pickerYear = st.year;
        pickerBranch = st.branch;
        pickerDiv = st.division;
        if (lsMig.didClear || !parsed.state["overrides-v2"] || (!hadSavedYear && st.year) || (!hadSavedBranch && st.branch)) {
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
              pickerOpen = !isConfigured();
              pickerYear = st.year;
              pickerBranch = st.branch;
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
        pickerOpen = !isConfigured();
        pickerYear = st.year;
        pickerBranch = st.branch;
        pickerDiv = st.division;
        corruptNotice = `Saved data in this browser couldn't be read (raw copy kept in ${corruptKey}), so LetsBunk restored your marks from the local mirror.`;
        save({ keepTimestamp: !mig.didClear });
        render();
        return;
      }

      corruptNotice = `Saved data in this browser couldn't be read (raw copy kept in ${corruptKey}). Pick your year, branch, division and batch to start fresh.`;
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
      pickerOpen = !isConfigured();
      pickerYear = st.year;
      pickerBranch = st.branch;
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
      pickerOpen = !isConfigured();
      pickerYear = st.year;
      pickerBranch = st.branch;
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
    pickerYear = null;
    pickerBranch = null;
    pickerDiv = null;
    render();
  }

  boot();
})();
