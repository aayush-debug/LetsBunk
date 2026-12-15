(function (root) {
  "use strict";

  const DATA = typeof module === "object" && module.exports
    ? require("./data.js")
    : root.LetsBunkData;

  const { START, LAST, OFF_R, DIVS } = DATA;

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

  function blocksOn(div, batch, date) {
    if (date < START || date > LAST || OFF[date]) return [];
    const divData = DIVS[div];
    if (!divData) return [];
    const bi = divData.batches.indexOf(batch);
    if (bi < 0) return [];

    const d = D(date);
    const wd = d.getUTCDay();
    if (wd === 0) return [];

    let t;
    if (wd === 6) {
      const n = Math.ceil(d.getUTCDate() / 7);
      if (n > 4) return [];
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
        count: sub !== "Placement Activity",
        ids: Array.from({ length: h }, (_, i) => div + "|" + batch + "|" + date + "|" + (s + i))
      };
    });
  }

  const mk = (marks, b) => (marks && b && b.ids.length ? marks[b.ids[0]] : undefined);

  function ended(b, today, nowH) {
    return b.date < today || (b.date === today && b.s + b.h <= nowH);
  }

  function past(b, marks, today, nowH) {
    return !!mk(marks, b) || ended(b, today, nowH);
  }

  // Per-subject numbers. Each hour = 1 lecture, labs = 2. Mass-bunked lectures are dropped from the total.
  // Unmarked past lectures count as missed until the student marks them.
  function stats(div, batch, marks, today, nowH) {
    if (today === undefined || nowH === undefined) {
      const info = nowInfo();
      if (today === undefined) today = info.today;
      if (nowH === undefined) nowH = info.nowH;
    }
    const mMap = marks || {};
    const S = {};
    for (let d = START; d <= LAST; d = addDays(d, 1)) {
      for (const b of blocksOn(div, batch, d)) {
        if (!b.count) continue;
        const s = (S[b.sub] ??= { sub: b.sub, total: 0, att: 0, miss: 0, unm: 0, mass: 0, done: 0 });
        const m = mk(mMap, b);
        if (m === "M") {
          s.mass += b.h;
          continue;
        }
        s.total += b.h;
        if (past(b, mMap, today, nowH)) {
          s.done += b.h;
          if (m === "P") {
            s.att += b.h;
          } else {
            s.miss += b.h;
            if (!m) s.unm += b.h;
          }
        }
      }
    }
    for (const s of Object.values(S)) {
      s.max = Math.floor(s.total / 4);
      s.left = s.max - s.miss;
      s.pct = s.done ? Math.round((100 * s.att) / s.done) : null;
    }
    return S;
  }

  function pastDays(div, batch, today, asc) {
    if (today === undefined) today = nowInfo().today;
    const a = [];
    for (let d = START; d <= today && d <= LAST; d = addDays(d, 1)) {
      if (blocksOn(div, batch, d).length) a.push(d);
    }
    return asc ? a : a.reverse();
  }

  function dayColor(div, batch, date, marks) {
    const blocks = blocksOn(div, batch, date);
    if (!blocks.length) {
      const reason = OFF[date] || (D(date).getUTCDay() === 0 ? "Sunday" : date < START || date > LAST ? "Outside term" : "No lectures");
      return { color: "off", symbol: "", reason };
    }

    const counted = blocks.filter(b => b.count);
    if (!counted.length) {
      return { color: "off", symbol: "", reason: "No counted lectures" };
    }

    const mMap = marks || {};
    let active = 0;
    let att = 0;
    let miss = 0;
    let mass = 0;

    for (const b of counted) {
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

  function migrateMarks(marks) {
    const out = {};
    if (!marks || typeof marks !== "object") return out;
    // Copy new-format keys first so they take precedence over any stale legacy duplicate.
    for (const [k, v] of Object.entries(marks)) {
      if (k.split("|").length !== 3) out[k] = v;
    }
    for (const [k, v] of Object.entries(marks)) {
      const parts = k.split("|");
      if (parts.length !== 3) continue;
      const batch = parts[0];
      const guess = batch && batch[0];
      const div = DIVS[guess] && DIVS[guess].batches.includes(batch) ? guess : "B";
      const nk = div + "|" + k;
      if (!(nk in out)) out[nk] = v;
    }
    return out;
  }

  function migrateState(raw) {
    const st = { div: null, batch: null, marks: {}, welcomeDismissed: false };
    if (!raw || typeof raw !== "object") return st;
    if (typeof raw.div === "string" && DIVS[raw.div]) st.div = raw.div;
    if (typeof raw.batch === "string") st.batch = raw.batch;
    if (typeof raw.welcomeDismissed === "boolean") st.welcomeDismissed = raw.welcomeDismissed;
    st.marks = migrateMarks(raw.marks);

    // Infer division for v1 state where only batch (e.g. "B1") was saved.
    if (!st.div && st.batch) {
      const guess = st.batch[0];
      if (DIVS[guess] && DIVS[guess].batches.includes(st.batch)) {
        st.div = guess;
      } else {
        st.batch = null;
      }
    } else if (st.div && st.batch && !DIVS[st.div].batches.includes(st.batch)) {
      st.batch = null;
    }
    return st;
  }

  const LOGIC = {
    pad,
    D,
    addDays,
    nowInfo,
    OFF,
    blocksOn,
    mk,
    ended,
    past,
    stats,
    pastDays,
    dayColor,
    migrateMarks,
    migrateState
  };

  if (typeof module === "object" && module.exports) {
    module.exports = LOGIC;
  } else {
    root.LetsBunkLogic = LOGIC;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
