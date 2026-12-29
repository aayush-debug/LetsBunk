"use strict";

const assert = require("assert").strict;
const fs = require("fs");
const path = require("path");
const DATA = require("../js/data.js");
const LOGIC = require("../js/logic.js");

const { START, LAST, YEARS, CALENDARS, ACADEMIC_YEARS, TIMETABLES, BRANCHES, DIVS, SCHEDULE_OVERRIDES } = DATA;
const {
  addDays,
  saturdayOccurrence,
  nowInfo,
  getYearList,
  getYearCalendar,
  getBranchList,
  getDivisionsForBranch,
  getBatchesForDivision,
  markKey,
  getLecturesForDate,
  blocksOn,
  hasIlocSlot,
  overrideFor,
  ended,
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
  isFirstRun,
  applyBrush,
  restoreMarksSnapshot,
  fillUnmarkedPast,
  adjacentLectureDay
} = LOGIC;

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("calendar constants match 2026-12-07 to 2027-03-31 for divisions A, B, C", () => {
  assert.equal(START, "2026-12-07");
  assert.equal(LAST, "2027-03-31");
  assert.deepEqual(Object.keys(DIVS), ["A", "B", "C"]);
  assert.deepEqual(DIVS.A.batches, ["A1", "A2", "A3"]);
  assert.deepEqual(DIVS.B.batches, ["B1", "B2", "B3"]);
  assert.deepEqual(DIVS.C.batches, ["C1", "C2", "C3"]);
});

test("every division and batch has exactly 75 teaching days", () => {
  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const days = pastDays(div, batch, LAST, true);
      assert.equal(days.length, 75, `${div}/${batch} expected 75 teaching days, got ${days.length}`);
      assert.equal(days[0], "2026-12-07", `${div}/${batch} should start on 2026-12-07`);
      assert.equal(days[days.length - 1], "2027-03-31", `${div}/${batch} should end on 2027-03-31`);
      // Outside range, Sundays, IA days, and holidays return no blocks.
      assert.deepEqual(blocksOn(div, batch, "2026-12-06"), []);
      assert.deepEqual(blocksOn(div, batch, "2027-04-01"), []); // IA-II
      assert.deepEqual(blocksOn(div, batch, "2027-04-03"), []); // IA-II
      assert.deepEqual(blocksOn(div, batch, "2026-12-13"), []); // Sunday
      assert.deepEqual(blocksOn(div, batch, "2026-12-25"), []); // Christmas
      assert.deepEqual(blocksOn(div, batch, "2027-01-02"), []); // Winter break extended through Jan 3
      assert.deepEqual(blocksOn(div, batch, "2027-01-03"), []); // Sunday / Winter break end
      assert.ok(blocksOn(div, batch, "2027-01-04").length > 0); // Classes resume Mon Jan 4
      assert.deepEqual(blocksOn(div, batch, "2027-01-18"), []); // IA-I
      assert.deepEqual(blocksOn(div, batch, "2027-01-26"), []); // Republic Day
      assert.deepEqual(blocksOn(div, batch, "2027-02-04"), []); // Alegria
      assert.deepEqual(blocksOn(div, batch, "2027-04-07"), []); // Gudi Padwa
      assert.deepEqual(blocksOn(div, batch, "2027-04-14"), []); // Ambedkar Jayanti
    }
  }
});

test("weekly theory hours (Mon-Fri) are OS 3, AM-IV 3, DAA 3, CGVR 3, WP 2, PFM 2, EN 2", () => {
  const expectedTheory = {
    OS: 3,
    "AM-IV": 3,
    DAA: 3,
    CGVR: 3,
    WP: 2,
    PFM: 2,
    EN: 2
  };
  const labSubjects = new Set(["OS Lab", "DAA Lab", "WP Lab", "AM-IV Tuts"]);

  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const counts = {};
      // 2026-12-14 (Mon) to 2026-12-18 (Fri) is a normal holiday-free week with no overrides.
      for (let i = 0; i < 5; i++) {
        const d = addDays("2026-12-14", i);
        for (const b of blocksOn(div, batch, d)) {
          if (!labSubjects.has(b.sub)) {
            counts[b.sub] = (counts[b.sub] || 0) + b.h;
          }
        }
      }
      assert.deepEqual(counts, expectedTheory, `${div}/${batch} weekly theory mismatch`);
    }
  }
});

test("every batch has exactly one OS Lab, DAA Lab, WP Lab and AM-IV Tuts block per week", () => {
  const requiredLabs = ["OS Lab", "DAA Lab", "WP Lab", "AM-IV Tuts"];

  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const labBlocks = { "OS Lab": 0, "DAA Lab": 0, "WP Lab": 0, "AM-IV Tuts": 0 };
      // Check full normal week Mon-Sat (2026-12-14 to 2026-12-19)
      for (let i = 0; i < 6; i++) {
        const d = addDays("2026-12-14", i);
        for (const b of blocksOn(div, batch, d)) {
          if (b.sub in labBlocks) {
            labBlocks[b.sub] += 1;
            assert.equal(b.h, 2, `${div}/${batch} ${b.sub} on ${d} should be 2 hours`);
          }
        }
      }
      for (const lab of requiredLabs) {
        assert.equal(labBlocks[lab], 1, `${div}/${batch} expected 1 ${lab} block, got ${labBlocks[lab]}`);
      }
    }
  }
});

test("Saturday 1/3 vs 2/4 pattern and Placement Activity total is 9 for every division and batch", () => {
  const expectedDates = [
    "2026-12-12",
    "2026-12-19",
    "2027-01-09",
    "2027-02-13",
    "2027-02-20",
    "2027-02-27",
    "2027-03-13",
    "2027-03-20",
    "2027-03-27"
  ];

  // 2026-12-12 is 2nd Saturday (SAT24); 2026-12-19 is 3rd Saturday (SAT13); 2027-01-02 is winter break
  assert.deepEqual(blocksOn("A", "A1", "2026-12-12").map(b => b.sub), ["Placement Activity", "CGVR", "WP"]);
  assert.deepEqual(blocksOn("A", "A1", "2026-12-19").map(b => b.sub), ["Placement Activity", "OS", "DAA"]);
  assert.deepEqual(blocksOn("B", "B1", "2026-12-19").map(b => b.sub), ["Placement Activity", "DAA", "OS"]);
  assert.deepEqual(blocksOn("B", "B1", "2027-01-02"), []);
  assert.deepEqual(blocksOn("C", "C2", "2026-12-12").map(b => b.sub), ["Placement Activity", "WP", "CGVR"]);

  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const dates = [];
      for (let d = START; d <= LAST; d = addDays(d, 1)) {
        for (const b of blocksOn(div, batch, d)) {
          if (b.sub === "Placement Activity") dates.push(d);
        }
      }
      assert.deepEqual(dates, expectedDates, `${div}/${batch} Placement Activity dates mismatch`);
      const s = stats(div, batch, {}, "2026-12-06", 0);
      assert.equal(s["Placement Activity"].total, 9, `${div}/${batch} Placement Activity total should be 9`);
      assert.equal(s["Placement Activity"].max, 2, `${div}/${batch} Placement Activity max misses should be 2`);
    }
  }
});

test("a mass bunk reduces the subject total and updates max misses", () => {
  const before = stats("B", "B1", {}, "2026-12-06", 0);
  const marks = {
    // 2026-12-07 (Mon) for B1: 10-12 OS Lab (2h), 12-13 DAA (1h)
    "B|B1|2026-12-07|10": "M",
    "B|B1|2026-12-07|11": "M",
    "B|B1|2026-12-07|12": "M"
  };
  const after = stats("B", "B1", marks, "2026-12-08", 9);

  assert.equal(after["OS Lab"].total, before["OS Lab"].total - 2);
  assert.equal(after["OS Lab"].mass, 2);
  assert.equal(after["OS Lab"].held, 0);
  assert.equal(after["OS Lab"].miss, 0);
  assert.equal(after["OS Lab"].max, Math.floor(after["OS Lab"].total / 4));

  assert.equal(after.DAA.total, before.DAA.total - 1);
  assert.equal(after.DAA.mass, 1);
  assert.equal(after.DAA.held, 0);
  assert.equal(after.DAA.miss, 0);
  assert.equal(after.DAA.max, Math.floor(after.DAA.total / 4));
});

test("an unmarked past lecture counts as missed until marked", () => {
  // On 2026-12-07 (Mon) at 12:00 for A1:
  // 11-12 PFM (s+h = 12 <= 12) has ended -> past and unmarked -> missed.
  // 12-13 CGVR (s+h = 13 > 12) has not ended -> future -> not missed.
  const midDay = stats("A", "A1", {}, "2026-12-07", 12);
  assert.equal(midDay.PFM.held, 1);
  assert.equal(midDay.PFM.miss, 1);
  assert.equal(midDay.PFM.unm, 1);
  assert.equal(midDay.PFM.att, 0);
  assert.equal(midDay.PFM.pct, 0);
  assert.equal(midDay.PFM.below75, true);
  assert.equal(midDay.PFM.recover, 3);

  assert.equal(midDay.CGVR.held, 0);
  assert.equal(midDay.CGVR.miss, 0);
  assert.equal(midDay.CGVR.unm, 0);
  assert.equal(midDay.CGVR.pct, null);
  assert.deepEqual(verdict(midDay.CGVR, 1, false), { label: "No data yet", tone: "neutral", hasVerdict: false });

  // Marking PFM as Present flips it from missed/unmarked to attended.
  const marked = stats("A", "A1", { "A|A1|2026-12-07|11": "P" }, "2026-12-07", 12);
  assert.equal(marked.PFM.held, 1);
  assert.equal(marked.PFM.att, 1);
  assert.equal(marked.PFM.miss, 0);
  assert.equal(marked.PFM.unm, 0);
  assert.equal(marked.PFM.pct, 100);
  assert.equal(marked.PFM.below75, false);

  // Next day morning (2026-12-08 09:00): all of 2026-12-07's 5 lecture hours for A1 count as missed if unmarked.
  const nextDay = stats("A", "A1", {}, "2026-12-08", 9);
  const ov = overallStats(nextDay);
  assert.equal(ov.unm, 5);
  assert.equal(ov.miss, 5);
  assert.equal(ov.below75, true);
});

test("bunk judgement math: att=16 held=25, exact 75%, integer comparison, and att=26 held=31", () => {
  // att=16, held=25 (64%): below75 is true, recover is 11, verdict is "Not safe to bunk"
  const s64 = computeSubjectMetrics({ sub: "OS", total: 45, att: 16, held: 25, miss: 9, unm: 0, mass: 0 });
  assert.equal(s64.below75, true);
  assert.equal(s64.recover, 11);
  assert.equal(verdict(s64, 1, false).label, "Not safe to bunk");
  assert.equal(verdict(s64, 1, false).tone, "bad");

  // 74.6% (att=50, held=67) rounds to 75% but integer check 4*50=200 < 3*67=201 catches below75
  const s746 = computeSubjectMetrics({ sub: "OS", total: 100, att: 50, held: 67, miss: 17, unm: 0, mass: 0 });
  assert.equal(s746.pct, 75);
  assert.equal(s746.below75, true);
  assert.equal(s746.recover, 1);
  assert.equal(verdict(s746, 1, false).label, "Not safe to bunk");

  // att=3, held=4 (exactly 75%): bunksLeft is 0, so "Not safe to bunk" for h=1
  const s75 = computeSubjectMetrics({ sub: "WP", total: 33, att: 3, held: 4, miss: 1, unm: 0, mass: 0 });
  assert.equal(s75.below75, false);
  assert.equal(s75.immediateBunks, 0);
  assert.equal(s75.bunksLeft, 0);
  assert.equal(verdict(s75, 1, false).label, "Not safe to bunk");

  // att=26, held=31 with a large semester budget: bunksLeft is 3; h=1 neutral tag, h=2 shows Can bunk count + drop effect
  const s84 = computeSubjectMetrics({ sub: "DAA", total: 60, att: 26, held: 31, miss: 5, unm: 0, mass: 0 });
  assert.equal(s84.immediateBunks, 3);
  assert.equal(s84.semesterBunks, 10);
  assert.equal(s84.bunksLeft, 3);

  const v1 = verdict(s84, 1, false);
  assert.equal(v1.label, "Above 75%, about 3 bunks left");
  assert.equal(v1.tone, "neutral");
  assert.equal(v1.afterPct, 81);
  assert.equal(v1.bunksAfter, 2);

  const v2 = verdict(s84, 2, false);
  assert.equal(v2.label, "Can bunk 3");
  assert.equal(v2.tone, "warn");
  assert.equal(v2.canBunk, 3);
  assert.equal(v2.afterPct, 79);
  assert.equal(v2.bunksAfter, 1);
  assert.ok(v2.effect.includes("84% to 79%"));
  assert.ok(v2.effect.includes("1 bunk left after"));
});

test("a subject at 90% still shows Not safe to bunk if overall attendance is below 75%", () => {
  // Simulate B1 up to 2027-01-09: mark all CGVR lectures Present (100% / >=90%) while leaving other subjects absent/unmarked
  const marks = {};
  for (let d = START; d <= "2027-01-09"; d = addDays(d, 1)) {
    for (const b of blocksOn("B", "B1", d)) {
      const val = b.sub === "CGVR" ? "P" : "A";
      for (const id of b.ids) marks[id] = val;
    }
  }
  const S = stats("B", "B1", marks, "2027-01-09", 18);
  const ov = overallStats(S);
  assert.equal(ov.below75, true);
  assert.equal(ov.skip, 0);
  assert.ok(S.CGVR.pct >= 90, `Expected CGVR >= 90%, got ${S.CGVR.pct}`);
  assert.equal(S.CGVR.below75, false);
  assert.ok(S.CGVR.bunksLeft >= 1);
  const vCGVR = verdict(S.CGVR, 1, ov.below75);
  assert.equal(vCGVR.label, "Not safe to bunk");
  assert.equal(vCGVR.tone, "bad");
  assert.equal(vCGVR.hasVerdict, true);
});

test("75% threshold formula floor(total / 4) across subjects", () => {
  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const s = stats(div, batch, {}, "2026-12-06", 0);
      for (const subj of Object.values(s)) {
        assert.equal(subj.max, Math.floor(subj.total / 4));
        assert.equal(subj.semesterBunks, subj.max - subj.miss);
      }
    }
  }
});

test("localStorage mark keys migrate from B1|date|hour to B|B1|date|hour", () => {
  const migratedMarks = migrateMarks({
    "B1|2026-12-08|10": "P",
    "B1|2026-12-08|11": "P",
    "B2|2026-12-08|12": "A",
    "C1|2026-12-08|11": "P"
  });
  assert.deepEqual(migratedMarks, {
    "B|B1|2026-12-08|10": "P",
    "B|B1|2026-12-08|11": "P",
    "B|B2|2026-12-08|12": "A",
    "C|C1|2026-12-08|11": "P"
  });

  // New-format keys are kept and take precedence if both formats exist.
  const deduped = migrateMarks({
    "B1|2026-12-08|11": "A",
    "B|B1|2026-12-08|11": "P"
  });
  assert.deepEqual(deduped, { "B|B1|2026-12-08|11": "P" });

  // Full v1 state migration infers branch = "Computers", div = "B", and migrates marks cleanly.
  const migratedState = migrateState({
    batch: "B1",
    marks: { "B1|2026-12-08|11": "P" },
    done: true
  });
  assert.deepEqual(migratedState, {
    v: 2,
    year: "SY",
    branch: "Computers",
    division: "B",
    batch: "B1",
    attendIloc: true,
    marks: { "B|B1|2026-12-08|11": "P" },
    welcomeDismissed: false,
    calMonth: null,
    savedAt: 0,
    "overrides-v2": false,
    overrideNotice: false
  });

  // Preserves welcomeDismissed when saved.
  const dismissedState = migrateState({
    division: "A",
    batch: "A2",
    marks: {},
    welcomeDismissed: true
  });
  assert.equal(dismissedState.welcomeDismissed, true);

  // Migrated mark at 2026-12-08 11:00 (OS for B1) is recognized by stats().
  const s = stats(migratedState.division, migratedState.batch, migratedState.marks, "2026-12-08", 12);
  assert.equal(s.OS.att, 1);
  assert.equal(s.OS.miss, 0);
});

test("6 AM day boundary rule at 5:59 AM and 6:00 AM on the same date", () => {
  // 2026-12-09 05:59 AM local: still treats 2026-12-08 as today with all 2026-12-08 lectures finished.
  const beforeSix = nowInfo(new Date(2026, 11, 9, 5, 59, 0));
  assert.equal(beforeSix.today, "2026-12-08");
  assert.ok(beforeSix.nowH >= 29 && beforeSix.nowH < 30);

  const dec8Blocks = blocksOn("A", "A1", "2026-12-08"); // Tue: last lecture ends at 17:00
  const dec9Blocks = blocksOn("A", "A1", "2026-12-09"); // Wed: 11-12, 12-13, 13-14, 15-17
  assert.equal(dec8Blocks.every(b => ended(b, beforeSix.today, beforeSix.nowH)), true);
  assert.equal(dec9Blocks.some(b => ended(b, beforeSix.today, beforeSix.nowH)), false);

  const statsBeforeSix = stats("A", "A1", {}, beforeSix.today, beforeSix.nowH);
  const doneBeforeSix = Object.values(statsBeforeSix).reduce((sum, s) => sum + s.held, 0);
  // 2026-12-07 (5h) + 2026-12-08 (6h) = 11h finished; none of 2026-12-09 counted yet.
  assert.equal(doneBeforeSix, 11);

  // 2026-12-09 06:00 AM local: switches to 2026-12-09; none of 2026-12-09's lectures have ended yet.
  const atSix = nowInfo(new Date(2026, 11, 9, 6, 0, 0));
  assert.equal(atSix.today, "2026-12-09");
  assert.equal(atSix.nowH, 6);
  assert.equal(dec9Blocks.some(b => ended(b, atSix.today, atSix.nowH)), false);

  const statsAtSix = stats("A", "A1", {}, atSix.today, atSix.nowH);
  const doneAtSix = Object.values(statsAtSix).reduce((sum, s) => sum + s.held, 0);
  assert.equal(doneAtSix, 11);

  // Later on 2026-12-09 at 12:00 PM: only the 11-12 AM-IV lecture has ended and becomes markable.
  const atNoon = nowInfo(new Date(2026, 11, 9, 12, 0, 0));
  assert.equal(atNoon.today, "2026-12-09");
  assert.equal(atNoon.nowH, 12);
  assert.deepEqual(
    dec9Blocks.map(b => [b.sub, ended(b, atNoon.today, atNoon.nowH)]),
    [["AM-IV", true], ["OS", false], ["DAA", false], ["DAA Lab", false]]
  );
});

test("dayColor classifies green, orange, red, neutral, mass bunk, and holidays", () => {
  // 2026-12-07 (Mon) for B1: 10-12 OS Lab (2h), 12-13 DAA (1h), 14-15 WP (1h), 15-16 PFM (1h), 16-17 EN (1h)
  const date = "2026-12-07";

  // Neutral: nothing marked yet
  assert.deepEqual(dayColor("B", "B1", date, {}), { color: "neutral", symbol: "", reason: null });

  // Green: every lecture attended
  const allPresent = {
    "B|B1|2026-12-07|10": "P",
    "B|B1|2026-12-07|11": "P",
    "B|B1|2026-12-07|12": "P",
    "B|B1|2026-12-07|14": "P",
    "B|B1|2026-12-07|15": "P",
    "B|B1|2026-12-07|16": "P"
  };
  assert.deepEqual(dayColor("B", "B1", date, allPresent), { color: "green", symbol: "✓", reason: null });

  // Green when non-mass-bunked lectures are all attended (mass bunk excluded)
  const presentPlusMass = { ...allPresent, "B|B1|2026-12-07|10": "M", "B|B1|2026-12-07|11": "M" };
  assert.deepEqual(dayColor("B", "B1", date, presentPlusMass), { color: "green", symbol: "✓", reason: null });

  // Orange: some attended, some missed
  const halfDay = { ...allPresent, "B|B1|2026-12-07|16": "A" };
  assert.deepEqual(dayColor("B", "B1", date, halfDay), { color: "orange", symbol: "◐", reason: null });

  // Red: every lecture missed
  const allAbsent = {
    "B|B1|2026-12-07|10": "A",
    "B|B1|2026-12-07|11": "A",
    "B|B1|2026-12-07|12": "A",
    "B|B1|2026-12-07|14": "A",
    "B|B1|2026-12-07|15": "A",
    "B|B1|2026-12-07|16": "A"
  };
  assert.deepEqual(dayColor("B", "B1", date, allAbsent), { color: "red", symbol: "✕", reason: null });

  // Mass bunk day: every lecture mass-bunked
  const allMass = {
    "B|B1|2026-12-07|10": "M",
    "B|B1|2026-12-07|11": "M",
    "B|B1|2026-12-07|12": "M",
    "B|B1|2026-12-07|14": "M",
    "B|B1|2026-12-07|15": "M",
    "B|B1|2026-12-07|16": "M"
  };
  assert.deepEqual(dayColor("B", "B1", date, allMass), { color: "mass", symbol: "MB", reason: null });

  // Saturday: Placement Activity (10:00) is counted along with 11:00 and 12:00
  const satAllMass = { "B|B1|2026-12-12|10": "M", "B|B1|2026-12-12|11": "M", "B|B1|2026-12-12|12": "M" };
  assert.deepEqual(dayColor("B", "B1", "2026-12-12", satAllMass), { color: "mass", symbol: "MB", reason: null });
  const satAllPresent = { "B|B1|2026-12-12|10": "P", "B|B1|2026-12-12|11": "P", "B|B1|2026-12-12|12": "P" };
  assert.deepEqual(dayColor("B", "B1", "2026-12-12", satAllPresent), { color: "green", symbol: "✓", reason: null });
  const satPartial = { "B|B1|2026-12-12|11": "P", "B|B1|2026-12-12|12": "P" };
  assert.deepEqual(dayColor("B", "B1", "2026-12-12", satPartial), { color: "orange", symbol: "◐", reason: null });

  // Holidays, Sundays, outside term
  assert.deepEqual(dayColor("B", "B1", "2026-12-25", {}), { color: "off", symbol: "", reason: "Christmas and winter break" });
  assert.deepEqual(dayColor("B", "B1", "2027-01-26", {}), { color: "off", symbol: "", reason: "Republic Day" });
  assert.deepEqual(dayColor("B", "B1", "2026-12-13", {}), { color: "off", symbol: "", reason: "Sunday" });
  assert.deepEqual(dayColor("B", "B1", "2026-12-04", {}), { color: "off", symbol: "", reason: "Outside term" });
});

test("positive bunk guarantee phrasing appears nowhere in the codebase", () => {
  const root = path.resolve(__dirname, "..");
  const files = [
    "index.html",
    "README.md",
    "vercel.json",
    "favicon.svg",
    "css/style.css",
    "js/data.js",
    "js/logic.js",
    "js/app.js",
    "tests/logic.test.js"
  ];
  const pattern = new RegExp("(?<!not\\s)" + "safe\\s+to\\s+bunk", "i");
  for (const rel of files) {
    const text = fs.readFileSync(path.join(root, rel), "utf8");
    assert.equal(pattern.test(text), false, `Found disallowed positive bunk label in ${rel}`);
  }
});

test("schedule overrides produce exact subject total deltas across all divisions and batches", () => {
  assert.ok(SCHEDULE_OVERRIDES["2026-12-10"].B);
  assert.ok(SCHEDULE_OVERRIDES["2026-12-11"].A);
  assert.ok(SCHEDULE_OVERRIDES["2026-12-11"].C);

  const expectedDeltas = {
    A1: { "AM-IV Tuts": -2 },
    A2: { "DAA Lab": -2 },
    A3: { "WP Lab": -2 },
    B1: { "WP Lab": -2 },
    B2: { "AM-IV Tuts": -2 },
    B3: { "DAA Lab": -2 },
    C1: { "OS Lab": -2, DAA: 1 },
    C2: { "DAA Lab": -2, DAA: 1 },
    C3: { "AM-IV Tuts": -2, DAA: 1 }
  };

  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const disabled = stats(div, batch, {}, "2026-12-06", 0, { useOverrides: false });
      const enabled = stats(div, batch, {}, "2026-12-06", 0);
      const subjects = new Set([...Object.keys(disabled), ...Object.keys(enabled)]);
      const actualDeltas = {};
      for (const sub of subjects) {
        const diff = (enabled[sub] ? enabled[sub].total : 0) - (disabled[sub] ? disabled[sub].total : 0);
        if (diff !== 0) actualDeltas[sub] = diff;
      }
      assert.deepEqual(actualDeltas, expectedDeltas[batch], `${div}/${batch} override delta mismatch`);
    }
  }
});

test("schedule overrides apply only to exact division-date pairs and leave Dec 12+ untouched", () => {
  for (const b of DIVS.B.batches) {
    const dec10 = blocksOn("B", b, "2026-12-10");
    assert.equal(dec10.reduce((sum, x) => sum + x.h, 0), 4);
    assert.deepEqual(dec10.map(x => [x.s, x.h, x.sub, x.fac]), [
      [11, 1, "DAA", "-"],
      [12, 1, "EN", "-"],
      [14, 1, "CGVR", "-"],
      [15, 1, "AM-IV", "-"]
    ]);
    assert.deepEqual(blocksOn("B", b, "2026-12-11"), blocksOn("B", b, "2026-12-11", { useOverrides: false }));
  }

  for (const b of DIVS.A.batches) {
    const dec11 = blocksOn("A", b, "2026-12-11");
    assert.equal(dec11.reduce((sum, x) => sum + x.h, 0), 3);
    assert.deepEqual(dec11.map(x => [x.s, x.h, x.sub, x.fac]), [
      [11, 1, "AM-IV", "-"],
      [12, 1, "DAA", "-"],
      [13, 1, "CGVR", "-"]
    ]);
    assert.deepEqual(blocksOn("A", b, "2026-12-10"), blocksOn("A", b, "2026-12-10", { useOverrides: false }));
  }

  for (const b of DIVS.C.batches) {
    const dec11 = blocksOn("C", b, "2026-12-11");
    assert.equal(dec11.reduce((sum, x) => sum + x.h, 0), 4);
    assert.deepEqual(dec11.map(x => [x.s, x.h, x.sub, x.fac]), [
      [11, 1, "DAA", "-"],
      [12, 1, "AM-IV", "-"],
      [14, 1, "CGVR", "-"],
      [15, 1, "EN", "-"]
    ]);
    assert.deepEqual(blocksOn("C", b, "2026-12-10"), blocksOn("C", b, "2026-12-10", { useOverrides: false }));
  }

  // From 2026-12-12 (and 2026-12-14 onward) through LAST, overrides never apply.
  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      for (let d = "2026-12-12"; d <= LAST; d = addDays(d, 1)) {
        assert.equal(overrideFor(div, d), null, `Unexpected override on ${div}/${d}`);
        assert.deepEqual(
          blocksOn(div, batch, d).map(({ override, ...rest }) => rest),
          blocksOn(div, batch, d, { useOverrides: false }).map(({ override, ...rest }) => rest),
          `${div}/${batch} changed unexpectedly on ${d}`
        );
      }
    }
  }
});

test("one-time override migration clears only target division-date pairs, backs up, and is idempotent", () => {
  const preState = {
    v: 2,
    division: "B",
    batch: "B1",
    marks: {
      // Should be removed (Div B on 2026-12-10, all batches & formats)
      "B|B1|2026-12-10|10": "P",
      "B|B1|2026-12-10|11": "P",
      "B|B2|2026-12-10|12": "A",
      "B3|2026-12-10|14": "P",
      // Should be removed (Div A & C on 2026-12-11)
      "A|A2|2026-12-11|10": "M",
      "C|C3|2026-12-11|12": "P",
      // Should be KEPT (different dates or non-overridden divisions)
      "B|B1|2026-12-08|11": "P",
      "B|B1|2026-12-11|10": "P",
      "A|A1|2026-12-10|11": "A",
      "C|C1|2026-12-10|11": "P",
      "B|B1|2026-12-14|10": "P"
    },
    welcomeDismissed: true,
    calMonth: "2026-12",
    savedAt: 1000
  };

  const first = applyOverrideClearMigration(preState);
  assert.equal(first.didClear, true);
  assert.equal(first.state["overrides-v2"], true);
  assert.equal(first.state.overrideNotice, true);
  assert.deepEqual(first.cleared, {
    "B|B1|2026-12-10|10": "P",
    "B|B1|2026-12-10|11": "P",
    "B|B2|2026-12-10|12": "A",
    "B3|2026-12-10|14": "P",
    "A|A2|2026-12-11|10": "M",
    "C|C3|2026-12-11|12": "P"
  });
  assert.deepEqual(first.state.marks, {
    "B|B1|2026-12-08|11": "P",
    "B|B1|2026-12-11|10": "P",
    "A|A1|2026-12-10|11": "A",
    "C|C1|2026-12-10|11": "P",
    "B|B1|2026-12-14|10": "P"
  });

  // Idempotency: re-marking 2026-12-10 under the revised schedule and running migration again leaves marks intact.
  const reMarked = {
    ...first.state,
    marks: { ...first.state.marks, "B|B1|2026-12-10|11": "P" }
  };
  const second = applyOverrideClearMigration(reMarked);
  assert.equal(second.didClear, false);
  assert.deepEqual(second.cleared, {});
  assert.equal(second.state.marks["B|B1|2026-12-10|11"], "P");

  // Users with no marks on overridden dates do not see the notice.
  const cleanUser = applyOverrideClearMigration({
    ...emptyState(),
    division: "B",
    batch: "B1",
    marks: { "B|B1|2026-12-08|11": "P" }
  });
  assert.equal(cleanUser.didClear, false);
  assert.equal(cleanUser.state["overrides-v2"], true);
  assert.equal(cleanUser.state.overrideNotice, false);

  // Round-trips cleanly through serializeState/parseState
  const roundTrip = parseState(serializeState(first.state));
  assert.equal(roundTrip.ok, true);
  assert.equal(roundTrip.state["overrides-v2"], true);
  assert.equal(roundTrip.state.overrideNotice, true);
});

test("getLecturesForDate applies circular overrides across every batch and leaves other dates unchanged", () => {
  assert.equal(typeof getLecturesForDate, "function");

  for (const b of DIVS.B.batches) {
    const lectures = getLecturesForDate("B", b, "2026-12-10");
    assert.equal(lectures.reduce((sum, x) => sum + x.h, 0), 4);
    assert.deepEqual(lectures.map(x => [x.s, x.sub]), [
      [11, "DAA"],
      [12, "EN"],
      [14, "CGVR"],
      [15, "AM-IV"]
    ]);
  }
  for (const b of DIVS.A.batches) {
    assert.deepEqual(getLecturesForDate("A", b, "2026-12-11").map(x => [x.s, x.sub]), [
      [11, "AM-IV"],
      [12, "DAA"],
      [13, "CGVR"]
    ]);
    assert.deepEqual(
      getLecturesForDate("A", b, "2026-12-10"),
      getLecturesForDate("A", b, "2026-12-10", { useOverrides: false })
    );
  }
  for (const b of DIVS.C.batches) {
    assert.deepEqual(getLecturesForDate("C", b, "2026-12-11").map(x => [x.s, x.sub]), [
      [11, "DAA"],
      [12, "AM-IV"],
      [14, "CGVR"],
      [15, "EN"]
    ]);
    assert.deepEqual(
      getLecturesForDate("C", b, "2026-12-10"),
      getLecturesForDate("C", b, "2026-12-10", { useOverrides: false })
    );
  }
  for (const b of DIVS.B.batches) {
    assert.deepEqual(
      getLecturesForDate("B", b, "2026-12-11"),
      getLecturesForDate("B", b, "2026-12-11", { useOverrides: false })
    );
  }
  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      for (let d = "2026-12-14"; d <= LAST; d = addDays(d, 1)) {
        assert.deepEqual(
          getLecturesForDate(div, batch, d).map(({ override, ...rest }) => rest),
          getLecturesForDate(div, batch, d, { useOverrides: false }).map(({ override, ...rest }) => rest)
        );
      }
    }
  }
});

test("no module or function outside getLecturesForDate reads the regular timetable directly", () => {
  const root = path.resolve(__dirname, "..");
  const jsFiles = ["js/app.js", "js/logic.js"];
  for (const rel of jsFiles) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    if (rel === "js/app.js") {
      assert.equal(/(\.tt\b|\.sat\b|\.sat13\b|\.sat24\b)/.test(src), false, "js/app.js must not read timetable directly");
    } else {
      // In js/logic.js, regular timetable access is strictly inside getLecturesForDate()
      const fnStart = src.indexOf("function getLecturesForDate");
      assert.ok(fnStart >= 0, "getLecturesForDate must exist in js/logic.js");
      const fnEnd = src.indexOf("\n  }", fnStart);
      const outside = src.slice(0, fnStart) + src.slice(fnEnd);
      assert.equal(/(\.tt\b|\.sat\b|\.sat13\b|\.sat24\b)/.test(outside), false, "No function outside getLecturesForDate may read regular timetable directly");
    }
  }
});

test("overrides-v2 migration runs even if legacy overridesCleared flag was already set, and index.html busts script caches", () => {
  // Even if an earlier build set overridesCleared: true while overrides were stale, overrides-v2 must still clear once.
  const staleFlagState = {
    v: 2,
    division: "B",
    batch: "B2",
    marks: {
      "B|B2|2026-12-10|10": "P",
      "B|B2|2026-12-08|11": "P"
    },
    overridesCleared: true,
    welcomeDismissed: true,
    savedAt: 1000
  };
  const migrated = applyOverrideClearMigration(staleFlagState);
  assert.equal(migrated.didClear, true);
  assert.equal(migrated.state["overrides-v2"], true);
  assert.equal("B|B2|2026-12-10|10" in migrated.state.marks, false);
  assert.equal(migrated.state.marks["B|B2|2026-12-08|11"], "P");

  // Once overrides-v2 is true, subsequent runs do not clear newly marked lectures.
  const reMarked = { ...migrated.state, marks: { ...migrated.state.marks, "B|B2|2026-12-10|11": "P" } };
  const second = applyOverrideClearMigration(reMarked);
  assert.equal(second.didClear, false);
  assert.equal(second.state.marks["B|B2|2026-12-10|11"], "P");

  // index.html busts cache on local CSS/JS assets so updated JS/data always match HTML
  const html = fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8");
  for (const asset of ["css/style.css", "js/data.js", "js/logic.js", "js/app.js"]) {
    assert.ok(new RegExp(asset.replace(".", "\\.") + "\\?v=").test(html), `Missing cache-buster query on ${asset}`);
  }
});

test("isFirstRun returns true only when no marks exist for the selected division and batch", () => {
  assert.equal(isFirstRun("B", "B2", {}), true);
  assert.equal(isFirstRun("B", "B2", undefined), true);
  assert.equal(isFirstRun("B", "B2", { "B|B1|2026-12-08|11": "P", "A|A1|2026-12-07|11": "A" }), true);
  assert.equal(isFirstRun("B", "B2", { "B|B2|2026-12-08|11": "P" }), false);
  assert.equal(isFirstRun("B", "B2", { "B|B2|2026-12-09|10": "M" }), false);
});

test("applyBrush paints counted hours including labs and Placement Activity, blocks holidays/future, toggles clear, and supports exact undo", () => {
  const today = "2026-12-15";
  const nowH = 18;

  // Mon 2026-12-07 for B2 has 10-12 WP Lab (2h) + 12 DAA + 14 WP + 15 PFM + 16 EN = 6 hours.
  // Seed mixed marks (an Absent lab + Present theory + an Absent lecture) to prove brush overwrites and undo restores exact marks.
  const seed = {
    "B|B2|2026-12-07|10": "A",
    "B|B2|2026-12-07|11": "A",
    "B|B2|2026-12-07|14": "A"
  };

  const painted = applyBrush("B", "B2", "2026-12-07", "P", seed, today, nowH);
  assert.equal(painted.changed, true);
  assert.equal(painted.cleared, false);
  assert.equal(painted.marks["B|B2|2026-12-07|10"], "P");
  assert.equal(painted.marks["B|B2|2026-12-07|11"], "P");
  assert.equal(painted.marks["B|B2|2026-12-07|12"], "P");
  assert.equal(painted.marks["B|B2|2026-12-07|14"], "P");
  assert.equal(painted.marks["B|B2|2026-12-07|15"], "P");
  assert.equal(painted.marks["B|B2|2026-12-07|16"], "P");

  // Applying same brush again clears that day back to unmarked.
  const toggledOff = applyBrush("B", "B2", "2026-12-07", "P", painted.marks, today, nowH);
  assert.equal(toggledOff.changed, true);
  assert.equal(toggledOff.cleared, true);
  for (const h of [10, 11, 12, 14, 15, 16]) {
    assert.equal(`B|B2|2026-12-07|${h}` in toggledOff.marks, false);
  }

  // Undo restores exact prior marks (including previously Absent hours and leaving previously unmarked hours absent).
  const undoneCleared = restoreMarksSnapshot(toggledOff.marks, toggledOff.prev);
  assert.deepEqual(undoneCleared, painted.marks);
  const undonePainted = restoreMarksSnapshot(painted.marks, painted.prev);
  assert.deepEqual(undonePainted, seed);

  // Saturday 2026-12-12 paints Placement Activity (10) + WP (11) + CGVR (12), and mass bunk excludes from totals.
  const satPresent = applyBrush("B", "B2", "2026-12-12", "P", {}, today, nowH);
  assert.deepEqual(Object.keys(satPresent.marks).sort(), [
    "B|B2|2026-12-12|10",
    "B|B2|2026-12-12|11",
    "B|B2|2026-12-12|12"
  ]);
  const satMass = applyBrush("B", "B2", "2026-12-12", "M", satPresent.marks, today, nowH);
  const beforeMass = stats("B", "B2", {}, "2026-12-06", 0);
  const afterMass = stats("B", "B2", satMass.marks, today, nowH);
  assert.equal(afterMass["Placement Activity"].total, beforeMass["Placement Activity"].total - 1);
  assert.equal(afterMass["Placement Activity"].mass, 1);

  // Holidays, Sundays, and future days do nothing.
  const holiday = applyBrush("B", "B2", "2026-12-25", "P", seed, "2027-01-10", 12);
  assert.equal(holiday.changed, false);
  assert.equal(holiday.blocked, "off");
  assert.equal(holiday.reason, "Christmas and winter break");
  assert.deepEqual(holiday.marks, seed);

  const sunday = applyBrush("B", "B2", "2026-12-13", "P", seed, today, nowH);
  assert.equal(sunday.changed, false);
  assert.equal(sunday.blocked, "off");

  const future = applyBrush("B", "B2", "2026-12-16", "P", seed, today, nowH);
  assert.equal(future.changed, false);
  assert.equal(future.blocked, "future");
  assert.equal(future.reason, "Can't mark future days");
  assert.deepEqual(future.marks, seed);
});

test("fillUnmarkedPast obeys 6 AM rule, never overwrites existing marks, and reports exact count for B2 on 2026-12-16 after 6 AM", () => {
  // Fresh B2 device on 2026-12-16 at 06:00 AM -> effective today = 2026-12-16, 38 ended unmarked lectures (Dec 7-15).
  const at6am = nowInfo(new Date(2026, 11, 16, 6, 0, 0));
  const filled6am = fillUnmarkedPast("B", "B2", {}, at6am.today, at6am.nowH);
  assert.equal(filled6am.count, 38);
  assert.equal(Object.keys(filled6am.marks).length, 38);
  assert.equal(Object.values(filled6am.marks).every(v => v === "P"), true);

  // Undo restores back to completely unmarked {}.
  assert.deepEqual(restoreMarksSnapshot(filled6am.marks, filled6am.prev), {});

  // Never overwrites existing P, A, or M marks; skips today's unended lectures at 14:30.
  const midDec16 = nowInfo(new Date(2026, 11, 16, 14, 30, 0)); // Dec 16 Wed for B2: 10 OS(ended), 11 WP(ended), 12-14 DAA Lab(ended), 15 CGVR(not ended)
  const existing = {
    "B|B2|2026-12-10|11": "A",
    "B|B2|2026-12-09|12": "M",
    "B|B2|2026-12-09|13": "M",
    "B|B2|2026-12-08|11": "P"
  };
  const partialFill = fillUnmarkedPast("B", "B2", existing, midDec16.today, midDec16.nowH);
  assert.equal(partialFill.marks["B|B2|2026-12-10|11"], "A");
  assert.equal(partialFill.marks["B|B2|2026-12-09|12"], "M");
  assert.equal(partialFill.marks["B|B2|2026-12-09|13"], "M");
  assert.equal(partialFill.marks["B|B2|2026-12-08|11"], "P");
  // 15:00 CGVR on 2026-12-16 has NOT ended at 14:30 -> stays unmarked
  assert.equal("B|B2|2026-12-16|15" in partialFill.marks, false);
  // Ended lectures on 2026-12-16 (4 hours) ARE marked
  assert.equal(partialFill.marks["B|B2|2026-12-16|10"], "P");
  assert.equal(partialFill.marks["B|B2|2026-12-16|12"], "P");
  // Total up to 14:30 = 38 (Dec 7-15) + 4 (Dec 16 ended) - 4 (already marked) = 38 newly marked
  assert.equal(partialFill.count, 38);

  // adjacentLectureDay skips Sundays and Christmas/winter break (resuming Mon Jan 4)
  assert.equal(adjacentLectureDay("B", "B2", "2026-12-12", 1), "2026-12-14");
  assert.equal(adjacentLectureDay("B", "B2", "2026-12-14", -1), "2026-12-12");
  assert.equal(adjacentLectureDay("B", "B2", "2026-12-24", 1), "2027-01-04");
});

test("BRANCHES structured timetable data and saturdayOccurrence helper", () => {
  assert.deepEqual(YEARS, ["SY", "TY"]);
  assert.deepEqual(getYearList(), ["SY", "TY"]);
  assert.deepEqual(getBranchList(), ["Computers", "IT"]);
  assert.deepEqual(getBranchList("SY"), ["Computers", "IT"]);
  assert.deepEqual(getBranchList("TY"), ["Computers", "IT"]);
  assert.deepEqual(getDivisionsForBranch("Computers"), ["A", "B", "C"]);
  assert.deepEqual(getDivisionsForBranch("SY", "Computers"), ["A", "B", "C"]);
  assert.deepEqual(getDivisionsForBranch("IT"), ["A", "B"]);
  assert.deepEqual(getDivisionsForBranch("TY", "Computers"), ["A", "B", "C"]);
  assert.deepEqual(getBatchesForDivision("TY", "Computers", "A"), ["A1", "A2", "A3"]);
  assert.deepEqual(getBatchesForDivision("TY", "Computers", "B"), ["B1", "B2", "B3"]);
  assert.deepEqual(getBatchesForDivision("TY", "Computers", "C"), ["C1", "C2", "C3", "C4"]);
  assert.deepEqual(getBatchesForDivision("IT", "A"), ["A1", "A2", "A3"]);
  assert.deepEqual(getBatchesForDivision("SY", "IT", "B"), ["B1", "B2", "B3"]);

  // Every slot carries structured { start, end, sub, fac, room, type, batches }.
  for (const br of getBranchList()) {
    for (const div of getDivisionsForBranch(br)) {
      const dCfg = BRANCHES[br].divisions[div];
      for (const wd of [1, 2, 3, 4, 5]) {
        for (const slot of dCfg.weekdays[wd]) {
          assert.equal(typeof slot.start, "number");
          assert.equal(typeof slot.end, "number");
          assert.ok(slot.end > slot.start);
          assert.equal(typeof slot.sub, "string");
          assert.equal(typeof slot.fac, "string");
          assert.ok(["lecture", "lab", "tutorial", "placement", "other"].includes(slot.type));
          assert.ok(slot.batches === "all" || Array.isArray(slot.batches));
        }
      }
    }
  }

  // saturdayOccurrence returns 0 on non-Saturdays and 1..5 on Saturdays of the month.
  assert.equal(saturdayOccurrence("2026-12-14"), 0);
  assert.equal(saturdayOccurrence("2026-12-13"), 0);
  assert.equal(saturdayOccurrence("2026-12-05"), 1);
  assert.equal(saturdayOccurrence("2026-12-12"), 2);
  assert.equal(saturdayOccurrence("2026-12-19"), 3);
  assert.equal(saturdayOccurrence("2026-12-26"), 4);
  assert.equal(saturdayOccurrence("2027-01-02"), 1);
  assert.equal(saturdayOccurrence("2027-01-30"), 5);
});

test("IT Div A and B have 23 Mon-Fri hours (17 common + 6 own batch), 3 Saturday hours, exact rooms, and 5th-Sat handling", () => {
  for (const div of ["A", "B"]) {
    for (const batch of getBatchesForDivision("IT", div)) {
      let commonHours = 0;
      let batchHours = 0;
      const batchSubjects = [];

      // Dec 14 (Mon) to Dec 18 (Fri) 2026
      for (let i = 0; i < 5; i++) {
        const d = addDays("2026-12-14", i);
        const blocks = getLecturesForDate("IT", div, batch, d);
        for (const b of blocks) {
          if (b.type === "lab" || b.type === "tutorial") {
            assert.equal(b.h, 2, `IT/${div}/${batch} ${b.sub} must be 2 hours`);
            batchHours += b.h;
            batchSubjects.push(b.sub);
          } else {
            commonHours += b.h;
          }
        }
      }
      assert.equal(commonHours, 17, `IT/${div}/${batch} expected 17 common Mon-Fri hours, got ${commonHours}`);
      assert.equal(batchHours, 6, `IT/${div}/${batch} expected 6 batch Mon-Fri hours, got ${batchHours}`);
      assert.equal(commonHours + batchHours, 23, `IT/${div}/${batch} expected 23 Mon-Fri hours`);
      assert.deepEqual(batchSubjects.slice().sort(), ["AM-IV TUT", "CNS-LAB", "WP LAB"]);

      // Saturdays: 1st/3rd vs 2nd/4th have 3 counted lectures (Placement Activity + 2 lectures); 2027-01-02 is winter break.
      const sat3 = getLecturesForDate("IT", div, batch, "2026-12-19"); // 3rd Sat
      const satBreak = getLecturesForDate("IT", div, batch, "2027-01-02"); // Winter break
      const sat2 = getLecturesForDate("IT", div, batch, "2027-01-09"); // 2nd Sat
      assert.equal(sat3.reduce((s, x) => s + x.h, 0), 3);
      assert.deepEqual(satBreak, []);
      assert.equal(sat2.reduce((s, x) => s + x.h, 0), 3);
      assert.equal(sat3[0].sub, "Placement Activity");
      assert.equal(sat2[0].sub, "Placement Activity");

      // IT effective start is 2026-12-07 -> Dec 7..12 follow the regular weekday and 2nd-Saturday timetable, with no Computers overrides.
      assert.deepEqual(
        getLecturesForDate("IT", div, batch, "2026-12-07").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
        getLecturesForDate("IT", div, batch, "2026-12-14").map(b => [b.s, b.h, b.sub, b.fac, b.room])
      );
      assert.deepEqual(
        getLecturesForDate("IT", div, batch, "2026-12-10").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
        getLecturesForDate("IT", div, batch, "2026-12-17").map(b => [b.s, b.h, b.sub, b.fac, b.room])
      );
      assert.deepEqual(
        getLecturesForDate("IT", div, batch, "2026-12-11").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
        getLecturesForDate("IT", div, batch, "2026-12-18").map(b => [b.s, b.h, b.sub, b.fac, b.room])
      );
      assert.deepEqual(
        getLecturesForDate("IT", div, batch, "2026-12-12").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
        sat2.map(b => [b.s, b.h, b.sub, b.fac, b.room])
      );
      assert.equal(dayColor("IT", div, batch, "2026-12-06", {}).reason, "Outside term");

      // 5th Saturday has no lectures.
      assert.deepEqual(getLecturesForDate("IT", div, batch, "2027-01-30"), []);
    }
  }

  // Spot-check batch isolation, faculty codes, and rooms for IT Div A and Div B.
  assert.deepEqual(
    getLecturesForDate("IT", "A", "A1", "2026-12-14").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 2, "AM-IV TUT", "SAB", "R-303"],
      [12, 1, "CALD", "TEM", "R-301"],
      [14, 1, "CNS", "PGT", "R-301"],
      [15, 1, "AM-IV", "SAB", "R-301"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("IT", "A", "A2", "2026-12-14").slice(0, 1).map(b => [b.sub, b.fac, b.room]),
    [["WP LAB", "CHR", "S-301"]]
  );
  assert.deepEqual(
    getLecturesForDate("IT", "B", "B1", "2026-12-18").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [11, 1, "PFM", "PRN", "R-302"],
      [12, 2, "CNS-LAB", "ARA", "S-101A"],
      [15, 1, "WP", "CHR", "R-302"],
      [16, 1, "CALD", "TEM", "R-302"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("IT", "B", "B2", "2026-12-17").slice(0, 1).map(b => [b.sub, b.fac, b.room]),
    [["CNS-LAB", "SW", "S-101A"]]
  );
  assert.deepEqual(
    getLecturesForDate("IT", "B", "B3", "2026-12-18").find(b => b.s === 12),
    {
      date: "2026-12-18",
      s: 12,
      h: 2,
      end: 14,
      sub: "WP LAB",
      fac: "CHR",
      room: "S-301",
      type: "lab",
      override: false,
      ids: ["IT|B|B3|2026-12-18|12", "IT|B|B3|2026-12-18|13"]
    }
  );
});

test("pre-branch Computers saved data migrates safely and IT marks stay isolated per branch/batch", () => {
  const preBranchRaw = JSON.stringify({
    v: 2,
    division: "B",
    batch: "B2",
    marks: { "B|B2|2026-12-08|11": "P", "B|B2|2026-12-14|10": "P" },
    welcomeDismissed: true,
    calMonth: "2026-12",
    savedAt: 5000,
    "overrides-v2": true,
    overrideNotice: false
  });
  const parsed = parseState(preBranchRaw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state.branch, "Computers");
  assert.equal(parsed.state.division, "B");
  assert.equal(parsed.state.batch, "B2");
  assert.deepEqual(parsed.state.marks, { "B|B2|2026-12-08|11": "P", "B|B2|2026-12-14|10": "P" });

  // IT Div A batch A1 marks never collide with Computers Div A batch A1 marks.
  const combinedMarks = {
    [markKey("Computers", "A", "A1", "2026-12-14", 11)]: "P",
    [markKey("IT", "A", "A1", "2026-12-14", 10)]: "P",
    [markKey("IT", "A", "A1", "2026-12-14", 11)]: "P"
  };
  assert.equal(isFirstRun("IT", "A", "A1", combinedMarks), false);
  assert.equal(isFirstRun("IT", "A", "A2", combinedMarks), true);

  const itStatsA1 = stats("IT", "A", "A1", combinedMarks, "2026-12-14", 12);
  assert.equal(itStatsA1["AM-IV TUT"].att, 2);
  assert.equal(itStatsA1["AM-IV TUT"].held, 4);

  // Verify updated April/May calendar holidays & exam periods and IT open-ended behavior on non-holiday weekdays.
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-01-18", {}), { color: "off", symbol: "", reason: "IA-I" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-04-01", {}), { color: "off", symbol: "", reason: "IA-II" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-04-05", {}), { color: "off", symbol: "", reason: "Submissions" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-04-07", {}), { color: "off", symbol: "", reason: "Gudi Padwa" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-04-10", {}), { color: "off", symbol: "", reason: "Viva / Practicals" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-04-14", {}), { color: "off", symbol: "", reason: "Ambedkar Jayanti" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-04-15", {}), { color: "off", symbol: "", reason: "Ram Navami" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-04-20", {}), { color: "off", symbol: "", reason: "End Sem Exam" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-05-01", {}), { color: "off", symbol: "", reason: "Maharashtra Day" });
  assert.deepEqual(dayColor("IT", "A", "A1", "2027-05-17", {}), { color: "off", symbol: "", reason: "Bakri Eid (tentative)" });

  // Brush & fillUnmarkedPast work cleanly on IT marks without affecting Computers marks.
  const brushed = applyBrush("IT", "B", "B2", "2026-12-19", "P", combinedMarks, "2026-12-20", 9);
  assert.equal(brushed.changed, true);
  assert.equal(brushed.marks["B|B2|2026-12-19|10"], undefined);
  assert.equal(brushed.marks["IT|B|B2|2026-12-19|10"], "P");
  assert.equal(brushed.marks["IT|B|B2|2026-12-19|11"], "P");
  assert.equal(brushed.marks["IT|B|B2|2026-12-19|12"], "P");
  assert.equal(combinedMarks["A|A1|2026-12-14|11"], "P");
});

test("year-specific calendars, Year > Branch > Division > Batch > Weekday tree, and SY migration", () => {
  // Independent year calendars under CALENDARS, with SY dates preserved intact.
  assert.notEqual(CALENDARS.SY, CALENDARS.TY);
  assert.notEqual(CALENDARS.SY.offRanges, CALENDARS.TY.offRanges);
  assert.equal(CALENDARS.SY.start, START);
  assert.equal(CALENDARS.SY.last, LAST);
  assert.deepEqual(getYearCalendar("SY").months, ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"]);
  assert.ok(ACADEMIC_YEARS.TY.calendar === CALENDARS.TY);

  // TIMETABLES structured as Year > Branch > Division > Batch > Weekday.
  assert.equal(TIMETABLES.SY.Computers.B.B2.weekdays[1][0].sub, "WP Lab");
  assert.equal(TIMETABLES.SY.IT.A.A1.weekdays[1][0].sub, "AM-IV TUT");
  assert.deepEqual(Object.keys(TIMETABLES.TY), ["Computers", "IT"]);
  assert.deepEqual(getBranchList("TY"), ["Computers", "IT"]);
  assert.equal(ACADEMIC_YEARS.TY.branches.IT.start, "2026-12-07");

  // SY circular overrides do not apply to TY.
  assert.equal(overrideFor("SY", "Computers", "B", "2026-12-10") !== null, true);
  assert.equal(overrideFor("TY", "Computers", "B", "2026-12-10"), null);
  assert.equal(overrideFor("TY", "IT", "A", "2026-12-10"), null);
  assert.equal(overrideFor("TY", "IT", "A", "2026-12-11"), null);

  // Existing pre-Year SY IT & SY Computers saved data migrate safely to year = "SY" without losing marks.
  const preYearIT = parseState(JSON.stringify({
    v: 2,
    branch: "IT",
    division: "B",
    batch: "B2",
    marks: { "IT|B|B2|2026-12-14|11": "P", "IT|B|B2|2026-12-14|12": "A" },
    welcomeDismissed: true,
    calMonth: "2026-12",
    savedAt: 9000,
    "overrides-v2": true,
    overrideNotice: false
  }));
  assert.equal(preYearIT.ok, true);
  assert.equal(preYearIT.state.year, "SY");
  assert.equal(preYearIT.state.branch, "IT");
  assert.deepEqual(preYearIT.state.marks, {
    "IT|B|B2|2026-12-14|11": "P",
    "IT|B|B2|2026-12-14|12": "A"
  });

  // Valid year/branch structure (TY + IT) parses; invalid year/branch combinations are rejected cleanly.
  assert.equal(parseState(JSON.stringify({ v: 2, year: "TY", branch: "IT" })).ok, true);
  assert.equal(parseState(JSON.stringify({ v: 2, year: "TY", branch: "Civil" })).ok, false);
  assert.equal(parseState(JSON.stringify({ v: 2, year: "BE", branch: "Computers" })).ok, false);

  // markKey supports non-SY 6-part keys isolated from SY.
  assert.equal(markKey("TY", "Computers", "A", "A1", "2026-12-14", 10), "TY|Computers|A|A1|2026-12-14|10");
  assert.equal(markKey("SY", "Computers", "A", "A1", "2026-12-14", 10), "A|A1|2026-12-14|10");
  assert.equal(markKey("SY", "IT", "A", "A1", "2026-12-14", 10), "IT|A|A1|2026-12-14|10");
});

test("TY Computers divisions A, B, C have exact batch labs, rooms, Saturday patterns, and isolated 6-part marks", () => {
  const expectedLabs = {
    A: ["BDA LAB", "ML-LAB", "NLP LAB", "SPCC-LAB"],
    B: ["BDA LAB", "ML-LAB", "NLP LAB", "SPCC-LAB"],
    C: ["EHCL LAB", "ML-LAB", "NCS LAB", "SPCC-LAB"]
  };

  for (const div of ["A", "B", "C"]) {
    for (const batch of getBatchesForDivision("TY", "Computers", div)) {
      const labs = [];
      for (let i = 0; i < 5; i++) {
        const d = addDays("2026-12-14", i);
        for (const b of getLecturesForDate("TY", "Computers", div, batch, d)) {
          if (b.type === "lab") {
            assert.equal(b.h, 2, `TY/Computers/${div}/${batch} ${b.sub} lab must be 2h`);
            labs.push(b.sub);
          }
          assert.notEqual(b.sub, "Student Chapter Activity");
        }
      }
      assert.deepEqual(labs.slice().sort(), expectedLabs[div], `TY/Computers/${div}/${batch} weekly labs mismatch`);

      // Saturday 1/3 vs 2/4: 3 morning hours, no Placement Activity, no 5th Saturday lectures.
      const sat13 = getLecturesForDate("TY", "Computers", div, batch, "2026-12-19"); // 3rd Sat
      const sat24 = getLecturesForDate("TY", "Computers", div, batch, "2026-12-12"); // 2nd Sat
      assert.equal(sat13.reduce((s, b) => s + b.h, 0), 3);
      assert.equal(sat24.reduce((s, b) => s + b.h, 0), 3);
      assert.deepEqual(getLecturesForDate("TY", "Computers", div, batch, "2027-01-30"), []);
    }
  }

  // Spot-check exact faculty codes, rooms, and 2h/1h splits across Div A, B, C.
  assert.deepEqual(
    getLecturesForDate("TY", "Computers", "A", "A1", "2026-12-14").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 2, "NLP LAB", "NEA", "S-207"],
      [12, 1, "SPCC", "MSK", "R-402"],
      [13, 1, "DL3-BDA", "MEM", "R-402"],
      [15, 2, "Project A", "-", "R-402"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("TY", "Computers", "B", "B2", "2026-12-18").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 1, "ML", "PAJ", "R-201"],
      [11, 1, "SPCC", "PPS", "R-201"],
      [12, 1, "DL4-NLP", "DHA", "R-201"],
      [14, 1, "DL3-BDA", "NEA", "R-201"],
      [15, 1, "ILOC-PE", "Dr.Padmakshan", "P-401"],
      [16, 1, "Project A", "-", "R-201"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("TY", "Computers", "C", "C4", "2026-12-18").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 1, "ML", "AVP", "R-202"],
      [11, 1, "DLOC-EHCL", "KSC", "R-202"],
      [12, 2, "ML-LAB", "PAJ", "S-205"],
      [15, 1, "ILOC-PE", "Dr.Padmakshan", "P-401"],
      [16, 1, "Project A", "-", "R-202"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("TY", "Computers", "C", "C1", "2026-12-19").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 2, "DLOC-EHCL", "KSC", "R-202"],
      [12, 1, "SPCC", "PPS", "R-202"]
    ]
  );

  // Saved TY state round-trips through serializeState/parseState and updates TY stats cleanly.
  const tyMarks = {
    [markKey("TY", "Computers", "C", "C4", "2026-12-14", 10)]: "P",
    [markKey("TY", "Computers", "C", "C4", "2026-12-18", 12)]: "P",
    [markKey("TY", "Computers", "C", "C4", "2026-12-18", 13)]: "P"
  };
  const parsedTY = parseState(serializeState({
    v: 2,
    year: "TY",
    branch: "Computers",
    division: "C",
    batch: "C4",
    marks: tyMarks,
    welcomeDismissed: true,
    calMonth: "2026-12",
    savedAt: 12000,
    "overrides-v2": true,
    overrideNotice: false
  }));
  assert.equal(parsedTY.ok, true);
  assert.equal(parsedTY.state.year, "TY");
  assert.equal(parsedTY.state.branch, "Computers");
  assert.equal(parsedTY.state.division, "C");
  assert.equal(parsedTY.state.batch, "C4");
  assert.deepEqual(parsedTY.state.marks, tyMarks);

  const tyStats = stats("TY", "Computers", "C", "C4", tyMarks, "2026-12-18", 18);
  assert.equal(tyStats["ML-LAB"].att, 2); // 2026-12-18 ML-LAB (2h) marked P; 2026-12-11 ML-LAB (2h) unmarked -> missed
  assert.equal(tyStats["ML-LAB"].miss, 2);
  assert.equal(tyStats["ML-LAB"].held, 4);
});

test("TY IT Div A (A1-A4) & Div B (B1-B2): 27/24 Mon-Fri hrs, 3 Sat hrs, IL-OC toggle, Dec 7-12, and 5th Sat", () => {
  assert.deepEqual(getDivisionsForBranch("TY", "IT"), ["A", "B"]);
  assert.deepEqual(getBatchesForDivision("TY", "IT", "A"), ["A1", "A2", "A3", "A4"]);
  assert.deepEqual(getBatchesForDivision("TY", "IT", "B"), ["B1", "B2"]);

  assert.equal(hasIlocSlot("TY", "IT", "A"), true);
  assert.equal(hasIlocSlot("TY", "IT", "B"), true);
  assert.equal(hasIlocSlot("SY", "Computers", "B"), false);
  assert.equal(hasIlocSlot("SY", "IT", "A"), false);
  assert.equal(hasIlocSlot("TY", "Computers", "A"), false);

  const expectedLabs = {
    A: ["DL LAB", "DMBI LAB", "GAFS LAB", "ML-LAB"],
    B: ["CS LAB", "DMBI LAB", "ML-LAB", "PT LAB"]
  };

  for (const div of ["A", "B"]) {
    for (const batch of getBatchesForDivision("TY", "IT", div)) {
      let commonHours = 0;
      let batchHours = 0;
      let projectHours = 0;
      let ilocHours = 0;
      const labs = [];

      // Full normal week Mon 2026-12-14 to Fri 2026-12-18
      for (let i = 0; i < 5; i++) {
        const d = addDays("2026-12-14", i);
        for (const b of getLecturesForDate("TY", "IT", div, batch, d)) {
          assert.notEqual(b.sub, "BREAK");
          assert.notEqual(b.sub, "Student Chapter Activity");
          assert.ok(b.s >= 10, `TY/IT/${div}/${batch} must not include Tue 9-10 slot (got start=${b.s})`);
          if (b.type === "lab" || b.type === "tutorial") {
            assert.equal(b.h, 2, `TY/IT/${div}/${batch} ${b.sub} lab must be 2h`);
            batchHours += b.h;
            labs.push(b.sub);
          } else if (b.sub === "Major Project I") {
            projectHours += b.h;
          } else if (b.sub === "IL-OC") {
            ilocHours += b.h;
          } else {
            commonHours += b.h;
          }
        }
      }

      assert.equal(commonHours, 12, `TY/IT/${div}/${batch} expected 12 common lecture hrs, got ${commonHours}`);
      assert.equal(batchHours, 8, `TY/IT/${div}/${batch} expected 8 batch lab hrs, got ${batchHours}`);
      assert.equal(projectHours, 4, `TY/IT/${div}/${batch} expected 4 Major Project I hrs, got ${projectHours}`);
      assert.equal(ilocHours, 3, `TY/IT/${div}/${batch} expected 3 IL-OC hrs, got ${ilocHours}`);
      assert.equal(commonHours + batchHours + projectHours + ilocHours, 27);
      assert.deepEqual(labs.slice().sort(), expectedLabs[div]);

      // When IL-OC is turned off, Mon-Fri total drops from 27 to 24 and no IL-OC slots appear.
      let offHours = 0;
      for (let i = 0; i < 5; i++) {
        const d = addDays("2026-12-14", i);
        for (const b of getLecturesForDate("TY", "IT", div, batch, d, { attendIloc: false })) {
          assert.notEqual(b.sub, "IL-OC");
          offHours += b.h;
        }
      }
      assert.equal(offHours, 24, `TY/IT/${div}/${batch} expected 24 Mon-Fri hrs without IL-OC, got ${offHours}`);

      // Saturdays: 1st/3rd & 2nd/4th each have 3 counted hours; 5th Saturday has none with explicit reason.
      const sat2 = getLecturesForDate("TY", "IT", div, batch, "2026-12-12"); // 2nd Sat
      const sat3 = getLecturesForDate("TY", "IT", div, batch, "2026-12-19"); // 3rd Sat
      const satJan2 = getLecturesForDate("TY", "IT", div, batch, "2027-01-09"); // 2nd Sat Jan
      assert.equal(sat2.reduce((s, x) => s + x.h, 0), 3);
      assert.equal(sat3.reduce((s, x) => s + x.h, 0), 3);
      assert.equal(satJan2.reduce((s, x) => s + x.h, 0), 3);
      assert.deepEqual(getLecturesForDate("TY", "IT", div, batch, "2027-01-30"), []);
      assert.equal(
        dayColor("TY", "IT", div, batch, "2027-01-30", {}).reason,
        "5th Saturday (timetable doesn't specify lectures)"
      );

      // Week of Dec 7-12 works identically to the following week (no SY override interference).
      for (let i = 0; i < 6; i++) {
        const early = addDays("2026-12-07", i);
        const nextWeek = addDays("2026-12-14", i);
        if (i < 5) {
          assert.deepEqual(
            getLecturesForDate("TY", "IT", div, batch, early).map(x => [x.s, x.h, x.sub, x.fac, x.room]),
            getLecturesForDate("TY", "IT", div, batch, nextWeek).map(x => [x.s, x.h, x.sub, x.fac, x.room])
          );
        } else {
          // 2026-12-12 (2nd Sat) equals 2027-01-09 (2nd Sat)
          assert.deepEqual(
            getLecturesForDate("TY", "IT", div, batch, early).map(x => [x.s, x.h, x.sub, x.fac, x.room]),
            satJan2.map(x => [x.s, x.h, x.sub, x.fac, x.room])
          );
        }
      }
    }
  }

  // Spot-check exact faculty codes, rooms, and 2h/1h blocks.
  assert.deepEqual(
    getLecturesForDate("TY", "IT", "A", "A2", "2026-12-09").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 2, "ML-LAB", "SSM", "S-101B"],
      [12, 1, "DMBI", "PPN", "P-401"],
      [14, 1, "ML", "SSM", "P-401"],
      [15, 2, "IL-OC", "-", null]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("TY", "IT", "A", "A2", "2026-12-10").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 1, "DL3-DL", "VPB", "P-401"],
      [11, 1, "DLOC-GAFS", "DVK", "P-401"],
      [12, 2, "GAFS LAB", "SGJ", "S-111"],
      [15, 2, "Major Project I", "-", "P-401"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("TY", "IT", "A", "A4", "2026-12-11").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 1, "ML", "SSM", "P-401"],
      [11, 1, "DMBI", "PPN", "P-401"],
      [12, 2, "ML-LAB", "SSM", "S-110"],
      [15, 1, "DLOC-GAFS", "DVK", "P-302"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("TY", "IT", "B", "B1", "2026-12-07").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [11, 1, "ML", "DVK", "P-303"],
      [12, 1, "DMBI", "LJP", "P-303"],
      [14, 2, "ML-LAB", "DVK", "S-110"],
      [16, 1, "Major Project I", "-", "R-302"]
    ]
  );
  assert.deepEqual(
    getLecturesForDate("TY", "IT", "B", "B2", "2026-12-19").map(b => [b.s, b.h, b.sub, b.fac, b.room]),
    [
      [10, 1, "DL3-PT", "RRT", "P-303"],
      [11, 2, "CS", "SPG", "P-303"]
    ]
  );

  // attendIloc state persistence, validation, and stats filtering.
  const tyItMarks = {
    [markKey("TY", "IT", "A", "A1", "2026-12-08", 10)]: "A", // Tue IL-OC
    [markKey("TY", "IT", "A", "A1", "2026-12-08", 11)]: "P"  // Tue DMBI
  };
  const onStats = stats("TY", "IT", "A", "A1", tyItMarks, "2026-12-08", 12, { attendIloc: true });
  const offStats = stats("TY", "IT", "A", "A1", tyItMarks, "2026-12-08", 12, { attendIloc: false });
  assert.equal(onStats["IL-OC"].held, 1);
  assert.equal(offStats["IL-OC"], undefined);
  assert.equal(offStats.DMBI.att, 1);

  const parsedOff = parseState(serializeState({
    v: 2,
    year: "TY",
    branch: "IT",
    division: "B",
    batch: "B1",
    attendIloc: false,
    marks: tyItMarks,
    savedAt: 15000
  }));
  assert.equal(parsedOff.ok, true);
  assert.equal(parsedOff.state.attendIloc, false);
  assert.equal(parseState(JSON.stringify({ v: 2, year: "TY", branch: "IT", attendIloc: "yes" })).ok, false);
});

test("winter break ends Sunday 2027-01-03 and regular classes resume Monday 2027-01-04 for all years and branches", () => {
  const profiles = [
    ["SY", "Computers", "B", "B2"],
    ["SY", "IT", "A", "A1"],
    ["SY", "IT", "B", "B1"],
    ["TY", "Computers", "A", "A1"],
    ["TY", "IT", "A", "A1"],
    ["TY", "IT", "B", "B1"]
  ];
  for (const [yr, br, div, batch] of profiles) {
    assert.deepEqual(getLecturesForDate(yr, br, div, batch, "2026-12-31"), []);
    assert.deepEqual(getLecturesForDate(yr, br, div, batch, "2027-01-01"), []);
    assert.deepEqual(getLecturesForDate(yr, br, div, batch, "2027-01-02"), []);
    assert.deepEqual(getLecturesForDate(yr, br, div, batch, "2027-01-03"), []);
    assert.equal(dayColor(yr, br, div, batch, "2027-01-01", {}).reason, "New Year's Day");
    assert.equal(dayColor(yr, br, div, batch, "2027-01-02", {}).reason, "Christmas and winter break");
    assert.equal(dayColor(yr, br, div, batch, "2027-01-03", {}).reason, "Christmas and winter break");
    assert.ok(getLecturesForDate(yr, br, div, batch, "2027-01-04").length > 0, `${yr}/${br}/${div}/${batch} must have classes on Mon Jan 4`);
    assert.equal(dayColor(yr, br, div, batch, "2027-01-04", {}).color, "neutral");
  }
});

console.log(`All ${passed} tests passed.`);
