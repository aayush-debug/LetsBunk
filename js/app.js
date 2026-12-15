(function () {
  "use strict";

  const { KEY, LEGACY_KEYS, CLEARED_OVERRIDES_KEY, DIVS } = window.LetsBunkData;
  const {
    pad,
    D,
    addDays,
    nowInfo,
    blocksOn,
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
    encodeBackup,
    decodeBackup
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

  let backupCode = "";
  let backupStatus = "";
  let restoreOpen = false;
  let restoreText = "";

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
      tag = `<span class="tag ok">Attended</span>`;
    } else if (m === "A") {
      tag = `<span class="tag bad">Missed</span>`;
    } else if (m === "M") {
      tag = `<span class="tag">Mass bunk, not counted</span>`;
    } else if (!past(b, st.marks, today, nowH)) {
      const v = verdict(s, b.h, overallBelow75);
      const cls = v.tone === "bad" ? "tag bad" : v.tone === "warn" ? "tag warn" : "tag";
      tag = `<span class="${cls}">${v.label}</span>`;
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

  function subjSortKey(s) {
    if (s.below75) return -s.recover;
    if (s.held > 0) return s.bunksLeft;
    return 1e6 + s.semesterBunks;
  }

  function subjHTML(S) {
    return Object.values(S).sort((a, b) => subjSortKey(a) - subjSortKey(b)).map(s => {
      let tag;
      let extra = "";
      if (!s.held) {
        tag = `<span class="tag">No data yet</span>`;
      } else if (s.below75) {
        tag = `<span class="tag bad">Below 75%</span>`;
        extra = `<div class="sub-warn">Attend the next ${s.recover} lecture${s.recover === 1 ? "" : "s"} in a row to get back to 75%</div>`;
      } else {
        const cls = s.bunksLeft < 2 ? " warn" : "";
        tag = `<span class="tag${cls}">about ${s.bunksLeft} bunk${s.bunksLeft === 1 ? "" : "s"} left</span>`;
      }
      const meta = `${s.held ? s.pct + "% attended (" + s.att + " of " + s.held + " held)" : "No lectures held yet"}. Semester total ${s.total}, miss at most ${s.max}.${s.mass ? " Mass bunks: " + s.mass + "." : ""}${s.unm ? " " + s.unm + " unmarked." : ""}`;
      return `<div class="card"><div class="row"><b>${s.sub}</b>${tag}</div>${extra}<div class="mut">${meta}</div></div>`;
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
      const dc = dayColor(st.division, st.batch, date, st.marks);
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

  function next7DaysHTML(S, overallBelow75) {
    let html = `<h3>Next 7 days</h3>`;
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i);
      const bl = blocksOn(st.division, st.batch, date);
      const dc = dayColor(st.division, st.batch, date, st.marks);
      html += `<h3 class="day-label">${label(date)}${date === today ? " (today)" : ""}</h3>`;
      if (!bl.length) {
        html += `<p class="mut">${dc.reason || "No lectures"}</p>`;
      } else {
        html += bl.map(b => card(b, S, false, overallBelow75)).join("");
      }
    }
    html += `<p class="mut disclaimer">${DISCLAIMER}</p>`;
    return html;
  }

  function sheetHTML(S, overallBelow75) {
    if (!selectedDay) return "";
    const blocks = blocksOn(st.division, st.batch, selectedDay);
    const dc = dayColor(st.division, st.batch, selectedDay, st.marks);
    const isToday = selectedDay === today;
    const isOverridden = !!overrideFor(st.division, selectedDay);
    const heading = `${label(selectedDay)}${isToday ? " (today)" : ""}`;

    let content = isOverridden
      ? `<p class="mut" style="margin:8px 0 4px">Revised schedule for this date (circular)</p>`
      : "";
    if (!blocks.length) {
      content += `<p class="mut" style="margin-top:10px">${dc.reason || "No lectures"}</p>`;
    } else {
      const hasEnded = blocks.some(b => ended(b, today, nowH));
      const quick = hasEnded
        ? `<div class="mut" style="margin-top:10px">Mark whole day:</div>
           <div class="seg">${[["P", "Present"], ["A", "Absent"], ["M", "Mass bunk"]].map(([k, t]) =>
             `<button type="button" data-day-mark="${k}">${t}</button>`
           ).join("")}</div>`
        : "";
      const note = isToday && blocks.some(b => !ended(b, today, nowH))
        ? `<p class="mut">Lectures for today become markable once they end.</p>`
        : "";
      content += quick + note + blocks.map(b => card(b, S, true, overallBelow75)).join("") + `<p class="mut disclaimer">${DISCLAIMER}</p>`;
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
    const canClose = !!(st.division && st.batch);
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
        ${batches.length ? `<div class="seg">${batches.map(x => `<button type="button" class="${st.division === activeDiv && st.batch === x ? "on" : ""}" data-b="${x}">${x}</button>`).join("")}</div>` : ""}
        <button type="button" class="link-btn" data-open-restore="1">Restore from a backup instead</button>
      </div>
    </div>`;
  }

  function restorePreviewHTML(text) {
    if (!text.trim()) {
      return `<p class="mut" style="margin-top:10px">Paste a backup code or upload a <code>letsbunk-backup.json</code> file.</p>`;
    }
    const res = decodeBackup(text);
    if (!res.ok) {
      return `<p class="sub-warn" style="margin-top:10px">That doesn't look like a valid LetsBunk backup. Check that you pasted the complete code or file.</p>`;
    }
    const s = res.state;
    const savedInfo = s.savedAt ? ` (saved ${new Date(s.savedAt).toLocaleString("en-IN")})` : "";
    return `<div class="restore-summary">
      <div><b>Division:</b> ${s.division || "Not set"} &middot; <b>Batch:</b> ${s.batch || "Not set"}</div>
      <div style="margin-top:4px"><b>Marked lectures:</b> ${res.markCount}${savedInfo}</div>
      <p class="mut" style="margin:8px 0 10px">Replacing your current data on this device cannot be undone.</p>
      <div class="seg">
        <button type="button" class="icon-btn" data-close-restore="1">Cancel</button>
        <button type="button" class="icon-btn btn-primary" data-confirm-restore="1">Confirm &amp; restore</button>
      </div>
    </div>`;
  }

  function restoreModalHTML() {
    if (!restoreOpen) return "";
    return `<div class="overlay">
      <div class="overlay-back" data-close-restore="1"></div>
      <div class="modal" role="dialog" aria-modal="true" aria-label="Restore backup">
        <div class="row">
          <h2 style="margin:0">Restore backup</h2>
          <button type="button" class="icon-btn" data-close-restore="1">Close</button>
        </div>
        <p class="mut">Paste your backup code or upload <code>letsbunk-backup.json</code>.</p>
        <textarea id="restore-input" class="code-box" rows="4" placeholder="Paste LB2:... backup code or JSON here"></textarea>
        <label class="icon-btn file-btn">
          Choose backup file
          <input type="file" id="restore-file" accept=".json,application/json,text/plain">
        </label>
        <div id="restore-preview">${restorePreviewHTML(restoreText)}</div>
      </div>
    </div>`;
  }

  function backupCardHTML() {
    const codeBlock = backupCode
      ? `<p class="backup-status">${backupStatus}</p><textarea class="code-box" rows="2" readonly aria-label="Backup code">${backupCode}</textarea>`
      : "";
    return `<section class="card backup-card" aria-label="Backup and restore">
      <div class="row">
        <b>Backup &amp; restore</b>
        <div class="backup-btns">
          <button type="button" class="icon-btn" data-backup="1">Backup</button>
          <button type="button" class="icon-btn" data-open-restore="1">Restore</button>
        </div>
      </div>
      ${codeBlock}
      <p class="mut backup-hint">Make a backup now and then — browsers can clear site data if you don't visit for a week.</p>
    </section>`;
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
    const header = `<header><h1>LetsBunk</h1><button type="button" class="chip" data-open-picker="1">${chipLabel}</button></header>`;

    let body = noticesHTML() + welcomeCardHTML();
    let S = {};
    let ov = { below75: false };

    if (st.division && st.batch) {
      S = stats(st.division, st.batch, st.marks, today, nowH);
      ov = overallStats(S);

      if (ov.below75) {
        body += `<p class="note note-bad">Your overall attendance is below 75%, so it's not safe to bunk anything right now.</p>`;
      }

      const skipLine = ov.below75
        ? `<p class="hero-skip">Lecture hours you can still skip: <b>None right now</b>.</p>`
        : ov.held
          ? `<p class="hero-skip">You can still skip up to about <b>${ov.skip}</b> lecture hour${ov.skip === 1 ? "" : "s"} right now, spread across subjects.</p>`
          : "";

      const unmLine = ov.unm
        ? `<p class="hero-unm mut">${ov.unm} unmarked lecture${ov.unm === 1 ? "" : "s"} count${ov.unm === 1 ? "s" : ""} as missed. Marking ${ov.unm === 1 ? "it" : "them"} may raise this.</p>`
        : "";

      const leftCol = `<section class="card hero-card">
        <div class="eyebrow">Overall attendance</div>
        <div class="big${ov.held ? "" : " big-empty"}">${ov.held ? ov.pct + "%" : "No data yet"}</div>
        <div class="mut">${ov.held ? ov.att + " of " + ov.held + " lectures held (mass bunks excluded)" : "No lectures have been held yet"}</div>
        ${unmLine}
        ${skipLine}
      </section>
      <h3>Subjects, tightest first</h3>${subjHTML(S)}`;

      const rightCol = calendarHTML() + next7DaysHTML(S, ov.below75);
      body += `<div class="dash-grid"><div class="col-left">${leftCol}</div><div class="col-right">${rightCol}</div></div>`;
    } else {
      body += `<section class="card hero-card">
        <div class="eyebrow">Overall attendance</div>
        <div class="big big-empty">&mdash;</div>
        <div class="mut">Pick your division and batch to see your attendance and timetable.</div>
      </section>`;
    }

    body += backupCardHTML();

    const saveLine = saveError
      ? "Not saved on this device (storage blocked)."
      : st.savedAt
        ? "Saved on this device at " + formatTimeHM(st.savedAt)
        : "Saved on this device only.";

    const footer = `<footer class="mut">You need 75% in every subject. Student Chapter Activity (Sat 2 to 5) isn't tracked yet. ${saveLine}</footer>`;

    app.innerHTML = header + body + footer + sheetHTML(S, ov.below75) + pickerHTML() + restoreModalHTML();
    const restoreEl = $("#restore-input");
    if (restoreEl && restoreEl.value !== restoreText) restoreEl.value = restoreText;
  }

  async function doBackup() {
    const code = encodeBackup(st);
    const json = serializeState(st);
    backupCode = code;

    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch (e) {}

    if (!copied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (e) {}
    }

    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "letsbunk-backup.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {}

    backupStatus = copied
      ? "Backup code copied to clipboard and letsbunk-backup.json downloaded."
      : "Downloaded letsbunk-backup.json. Copy the backup code below:";
    render();
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("[data-open-picker],[data-close-picker],[data-div],[data-b],[data-dismiss],[data-dismiss-override],[data-dismiss-corrupt],[data-dismiss-save-err],[data-cal-nav],[data-day],[data-close-sheet],[data-day-mark],[data-m],[data-backup],[data-open-restore],[data-close-restore],[data-confirm-restore]");
    if (!t) return;
    e.preventDefault();
    const d = t.dataset;

    if (d.backup) {
      doBackup();
      return;
    }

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
      for (const b of blocksOn(st.division, st.batch, selectedDay)) {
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
    } else if (d.openRestore) {
      restoreOpen = true;
      pickerOpen = false;
      restoreText = "";
    } else if (d.closeRestore) {
      restoreOpen = false;
      if (!st.division || !st.batch) pickerOpen = true;
    } else if (d.confirmRestore) {
      const res = decodeBackup(restoreText);
      if (res.ok) {
        const mig = runOverrideMigration(res.state);
        st = mig.state;
        calMonth = st.calMonth ? clampMonth(st.calMonth) : clampMonth(today.slice(0, 7));
        restoreOpen = false;
        selectedDay = null;
        corruptNotice = null;
        pickerOpen = !(st.division && st.batch);
        pickerDiv = st.division;
        mutatedAfterBoot = true;
        shouldSave = true;
      }
    }

    if (shouldSave) save({ isMark: isMarkAction });
    render();
  });

  document.addEventListener("input", e => {
    if (e.target && e.target.id === "restore-input") {
      restoreText = e.target.value;
      const prev = $("#restore-preview");
      if (prev) prev.innerHTML = restorePreviewHTML(restoreText);
    }
  });

  document.addEventListener("change", e => {
    if (e.target && e.target.id === "restore-file" && e.target.files && e.target.files[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        restoreText = String(reader.result || "");
        const inp = $("#restore-input");
        if (inp) inp.value = restoreText;
        const prev = $("#restore-preview");
        if (prev) prev.innerHTML = restorePreviewHTML(restoreText);
      };
      reader.readAsText(e.target.files[0]);
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (restoreOpen) {
        restoreOpen = false;
        if (!st.division || !st.batch) pickerOpen = true;
        render();
      } else if (selectedDay) {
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
    const crossed = st.division && st.batch && blocksOn(st.division, st.batch, today)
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
        if (lsMig.didClear || !parsed.state.overridesCleared) {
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
            } else if (idbMig.didClear || !idbState.overridesCleared || !idbState.savedAt || st.savedAt > idbState.savedAt) {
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

      corruptNotice = `Saved data in this browser couldn't be read (raw copy kept in ${corruptKey}). Restore a backup below or pick your division and batch.`;
      calMonth = clampMonth(today.slice(0, 7));
      pickerOpen = false; // Let user see the corrupt notice and Restore option directly.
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
    st.overridesCleared = true;
    calMonth = clampMonth(today.slice(0, 7));
    pickerOpen = true;
    pickerDiv = null;
    render();
  }

  boot();
})();
