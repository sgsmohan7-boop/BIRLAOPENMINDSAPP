import React, { useState, useMemo, useRef } from "react";
import { 
  FileText, 
  Calendar, 
  Search, 
  Printer, 
  Download, 
  X, 
  CheckCircle2, 
  Clock, 
  UserCheck, 
  AlertCircle,
  School,
  Sparkles,
  Phone
} from "lucide-react";
import { ParentSelfEntry, CounsellorAccount } from "../types";

interface TokenListReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: ParentSelfEntry[];
  counsellors?: CounsellorAccount[];
}

export default function TokenListReportModal({
  isOpen,
  onClose,
  entries = [],
  counsellors = []
}: TokenListReportModalProps) {
  const [filterMode, setFilterMode] = useState<"daily" | "range">("daily");
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const todayYMD = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const todayDMY = now.toLocaleDateString("en-GB").replace(/\//g, "-");

  const [fromDate, setFromDate] = useState<string>(todayYMD);
  const [toDate, setToDate] = useState<string>(todayYMD);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "CLAIMED" | "UNCLAIMED">("ALL");

  const fromDateInputRef = useRef<HTMLInputElement>(null);
  const toDateInputRef = useRef<HTMLInputElement>(null);

  const openDatePicker = (inputRef: React.RefObject<HTMLInputElement | null>) => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    try {
      const pickerEl = el as HTMLInputElement & { showPicker?: () => void };
      if (typeof pickerEl.showPicker === "function") {
        pickerEl.showPicker();
      }
    } catch {
      // Ignore if browser restricts programmatic showPicker
    }
  };

  // Exclude headless skeleton records created by legacy partial updates on deleted docs
  const hasValidIdentity = (e: ParentSelfEntry): boolean =>
    Boolean(
      e &&
      (e.studentName?.trim() ||
        e.contactNo?.trim() ||
        e.fatherName?.trim() ||
        e.motherName?.trim())
    );

  // Helper to extract standard YYYY-MM-DD from any ParentSelfEntry (prioritizes local dateKey/entryDate over UTC submittedAt)
  const getEntryDateYMD = (e: ParentSelfEntry): string => {
    if (e.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(e.dateKey)) return e.dateKey;
    const dmyStr = e.entryDate || (e.formattedDate ? e.formattedDate.split(" ")[0] : "");
    if (dmyStr) {
      const parts = dmyStr.split(/[\/\-]/);
      if (parts.length === 3) {
        if (parts[0].length === 4) {
          return `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
        } else {
          return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
        }
      }
    }
    if (e.submittedAt) {
      const ymd = e.submittedAt.split("T")[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
    }
    return "";
  };

  // Filter entries based on Day-Wise or Custom Date Range (From Date to To Date)
  const periodFilteredEntries = useMemo(() => {
    return (entries || []).filter(e => {
      if (!hasValidIdentity(e)) return false;
      const entryYMD = getEntryDateYMD(e);
      const dateDMY = e.entryDate || (e.formattedDate ? e.formattedDate.split(" ")[0] : "");

      if (filterMode === "daily") {
        return entryYMD === todayYMD || dateDMY === todayDMY;
      } else {
        // "range": never allow dateless entries to bypass fromDate/toDate filters
        if ((fromDate || toDate) && !entryYMD) return false;
        if (fromDate && entryYMD < fromDate) return false;
        if (toDate && entryYMD > toDate) return false;
        return true;
      }
    }).sort((a, b) => {
      const aDate = a.dateKey || a.entryDate || "";
      const bDate = b.dateKey || b.entryDate || "";
      if (aDate === bDate && a.dailyTokenNo && b.dailyTokenNo) {
        return a.dailyTokenNo - b.dailyTokenNo;
      }
      const bTime = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
      const aTime = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    });
  }, [entries, filterMode, fromDate, toDate, todayYMD, todayDMY]);

  // Apply search and status filter
  const finalDisplayList = useMemo(() => {
    return periodFilteredEntries.filter(e => {
      const isClaimed = e.status === "claimed" || Boolean(e.claimedByName || e.claimedBy);
      if (statusFilter === "CLAIMED" && !isClaimed) return false;
      if (statusFilter === "UNCLAIMED" && isClaimed) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const student = (e.studentName || "").toLowerCase();
      const parent = (e.fatherName || e.motherName || "").toLowerCase();
      const mobile = (e.contactNo || "").toLowerCase();
      const counsellor = (e.claimedByName || e.claimedBy || "no one claim").toLowerCase();
      const token = String(e.dailyTokenNo || "");

      return (
        student.includes(q) ||
        parent.includes(q) ||
        mobile.includes(q) ||
        counsellor.includes(q) ||
        token.includes(q) ||
        (e.applyingForClass && e.applyingForClass.toLowerCase().includes(q))
      );
    });
  }, [periodFilteredEntries, searchQuery, statusFilter]);

  // Statistics
  const totalCount = periodFilteredEntries.length;
  const claimedCount = periodFilteredEntries.filter(e => e.status === "claimed" || Boolean(e.claimedByName || e.claimedBy)).length;
  const unclaimedCount = totalCount - claimedCount;

  // Print Handler
  const handlePrintReport = () => {
    const periodLabel = filterMode === "daily" 
      ? `DAY-WISE (TODAY: ${todayDMY})` 
      : `DATE RANGE (${fromDate || "START"} TO ${toDate || "TODAY"})`;
    
    const printWindow = window.open("", "_blank", "width=900,height=800");
    if (!printWindow) {
      alert("Please allow pop-ups to print token summary report.");
      return;
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>BIRLA OPEN MINDS - Token Summary Report (${periodLabel})</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            color: #0f172a;
            margin: 0;
            padding: 16px;
            background: #ffffff;
            font-size: 11px;
            line-height: 1.4;
          }
          .header {
            border-bottom: 3px solid #ea580c;
            padding-bottom: 12px;
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }
          .brand-title {
            font-size: 18px;
            font-weight: 900;
            color: #c2410c;
            text-transform: uppercase;
          }
          .sub-title {
            font-size: 13px;
            font-weight: 800;
            color: #0f172a;
            margin-top: 2px;
          }
          .kpi-row {
            display: flex;
            gap: 12px;
            margin-bottom: 16px;
          }
          .kpi-box {
            flex: 1;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            padding: 8px 12px;
            border-radius: 8px;
            text-align: center;
          }
          .kpi-val {
            font-size: 18px;
            font-weight: 900;
            color: #ea580c;
          }
          .kpi-lbl {
            font-size: 9px;
            font-weight: 800;
            text-transform: uppercase;
            color: #64748b;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
          }
          th {
            background-color: #f1f5f9;
            color: #334155;
            font-weight: 800;
            text-transform: uppercase;
            font-size: 9px;
            padding: 8px 10px;
            border: 1px solid #cbd5e1;
            text-align: left;
          }
          td {
            padding: 8px 10px;
            border: 1px solid #e2e8f0;
            font-size: 11px;
          }
          tr:nth-child(even) {
            background-color: #f8fafc;
          }
          .badge-claimed {
            color: #15803d;
            font-weight: 800;
            background: #dcfce7;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 10px;
          }
          .badge-unclaimed {
            color: #b91c1c;
            font-weight: 900;
            background: #fee2e2;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 10px;
            text-transform: uppercase;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="brand-title">BIRLA OPEN MINDS INTERNATIONAL SCHOOL</div>
            <div class="sub-title">Total Token Summary Register — ${periodLabel}</div>
          </div>
          <div style="text-align: right;">
            <div style="font-weight: 900; font-size: 16px; color: #ea580c;">${finalDisplayList.length} TOKENS</div>
            <div style="font-size: 9px; color: #64748b;">Date: ${new Date().toLocaleDateString("en-GB")}</div>
          </div>
        </div>

        <div class="kpi-row">
          <div class="kpi-box">
            <div class="kpi-val">${totalCount}</div>
            <div class="kpi-lbl">Total Tokens</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-val" style="color: #16a34a;">${claimedCount}</div>
            <div class="kpi-lbl">Claimed Tokens</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-val" style="color: #dc2626;">${unclaimedCount}</div>
            <div class="kpi-lbl">Unclaimed Tokens</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 35px; text-align: center;">Token</th>
              <th>Date &amp; Time</th>
              <th>Student Name</th>
              <th>Parent Name</th>
              <th>Mobile Number</th>
              <th>Counsellor Name</th>
            </tr>
          </thead>
          <tbody>
            ${finalDisplayList.map((item) => {
              const isClaimed = item.status === "claimed" || Boolean(item.claimedByName || item.claimedBy);
              const counsellorDisplayName = isClaimed
                ? (item.claimedByName || item.claimedBy || "Assigned Counsellor")
                : "NO ONE CLAIM";
              const tokenBadgeLabel = item.dailyTokenNo ? `#${item.dailyTokenNo}` : (item.onlineRefNo || "ONL");
              const entryYMD = getEntryDateYMD(item);
              const displayDate = item.entryDate || item.formattedDate || (entryYMD ? entryYMD.split("-").reverse().join("-") : "Date N/A");

              return `
                <tr>
                  <td style="text-align: center; font-weight: 900; color: #c2410c;">${tokenBadgeLabel}</td>
                  <td style="font-family: monospace;">${displayDate}</td>
                  <td><strong>${item.studentName || "Unknown Student"}</strong> ${item.applyingForClass ? `<span style="color:#64748b; font-size:9px;">(Class ${item.applyingForClass})</span>` : ""}</td>
                  <td>${item.fatherName || item.motherName || "Parent"}</td>
                  <td style="font-family: monospace; font-weight: 700;">${item.contactNo ? `📞 ${item.contactNo}` : "—"}</td>
                  <td>
                    ${isClaimed 
                      ? `<span class="badge-claimed">Claimed: ${counsellorDisplayName}</span>` 
                      : `<span class="badge-unclaimed">NO ONE CLAIM</span>`}
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 300);
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  // Export CSV Handler
  const handleExportCSV = () => {
    if (finalDisplayList.length === 0) {
      alert("No token records available to export.");
      return;
    }

    const headers = ["Token No", "Date", "Student Name", "Class", "Parent Name", "Mobile Number", "Counsellor Name", "Status"];
    const rows = finalDisplayList.map(item => {
      const isClaimed = item.status === "claimed" || Boolean(item.claimedByName || item.claimedBy);
      const counsellor = isClaimed ? (item.claimedByName || item.claimedBy || "Counsellor") : "NO ONE CLAIM";
      return [
        `"${item.dailyTokenNo ? `#${item.dailyTokenNo}` : (item.onlineRefNo || "ONL")}"`,
        `"${item.entryDate || item.formattedDate || getEntryDateYMD(item) || ""}"`,
        `"${(item.studentName || "").replace(/"/g, '""')}"`,
        `"${item.applyingForClass || ""}"`,
        `"${(item.fatherName || item.motherName || "Parent").replace(/"/g, '""')}"`,
        `"${item.contactNo || ""}"`,
        `"${counsellor.replace(/"/g, '""')}"`,
        isClaimed ? "Claimed" : "NO ONE CLAIM"
      ];
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    const filePeriodName = filterMode === "daily" 
      ? `DAY_WISE_${todayDMY}` 
      : `RANGE_${fromDate || "START"}_TO_${toDate || "TODAY"}`;
    link.setAttribute("download", `BOMIS_Token_List_${filePeriodName}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-[#FED7AA] dark:border-slate-800 rounded-3xl max-w-5xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl my-auto animate-in zoom-in-95 duration-150">
        
        {/* Header - Light Orange & White Corporate */}
        <div className="bg-gradient-to-r from-[#FFF5EB] via-[#FFFBF6] to-[#FFFFFF] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 text-[#1F2937] dark:text-white p-5 border-b border-[#FED7AA] dark:border-slate-800 border-l-4 border-l-[#EA580C] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#FFEDD5] dark:bg-orange-950/60 flex items-center justify-center font-bold border border-[#FDBA74] dark:border-orange-800 text-[#C2410C] dark:text-orange-300 shadow-2xs shrink-0">
              <FileText size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-[#FFEDD5] dark:bg-orange-950/60 text-[#9A3412] dark:text-orange-300 border border-[#FDBA74] dark:border-orange-800 text-[10px] font-extrabold uppercase tracking-wider">
                  Official Reception Audit
                </span>
                <span className="px-2.5 py-0.5 rounded-md bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#0F6E6A] dark:text-emerald-300 border border-[#A7F3D0] dark:border-emerald-800 text-[10px] font-extrabold">
                  Total: {totalCount} Tokens
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#FED7AA] dark:border-slate-700 text-[#4B5563] dark:text-slate-300 text-[10px] font-bold">
                  <Calendar size={11} className="text-[#C2410C]" />
                  <span>{filterMode === "daily" ? `Today (${todayDMY})` : `${fromDate} to ${toDate}`}</span>
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-[#1F2937] dark:text-white mt-1">
                Day-Wise &amp; Custom Date Range Total Token Count Report
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3.5 py-1.5 bg-[#FFF7ED] hover:bg-[#FFEDD5] dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl text-xs font-bold text-[#9A3412] dark:text-orange-200 transition-all flex items-center gap-1.5 border border-[#FDBA74] dark:border-slate-700 cursor-pointer shadow-2xs"
              title="Export CSV"
            >
              <Download size={14} className="text-[#C2410C]" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              className="px-3.5 py-1.5 bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
              title="Print Summary Report"
            >
              <Printer size={14} />
              <span>Print Report</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#FFF7ED] hover:bg-[#FFE4E6] dark:bg-slate-800 text-[#5C6E63] hover:text-[#BE123C] border border-[#FED7AA] dark:border-slate-700 flex items-center justify-center transition-all cursor-pointer"
              aria-label="Close modal"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Period Selector & Search Bar: Clean Two-Row Alignment (Zero Overlap / Full Clickable Date Boxes) */}
        <div className="px-4 py-3.5 bg-[#FFFBF6] dark:bg-slate-950 border-b border-[#FED7AA] dark:border-slate-800 flex flex-col gap-2.5 shrink-0">
          {/* Row 1: Day-Wise Toggle & Custom Date Range */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* 1. Day-Wise (Today) Button */}
            <button
              type="button"
              onClick={() => {
                setFilterMode("daily");
                setFromDate(todayYMD);
                setToDate(todayYMD);
              }}
              className={`h-9 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 border ${
                filterMode === "daily"
                  ? "bg-[#EA580C] text-white border-[#EA580C] shadow-xs"
                  : "bg-white dark:bg-slate-900 text-[#4B5563] dark:text-slate-300 hover:bg-[#FFF7ED] border-[#E5E7EB] dark:border-slate-700"
              }`}
              title="Filter tokens registered today"
            >
              <Calendar size={14} />
              <span>Day-Wise (Today)</span>
            </button>

            {/* 2. Choose Date Range: FROM and TO Side-by-Side (Click anywhere on date field to open picker) */}
            <div className={`min-h-9 px-3 py-1 rounded-xl border transition-all flex items-center gap-2.5 flex-wrap shrink-0 ${
              filterMode === "range"
                ? "bg-white dark:bg-slate-900 border-[#FDBA74] ring-2 ring-[#EA580C]/15 shadow-2xs"
                : "bg-white dark:bg-slate-900 border-[#E5E7EB] dark:border-slate-700"
            }`}>
              <span className="text-[11px] font-extrabold text-[#C2410C] dark:text-orange-400 flex items-center gap-1.5 shrink-0">
                <Calendar size={13} className="text-[#EA580C]" />
                <span>Choose Date:</span>
              </span>

              <div
                onClick={() => openDatePicker(fromDateInputRef)}
                className="flex items-center gap-1.5 shrink-0 cursor-pointer"
                title="Click to select From Date"
              >
                <span className="text-[10px] text-[#6B7280] dark:text-slate-400 font-bold uppercase tracking-wider select-none">From:</span>
                <input
                  ref={fromDateInputRef}
                  type="date"
                  value={fromDate}
                  onClick={(e) => {
                    e.stopPropagation();
                    openDatePicker(fromDateInputRef);
                  }}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setFilterMode("range");
                  }}
                  className="w-[140px] h-7 px-2.5 bg-[#FFFBF6] dark:bg-slate-800 border border-[#FED7AA] dark:border-slate-700 hover:border-[#EA580C] focus:border-[#EA580C] rounded-lg text-xs text-[#1F2937] dark:text-white font-mono cursor-pointer focus:outline-none [color-scheme:light] dark:[color-scheme:dark]"
                  title="Choose From Date"
                />
              </div>

              <span className="text-[#9CA3AF] text-xs font-bold shrink-0 select-none">➔</span>

              <div
                onClick={() => openDatePicker(toDateInputRef)}
                className="flex items-center gap-1.5 shrink-0 cursor-pointer"
                title="Click to select To Date"
              >
                <span className="text-[10px] text-[#6B7280] dark:text-slate-400 font-bold uppercase tracking-wider select-none">To:</span>
                <input
                  ref={toDateInputRef}
                  type="date"
                  value={toDate}
                  onClick={(e) => {
                    e.stopPropagation();
                    openDatePicker(toDateInputRef);
                  }}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setFilterMode("range");
                  }}
                  className="w-[140px] h-7 px-2.5 bg-[#FFFBF6] dark:bg-slate-800 border border-[#FED7AA] dark:border-slate-700 hover:border-[#EA580C] focus:border-[#EA580C] rounded-lg text-xs text-[#1F2937] dark:text-white font-mono cursor-pointer focus:outline-none [color-scheme:light] dark:[color-scheme:dark]"
                  title="Choose To Date"
                />
              </div>

              {filterMode === "range" && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterMode("daily");
                    setFromDate(todayYMD);
                    setToDate(todayYMD);
                  }}
                  className="text-[11px] text-[#BE123C] hover:text-[#9F1239] font-bold hover:underline cursor-pointer ml-1 shrink-0 px-1.5 py-0.5 rounded-md hover:bg-[#FFF1F2]"
                  title="Reset to Day-Wise Today"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Search Input & Status Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full">
            <div className="relative flex-1 min-w-0">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B7280] pointer-events-none" />
              <input
                type="text"
                placeholder="Search Name, Phone, Counsellor..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-3.5 bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 focus:border-[#EA580C] rounded-xl text-xs text-[#1F2937] dark:text-white placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#EA580C]/20"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full sm:w-[190px] h-9 px-3.5 bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 focus:border-[#EA580C] rounded-xl text-xs text-[#374151] dark:text-slate-200 font-bold focus:outline-none focus:ring-2 focus:ring-[#EA580C]/20 cursor-pointer shrink-0"
            >
              <option value="ALL">All Status</option>
              <option value="CLAIMED">Claimed Only</option>
              <option value="UNCLAIMED">NO ONE CLAIM Only</option>
            </select>
          </div>
        </div>

        {/* 3 Summary KPI Cards - Crisp White on Soft Light Strip */}
        <div className="grid grid-cols-3 gap-3 p-4 bg-[#F9FAFB] dark:bg-slate-950/60 border-b border-[#E5E7EB] dark:border-slate-800/80 shrink-0">
          <div className="p-3 bg-white dark:bg-slate-900 border border-[#FED7AA] dark:border-slate-800 rounded-2xl text-center shadow-2xs">
            <span className="text-2xl font-black text-[#C2410C] dark:text-amber-400 block">{totalCount}</span>
            <span className="text-[10px] font-extrabold uppercase text-[#6B7280] dark:text-slate-400 tracking-wider">Total Tokens</span>
          </div>
          <div className="p-3 bg-white dark:bg-slate-900 border border-[#A7F3D0] dark:border-emerald-900/50 rounded-2xl text-center shadow-2xs">
            <span className="text-2xl font-black text-[#0F6E6A] dark:text-emerald-400 block">{claimedCount}</span>
            <span className="text-[10px] font-extrabold uppercase text-[#0F6E6A] dark:text-emerald-300 tracking-wider">Claimed Tokens</span>
          </div>
          <div className="p-3 bg-white dark:bg-slate-900 border border-[#FECDD3] dark:border-rose-900/50 rounded-2xl text-center shadow-2xs">
            <span className="text-2xl font-black text-[#BE123C] dark:text-rose-400 block">{unclaimedCount}</span>
            <span className="text-[10px] font-extrabold uppercase text-[#BE123C] dark:text-rose-300 tracking-wider">Unclaimed Tokens</span>
          </div>
        </div>

        {/* Table View containing strictly requested 4 details */}
        <div className="flex-1 p-4 bg-white dark:bg-slate-900 overflow-y-auto custom-scrollbar">
          {finalDisplayList.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA] flex items-center justify-center mx-auto">
                <FileText size={24} />
              </div>
              <p className="text-xs font-bold text-[#6B7280]">No token entries found for this selection.</p>
            </div>
          ) : (
            <div className="border border-[#FED7AA]/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs bg-white dark:bg-slate-950">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FFF7ED] dark:bg-slate-900 border-b border-[#FED7AA] dark:border-slate-800 text-[11px] font-black text-[#9A3412] dark:text-slate-400 uppercase tracking-wider">
                    <th className="p-3.5 w-16 text-center">Token</th>
                    <th className="p-3.5">Student Name</th>
                    <th className="p-3.5">Parent Name</th>
                    <th className="p-3.5">Mobile Number</th>
                    <th className="p-3.5">Counsellor Name</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] dark:divide-slate-800/80 text-xs">
                  {finalDisplayList.map((item, idx) => {
                    const isClaimed = item.status === "claimed" || Boolean(item.claimedByName || item.claimedBy);
                    const counsellorDisplayName = isClaimed
                      ? (item.claimedByName || item.claimedBy || "Counsellor")
                      : "NO ONE CLAIM";

                    const tokenBadgeLabel = item.dailyTokenNo
                      ? `#${item.dailyTokenNo}`
                      : (item.onlineRefNo || "ONL");
                    const entryYMD = getEntryDateYMD(item);
                    const formattedSubtitle = [
                      item.applyingForClass ? `Class ${item.applyingForClass}` : "",
                      item.entryDate || item.formattedDate || (entryYMD ? entryYMD.split("-").reverse().join("-") : "")
                    ].filter(Boolean).join(" • ") || "Date N/A";

                    return (
                      <tr key={item.id || idx} className="hover:bg-[#FFFBF6] dark:hover:bg-slate-900/50 transition-colors">
                        {/* Token Badge */}
                        <td className="p-3.5 text-center font-black">
                          <span className="px-2.5 py-1 rounded-lg bg-[#FFEDD5] text-[#C2410C] border border-[#FDBA74] text-xs font-mono font-black inline-block">
                            {tokenBadgeLabel}
                          </span>
                        </td>

                        {/* 1. Student Name */}
                        <td className="p-3.5">
                          <div className="font-extrabold text-[#1F2937] dark:text-white text-sm">{item.studentName || "Unknown Student"}</div>
                          <span className="text-[10px] text-[#6B7280] dark:text-slate-400 font-medium">
                            {formattedSubtitle}
                          </span>
                        </td>

                        {/* 2. Parent Name */}
                        <td className="p-3.5 text-[#374151] dark:text-slate-200 font-semibold">
                          {item.fatherName || item.motherName || "Parent"}
                        </td>

                        {/* 3. Mobile Number */}
                        <td className="p-3.5">
                          {item.contactNo?.trim() ? (
                            <a 
                              href={`tel:${item.contactNo}`} 
                              className="font-mono font-bold text-[#0F6E6A] dark:text-emerald-400 hover:underline flex items-center gap-1"
                            >
                              <Phone size={12} className="shrink-0" />
                              <span>{item.contactNo}</span>
                            </a>
                          ) : (
                            <span className="text-[#9CA3AF] font-medium">—</span>
                          )}
                        </td>

                        {/* 4. Counsellor Name */}
                        <td className="p-3.5">
                          {isClaimed ? (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#ECFDF5] dark:bg-emerald-950/80 border border-[#A7F3D0] dark:border-emerald-500/40 text-[#0F6E6A] dark:text-emerald-300 rounded-xl font-extrabold text-xs">
                              <CheckCircle2 size={13} className="text-[#0F6E6A] dark:text-emerald-400 shrink-0" />
                              <span>{counsellorDisplayName}</span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#FFF1F2] dark:bg-rose-950/80 border border-[#FECDD3] dark:border-rose-500/50 text-[#BE123C] dark:text-rose-300 rounded-xl font-black text-xs uppercase tracking-wider">
                              <AlertCircle size={13} className="text-[#BE123C] dark:text-rose-400 shrink-0" />
                              <span>NO ONE CLAIM</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#FFFBF6] dark:bg-slate-950 border-t border-[#FED7AA] dark:border-slate-800 flex items-center justify-between text-xs text-[#6B7280] dark:text-slate-500 shrink-0">
          <span>
            Birla Open Minds International School • Official Admissions Token Summary Register
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-white hover:bg-[#FFF7ED] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#374151] dark:text-slate-200 border border-[#FED7AA] dark:border-slate-700 rounded-xl font-bold cursor-pointer transition-all"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
}
