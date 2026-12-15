(function (root) {
  "use strict";

  const DATA = typeof module === "object" && module.exports
    ? require("./data.js")
    : root.LetsBunkData;

  const { START, LAST, OFF_R, DIVS, SCHEDULE_OVERRIDES } = DATA;
  const VALID_MONTHS = ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"];
  const OVERRIDE_CLEAR_PAIRS = new Set(["B|2026-12-10", "A|2026-12-11", "C|2026-12-11"]);

  const pad = n => String(n).padStart(2, "0");
  const D = s => new Date(s + "T00:00:00Z");

  function addDays(s, n) {
    const d = D(s);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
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

  const OFF = {};
  for (const [a, b, name] of OFF_R) {
    for (let d = a; d <= b; d = addDays(d, 1)) {
      OFF[d] = name;
    }
  }

  function overrideFor(div, date) {
    if (date < START || date > LAST || OFF[date]) return null;
    const d = D(date);
    const wd = d.getUTCDay();
    if (wd === 0) return null;
    if (wd === 6 && Math.ceil(d.getUTCDate() / 7) > 4) return null;
    const byDate = SCHEDULE_OVERRIDES && SCHEDULE_OVERRIDES[date];
    return (byDate && byDate[div]) || null;
  }

  function getLecturesForDate(division, batch, date, opts) {
    if (date < START || date > LAST || OFF[date]) return [];
    const divData = DIVS[division];
    if (!divData) return [];
    const bi = divData.batches.indexOf(batch);
    if (bi < 0) return [];

    const d = D(date);
    const wd = d.getUTCDay();
    if (wd === 0) return [];
    if (wd === 6 && Math.ceil(d.getUTCDate() / 7) > 4) return [];

    const useOverrides = !opts || opts.useOverrides !== false;
    const ov = useOverrides ? overrideFor(division, date) : null;
    let t;
    if (ov) {
      t = ov;
    } else if (wd === 6) {
      const n = Math.ceil(d.getUTCDate() / 7);
      t = [...divData.sat, ...(n % 2 ? divData.sat13 : divData.sat24)];
    } else {
      t = divData.tt[wd] || [];
    }

    return t.map(([s, h, ...x]) => {
      const [sub, fac] = (x.length > 1 ? x[bi] : x[0]).split("|");
      return {
        date,
        s,
        h,
        sub,
        fac,
        override: !!ov,
        ids: Array.from({ length: h }, (_, i) => division + "|" + batch + "|" + date + "|" + (s + i))
      };
    });
  }

  const blocksOn = getLecturesForDate;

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

  // Per-subject numbers. Each hour = 1 lecture, labs = 2. Mass-bunked lectures are dropped from the total.
  // Unmarked past lectures count as missed until the student marks them.
  function stats(div, batch, marks, today, nowH, opts) {
    if (today === undefined || nowH === undefined) {
      const info = nowInfo();
      if (today === undefined) today = info.today;
      if (nowH === undefined) nowH = info.nowH;
    }
    const mMap = marks || {};
    const S = {};
    for (let d = START; d <= LAST; d = addDays(d, 1)) {
      for (const b of getLecturesForDate(div, batch, d, opts)) {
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

  function pastDays(div, batch, today, asc) {
    if (today === undefined) today = nowInfo().today;
    const a = [];
    for (let d = START; d <= today && d <= LAST; d = addDays(d, 1)) {
      if (getLecturesForDate(div, batch, d).length) a.push(d);
    }
    return asc ? a : a.reverse();
  }

  function dayColor(div, batch, date, marks) {
    const blocks = getLecturesForDate(div, batch, date);
    if (!blocks.length) {
      const reason = OFF[date] || (D(date).getUTCDay() === 0 ? "Sunday" : date < START || date > LAST ? "Outside term" : "No lectures");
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
      division: null,
      batch: null,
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
    // Copy valid 4-part keys first so they take precedence over stale legacy keys.
    for (const [k, v] of Object.entries(marks)) {
      if (v !== "P" && v !== "A" && v !== "M") continue;
      const parts = k.split("|");
      if (parts.length === 4) {
        const [div, batch, date, hour] = parts;
        if (DIVS[div] && DIVS[div].batches.includes(batch) && /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d+$/.test(hour)) {
          out[k] = v;
        }
      }
    }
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

    const rawDiv = typeof raw.division === "string" ? raw.division : (typeof raw.div === "string" ? raw.div : null);
    if (rawDiv && DIVS[rawDiv]) st.division = rawDiv;
    if (typeof raw.batch === "string") st.batch = raw.batch;
    if (typeof raw.welcomeDismissed === "boolean") st.welcomeDismissed = raw.welcomeDismissed;
    if (typeof raw["overrides-v2"] === "boolean") st["overrides-v2"] = raw["overrides-v2"];
    if (typeof raw.overrideNotice === "boolean") st.overrideNotice = raw.overrideNotice;

    const rawMonth = typeof raw.calMonth === "string" ? raw.calMonth : (typeof raw.month === "string" ? raw.month : null);
    if (rawMonth && VALID_MONTHS.includes(rawMonth)) st.calMonth = rawMonth;

    if (typeof raw.savedAt === "number" && Number.isFinite(raw.savedAt) && raw.savedAt >= 0) {
      st.savedAt = raw.savedAt;
    } else if (typeof raw.savedAt === "string") {
      const parsedTs = Date.parse(raw.savedAt);
      if (Number.isFinite(parsedTs) && parsedTs >= 0) st.savedAt = parsedTs;
    }

    st.marks = migrateMarks(raw.marks);

    // Infer division for v1 state where only batch (e.g. "B1") was saved.
    if (!st.division && st.batch) {
      const guess = st.batch[0];
      if (DIVS[guess] && DIVS[guess].batches.includes(st.batch)) {
        st.division = guess;
      } else {
        st.batch = null;
      }
    } else if (st.division && st.batch && !DIVS[st.division].batches.includes(st.batch)) {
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
      division: clean.division,
      batch: clean.batch,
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
    const looksLikeState = raw.v === 2 || "division" in raw || "div" in raw || "batch" in raw || "marks" in raw;
    if (!looksLikeState) {
      return { ok: false, error: "unrecognized_format", raw: rawText };
    }
    if ("marks" in raw && raw.marks != null && !isPlainObject(raw.marks)) {
      return { ok: false, error: "invalid_marks", raw: rawText };
    }
    const rawDiv = raw.division !== undefined ? raw.division : raw.div;
    if (rawDiv != null && (typeof rawDiv !== "string" || !DIVS[rawDiv])) {
      return { ok: false, error: "invalid_division", raw: rawText };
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
    const score = s => Object.keys(s.marks).length * 10 + (s.division && s.batch ? 2 : 0) + (s.welcomeDismissed ? 1 : 0);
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
    if (parts.length === 4) {
      return { div: parts[0], date: parts[2] };
    }
    if (parts.length === 3) {
      const batch = parts[0];
      const guess = batch && batch[0];
      const div = DIVS[guess] && DIVS[guess].batches.includes(batch) ? guess : "B";
      return { div, date: parts[1] };
    }
    return null;
  }

  // One-time migration: clears marks on overridden circular dates (Div B 2026-12-10; Div A & C 2026-12-11)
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
      if (info && OVERRIDE_CLEAR_PAIRS.has(info.div + "|" + info.date)) {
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

  function isFirstRun(division, batch, marks) {
    if (!division || !batch || !DIVS[division] || !DIVS[division].batches.includes(batch)) {
      return true;
    }
    const prefix = division + "|" + batch + "|";
    for (const [k, v] of Object.entries(marks || {})) {
      if (k.indexOf(prefix) === 0 && (v === "P" || v === "A" || v === "M" || v === "C")) {
        return false;
      }
    }
    return true;
  }

  function applyBrush(division, batch, date, brush, marks, today, nowH) {
    if (today === undefined || nowH === undefined) {
      const info = nowInfo();
      if (today === undefined) today = info.today;
      if (nowH === undefined) nowH = info.nowH;
    }
    const nextMarks = { ...(marks || {}) };
    if (brush !== "P" && brush !== "A" && brush !== "M") {
      return { changed: false, blocked: "invalid", reason: "Invalid brush", marks: nextMarks, prev: {} };
    }

    const blocks = getLecturesForDate(division, batch, date);
    if (!blocks.length) {
      const dc = dayColor(division, batch, date, marks);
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

  function fillUnmarkedPast(division, batch, marks, today, nowH) {
    if (today === undefined || nowH === undefined) {
      const info = nowInfo();
      if (today === undefined) today = info.today;
      if (nowH === undefined) nowH = info.nowH;
    }
    const nextMarks = { ...(marks || {}) };
    const prev = {};
    let count = 0;

    for (let d = START; d <= today && d <= LAST; d = addDays(d, 1)) {
      for (const b of getLecturesForDate(division, batch, d)) {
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

  function adjacentLectureDay(division, batch, date, dir) {
    const step = dir < 0 ? -1 : 1;
    let d = addDays(date, step);
    while (d >= START && d <= LAST) {
      if (getLecturesForDate(division, batch, d).length > 0) return d;
      d = addDays(d, step);
    }
    return null;
  }

  const LOGIC = {
    pad,
    D,
    addDays,
    nowInfo,
    OFF,
    getLecturesForDate,
    blocksOn,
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
