import React, { useState, useMemo, useEffect } from "react";
import {
  GraduationCap,
  Search,
  ChevronDown,
  ChevronUp,
  Trash2,
  LayoutGrid,
  List,
  Printer,
  Target,
  Edit3,
  Check,
  X,
  Download,
  RotateCcw,
  CheckCircle2,
  XCircle,
  TrendingUp,
  Plus,
  Users,
  FileText
} from "lucide-react";
import {
  GRADE_CONFIGS,
  ACADEMIC_YEARS_STORAGE_KEY,
  TARGETS_STORAGE_KEY,
  TargetsByYear,
  buildDefaultTargetsForYear,
  buildInitialTargetsByYear,
  exportAdmissionTargetsPDF,
  getNextAcademicYear,
  isGradeMatch,
  loadSavedAcademicYears,
  mergeAcademicYearsList,
  normalizeAcademicYearInput,
  shortYearLabel,
  subscribeAdmissionTargets
} from "../utils/admissionTargets";
import { CounsellingEnquiry, CounsellorAccount } from "../types";
import { printOfficialAdmissionForm } from "../utils/printAdmissionForm";
import { isFirebaseConfigured, saveDocument } from "../utils/firebase";

interface ManagementAdmissionDeskProps {
  enquiries: CounsellingEnquiry[];
  onSaveEnquiry?: (enquiry: CounsellingEnquiry) => void;
  onDeleteEnquiry?: (id: string) => void;
  userRole?: string;
  userEmail?: string;
  counsellorAccounts?: CounsellorAccount[];
}

export default function ManagementAdmissionDesk({
  enquiries = [],
  onSaveEnquiry,
  onDeleteEnquiry,
  userEmail
}: ManagementAdmissionDeskProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryTab, setCategoryTab] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [counsellorFilter, setCounsellorFilter] = useState<string>("ALL");
  const [expandedGradeId, setExpandedGradeId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"targets" | "cards" | "table">("targets");

  const [selectedYear, setSelectedYear] = useState<string>("2027-2028");

  const [academicYears, setAcademicYears] = useState<string[]>(() => {
    const enqYears = enquiries.map(e => (e.academicYear || "").trim()).filter(Boolean);
    return loadSavedAcademicYears(enqYears);
  });
  const [isAddingYear, setIsAddingYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState("");
  const [addYearError, setAddYearError] = useState<string | null>(null);

  const [targetsByYear, setTargetsByYear] = useState<TargetsByYear>(() => buildInitialTargetsByYear());
  const [isEditingTargets, setIsEditingTargets] = useState(false);
  const [draftTargets, setDraftTargets] = useState<Record<string, string>>({});
  const [isSavingTargets, setIsSavingTargets] = useState(false);
  const [targetToast, setTargetToast] = useState<string | null>(null);

  // Sync admission targets & academic years from Firestore system_metadata/admission_targets
  useEffect(() => {
    return subscribeAdmissionTargets((merged, meta) => {
      setTargetsByYear(merged);
      setAcademicYears(prev =>
        mergeAcademicYearsList(prev, meta?.academicYears, Object.keys(merged))
      );
    });
  }, []);

  // Ensure any year present in incoming enquiries appears automatically
  useEffect(() => {
    const enqYears = enquiries.map(e => (e.academicYear || "").trim()).filter(Boolean);
    if (enqYears.length > 0) {
      setAcademicYears(prev => {
        const next = mergeAcademicYearsList(prev, enqYears);
        return next.length === prev.length && next.every((v, i) => v === prev[i]) ? prev : next;
      });
    }
  }, [enquiries]);

  // Counts per academic year for switcher pills
  const yearBreakdown = useMemo(() => {
    const counts: Record<string, { total: number; confirmed: number }> = {
      ALL: { total: enquiries.length, confirmed: 0 }
    };
    academicYears.forEach(yr => {
      counts[yr] = { total: 0, confirmed: 0 };
    });
    enquiries.forEach(enq => {
      const yr = (enq.academicYear || "").trim() || "2026-2027";
      if (!counts[yr]) counts[yr] = { total: 0, confirmed: 0 };
      counts[yr].total += 1;
      if (enq.admissionStatus === "Admission Confirmed") {
        counts[yr].confirmed += 1;
        counts.ALL.confirmed += 1;
      }
    });
    return counts;
  }, [enquiries, academicYears]);

  // Active target map for the selected year
  const activeTargetMap = useMemo(() => {
    if (selectedYear === "ALL") {
      const fallbackYear = yearBreakdown["2027-2028"]?.total > 0 ? "2027-2028" : "2026-2027";
      return targetsByYear[fallbackYear] || buildDefaultTargetsForYear(fallbackYear);
    }
    return targetsByYear[selectedYear] || buildDefaultTargetsForYear(selectedYear);
  }, [selectedYear, targetsByYear, yearBreakdown]);

  // Filtered enquiries based on academic year, search, status & counsellor
  const filteredEnquiries = useMemo(() => {
    return enquiries.filter(enq => {
      const enqYear = (enq.academicYear || "").trim() || "2026-2027";
      const matchYear = selectedYear === "ALL" || enqYear === selectedYear;

      const matchSearch =
        !searchTerm.trim() ||
        enq.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        enq.enquiryNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (enq.fatherName && enq.fatherName.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (enq.contactNo && enq.contactNo.includes(searchTerm));

      const matchStatus =
        viewMode === "targets" ||
        statusFilter === "ALL" ||
        enq.admissionStatus === statusFilter ||
        (statusFilter === "Follow-up Required" && enq.admissionStatus === "Interested") ||
        (statusFilter === "Open Enquiry" && (enq.admissionStatus === "Open Enquiry" || enq.admissionStatus === "Application Taken" || !enq.admissionStatus));
      const matchCounsellor =
        viewMode === "targets" || counsellorFilter === "ALL" || enq.counsellorName === counsellorFilter;

      return matchYear && matchSearch && matchStatus && matchCounsellor;
    });
  }, [enquiries, selectedYear, searchTerm, statusFilter, counsellorFilter, viewMode]);

  // Map enquiries to Grade rows/cards
  const gradeCardsData = useMemo(() => {
    return GRADE_CONFIGS.map(grade => {
      const matched = filteredEnquiries.filter(enq => isGradeMatch(enq.applyingForClass, grade));

      const totalCount = matched.length;
      const appliedCount = matched.filter(
        e =>
          e.admissionStatus === "Open Enquiry" ||
          e.admissionStatus === "Application Taken" ||
          e.admissionStatus === "Interested" ||
          e.admissionStatus === "Follow-up Required" ||
          e.admissionStatus === "Entrance Test Required"
      ).length;
      const admittedCount = matched.filter(e => e.admissionStatus === "Admission Confirmed").length;
      const cancelledCount = matched.filter(e => e.admissionStatus === "Admission Cancelled").length;
      const targetSeats = Number(activeTargetMap[grade.id] ?? (selectedYear === "2027-2028" ? grade.defaultTarget2728 : grade.defaultTargetOther));
      const moreToGo = targetSeats - admittedCount;

      const confirmedPercent = totalCount > 0 ? Math.round((admittedCount / totalCount) * 100) : 0;
      const capacityPercent = targetSeats > 0 ? Math.round((admittedCount / targetSeats) * 100) : (admittedCount > 0 ? 100 : 0);

      return {
        ...grade,
        targetSeats,
        candidates: matched,
        totalCount,
        appliedCount,
        admittedCount,
        cancelledCount,
        moreToGo,
        confirmedPercent,
        capacityPercent
      };
    });
  }, [filteredEnquiries, activeTargetMap, selectedYear]);

  // Unmatched candidates (e.g. legacy "Grade 11 (Science)" or custom strings)
  const unmatchedCandidates = useMemo(() => {
    return filteredEnquiries.filter(enq => !GRADE_CONFIGS.some(g => isGradeMatch(enq.applyingForClass, g)));
  }, [filteredEnquiries]);

  const detectStreamFromCandidate = (cand: CounsellingEnquiry): string | null => {
    const haystack = [
      cand.studentName,
      cand.applyingForClass,
      cand.counsellorObservations,
      cand.pointsDiscussed,
      cand.officeRemarks
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    if (/\bbipc\b/.test(haystack)) return "Grade 11 - BiPC";
    if (/\bmpc\b/.test(haystack)) return "Grade 11 - MPC";
    if (/\bmec\b/.test(haystack)) return "Grade 11 - MEC";
    if (/\bcec\b/.test(haystack)) return "Grade 11 - CEC";
    return null;
  };

  const detectedStreamMatches = useMemo(() => {
    return unmatchedCandidates
      .map(cand => ({ cand, targetClass: detectStreamFromCandidate(cand) }))
      .filter((item): item is { cand: CounsellingEnquiry; targetClass: string } => Boolean(item.targetClass));
  }, [unmatchedCandidates]);

  const [legacyToast, setLegacyToast] = useState<string | null>(null);

  const formatTodayDMY = () => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  };

  const handleReassignLegacyClass = (cand: CounsellingEnquiry, newClass: string) => {
    if (!onSaveEnquiry || !newClass) return;
    const updated: CounsellingEnquiry = {
      ...cand,
      applyingForClass: newClass,
      updatedAt: formatTodayDMY(),
      updatedAtTimestamp: Date.now()
    };
    onSaveEnquiry(updated);
    const msg = `Moved ${cand.studentName} to ${newClass}.`;
    setTargetToast(msg);
    setLegacyToast(msg);
    setTimeout(() => {
      setTargetToast(prev => (prev === msg ? null : prev));
      setLegacyToast(prev => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleAutoAssignDetectedStreams = () => {
    if (!onSaveEnquiry || detectedStreamMatches.length === 0) return;
    const todayDMY = formatTodayDMY();
    const baseTs = Date.now();
    detectedStreamMatches.forEach(({ cand, targetClass }, idx) => {
      onSaveEnquiry({
        ...cand,
        applyingForClass: targetClass,
        updatedAt: todayDMY,
        updatedAtTimestamp: baseTs + idx
      });
    });
    const msg = `Moved ${detectedStreamMatches.length} detected Grade 11 lead${detectedStreamMatches.length > 1 ? "s" : ""} into MPC / BiPC / MEC / CEC.`;
    setTargetToast(msg);
    setLegacyToast(msg);
    setTimeout(() => {
      setTargetToast(prev => (prev === msg ? null : prev));
      setLegacyToast(prev => (prev === msg ? null : prev));
    }, 4000);
  };

  const displayedGradeCards = useMemo(() => {
    if (categoryTab === "ALL") return gradeCardsData;
    return gradeCardsData.filter(g => g.category === categoryTab);
  }, [gradeCardsData, categoryTab]);

  // Totals across displayed grades
  const trackerTotals = useMemo(() => {
    const totalLeads = displayedGradeCards.reduce((s, g) => s + g.totalCount, 0);
    const totalConfirmed = displayedGradeCards.reduce((s, g) => s + g.admittedCount, 0);
    const totalTarget = displayedGradeCards.reduce((s, g) => s + g.targetSeats, 0);
    const totalCancelled = displayedGradeCards.reduce((s, g) => s + g.cancelledCount, 0);
    const totalMoreToGo = Math.max(0, totalTarget - totalConfirmed);
    const overallPct = totalTarget > 0 ? Math.round((totalConfirmed / totalTarget) * 100) : 0;
    const leadConversionPct = totalLeads > 0 ? Math.round((totalConfirmed / totalLeads) * 100) : 0;
    return { totalLeads, totalConfirmed, totalTarget, totalCancelled, totalMoreToGo, overallPct, leadConversionPct };
  }, [displayedGradeCards]);

  const toggleExpandGrade = (id: string) => {
    setExpandedGradeId(prev => (prev === id ? null : id));
  };

  const handleStartEditTargets = () => {
    const editYear = selectedYear === "ALL" ? "2027-2028" : selectedYear;
    if (selectedYear === "ALL") {
      setSelectedYear(editYear);
    }
    const sourceMap = targetsByYear[editYear] || buildDefaultTargetsForYear(editYear);
    const draft: Record<string, string> = {};
    GRADE_CONFIGS.forEach(g => {
      draft[g.id] = String(sourceMap[g.id] ?? 0);
    });
    setDraftTargets(draft);
    setIsEditingTargets(true);
  };

  const handleSaveTargets = async () => {
    const editYear = selectedYear === "ALL" ? "2027-2028" : selectedYear;
    const cleaned: Record<string, number> = {};
    GRADE_CONFIGS.forEach(g => {
      const rawVal = parseInt((draftTargets[g.id] || "0").replace(/[^0-9]/g, ""), 10);
      cleaned[g.id] = isNaN(rawVal) ? 0 : Math.max(0, rawVal);
    });

    const nextByYear: TargetsByYear = {
      ...targetsByYear,
      [editYear]: cleaned
    };

    setIsSavingTargets(true);
    setTargetsByYear(nextByYear);
    try {
      localStorage.setItem(TARGETS_STORAGE_KEY, JSON.stringify(nextByYear));
    } catch {}

    try {
      if (isFirebaseConfigured()) {
        await saveDocument("system_metadata", "admission_targets", {
          id: "admission_targets",
          byYear: nextByYear,
          academicYears,
          updatedAt: Date.now(),
          updatedBy: userEmail || "Management"
        });
      }
      setTargetToast(`Saved ${shortYearLabel(editYear)} targets across all devices.`);
    } catch {
      setTargetToast(`Saved ${shortYearLabel(editYear)} targets locally.`);
    } finally {
      setIsSavingTargets(false);
      setIsEditingTargets(false);
      setTimeout(() => setTargetToast(null), 3500);
    }
  };

  const handleOpenAddYear = () => {
    setNewYearInput(getNextAcademicYear(academicYears));
    setAddYearError(null);
    setIsAddingYear(true);
  };

  const handleAddAcademicYear = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const normalized = normalizeAcademicYearInput(newYearInput);
    if (!normalized) {
      setAddYearError("Use format YYYY-YYYY (e.g. 2029-2030)");
      return;
    }
    if (academicYears.includes(normalized)) {
      setSelectedYear(normalized);
      setIsAddingYear(false);
      setAddYearError(null);
      return;
    }

    const nextYears = mergeAcademicYearsList(academicYears, [normalized]);
    const nextByYear: TargetsByYear = {
      ...targetsByYear,
      [normalized]: targetsByYear[normalized] || buildDefaultTargetsForYear(normalized)
    };

    setAcademicYears(nextYears);
    setTargetsByYear(nextByYear);
    setSelectedYear(normalized);
    setIsAddingYear(false);
    setIsEditingTargets(false);
    setAddYearError(null);

    try {
      localStorage.setItem(ACADEMIC_YEARS_STORAGE_KEY, JSON.stringify(nextYears));
      localStorage.setItem(TARGETS_STORAGE_KEY, JSON.stringify(nextByYear));
    } catch {}

    try {
      if (isFirebaseConfigured()) {
        await saveDocument("system_metadata", "admission_targets", {
          id: "admission_targets",
          byYear: nextByYear,
          academicYears: nextYears,
          updatedAt: Date.now(),
          updatedBy: userEmail || "Management"
        });
      }
      setTargetToast(`Added Academic Year ${normalized} across Management & Counsellor Portals.`);
    } catch {
      setTargetToast(`Added Academic Year ${normalized} locally.`);
    }
    setTimeout(() => setTargetToast(null), 3500);
  };

  const handleReset2728Defaults = () => {
    const draft: Record<string, string> = {};
    GRADE_CONFIGS.forEach(g => {
      draft[g.id] = String(g.defaultTarget2728);
    });
    setDraftTargets(draft);
  };

  const yearShort = shortYearLabel(selectedYear);

  const handleExportTargetCSV = () => {
    const headers = [
      "Grade",
      "Category",
      `${yearShort} Total Leads`,
      `${yearShort} Admission Count`,
      `Target for ${yearShort}`,
      "More to go",
      "Admission Cancelled",
      "Achievement %"
    ];
    const rows = displayedGradeCards.map(g => [
      `"${g.name}"`,
      `"${g.category}"`,
      g.totalCount,
      g.admittedCount,
      g.targetSeats,
      Math.max(0, g.moreToGo),
      g.cancelledCount,
      `${g.capacityPercent}%`
    ]);
    rows.push([
      `"Total"`,
      `"All"`,
      trackerTotals.totalLeads,
      trackerTotals.totalConfirmed,
      trackerTotals.totalTarget,
      trackerTotals.totalMoreToGo,
      trackerTotals.totalCancelled,
      `${trackerTotals.overallPct}%`
    ]);

    const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `BOMIS_Admission_Targets_${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportTargetPDF = () => {
    exportAdmissionTargetsPDF({
      selectedYear,
      yearShort,
      categoryLabel: categoryTab === "ALL" ? "All Grades" : categoryTab,
      counsellorLabel: "Management Executive Desk",
      rows: displayedGradeCards.map(g => ({
        name: g.name,
        totalLeads: g.totalCount,
        admittedCount: g.admittedCount,
        targetSeats: g.targetSeats,
        moreToGo: g.moreToGo,
        cancelledCount: g.cancelledCount,
        capacityPercent: g.capacityPercent
      })),
      totals: trackerTotals
    });
  };

  const handlePrintTargetSheet = () => {
    const rowsHtml = displayedGradeCards
      .map(
        g => `
        <tr>
          <td style="text-align:left;font-weight:600;">${g.name}</td>
          <td>${g.totalCount > 0 ? g.totalCount : ""}</td>
          <td>${g.admittedCount > 0 ? g.admittedCount : ""}</td>
          <td>${g.targetSeats}</td>
          <td>${Math.max(0, g.moreToGo)}</td>
          <td>${g.cancelledCount > 0 ? g.cancelledCount : ""}</td>
        </tr>`
      )
      .join("");

    const printHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${yearShort} Admission Count vs Target</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 28px; color: #111827; }
    h2 { margin: 0 0 4px 0; font-size: 18px; }
    p { margin: 0 0 16px 0; font-size: 12px; color: #4b5563; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border: 1px solid #1f2937; padding: 7px 10px; text-align: center; }
    th { background: #f8fafc; font-weight: 700; }
    tr.total td { font-weight: 800; background: #f1f5f9; }
  </style>
</head>
<body>
  <h2>Birla Open Minds International School — ${yearShort} Admission Count</h2>
  <p>Generated on ${new Date().toLocaleDateString("en-GB")} • Total Leads & Confirmed Admissions vs Management Target</p>
  <table>
    <thead>
      <tr>
        <th>Grade</th>
        <th>${yearShort} Total Leads</th>
        <th>${yearShort} Admission Count</th>
        <th>Target for ${yearShort}</th>
        <th>More to go</th>
        <th>Admission Cancelled</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="total">
        <td style="text-align:left;">Total</td>
        <td>${trackerTotals.totalLeads}</td>
        <td>${trackerTotals.totalConfirmed}</td>
        <td>${trackerTotals.totalTarget}</td>
        <td>${trackerTotals.totalMoreToGo}</td>
        <td>${trackerTotals.totalCancelled}</td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const docRef = iframe.contentWindow?.document;
    if (docRef) {
      docRef.open();
      docRef.write(printHtml);
      docRef.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1500);
      }, 250);
    } else {
      iframe.remove();
    }
  };

  return (
    <div className="space-y-5">
      {/* HEADER, YEAR SWITCHER & VIEW MODE BAR */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-xl border border-indigo-100 dark:border-indigo-900">
              <GraduationCap size={20} />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                Admissions Master Data &amp; Target Desk
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Grade-wise confirmed admissions against Management targets, remaining seats, and cancellations.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl flex items-center gap-1 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode("targets")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "targets"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                <Target size={14} />
                <span>Target vs Admissions</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                <LayoutGrid size={14} />
                <span>Class Cards</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "table"
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                }`}
              >
                <List size={14} />
                <span>Candidate List</span>
              </button>
            </div>
          </div>
        </div>

        {/* ACADEMIC YEAR SWITCHER + CATEGORY TABS */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Academic Year Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Academic Year:
            </span>
            {academicYears.filter(yr => yr !== "2026-2027" && yr !== "2028-2029").map(yr => {
              const info = yearBreakdown[yr] || { total: 0, confirmed: 0 };
              const active = selectedYear === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => {
                    setSelectedYear(yr);
                    setIsEditingTargets(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 border whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <span>{yr}</span>
                  <span className={`text-[10px] font-mono tabular-nums ${active ? "text-indigo-100" : "text-slate-400"}`}>
                    ({info.confirmed}/{info.total})
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setSelectedYear("ALL");
                setIsEditingTargets(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
                selectedYear === "ALL"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-slate-900"
                  : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
              }`}
            >
              All Years ({yearBreakdown.ALL.confirmed}/{yearBreakdown.ALL.total})
            </button>

            {isAddingYear ? (
              <form onSubmit={handleAddAcademicYear} className="inline-flex items-center gap-1.5 flex-wrap">
                <input
                  type="text"
                  autoFocus
                  value={newYearInput}
                  onChange={(e) => {
                    setNewYearInput(e.target.value);
                    setAddYearError(null);
                  }}
                  placeholder="2029-2030"
                  className="w-28 px-2.5 py-1.5 rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Check size={13} />
                  <span>Add</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingYear(false);
                    setAddYearError(null);
                  }}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                {addYearError && (
                  <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    {addYearError}
                  </span>
                )}
              </form>
            ) : (
              <button
                type="button"
                onClick={handleOpenAddYear}
                className="px-2.5 py-1.5 rounded-lg border border-dashed border-indigo-300 dark:border-indigo-700 bg-indigo-50/60 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                title="Add a new Academic Year (e.g. 2029-2030)"
              >
                <Plus size={13} />
                <span>Add Year</span>
              </button>
            )}
          </div>

          {/* Search & Status Filters (shown in cards / table views, or search anytime) */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <div className="relative flex-1 sm:w-60">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search student or enquiry no..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {viewMode !== "targets" && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="Open Enquiry">Open Enquiry</option>
                <option value="Follow-up Required">Follow-up Required</option>
                <option value="Application Taken">Application Taken</option>
                <option value="Entrance Test Required">Entrance Test Required</option>
                <option value="Admission Confirmed">Admission Confirmed</option>
                <option value="Not Interested">Not Interested</option>
                <option value="Admission Cancelled">Admission Cancelled</option>
              </select>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar text-xs">
          {[
            { key: "ALL", label: "All Grades (18)" },
            { key: "Pre-Primary", label: "Pre-Primary (3)" },
            { key: "Primary", label: "Primary (5)" },
            { key: "Middle", label: "Middle (3)" },
            { key: "Secondary", label: "Secondary (2)" },
            { key: "Senior Secondary", label: "Senior Secondary (5)" }
          ].map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategoryTab(tab.key)}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                categoryTab === tab.key
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TARGET TOAST */}
      {targetToast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
          <span>{targetToast}</span>
        </div>
      )}

      {/* VIEW MODE 0: TARGETS VS CONFIRMED ADMISSIONS TRACKER */}
      {viewMode === "targets" && (
        <div className="space-y-4">
          {/* Top Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Total Leads ({yearShort})</span>
                <Users size={15} className="text-sky-500" />
              </div>
              <p className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1.5 tabular-nums">
                {trackerTotals.totalLeads.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {trackerTotals.leadConversionPct}% converted to admission
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>{yearShort} Admission Count</span>
                <CheckCircle2 size={15} className="text-emerald-500" />
              </div>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5 tabular-nums">
                {trackerTotals.totalConfirmed.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                {trackerTotals.overallPct}% of target achieved
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Target ({yearShort})</span>
                <Target size={15} className="text-indigo-500" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5 tabular-nums">
                {trackerTotals.totalTarget.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Management seat target</p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>More to Go</span>
                <TrendingUp size={15} className="text-amber-500" />
              </div>
              <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1.5 tabular-nums">
                {trackerTotals.totalMoreToGo.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Remaining admissions needed</p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Admission Cancelled</span>
                <XCircle size={15} className="text-rose-500" />
              </div>
              <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1.5 tabular-nums">
                {trackerTotals.totalCancelled.toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Withdrawn / cancelled seats</p>
            </div>
          </div>

          {/* Executive Target vs Confirmed Matrix Table */}
          <div className="max-w-5xl mx-auto bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl shadow-xs overflow-hidden">
            {/* Table Action Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
              <div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  {yearShort} Admission Count vs Target
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Click any grade row to inspect confirmed &amp; cancelled students for that class.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {isEditingTargets ? (
                  <>
                    {(selectedYear === "2027-2028" || selectedYear === "ALL") && (
                      <button
                        type="button"
                        onClick={handleReset2728Defaults}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                        title="Restore 27-28 Sheet Targets (Total 660)"
                      >
                        <RotateCcw size={13} />
                        <span>Load 27-28 Sheet</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsEditingTargets(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                    >
                      <X size={13} />
                      <span>Cancel</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSavingTargets}
                      onClick={handleSaveTargets}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
                    >
                      <Check size={13} />
                      <span>{isSavingTargets ? "Saving..." : "Save Targets"}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleStartEditTargets}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Edit3 size={13} />
                      <span>Edit {selectedYear === "ALL" ? "27-28" : yearShort} Targets</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportTargetPDF}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <FileText size={13} />
                      <span>PDF Report</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportTargetCSV}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download size={13} />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintTargetSheet}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Printer size={13} />
                      <span>Print</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="overflow-auto max-h-[62vh] custom-scrollbar relative">
              <table className="w-full text-xs border-separate border-spacing-0">
                <thead className="sticky top-0 z-20">
                  <tr className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    <th className="py-2.5 px-3.5 text-left sticky left-0 top-0 z-30 bg-slate-100 dark:bg-slate-800 whitespace-nowrap border-b-2 border-r border-slate-300 dark:border-slate-600">
                      Grade
                    </th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap bg-slate-100 dark:bg-slate-800 border-b-2 border-r border-slate-300 dark:border-slate-600">{yearShort} Total Leads</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap bg-slate-100 dark:bg-slate-800 border-b-2 border-r border-slate-300 dark:border-slate-600">{yearShort} Admission Count</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap bg-slate-100 dark:bg-slate-800 border-b-2 border-r border-slate-300 dark:border-slate-600">Target for {yearShort}</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap bg-slate-100 dark:bg-slate-800 border-b-2 border-r border-slate-300 dark:border-slate-600">More to go</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap bg-slate-100 dark:bg-slate-800 border-b-2 border-r border-slate-300 dark:border-slate-600">Admission Cancelled</th>
                    <th className="py-2.5 px-3.5 text-left w-40 whitespace-nowrap bg-slate-100 dark:bg-slate-800 border-b-2 border-slate-300 dark:border-slate-600">Achievement</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedGradeCards.map(grade => {
                    const isExpanded = expandedGradeId === grade.id;
                    const gradeActionList = grade.candidates.filter(
                      c => c.admissionStatus === "Admission Confirmed" || c.admissionStatus === "Admission Cancelled"
                    );
                    const remaining = grade.moreToGo;
                    const pct = Math.min(100, grade.capacityPercent);

                    return (
                      <React.Fragment key={grade.id}>
                        <tr
                          onClick={() => !isEditingTargets && toggleExpandGrade(grade.id)}
                          className={`group transition-colors ${
                            !isEditingTargets ? "cursor-pointer hover:bg-slate-50/90 dark:hover:bg-slate-800/40" : ""
                          } ${isExpanded ? "bg-indigo-50/40 dark:bg-indigo-950/20" : "even:bg-slate-50/40 dark:even:bg-slate-800/15"}`}
                        >
                          {/* Grade (Frozen left column) */}
                          <td
                            className={`py-2.5 px-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap sticky left-0 z-10 border-b border-r border-slate-200 dark:border-slate-700 ${
                              isExpanded
                                ? "bg-indigo-50 dark:bg-indigo-950"
                                : "bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span>{grade.name}</span>
                              {gradeActionList.length > 0 && !isEditingTargets && (
                                <span className="text-[10px] font-medium text-slate-400">
                                  {isExpanded ? "▲" : "▼"}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Total Leads Count */}
                          <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums border-b border-r border-slate-200 dark:border-slate-700">
                            {grade.totalCount > 0 ? (
                              <span className="text-sky-700 dark:text-sky-400 text-sm">
                                {grade.totalCount}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>

                          {/* Confirmed Count */}
                          <td className="py-2.5 px-3 text-center font-mono font-extrabold tabular-nums border-b border-r border-slate-200 dark:border-slate-700">
                            {grade.admittedCount > 0 ? (
                              <span className="text-emerald-700 dark:text-emerald-400 text-sm">
                                {grade.admittedCount}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>

                          {/* Target */}
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums border-b border-r border-slate-200 dark:border-slate-700">
                            {isEditingTargets ? (
                              <input
                                type="number"
                                min={0}
                                value={draftTargets[grade.id] ?? String(grade.targetSeats)}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  setDraftTargets(prev => ({ ...prev, [grade.id]: e.target.value }))
                                }
                                className="w-20 px-2 py-1 text-center font-mono font-bold bg-white dark:bg-slate-800 border border-indigo-400 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            ) : (
                              <span>{grade.targetSeats}</span>
                            )}
                          </td>

                          {/* More to Go */}
                          <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums border-b border-r border-slate-200 dark:border-slate-700">
                            {remaining > 0 ? (
                              <span className="text-slate-700 dark:text-slate-200">{remaining}</span>
                            ) : grade.targetSeats === 0 && grade.admittedCount === 0 ? (
                              <span className="text-slate-400">0</span>
                            ) : remaining === 0 ? (
                              <span className="text-emerald-600 dark:text-emerald-400 text-[11px] font-bold">
                                Target Met
                              </span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400 text-[11px] font-bold">
                                +{Math.abs(remaining)} Extra
                              </span>
                            )}
                          </td>

                          {/* Admission Cancelled */}
                          <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums border-b border-r border-slate-200 dark:border-slate-700">
                            {grade.cancelledCount > 0 ? (
                              <span className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-extrabold">
                                {grade.cancelledCount}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>

                          {/* Achievement Progress */}
                          <td className="py-2.5 px-3.5 border-b border-slate-200 dark:border-slate-700">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    pct >= 100
                                      ? "bg-emerald-500"
                                      : pct >= 50
                                        ? "bg-indigo-500"
                                        : pct > 0
                                          ? "bg-amber-500"
                                          : "bg-slate-200 dark:bg-slate-700"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="w-9 text-right font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                {grade.capacityPercent}%
                              </span>
                            </div>
                          </td>
                        </tr>

                        {/* Expandable Grade Student Drawer */}
                        {isExpanded && (
                          <tr className="bg-slate-50/80 dark:bg-slate-800/30">
                            <td colSpan={7} className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-700">
                              {gradeActionList.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  No confirmed or cancelled admissions in {grade.name} for {yearShort}.
                                  {grade.totalCount > 0 ? ` (${grade.totalCount} active enquiry/enquiries in pipeline)` : ""}
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    {grade.name} — Confirmed &amp; Cancelled Records ({gradeActionList.length})
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {gradeActionList.map(cand => (
                                      <div
                                        key={cand.id}
                                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                                      >
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-1.5">
                                            <span className="font-bold text-slate-900 dark:text-white truncate">
                                              {cand.studentName}
                                            </span>
                                            <span
                                              className={`text-[10px] font-bold ${
                                                cand.admissionStatus === "Admission Cancelled"
                                                  ? "text-rose-600 dark:text-rose-400"
                                                  : "text-emerald-600 dark:text-emerald-400"
                                              }`}
                                            >
                                              · {cand.admissionStatus === "Admission Cancelled" ? "Cancelled" : "Confirmed"}
                                            </span>
                                          </div>
                                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono truncate">
                                            {cand.enquiryNo} · {cand.contactNo}
                                            {cand.amountPaid && cand.amountPaid > 0 ? ` · ₹${cand.amountPaid.toLocaleString("en-IN")}` : ""}
                                          </div>
                                          <div className="text-[10px] text-slate-400 truncate">
                                            Counsellor: {cand.counsellorName || "Staff"}
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            printOfficialAdmissionForm(cand);
                                          }}
                                          className="p-1.5 text-slate-500 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
                                          title="Print Official Admission Form"
                                        >
                                          <Printer size={13} />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>

                {/* Grand Total Footer Row (Frozen bottom) */}
                <tfoot className="sticky bottom-0 z-20">
                  <tr className="bg-slate-100 dark:bg-slate-800 font-black text-slate-900 dark:text-white">
                    <td className="py-3 px-3.5 text-left uppercase tracking-wider text-xs sticky left-0 z-30 bg-slate-100 dark:bg-slate-800 border-t-2 border-r border-slate-300 dark:border-slate-600">
                      Total
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-sm text-sky-700 dark:text-sky-400 tabular-nums border-t-2 border-r border-slate-300 dark:border-slate-600">
                      {trackerTotals.totalLeads}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-sm text-emerald-700 dark:text-emerald-400 tabular-nums border-t-2 border-r border-slate-300 dark:border-slate-600">
                      {trackerTotals.totalConfirmed}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-sm tabular-nums border-t-2 border-r border-slate-300 dark:border-slate-600">
                      {isEditingTargets
                        ? GRADE_CONFIGS.filter(g => categoryTab === "ALL" || g.category === categoryTab).reduce(
                            (sum, g) => sum + (parseInt(draftTargets[g.id] || "0", 10) || 0),
                            0
                          )
                        : trackerTotals.totalTarget}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-sm text-amber-700 dark:text-amber-400 tabular-nums border-t-2 border-r border-slate-300 dark:border-slate-600">
                      {trackerTotals.totalMoreToGo}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-sm text-rose-700 dark:text-rose-400 tabular-nums border-t-2 border-r border-slate-300 dark:border-slate-600">
                      {trackerTotals.totalCancelled}
                    </td>
                    <td className="py-3 px-3.5 border-t-2 border-slate-300 dark:border-slate-600">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${Math.min(100, trackerTotals.overallPct)}%` }}
                          />
                        </div>
                        <span className="w-9 text-right font-mono text-xs tabular-nums">
                          {trackerTotals.overallPct}%
                        </span>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW MODE 1: CARDS GRID VIEW */}
      {viewMode === "cards" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {displayedGradeCards.map((grade) => {
              const isExpanded = expandedGradeId === grade.id;

              return (
                <div
                  key={grade.id}
                  className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-between ${
                    isExpanded
                      ? "border-indigo-500 ring-2 ring-indigo-500/20"
                      : "border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/50 dark:border-slate-700/50">
                        {grade.category}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/50 dark:border-slate-700/50">
                        {grade.confirmedPercent}% Confirmed
                      </span>
                    </div>

                    <h4 className="text-base font-black text-slate-900 dark:text-white leading-tight">
                      {grade.name}
                    </h4>

                    <div className="bg-slate-50/80 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800/80">
                      <div className="grid grid-cols-3 text-center gap-1">
                        <div>
                          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">TOTAL</div>
                          <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">{grade.totalCount}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold text-amber-500 uppercase tracking-wider">PIPELINE</div>
                          <div className="text-base font-black text-amber-600 dark:text-amber-400 mt-0.5">{grade.appliedCount}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider">ADMITTED</div>
                          <div className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{grade.admittedCount}</div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>Target: {grade.admittedCount}/{grade.targetSeats} seats</span>
                        <span className="font-bold">{grade.capacityPercent}%</span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-700/80 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-indigo-600 dark:bg-indigo-500 h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, grade.capacityPercent)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {grade.totalCount > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => toggleExpandGrade(grade.id)}
                        className="w-full text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 flex items-center justify-between py-1 px-1 rounded-lg cursor-pointer transition-colors group"
                      >
                        <span>View {grade.totalCount} candidate(s)</span>
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {isExpanded && (
                        <div className="mt-2 space-y-2 max-h-60 overflow-y-auto custom-scrollbar pt-2 border-t border-slate-200/60 dark:border-slate-800">
                          {grade.candidates.map((cand) => (
                            <div
                              key={cand.id}
                              className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white flex-wrap gap-1">
                                <span>{cand.studentName}</span>
                                <span className="font-mono text-[10px] text-slate-400">{cand.enquiryNo}</span>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 flex-wrap gap-1">
                                <span>Parent: {cand.fatherName || cand.motherName || "—"}</span>
                                <span className="font-mono text-[10px] text-cyan-600 dark:text-cyan-400 font-bold">{cand.contactNo}</span>
                              </div>
                              <div className="flex items-center justify-between pt-1 border-t border-slate-200/40 dark:border-slate-700/40">
                                <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                                  cand.admissionStatus === "Admission Confirmed"
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                    : cand.admissionStatus === "Admission Cancelled"
                                      ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                                      : "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200"
                                }`}>
                                  {cand.admissionStatus}
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => printOfficialAdmissionForm(cand)}
                                    className="p-1 text-slate-500 hover:text-orange-600 rounded transition cursor-pointer"
                                    title="Print Official Admission Form"
                                  >
                                    <Printer size={12} />
                                  </button>
                                  {onDeleteEnquiry && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteEnquiry(cand.id)}
                                      className="p-1 text-rose-500 hover:text-rose-700 transition cursor-pointer"
                                      title="Delete enquiry"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW MODE 2: FULL TABLE LIST VIEW */}
      {viewMode === "table" && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Enquiry No &amp; Student</th>
                <th className="py-3 px-4">Class Enrolled</th>
                <th className="py-3 px-4">Parent / Contact</th>
                <th className="py-3 px-4">Assigned Counsellor</th>
                <th className="py-3 px-4 text-center">Admission Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {filteredEnquiries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-400">
                    No admission enquiries recorded for this filter.
                  </td>
                </tr>
              ) : (
                filteredEnquiries.map((enq) => (
                  <tr key={enq.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{enq.studentName}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        {enq.enquiryNo} · AY {enq.academicYear || "2026-2027"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-indigo-600 dark:text-indigo-400">
                      {enq.applyingForClass}
                    </td>
                    <td className="py-3.5 px-4">
                      <div>{enq.fatherName || enq.motherName || "Parent"}</div>
                      <div className="font-mono text-[10px] text-slate-400">{enq.contactNo}</div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-700 dark:text-slate-300">
                      {enq.counsellorName}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        enq.admissionStatus === "Admission Confirmed"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : enq.admissionStatus === "Admission Cancelled"
                            ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                            : enq.admissionStatus === "Follow-up Required"
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                              : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300"
                      }`}>
                        {enq.admissionStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => printOfficialAdmissionForm(enq)}
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                          title="Print Official Admission Form"
                        >
                          <Printer size={13} />
                        </button>
                        {onDeleteEnquiry && (
                          <button
                            type="button"
                            onClick={() => onDeleteEnquiry(enq.id)}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300 rounded-lg text-[11px] font-bold transition cursor-pointer"
                            title="Delete enquiry"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* UNMATCHED LEGACY GRADE RECORDS */}
      {(unmatchedCandidates.length > 0 || legacyToast) && (
        <div className="p-4 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-2xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
            <div>
              <span>Legacy / Uncategorized Class Enquiries ({unmatchedCandidates.length})</span>
              <p className="text-[11px] text-amber-700 dark:text-amber-300 font-normal mt-0.5">
                Assign MPC / BiPC / MEC / CEC or any class below to move these leads into the grade table (all leads stay in My Enquiries & dashboards).
              </p>
            </div>
            {onSaveEnquiry && detectedStreamMatches.length > 0 && (
              <button
                type="button"
                onClick={handleAutoAssignDetectedStreams}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Check size={13} />
                <span>Auto-Move Detected Streams ({detectedStreamMatches.length})</span>
              </button>
            )}
          </div>

          {legacyToast && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
              <span>{legacyToast}</span>
            </div>
          )}

          {unmatchedCandidates.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {unmatchedCandidates.map(cand => {
                const suggestedClass = detectStreamFromCandidate(cand);
                const streamButtons = [
                  { label: "MPC", value: "Grade 11 - MPC" },
                  { label: "BiPC", value: "Grade 11 - BiPC" },
                  { label: "MEC", value: "Grade 11 - MEC" },
                  { label: "CEC", value: "Grade 11 - CEC" }
                ];
                return (
                  <div key={cand.id} className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-800/80 text-xs space-y-2 shadow-2xs">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                      <span className="truncate" title={cand.studentName}>{cand.studentName}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200 rounded shrink-0">
                        {cand.applyingForClass}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                      <span>{cand.contactNo}</span>
                      <span>· {cand.admissionStatus}</span>
                      {cand.counsellorName && <span>· {cand.counsellorName}</span>}
                    </p>

                    {onSaveEnquiry && (
                      <div className="pt-1.5 border-t border-amber-100 dark:border-amber-900/40 space-y-1.5">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="text-[10px] font-bold text-slate-400 mr-0.5">Move to:</span>
                          {streamButtons.map(btn => {
                            const isSuggested = suggestedClass === btn.value;
                            return (
                              <button
                                key={btn.value}
                                type="button"
                                onClick={() => handleReassignLegacyClass(cand, btn.value)}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer border ${
                                  isSuggested
                                    ? "bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 shadow-2xs"
                                    : "bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-indigo-950 border-slate-200 dark:border-slate-700"
                                }`}
                                title={`Assign to ${btn.value}`}
                              >
                                {isSuggested ? `★ ${btn.label}` : btn.label}
                              </button>
                            );
                          })}
                        </div>
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleReassignLegacyClass(cand, e.target.value);
                            }
                          }}
                          className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                          aria-label={`Select class for ${cand.studentName}`}
                        >
                          <option value="">Or select any other grade...</option>
                          {GRADE_CONFIGS.map(g => (
                            <option key={g.id} value={g.name}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
