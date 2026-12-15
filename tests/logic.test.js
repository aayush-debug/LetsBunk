"use strict";

const assert = require("assert").strict;
const DATA = require("../js/data.js");
const LOGIC = require("../js/logic.js");

const { START, LAST, DIVS } = DATA;
const { addDays, nowInfo, blocksOn, ended, stats, pastDays, dayColor, migrateMarks, migrateState } = LOGIC;

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("calendar constants match 2026-12-07 to 2027-04-02 for divisions A, B, C", () => {
  assert.equal(START, "2026-12-07");
  assert.equal(LAST, "2027-04-02");
  assert.deepEqual(Object.keys(DIVS), ["A", "B", "C"]);
  assert.deepEqual(DIVS.A.batches, ["A1", "A2", "A3"]);
  assert.deepEqual(DIVS.B.batches, ["B1", "B2", "B3"]);
  assert.deepEqual(DIVS.C.batches, ["C1", "C2", "C3"]);
});

test("every division and batch has exactly 77 teaching days", () => {
  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const days = pastDays(div, batch, LAST, true);
      assert.equal(days.length, 77, `${div}/${batch} expected 77 teaching days, got ${days.length}`);
      assert.equal(days[0], "2026-12-07", `${div}/${batch} should start on 2026-12-07`);
      assert.equal(days[days.length - 1], "2027-04-02", `${div}/${batch} should end on 2027-04-02`);
      // Outside range, Sundays, and holidays return no blocks.
      assert.deepEqual(blocksOn(div, batch, "2026-12-06"), []);
      assert.deepEqual(blocksOn(div, batch, "2027-04-03"), []);
      assert.deepEqual(blocksOn(div, batch, "2026-12-13"), []); // Sunday
      assert.deepEqual(blocksOn(div, batch, "2026-12-25"), []); // Christmas
      assert.deepEqual(blocksOn(div, batch, "2027-01-26"), []); // Republic Day
      assert.deepEqual(blocksOn(div, batch, "2027-02-04"), []); // Alegria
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
      // 2026-12-07 (Mon) to 2026-12-11 (Fri) is a full holiday-free week.
      for (let i = 0; i < 5; i++) {
        const d = addDays("2026-12-07", i);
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
      // Check full week Mon-Sat (2026-12-07 to 2026-12-12)
      for (let i = 0; i < 6; i++) {
        const d = addDays("2026-12-07", i);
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

test("Saturday 1/3 vs 2/4 pattern and Placement Activity exclusion", () => {
  // 2026-12-12 is 2nd Saturday (SAT24); 2026-12-19 is 3rd Saturday (SAT13); 2027-01-02 is 1st Saturday (SAT13)
  assert.deepEqual(
    blocksOn("A", "A1", "2026-12-12").map(b => [b.sub, b.count]),
    [["Placement Activity", false], ["CGVR", true], ["WP", true]]
  );
  assert.deepEqual(
    blocksOn("A", "A1", "2026-12-19").map(b => [b.sub, b.count]),
    [["Placement Activity", false], ["OS", true], ["DAA", true]]
  );
  assert.deepEqual(
    blocksOn("B", "B1", "2027-01-02").map(b => [b.sub, b.count]),
    [["Placement Activity", false], ["DAA", true], ["OS", true]]
  );
  assert.deepEqual(
    blocksOn("C", "C2", "2026-12-12").map(b => [b.sub, b.count]),
    [["Placement Activity", false], ["WP", true], ["CGVR", true]]
  );

  const s = stats("B", "B1", {}, "2026-12-06", 0);
  assert.equal("Placement Activity" in s, false, "Placement Activity must not appear in stats");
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
  assert.equal(after["OS Lab"].done, 0);
  assert.equal(after["OS Lab"].miss, 0);
  assert.equal(after["OS Lab"].max, Math.floor(after["OS Lab"].total / 4));

  assert.equal(after.DAA.total, before.DAA.total - 1);
  assert.equal(after.DAA.mass, 1);
  assert.equal(after.DAA.done, 0);
  assert.equal(after.DAA.miss, 0);
  assert.equal(after.DAA.max, Math.floor(after.DAA.total / 4));
});

test("an unmarked past lecture counts as missed until marked", () => {
  // On 2026-12-07 (Mon) at 12:00 for A1:
  // 11-12 PFM (s+h = 12 <= 12) has ended -> past and unmarked -> missed.
  // 12-13 CGVR (s+h = 13 > 12) has not ended -> future -> not missed.
  const midDay = stats("A", "A1", {}, "2026-12-07", 12);
  assert.equal(midDay.PFM.done, 1);
  assert.equal(midDay.PFM.miss, 1);
  assert.equal(midDay.PFM.unm, 1);
  assert.equal(midDay.PFM.att, 0);
  assert.equal(midDay.PFM.pct, 0);
  assert.equal(midDay.PFM.left, midDay.PFM.max - 1);

  assert.equal(midDay.CGVR.done, 0);
  assert.equal(midDay.CGVR.miss, 0);
  assert.equal(midDay.CGVR.unm, 0);
  assert.equal(midDay.CGVR.pct, null);
  assert.equal(midDay.CGVR.left, midDay.CGVR.max);

  // Marking PFM as Present flips it from missed/unmarked to attended.
  const marked = stats("A", "A1", { "A|A1|2026-12-07|11": "P" }, "2026-12-07", 12);
  assert.equal(marked.PFM.done, 1);
  assert.equal(marked.PFM.att, 1);
  assert.equal(marked.PFM.miss, 0);
  assert.equal(marked.PFM.unm, 0);
  assert.equal(marked.PFM.pct, 100);
  assert.equal(marked.PFM.left, marked.PFM.max);

  // Next day morning (2026-12-08 09:00): all of 2026-12-07's 5 lecture hours for A1 count as missed if unmarked.
  const nextDay = stats("A", "A1", {}, "2026-12-08", 9);
  const totalUnmarked = Object.values(nextDay).reduce((sum, s) => sum + s.unm, 0);
  const totalMissed = Object.values(nextDay).reduce((sum, s) => sum + s.miss, 0);
  assert.equal(totalUnmarked, 5);
  assert.equal(totalMissed, 5);
});

test("75% threshold formula floor(total / 4) and bunks left", () => {
  for (const [div, info] of Object.entries(DIVS)) {
    for (const batch of info.batches) {
      const s = stats(div, batch, {}, "2026-12-06", 0);
      for (const subj of Object.values(s)) {
        assert.equal(subj.max, Math.floor(subj.total / 4));
        assert.equal(subj.left, subj.max - subj.miss);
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

  // Full v1 state migration infers div = "B" and migrates marks cleanly.
  const migratedState = migrateState({
    batch: "B1",
    marks: { "B1|2026-12-08|11": "P" },
    done: true
  });
  assert.deepEqual(migratedState, {
    div: "B",
    batch: "B1",
    marks: { "B|B1|2026-12-08|11": "P" },
    welcomeDismissed: false
  });

  // Preserves welcomeDismissed when saved.
  const dismissedState = migrateState({
    div: "A",
    batch: "A2",
    marks: {},
    welcomeDismissed: true
  });
  assert.equal(dismissedState.welcomeDismissed, true);

  // Migrated mark at 2026-12-08 11:00 (OS for B1) is recognized by stats().
  const s = stats(migratedState.div, migratedState.batch, migratedState.marks, "2026-12-08", 12);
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
  const doneBeforeSix = Object.values(statsBeforeSix).reduce((sum, s) => sum + s.done, 0);
  // 2026-12-07 (5h) + 2026-12-08 (6h) = 11h finished; none of 2026-12-09 counted yet.
  assert.equal(doneBeforeSix, 11);

  // 2026-12-09 06:00 AM local: switches to 2026-12-09; none of 2026-12-09's lectures have ended yet.
  const atSix = nowInfo(new Date(2026, 11, 9, 6, 0, 0));
  assert.equal(atSix.today, "2026-12-09");
  assert.equal(atSix.nowH, 6);
  assert.equal(dec9Blocks.some(b => ended(b, atSix.today, atSix.nowH)), false);

  const statsAtSix = stats("A", "A1", {}, atSix.today, atSix.nowH);
  const doneAtSix = Object.values(statsAtSix).reduce((sum, s) => sum + s.done, 0);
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

  // Green: every counted lecture attended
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

  // Red: every counted lecture missed
  const allAbsent = {
    "B|B1|2026-12-07|10": "A",
    "B|B1|2026-12-07|11": "A",
    "B|B1|2026-12-07|12": "A",
    "B|B1|2026-12-07|14": "A",
    "B|B1|2026-12-07|15": "A",
    "B|B1|2026-12-07|16": "A"
  };
  assert.deepEqual(dayColor("B", "B1", date, allAbsent), { color: "red", symbol: "✕", reason: null });

  // Mass bunk day: every counted lecture mass-bunked
  const allMass = {
    "B|B1|2026-12-07|10": "M",
    "B|B1|2026-12-07|11": "M",
    "B|B1|2026-12-07|12": "M",
    "B|B1|2026-12-07|14": "M",
    "B|B1|2026-12-07|15": "M",
    "B|B1|2026-12-07|16": "M"
  };
  assert.deepEqual(dayColor("B", "B1", date, allMass), { color: "mass", symbol: "MB", reason: null });

  // Saturday with Placement Activity unmarked: only counts lectures that count (11:00 and 12:00)
  const satAllMass = { "B|B1|2026-12-12|11": "M", "B|B1|2026-12-12|12": "M" };
  assert.deepEqual(dayColor("B", "B1", "2026-12-12", satAllMass), { color: "mass", symbol: "MB", reason: null });
  const satAllPresent = { "B|B1|2026-12-12|11": "P", "B|B1|2026-12-12|12": "P" };
  assert.deepEqual(dayColor("B", "B1", "2026-12-12", satAllPresent), { color: "green", symbol: "✓", reason: null });

  // Holidays, Sundays, outside term
  assert.deepEqual(dayColor("B", "B1", "2026-12-25", {}), { color: "off", symbol: "", reason: "Christmas and winter break" });
  assert.deepEqual(dayColor("B", "B1", "2027-01-26", {}), { color: "off", symbol: "", reason: "Republic Day" });
  assert.deepEqual(dayColor("B", "B1", "2026-12-13", {}), { color: "off", symbol: "", reason: "Sunday" });
  assert.deepEqual(dayColor("B", "B1", "2026-12-04", {}), { color: "off", symbol: "", reason: "Outside term" });
});

console.log(`All ${passed} tests passed.`);
