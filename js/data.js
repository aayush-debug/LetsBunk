(function (root) {
  "use strict";

  const KEY = "letsbunk:v2";
  const LEGACY_KEYS = ["bunkmaster.v1", "letsbunk.v1"];
  const CLEARED_OVERRIDES_KEY = "letsbunk:cleared-overrides";
  const DEFAULT_YEAR = "SY";
  const DEFAULT_BRANCH = "Computers";

  // Year-specific term calendars (term start, term end, display months, non-lecture dates).
  const EVEN_SEM_OFF_R = [
    ["2026-12-25", "2026-12-31", "Christmas and winter break"],
    ["2027-01-01", "2027-01-01", "New Year's Day"],
    ["2027-01-16", "2027-01-16", "IA-I"],
    ["2027-01-18", "2027-01-19", "IA-I"],
    ["2027-01-23", "2027-01-23", "Community's Day"],
    ["2027-01-26", "2027-01-26", "Republic Day"],
    ["2027-02-02", "2027-02-06", "Alegria"],
    ["2027-02-19", "2027-02-19", "Shiv Jayanti"],
    ["2027-03-06", "2027-03-06", "Maha Shivratri"],
    ["2027-03-10", "2027-03-10", "Ramzan Eid (tentative)"],
    ["2027-03-22", "2027-03-22", "Holi"],
    ["2027-03-26", "2027-03-26", "Good Friday"],
    ["2027-04-01", "2027-04-03", "IA-II"],
    ["2027-04-05", "2027-04-06", "Submissions"],
    ["2027-04-07", "2027-04-07", "Gudi Padwa"],
    ["2027-04-08", "2027-04-10", "Viva / Practicals"],
    ["2027-04-12", "2027-04-13", "Viva / Practicals"],
    ["2027-04-14", "2027-04-14", "Ambedkar Jayanti"],
    ["2027-04-15", "2027-04-15", "Ram Navami"],
    ["2027-04-16", "2027-04-17", "End Sem Exam"],
    ["2027-04-19", "2027-04-24", "End Sem Exam"],
    ["2027-04-26", "2027-04-30", "End Sem Exam"],
    ["2027-05-01", "2027-05-01", "Maharashtra Day"],
    ["2027-05-17", "2027-05-17", "Bakri Eid (tentative)"]
  ];

  const CALENDARS = {
    SY: {
      start: "2026-12-07",
      last: "2027-03-31",
      months: ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"],
      offRanges: EVEN_SEM_OFF_R.map(r => r.slice())
    },
    TY: {
      start: "2026-12-07",
      last: "2027-03-31",
      months: ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04"],
      offRanges: EVEN_SEM_OFF_R.map(r => r.slice())
    }
  };

  // Legacy SY top-level aliases (kept intact for existing helpers and tests).
  const START = CALENDARS.SY.start;
  const LAST = CALENDARS.SY.last;
  const OFF_R = CALENDARS.SY.offRanges;

  // Timetable schema: Branch > Division > Weekday (1=Mon..5=Fri, sat13=1st/3rd Sat, sat24=2nd/4th Sat).
  // Each slot: { start, end, sub, fac, room, type, batches } where batches is "all" or an array like ["A1"].
  // Slot types: "lecture" | "lab" | "tutorial" | "placement" | "other".
  const L = (start, sub, fac, room, batches) => ({
    start,
    end: start + 1,
    sub,
    fac: fac || "-",
    room: room || null,
    type: "lecture",
    batches: batches || "all"
  });
  const P2 = (start, type, sub, fac, room, batch) => ({
    start,
    end: start + 2,
    sub,
    fac: fac || "-",
    room: room || null,
    type,
    batches: [batch]
  });
  const PL = room => ({
    start: 10,
    end: 11,
    sub: "Placement Activity",
    fac: "-",
    room: room || null,
    type: "placement",
    batches: "all"
  });

  const SY_BRANCHES = {
    Computers: {
      year: "SY",
      label: "Computers",
      shortLabel: "Comp",
      start: "2026-12-07",
      divisions: {
        A: {
          year: "SY",
          room: null,
          batches: ["A1", "A2", "A3"],
          weekdays: {
            1: [
              L(11, "PFM", "PRN"),
              L(12, "CGVR", "SHS"),
              L(14, "WP", "BSP"),
              P2(15, "lab", "OS Lab", "SHC", null, "A1"),
              P2(15, "tutorial", "AM-IV Tuts", "ASM", null, "A2"),
              P2(15, "lab", "DAA Lab", "KIR", null, "A3")
            ],
            2: [
              P2(10, "lab", "WP Lab", "RAF", null, "A1"),
              P2(10, "lab", "OS Lab", "SHC", null, "A2"),
              P2(10, "tutorial", "AM-IV Tuts", "ASM", null, "A3"),
              L(12, "DAA", "KIR"),
              L(14, "CGVR", "SHS"),
              L(15, "OS", "SHC"),
              L(16, "EN", "ARA")
            ],
            3: [
              L(11, "AM-IV", "ASM"),
              L(12, "OS", "SHC"),
              L(13, "DAA", "KIR"),
              P2(15, "lab", "DAA Lab", "KIR", null, "A1"),
              P2(15, "lab", "WP Lab", "RAF", null, "A2"),
              P2(15, "lab", "OS Lab", "SHC", null, "A3")
            ],
            4: [
              L(11, "OS", "SHC"),
              L(12, "AM-IV", "ASM"),
              L(14, "WP", "BSP"),
              L(15, "EN", "ARA"),
              L(16, "PFM", "PRN")
            ],
            5: [
              P2(10, "tutorial", "AM-IV Tuts", "ASM", null, "A1"),
              P2(10, "lab", "DAA Lab", "KIR", null, "A2"),
              P2(10, "lab", "WP Lab", "RAF", null, "A3"),
              L(12, "DAA", "KIR"),
              L(14, "CGVR", "SHS"),
              L(15, "AM-IV", "ASM")
            ]
          },
          sat13: [PL(), L(11, "OS", "SHC"), L(12, "DAA", "KIR")],
          sat24: [PL(), L(11, "CGVR", "SHS"), L(12, "WP", "BSP")]
        },
        B: {
          year: "SY",
          room: null,
          batches: ["B1", "B2", "B3"],
          weekdays: {
            1: [
              P2(10, "lab", "OS Lab", "SHC", null, "B1"),
              P2(10, "lab", "WP Lab", "RAF", null, "B2"),
              P2(10, "tutorial", "AM-IV Tuts", "ASM", null, "B3"),
              L(12, "DAA", "KIR"),
              L(14, "WP", "NVG"),
              L(15, "PFM", "PRN"),
              L(16, "EN", "ARA")
            ],
            2: [
              L(11, "OS", "DE"),
              L(12, "AM-IV", "ASM"),
              L(14, "DAA", "KIR"),
              P2(15, "lab", "DAA Lab", "TEM", null, "B1"),
              P2(15, "lab", "OS Lab", "PRK", null, "B2"),
              P2(15, "lab", "WP Lab", "BSP", null, "B3")
            ],
            3: [
              L(10, "OS", "DE"),
              L(11, "WP", "NVG"),
              P2(12, "tutorial", "AM-IV Tuts", "ASM", null, "B1"),
              P2(12, "lab", "DAA Lab", "PPR", null, "B2"),
              P2(12, "lab", "OS Lab", "PRK", null, "B3"),
              L(15, "CGVR", "SHS")
            ],
            4: [
              P2(10, "lab", "WP Lab", "PPR", null, "B1"),
              P2(10, "tutorial", "AM-IV Tuts", "SAB", null, "B2"),
              P2(10, "lab", "DAA Lab", "KIR", null, "B3"),
              L(12, "EN", "ARA"),
              L(14, "CGVR", "SHS"),
              L(15, "DAA", "KIR"),
              L(16, "AM-IV", "ASM")
            ],
            5: [
              L(10, "CGVR", "SHS"),
              L(11, "OS", "DE"),
              L(12, "AM-IV", "ASM"),
              L(14, "PFM", "PRN")
            ]
          },
          sat13: [PL(), L(11, "DAA", "KIR"), L(12, "OS", "DE")],
          sat24: [PL(), L(11, "WP", "NVG"), L(12, "CGVR", "SHS")]
        },
        C: {
          year: "SY",
          room: null,
          batches: ["C1", "C2", "C3"],
          weekdays: {
            1: [
              L(10, "DAA", "JPC"),
              L(11, "OS", "SAS"),
              L(12, "WP", "BSP"),
              L(14, "CGVR", "RAG"),
              P2(15, "tutorial", "AM-IV Tuts", "MDK", null, "C1"),
              P2(15, "lab", "WP Lab", "BSP", null, "C2"),
              P2(15, "lab", "OS Lab", "SAS", null, "C3")
            ],
            2: [
              L(11, "DAA", "JPC"),
              P2(12, "lab", "WP Lab", "BSP", null, "C1"),
              P2(12, "tutorial", "AM-IV Tuts", "MDK", null, "C2"),
              P2(12, "lab", "DAA Lab", "JPC", null, "C3"),
              L(15, "AM-IV", "AI"),
              L(16, "PFM", "PRN")
            ],
            3: [
              L(11, "AM-IV", "AI"),
              L(12, "OS", "SAS"),
              L(13, "CGVR", "RAG"),
              L(15, "DAA", "JPC"),
              L(16, "EN", "ARA")
            ],
            4: [
              L(11, "OS", "SAS"),
              L(12, "WP", "BSP"),
              L(14, "PFM", "PRN"),
              P2(15, "lab", "DAA Lab", "JPC", null, "C1"),
              P2(15, "lab", "OS Lab", "SAS", null, "C2"),
              P2(15, "lab", "WP Lab", "BSP", null, "C3")
            ],
            5: [
              P2(10, "lab", "OS Lab", "PRK", null, "C1"),
              P2(10, "lab", "DAA Lab", "JPC", null, "C2"),
              P2(10, "tutorial", "AM-IV Tuts", "MDK", null, "C3"),
              L(12, "AM-IV", "AI"),
              L(14, "CGVR", "RAG"),
              L(15, "EN", "ARA")
            ]
          },
          sat13: [PL(), L(11, "DAA", "JPC"), L(12, "OS", "SAS")],
          sat24: [PL(), L(11, "WP", "BSP"), L(12, "CGVR", "RAG")]
        }
      }
    },

    IT: {
      year: "SY",
      label: "IT",
      shortLabel: "IT",
      start: "2026-12-07",
      end: null,
      divisions: {
        A: {
          year: "SY",
          room: "R-301",
          batches: ["A1", "A2", "A3"],
          weekdays: {
            1: [
              P2(10, "tutorial", "AM-IV TUT", "SAB", "R-303", "A1"),
              P2(10, "lab", "WP LAB", "CHR", "S-301", "A2"),
              P2(10, "lab", "CNS-LAB", "PGT", "S-101A", "A3"),
              L(12, "CALD", "TEM", "R-301"),
              L(14, "CNS", "PGT", "R-301"),
              L(15, "AM-IV", "SAB", "R-301")
            ],
            2: [
              L(11, "CNS", "PGT", "R-301"),
              L(12, "WP", "CHR", "R-301"),
              P2(14, "lab", "WP LAB", "CHR", "S-301", "A1"),
              P2(14, "lab", "CNS-LAB", "PGT", "S-101A", "A2"),
              P2(14, "tutorial", "AM-IV TUT", "SAB", "R-303", "A3")
            ],
            3: [
              P2(10, "lab", "CNS-LAB", "PGT", "S-101A", "A1"),
              P2(10, "tutorial", "AM-IV TUT", "SAB", "R-303", "A2"),
              P2(10, "lab", "WP LAB", "CHR", "S-301", "A3"),
              L(12, "ATSS", "RAF", "R-301"),
              L(14, "PFM", "PRN", "R-301"),
              L(15, "CALD", "TEM", "R-301")
            ],
            4: [
              L(11, "CNS", "PGT", "R-301"),
              L(12, "AM-IV", "SAB", "R-301"),
              L(14, "EN", "PRK", "R-301"),
              L(15, "ATSS", "RAF", "R-301")
            ],
            5: [
              L(11, "AM-IV", "SAB", "R-301"),
              L(12, "CALD", "TEM", "R-301"),
              L(14, "ATSS", "RAF", "R-301"),
              L(15, "EN", "PRK", "R-301"),
              L(16, "PFM", "PRN", "R-301")
            ]
          },
          sat13: [PL("S-101A, S-101B, S-101C"), L(11, "ATSS", "RAF", "R-301"), L(12, "CNS", "PGT", "R-301")],
          sat24: [PL("S-101A, S-101B, S-101C"), L(11, "CALD", "TEM", "R-301"), L(12, "WP", "CHR", "R-301")]
        },
        B: {
          year: "SY",
          room: "R-302",
          batches: ["B1", "B2", "B3"],
          weekdays: {
            1: [
              L(11, "EN", "PRK", "R-302"),
              L(12, "CNS", "SW", "R-302"),
              L(14, "ATSS", "RAF", "R-302"),
              L(15, "CALD", "TEM", "R-302")
            ],
            2: [
              L(11, "AM-IV", "MDK", "R-302"),
              L(12, "EN", "PRK", "R-302"),
              L(14, "CNS", "SW", "R-302"),
              L(15, "ATSS", "RAF", "R-302")
            ],
            3: [
              L(11, "PFM", "PRN", "R-302"),
              L(12, "CNS", "SW", "R-302"),
              L(13, "AM-IV", "MDK", "R-302"),
              P2(15, "tutorial", "AM-IV TUT", "MDK", "R-303", "B1"),
              P2(15, "lab", "WP LAB", "CHR", "S-301", "B2"),
              P2(15, "lab", "CNS-LAB", "PGT", "S-101A", "B3")
            ],
            4: [
              P2(10, "lab", "WP LAB", "CHR", "S-301", "B1"),
              P2(10, "lab", "CNS-LAB", "SW", "S-101A", "B2"),
              P2(10, "tutorial", "AM-IV TUT", "MDK", "R-303", "B3"),
              L(12, "ATSS", "RAF", "R-302"),
              L(14, "CALD", "TEM", "R-302"),
              L(15, "AM-IV", "MDK", "R-302")
            ],
            5: [
              L(11, "PFM", "PRN", "R-302"),
              P2(12, "lab", "CNS-LAB", "ARA", "S-101A", "B1"),
              P2(12, "tutorial", "AM-IV TUT", "MDK", "R-303", "B2"),
              P2(12, "lab", "WP LAB", "CHR", "S-301", "B3"),
              L(15, "WP", "CHR", "R-302"),
              L(16, "CALD", "TEM", "R-302")
            ]
          },
          sat13: [PL("S-110, S-111"), L(11, "EN", "PRK", "R-302"), L(12, "CNS", "SW", "R-302")],
          sat24: [PL("S-110, S-111"), L(11, "WP", "CHR", "R-302"), L(12, "AM-IV", "MDK", "R-302")]
        }
      }
    }
  };

  function filterForBatch(slots, batch) {
    return (slots || [])
      .filter(s => s.batches === "all" || (Array.isArray(s.batches) && s.batches.includes(batch)))
      .slice()
      .sort((a, b) => a.start - b.start);
  }

  function buildDivisionBatches(divData) {
    const batchKeys = divData.batches && divData.batches.length ? divData.batches : ["-"];
    const out = {};
    for (const batch of batchKeys) {
      const weekdays = {};
      for (const wd of [1, 2, 3, 4, 5]) {
        weekdays[wd] = filterForBatch(divData.weekdays && divData.weekdays[wd], batch);
      }
      out[batch] = {
        weekdays,
        sat13: filterForBatch(divData.sat13, batch),
        sat24: filterForBatch(divData.sat24, batch)
      };
    }
    return out;
  }

  const ACADEMIC_YEARS = {
    SY: {
      label: "SY",
      fullLabel: "Second Year (SY)",
      calendar: CALENDARS.SY,
      branches: SY_BRANCHES
    },
    TY: {
      label: "TY",
      fullLabel: "Third Year (TY)",
      calendar: CALENDARS.TY,
      branches: {
        Computers: {
          year: "TY",
          label: "Computers",
          shortLabel: "Comp",
          divisions: {}
        }
      }
    }
  };

  // Explicit Year > Branch > Division > Batch > Weekday tree built from ACADEMIC_YEARS.
  const TIMETABLES = {};
  for (const [yearKey, yearCfg] of Object.entries(ACADEMIC_YEARS)) {
    TIMETABLES[yearKey] = {};
    for (const [brKey, brCfg] of Object.entries(yearCfg.branches || {})) {
      TIMETABLES[yearKey][brKey] = {};
      for (const [divKey, divData] of Object.entries(brCfg.divisions || {})) {
        TIMETABLES[yearKey][brKey][divKey] = buildDivisionBatches(divData);
      }
    }
  }

  const YEARS = Object.keys(ACADEMIC_YEARS);
  // Legacy aliases for SY callers and tests.
  const BRANCHES = ACADEMIC_YEARS.SY.branches;
  const DIVS = BRANCHES.Computers.divisions;
  const SAT = [PL()];

  // One-off date-specific schedule overrides from college circulars (scoped to SY Computers unless keyed by year/branch).
  // Replaces the full day for every batch of the listed division only; breaks are omitted and "-" hides faculty.
  const SCHEDULE_OVERRIDES = {
    "2026-12-10": {
      B: [[11, 1, "DAA|-"], [12, 1, "EN|-"], [14, 1, "CGVR|-"], [15, 1, "AM-IV|-"]]
    },
    "2026-12-11": {
      A: [[11, 1, "AM-IV|-"], [12, 1, "DAA|-"], [13, 1, "CGVR|-"]],
      C: [[11, 1, "DAA|-"], [12, 1, "AM-IV|-"], [14, 1, "CGVR|-"], [15, 1, "EN|-"]]
    }
  };

  const DATA = {
    START,
    LAST,
    KEY,
    LEGACY_KEYS,
    CLEARED_OVERRIDES_KEY,
    YEARS,
    DEFAULT_YEAR,
    DEFAULT_BRANCH,
    CALENDARS,
    OFF_R,
    SAT,
    ACADEMIC_YEARS,
    TIMETABLES,
    BRANCHES,
    DIVS,
    SCHEDULE_OVERRIDES
  };
  if (typeof module === "object" && module.exports) {
    module.exports = DATA;
  } else {
    root.LetsBunkData = DATA;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
