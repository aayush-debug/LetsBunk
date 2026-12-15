(function (root) {
  "use strict";

  const START = "2026-12-07";
  const LAST = "2027-04-02";
  const KEY = "letsbunk:v2";
  const LEGACY_KEYS = ["bunkmaster.v1", "letsbunk.v1"];
  const CLEARED_OVERRIDES_KEY = "letsbunk:cleared-overrides";

  // Non-lecture days from the term calendar (red cells in Dec, blackened cells + IA/exam days in Jan-Apr).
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

  // Timetable: [startHour, hours, ...names]. One name = whole class; three names = batch 1, 2, 3. Name = "Subject|Faculty".
  const SAT = [[10, 1, "Placement Activity|-"]];

  const DIVS = {
    A: {
      batches: ["A1", "A2", "A3"],
      tt: {
        1: [[11, 1, "PFM|PRN"], [12, 1, "CGVR|SHS"], [14, 1, "WP|BSP"], [15, 2, "OS Lab|SHC", "AM-IV Tuts|ASM", "DAA Lab|KIR"]],
        2: [[10, 2, "WP Lab|RAF", "OS Lab|SHC", "AM-IV Tuts|ASM"], [12, 1, "DAA|KIR"], [14, 1, "CGVR|SHS"], [15, 1, "OS|SHC"], [16, 1, "EN|ARA"]],
        3: [[11, 1, "AM-IV|ASM"], [12, 1, "OS|SHC"], [13, 1, "DAA|KIR"], [15, 2, "DAA Lab|KIR", "WP Lab|RAF", "OS Lab|SHC"]],
        4: [[11, 1, "OS|SHC"], [12, 1, "AM-IV|ASM"], [14, 1, "WP|BSP"], [15, 1, "EN|ARA"], [16, 1, "PFM|PRN"]],
        5: [[10, 2, "AM-IV Tuts|ASM", "DAA Lab|KIR", "WP Lab|RAF"], [12, 1, "DAA|KIR"], [14, 1, "CGVR|SHS"], [15, 1, "AM-IV|ASM"]]
      },
      sat: SAT,
      sat13: [[11, 1, "OS|SHC"], [12, 1, "DAA|KIR"]],
      sat24: [[11, 1, "CGVR|SHS"], [12, 1, "WP|BSP"]]
    },
    B: {
      batches: ["B1", "B2", "B3"],
      tt: {
        1: [[10, 2, "OS Lab|SHC", "WP Lab|RAF", "AM-IV Tuts|ASM"], [12, 1, "DAA|KIR"], [14, 1, "WP|NVG"], [15, 1, "PFM|PRN"], [16, 1, "EN|ARA"]],
        2: [[11, 1, "OS|DE"], [12, 1, "AM-IV|ASM"], [14, 1, "DAA|KIR"], [15, 2, "DAA Lab|TEM", "OS Lab|PRK", "WP Lab|BSP"]],
        3: [[10, 1, "OS|DE"], [11, 1, "WP|NVG"], [12, 2, "AM-IV Tuts|ASM", "DAA Lab|PPR", "OS Lab|PRK"], [15, 1, "CGVR|SHS"]],
        4: [[10, 2, "WP Lab|PPR", "AM-IV Tuts|SAB", "DAA Lab|KIR"], [12, 1, "EN|ARA"], [14, 1, "CGVR|SHS"], [15, 1, "DAA|KIR"], [16, 1, "AM-IV|ASM"]],
        5: [[10, 1, "CGVR|SHS"], [11, 1, "OS|DE"], [12, 1, "AM-IV|ASM"], [14, 1, "PFM|PRN"]]
      },
      sat: SAT,
      sat13: [[11, 1, "DAA|KIR"], [12, 1, "OS|DE"]],
      sat24: [[11, 1, "WP|NVG"], [12, 1, "CGVR|SHS"]]
    },
    C: {
      batches: ["C1", "C2", "C3"],
      tt: {
        1: [[10, 1, "DAA|JPC"], [11, 1, "OS|SAS"], [12, 1, "WP|BSP"], [14, 1, "CGVR|RAG"], [15, 2, "AM-IV Tuts|MDK", "WP Lab|BSP", "OS Lab|SAS"]],
        2: [[11, 1, "DAA|JPC"], [12, 2, "WP Lab|BSP", "AM-IV Tuts|MDK", "DAA Lab|JPC"], [15, 1, "AM-IV|AI"], [16, 1, "PFM|PRN"]],
        3: [[11, 1, "AM-IV|AI"], [12, 1, "OS|SAS"], [13, 1, "CGVR|RAG"], [15, 1, "DAA|JPC"], [16, 1, "EN|ARA"]],
        4: [[11, 1, "OS|SAS"], [12, 1, "WP|BSP"], [14, 1, "PFM|PRN"], [15, 2, "DAA Lab|JPC", "OS Lab|SAS", "WP Lab|BSP"]],
        5: [[10, 2, "OS Lab|PRK", "DAA Lab|JPC", "AM-IV Tuts|MDK"], [12, 1, "AM-IV|AI"], [14, 1, "CGVR|RAG"], [15, 1, "EN|ARA"]]
      },
      sat: SAT,
      sat13: [[11, 1, "DAA|JPC"], [12, 1, "OS|SAS"]],
      sat24: [[11, 1, "WP|BSP"], [12, 1, "CGVR|RAG"]]
    }
  };

  // One-off date-specific schedule overrides from college circulars.
  // Format: { "YYYY-MM-DD": { A|B|C: [[startHour24, hours, "Subject|Faculty"], ...] } }.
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

  const DATA = { START, LAST, KEY, LEGACY_KEYS, CLEARED_OVERRIDES_KEY, OFF_R, SAT, DIVS, SCHEDULE_OVERRIDES };
  if (typeof module === "object" && module.exports) {
    module.exports = DATA;
  } else {
    root.LetsBunkData = DATA;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
