import { doc, onSnapshot } from "firebase/firestore";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { db, isFirebaseConfigured } from "./firebase";

export interface GradeMasterConfig {
  id: string;
  name: string;
  category: "Pre-Primary" | "Primary" | "Middle" | "Secondary" | "Senior Secondary";
  defaultTarget2728: number;
  defaultTargetOther: number;
  matchingKeys: string[];
}

export const GRADE_CONFIGS: GradeMasterConfig[] = [
  { id: "nursery", name: "LY2 (NURSERY)", category: "Pre-Primary", defaultTarget2728: 48, defaultTargetOther: 30, matchingKeys: ["ly2 (nursery)", "ly2(nursery)", "ly2", "nursery", "grade nur", "nur"] },
  { id: "pp1", name: "LY3 (LKG)", category: "Pre-Primary", defaultTarget2728: 61, defaultTargetOther: 30, matchingKeys: ["ly3 (lkg)", "ly3(lkg)", "ly3", "pp1 (lkg)", "pp1", "lkg", "grade k1", "pre primary 1"] },
  { id: "pp2", name: "LY4 (UKG)", category: "Pre-Primary", defaultTarget2728: 55, defaultTargetOther: 30, matchingKeys: ["ly4 (ukg)", "ly4(ukg)", "ly4", "pp2 (ukg)", "pp2", "ukg", "grade k2", "pre primary 2"] },

  { id: "g1", name: "Grade 1", category: "Primary", defaultTarget2728: 136, defaultTargetOther: 30, matchingKeys: ["grade 1", "class 1", "1st", "class 1 (grade 1)"] },
  { id: "g2", name: "Grade 2", category: "Primary", defaultTarget2728: 30, defaultTargetOther: 30, matchingKeys: ["grade 2", "class 2", "2nd"] },
  { id: "g3", name: "Grade 3", category: "Primary", defaultTarget2728: 16, defaultTargetOther: 30, matchingKeys: ["grade 3", "class 3", "3rd"] },
  { id: "g4", name: "Grade 4", category: "Primary", defaultTarget2728: 34, defaultTargetOther: 30, matchingKeys: ["grade 4", "class 4", "4th"] },
  { id: "g5", name: "Grade 5", category: "Primary", defaultTarget2728: 19, defaultTargetOther: 30, matchingKeys: ["grade 5", "class 5", "5th"] },

  { id: "g6", name: "Grade 6", category: "Middle", defaultTarget2728: 35, defaultTargetOther: 30, matchingKeys: ["grade 6", "class 6", "6th"] },
  { id: "g7", name: "Grade 7", category: "Middle", defaultTarget2728: 28, defaultTargetOther: 30, matchingKeys: ["grade 7", "class 7", "7th"] },
  { id: "g8", name: "Grade 8", category: "Middle", defaultTarget2728: 10, defaultTargetOther: 30, matchingKeys: ["grade 8", "class 8", "8th"] },

  { id: "g9", name: "Grade 9", category: "Secondary", defaultTarget2728: 13, defaultTargetOther: 30, matchingKeys: ["grade 9", "class 9", "9th"] },
  { id: "g10", name: "Grade 10", category: "Secondary", defaultTarget2728: 0, defaultTargetOther: 30, matchingKeys: ["grade 10", "class 10", "10th"] },

  { id: "g11_mpc", name: "Grade 11 - MPC", category: "Senior Secondary", defaultTarget2728: 105, defaultTargetOther: 30, matchingKeys: ["grade 11 - mpc", "grade 11 mpc", "11 - mpc", "mpc"] },
  { id: "g11_bipc", name: "Grade 11 - BiPC", category: "Senior Secondary", defaultTarget2728: 30, defaultTargetOther: 30, matchingKeys: ["grade 11 - bipc", "grade 11 bipc", "11 - bipc", "bipc"] },
  { id: "g11_mec", name: "Grade 11 - MEC", category: "Senior Secondary", defaultTarget2728: 20, defaultTargetOther: 30, matchingKeys: ["grade 11 - mec", "grade 11 mec", "11 - mec", "mec"] },
  { id: "g11_cec", name: "Grade 11 - CEC", category: "Senior Secondary", defaultTarget2728: 20, defaultTargetOther: 30, matchingKeys: ["grade 11 - cec", "grade 11 cec", "11 - cec", "cec"] },
  { id: "g12", name: "Grade 12", category: "Senior Secondary", defaultTarget2728: 0, defaultTargetOther: 30, matchingKeys: ["grade 12", "grade 12 (science)", "grade 12 (commerce)", "class 12", "12th"] }
];

export const TARGET_ACADEMIC_YEARS = ["2026-2027", "2027-2028", "2028-2029"] as const;
export const DEFAULT_ACADEMIC_YEARS: string[] = [...TARGET_ACADEMIC_YEARS];
export const TARGETS_STORAGE_KEY = "bomis_admission_targets_v1";
export const ACADEMIC_YEARS_STORAGE_KEY = "bomis_academic_years_v1";

export type TargetsByYear = Record<string, Record<string, number>>;

export function normalizeAcademicYearInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  // Match YYYY-YYYY (e.g. 2029-2030)
  const fullMatch = cleaned.match(/^(\d{4})-(\d{4})$/);
  if (fullMatch) {
    const start = parseInt(fullMatch[1], 10);
    const end = parseInt(fullMatch[2], 10);
    if (start >= 2020 && start <= 2099 && end === start + 1) {
      return `${start}-${end}`;
    }
    if (start >= 2020 && start <= 2099 && end > start && end <= 2100) {
      return `${start}-${end}`;
    }
    return null;
  }
  // Match YY-YY (e.g. 29-30 -> 2029-2030)
  const shortMatch = cleaned.match(/^(\d{2})-(\d{2})$/);
  if (shortMatch) {
    const start = 2000 + parseInt(shortMatch[1], 10);
    const end = 2000 + parseInt(shortMatch[2], 10);
    if (end > start) {
      return `${start}-${end}`;
    }
  }
  return null;
}

export function mergeAcademicYearsList(...lists: (readonly string[] | undefined)[]): string[] {
  const set = new Set<string>(DEFAULT_ACADEMIC_YEARS);
  lists.forEach(list => {
    if (!Array.isArray(list)) return;
    list.forEach(yr => {
      const normalized = normalizeAcademicYearInput(String(yr || ""));
      if (normalized) set.add(normalized);
    });
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function loadSavedAcademicYears(extraYears?: string[]): string[] {
  let stored: string[] = [];
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(ACADEMIC_YEARS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) stored = parsed;
      }
    } catch {}
  }
  return mergeAcademicYearsList(stored, extraYears);
}

export function getNextAcademicYear(existingYears: string[]): string {
  const sorted = mergeAcademicYearsList(existingYears);
  const last = sorted[sorted.length - 1] || "2028-2029";
  const m = last.match(/^(\d{4})-(\d{4})$/);
  if (m) {
    const nextStart = parseInt(m[1], 10) + 1;
    return `${nextStart}-${nextStart + 1}`;
  }
  return "2029-2030";
}

export function buildDefaultTargetsForYear(year: string): Record<string, number> {
  const map: Record<string, number> = {};
  GRADE_CONFIGS.forEach(g => {
    map[g.id] = year === "2027-2028" ? g.defaultTarget2728 : g.defaultTargetOther;
  });
  return map;
}

export function buildInitialTargetsByYear(extraYears?: string[]): TargetsByYear {
  const years = loadSavedAcademicYears(extraYears);
  const out: TargetsByYear = {};
  years.forEach(yr => {
    out[yr] = buildDefaultTargetsForYear(yr);
  });
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(TARGETS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          Object.keys(parsed).forEach(yr => {
            if (parsed[yr] && typeof parsed[yr] === "object") {
              out[yr] = { ...(out[yr] || buildDefaultTargetsForYear(yr)), ...parsed[yr] };
            }
          });
        }
      }
    } catch {}
  }
  return out;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isGradeMatch(applyingClass: string = "", grade: GradeMasterConfig): boolean {
  const clean = applyingClass.toLowerCase().trim();
  if (!clean) return false;
  return grade.matchingKeys.some(key => {
    if (clean === key) return true;
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(key)}(?:$|[^a-z0-9])`, "i");
    return re.test(clean);
  });
}

export function shortYearLabel(year: string): string {
  if (year === "ALL") return "All Years";
  const parts = year.split("-");
  if (parts.length === 2 && parts[0].length === 4 && parts[1].length === 4) {
    return `${parts[0].slice(2)}-${parts[1].slice(2)}`;
  }
  return year;
}

export function subscribeAdmissionTargets(
  onTargetsUpdate: (
    byYear: TargetsByYear,
    meta?: { updatedAt?: number; updatedBy?: string; academicYears?: string[] }
  ) => void
): () => void {
  const handleStorage = (e: StorageEvent) => {
    if (e.key === TARGETS_STORAGE_KEY && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed && typeof parsed === "object") {
          onTargetsUpdate(parsed, {
            academicYears: loadSavedAcademicYears(Object.keys(parsed))
          });
        }
      } catch {}
    } else if (e.key === ACADEMIC_YEARS_STORAGE_KEY && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue);
        if (Array.isArray(parsed)) {
          const mergedYears = mergeAcademicYearsList(parsed);
          onTargetsUpdate(buildInitialTargetsByYear(mergedYears), {
            academicYears: mergedYears
          });
        }
      } catch {}
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }

  let unsubFirestore: (() => void) | undefined;
  if (isFirebaseConfigured()) {
    try {
      const ref = doc(db, "system_metadata", "admission_targets");
      unsubFirestore = onSnapshot(
        ref,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            const docYears = Array.isArray(data?.academicYears) ? data.academicYears : [];
            const byYearKeys = data?.byYear && typeof data.byYear === "object" ? Object.keys(data.byYear) : [];
            const mergedYears = mergeAcademicYearsList(docYears, byYearKeys);

            if (mergedYears.length > 0) {
              try {
                localStorage.setItem(ACADEMIC_YEARS_STORAGE_KEY, JSON.stringify(mergedYears));
              } catch {}
            }

            if (data?.byYear && typeof data.byYear === "object") {
              const merged: TargetsByYear = buildInitialTargetsByYear(mergedYears);
              Object.keys(data.byYear).forEach(yr => {
                merged[yr] = {
                  ...(merged[yr] || buildDefaultTargetsForYear(yr)),
                  ...data.byYear[yr]
                };
              });
              try {
                localStorage.setItem(TARGETS_STORAGE_KEY, JSON.stringify(merged));
              } catch {}
              onTargetsUpdate(merged, {
                updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : undefined,
                updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined,
                academicYears: mergedYears
              });
            } else if (docYears.length > 0) {
              onTargetsUpdate(buildInitialTargetsByYear(mergedYears), {
                updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : undefined,
                updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined,
                academicYears: mergedYears
              });
            }
          }
        },
        () => {}
      );
    } catch {}
  }

  return () => {
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
    if (unsubFirestore) {
      unsubFirestore();
    }
  };
}

export interface TargetReportPdfRow {
  name: string;
  totalLeads: number;
  admittedCount: number;
  myConfirmedCount?: number;
  targetSeats: number;
  moreToGo: number;
  cancelledCount: number;
  capacityPercent: number;
}

export interface TargetReportPdfOptions {
  selectedYear: string;
  yearShort: string;
  categoryLabel: string;
  includeMyConfirmed?: boolean;
  counsellorLabel?: string;
  rows: TargetReportPdfRow[];
  totals: {
    totalLeads: number;
    totalConfirmed: number;
    totalMyConfirmed?: number;
    totalTarget: number;
    totalMoreToGo: number;
    totalCancelled: number;
    overallPct: number;
    leadConversionPct: number;
  };
}

export function exportAdmissionTargetsPDF(opts: TargetReportPdfOptions) {
  const {
    selectedYear,
    yearShort,
    categoryLabel,
    includeMyConfirmed = false,
    counsellorLabel,
    rows,
    totals
  } = opts;

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const nowStr = new Date().toLocaleDateString("en-GB");
  const timeStr = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  // Header Banner
  pdf.setFillColor(30, 41, 59);
  pdf.rect(0, 0, 210, 28, "F");

  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.text("BIRLA OPEN MINDS INTERNATIONAL SCHOOL", 14, 12);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  pdf.text(`${yearShort} Admission Count vs Management Target Report`, 14, 19);

  pdf.setFontSize(8.5);
  pdf.setTextColor(203, 213, 225);
  const metaRight = `Generated: ${nowStr} ${timeStr}`;
  pdf.text(metaRight, 196, 12, { align: "right" });
  pdf.text(`AY: ${selectedYear === "ALL" ? "All Years" : selectedYear} | ${categoryLabel}`, 196, 19, { align: "right" });

  // Sub-banner info
  let cursorY = 35;
  pdf.setTextColor(71, 85, 105);
  pdf.setFontSize(8.5);
  if (counsellorLabel) {
    pdf.text(`Portal View: ${counsellorLabel}`, 14, cursorY);
    cursorY += 5;
  }

  // Summary KPI Strip
  const summaryBoxes = [
    { label: "TOTAL LEADS", value: String(totals.totalLeads), sub: `${totals.leadConversionPct}% conv.` },
    { label: "CONFIRMED", value: String(totals.totalConfirmed), sub: `${totals.overallPct}% of target` },
    { label: "TARGET", value: String(totals.totalTarget), sub: yearShort },
    { label: "MORE TO GO", value: String(totals.totalMoreToGo), sub: "Remaining" },
    { label: "CANCELLED", value: String(totals.totalCancelled), sub: "Withdrawn" }
  ];

  const boxWidth = 35;
  const gap = 2.75;
  summaryBoxes.forEach((box, idx) => {
    const x = 14 + idx * (boxWidth + gap);
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(x, cursorY, boxWidth, 16, 2, 2, "FD");

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(6.8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(box.label, x + 3, cursorY + 4.8);

    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(box.value, x + 3, cursorY + 11.2);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(box.sub, x + 3, cursorY + 14.5);
  });

  cursorY += 22;

  const headRow = [
    "Grade",
    `${yearShort} Leads`,
    `${yearShort} Confirmed`,
    ...(includeMyConfirmed ? ["My Confirmed"] : []),
    `Target (${yearShort})`,
    "More to go",
    "Cancelled",
    "Achievement"
  ];

  const bodyRows = rows.map(r => [
    r.name,
    r.totalLeads > 0 ? String(r.totalLeads) : "0",
    r.admittedCount > 0 ? String(r.admittedCount) : "0",
    ...(includeMyConfirmed ? [String(r.myConfirmedCount ?? 0)] : []),
    String(r.targetSeats),
    r.moreToGo > 0 ? String(r.moreToGo) : r.targetSeats === 0 && r.admittedCount === 0 ? "0" : r.moreToGo === 0 ? "Target Met" : `+${Math.abs(r.moreToGo)} Extra`,
    r.cancelledCount > 0 ? String(r.cancelledCount) : "0",
    `${r.capacityPercent}%`
  ]);

  const footRow = [
    "TOTAL",
    String(totals.totalLeads),
    String(totals.totalConfirmed),
    ...(includeMyConfirmed ? [String(totals.totalMyConfirmed ?? 0)] : []),
    String(totals.totalTarget),
    String(totals.totalMoreToGo),
    String(totals.totalCancelled),
    `${totals.overallPct}%`
  ];

  autoTable(pdf, {
    head: [headRow],
    body: bodyRows,
    foot: [footRow],
    startY: cursorY,
    theme: "grid",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.6,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      halign: "center",
      valign: "middle"
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 8.5
    },
    columnStyles: {
      0: { halign: "left", fontStyle: "bold", cellWidth: 38 }
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251]
    }
  });

  const fileYear = selectedYear === "ALL" ? "All_Years" : selectedYear;
  pdf.save(`BOMIS_Admission_Report_${fileYear}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
