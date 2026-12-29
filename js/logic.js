(function (root) {
  "use strict";

  const DATA = typeof module === "object" && module.exports
    ? require("./data.js")
    : root.LetsBunkData;

  const {
    START,
    LAST,
    OFF_R,
    CALENDARS,
    ACADEMIC_YEARS,
    TIMETABLES,
    BRANCHES,
    DIVS,
    SCHEDULE_OVERRIDES,
    YEARS,
    DEFAULT_YEAR,
    DEFAULT_BRANCH
  } = DATA;
  const DEF_YEAR = DEFAULT_YEAR || "SY";
  const VALID_MONTHS = ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"];
  const OVERRIDE_CLEAR_PAIRS = new Set(["Computers|B|2026-12-10", "Computers|A|2026-12-11", "Computers|C|2026-12-11"]);

  const pad = n => String(n).padStart(2, "0");
  const D = s => new Date(s + "T00:00:00Z");

  function addDays(s, n) {
    const d = D(s);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  // Returns 1..5 for Saturday occurrence in the month, or 0 if not a Saturday.
  function saturdayOccurrence(date) {
    const d = D(date);
    if (d.getUTCDay() !== 6) return 0;
    return Math.ceil(d.getUTCDate() / 7);
  }

  // The new day starts at 6:00 AM, not midnight.
  // Before 6 AM, "today" is yesterday and all of its lectures are already finished (nowH >= 24).
  function nowInfo(dateObj) {
    const n = dateObj || new Date();
    const shifted = new Date(n.getTime() - 6 * 3600 * 1000);
    const h = n.getHours();
    return {
      today: shifted.getFullYear() + "-" + pad(shifted.getMonth() + 1) + "-" + pad(shifted.getDate()),
      nowH: (h < 6 ? h + 24 : h) + n.getMinutes() / 60
    };
  }

  function buildOffMap(ranges) {
    const map = {};
    for (const [a, b, name] of ranges || []) {
      for (let d = a; d <= b; d = addDays(d, 1)) {
        map[d] = name;
      }
    }
    return map;
  }

  const OFF_BY_YEAR = {};
  for (const [yr, cal] of Object.entries(CALENDARS || {})) {
    OFF_BY_YEAR[yr] = buildOffMap(cal.offRanges);
  }
  const OFF = OFF_BY_YEAR[DEF_YEAR] || buildOffMap(OFF_R);

  function isYearName(x) {
    return !!(x && typeof x === "string" && ACADEMIC_YEARS && Object.prototype.hasOwnProperty.call(ACADEMIC_YEARS, x));
  }

  function getYearList() {
    return ACADEMIC_YEARS ? Object.keys(ACADEMIC_YEARS) : (YEARS || [DEF_YEAR]);
  }

  function getYearCalendar(year) {
    if (CALENDARS && year && CALENDARS[year]) return CALENDARS[year];
    if (CALENDARS && CALENDARS[DEF_YEAR]) return CALENDARS[DEF_YEAR];
    return { start: START, last: LAST, months: VALID_MONTHS, offRanges: OFF_R };
  }

  function getBranchesObj(year) {
    const yr = year || DEF_YEAR;
    if (ACADEMIC_YEARS && ACADEMIC_YEARS[yr]) return ACADEMIC_YEARS[yr].branches || {};
    return yr === DEF_YEAR ? BRANCHES : {};
  }

  function isBranchName(yearOrBranch, maybeBranch) {
    const yr = arguments.length >= 2 && isYearName(yearOrBranch) ? yearOrBranch : DEF_YEAR;
    const br = arguments.length >= 2 && isYearName(yearOrBranch) ? maybeBranch : yearOrBranch;
    const branches = getBranchesObj(yr);
    return !!(br && typeof br === "string" && Object.prototype.hasOwnProperty.call(branches, br));
  }

  function getBranchList(year) {
    return Object.keys(getBranchesObj(year || DEF_YEAR));
  }

  function getDivisionsForBranch(yearOrBranch, maybeBranch) {
    const hasYear = isYearName(yearOrBranch);
    const yr = hasYear ? yearOrBranch : DEF_YEAR;
    const br = hasYear ? maybeBranch : yearOrBranch;
    const b = getBranchesObj(yr)[br];
    return b ? Object.keys(b.divisions || {}) : [];
  }

  function getBatchesForDivision(a, b, c) {
    const hasYear = isYearName(a);
    const yr = hasYear ? a : DEF_YEAR;
    const br = hasYear ? b : a;
    const divKey = hasYear ? c : b;
    const branchCfg = getBranchesObj(yr)[br];
    const div = branchCfg && branchCfg.divisions && branchCfg.divisions[divKey];
    return div ? (div.batches || []) : [];
  }

  function branchStartDate(a, b, c) {
    const hasYear = isYearName(a);
    const yr = hasYear ? a : DEF_YEAR;
    const br = hasYear ? b : a;
    const division = hasYear ? c : b;
    const cal = getYearCalendar(yr);
    const brCfg = getBranchesObj(yr)[br];
    if (!brCfg) return cal.start;
    const div = division && brCfg.divisions && brCfg.divisions[division];
    return (div && div.start) || brCfg.start || cal.start;
  }

  function branchEndDate(a, b, c) {
    const hasYear = isYearName(a);
    const yr = hasYear ? a : DEF_YEAR;
    const br = hasYear ? b : a;
    const division = hasYear ? c : b;
    const cal = getYearCalendar(yr);
    const brCfg = getBranchesObj(yr)[br];
    if (!brCfg) return cal.last;
    const div = division && brCfg.divisions && brCfg.divisions[division];
    if (div && Object.prototype.hasOwnProperty.call(div, "end")) return div.end;
    if (Object.prototype.hasOwnProperty.call(brCfg, "end")) return brCfg.end;
    return cal.last;
  }

  // SY Computers keeps legacy 4-part "div|batch|date|hour" keys; SY other branches use 5-part "branch|div|batch|date|hour";
  // non-SY years (e.g. TY) use 6-part "year|branch|div|batch|date|hour" so marks never collide across years.
  function markKey(...args) {
    let year;
    let branch;
    let division;
    let batch;
    let date;
    let hour;
    if (args.length >= 6) {
      [year, branch, division, batch, date, hour] = args;
    } else {
      year = DEF_YEAR;
      [branch, division, batch, date, hour] = args;
    }
    const yr = year || DEF_YEAR;
    const br = branch || DEFAULT_BRANCH;
    if (yr !== DEF_YEAR) {
      return yr + "|" + br + "|" + division + "|" + (batch || "-") + "|" + date + "|" + hour;
    }
    if (br === DEFAULT_BRANCH) {
      return division + "|" + (batch || "-") + "|" + date + "|" + hour;
    }
    return br + "|" + division + "|" + (batch || "-") + "|" + date + "|" + hour;
  }

  function resolveCtx(args) {
    if (isYearName(args[0])) {
      return {
        year: args[0],
        branch: args[1],
        division: args[2],
        batch: args[3],
        rest: args.slice(4)
      };
    }
    if (isBranchName(DEF_YEAR, args[0])) {
      return {
        year: DEF_YEAR,
        branch: args[0],
        division: args[1],
        batch: args[2],
        rest: args.slice(3)
      };
    }
    return {
      year: DEF_YEAR,
      branch: DEFAULT_BRANCH,
      division: args[0],
      batch: args[1],
      rest: args.slice(2)
    };
  }

  function normalizeOverrideSlot(raw) {
    if (Array.isArray(raw)) {
      const [start, hours, pair] = raw;
      const [sub, fac] = String(pair).split("|");
      return {
        start,
        end: start + hours,
        sub,
        fac: fac || "-",
        room: null,
        type: "lecture",
        batches: "all"
      };
    }
    return {
      start: raw.start,
      end: raw.end,
      sub: raw.sub,
      fac: raw.fac || "-",
      room: raw.room || null,
      type: raw.type || "lecture",
      batches: raw.batches || "all"
    };
  }

  function overrideFor(...args) {
    let year;
    let branch;
    let div;
    let date;
    if (isYearName(args[0])) {
      [year, branch, div, date] = args;
    } else if (isBranchName(DEF_YEAR, args[0])) {
      year = DEF_YEAR;
      [branch, div, date] = args;
    } else {
      year = DEF_YEAR;
      branch = DEFAULT_BRANCH;
      [div, date] = args;
    }
    const offMap = OFF_BY_YEAR[year] || OFF;
    const effStart = branchStartDate(year, branch, div);
    const effEnd = branchEndDate(year, branch, div);
    if (date < effStart || (effEnd && date > effEnd) || offMap[date]) return null;
    const d = D(date);
    const wd = d.getUTCDay();
    if (wd === 0) return null;
    if (wd === 6 && saturdayOccurrence(date) > 4) return null;
    const byDate = SCHEDULE_OVERRIDES && SCHEDULE_OVERRIDES[date];
    if (!byDate) return null;
    if (byDate[year] && byDate[year][branch] && byDate[year][branch][div]) return byDate[year][branch][div];
    if (year === DEF_YEAR) {
      if (byDate[branch] && byDate[branch][div]) return byDate[branch][div];
      if (branch === DEFAULT_BRANCH && Array.isArray(byDate[div])) return byDate[div];
    }
    return null;
  }

  function getLecturesForDate(...args) {
    const ctx = resolveCtx(args);
    const [date, opts] = ctx.rest;
    const year = (opts && opts.year) || ctx.year;
    const branch = (opts && opts.branch) || ctx.branch;
    const division = ctx.division;
    const batch = ctx.batch;

    const branchCfg = getBranchesObj(year)[branch];
    const divData = branchCfg && branchCfg.divisions && branchCfg.divisions[division];
    if (!divData) return [];

    const offMap = OFF_BY_YEAR[year] || OFF;
    const effStart = branchStartDate(year, branch, division);
    const effEnd = branchEndDate(year, branch, division);
    if (date < effStart || (effEnd && date > effEnd) || offMap[date]) return [];

    const batches = divData.batches || [];
    if (batches.length > 0 && !batches.includes(batch)) return [];

    const d = D(date);
    const wd = d.getUTCDay();
    if (wd === 0) return [];
    const satNum = saturdayOccurrence(date);
    if (wd === 6 && satNum > 4) return [];

    const useOverrides = !opts || opts.useOverrides !== false;
    const ov = useOverrides ? overrideFor(year, branch, division, date) : null;
    const batchKey = batches.length > 0 ? batch : "-";
    const batchSched = TIMETABLES && TIMETABLES[year] && TIMETABLES[year][branch] && TIMETABLES[year][branch][division] && TIMETABLES[year][branch][division][batchKey];
    let rawSlots;
    if (ov) {
      rawSlots = ov.map(normalizeOverrideSlot);
    } else if (batchSched) {
      rawSlots = wd === 6
        ? (satNum % 2 ? (batchSched.sat13 || []) : (batchSched.sat24 || []))
        : ((batchSched.weekdays && batchSched.weekdays[wd]) || []);
    } else if (wd === 6) {
      rawSlots = satNum % 2 ? (divData.sat13 || []) : (divData.sat24 || []);
    } else {
      rawSlots = (divData.weekdays && divData.weekdays[wd]) || [];
    }

    const attendIloc = !opts || opts.attendIloc !== false;
    const matching = rawSlots.filter(slot =>
      (attendIloc || slot.sub !== "IL-OC") &&
      (slot.batches === "all" || (batches.length > 0 && Array.isArray(slot.batches) && slot.batches.includes(batch)))
    );
    matching.sort((a, b) => a.start - b.start);

    return matching.map(slot => {
      const h = slot.end - slot.start;
      return {
        date,
        s: slot.start,
        h,
        end: slot.end,
        sub: slot.sub,
        fac: slot.fac || "-",
        room: slot.room || null,
        type: slot.type || "lecture",
        override: !!ov,
        ids: Array.from({ length: h }, (_, i) => markKey(year, branch, division, batch, date, slot.start + i))
      };
    });
  }

  const blocksOn = getLecturesForDate;

  function hasIlocSlot(year, branch, division) {
    const branches = getBranchesObj(year);
    const bCfg = branches && branches[branch];
    const dCfg = bCfg && bCfg.divisions && bCfg.divisions[division];
    if (!dCfg) return false;
    const sampleBatch = dCfg.batches && dCfg.batches.length ? dCfg.batches[0] : null;
    const sampleDates = ["2026-12-12", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];
    for (const d of sampleDates) {
      if (getLecturesForDate(year, branch, division, sampleBatch, d, { attendIloc: true, useOverrides: false }).some(b => b.sub === "IL-OC")) {
        return true;
      }
    }
    return false;
  }

  const mk = (marks, b) => (marks && b && b.ids.length ? marks[b.ids[0]] : undefined);

  function ended(b, today, nowH) {
    return b.date < today || (b.date === today && b.s + b.h <= nowH);
  }

  function past(b, marks, today, nowH) {
    return !!mk(marks, b) || ended(b, today, nowH);
  }

  function computeSubjectMetrics(s) {
    const held = s.held;
    const att = s.att;
    const below75 = held > 0 && 4 * att < 3 * held;
    const recover = Math.max(0, 3 * held - 4 * att);
    const immediateBunks = held > 0 ? Math.max(0, Math.floor((4 * att - 3 * held) / 3)) : 0;
    const max = Math.floor(s.total / 4);
    const semesterBunks = Math.max(0, max - s.miss);
    const bunksLeft = Math.min(immediateBunks, semesterBunks);
    const pct = held ? Math.round((100 * att) / held) : null;
    return {
      ...s,
      done: held,
      max,
      below75,
      recover,
      immediateBunks,
      semesterBunks,
      bunksLeft,
      left: semesterBunks,
      pct
    };
  }

  // Per-subject numbers. Each hour = 1 lecture, labs/tutorials = 2. Mass-bunked lectures are dropped from totals.
  // Unmarked past lectures count as missed until the student marks them.
  function stats(...args) {
    const ctx = resolveCtx(args);
    let [marks, today, nowH, opts] = ctx.rest;
    const year = (opts && opts.year) || ctx.year;
    const branch = (opts && opts.branch) || ctx.branch;
    const div = ctx.division;
    const batch = ctx.batch;

    if (today === undefined || nowH === undefined) {
      const info = nowInfo();
      if (today === undefined) today = info.today;
      if (nowH === undefined) nowH = info.nowH;
    }
    const cal = getYearCalendar(year);
    const effStart = branchStartDate(year, branch, div);
    const mMap = marks || {};
    const S = {};
    for (let d = effStart; d <= cal.last; d = addDays(d, 1)) {
      for (const b of getLecturesForDate(year, branch, div, batch, d, opts)) {
        const s = (S[b.sub] ??= { sub: b.sub, total: 0, att: 0, miss: 0, unm: 0, mass: 0, held: 0 });
        const m = mk(mMap, b);
        if (m === "M") {
          s.mass += b.h;
          continue;
        }
        s.total += b.h;
        if (past(b, mMap, today, nowH)) {
          s.held += b.h;
          if (m === "P") {
            s.att += b.h;
          } else {
            s.miss += b.h;
            if (!m) s.unm += b.h;
          }
        }
      }
    }
    for (const [sub, raw] of Object.entries(S)) {
      S[sub] = computeSubjectMetrics(raw);
    }
    return S;
  }

  function overallStats(S) {
    const list = Object.values(S || {});
    const att = list.reduce((a, s) => a + s.att, 0);
    const held = list.reduce((a, s) => a + s.held, 0);
    const miss = list.reduce((a, s) => a + s.miss, 0);
    const unm = list.reduce((a, s) => a + s.unm, 0);
    const mass = list.reduce((a, s) => a + s.mass, 0);
    const below75 = held > 0 && 4 * att < 3 * held;
    const pct = held ? Math.round((100 * att) / held) : null;
    const skip = below75 ? 0 : list.reduce((a, s) => a + s.bunksLeft, 0);
    return { att, held, done: held, miss, unm, mass, below75, pct, skip };
  }

  function verdict(subj, h, overallBelow75) {
    if (!subj || !subj.held) {
      return { label: "No data yet", tone: "neutral", hasVerdict: false };
    }
    const afterHeld = subj.held + h;
    const afterPct = Math.round((100 * subj.att) / afterHeld);
    const afterBelow75 = 4 * subj.att < 3 * afterHeld;
    const afterPctStr = afterBelow75 && afterPct === 75
      ? (Math.floor((1000 * subj.att) / afterHeld) / 10).toFixed(1) + "%"
      : afterPct + "%";
    const fromPctStr = subj.below75 && subj.pct === 75
      ? (Math.floor((1000 * subj.att) / subj.held) / 10).toFixed(1) + "%"
      : subj.pct + "%";
    const bunksAfter = Math.max(0, subj.bunksLeft - h);
    const recoverAfter = Math.max(0, 3 * afterHeld - 4 * subj.att);

    if (overallBelow75 || subj.below75 || subj.bunksLeft < h) {
      const effect = recoverAfter > 0
        ? `Drops ${fromPctStr} to ${afterPctStr} if skipped; attend ${recoverAfter} in a row to reach 75%.`
        : `Drops ${fromPctStr} to ${afterPctStr} if skipped (overall is below 75%).`;
      return { label: "Not safe to bunk", tone: "bad", hasVerdict: true, effect, canBunk: subj.bunksLeft, afterPct, bunksAfter, recoverAfter };
    }

    const effect = `Drops ${fromPctStr} to ${afterPctStr} if skipped, ${bunksAfter} bunk${bunksAfter === 1 ? "" : "s"} left after.`;
    if (subj.bunksLeft - h < 2) {
      return {
        label: `Can bunk ${subj.bunksLeft}`,
        tone: "warn",
        hasVerdict: true,
        effect,
        canBunk: subj.bunksLeft,
        afterPct,
        bunksAfter
      };
    }
    return {
      label: `Above 75%, about ${subj.bunksLeft} bunks left`,
      tone: "neutral",
      hasVerdict: true,
      effect,
      canBunk: subj.bunksLeft,
      afterPct,
      bunksAfter
    };
  }

  function pastDays(...args) {
    const ctx = resolveCtx(args);
    let [today, asc, opts] = ctx.rest;
    if (today === undefined) today = nowInfo().today;
    const effStart = branchStartDate(ctx.year, ctx.branch, ctx.division);
    const effEnd = branchEndDate(ctx.year, ctx.branch, ctx.division);
    const a = [];
    for (let d = effStart; d <= today && (!effEnd || d <= effEnd); d = addDays(d, 1)) {
      if (getLecturesForDate(ctx.year, ctx.branch, ctx.division, ctx.batch, d, opts).length) a.push(d);
    }
    return asc ? a : a.reverse();
  }

  function dayColor(...args) {
    const ctx = resolveCtx(args);
    const [date, marks, opts] = ctx.rest;
    const blocks = getLecturesForDate(ctx.year, ctx.branch, ctx.division, ctx.batch, date, opts);
    if (!blocks.length) {
      const cal = getYearCalendar(ctx.year);
      const offMap = OFF_BY_YEAR[ctx.year] || OFF;
      const effStart = branchStartDate(ctx.year, ctx.branch, ctx.division);
      const effEnd = branchEndDate(ctx.year, ctx.branch, ctx.division);
      const satNum = saturdayOccurrence(date);
      let reason;
      if (offMap[date]) {
        reason = offMap[date];
      } else if (date < cal.start || (effEnd && date > effEnd)) {
        reason = "Outside term";
      } else if (D(date).getUTCDay() === 0) {
        reason = "Sunday";
      } else if (date < effStart) {
        reason = `Starts ${effStart.slice(8, 10)} Dec`;
      } else if (satNum === 5) {
        reason = "5th Saturday (timetable doesn't specify lectures)";
      } else {
        reason = "No lectures";
      }
      return { color: "off", symbol: "", reason };
    }

    const mMap = marks || {};
    let active = 0;
    let att = 0;
    let miss = 0;
    let mass = 0;

    for (const b of blocks) {
      const m = mk(mMap, b);
      if (m === "M") {
        mass += b.h;
        continue;
      }
      active += b.h;
      if (m === "P") att += b.h;
      else if (m === "A") miss += b.h;
    }

    if (active === 0 && mass > 0) {
      return { color: "mass", symbol: "MB", reason: null };
    }
    if (att === 0 && miss === 0) {
      return { color: "neutral", symbol: "", reason: null };
    }
    if (att === active) {
      return { color: "green", symbol: "✓", reason: null };
    }
    if (miss === active) {
      return { color: "red", symbol: "✕", reason: null };
    }
    return { color: "orange", symbol: "◐", reason: null };
  }

  function emptyState() {
    return {
      v: 2,
      year: null,
      branch: null,
      division: null,
      batch: null,
      attendIloc: true,
      marks: {},
      welcomeDismissed: false,
      calMonth: null,
      savedAt: 0,
      "overrides-v2": false,
      overrideNotice: false
    };
  }

  function migrateMarks(marks) {
    const out = {};
    if (!marks || typeof marks !== "object" || Array.isArray(marks)) return out;
    // Copy valid 6-part ("Year|Branch|Div|Batch|Date|Hour"), 5-part ("Branch|Div|Batch|Date|Hour"), and 4-part SY Computers keys first.
    for (const [k, v] of Object.entries(marks)) {
      if (v !== "P" && v !== "A" && v !== "M") continue;
      const parts = k.split("|");
      if (parts.length === 6) {
        const [yr, br, div, batch, date, hour] = parts;
        const bCfg = isYearName(yr) ? getBranchesObj(yr)[br] : null;
        const dCfg = bCfg && bCfg.divisions && bCfg.divisions[div];
        const bValid = dCfg && ((dCfg.batches || []).length === 0 ? batch === "-" : dCfg.batches.includes(batch));
        if (bValid && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d+$/.test(hour)) {
          out[markKey(yr, br, div, batch === "-" ? null : batch, date, hour)] = v;
        }
      } else if (parts.length === 5) {
        const [br, div, batch, date, hour] = parts;
        const bCfg = getBranchesObj(DEF_YEAR)[br];
        const dCfg = bCfg && bCfg.divisions && bCfg.divisions[div];
        const bValid = dCfg && ((dCfg.batches || []).length === 0 ? batch === "-" : dCfg.batches.includes(batch));
        if (bValid && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d+$/.test(hour)) {
          out[markKey(DEF_YEAR, br, div, batch === "-" ? null : batch, date, hour)] = v;
        }
      } else if (parts.length === 4) {
        const [div, batch, date, hour] = parts;
        if (DIVS[div] && DIVS[div].batches.includes(batch) && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d+$/.test(hour)) {
          out[k] = v;
        }
      }
    }
    // Upgrade 3-part legacy v1 keys ("B1|2026-12-08|10" -> "B|B1|2026-12-08|10").
    for (const [k, v] of Object.entries(marks)) {
      if (v !== "P" && v !== "A" && v !== "M") continue;
      const parts = k.split("|");
      if (parts.length !== 3) continue;
      const [batch, date, hour] = parts;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d+$/.test(hour)) continue;
      const guess = batch && batch[0];
      const div = DIVS[guess] && DIVS[guess].batches.includes(batch) ? guess : "B";
      if (!DIVS[div].batches.includes(batch)) continue;
      const nk = div + "|" + k;
      if (!(nk in out)) out[nk] = v;
    }
    return out;
  }

  function migrateState(raw) {
    const st = emptyState();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return st;

    const rawYear = typeof raw.year === "string" ? raw.year : null;
    const rawBranch = typeof raw.branch === "string" ? raw.branch : null;
    const rawDiv = typeof raw.division === "string" ? raw.division : (typeof raw.div === "string" ? raw.div : null);
    const rawBatch = typeof raw.batch === "string" ? raw.batch : null;
    const hasMarks = !!(raw.marks && typeof raw.marks === "object" && Object.keys(raw.marks).length > 0);

    if (rawYear && isYearName(rawYear)) {
      st.year = rawYear;
    } else if (rawBranch || rawDiv || rawBatch || hasMarks) {
      // Pre-Year saved data belongs to SY so existing users never lose marks.
      st.year = DEF_YEAR;
    }

    const activeBranches = st.year ? getBranchesObj(st.year) : getBranchesObj(DEF_YEAR);
    if (rawBranch && activeBranches[rawBranch]) {
      st.branch = rawBranch;
    } else if ((rawDiv || rawBatch || hasMarks) && (!st.year || st.year === DEF_YEAR)) {
      // Pre-branch-update data belongs to SY Computers.
      st.branch = DEFAULT_BRANCH;
    }

    const activeBranchCfg = st.branch ? activeBranches[st.branch] : null;
    if (activeBranchCfg && rawDiv && activeBranchCfg.divisions && activeBranchCfg.divisions[rawDiv]) {
      st.division = rawDiv;
    }
    if (rawBatch) st.batch = rawBatch;

    if (typeof raw.welcomeDismissed === "boolean") st.welcomeDismissed = raw.welcomeDismissed;
    if (typeof raw.attendIloc === "boolean") st.attendIloc = raw.attendIloc;
    if (typeof raw["overrides-v2"] === "boolean") st["overrides-v2"] = raw["overrides-v2"];
    if (typeof raw.overrideNotice === "boolean") st.overrideNotice = raw.overrideNotice;

    const rawMonth = typeof raw.calMonth === "string" ? raw.calMonth : (typeof raw.month === "string" ? raw.month : null);
    const yearMonths = getYearCalendar(st.year || DEF_YEAR).months || VALID_MONTHS;
    if (rawMonth && yearMonths.includes(rawMonth)) st.calMonth = rawMonth;

    if (typeof raw.savedAt === "number" && Number.isFinite(raw.savedAt) && raw.savedAt >= 0) {
      st.savedAt = raw.savedAt;
    } else if (typeof raw.savedAt === "string") {
      const parsedTs = Date.parse(raw.savedAt);
      if (Number.isFinite(parsedTs) && parsedTs >= 0) st.savedAt = parsedTs;
    }

    st.marks = migrateMarks(raw.marks);

    // Infer division for v1 state where only batch (e.g. "B1") was saved under SY Computers.
    if ((!st.division) && st.batch && (!st.year || st.year === DEF_YEAR) && (!st.branch || st.branch === DEFAULT_BRANCH)) {
      const guess = st.batch[0];
      if (DIVS[guess] && DIVS[guess].batches.includes(st.batch)) {
        st.year = DEF_YEAR;
        st.branch = DEFAULT_BRANCH;
        st.division = guess;
      } else {
        st.batch = null;
      }
    } else if (activeBranchCfg && st.division) {
      const batches = activeBranchCfg.divisions[st.division].batches || [];
      if (batches.length === 0) {
        st.batch = null;
      } else if (st.batch && !batches.includes(st.batch)) {
        st.batch = null;
      }
    } else if (!st.division) {
      st.batch = null;
    }
    return st;
  }

  function isPlainObject(x) {
    return !!x && typeof x === "object" && !Array.isArray(x);
  }

  function serializeState(state) {
    const clean = migrateState(state);
    return JSON.stringify({
      v: 2,
      year: clean.year,
      branch: clean.branch,
      division: clean.division,
      batch: clean.batch,
      attendIloc: clean.attendIloc,
      marks: clean.marks,
      welcomeDismissed: clean.welcomeDismissed,
      calMonth: clean.calMonth,
      savedAt: clean.savedAt,
      "overrides-v2": clean["overrides-v2"],
      overrideNotice: clean.overrideNotice
    });
  }

  function parseState(rawText) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return { ok: false, error: "empty", raw: rawText };
    }
    let raw;
    try {
      raw = JSON.parse(rawText);
    } catch (e) {
      return { ok: false, error: "invalid_json", raw: rawText };
    }
    if (!isPlainObject(raw)) {
      return { ok: false, error: "invalid_shape", raw: rawText };
    }
    const looksLikeState = raw.v === 2 || "year" in raw || "branch" in raw || "division" in raw || "div" in raw || "batch" in raw || "marks" in raw;
    if (!looksLikeState) {
      return { ok: false, error: "unrecognized_format", raw: rawText };
    }
    if ("marks" in raw && raw.marks != null && !isPlainObject(raw.marks)) {
      return { ok: false, error: "invalid_marks", raw: rawText };
    }
    if (raw.year != null && (typeof raw.year !== "string" || !isYearName(raw.year))) {
      return { ok: false, error: "invalid_year", raw: rawText };
    }
    const checkYear = raw.year || DEF_YEAR;
    const yearBranches = getBranchesObj(checkYear);
    if (raw.branch != null && (typeof raw.branch !== "string" || !yearBranches[raw.branch])) {
      return { ok: false, error: "invalid_branch", raw: rawText };
    }
    const checkBranch = raw.branch || DEFAULT_BRANCH;
    const rawDiv = raw.division !== undefined ? raw.division : raw.div;
    if (rawDiv != null && (typeof rawDiv !== "string" || !yearBranches[checkBranch] || !yearBranches[checkBranch].divisions[rawDiv])) {
      return { ok: false, error: "invalid_division", raw: rawText };
    }
    if ("attendIloc" in raw && raw.attendIloc != null && typeof raw.attendIloc !== "boolean") {
      return { ok: false, error: "invalid_attendIloc", raw: rawText };
    }
    const clean = migrateState(raw);
    if (raw.batch != null && clean.batch == null) {
      return { ok: false, error: "invalid_batch", raw: rawText };
    }
    if (raw.marks && Object.keys(raw.marks).length > 0 && Object.keys(clean.marks).length === 0) {
      return { ok: false, error: "invalid_marks", raw: rawText };
    }
    return { ok: true, state: clean };
  }

  function mergeBySavedAt(a, b) {
    const sa = isPlainObject(a) ? migrateState(a) : null;
    const sb = isPlainObject(b) ? migrateState(b) : null;
    if (!sa && !sb) return null;
    if (!sa) return sb;
    if (!sb) return sa;
    if (sa.savedAt !== sb.savedAt) {
      return sa.savedAt > sb.savedAt ? sa : sb;
    }
    const score = s => Object.keys(s.marks).length * 10 + (s.division ? 2 : 0) + (s.welcomeDismissed ? 1 : 0);
    return score(sb) > score(sa) ? sb : sa;
  }

  function migrateLegacyEntries(entries) {
    let best = null;
    for (const rawText of entries || []) {
      if (typeof rawText !== "string" || !rawText.trim()) continue;
      const parsed = parseState(rawText);
      if (!parsed.ok) continue;
      best = mergeBySavedAt(best, parsed.state);
    }
    return best;
  }

  function markDivAndDate(key) {
    const parts = String(key).split("|");
    if (parts.length === 6) {
      return { year: parts[0], branch: parts[1], div: parts[2], date: parts[4] };
    }
    if (parts.length === 5) {
      return { year: DEF_YEAR, branch: parts[0], div: parts[1], date: parts[3] };
    }
    if (parts.length === 4) {
      return { year: DEF_YEAR, branch: DEFAULT_BRANCH, div: parts[0], date: parts[2] };
    }
    if (parts.length === 3) {
      const batch = parts[0];
      const guess = batch && batch[0];
      const div = DIVS[guess] && DIVS[guess].batches.includes(batch) ? guess : "B";
      return { year: DEF_YEAR, branch: DEFAULT_BRANCH, div, date: parts[1] };
    }
    return null;
  }

  // One-time migration: clears SY Computers marks on overridden circular dates (Div B 2026-12-10; Div A & C 2026-12-11)
  // before returning them in `cleared` for backup under CLEARED_OVERRIDES_KEY.
  function applyOverrideClearMigration(rawOrState) {
    const state = migrateState(rawOrState);
    if (state["overrides-v2"]) {
      return { state, cleared: {}, didClear: false };
    }
    const rawMarks = (rawOrState && typeof rawOrState.marks === "object" && !Array.isArray(rawOrState.marks))
      ? rawOrState.marks
      : state.marks;

    const cleared = {};
    const kept = {};
    for (const [k, v] of Object.entries(rawMarks || {})) {
      const info = markDivAndDate(k);
      if (info && info.year === DEF_YEAR && OVERRIDE_CLEAR_PAIRS.has(info.branch + "|" + info.div + "|" + info.date)) {
        cleared[k] = v;
      } else {
        kept[k] = v;
      }
    }

    const didClear = Object.keys(cleared).length > 0;
    const nextState = migrateState({
      ...state,
      marks: kept,
      "overrides-v2": true,
      overrideNotice: state.overrideNotice || didClear
    });
    return { state: nextState, cleared, didClear };
  }

  function isFirstRun(...args) {
    const ctx = resolveCtx(args);
    const [marks] = ctx.rest;
    const year = ctx.year;
    const branch = ctx.branch;
    const division = ctx.division;
    const batch = ctx.batch;

    const bCfg = getBranchesObj(year)[branch];
    const dCfg = bCfg && bCfg.divisions && bCfg.divisions[division];
    if (!dCfg) return true;
    const batches = dCfg.batches || [];
    if (batches.length > 0 && !batches.includes(batch)) return true;

    const prefix = year !== DEF_YEAR
      ? year + "|" + branch + "|" + division + "|" + (batch || "-") + "|"
      : branch === DEFAULT_BRANCH
        ? division + "|" + (batch || "-") + "|"
        : branch + "|" + division + "|" + (batch || "-") + "|";
    for (const [k, v] of Object.entries(marks || {})) {
      if (k.indexOf(prefix) === 0 && (v === "P" || v === "A" || v === "M" || v === "C")) {
        return false;
      }
    }
    return true;
  }

  function applyBrush(...args) {
    const ctx = resolveCtx(args);
    let [date, brush, marks, today, nowH, opts] = ctx.rest;
    if (today === undefined || nowH === undefined) {
      const info = nowInfo();
      if (today === undefined) today = info.today;
      if (nowH === undefined) nowH = info.nowH;
    }
    const nextMarks = { ...(marks || {}) };
    if (brush !== "P" && brush !== "A" && brush !== "M") {
      return { changed: false, blocked: "invalid", reason: "Invalid brush", marks: nextMarks, prev: {} };
    }

    const blocks = getLecturesForDate(ctx.year, ctx.branch, ctx.division, ctx.batch, date, opts);
    if (!blocks.length) {
      const dc = dayColor(ctx.year, ctx.branch, ctx.division, ctx.batch, date, marks, opts);
      return { changed: false, blocked: "off", reason: dc.reason || "No lectures", marks: nextMarks, prev: {} };
    }
    if (date > today) {
      return { changed: false, blocked: "future", reason: "Can't mark future days", marks: nextMarks, prev: {} };
    }

    const endedBlocks = blocks.filter(b => ended(b, today, nowH));
    if (!endedBlocks.length) {
      return { changed: false, blocked: "not-ended", reason: "Lectures for today become markable once they end.", marks: nextMarks, prev: {} };
    }

    const targetIds = endedBlocks.flatMap(b => b.ids);
    const prev = {};
    for (const id of targetIds) {
      prev[id] = Object.prototype.hasOwnProperty.call(nextMarks, id) ? nextMarks[id] : null;
    }

    const allSame = targetIds.every(id => nextMarks[id] === brush);
    if (allSame) {
      for (const id of targetIds) delete nextMarks[id];
      return { changed: true, cleared: true, date, brush, marks: nextMarks, prev, affectedIds: targetIds };
    }

    for (const id of targetIds) nextMarks[id] = brush;
    return { changed: true, cleared: false, date, brush, marks: nextMarks, prev, affectedIds: targetIds };
  }

  function restoreMarksSnapshot(marks, prev) {
    const nextMarks = { ...(marks || {}) };
    for (const [id, val] of Object.entries(prev || {})) {
      if (val == null) delete nextMarks[id];
      else nextMarks[id] = val;
    }
    return nextMarks;
  }

  function fillUnmarkedPast(...args) {
    const ctx = resolveCtx(args);
    let [marks, today, nowH, opts] = ctx.rest;
    if (today === undefined || nowH === undefined) {
      const info = nowInfo();
      if (today === undefined) today = info.today;
      if (nowH === undefined) nowH = info.nowH;
    }
    const effStart = branchStartDate(ctx.year, ctx.branch, ctx.division);
    const effEnd = branchEndDate(ctx.year, ctx.branch, ctx.division);
    const nextMarks = { ...(marks || {}) };
    const prev = {};
    let count = 0;

    for (let d = effStart; d <= today && (!effEnd || d <= effEnd); d = addDays(d, 1)) {
      for (const b of getLecturesForDate(ctx.year, ctx.branch, ctx.division, ctx.batch, d, opts)) {
        if (!ended(b, today, nowH)) continue;
        for (const id of b.ids) {
          if (!nextMarks[id]) {
            prev[id] = null;
            nextMarks[id] = "P";
            count += 1;
          }
        }
      }
    }
    return { count, changed: count > 0, marks: nextMarks, prev };
  }

  function adjacentLectureDay(...args) {
    const ctx = resolveCtx(args);
    const [date, dir, opts] = ctx.rest;
    const cal = getYearCalendar(ctx.year);
    const calEnd = cal.months && cal.months.length ? cal.months[cal.months.length - 1] + "-30" : "2027-04-30";
    const effStart = branchStartDate(ctx.year, ctx.branch, ctx.division);
    const effEnd = branchEndDate(ctx.year, ctx.branch, ctx.division);
    const maxEnd = effEnd || (date > calEnd ? addDays(date, 31) : calEnd);
    const step = dir < 0 ? -1 : 1;
    let d = addDays(date, step);
    while (d >= effStart && d <= maxEnd) {
      if (getLecturesForDate(ctx.year, ctx.branch, ctx.division, ctx.batch, d, opts).length > 0) return d;
      d = addDays(d, step);
    }
    return null;
  }

  const LOGIC = {
    pad,
    D,
    addDays,
    saturdayOccurrence,
    nowInfo,
    OFF,
    OFF_BY_YEAR,
    getYearList,
    getYearCalendar,
    getBranchList,
    getDivisionsForBranch,
    getBatchesForDivision,
    branchStartDate,
    branchEndDate,
    markKey,
    getLecturesForDate,
    blocksOn,
    hasIlocSlot,
    mk,
    ended,
    past,
    computeSubjectMetrics,
    stats,
    overallStats,
    verdict,
    pastDays,
    dayColor,
    emptyState,
    migrateMarks,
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
  };

  if (typeof module === "object" && module.exports) {
    module.exports = LOGIC;
  } else {
    root.LetsBunkLogic = LOGIC;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
