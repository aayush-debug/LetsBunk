(function (root) {
  "use strict";

  const KEY = "letsbunk:v2";
  const LEGACY_KEYS = ["bunkmaster.v1", "letsbunk.v1"];
  const CLEARED_OVERRIDES_KEY = "letsbunk:cleared-overrides";
  const DEFAULT_YEAR = "SY";
  const DEFAULT_BRANCH = "Computers";

  // Year-specific term calendars (term start, term end, display months, non-lecture dates).
  const EVEN_SEM_OFF_R = [
    ["2026-12-25", "2027-01-03", "Christmas and winter break"],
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
  const S = (start, hours, type, sub, fac, room, batches) => ({
    start,
    end: start + hours,
    sub,
    fac: fac || "-",
    room: room || null,
    type: type || "lecture",
    batches: batches || "all"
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
          start: "2026-12-07",
          divisions: {
            A: {
              year: "TY",
              stream: "AIDS",
              room: "R-402",
              batches: ["A1", "A2", "A3"],
              weekdays: {
                1: [
                  P2(10, "lab", "NLP LAB", "NEA", "S-207", "A1"),
                  P2(10, "lab", "BDA LAB", "MEM", "R-101 B", "A2"),
                  P2(10, "lab", "ML-LAB", "AVP", "S-206", "A3"),
                  L(12, "SPCC", "MSK", "R-402"),
                  L(13, "DL3-BDA", "MEM", "R-402"),
                  S(15, 2, "other", "Project A", "-", "R-402")
                ],
                2: [
                  L(10, "ILOC", "-"),
                  L(11, "DL4-NLP", "SSG", "R-402"),
                  L(12, "ML", "JSD", "R-402"),
                  P2(14, "lab", "ML-LAB", "AVP", "S-205", "A1"),
                  P2(14, "lab", "SPCC-LAB", "MSK", "S-208", "A2"),
                  P2(14, "lab", "NLP LAB", "NEA", "S-207", "A3")
                ],
                3: [
                  L(10, "DL3-BDA", "MEM", "R-402"),
                  L(11, "SPCC", "MSK", "R-402"),
                  L(12, "DL4-NLP", "SSG", "R-402"),
                  L(13, "ML", "JSD", "R-402"),
                  S(15, 2, "lecture", "ILOC", "-")
                ],
                4: [
                  L(10, "SPCC", "MSK", "R-402"),
                  L(11, "DL4-NLP", "SSG", "R-402"),
                  P2(12, "lab", "BDA LAB", "MEM", "R-101 B", "A1"),
                  P2(12, "lab", "NLP LAB", "NEA", "S-207", "A2"),
                  P2(12, "lab", "SPCC-LAB", "MSK", "S-208", "A3"),
                  S(15, 2, "other", "Project A", "-", "R-402")
                ],
                5: [
                  L(10, "ML", "JSD", "R-402"),
                  L(11, "DL3-BDA", "MEM", "R-402"),
                  P2(12, "lab", "SPCC-LAB", "SGJ", "S-208", "A1"),
                  P2(12, "lab", "ML-LAB", "AVP", "S-206", "A2"),
                  P2(12, "lab", "BDA LAB", "MEM", "R-101 B", "A3"),
                  S(15, 2, "other", "Project A", "-", "R-402")
                ]
              },
              sat13: [L(10, "SPCC", "MSK", "R-402"), S(11, 2, "lecture", "DL3-BDA", "MEM", "R-402")],
              sat24: [L(10, "ML", "JSD", "R-402"), S(11, 2, "lecture", "DL4-NLP", "SSG", "R-402")]
            },
            B: {
              year: "TY",
              stream: "AIDS",
              room: "R-201",
              batches: ["B1", "B2", "B3"],
              weekdays: {
                1: [
                  L(10, "DL4-NLP", "DHA", "R-201"),
                  L(11, "SPCC", "PPS", "R-201"),
                  P2(12, "lab", "SPCC-LAB", "SGJ", "S-208", "B1"),
                  P2(12, "lab", "ML-LAB", "PAJ", "S-110", "B2"),
                  P2(12, "lab", "NLP LAB", "DHA", "S-207", "B3"),
                  S(15, 2, "lecture", "ILOC-PE", "Dr.Padmakshan", "P-401")
                ],
                2: [
                  L(10, "ILOC", "-"),
                  L(11, "ML", "PAJ", "R-201"),
                  P2(12, "lab", "NLP LAB", "DHA", "S-107", "B1"),
                  P2(12, "lab", "SPCC-LAB", "SGJ", "S-208", "B2"),
                  P2(12, "lab", "BDA LAB", "NEA", "R-101 B", "B3"),
                  S(15, 2, "other", "Project A", "-", "R-201")
                ],
                3: [
                  P2(10, "lab", "ML-LAB", "PAJ", "S-205", "B1"),
                  P2(10, "lab", "BDA LAB", "NEA", "R-101 B", "B2"),
                  P2(10, "lab", "SPCC-LAB", "SGJ", "S-208", "B3"),
                  L(12, "DL3-BDA", "NEA", "R-201"),
                  L(13, "SPCC", "PPS", "R-201"),
                  S(15, 2, "lecture", "ILOC", "-")
                ],
                4: [
                  L(10, "DL3-BDA", "NEA", "R-201"),
                  L(11, "DL4-NLP", "DHA", "R-201"),
                  L(12, "ML", "PAJ", "R-201"),
                  P2(14, "lab", "BDA LAB", "MEM", "R-101 A", "B1"),
                  P2(14, "lab", "NLP LAB", "DHA", "S-207", "B2"),
                  P2(14, "lab", "ML-LAB", "PAJ", "S-110", "B3"),
                  S(16, 1, "other", "Project A", "-", "R-201")
                ],
                5: [
                  L(10, "ML", "PAJ", "R-201"),
                  L(11, "SPCC", "PPS", "R-201"),
                  L(12, "DL4-NLP", "DHA", "R-201"),
                  L(14, "DL3-BDA", "NEA", "R-201"),
                  L(15, "ILOC-PE", "Dr.Padmakshan", "P-401"),
                  S(16, 1, "other", "Project A", "-", "R-201")
                ]
              },
              sat13: [L(10, "SPCC", "PPS", "R-201"), S(11, 2, "lecture", "DL3-BDA", "NEA", "R-201")],
              sat24: [L(10, "ML", "PAJ", "R-201"), S(11, 2, "lecture", "DL4-NLP", "DHA", "R-201")]
            },
            C: {
              year: "TY",
              stream: "CSS",
              room: "R-202",
              batches: ["C1", "C2", "C3", "C4"],
              weekdays: {
                1: [
                  L(10, "DLOC-EHCL", "KSC", "R-202"),
                  L(11, "DLOC-NCS", "KSSB", "R-202"),
                  L(12, "ML", "AVP", "R-202"),
                  L(14, "SPCC", "PPS", "R-202"),
                  S(15, 2, "lecture", "ILOC-PE", "Dr.Padmakshan", "P-401")
                ],
                2: [
                  L(10, "ILOC", "-"),
                  L(11, "SPCC", "PPS", "R-202"),
                  P2(12, "lab", "SPCC-LAB", "PPS", "S-207", "C1"),
                  P2(12, "lab", "EHCL LAB", "KSC", "S-103 A", "C2"),
                  P2(12, "lab", "ML-LAB", "PAJ", "S-110", "C3"),
                  P2(12, "lab", "NCS LAB", "KSSB", "S-103 B", "C4"),
                  S(15, 2, "other", "Project A", "-", "R-202")
                ],
                3: [
                  P2(10, "lab", "ML-LAB", "AVP", "S-206", "C1"),
                  P2(10, "lab", "NCS LAB", "KSSB", "S-103 B", "C2"),
                  P2(10, "lab", "SPCC-LAB", "PPS", "R-101 A", "C3"),
                  P2(10, "lab", "EHCL LAB", "KSC", "S-103 A", "C4"),
                  L(12, "DLOC-EHCL", "KSC", "R-202"),
                  L(13, "DLOC-NCS", "KSSB", "R-202"),
                  S(15, 2, "lecture", "ILOC", "-")
                ],
                4: [
                  L(10, "DLOC-NCS", "KSSB", "R-202"),
                  L(11, "SPCC", "PPS", "R-202"),
                  L(12, "ML", "AVP", "R-202"),
                  P2(14, "lab", "NCS LAB", "KSSB", "S-103 B", "C1"),
                  P2(14, "lab", "ML-LAB", "AVP", "S-205", "C2"),
                  P2(14, "lab", "EHCL LAB", "KSC", "S-103 A", "C3"),
                  P2(14, "lab", "SPCC-LAB", "PPS", "S-208", "C4"),
                  S(16, 1, "other", "Project A", "-", "R-202")
                ],
                5: [
                  L(10, "ML", "AVP", "R-202"),
                  L(11, "DLOC-EHCL", "KSC", "R-202"),
                  P2(12, "lab", "EHCL LAB", "KSC", "S-103 A", "C1"),
                  P2(12, "lab", "SPCC-LAB", "PPS", "S-207", "C2"),
                  P2(12, "lab", "NCS LAB", "KSSB", "S-103 B", "C3"),
                  P2(12, "lab", "ML-LAB", "PAJ", "S-205", "C4"),
                  L(15, "ILOC-PE", "Dr.Padmakshan", "P-401"),
                  S(16, 1, "other", "Project A", "-", "R-202")
                ]
              },
              sat13: [S(10, 2, "lecture", "DLOC-EHCL", "KSC", "R-202"), L(12, "SPCC", "PPS", "R-202")],
              sat24: [S(10, 2, "lecture", "DLOC-NCS", "KSSB", "R-202"), L(12, "ML", "AVP", "R-202")]
            }
          }
        },
        IT: {
          year: "TY",
          label: "IT",
          shortLabel: "IT",
          start: "2026-12-07",
          divisions: {
            A: {
              year: "TY",
              room: "P-401",
              batches: ["A1", "A2", "A3", "A4"],
              weekdays: {
                1: [
                  P2(10, "lab", "ML-LAB", "SSM", "S-110", "A1"),
                  P2(10, "lab", "DMBI LAB", "LJP", "S-107", "A2"),
                  P2(10, "lab", "DL LAB", "VPB", "S-108", "A3"),
                  P2(10, "lab", "GAFS LAB", "SPG", "S-111", "A4"),
                  L(12, "ML", "SSM", "P-401"),
                  L(13, "DL3-DL", "VPB", "P-401"),
                  S(15, 2, "other", "Major Project I", "-", "P-303")
                ],
                2: [
                  L(10, "IL-OC", "-"),
                  L(11, "DMBI", "PPN", "P-401"),
                  L(12, "DLOC-GAFS", "DVK", "P-401"),
                  L(13, "DL3-DL", "VPB", "P-401")
                ],
                3: [
                  P2(10, "lab", "GAFS LAB", "DVK", "S-111", "A1"),
                  P2(10, "lab", "ML-LAB", "SSM", "S-101B", "A2"),
                  P2(10, "lab", "DMBI LAB", "LJP", "S-107", "A3"),
                  P2(10, "lab", "DL LAB", "VPB", "S-108", "A4"),
                  L(12, "DMBI", "PPN", "P-401"),
                  L(14, "ML", "SSM", "P-401"),
                  S(15, 2, "lecture", "IL-OC", "-")
                ],
                4: [
                  L(10, "DL3-DL", "VPB", "P-401"),
                  L(11, "DLOC-GAFS", "DVK", "P-401"),
                  P2(12, "lab", "DL LAB", "VPB", "S-108", "A1"),
                  P2(12, "lab", "GAFS LAB", "SGJ", "S-111", "A2"),
                  P2(12, "lab", "ML-LAB", "SSM", "S-110", "A3"),
                  P2(12, "lab", "DMBI LAB", "LJP", "S-107", "A4"),
                  S(15, 2, "other", "Major Project I", "-", "P-401")
                ],
                5: [
                  L(10, "ML", "SSM", "P-401"),
                  L(11, "DMBI", "PPN", "P-401"),
                  P2(12, "lab", "DMBI LAB", "LJP", "S-107", "A1"),
                  P2(12, "lab", "DL LAB", "VPB", "S-108", "A2"),
                  P2(12, "lab", "GAFS LAB", "SPG", "S-111", "A3"),
                  P2(12, "lab", "ML-LAB", "SSM", "S-110", "A4"),
                  L(15, "DLOC-GAFS", "DVK", "P-302")
                ]
              },
              sat13: [S(10, 2, "lecture", "DMBI", "PPN", "P-401"), L(12, "ML", "SSM", "P-401")],
              sat24: [S(10, 2, "lecture", "DL3-DL", "VPB", "P-401"), L(12, "DLOC-GAFS", "DVK", "P-401")]
            },
            B: {
              year: "TY",
              room: "P-303",
              batches: ["B1", "B2"],
              weekdays: {
                1: [
                  L(11, "ML", "DVK", "P-303"),
                  L(12, "DMBI", "LJP", "P-303"),
                  P2(14, "lab", "ML-LAB", "DVK", "S-110", "B1"),
                  P2(14, "lab", "CS LAB", "SPG", "S-101C", "B2"),
                  S(16, 1, "other", "Major Project I", "-", "R-302")
                ],
                2: [
                  L(10, "IL-OC", "-"),
                  L(11, "CS", "SPG", "P-303"),
                  L(12, "DMBI", "LJP", "P-303"),
                  P2(14, "lab", "PT LAB", "RRT", "S-101B", "B1"),
                  P2(14, "lab", "DMBI LAB", "LJP", "S-111", "B2"),
                  S(16, 1, "other", "Major Project I", "-", "P-303")
                ],
                3: [
                  L(10, "CS", "SPG", "P-303"),
                  L(11, "DL3-PT", "RRT", "P-303"),
                  P2(12, "lab", "CS LAB", "SPG", "S-101C", "B1"),
                  P2(12, "lab", "ML-LAB", "DVK", "S-110", "B2"),
                  S(15, 2, "lecture", "IL-OC", "-")
                ],
                4: [
                  P2(10, "lab", "DMBI LAB", "LJP", "S-111", "B1"),
                  P2(10, "lab", "PT LAB", "RRT", "S-101B", "B2"),
                  L(12, "CS", "SPG", "P-303"),
                  L(14, "DL3-PT", "RRT", "P-303"),
                  L(15, "ML", "DVK", "P-303")
                ],
                5: [
                  L(10, "ML", "DVK", "P-303"),
                  L(11, "DMBI", "LJP", "P-303"),
                  L(12, "DL3-PT", "RRT", "P-303"),
                  S(14, 2, "other", "Major Project I", "-", "P-303")
                ]
              },
              sat13: [L(10, "DL3-PT", "RRT", "P-303"), S(11, 2, "lecture", "CS", "SPG", "P-303")],
              sat24: [L(10, "ML", "DVK", "P-303"), S(11, 2, "lecture", "DMBI", "LJP", "P-303")]
            }
          }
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
