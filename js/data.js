(function (root) {
  "use strict";

  const START = "2026-12-07";
  const LAST = "2027-04-02";
  const KEY = "letsbunk:v2";
  const LEGACY_KEYS = ["bunkmaster.v1", "letsbunk.v1"];
  const CLEARED_OVERRIDES_KEY = "letsbunk:cleared-overrides";
  const YEARS = ["SY"];
  const DEFAULT_BRANCH = "Computers";

  // Non-lecture days from the term calendar (shared across branches and divisions).
  const OFF_R = [
    ["2026-12-25", "2026-12-31", "Christmas and winter break"],
    ["2027-01-01", "2027-01-01", "New Year's Day"],
    ["2027-01-16", "2027-01-16", "IA-I"],
    ["2027-01-23", "2027-01-23", "Community's Day"],
    ["2027-01-25", "2027-01-25", "IA-I"],
    ["2027-01-26", "2027-01-26", "Republic Day"],
    ["2027-01-30", "2027-01-30", "IA-I"],
    ["2027-02-02", "2027-02-07", "Alegria"],
    ["2027-02-19", "2027-02-19", "Shiv Jayanti"],
    ["2027-03-06", "2027-03-06", "Maha Shivratri"],
    ["2027-03-10", "2027-03-10", "Ramzan Eid (tentative)"],
    ["2027-03-20", "2027-03-20", "IA-II"],
    ["2027-03-22", "2027-03-22", "Holi"],
    ["2027-03-26", "2027-03-26", "Good Friday"],
    ["2027-03-27", "2027-03-27", "IA-II"],
    ["2027-04-03", "2027-04-03", "IA-II"]
  ];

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

  const BRANCHES = {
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
      start: "2026-12-14",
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

  // Legacy alias for Computers divisions (keeps existing references working seamlessly).
  const DIVS = BRANCHES.Computers.divisions;
  const SAT = [PL()];

  // One-off date-specific schedule overrides from college circulars (scoped to Computers unless keyed by branch).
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
    DEFAULT_BRANCH,
    OFF_R,
    SAT,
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
