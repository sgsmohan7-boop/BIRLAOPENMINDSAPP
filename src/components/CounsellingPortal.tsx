import React, { useState, useMemo, useEffect } from "react";
import { 
  FileText, 
  PlusCircle, 
  Search, 
  Filter, 
  Phone, 
  MessageSquare, 
  Calendar, 
  User, 
  CheckSquare, 
  Printer, 
  Edit3, 
  Trash2, 
  Download, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  GraduationCap,
  Sparkles,
  Users,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Eye,
  EyeOff,
  RefreshCw,
  LogOut,
  Sun,
  Moon,
  Shield,
  HeartHandshake,
  KeyRound,
  Key,
  UserPlus,
  Lock,
  Unlock,
  ShieldCheck,
  Check,
  Copy,
  UserCheck,
  Send,
  SlidersHorizontal,
  Mail,
  Headphones,
  Mic,
  Volume2,
  Star,
  Award,
  History,
  ListPlus,
  ThumbsUp,
  AlertTriangle,
  X,
  Smartphone,
  Bell,
  School,
  Globe,
  Zap,
  FolderArchive,
  Upload,
  XCircle,
  Home,
  Inbox,
  Target,
  TrendingUp,
  StickyNote
} from "lucide-react";
import AudioMeetingRecorder, {
  isRawTranscriptBoilerplate,
  parseDialogueTurnsFromSummary
} from "./AudioMeetingRecorder";
import ManagementAudioDesk from "./ManagementAudioDesk";
import AppInstallModal from "./AppInstallModal";
import AppUpdateNotifier from "./AppUpdateNotifier";
import CounsellingReportModal from "./CounsellingReportModal";
import ParentKioskModal from "./ParentKioskModal";
import ReceptionQueueModal from "./ReceptionQueueModal";
import TokenListReportModal from "./TokenListReportModal";
import DismissedLeadsModal from "./DismissedLeadsModal";
import WhatsAppMessageModal from "./WhatsAppMessageModal";
import { 
  CounsellingEnquiry, 
  AdmissionStatus, 
  EntranceTestResult,
  getNextEnquiryNo, 
  getNextOnlineEnquiryNo,
  recordHighestOnlineEnquiryNumber,
  reserveDraftEnquiryNo,
  releaseDraftReservation,
  recordHighestEnquiryNumber,
  COUNSELLORS_LIST, 
  CounsellorProfile,
  CounsellorAccount,
  DEFAULT_COUNSELLOR_ACCOUNTS,
  CounsellingFollowUpLog,
  CounsellingAudioRecord,
  ParentSelfEntry
} from "../types";
import { 
  loadCounsellorAccounts, 
  saveCounsellorAccounts, 
  DEMO_COUNSELLING, 
  mergeWithDefaultCounsellorAccounts, 
  recordDeletedCounsellorAccountId, 
  unrecordDeletedCounsellorAccountId,
  getAllowCounsellorMultiDelete, 
  setAllowCounsellorMultiDelete, 
  getAllowCounsellorSingleDelete,
  setAllowCounsellorSingleDelete,
  loadParentSelfEntries, 
  saveParentSelfEntries,
  getDismissedParentEntryIds,
  recordDismissedParentEntryId,
  unrecordDismissedParentEntryId,
  saveDismissedParentEntry,
  loadDismissedParentEntries,
  removeDismissedParentEntryFromArchive,
  unmarkDeletedEnquiryId,
  getDeletedEnquiryIds,
  deduplicateEnquiries
} from "../utils/storage";
import { deleteAudioRecordingBlob, findAudioRecordingBlob, formatAudioDuration, sanitizeAudioDuration, saveAudioRecordingBlob } from "../utils/audioStorage";
import { isFirebaseConfigured, syncCollection, syncDocument, fetchCollectionDocs, fetchPendingParentEntriesFromFirestore, saveDocument, updateDocumentIfExists, deleteDocument, getNextDailyTokenNo, clearQuotaExhausted, reserveNextEnquiryNoFromFirestore, syncEnquiryCounterFloorToFirestore, claimParentEntryInFirestore } from "../utils/firebase";
import { printOfficialAdmissionForm } from "../utils/printAdmissionForm";
import { normalizeCounsellorIdentity } from "../utils/counsellorNormalizer";
import { synthesizeAndMergeEnquiries, formatCanonicalEnquiryNo, extractEnquirySerialNum, isSameStudentRecord, compareEnquiriesBySerial } from "../utils/enquirySynthesis";
import {
  GRADE_CONFIGS,
  TargetsByYear,
  buildDefaultTargetsForYear,
  buildInitialTargetsByYear,
  exportAdmissionTargetsPDF,
  isGradeMatch,
  loadSavedAcademicYears,
  mergeAcademicYearsList,
  shortYearLabel,
  subscribeAdmissionTargets
} from "../utils/admissionTargets";

function getParentEntryStatusRank(status?: string): number {
  if (status === "dismissed") return 3;
  if (status === "completed") return 2;
  if (status === "claimed") return 1;
  return 0;
}

function hasValidParentIdentity(entry?: Partial<ParentSelfEntry> | null): boolean {
  return Boolean(
    entry &&
    (entry.studentName?.trim() ||
      entry.contactNo?.trim() ||
      entry.fatherName?.trim() ||
      entry.motherName?.trim())
  );
}

function deduplicateParentEntries(entries: ParentSelfEntry[], treatFirestoreAuthoritative = false): ParentSelfEntry[] {
  const globalDismissedSet = treatFirestoreAuthoritative ? new Set<string>() : new Set(getDismissedParentEntryIds());
  const map = new Map<string, ParentSelfEntry>();
  for (const rawItem of entries) {
    if (!rawItem || !rawItem.id || !hasValidParentIdentity(rawItem)) continue;
    // Never mutate source objects in place; enforce global dismissed state cleanly when offline/local-only
    const item: ParentSelfEntry = globalDismissedSet.has(rawItem.id)
      ? { ...rawItem, status: "dismissed" }
      : { ...rawItem };

    if (!map.has(item.id)) {
      map.set(item.id, item);
    } else {
      // `existing` comes first (authoritative Firestore entry when called as [...firestoreEntries, ...localPrev])
      const existing = map.get(item.id)!;
      const existingRank = getParentEntryStatusRank(existing.status);
      const itemRank = getParentEntryStatusRank(item.status);

      if (itemRank > existingRank) {
        // Local/secondary item has a strictly more advanced lifecycle state (e.g. completed or dismissed)
        map.set(item.id, {
          ...existing,
          ...item,
          status: item.status
        });
      } else {
        // Keep authoritative Firestore fields on top, without ever downgrading completed/dismissed back to claimed/pending
        map.set(item.id, {
          ...item,
          ...existing,
          status: existing.status
        });
      }
    }
  }

  const result = Array.from(map.values());

  function normalizeParentDayKey(item: ParentSelfEntry): string {
    const raw = (item.dateKey || item.entryDate || (item.formattedDate ? item.formattedDate.split(" ")[0] : "") || "").trim();
    if (!raw) return "legacy";
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const dmyMatch = raw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    return raw;
  }

  // Auto-normalize daily token numbers per day so duplicate token #1 issues are fixed without renumbering valid tokens
  const byDate = new Map<string, ParentSelfEntry[]>();
  for (const item of result) {
    const key = normalizeParentDayKey(item);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key)!.push(item);
  }

  for (const [, dayItems] of byDate.entries()) {
    // 1. Online enquiries strictly NEVER get daily tokens
    dayItems.forEach(i => {
      if (i.enquiryType === "online") {
        delete i.dailyTokenNo;
      }
    });

    // 2. Physical walk-ins: Preserve every valid existing token (including dismissed/completed) so numbers never mismatch parent screens
    const walkinItems = dayItems.filter(i => i.enquiryType !== "online");
    walkinItems.sort((a, b) => {
      const statusDiff = (a.status === "dismissed" ? 1 : 0) - (b.status === "dismissed" ? 1 : 0);
      if (statusDiff !== 0) return statusDiff;
      return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
    });

    const usedTokens = new Set<number>();
    walkinItems.forEach((item) => {
      const tokenNum = Number(item.dailyTokenNo);
      if (item.status === "dismissed" && tokenNum > 0 && !isNaN(tokenNum)) {
        usedTokens.add(tokenNum);
      }
    });

    const activeItems = walkinItems.filter(i => i.status !== "dismissed");
    for (const item of activeItems) {
      const tokenNum = Number(item.dailyTokenNo);
      if (!tokenNum || isNaN(tokenNum) || tokenNum <= 0 || usedTokens.has(tokenNum)) {
        let nextSeq = usedTokens.size > 0 ? Math.max(...Array.from(usedTokens)) + 1 : 1;
        while (usedTokens.has(nextSeq)) {
          nextSeq++;
        }
        item.dailyTokenNo = nextSeq;
        usedTokens.add(nextSeq);
      } else {
        usedTokens.add(tokenNum);
      }
    }
  }

  return result.sort((a, b) => {
    // Today's entries ordered by daily token number ascending
    const aDate = normalizeParentDayKey(a);
    const bDate = normalizeParentDayKey(b);
    if (aDate === bDate && a.dailyTokenNo && b.dailyTokenNo) {
      return a.dailyTokenNo - b.dailyTokenNo;
    }
    return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime();
  });
}

interface CounsellingPortalProps {
  enquiries: CounsellingEnquiry[];
  parentSelfEntriesProp?: ParentSelfEntry[];
  onParentSelfEntriesChange?: (entries: ParentSelfEntry[]) => void;
  onSaveEnquiry: (enquiry: CounsellingEnquiry) => void;
  onDeleteEnquiry: (id: string) => void;
  onDeleteMultipleEnquiries?: (ids: string[]) => void;
  counsellorAccounts?: CounsellorAccount[];
  onSaveCounsellorAccount?: (account: CounsellorAccount) => void;
  onDeleteCounsellorAccount?: (id: string) => void;
  userRole: string;
  userEmail: string;
  onLogout?: () => void;
  standalone?: boolean;
  theme?: "light" | "dark";
  toggleTheme?: () => void;
  onSyncRefresh?: () => void | Promise<boolean | void>;
  isCloudSyncing?: boolean;
  lastCloudSyncAt?: string | null;
}

const CLASS_OPTIONS = [
  "LY2 (NURSERY)",
  "LY3 (LKG)",
  "LY4 (UKG)",
  "Grade 1",
  "Grade 2",
  "Grade 3",
  "Grade 4",
  "Grade 5",
  "Grade 6",
  "Grade 7",
  "Grade 8",
  "Grade 9",
  "Grade 10",
  "Grade 11 - MPC",
  "Grade 11 - BiPC",
  "Grade 11 - MEC",
  "Grade 11 - CEC",
  "Grade 12"
];

const matchesClassFilter = (itemClass: string | undefined, selectedClass: string): boolean => {
  if (selectedClass === "ALL") return true;
  if (itemClass === selectedClass) return true;
  if (selectedClass === "LY2 (NURSERY)" && (itemClass === "Nursery" || itemClass === "LY2(NURSERY)")) return true;
  if (selectedClass === "LY3 (LKG)" && itemClass === "PP1 (LKG)") return true;
  if (selectedClass === "LY4 (UKG)" && itemClass === "PP2 (UKG)") return true;
  if (selectedClass === "Grade 12" && (itemClass === "Grade 12 (Science)" || itemClass === "Grade 12 (Commerce)")) return true;
  return false;
};

const SOURCES = [
  "Google/Online",
  "Website",
  "Reference",
  "Existing Parent",
  "Advertisement",
  "Other"
];

const STATUS_CONFIG: Record<AdmissionStatus, { label: string; bg: string; text: string; border: string }> = {
  "Open Enquiry": { label: "Open Enquiry", bg: "bg-sky-50 dark:bg-sky-900/30", text: "text-sky-700 dark:text-sky-300", border: "border-sky-300 dark:border-sky-700" },
  "Interested": { label: "Follow-up Required", bg: "bg-orange-50 dark:bg-orange-900/30", text: "text-orange-700 dark:text-orange-300", border: "border-orange-300 dark:border-orange-700" },
  "Follow-up Required": { label: "Follow-up Required", bg: "bg-orange-50 dark:bg-orange-900/30", text: "text-orange-700 dark:text-orange-300", border: "border-orange-300 dark:border-orange-700" },
  "Application Taken": { label: "Application Taken", bg: "bg-amber-50 dark:bg-amber-900/30", text: "text-amber-700 dark:text-amber-300", border: "border-amber-300 dark:border-amber-700" },
  "Entrance Test Required": { label: "Entrance Test Required", bg: "bg-purple-50 dark:bg-purple-900/30", text: "text-purple-700 dark:text-purple-300", border: "border-purple-300 dark:border-purple-700" },
  "Admission Confirmed": { label: "Admission Confirmed", bg: "bg-emerald-50 dark:bg-emerald-900/30", text: "text-emerald-700 dark:text-emerald-300", border: "border-emerald-300 dark:border-emerald-700" },
  "Not Interested": { label: "Not Interested", bg: "bg-slate-100 dark:bg-slate-800", text: "text-slate-600 dark:text-slate-400", border: "border-slate-300 dark:border-slate-700" },
  "Admission Cancelled": { label: "Admission Cancelled", bg: "bg-rose-50 dark:bg-rose-900/30", text: "text-rose-700 dark:text-rose-300", border: "border-rose-300 dark:border-rose-700" }
};

export const FORM_STATUS_OPTIONS: AdmissionStatus[] = [
  "Open Enquiry",
  "Follow-up Required",
  "Entrance Test Required",
  "Admission Confirmed",
  "Not Interested",
  "Admission Cancelled"
];

// Pure date utility functions accessible throughout CounsellingPortal module
export const formatDMYFromDate = (d: Date): string => {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
};

export const getFutureDateDMY = (daysToAdd: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + daysToAdd);
  return formatDMYFromDate(d);
};

export const dmyToYmd = (dmyStr?: string): string => {
  if (!dmyStr) return "";
  const clean = dmyStr.trim().replace(/[\/\.]/g, "-");
  const parts = clean.split("-");
  if (parts.length === 3 && parts[2].length === 4) {
    const dd = parts[0].padStart(2, "0");
    const mm = parts[1].padStart(2, "0");
    const yyyy = parts[2];
    return `${yyyy}-${mm}-${dd}`;
  }
  if (parts.length === 3 && parts[0].length === 4) {
    return clean;
  }
  return "";
};

export const ymdToDmy = (ymdStr?: string): string => {
  if (!ymdStr) return "";
  const clean = ymdStr.trim().replace(/[\/\.]/g, "-");
  const parts = clean.split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    const yyyy = parts[0];
    const mm = parts[1].padStart(2, "0");
    const dd = parts[2].padStart(2, "0");
    return `${dd}-${mm}-${yyyy}`;
  }
  return clean;
};

export const parseEnquiryDateInfo = (dateStr: string) => {
  if (!dateStr) return { ymd: "", dmy: "", timestamp: 0 };
  const clean = dateStr.replace(/[\/\.]/g, "-").trim();
  // DD-MM-YYYY
  const dmyMatch = clean.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    const y = parseInt(dmyMatch[3], 10);
    const dd = String(d).padStart(2, "0");
    const mm = String(m).padStart(2, "0");
    return {
      ymd: `${y}-${mm}-${dd}`,
      dmy: `${dd}-${mm}-${y}`,
      timestamp: new Date(y, m - 1, d).getTime()
    };
  }
  // YYYY-MM-DD
  const ymdMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymdMatch) {
    const y = parseInt(ymdMatch[1], 10);
    const m = parseInt(ymdMatch[2], 10);
    const d = parseInt(ymdMatch[3], 10);
    const dd = String(d).padStart(2, "0");
    const mm = String(m).padStart(2, "0");
    return {
      ymd: `${y}-${mm}-${dd}`,
      dmy: `${dd}-${mm}-${y}`,
      timestamp: new Date(y, m - 1, d).getTime()
    };
  }
  return { ymd: "", dmy: clean, timestamp: 0 };
};

export const getTodayYMDStr = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const getYesterdayYMDStr = (): string => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const getPastDaysYMDStr = (daysAgo: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const getMonthStartYMDStr = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
};

export default function CounsellingPortal({
  enquiries,
  parentSelfEntriesProp,
  onParentSelfEntriesChange,
  onSaveEnquiry,
  onDeleteEnquiry,
  onDeleteMultipleEnquiries,
  userRole,
  userEmail,
  onLogout,
  standalone = false,
  theme = "light",
  toggleTheme,
  counsellorAccounts,
  onSaveCounsellorAccount,
  onDeleteCounsellorAccount,
  onSyncRefresh,
  isCloudSyncing = false,
  lastCloudSyncAt = null
}: CounsellingPortalProps) {
  const [activeView, setActiveView] = useState<"list" | "form" | "print" | "accounts" | "audio-desk">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [filterChannel, setFilterChannel] = useState<"ALL" | "WALKIN" | "ONLINE">("ALL");
  const [filterClass, setFilterClass] = useState<string>("ALL");
  const [filterAuditStatus, setFilterAuditStatus] = useState<string>("ALL");
  const [filterDate, setFilterDate] = useState<string>("");
  const [filterDatePreset, setFilterDatePreset] = useState<"ALL" | "TODAY" | "YESTERDAY" | "custom">("ALL");
  const [filterAcademicYear, setFilterAcademicYear] = useState<string>("ALL");
  const [adminFilterCounsellor, setAdminFilterCounsellor] = useState<string>("ALL");
  const [enquirySerialSortOrder, setEnquirySerialSortOrder] = useState<"desc" | "asc">("desc");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number | "ALL">(100);
  const [selectedEnquiry, setSelectedEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [inspectingEnquiry, setInspectingEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [actionTakenDraft, setActionTakenDraft] = useState<string>("");
  const [actionSuccessMsg, setActionSuccessMsg] = useState<boolean>(false);
  const [isAddingFollowUp, setIsAddingFollowUp] = useState<boolean>(false);
  const [followUpMode, setFollowUpMode] = useState<"Phone Call" | "WhatsApp" | "In-Person Visit" | "Campus Tour">("Phone Call");
  const [followUpNotes, setFollowUpNotes] = useState<string>("");
  const [followUpSentiment, setFollowUpSentiment] = useState<"Positive" | "Hesitant" | "Budget Concern" | "Ready to Join">("Positive");
  const [followUpNextDate, setFollowUpNextDate] = useState<string>("");
  const [deleteToast, setDeleteToast] = useState<string | null>(null);

  // Multi-selection & Super Admin Access Control States
  const [selectedEnquiryIds, setSelectedEnquiryIds] = useState<string[]>([]);
  const [allowCounsellorMultiDelete, setAllowCounsellorMultiDeleteState] = useState<boolean>(() => getAllowCounsellorMultiDelete());
  const [allowCounsellorSingleDelete, setAllowCounsellorSingleDeleteState] = useState<boolean>(() => getAllowCounsellorSingleDelete());
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState<boolean>(false);
  const [deletedEnquiryVersion, setDeletedEnquiryVersion] = useState<number>(0);

  // Derived Delete Access Permissions
  const canUseMultiDelete = userRole !== "Counsellor" || allowCounsellorMultiDelete;
  const canUseSingleDelete = userRole !== "Counsellor" || allowCounsellorSingleDelete;

  React.useEffect(() => {
    const handleDeletedUpdate = () => setDeletedEnquiryVersion(v => v + 1);
    if (typeof window !== "undefined") {
      window.addEventListener("sgs_deleted_enquiries_updated", handleDeletedUpdate);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("sgs_deleted_enquiries_updated", handleDeletedUpdate);
      }
    };
  }, []);

  // Sync Super Admin "Counsellor Multi-Delete" & "Counsellor Single Delete" permissions across all portals in real time
  React.useEffect(() => {
    if (!isFirebaseConfigured()) return;
    let unsub: (() => void) | undefined;
    try {
      unsub = syncDocument<{ allowCounsellorMultiDelete?: boolean; allowCounsellorSingleDelete?: boolean }>(
        "system_metadata",
        "counselling_settings",
        (settingsDoc) => {
          if (settingsDoc && typeof settingsDoc.allowCounsellorMultiDelete === "boolean") {
            setAllowCounsellorMultiDeleteState(settingsDoc.allowCounsellorMultiDelete);
            setAllowCounsellorMultiDelete(settingsDoc.allowCounsellorMultiDelete);
          }
          if (settingsDoc && typeof settingsDoc.allowCounsellorSingleDelete === "boolean") {
            setAllowCounsellorSingleDeleteState(settingsDoc.allowCounsellorSingleDelete);
            setAllowCounsellorSingleDelete(settingsDoc.allowCounsellorSingleDelete);
          }
        }
      );
    } catch (err) {
      console.warn("Counselling settings sync notice:", err);
    }
    return () => {
      if (unsub) unsub();
    };
  }, []);

  React.useEffect(() => {
    if (!canUseMultiDelete) {
      setSelectedEnquiryIds([]);
      setIsBulkDeleteModalOpen(false);
    }
  }, [canUseMultiDelete]);

  React.useEffect(() => {
    if (!canUseSingleDelete) {
      setEnquiryToDelete(null);
    }
  }, [canUseSingleDelete]);

  const handleToggleCounsellorMultiDelete = () => {
    if (userRole === "Counsellor") return;
    const next = !allowCounsellorMultiDelete;
    setAllowCounsellorMultiDeleteState(next);
    setAllowCounsellorMultiDelete(next);
    if (isFirebaseConfigured()) {
      saveDocument("system_metadata", "counselling_settings", {
        id: "counselling_settings",
        allowCounsellorMultiDelete: next,
        allowCounsellorSingleDelete,
        updatedAt: Date.now()
      }).catch(() => {});
    }
    setDeleteToast(
      next
        ? "🔓 Counsellor Multi-Delete ENABLED across all Counsellor Desks."
        : "🔒 Counsellor Multi-Delete DISABLED — Counsellors cannot bulk-delete leads."
    );
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleToggleCounsellorSingleDelete = () => {
    if (userRole === "Counsellor") return;
    const next = !allowCounsellorSingleDelete;
    setAllowCounsellorSingleDeleteState(next);
    setAllowCounsellorSingleDelete(next);
    if (isFirebaseConfigured()) {
      saveDocument("system_metadata", "counselling_settings", {
        id: "counselling_settings",
        allowCounsellorMultiDelete,
        allowCounsellorSingleDelete: next,
        updatedAt: Date.now()
      }).catch(() => {});
    }
    setDeleteToast(
      next
        ? "🔓 Counsellor Single Lead Delete ENABLED across all Counsellor Desks."
        : "🔒 Counsellor Single Lead Delete DISABLED — Counsellors cannot delete single leads."
    );
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const filterNonDeletedParentEntries = React.useCallback((entries: ParentSelfEntry[]): ParentSelfEntry[] => {
    const deletedSet = new Set(
      getDeletedEnquiryIds().map(x => String(x || "").trim().toLowerCase()).filter(Boolean)
    );
    if (deletedSet.size === 0) return entries;
    const deletedParentIds = new Set<string>();
    deletedSet.forEach(k => {
      if (k.startsWith("pse-") || k.startsWith("onl-")) {
        deletedParentIds.add(k);
      } else if (k.includes("__")) {
        const suffix = k.slice(k.indexOf("__") + 2).trim();
        if (suffix.startsWith("pse-") || suffix.startsWith("onl-")) {
          deletedParentIds.add(suffix);
        }
      }
    });
    return (entries || []).filter(p => {
      if (!p || !p.id) return false;
      const pid = p.id.trim().toLowerCase();
      return !deletedSet.has(pid) && !deletedParentIds.has(pid);
    });
  }, []);

  // 6 KPI Metric Cards Date-Wise Drill-Down State
  type MetricCardType = "total" | "open" | "entrance" | "followup" | "confirmed" | "notInterested";
  const [selectedMetricCard, setSelectedMetricCard] = useState<MetricCardType | null>(null);
  const [metricDatePreset, setMetricDatePreset] = useState<"all" | "today" | "yesterday" | "last7" | "last30" | "thisMonth">("all");
  const [metricSingleDate, setMetricSingleDate] = useState<string>("");
  const [metricFromDate, setMetricFromDate] = useState<string>("");
  const [metricToDate, setMetricToDate] = useState<string>("");
  const [metricSearchQuery, setMetricSearchQuery] = useState<string>("");
  const [metricClassFilter, setMetricClassFilter] = useState<string>("ALL");
  const [metricAdminCounsellor, setMetricAdminCounsellor] = useState<string>("ALL");
  const [selectedDateChip, setSelectedDateChip] = useState<string | null>(null);

  // Parent Self Registration Kiosk State & Realtime Queue
  const isParentEntriesControlled = Array.isArray(parentSelfEntriesProp) && typeof onParentSelfEntriesChange === "function";
  const isCounsellorAccountsControlled = Array.isArray(counsellorAccounts);
  const [parentSelfEntries, setParentSelfEntries] = useState<ParentSelfEntry[]>(() =>
    (parentSelfEntriesProp && parentSelfEntriesProp.length > 0) ? parentSelfEntriesProp : loadParentSelfEntries()
  );
  const parentSelfEntriesRef = React.useRef<ParentSelfEntry[]>(parentSelfEntries);
  parentSelfEntriesRef.current = parentSelfEntries;

  React.useEffect(() => {
    if (isParentEntriesControlled && isFirebaseConfigured() && (lastCloudSyncAt || (parentSelfEntriesProp && parentSelfEntriesProp.length > 0))) {
      firestoreParentsSyncedRef.current = true;
    }
    if (Array.isArray(parentSelfEntriesProp) && (parentSelfEntriesProp.length > 0 || firestoreParentsSyncedRef.current)) {
      const authoritative = filterNonDeletedParentEntries(deduplicateParentEntries(parentSelfEntriesProp, true));
      parentSelfEntriesRef.current = authoritative;
      saveParentSelfEntries(authoritative);
      setParentSelfEntries(prev => (JSON.stringify(prev) === JSON.stringify(authoritative) ? prev : authoritative));
    }
  }, [parentSelfEntriesProp, isParentEntriesControlled, lastCloudSyncAt, filterNonDeletedParentEntries]);

  // Safe enquiries source: unified deterministic cloud merger + linked sibling audio hydration
  const safeEnquiries = useMemo(() => {
    const combinedList = synthesizeAndMergeEnquiries(
      Array.isArray(enquiries) ? enquiries : [],
      Array.isArray(parentSelfEntries) ? parentSelfEntries : [],
      getDeletedEnquiryIds()
    );

    // Audio map by enquiry number & ID for fast linked sibling resolution
    const audioMap = new Map<string, any>();
    combinedList.forEach(e => {
      if (e.audioRecording && (
        e.audioRecording.audioData || 
        e.audioRecording.storageKey || 
        e.audioRecording.driveFileUrl || 
        e.audioRecording.driveFileId || 
        e.audioRecording.audioUrl || 
        e.audioRecording.fileName || 
        (e.audioRecording.durationSeconds && e.audioRecording.durationSeconds > 0) ||
        e.audioRecording.meetingTextSummary
      )) {
        if (e.enquiryNo) audioMap.set(e.enquiryNo.trim().toLowerCase(), e.audioRecording);
        if (e.id) audioMap.set(e.id.trim().toLowerCase(), e.audioRecording);
      }
    });

    // Ensure linked sibling admissions share the parent meeting audio recording seamlessly
    return combinedList.map(e => {
      const hasDirectAudio = Boolean(
        e.audioRecording && (
          e.audioRecording.audioData || 
          e.audioRecording.storageKey || 
          e.audioRecording.driveFileUrl || 
          e.audioRecording.driveFileId || 
          e.audioRecording.audioUrl || 
          e.audioRecording.fileName || 
          (e.audioRecording.durationSeconds && e.audioRecording.durationSeconds > 0) ||
          e.audioRecording.meetingTextSummary
        )
      );

      if (hasDirectAudio) return e;

      // Check linked sibling enquiry
      const sibKey = (e.siblingEnquiryNo || "").trim().toLowerCase();
      let sharedAudio = sibKey ? audioMap.get(sibKey) : null;

      if (!sharedAudio && (e.isSibling || e.siblingStudentName)) {
        const linkedOther = combinedList.find(o =>
          o !== e && (
            (o.siblingEnquiryNo && o.siblingEnquiryNo.trim().toLowerCase() === (e.enquiryNo || "").trim().toLowerCase()) ||
            (o.contactNo && o.contactNo === e.contactNo && o.fatherName === e.fatherName && o.audioRecording)
          )
        );
        if (linkedOther?.audioRecording) {
          sharedAudio = linkedOther.audioRecording;
        }
      }

      if (sharedAudio) {
        return {
          ...e,
          audioRecording: {
            ...sharedAudio,
            id: `${sharedAudio.id || e.id || e.enquiryNo}-SIB`,
            storageKey: sharedAudio.storageKey || sharedAudio.id,
            enquiryNo: e.enquiryNo || e.id,
            studentName: e.studentName,
            isJointSiblingSession: true,
            jointSiblingNames: sharedAudio.jointSiblingNames || `${sharedAudio.studentName || 'Child 1'} & ${e.studentName}`
          }
        };
      }

      return e;
    });
  }, [enquiries, parentSelfEntries, deletedEnquiryVersion]);


  // Counsellor Accounts State (Loaded from Main App / Storage)
  const [localAccounts, setLocalAccounts] = useState<CounsellorAccount[]>(() => {
    return (counsellorAccounts && counsellorAccounts.length > 0)
      ? mergeWithDefaultCounsellorAccounts(counsellorAccounts)
      : loadCounsellorAccounts();
  });

  React.useEffect(() => {
    if (counsellorAccounts && counsellorAccounts.length > 0) {
      const next = mergeWithDefaultCounsellorAccounts(counsellorAccounts);
      setLocalAccounts(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }
  }, [counsellorAccounts]);

  React.useEffect(() => {
    const updateAccountsIfChanged = (next: CounsellorAccount[]) => {
      setLocalAccounts(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };

    const handleCounsellorSync = (e?: any) => {
      if (e && "key" in e) {
        if (!e.key || (e.key !== "it_command_counsellor_accounts" && e.key !== "sgs_counsellor_accounts")) {
          return;
        }
      }
      if (e?.detail && Array.isArray(e.detail)) {
        updateAccountsIfChanged(mergeWithDefaultCounsellorAccounts(e.detail));
      } else {
        updateAccountsIfChanged(loadCounsellorAccounts());
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof window !== "undefined") {
      window.addEventListener("counsellor_accounts_updated", handleCounsellorSync);
      window.addEventListener("storage", handleCounsellorSync);
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel("birla_accounts_sync");
        channel.onmessage = (event) => {
          if (event.data?.type === "COUNSELLORS_SYNC") {
            if (Array.isArray(event.data.accounts)) {
              updateAccountsIfChanged(mergeWithDefaultCounsellorAccounts(event.data.accounts));
            } else {
              updateAccountsIfChanged(loadCounsellorAccounts());
            }
          }
        };
      }
    }

    // Only attach direct Firestore listener / polling when not already controlled by root App.tsx
    let unsubFirestore: (() => void) | undefined;
    let interval: ReturnType<typeof setInterval> | undefined;
    if (!isCounsellorAccountsControlled) {
      if (isFirebaseConfigured()) {
        try {
          unsubFirestore = syncCollection<CounsellorAccount>(
            "counsellor_accounts",
            (items) => {
              if (Array.isArray(items) && items.length > 0) {
                const merged = mergeWithDefaultCounsellorAccounts(items);
                updateAccountsIfChanged(merged);
                saveCounsellorAccounts(merged);
              }
            },
            []
          );
        } catch (err) {
          console.warn("Counselling portal Firestore accounts sync notice:", err);
        }
      }

      const fetchServer = async () => {
        if (typeof document !== "undefined" && document.hidden) return;
        try {
          const res = await fetch("/api/accounts");
          if (res.ok) {
            const json = await res.json();
            if (json.success && Array.isArray(json.accounts?.counsellors)) {
              const extraDeleted = Array.isArray(json.accounts.deletedCounsellors) ? json.accounts.deletedCounsellors : [];
              const merged = mergeWithDefaultCounsellorAccounts(json.accounts.counsellors, extraDeleted);
              updateAccountsIfChanged(merged);
              saveCounsellorAccounts(merged);
            }
          }
        } catch {}
      };
      fetchServer();
      interval = setInterval(fetchServer, 30000);
    }

    return () => {
      if (interval) clearInterval(interval);
      if (unsubFirestore) unsubFirestore();
      if (channel) channel.close();
      if (typeof window !== "undefined") {
        window.removeEventListener("counsellor_accounts_updated", handleCounsellorSync);
        window.removeEventListener("storage", handleCounsellorSync);
      }
    };
  }, [isCounsellorAccountsControlled]);

  // Active Counsellor resolution with tab-isolated URL param & sessionStorage precedence
  const [selectedCounsellorIdOverride] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("counsellor") || params.get("counsellorId") || sessionStorage.getItem("sgs_counsellor_override_id");
    }
    return null;
  });

  const activeCounsellor: CounsellorAccount | null = useMemo(() => {
    // For logged-in Counsellors: Strictly lock to their own account matching saved session profile ID/username or userEmail
    if (userRole === "Counsellor") {
      try {
        const savedSession = sessionStorage.getItem("sgs_active_counsellor");
        if (savedSession) {
          const parsed = JSON.parse(savedSession);
          const match = localAccounts.find(a =>
            (parsed.id && a.id === parsed.id) ||
            (parsed.username && a.username?.toLowerCase() === parsed.username?.toLowerCase())
          );
          if (match) return match;
          if (parsed && (parsed.id || parsed.username)) return parsed;
        }
      } catch {}
      if (userEmail) {
        const found = localAccounts.find(c => 
          c.email.toLowerCase() === userEmail.toLowerCase() || 
          c.username.toLowerCase() === userEmail.toLowerCase()
        );
        if (found) return found;
      }
      return localAccounts[0] || null;
    }

    // For Management / Super Admin / IT Admin: Allow inspecting specific counsellor via override or URL
    if (selectedCounsellorIdOverride) {
      const match = localAccounts.find(a => 
        a.id.toLowerCase() === selectedCounsellorIdOverride.toLowerCase() || 
        a.username.toLowerCase() === selectedCounsellorIdOverride.toLowerCase() ||
        a.name.toLowerCase().includes(selectedCounsellorIdOverride.toLowerCase())
      );
      if (match) return match;
    }

    try {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const urlCounsellor = params.get("counsellor") || params.get("counsellorId");
        if (urlCounsellor) {
          const match = localAccounts.find(a => 
            a.id.toLowerCase() === urlCounsellor.toLowerCase() || 
            a.username.toLowerCase() === urlCounsellor.toLowerCase() ||
            a.name.toLowerCase().includes(urlCounsellor.toLowerCase())
          );
          if (match) return match;
        }

        const savedSession = sessionStorage.getItem("sgs_active_counsellor");
        if (savedSession) {
          const parsed = JSON.parse(savedSession);
          const match = localAccounts.find(a => a.id === parsed.id || a.username === parsed.username);
          if (match) return match;
          return parsed;
        }
      }
    } catch {}

    if (userEmail) {
      const found = localAccounts.find(c => 
        c.email.toLowerCase() === userEmail.toLowerCase() || 
        c.username.toLowerCase() === userEmail.toLowerCase()
      );
      if (found) return found;
    }

    return localAccounts[0] || null;
  }, [selectedCounsellorIdOverride, userEmail, userRole, localAccounts]);

  // Account modal states
  const [isAppInstallModalOpen, setIsAppInstallModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [accountModalMode, setAccountModalMode] = useState<"create" | "edit">("create");

  // Parent Self Registration Kiosk State & Realtime Queue
  const [isParentKioskModalOpen, setIsParentKioskModalOpen] = useState(false);
  const [parentKioskDefaultMode, setParentKioskDefaultMode] = useState<"register" | "print_qr">("register");
  const [isReceptionQueueModalOpen, setIsReceptionQueueModalOpen] = useState(false);
  const [isTokenListReportModalOpen, setIsTokenListReportModalOpen] = useState(false);
  const [whatsAppModalEnquiry, setWhatsAppModalEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [showClearConfirmModal, setShowClearConfirmModal] = useState<boolean>(false);

  // Joint Sibling Session States
  const [isJointSiblingMode, setIsJointSiblingMode] = useState<boolean>(false);
  const [siblingActiveTab, setSiblingActiveTab] = useState<"child1" | "child2">("child1");
  const [siblingFormData, setSiblingFormData] = useState<CounsellingEnquiry | null>(null);
  const [linkedSiblingTokens, setLinkedSiblingTokens] = useState<ParentSelfEntry[]>([]);
  const [applyFollowUpToSibling, setApplyFollowUpToSibling] = useState<boolean>(true);

  // Reception Lounge Controls: Collapse (Minimize), Hide (Close), and Maximize (Full-height)
  const [isLoungeCollapsed, setIsLoungeCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("counselling_lounge_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [isLoungeHidden, setIsLoungeHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem("counselling_lounge_hidden") === "true";
    } catch {
      return false;
    }
  });
  const [isLoungeMaximized, setIsLoungeMaximized] = useState<boolean>(() => {
    try {
      return localStorage.getItem("counselling_lounge_maximized") === "true";
    } catch {
      return false;
    }
  });

  // Online Leads Pool Controls: Minimize (Collapse), Maximize (Expand Grid), and Dismissed Archive
  const [isOnlinePoolCollapsed, setIsOnlinePoolCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("counselling_online_pool_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [isOnlinePoolMaximized, setIsOnlinePoolMaximized] = useState<boolean>(() => {
    try {
      return localStorage.getItem("counselling_online_pool_maximized") === "true";
    } catch {
      return false;
    }
  });
  const [isDismissedLeadsModalOpen, setIsDismissedLeadsModalOpen] = useState<boolean>(false);
  const [tokenActionModalEntry, setTokenActionModalEntry] = useState<ParentSelfEntry | null>(null);
  const [counsellorDismissVersion, setCounsellorDismissVersion] = useState<number>(0);

  const toggleOnlinePoolCollapsed = () => {
    setIsOnlinePoolCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem("counselling_online_pool_collapsed", String(next));
      } catch {}
      return next;
    });
  };

  const toggleOnlinePoolMaximized = () => {
    setIsOnlinePoolMaximized(prev => {
      const next = !prev;
      try {
        localStorage.setItem("counselling_online_pool_maximized", String(next));
      } catch {}
      return next;
    });
  };

  // Active Draft form state for claimed parent lead recovery
  const [activeDraft, setActiveDraft] = useState<any>(() => {
    try {
      if (typeof window === "undefined") return null;
      const raw = localStorage.getItem("bomis_counsellor_active_draft");
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  });

  const [tokenLockPopup, setTokenLockPopup] = useState<{
    attemptedLabel: string;
    pendingClaim: {
      entry: ParentSelfEntry;
      entries: ParentSelfEntry[];
      tokenLabel: string;
      studentLabel: string;
      formData: CounsellingEnquiry | null;
      siblingFormData: CounsellingEnquiry | null;
      isJointSibling: boolean;
    };
  } | null>(null);

  // Scheduled Follow-Up Reminder Hub States
  const [isFollowUpHubCollapsed, setIsFollowUpHubCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("counsellor_followup_hub_collapsed");
      return saved !== null ? saved === "true" : false;
    } catch {
      return false;
    }
  });
  const [followUpTab, setFollowUpTab] = useState<"today" | "overdue" | "upcoming" | "all" | "entrance">("today");
  const [entranceSubTab, setEntranceSubTab] = useState<"today" | "overdue" | "all">("today");
  const [followUpSearchQuery, setFollowUpSearchQuery] = useState<string>("");
  const [reschedulingEnquiry, setReschedulingEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [rescheduleCustomDate, setRescheduleCustomDate] = useState<string>("");
  const [rescheduleNote, setRescheduleNote] = useState<string>("");
  const [rescheduleAmountPaid, setRescheduleAmountPaid] = useState<string>("");
  const [reschedulePreserveEntranceStatus, setReschedulePreserveEntranceStatus] = useState<boolean>(false);
  const [confirmingEnquiry, setConfirmingEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [confirmRemarks, setConfirmRemarks] = useState<string>("");
  const [confirmAmountPaid, setConfirmAmountPaid] = useState<string>("");
  const [notInterestedEnquiry, setNotInterestedEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [notInterestedReason, setNotInterestedReason] = useState<string>("Opted for another school");
  const [entranceTestConfirmEnquiry, setEntranceTestConfirmEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [notepadEnquiry, setNotepadEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [notepadNewNote, setNotepadNewNote] = useState<string>("");
  const [notepadPinnedRemarks, setNotepadPinnedRemarks] = useState<string>("");
  const [notepadMode, setNotepadMode] = useState<"Phone Call" | "WhatsApp" | "In-Person Visit">("Phone Call");
  const [testResultEnquiry, setTestResultEnquiry] = useState<CounsellingEnquiry | null>(null);
  const [testResultDateYmd, setTestResultDateYmd] = useState<string>("");
  const [testResultFollowUpDateYmd, setTestResultFollowUpDateYmd] = useState<string>("");
  const [testResultMarks, setTestResultMarks] = useState<string>("");
  const [testResultOutcome, setTestResultOutcome] = useState<EntranceTestResult>("Qualified / Passed");
  const [testResultFeedback, setTestResultFeedback] = useState<string>("");
  const [isFollowUpAlertsModalOpen, setIsFollowUpAlertsModalOpen] = useState<boolean>(false);
  const [isFollowUpBannerDismissed, setIsFollowUpBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem("counsellor_followup_alert_dismissed_v1") === "true";
    } catch {
      return false;
    }
  });
  const [browserNotifPermission, setBrowserNotifPermission] = useState<NotificationPermission>(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "default"
  );

  const toggleFollowUpHubCollapsed = () => {
    setIsFollowUpHubCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem("counsellor_followup_hub_collapsed", String(next)); } catch {}
      return next;
    });
  };

  const [isRefreshingDept, setIsRefreshingDept] = useState(false);
  const backfilledParentEntriesRef = React.useRef<Set<string>>(new Set());
  const firestoreParentsSyncedRef = React.useRef<boolean>(false);
  const lastParentSigRef = React.useRef<string>("");
  const lastManualDeptRefreshAtRef = React.useRef<number>(0);
  const isClaimingTokenRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    const resetRefreshCooldown = () => {
      lastManualDeptRefreshAtRef.current = 0;
    };
    window.addEventListener("online", resetRefreshCooldown);
    return () => window.removeEventListener("online", resetRefreshCooldown);
  }, []);

  const notifyParentEntriesChanged = React.useCallback((nextList: ParentSelfEntry[]) => {
    if (!onParentSelfEntriesChange) return;
    const sig = nextList.map(e => `${e.id}:${e.status || "pending"}:${e.claimedBy || ""}`).join("|");
    if (sig !== lastParentSigRef.current) {
      lastParentSigRef.current = sig;
      onParentSelfEntriesChange(nextList);
    }
  }, [onParentSelfEntriesChange]);

  const pushUnsyncedParentEntriesToCloud = React.useCallback((cloudItems: ParentSelfEntry[], localItems: ParentSelfEntry[]) => {
    if (!isFirebaseConfigured() || !Array.isArray(localItems) || localItems.length === 0) return;
    const cloudMap = new Map<string, ParentSelfEntry>();
    (cloudItems || []).forEach(c => {
      if (c && c.id) cloudMap.set(c.id, c);
    });
    const globalDismissedSet = new Set(getDismissedParentEntryIds());

    localItems.forEach(localEntry => {
      if (!localEntry || !localEntry.id || !hasValidParentIdentity(localEntry)) return;
      const effectiveLocal: ParentSelfEntry = globalDismissedSet.has(localEntry.id)
        ? { ...localEntry, status: "dismissed" }
        : localEntry;
      const cloudEntry = cloudMap.get(effectiveLocal.id);
      const localRank = getParentEntryStatusRank(effectiveLocal.status);
      const cloudRank = getParentEntryStatusRank(cloudEntry?.status);

      if ((!cloudEntry && effectiveLocal.status !== "dismissed") || (cloudEntry && localRank > cloudRank)) {
        const sig = `${effectiveLocal.id}:${effectiveLocal.status || "pending"}`;
        if (!backfilledParentEntriesRef.current.has(sig)) {
          backfilledParentEntriesRef.current.add(sig);
          saveDocument("parent_self_entries", effectiveLocal.id, effectiveLocal)
            .then(ok => {
              if (!ok) backfilledParentEntriesRef.current.delete(sig);
            })
            .catch(() => {
              backfilledParentEntriesRef.current.delete(sig);
            });
        }
      }
    });
  }, []);

  const handleRefreshDept = async () => {
    if (isRefreshingDept || isCloudSyncing) return;

    const REFRESH_DEPT_COOLDOWN_MS = 30 * 1000;
    const elapsedSinceLastSuccess = Date.now() - lastManualDeptRefreshAtRef.current;
    if (lastManualDeptRefreshAtRef.current > 0 && elapsedSinceLastSuccess < REFRESH_DEPT_COOLDOWN_MS) {
      const secsAgo = Math.max(1, Math.floor(elapsedSinceLastSuccess / 1000));
      const waitSecs = Math.max(1, Math.ceil((REFRESH_DEPT_COOLDOWN_MS - elapsedSinceLastSuccess) / 1000));
      setDeleteToast(`⚡ Cloud synced ${secsAgo}s ago — live updates arrive automatically! (Wait ${waitSecs}s)`);
      setTimeout(() => {
        setDeleteToast(null);
      }, 2800);
      return;
    }

    setIsRefreshingDept(true);
    let parentsPulled = !isFirebaseConfigured();
    let enquiriesPulled = !onSyncRefresh;

    // Clear any transient backoff when user taps Refresh Dept
    if (isFirebaseConfigured()) {
      clearQuotaExhausted();
    }

    if (onSyncRefresh) {
      // Root performAuthoritativeCloudSync(true) already pulls parent_self_entries + counselling_forms + deleted_counselling_forms + counsellor_accounts in ONE batch (no double read!)
      try {
        const synced = await Promise.resolve(onSyncRefresh());
        enquiriesPulled = synced === true;
        parentsPulled = synced === true;
        if (synced === true) {
          firestoreParentsSyncedRef.current = true;
        }
      } catch {}
    } else if (isFirebaseConfigured()) {
      try {
        const cloudEntries = await fetchCollectionDocs<ParentSelfEntry>("parent_self_entries", true);
        if (Array.isArray(cloudEntries)) {
          parentsPulled = true;
          firestoreParentsSyncedRef.current = true;
          try {
            localStorage.removeItem("sgs_dismissed_parent_entries");
          } catch {}
          pushUnsyncedParentEntriesToCloud(cloudEntries, parentSelfEntries || []);
          const authoritative = filterNonDeletedParentEntries(deduplicateParentEntries(cloudEntries, true));
          saveParentSelfEntries(authoritative);
          setParentSelfEntries(authoritative);
          notifyParentEntriesChanged(authoritative);
        }
      } catch {}
    }

    // Express API fallback (only merges if Firestore snapshot hasn't loaded yet)
    if (!firestoreParentsSyncedRef.current) {
      try {
        const res = await fetch("/api/parent-self-entry");
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.entries) && !firestoreParentsSyncedRef.current) {
            const current = parentSelfEntriesRef.current || [];
            const combined = deduplicateParentEntries([...current, ...json.entries]);
            if (JSON.stringify(current) !== JSON.stringify(combined)) {
              parentSelfEntriesRef.current = combined;
              saveParentSelfEntries(combined);
              setParentSelfEntries(combined);
              notifyParentEntriesChanged(combined);
            }
          }
        }
      } catch {}
    }

    const cloudPullSucceeded = parentsPulled && enquiriesPulled;
    if (cloudPullSucceeded) {
      lastManualDeptRefreshAtRef.current = Date.now();
    }

    const currentViewName = 
      activeView === "audio-desk" ? "Meeting Audios" :
      activeView === "form" ? "Admission Form" :
      activeView === "accounts" ? "Counsellor Accounts" :
      activeView === "print" ? "Print Preview" : "Enquiries Dashboard";

    setDeleteToast(
      cloudPullSucceeded
        ? `🔄 Cloud data synced from BOMISDATABASE! (Stayed on ${currentViewName})`
        : `⚠️ Network slow or offline — could not reach cloud server. Please retry.`
    );

    setTimeout(() => {
      setIsRefreshingDept(false);
    }, 600);
    setTimeout(() => {
      setDeleteToast(null);
    }, 3200);
  };


  const toggleLoungeCollapsed = () => {
    setIsLoungeCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem("counselling_lounge_collapsed", String(next)); } catch {}
      return next;
    });
  };

  const toggleLoungeHidden = (hide?: boolean) => {
    setIsLoungeHidden(prev => {
      const next = typeof hide === "boolean" ? hide : !prev;
      try { localStorage.setItem("counselling_lounge_hidden", String(next)); } catch {}
      return next;
    });
  };

  const toggleLoungeMaximized = () => {
    setIsLoungeMaximized(prev => {
      const next = !prev;
      try { localStorage.setItem("counselling_lounge_maximized", String(next)); } catch {}
      return next;
    });
  };

  // Real-time Firestore sync & server sync for parent self-entries
  React.useEffect(() => {
    let unsubscribeFirestore: (() => void) | undefined;
    const managedByRootCloud = isParentEntriesControlled && isFirebaseConfigured();

    const attachFirestoreListener = () => {
      if (managedByRootCloud || unsubscribeFirestore) return;
      if (isFirebaseConfigured()) {
        try {
          unsubscribeFirestore = syncCollection(
            "parent_self_entries",
            (firestoreEntries: any[], meta?: { fromCache?: boolean }) => {
              if (Array.isArray(firestoreEntries)) {
                if (meta?.fromCache && firestoreParentsSyncedRef.current) {
                  // Already holding server-verified state; never regress to stale cache
                  return;
                }
                if (!meta?.fromCache) {
                  firestoreParentsSyncedRef.current = true;
                  try {
                    localStorage.removeItem("sgs_dismissed_parent_entries");
                  } catch {}
                }

                const currentLocal = parentSelfEntriesRef.current || [];
                if (!meta?.fromCache) {
                  pushUnsyncedParentEntriesToCloud(firestoreEntries, currentLocal);
                }
                const authoritative = filterNonDeletedParentEntries(
                  firestoreEntries.length > 0
                    ? deduplicateParentEntries(firestoreEntries, true)
                    : deduplicateParentEntries(currentLocal, Boolean(firestoreParentsSyncedRef.current))
                );
                if (JSON.stringify(currentLocal) !== JSON.stringify(authoritative)) {
                  parentSelfEntriesRef.current = authoritative;
                  saveParentSelfEntries(authoritative);
                  setParentSelfEntries(authoritative);
                }
              }
            },
            []
          );
        } catch (err) {
          console.warn("Firestore parent_self_entries sync notice:", err);
        }
      }
    };

    const fetchServerEntries = async (includeFirestoreCheck = false) => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (managedByRootCloud && !includeFirestoreCheck) return;

      // 1. Ensure self-healing real-time onSnapshot listener is attached when uncontrolled; only run server query when explicitly requested
      if (isFirebaseConfigured() && !managedByRootCloud) {
        attachFirestoreListener();
        if (includeFirestoreCheck) {
          try {
            const serverEntries = await fetchCollectionDocs<ParentSelfEntry>("parent_self_entries", true);
            if (Array.isArray(serverEntries)) {
              firestoreParentsSyncedRef.current = true;
              const authoritative = filterNonDeletedParentEntries(deduplicateParentEntries(serverEntries, true));
              parentSelfEntriesRef.current = authoritative;
              saveParentSelfEntries(authoritative);
              setParentSelfEntries(prev => (JSON.stringify(prev) === JSON.stringify(authoritative) ? prev : authoritative));
              notifyParentEntriesChanged(authoritative);
            }
          } catch {}
        }
      }

      // 2. Express API fallback (only when Firestore realtime listener hasn't delivered authoritative state yet)
      if (!firestoreParentsSyncedRef.current && !isFirebaseConfigured()) {
        try {
          const res = await fetch("/api/parent-self-entry");
          if (res.ok) {
            const json = await res.json();
            if (json.success && Array.isArray(json.entries) && !firestoreParentsSyncedRef.current) {
              const current = parentSelfEntriesRef.current || [];
              const combined = deduplicateParentEntries([...current, ...json.entries]);
              if (JSON.stringify(current) !== JSON.stringify(combined)) {
                parentSelfEntriesRef.current = combined;
                saveParentSelfEntries(combined);
                setParentSelfEntries(combined);
                notifyParentEntriesChanged(combined);
              }
            }
          }
        } catch {}
      }
    };

    let interval: ReturnType<typeof setInterval> | undefined;
    if (!managedByRootCloud) {
      attachFirestoreListener();
      if (!isFirebaseConfigured()) {
        fetchServerEntries(false);
        interval = setInterval(() => fetchServerEntries(false), 10000);
      }
    }

    const handleRealtimeEntry = (evt?: any) => {
      const incoming = evt?.detail || evt?.entry;
      if (firestoreParentsSyncedRef.current) {
        if (incoming && incoming.id) {
          const current = parentSelfEntriesRef.current || [];
          const combined = deduplicateParentEntries([incoming, ...current], true);
          if (JSON.stringify(current) !== JSON.stringify(combined)) {
            parentSelfEntriesRef.current = combined;
            saveParentSelfEntries(combined);
            setParentSelfEntries(combined);
            notifyParentEntriesChanged(combined);
          }
        }
        return;
      }

      const localStored = loadParentSelfEntries();
      if (incoming || localStored.length > 0) {
        const current = parentSelfEntriesRef.current || [];
        const pool = [...current, ...localStored];
        if (incoming && incoming.id) pool.unshift(incoming);
        const combined = deduplicateParentEntries(pool);
        if (JSON.stringify(current) !== JSON.stringify(combined)) {
          parentSelfEntriesRef.current = combined;
          saveParentSelfEntries(combined);
          setParentSelfEntries(combined);
          notifyParentEntriesChanged(combined);
        }
      }
    };

    const handleStorageSync = (evt: StorageEvent) => {
      if (firestoreParentsSyncedRef.current) return;
      if (evt.key !== "sgs_parent_self_entries") return;
      const localStored = loadParentSelfEntries();
      if (localStored.length > 0) {
        const current = parentSelfEntriesRef.current || [];
        const combined = deduplicateParentEntries([...current, ...localStored]);
        if (JSON.stringify(current) !== JSON.stringify(combined)) {
          parentSelfEntriesRef.current = combined;
          setParentSelfEntries(combined);
          notifyParentEntriesChanged(combined);
        }
      }
    };

    const handleQuotaCleared = () => {
      if (!managedByRootCloud) {
        attachFirestoreListener();
        fetchServerEntries(false);
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden && !managedByRootCloud) {
        fetchServerEntries(false);
      }
    };

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel("bomis_parent_queue_channel");
        bc.onmessage = (msg) => {
          if (msg?.data?.type === "parent_self_entry_added") {
            handleRealtimeEntry(msg.data);
          }
        };
      } catch {}
    }

    window.addEventListener("parent_self_entry_added", handleRealtimeEntry);
    window.addEventListener("storage", handleStorageSync);
    window.addEventListener("firestore-quota-cleared", handleQuotaCleared);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (interval) clearInterval(interval);
      if (unsubscribeFirestore) unsubscribeFirestore();
      if (bc) bc.close();
      window.removeEventListener("parent_self_entry_added", handleRealtimeEntry);
      window.removeEventListener("storage", handleStorageSync);
      window.removeEventListener("firestore-quota-cleared", handleQuotaCleared);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isParentEntriesControlled, filterNonDeletedParentEntries, notifyParentEntriesChanged, pushUnsyncedParentEntriesToCloud]);

  const isSkippedForCounsellor = (e: ParentSelfEntry, counsellorId?: string): boolean => {
    if (!e || !counsellorId) return false;
    const targetLower = counsellorId.trim().toLowerCase();
    return Array.isArray(e.skippedByCounsellorIds) && e.skippedByCounsellorIds.some(
      (id) => String(id || "").trim().toLowerCase() === targetLower
    );
  };

  // 1. Reception Walk-in Queue (Strictly In-Person Visits with Daily Tokens)
  const pendingParentEntries = useMemo(() => {
    const counsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR";
    const useLocalDismissFallback = !firestoreParentsSyncedRef.current;
    const dismissedSet = useLocalDismissFallback ? new Set(getDismissedParentEntryIds(counsellorId)) : new Set<string>();
    return (parentSelfEntries || [])
      .filter(e => hasValidParentIdentity(e) && (!e.status || e.status === "pending") && e.enquiryType !== "online" && !dismissedSet.has(e.id) && !isSkippedForCounsellor(e, counsellorId))
      .sort((a, b) => {
        const aDate = a.dateKey || a.entryDate || (a.formattedDate ? a.formattedDate.split(" ")[0] : "");
        const bDate = b.dateKey || b.entryDate || (b.formattedDate ? b.formattedDate.split(" ")[0] : "");
        if (aDate === bDate && a.dailyTokenNo && b.dailyTokenNo) {
          return a.dailyTokenNo - b.dailyTokenNo;
        }
        return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime();
      });
  }, [parentSelfEntries, activeCounsellor, counsellorDismissVersion]);

  // 2. Online Leads Pool (Remote / Website / WhatsApp QR Enquiries with ONL-YYYY-XX numbers)
  const pendingOnlineEntries = useMemo(() => {
    const counsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR";
    const useLocalDismissFallback = !firestoreParentsSyncedRef.current;
    const dismissedSet = useLocalDismissFallback ? new Set(getDismissedParentEntryIds(counsellorId)) : new Set<string>();
    return (parentSelfEntries || [])
      .filter(e => hasValidParentIdentity(e) && e.status === "pending" && e.enquiryType === "online" && !dismissedSet.has(e.id) && !isSkippedForCounsellor(e, counsellorId))
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  }, [parentSelfEntries, activeCounsellor, counsellorDismissVersion]);

  // 3. Dismissed Leads & Tokens Archive (100% Cloud-Authoritative via Firestore when synced, with offline local archive fallback)
  const dismissedParentEntries = useMemo(() => {
    const counsellorId = activeCounsellor ? activeCounsellor.id : undefined;
    const counsellorIdLower = (counsellorId || "").trim().toLowerCase();
    const useLocalDismissFallback = !firestoreParentsSyncedRef.current;
    const dismissedIds = useLocalDismissFallback ? new Set(getDismissedParentEntryIds(counsellorId)) : new Set<string>();
    const map = new Map<string, ParentSelfEntry>();

    // Only consult disk archive if Firestore hasn't synced yet (prevents stale per-laptop Dismissed (7) divergence)
    if (useLocalDismissFallback) {
      const globalDismissedIds = new Set(getDismissedParentEntryIds());
      const archivedFromDisk = loadDismissedParentEntries();
      archivedFromDisk.forEach(e => {
        if (!e || !e.id) return;
        const isGlobalDismiss = e.status === "dismissed" || globalDismissedIds.has(e.id);
        const isOwnSkip = !counsellorIdLower || dismissedIds.has(e.id) || isSkippedForCounsellor(e, counsellorId) || (e.dismissedById || "").trim().toLowerCase() === counsellorIdLower;
        if (isGlobalDismiss || isOwnSkip) {
          map.set(e.id, { ...e, status: "dismissed" });
        }
      });
    }

    // Seed authoritatively from Firestore-synced parentSelfEntries
    (parentSelfEntries || []).forEach(e => {
      if (e && e.id && (e.status === "dismissed" || dismissedIds.has(e.id) || isSkippedForCounsellor(e, counsellorId))) {
        map.set(e.id, { ...e, status: "dismissed" });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const timeA = a.dismissedAt ? new Date(a.dismissedAt).getTime() : new Date(a.submittedAt).getTime();
      const timeB = b.dismissedAt ? new Date(b.dismissedAt).getTime() : new Date(b.submittedAt).getTime();
      return timeB - timeA;
    });
  }, [parentSelfEntries, activeCounsellor, counsellorDismissVersion]);

  // Automatic Sibling Family Detection in Reception Lounge
  const pendingSiblingGroups = useMemo(() => {
    const phoneMap = new Map<string, ParentSelfEntry[]>();
    const processedIds = new Set<string>();

    for (const entry of pendingParentEntries) {
      const cleanPhone = (entry.contactNo || "").replace(/\D/g, "");
      if (cleanPhone.length >= 10) {
        if (!phoneMap.has(cleanPhone)) phoneMap.set(cleanPhone, []);
        phoneMap.get(cleanPhone)!.push(entry);
      }
    }

    const siblingGroups: { phone: string; entries: ParentSelfEntry[] }[] = [];
    const soloEntries: ParentSelfEntry[] = [];

    for (const entry of pendingParentEntries) {
      if (processedIds.has(entry.id)) continue;
      const cleanPhone = (entry.contactNo || "").replace(/\D/g, "");
      const group = (cleanPhone.length >= 10 && phoneMap.get(cleanPhone)) || [];
      if (group.length > 1) {
        siblingGroups.push({ phone: cleanPhone, entries: group });
        group.forEach(g => processedIds.add(g.id));
      } else {
        soloEntries.push(entry);
        processedIds.add(entry.id);
      }
    }

    return { siblingGroups, soloEntries };
  }, [pendingParentEntries]);

  const isEntryToday = (e: ParentSelfEntry) => {
    const now = new Date();
    const toLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const todayDMY = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
    const todayYMD = toLocal(now);
    const eDate = e.dateKey || e.entryDate || (e.formattedDate ? e.formattedDate.split(" ")[0] : "");
    if (eDate === todayYMD || eDate === todayDMY) return true;
    if (e.claimedAt) {
      const cParsed = new Date(e.claimedAt);
      if (!isNaN(cParsed.getTime()) && toLocal(cParsed) === todayYMD) return true;
    }
    const time = new Date(e.claimedAt || e.submittedAt).getTime();
    if (!isNaN(time) && now.getTime() - time < 24 * 60 * 60 * 1000) {
      return true;
    }
    return false;
  };

  const claimedParentEntries = useMemo(() => {
    return (parentSelfEntries || []).filter(e => {
      if (!hasValidParentIdentity(e) || e.status !== "claimed") return false;
      if (userRole === "Counsellor" && activeCounsellor) {
        const normC = (e.claimedBy || "").trim().toLowerCase().replace("-0", "-");
        const normA = (activeCounsellor.id || "").trim().toLowerCase().replace("-0", "-");
        const matchId = Boolean(
          e.claimedBy && activeCounsellor.id && 
          (e.claimedBy.trim().toLowerCase() === activeCounsellor.id.trim().toLowerCase() || normC === normA)
        );
        const cName = (e.claimedByName || "").trim().toLowerCase();
        const aName = (activeCounsellor.name || "").trim().toLowerCase();
        const uName = (activeCounsellor.username || "").trim().toLowerCase();
        const matchName = Boolean(
          cName.length > 0 && aName.length > 0 && 
          (cName === aName || cName.includes(aName) || aName.includes(cName))
        );
        const matchUser = Boolean(
          uName.length > 0 && (cName === uName || cName.includes(uName))
        );
        return matchId || matchName || matchUser;
      }
      return true;
    });
  }, [parentSelfEntries, userRole, activeCounsellor]);

  const todayClaimedParentEntries = useMemo(() => {
    return claimedParentEntries.filter(isEntryToday);
  }, [claimedParentEntries]);

  const normClaimCounsellorKey = (val?: string | null) =>
    (val || "").trim().toLowerCase().replace(/-0+/g, "-");

  const currentCounsellorClaimId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR-01";

  // Tracks if the current counsellor has a claimed token that has not been saved/completed yet
  const pendingUnsavedClaim = useMemo(() => {
    const myKey = normClaimCounsellorKey(currentCounsellorClaimId);

    // 1. Check activeDraft owned by current counsellor
    if (activeDraft && activeDraft.formData) {
      const draftOwnerKey = normClaimCounsellorKey(activeDraft.counsellorId || activeDraft.formData.counsellorId);
      const belongsToMe = !draftOwnerKey || draftOwnerKey === myKey;
      const draftEntry: ParentSelfEntry | undefined = activeDraft.entry;

      if (belongsToMe && draftEntry && draftEntry.id && hasValidParentIdentity(draftEntry)) {
        const liveMatch = parentSelfEntries.find(e => e.id === draftEntry.id);
        const isStillClaimed = !liveMatch || liveMatch.status === "claimed";
        if (isStillClaimed) {
          const allEntries: ParentSelfEntry[] = Array.isArray(activeDraft.entries) && activeDraft.entries.length > 0
            ? activeDraft.entries.map((ae: ParentSelfEntry) => parentSelfEntries.find(e => e.id === ae.id) || ae)
            : [liveMatch || draftEntry];
          const tokenLabel = draftEntry.enquiryType === "online"
            ? `#${draftEntry.onlineRefNo || draftEntry.id}`
            : `Token #${draftEntry.dailyTokenNo || 1}`;
          const studentLabel = activeDraft.siblingFormData?.studentName
            ? `${activeDraft.formData.studentName} & ${activeDraft.siblingFormData.studentName}`
            : (activeDraft.formData.studentName || draftEntry.studentName);
          return {
            entry: liveMatch || draftEntry,
            entries: allEntries,
            tokenLabel,
            studentLabel,
            formData: activeDraft.formData as CounsellingEnquiry,
            siblingFormData: (activeDraft.siblingFormData || null) as CounsellingEnquiry | null,
            isJointSibling: Boolean(activeDraft.isJointSibling && activeDraft.siblingFormData)
          };
        }
      }
    }

    // 2. Fallback: Check today's cloud/server-synced entries currently marked as "claimed" by this counsellor
    const liveClaimedToday = (parentSelfEntries || []).find(e => {
      if (!hasValidParentIdentity(e) || e.status !== "claimed") return false;
      if (!isEntryToday(e)) return false;
      const ownerKey = normClaimCounsellorKey(e.claimedBy);
      return Boolean(ownerKey && ownerKey === myKey);
    });

    if (liveClaimedToday) {
      const matchingDraftRow = safeEnquiries.find(enq =>
        enq.sourceParentEntryId === liveClaimedToday.id ||
        (liveClaimedToday.dailyTokenNo && enq.walkInTokenNo === liveClaimedToday.dailyTokenNo && isSameStudentRecord(enq, liveClaimedToday as any))
      );
      const tokenLabel = liveClaimedToday.enquiryType === "online"
        ? `#${liveClaimedToday.onlineRefNo || liveClaimedToday.id}`
        : `Token #${liveClaimedToday.dailyTokenNo || 1}`;
      return {
        entry: liveClaimedToday,
        entries: [liveClaimedToday],
        tokenLabel,
        studentLabel: liveClaimedToday.studentName,
        formData: matchingDraftRow || null,
        siblingFormData: null,
        isJointSibling: false
      };
    }

    return null;
  }, [activeDraft, parentSelfEntries, safeEnquiries, currentCounsellorClaimId]);

  const lockedByPendingClaimProp = useMemo(() => (
    pendingUnsavedClaim ? {
      tokenLabel: pendingUnsavedClaim.tokenLabel,
      studentName: pendingUnsavedClaim.studentLabel,
      entryIds: pendingUnsavedClaim.entries.map(e => e.id)
    } : null
  ), [pendingUnsavedClaim]);

  const handleReleasePendingClaimedToken = async (
    targetClaim?: NonNullable<typeof pendingUnsavedClaim> | null
  ) => {
    const claimToRelease = targetClaim || pendingUnsavedClaim;
    const defaultCounsellor = activeCounsellor || localAccounts[0];
    if (defaultCounsellor?.id) {
      releaseDraftReservation(defaultCounsellor.id);
    }

    if (claimToRelease?.formData?.enquiryNo) {
      try {
        fetch("/api/counselling/release-reservation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enquiryNo: claimToRelease.formData.enquiryNo, counsellorId: defaultCounsellor?.id })
        }).catch(() => {});
      } catch {}
    }
    if (claimToRelease?.siblingFormData?.enquiryNo) {
      try {
        fetch("/api/counselling/release-reservation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enquiryNo: claimToRelease.siblingFormData.enquiryNo })
        }).catch(() => {});
      } catch {}
    }

    // Remove auto-created unsubmitted draft row ONLY if it has no audio or counselling notes yet
    const draftEnqId = claimToRelease?.formData?.id;
    if (draftEnqId) {
      const existingRow = safeEnquiries.find(e => e.id === draftEnqId);
      if (
        existingRow &&
        !existingRow.audioRecording &&
        !(existingRow.pointsDiscussed || "").trim() &&
        !(existingRow.counsellorObservations || "").trim()
      ) {
        onDeleteEnquiry(existingRow.id);
      }
    }
    const sibDraftEnqId = claimToRelease?.siblingFormData?.id;
    if (sibDraftEnqId) {
      const existingSibRow = safeEnquiries.find(e => e.id === sibDraftEnqId);
      if (
        existingSibRow &&
        !existingSibRow.audioRecording &&
        !(existingSibRow.pointsDiscussed || "").trim() &&
        !(existingSibRow.counsellorObservations || "").trim()
      ) {
        onDeleteEnquiry(existingSibRow.id);
      }
    }

    const releaseIds = new Set<string>(
      (claimToRelease?.entries || []).map(e => e.id).filter(Boolean)
    );

    if (releaseIds.size > 0) {
      const updatedEntries = parentSelfEntries.map(e => {
        if (!releaseIds.has(e.id)) return e;
        const next: ParentSelfEntry = {
          ...e,
          status: "pending"
        };
        delete next.claimedBy;
        delete next.claimedByName;
        delete next.claimedAt;
        return next;
      });
      setParentSelfEntries(updatedEntries);
      saveParentSelfEntries(updatedEntries);
      notifyParentEntriesChanged(updatedEntries);

      for (const relId of releaseIds) {
        try {
          if (isFirebaseConfigured()) {
            await updateDocumentIfExists("parent_self_entries", relId, {
              status: "pending",
              claimedBy: null,
              claimedByName: null,
              claimedAt: null
            });
          }
        } catch {}
        try {
          await fetch("/api/parent-self-entry/restore", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: relId })
          });
        } catch {}
      }
    }

    try { localStorage.removeItem("bomis_counsellor_active_draft"); } catch {}
    setActiveDraft(null);
    setLinkedSiblingTokens([]);
    setIsJointSiblingMode(false);
    setSiblingFormData(null);
    setTokenLockPopup(null);
    setDeleteToast(`🔓 ${claimToRelease?.tokenLabel || "Token"} released back to queue. You can claim another token now.`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleAddParentSelfEntry = (entry: ParentSelfEntry) => {
    const updated = [entry, ...parentSelfEntries.filter(e => e.id !== entry.id)];
    setParentSelfEntries(updated);
    saveParentSelfEntries(updated);
    notifyParentEntriesChanged(updated);
    fetch("/api/parent-self-entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry)
    }).catch(() => {});
  };

  // 1. Skip for My Profile (Keeps token active & waiting for other counsellors, synced across all devices for THIS counsellor)
  const handleSkipForMyProfile = async (entryId: string) => {
    const counsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR";
    const counsellorName = activeCounsellor ? activeCounsellor.name : "Admissions Desk";
    
    // Save locally and also persist per-counsellor skip list to Firestore so other laptops hide it for this account
    recordDismissedParentEntryId(entryId, counsellorId);

    const nowStr = new Date().toISOString();
    const target = parentSelfEntries.find(e => e.id === entryId);
    const existingSkips = Array.isArray(target?.skippedByCounsellorIds) ? target!.skippedByCounsellorIds : [];
    const nextSkipped = Array.from(
      new Set([
        ...existingSkips.filter((id) => String(id || "").trim().toLowerCase() !== counsellorId.trim().toLowerCase()),
        counsellorId
      ])
    );

    if (target) {
      const skippedItem: ParentSelfEntry = {
        ...target,
        dismissedBy: counsellorName,
        dismissedById: counsellorId,
        dismissedAt: nowStr,
        dismissedReason: `Skipped by ${counsellorName} (Still waiting for other counsellors)`,
        skippedByCounsellorIds: nextSkipped
      };
      saveDismissedParentEntry(skippedItem);

      const updated = parentSelfEntries.map(e =>
        e.id === entryId ? { ...e, skippedByCounsellorIds: nextSkipped } : e
      );
      setParentSelfEntries(updated);
      saveParentSelfEntries(updated);
      notifyParentEntriesChanged(updated);
    }

    // Force queue refresh for this counsellor
    setCounsellorDismissVersion(v => v + 1);

    try {
      if (isFirebaseConfigured()) {
        await updateDocumentIfExists("parent_self_entries", entryId, {
          skippedByCounsellorIds: nextSkipped
        });
      }
    } catch {}

    setDeleteToast(`✓ Token #${target?.dailyTokenNo || ""} hidden from your profile across all devices. Still ACTIVE for other counsellors.`);
    setTimeout(() => setDeleteToast(null), 4000);
  };

  // 2. Global Dismiss (Parent left campus without meeting or lead cancelled)
  const handleGlobalDismissParentEntry = async (entryId: string, reason = "Parent left campus without meeting") => {
    const counsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR";
    const counsellorName = activeCounsellor ? activeCounsellor.name : "Admissions Desk";
    
    // Record globally and for this counsellor
    recordDismissedParentEntryId(entryId);
    recordDismissedParentEntryId(entryId, counsellorId);

    const nowStr = new Date().toISOString();
    const target = parentSelfEntries.find(e => e.id === entryId);
    const dismissedItem = target ? {
      ...target,
      status: "dismissed" as const,
      dismissedBy: counsellorName,
      dismissedById: counsellorId,
      dismissedAt: nowStr,
      dismissedReason: reason
    } : {
      id: entryId,
      status: "dismissed" as const,
      dismissedBy: counsellorName,
      dismissedById: counsellorId,
      dismissedAt: nowStr,
      dismissedReason: reason
    };

    saveDismissedParentEntry(dismissedItem);

    // 1. Update React state & LocalStorage marking status as dismissed globally
    const updated = parentSelfEntries.map(e => e.id === entryId ? {
      ...e,
      status: "dismissed" as const,
      dismissedBy: counsellorName,
      dismissedById: counsellorId,
      dismissedAt: nowStr,
      dismissedReason: reason
    } : e);
    setParentSelfEntries(updated);
    saveParentSelfEntries(updated);
    notifyParentEntriesChanged(updated);
    setCounsellorDismissVersion(v => v + 1);

    // 2. Update Firestore with status: "dismissed"
    try {
      if (isFirebaseConfigured()) {
        await updateDocumentIfExists("parent_self_entries", entryId, {
          status: "dismissed",
          dismissedBy: counsellorName,
          dismissedById: counsellorId,
          dismissedAt: nowStr,
          dismissedReason: reason
        });
      }
    } catch {}

    // 3. Post to Server to preserve in data/parent_self_entries.json
    try {
      await fetch("/api/parent-self-entry/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: entryId,
          counsellorId,
          counsellorName,
          reason
        })
      });
    } catch {}

    setDeleteToast("✓ Token cancelled and archived globally for all portals.");
    setTimeout(() => setDeleteToast(null), 3500);
  };

  // Main entry point for dismiss: opens modal to clarify whether to skip for self or cancel globally
  const handleDismissParentEntry = (entryId: string) => {
    const target = parentSelfEntries.find(e => e.id === entryId);
    if (target) {
      setTokenActionModalEntry(target);
    } else {
      handleSkipForMyProfile(entryId);
    }
  };

  const handleRestoreDismissedEntry = async (entry: ParentSelfEntry) => {
    // Guard: Prevent restoring if already claimed by another counsellor
    const liveMatch = parentSelfEntries.find(e => e.id === entry.id);
    const isAlreadyClaimed = Boolean(
      (liveMatch && (liveMatch.status === "claimed" || liveMatch.claimedBy || liveMatch.claimedByName)) ||
      entry.status === "claimed" ||
      entry.claimedBy ||
      entry.claimedByName
    );
    const currentCounsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR-01";
    if (isAlreadyClaimed && liveMatch && liveMatch.claimedBy && liveMatch.claimedBy !== currentCounsellorId) {
      alert(`⚠️ Cannot restore Token #${entry.dailyTokenNo || entry.id}: It has already been claimed by ${liveMatch.claimedByName || liveMatch.claimedBy} and is currently in active counselling!`);
      return;
    }

    const counsellorId = activeCounsellor ? activeCounsellor.id : undefined;
    unrecordDismissedParentEntryId(entry.id, counsellorId);
    removeDismissedParentEntryFromArchive(entry.id);

    const existingEntry = parentSelfEntries.find(e => e.id === entry.id) || entry;
    const counsellorIdLower = (counsellorId || "").trim().toLowerCase();
    const nextSkipped = Array.isArray(existingEntry.skippedByCounsellorIds)
      ? existingEntry.skippedByCounsellorIds.filter(
          (id) => String(id || "").trim().toLowerCase() !== counsellorIdLower
        )
      : [];

    const updated = parentSelfEntries.map(e => e.id === entry.id ? {
      ...e,
      status: "pending" as const,
      dismissedBy: undefined,
      dismissedById: undefined,
      dismissedAt: undefined,
      dismissedReason: undefined,
      skippedByCounsellorIds: nextSkipped
    } : e);
    setParentSelfEntries(updated);
    saveParentSelfEntries(updated);
    notifyParentEntriesChanged(updated);
    setCounsellorDismissVersion(v => v + 1);

    try {
      if (isFirebaseConfigured()) {
        await updateDocumentIfExists("parent_self_entries", entry.id, {
          status: "pending",
          dismissedBy: null,
          dismissedById: null,
          dismissedAt: null,
          dismissedReason: null,
          skippedByCounsellorIds: nextSkipped
        });
      }
    } catch {}

    try {
      await fetch("/api/parent-self-entry/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id })
      });
    } catch {}

    setDeleteToast(`✓ Restored ${entry.studentName} back to active pool!`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handlePermanentDeleteEntry = async (entryId: string) => {
    const counsellorId = activeCounsellor ? activeCounsellor.id : undefined;
    recordDismissedParentEntryId(entryId, counsellorId);
    removeDismissedParentEntryFromArchive(entryId);

    const updated = parentSelfEntries.filter(e => e.id !== entryId);
    setParentSelfEntries(updated);
    saveParentSelfEntries(updated);
    notifyParentEntriesChanged(updated);

    try {
      if (isFirebaseConfigured()) {
        await deleteDocument("parent_self_entries", entryId);
      }
    } catch {}

    try {
      await fetch(`/api/parent-self-entry/${entryId}`, { method: "DELETE" });
    } catch {}

    setDeleteToast("✓ Lead permanently deleted from database.");
    setTimeout(() => setDeleteToast(null), 3000);
  };

  const handleClearAllClaimed = async () => {
    if (claimedParentEntries.length === 0) return;
    const count = claimedParentEntries.length;
    const ids = claimedParentEntries.map(e => e.id);
    const counsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR";
    const counsellorName = activeCounsellor ? activeCounsellor.name : "Admissions Desk";

    // 1. Delete all claimed entries from Firestore and record dismissal
    ids.forEach(id => {
      recordDismissedParentEntryId(id, counsellorId);
      deleteDocument("parent_self_entries", id).catch(() => {});
    });

    // 2. Sync to Express server so they don't resurface
    fetch("/api/parent-self-entry/clear-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, counsellorId, counsellorName })
    }).catch(() => {});

    // 3. Clear from React state & LocalStorage
    const claimedIdSet = new Set(ids);
    const updated = parentSelfEntries.filter(e => !claimedIdSet.has(e.id));
    setParentSelfEntries(updated);
    saveParentSelfEntries(updated);
    notifyParentEntriesChanged(updated);

    setDeleteToast(`🧹 Successfully deleted ${count} claimed test token(s).`);
    setTimeout(() => setDeleteToast(null), 4000);
  };

  const handleClearAllPending = async () => {
    if (pendingParentEntries.length === 0) return;
    const count = pendingParentEntries.length;
    const pendingIds = pendingParentEntries.map(e => e.id);
    const counsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR";
    const counsellorName = activeCounsellor ? activeCounsellor.name : "Admissions Desk";

    // 1. Record all dismissed IDs and update Firestore
    pendingIds.forEach(id => {
      recordDismissedParentEntryId(id, counsellorId);
      deleteDocument("parent_self_entries", id).catch(() => {});
    });

    // 2. Sync to Express server so cleared cards don't come back on next server poll
    fetch("/api/parent-self-entry/clear-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: pendingIds, counsellorId, counsellorName })
    }).catch(() => {});

    // 3. Clear from React state for this counsellor's workspace
    const pendingIdSet = new Set(pendingIds);
    const updated = parentSelfEntries.filter(e => !pendingIdSet.has(e.id));
    setParentSelfEntries(updated);
    saveParentSelfEntries(updated);
    notifyParentEntriesChanged(updated);

    setDeleteToast(`🧹 Cleared ${count} waiting parent card(s) from your workspace desk.`);
    setTimeout(() => setDeleteToast(null), 4000);
  };

  const handleClaimAndAutoFill = async (entry: ParentSelfEntry) => {
    if (isClaimingTokenRef.current) return;
    if (!hasValidParentIdentity(entry)) {
      alert("⚠️ This token card has incomplete parent/student details and cannot be claimed.");
      return;
    }
    const currentCounsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR-01";
    const currentCounsellorName = activeCounsellor ? activeCounsellor.name : "Admissions Counsellor";
    const normCurrentCid = normClaimCounsellorKey(currentCounsellorId);

    // Guard 1: Prevent claiming if another counsellor has already claimed this token
    const liveCheck = parentSelfEntries.find(e => e.id === entry.id);
    if (
      liveCheck &&
      (liveCheck.status === "claimed" || liveCheck.status === "completed") &&
      liveCheck.claimedBy &&
      normClaimCounsellorKey(liveCheck.claimedBy) !== normCurrentCid
    ) {
      alert(`⚠️ Token #${entry.dailyTokenNo || entry.id} has already been claimed by ${liveCheck.claimedByName || liveCheck.claimedBy}! Two counsellors cannot claim the same parent token simultaneously.`);
      return;
    }

    // Guard 2: Lock remaining tokens until this counsellor saves or releases their active claimed token
    const isReopeningSameClaim = Boolean(
      pendingUnsavedClaim &&
      pendingUnsavedClaim.entries.some(pe => pe.id === entry.id)
    );
    if (pendingUnsavedClaim && !isReopeningSameClaim) {
      const attemptedLabel = entry.enquiryType === "online"
        ? `#${entry.onlineRefNo || entry.id}`
        : `Token #${entry.dailyTokenNo || 1}`;
      setTokenLockPopup({
        attemptedLabel,
        pendingClaim: pendingUnsavedClaim
      });
      return;
    }

    isClaimingTokenRef.current = true;
    try {
    const claimIso = new Date().toISOString();

    // Update Firestore atomically first so two counsellors never claim the same token simultaneously
    if (isFirebaseConfigured()) {
      const claimRes = await claimParentEntryInFirestore(
        entry.id,
        entry,
        currentCounsellorId,
        currentCounsellorName,
        claimIso
      );
      if (claimRes.conflictBy) {
        const conflicted = parentSelfEntries.map(e => e.id === entry.id ? {
          ...e,
          status: "claimed" as const,
          claimedByName: claimRes.conflictBy
        } : e);
        setParentSelfEntries(conflicted);
        saveParentSelfEntries(conflicted);
        alert(`⚠️ Token #${entry.dailyTokenNo || entry.id} was just claimed by ${claimRes.conflictBy}!`);
        return;
      }
      if (!claimRes.ok) {
        setTimeout(() => {
          claimParentEntryInFirestore(entry.id, entry, currentCounsellorId, currentCounsellorName, claimIso).catch(() => {});
        }, 1500);
      }
    }

    // Mark claimed in local state
    const updatedEntries = parentSelfEntries.map(e => e.id === entry.id ? {
      ...e,
      status: "claimed" as const,
      claimedBy: currentCounsellorId,
      claimedByName: currentCounsellorName,
      claimedAt: claimIso
    } : e);

    setParentSelfEntries(updatedEntries);
    saveParentSelfEntries(updatedEntries);
    notifyParentEntriesChanged(updatedEntries);

    try {
      await Promise.race([
        fetch("/api/parent-self-entry/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: entry.id,
            counsellorId: currentCounsellorId,
            counsellorName: currentCounsellorName
          })
        }),
        new Promise<null>((r) => setTimeout(() => r(null), 2000))
      ]);
    } catch {}

    // If this exact entry already has an active/saved draft or existing enquiry row, restore it without creating duplicates
    let existingSavedDraft: any = null;
    try {
      const myCid = normClaimCounsellorKey(activeCounsellor?.id);
      if (
        activeDraft &&
        (!activeDraft.counsellorId || !myCid || normClaimCounsellorKey(activeDraft.counsellorId) === myCid) &&
        (activeDraft?.entry?.id === entry.id || activeDraft?.formData?.sourceParentEntryId === entry.id)
      ) {
        existingSavedDraft = activeDraft;
      } else {
        const rawDraft = localStorage.getItem("bomis_counsellor_active_draft");
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft);
          if (
            (!parsed?.counsellorId || !myCid || normClaimCounsellorKey(parsed.counsellorId) === myCid) &&
            (parsed?.entry?.id === entry.id || parsed?.formData?.sourceParentEntryId === entry.id)
          ) {
            existingSavedDraft = parsed;
          }
        }
      }
    } catch {}

    if (existingSavedDraft?.formData) {
      setFormData(existingSavedDraft.formData);
      unmarkDeletedEnquiryId(existingSavedDraft.formData.id, existingSavedDraft.formData.enquiryNo);
      onSaveEnquiry(existingSavedDraft.formData);

      if (existingSavedDraft.siblingFormData) {
        setSiblingFormData(existingSavedDraft.siblingFormData);
        setIsJointSiblingMode(true);
        unmarkDeletedEnquiryId(existingSavedDraft.siblingFormData.id, existingSavedDraft.siblingFormData.enquiryNo);
        onSaveEnquiry(existingSavedDraft.siblingFormData);
        if (existingSavedDraft.entry) setLinkedSiblingTokens([existingSavedDraft.entry]);
      } else {
        setSiblingFormData(null);
        setIsJointSiblingMode(false);
      }
      setActiveDraft(existingSavedDraft);
      setSelectedEnquiry(null);
      setActiveView("form");
      setDeleteToast(`✓ Resumed draft for ${entry.studentName} with preserved audio recording & notes.`);
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }

    // Reopen existing enquiry row if this token was already claimed earlier in this session/cloud
    const existingEnquiryForToken = safeEnquiries.find(
      enq => enq.sourceParentEntryId === entry.id && !String(enq.id || "").startsWith("__pse-")
    );
    if (existingEnquiryForToken) {
      setFormData(existingEnquiryForToken);
      setSiblingFormData(null);
      setIsJointSiblingMode(false);
      setLinkedSiblingTokens([]);
      const resumedDraftObj = {
        counsellorId: currentCounsellorId,
        formData: existingEnquiryForToken,
        entry,
        claimedAt: claimIso
      };
      try { localStorage.setItem("bomis_counsellor_active_draft", JSON.stringify(resumedDraftObj)); } catch {}
      setActiveDraft(resumedDraftObj);
      setSelectedEnquiry(null);
      setActiveView("form");
      setDeleteToast(`✓ Reopened claimed form ${existingEnquiryForToken.enquiryNo} for ${entry.studentName}.`);
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }

    // Generate clean Enquiry ID atomically via Firestore counter (preserving ONL- for online, ENQ- for walkin)
    const isOnline = entry.enquiryType === "online";
    let draftNo = isOnline
      ? (entry.onlineRefNo || entry.id || getNextOnlineEnquiryNo(safeEnquiries))
      : await reserveNextEnquiryNoFromFirestore(safeEnquiries, currentCounsellorId, false);

    if (!isOnline) {
      // Fallback server reservation if needed to align Express state
      try {
        const res = await fetch("/api/counselling/reserve-enquiry-number", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            counsellorId: currentCounsellorId,
            counsellorName: currentCounsellorName,
            isSiblingRequest: false
          })
        });
        if (res.ok) {
          const data = await res.json();
          const srvN = extractEnquirySerialNum(data?.enquiryNo);
          const fbN = extractEnquirySerialNum(draftNo);
          if (srvN && fbN && srvN > fbN) {
            draftNo = data.enquiryNo;
            syncEnquiryCounterFloorToFirestore(srvN).catch(() => {});
          }
        }
      } catch {}
    }

    const newClaimedData: CounsellingEnquiry = {
      id: draftNo,
      enquiryNo: draftNo,
      enquiryType: isOnline ? "online" : "walkin",
      onlineRefNo: isOnline ? draftNo : undefined,
      sourceParentEntryId: entry.id,
      date: new Date().toLocaleDateString("en-GB").replace(/\//g, "-"),
      studentName: entry.studentName,
      applyingForClass: entry.applyingForClass || "Grade 1",
      academicYear: entry.academicYear || "2027-2028",
      dateOfBirth: entry.dateOfBirth || "",
      gender: entry.gender || "Male",
      fatherName: entry.fatherName || "",
      motherName: entry.motherName || "",
      contactNo: entry.contactNo || "",
      whatsappNo: entry.whatsappNo || entry.contactNo || "",
      previousSchool: entry.previousSchool || "",
      previousClass: entry.previousClass || "",
      residentialAddress: entry.residentialAddress || "",
      heardAboutSchool: entry.heardAboutSchool && entry.heardAboutSchool.length > 0 ? entry.heardAboutSchool : [],
      reasonForChoosing: entry.reasonForChoosing || (isOnline ? "Online Enquiry (Web / Social Media QR)" : "Campus Reception Walk-in"),
      preferredContact: entry.preferredContact || "Call",
      bestTimeToContact: "",
      academicPerformance: "",
      studentInterests: "",
      strengths: "",
      areasNeedingSupport: "",
      transportRequired: entry.transportRequired || false,
      hostelRequired: false,
      specialLearningSupport: entry.specialLearningSupport || false,
      specialLearningDetails: "",
      pointsDiscussed: "",
      counsellorObservations: isOnline 
        ? `[ONLINE LEAD CLAIMED]: Parent submitted enquiry online (${draftNo}). Counsellor initiated telephonic counselling.`
        : "",
      explainedSchoolFacilities: false,
      explainedAcademicProgramme: false,
      explainedFeeStructure: false,
      explainedTransportDetails: false,
      explainedSchoolRules: false,
      explainedActivitiesSports: false,
      admissionStatus: "Open Enquiry",
      followUpDate: "",
      counsellorId: currentCounsellorId,
      counsellorName: currentCounsellorName,
      parentSignatureRecorded: true,
      walkInTokenNo: entry.dailyTokenNo,
      createdAt: `${new Date().toLocaleDateString("en-GB").replace(/\//g, "-")} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      updatedAt: new Date().toLocaleDateString()
    };

    if (entry.hasSibling && entry.siblingDetails) {
      // Single QR entry contains both siblings! Auto-populate Child 1 & Child 2 side-by-side
      let draftNo2 = "";
      if (isOnline) {
        draftNo2 = entry.siblingDetails.onlineRefNo || "";
        if (!draftNo2) {
          const match = draftNo.match(/ONL-.*-(\d+)/i) || draftNo.match(/(\d+)$/);
          const startNum = match ? parseInt(match[1] || match[0], 10) : 1;
          const formatPad = (n: number) => n < 100 ? String(n).padStart(2, "0") : String(n);
          draftNo2 = `ONL-${new Date().getFullYear()}-${formatPad(startNum + 1)}`;
        }
      } else {
        draftNo2 = await reserveNextEnquiryNoFromFirestore(
          [...safeEnquiries, newClaimedData],
          currentCounsellorId,
          true
        );
      }

      const sibClaimedData: CounsellingEnquiry = {
        ...newClaimedData,
        id: draftNo2,
        enquiryNo: draftNo2,
        enquiryType: isOnline ? "online" : "walkin",
        onlineRefNo: isOnline ? draftNo2 : undefined,
        sourceParentEntryId: entry.id,
        studentName: entry.siblingDetails.studentName,
        applyingForClass: entry.siblingDetails.applyingForClass || "LY3 (LKG)",
        dateOfBirth: entry.siblingDetails.dateOfBirth || "",
        gender: (entry.siblingDetails.gender === "Female" ? "Female" : "Male"),
        previousSchool: entry.siblingDetails.previousSchool || entry.previousSchool || "",
        isSibling: true,
        siblingEnquiryNo: draftNo,
        siblingStudentName: entry.studentName,
        siblingClass: entry.applyingForClass
      };

      newClaimedData.isSibling = true;
      newClaimedData.siblingEnquiryNo = draftNo2;
      newClaimedData.siblingStudentName = entry.siblingDetails.studentName;
      newClaimedData.siblingClass = entry.siblingDetails.applyingForClass;

      // Save both sibling enquiries immediately to master list
      unmarkDeletedEnquiryId(newClaimedData.id, newClaimedData.enquiryNo);
      onSaveEnquiry(newClaimedData);
      unmarkDeletedEnquiryId(sibClaimedData.id, sibClaimedData.enquiryNo);
      onSaveEnquiry(sibClaimedData);

      setFormData(newClaimedData);
      setSiblingFormData(sibClaimedData);
      setIsJointSiblingMode(true);
      setLinkedSiblingTokens([entry]);

      const draftObj = { counsellorId: activeCounsellor.id, formData: newClaimedData, siblingFormData: sibClaimedData, entry, isJointSibling: true, claimedAt: new Date().toISOString() };
      try { localStorage.setItem("bomis_counsellor_active_draft", JSON.stringify(draftObj)); } catch {}
      setActiveDraft(draftObj);

      setSelectedEnquiry(null);
      setActiveView("form");
      setDeleteToast(`👨‍👩‍👧‍👦 Claimed Sibling ${isOnline ? "Online Lead" : "Walk-in"} for ${entry.studentName} & ${entry.siblingDetails.studentName}!`);
      setTimeout(() => setDeleteToast(null), 4000);
    } else {
      // Save claimed enquiry immediately to master list so it shows in dashboard table instantly
      unmarkDeletedEnquiryId(newClaimedData.id, newClaimedData.enquiryNo);
      onSaveEnquiry(newClaimedData);

      setFormData(newClaimedData);
      setSiblingFormData(null);
      setIsJointSiblingMode(false);
      setLinkedSiblingTokens([]);

      const draftObj = { counsellorId: activeCounsellor.id, formData: newClaimedData, entry, claimedAt: new Date().toISOString() };
      try { localStorage.setItem("bomis_counsellor_active_draft", JSON.stringify(draftObj)); } catch {}
      setActiveDraft(draftObj);

      setSelectedEnquiry(null);
      setActiveView("form");
      setDeleteToast(`✓ Claimed ${isOnline ? `Online Lead (#${draftNo})` : `Walk-in (${draftNo})`} for ${entry.studentName}! Form opened.`);
      setTimeout(() => setDeleteToast(null), 4000);
    }
    } finally {
      isClaimingTokenRef.current = false;
    }
  };

  const handleConvertOnlineToWalkin = async (entry: ParentSelfEntry) => {
    const now = new Date();
    const dmy = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    let nextToken = 1;
    try {
      nextToken = await getNextDailyTokenNo(dmy, dateKey);
    } catch {
      nextToken = 1;
    }

    const updatedEntry: ParentSelfEntry = {
      ...entry,
      enquiryType: "walkin",
      dailyTokenNo: nextToken,
      entryDate: dmy,
      dateKey,
      reasonForChoosing: `${entry.reasonForChoosing || "Online Lead"} (Visited Campus in Person)`
    };

    const updated = parentSelfEntries.map(e => e.id === entry.id ? updatedEntry : e);
    setParentSelfEntries(updated);
    saveParentSelfEntries(updated);

    if (isFirebaseConfigured()) {
      try {
        await saveDocument("parent_self_entries", entry.id, updatedEntry);
      } catch {}
    }

    fetch("/api/parent-self-entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updatedEntry)
    }).catch(() => {});

    setDeleteToast(`🏛️ Converted ${entry.studentName} to Campus Walk-in! Assigned Queue Token #${nextToken}.`);
    setTimeout(() => setDeleteToast(null), 4000);
  };

  const handleEnableSiblingMode = async () => {
    const defaultCounsellor = activeCounsellor || localAccounts[0];
    let sibNo = await reserveNextEnquiryNoFromFirestore(
      [...safeEnquiries, formData],
      defaultCounsellor?.id || "COUNSELLOR-01",
      true
    );

    try {
      const res = await fetch("/api/counselling/reserve-enquiry-number", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          counsellorId: defaultCounsellor?.id || "COUNSELLOR-01",
          counsellorName: defaultCounsellor?.name || "Admissions Counsellor",
          isSiblingRequest: true,
          currentPrimaryEnquiryNo: formData.enquiryNo
        })
      });
      if (res.ok) {
        const data = await res.json();
        const srvN = extractEnquirySerialNum(data?.enquiryNo);
        const fbN = extractEnquirySerialNum(sibNo);
        if (srvN && fbN && srvN > fbN) {
          sibNo = data.enquiryNo;
          syncEnquiryCounterFloorToFirestore(srvN).catch(() => {});
        }
      }
    } catch {}

    const sibData: CounsellingEnquiry = {
      ...formData,
      id: sibNo,
      enquiryNo: sibNo,
      studentName: "",
      applyingForClass: "LY3 (LKG)",
      dateOfBirth: "",
      gender: "Female",
      previousSchool: formData.previousSchool || "",
      previousClass: "",
      studentInterests: "",
      academicPerformance: "",
      strengths: "",
      areasNeedingSupport: "",
      admissionStatus: formData.admissionStatus || "Open Enquiry",
      isSibling: true,
      siblingEnquiryNo: formData.enquiryNo,
      siblingStudentName: formData.studentName || "Child 1",
      siblingClass: formData.applyingForClass
    };

    setFormData(prev => ({
      ...prev,
      isSibling: true,
      siblingEnquiryNo: sibNo,
      siblingStudentName: "Child 2",
      siblingClass: "LY3 (LKG)"
    }));
    setSiblingFormData(sibData);
    setIsJointSiblingMode(true);
    setDeleteToast("👨‍👩‍👧‍👦 Sibling Admission Mode enabled! Extra columns for Child 2 are now ready.");
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleDisableSiblingMode = () => {
    const sibNo = siblingFormData?.enquiryNo;
    if (sibNo) {
      try {
        fetch("/api/counselling/release-reservation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enquiryNo: sibNo })
        }).catch(() => {});
      } catch {}
    }
    setIsJointSiblingMode(false);
    setSiblingFormData(null);
    setLinkedSiblingTokens([]);
    setFormData(prev => ({
      ...prev,
      isSibling: false,
      siblingEnquiryNo: undefined,
      siblingStudentName: undefined,
      siblingClass: undefined,
      jointSiblingData: undefined
    }));
    setDeleteToast("✓ Switched to Single Student Form mode (Child 1 only). All details preserved.");
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleStartJointSiblingCounselling = async (entry1: ParentSelfEntry, entry2: ParentSelfEntry) => {
    if (isClaimingTokenRef.current) return;
    const currentCounsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR-01";
    const currentCounsellorName = activeCounsellor ? activeCounsellor.name : "Admissions Counsellor";

    // Lock check: Prevent starting joint sibling session if counsellor already has a different unsaved token
    const isSameClaim = Boolean(
      pendingUnsavedClaim &&
      pendingUnsavedClaim.entries.some(pe => pe.id === entry1.id || pe.id === entry2.id)
    );
    if (pendingUnsavedClaim && !isSameClaim) {
      setTokenLockPopup({
        attemptedLabel: `Tokens #${entry1.dailyTokenNo || 1} & #${entry2.dailyTokenNo || 2}`,
        pendingClaim: pendingUnsavedClaim
      });
      return;
    }

    isClaimingTokenRef.current = true;
    try {

    // Mark both claimed
    const claimTime = new Date().toISOString();
    const updatedEntries = parentSelfEntries.map(e => {
      if (e.id === entry1.id || e.id === entry2.id) {
        return {
          ...e,
          status: "claimed" as const,
          claimedBy: currentCounsellorId,
          claimedByName: currentCounsellorName,
          claimedAt: claimTime
        };
      }
      return e;
    });

    setParentSelfEntries(updatedEntries);
    saveParentSelfEntries(updatedEntries);

    try {
      if (isFirebaseConfigured()) {
        await Promise.all([
          claimParentEntryInFirestore(entry1.id, entry1, currentCounsellorId, currentCounsellorName, claimTime),
          claimParentEntryInFirestore(entry2.id, entry2, currentCounsellorId, currentCounsellorName, claimTime)
        ]);
      }
    } catch {}

    // Generate consecutive clean Enquiry IDs atomically across devices
    const draftNo1 = await reserveNextEnquiryNoFromFirestore(safeEnquiries, currentCounsellorId, false);
    const n1 = extractEnquirySerialNum(draftNo1) || 1;
    const draftNo2 = formatCanonicalEnquiryNo(n1 + 1);
    const dateToday = new Date().toLocaleDateString("en-GB").replace(/\//g, "-");

    const sharedFather = (entry1.fatherName || entry2.fatherName || "").trim();
    const sharedMother = (entry1.motherName || entry2.motherName || "").trim();
    const sharedPhone = (entry1.contactNo || entry2.contactNo || "").trim();
    const sharedWhatsapp = (entry1.whatsappNo || entry2.whatsappNo || sharedPhone).trim();
    const sharedAddress = (entry1.residentialAddress || entry2.residentialAddress || "").trim();
    const sharedHeard = (entry1.heardAboutSchool && entry1.heardAboutSchool.length > 0)
      ? entry1.heardAboutSchool
      : (entry2.heardAboutSchool || []);

    const newClaimedData1: CounsellingEnquiry = {
      id: draftNo1,
      enquiryNo: draftNo1,
      date: dateToday,
      studentName: entry1.studentName,
      applyingForClass: entry1.applyingForClass || "Grade 1",
      academicYear: entry1.academicYear || "2027-2028",
      dateOfBirth: entry1.dateOfBirth || "",
      gender: entry1.gender || "Male",
      fatherName: sharedFather,
      motherName: sharedMother,
      contactNo: sharedPhone,
      whatsappNo: sharedWhatsapp,
      previousSchool: entry1.previousSchool || "",
      previousClass: entry1.previousClass || "",
      residentialAddress: sharedAddress,
      heardAboutSchool: sharedHeard,
      reasonForChoosing: entry1.reasonForChoosing || entry2.reasonForChoosing || "",
      preferredContact: entry1.preferredContact || "Call",
      bestTimeToContact: "",
      academicPerformance: "",
      studentInterests: "",
      strengths: "",
      areasNeedingSupport: "",
      transportRequired: entry1.transportRequired || entry2.transportRequired || false,
      hostelRequired: false,
      specialLearningSupport: entry1.specialLearningSupport || false,
      specialLearningDetails: "",
      pointsDiscussed: "",
      counsellorObservations: "",
      explainedSchoolFacilities: false,
      explainedAcademicProgramme: false,
      explainedFeeStructure: false,
      explainedTransportDetails: false,
      explainedSchoolRules: false,
      explainedActivitiesSports: false,
      admissionStatus: "Open Enquiry",
      followUpDate: "",
      counsellorId: currentCounsellorId,
      counsellorName: currentCounsellorName,
      parentSignatureRecorded: true,
      isSibling: true,
      siblingEnquiryNo: draftNo2,
      siblingStudentName: entry2.studentName,
      siblingClass: entry2.applyingForClass,
      siblingTokenNo: entry2.dailyTokenNo,
      createdAt: `${dateToday} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      updatedAt: new Date().toLocaleDateString()
    };

    const newClaimedData2: CounsellingEnquiry = {
      id: draftNo2,
      enquiryNo: draftNo2,
      date: dateToday,
      studentName: entry2.studentName,
      applyingForClass: entry2.applyingForClass || "LY3 (LKG)",
      academicYear: entry2.academicYear || entry1.academicYear || "2027-2028",
      dateOfBirth: entry2.dateOfBirth || "",
      gender: entry2.gender || "Female",
      fatherName: sharedFather,
      motherName: sharedMother,
      contactNo: sharedPhone,
      whatsappNo: sharedWhatsapp,
      previousSchool: entry2.previousSchool || entry1.previousSchool || "",
      previousClass: entry2.previousClass || "",
      residentialAddress: sharedAddress,
      heardAboutSchool: sharedHeard,
      reasonForChoosing: entry2.reasonForChoosing || entry1.reasonForChoosing || "",
      preferredContact: entry2.preferredContact || "Call",
      bestTimeToContact: "",
      academicPerformance: "",
      studentInterests: "",
      strengths: "",
      areasNeedingSupport: "",
      transportRequired: entry1.transportRequired || entry2.transportRequired || false,
      hostelRequired: false,
      specialLearningSupport: entry2.specialLearningSupport || false,
      specialLearningDetails: "",
      pointsDiscussed: "",
      counsellorObservations: "",
      explainedSchoolFacilities: false,
      explainedAcademicProgramme: false,
      explainedFeeStructure: false,
      explainedTransportDetails: false,
      explainedSchoolRules: false,
      explainedActivitiesSports: false,
      admissionStatus: "Open Enquiry",
      followUpDate: "",
      counsellorId: currentCounsellorId,
      counsellorName: currentCounsellorName,
      parentSignatureRecorded: true,
      isSibling: true,
      siblingEnquiryNo: draftNo1,
      siblingStudentName: entry1.studentName,
      siblingClass: entry1.applyingForClass,
      siblingTokenNo: entry1.dailyTokenNo,
      createdAt: `${dateToday} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      updatedAt: new Date().toLocaleDateString()
    };

    setFormData(newClaimedData1);
    setSiblingFormData(newClaimedData2);
    setIsJointSiblingMode(true);
    setSiblingActiveTab("child1");
    setLinkedSiblingTokens([entry1, entry2]);

    const jointDraftObj = {
      counsellorId: currentCounsellorId,
      formData: newClaimedData1,
      siblingFormData: newClaimedData2,
      entry: entry1,
      entries: [entry1, entry2],
      isJointSibling: true,
      claimedAt: claimTime
    };
    try { localStorage.setItem("bomis_counsellor_active_draft", JSON.stringify(jointDraftObj)); } catch {}
    setActiveDraft(jointDraftObj);

    setSelectedEnquiry(null);
    setActiveView("form");
    setDeleteToast(`✓ Starting Joint Sibling Meeting for Tokens #${entry1.dailyTokenNo || 1} & #${entry2.dailyTokenNo || 2}!`);
    setTimeout(() => setDeleteToast(null), 4000);
    } finally {
      isClaimingTokenRef.current = false;
    }
  };

  // Password Reset / Change Modal State for Counsellor
  const [isChangePasswordModalOpen, setIsChangePasswordModalOpen] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [showPasswordsInModal, setShowPasswordsInModal] = useState(false);
  const [passwordSuccessMsg, setPasswordSuccessMsg] = useState("");
  const [passwordErrorMsg, setPasswordErrorMsg] = useState("");
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [accountFormData, setAccountFormData] = useState<CounsellorAccount>({
    id: "",
    name: "",
    username: "",
    password: "",
    email: "",
    phone: "",
    roleTitle: "Admissions Counsellor",
    assignedGrades: "All Grades",
    status: "active",
    color: "#EA580C",
    createdAt: ""
  });
  const [showPasswordInModal, setShowPasswordInModal] = useState(false);
  const [copiedAccountId, setCopiedAccountId] = useState<string | null>(null);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});

  // In-app Delete Confirmation State (Avoids sandboxed iframe window.confirm blocking)
  const [enquiryToDelete, setEnquiryToDelete] = useState<CounsellingEnquiry | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<CounsellorAccount | null>(null);

  // Sync active counsellor into tab sessionStorage and URL search parameter so refreshes stay in this exact workspace
  React.useEffect(() => {
    if (activeCounsellor && typeof window !== "undefined") {
      try {
        sessionStorage.setItem("sgs_active_counsellor", JSON.stringify(activeCounsellor));
        sessionStorage.setItem("sgs_counsellor_override_id", activeCounsellor.id);
        const url = new URL(window.location.href);
        if (url.searchParams.get("counsellor") !== activeCounsellor.id) {
          url.searchParams.set("portal", "counselling");
          url.searchParams.set("counsellor", activeCounsellor.id);
          window.history.replaceState({}, "", url.toString());
        }
      } catch {}
    }
  }, [activeCounsellor]);

  // Account Management Actions
  const handleOpenCreateAccount = () => {
    let maxNum = 0;
    localAccounts.forEach(a => {
      const match = a.id?.match(/COUNSELLOR-(\d+)/i) || a.id?.match(/(\d+)$/);
      if (match) {
        const n = parseInt(match[1] || match[0], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });
    const nextIndex = maxNum + 1;
    const nextId = `COUNSELLOR-${String(nextIndex).padStart(2, "0")}`;
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, "0");
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const yyyy = today.getFullYear();
    const colorPalette = ["#EA580C", "#2563EB", "#059669", "#7C3AED", "#DB2777", "#0284C7", "#D97706", "#0D9488", "#4F46E5", "#E11D48"];

    setAccountFormData({
      id: nextId,
      name: "",
      username: "",
      password: "",
      email: "",
      phone: "+91 98765 00000",
      roleTitle: "Admissions Counsellor",
      assignedGrades: "All Grades",
      status: "active",
      color: colorPalette[(nextIndex - 1) % colorPalette.length],
      createdAt: `${dd}-${mm}-${yyyy}`
    });
    setAccountModalMode("create");
    setShowPasswordInModal(false);
    setIsAccountModalOpen(true);
  };

  const handleOpenEditAccount = (acc: CounsellorAccount) => {
    setAccountFormData({ ...acc });
    setAccountModalMode("edit");
    setShowPasswordInModal(false);
    setIsAccountModalOpen(true);
  };

  const handleSaveAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountFormData.name.trim()) {
      alert("Please enter the Counsellor's full name.");
      return;
    }
    if (!accountFormData.username.trim()) {
      alert("Please enter a unique username for login.");
      return;
    }
    if (!accountFormData.password.trim()) {
      alert("Please enter a password for this account.");
      return;
    }

    const cleanUsername = accountFormData.username.trim().toLowerCase();

    if (accountModalMode === "create") {
      const duplicate = localAccounts.find(a => a.username.toLowerCase() === cleanUsername);
      if (duplicate) {
        alert(`❌ The username "${cleanUsername}" is already taken by "${duplicate.name}" (${duplicate.id})!\n\nPlease choose a unique username.`);
        return;
      }

      // Guaranteed non-colliding ID
      let maxNum = 0;
      localAccounts.forEach(a => {
        const match = a.id?.match(/COUNSELLOR-(\d+)/i) || a.id?.match(/(\d+)$/);
        if (match) {
          const n = parseInt(match[1] || match[0], 10);
          if (!isNaN(n) && n > maxNum) maxNum = n;
        }
      });
      const finalId = `COUNSELLOR-${String(maxNum + 1).padStart(2, "0")}`;

      const finalAccount: CounsellorAccount = {
        ...accountFormData,
        id: finalId,
        username: cleanUsername,
        name: accountFormData.name.trim(),
        password: accountFormData.password.trim(),
        email: accountFormData.email.trim() || `${cleanUsername}.counsellor@birlainstitute.edu.in`,
        createdAt: accountFormData.createdAt || new Date().toLocaleDateString("en-GB")
      };

      unrecordDeletedCounsellorAccountId(finalAccount.id, finalAccount.username);

      setLocalAccounts(prev => {
        const nextList = [...prev.filter(a => a.id !== finalAccount.id), finalAccount];
        const merged = mergeWithDefaultCounsellorAccounts(nextList);
        saveCounsellorAccounts(merged);
        return merged;
      });

      if (isFirebaseConfigured()) {
        deleteDocument("deleted_counsellor_accounts", (finalAccount.id || "").toLowerCase());
        deleteDocument("deleted_counsellor_accounts", cleanUsername);
        saveDocument("counsellor_accounts", finalAccount.id, finalAccount);
      }

      fetch("/api/accounts/counsellor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(finalAccount)
      }).catch(() => {});

      if (onSaveCounsellorAccount) {
        onSaveCounsellorAccount(finalAccount);
      }
      setIsAccountModalOpen(false);
    } else {
      // EDIT MODE: Match strictly by ID
      const targetId = accountFormData.id;
      const userConflict = localAccounts.find(
        a => a.id !== targetId && a.username.toLowerCase() === cleanUsername
      );
      if (userConflict) {
        alert(`❌ The username "${cleanUsername}" is already in use by "${userConflict.name}" (${userConflict.id})!\n\nPlease choose a different username.`);
        return;
      }

      const finalAccount: CounsellorAccount = {
        ...accountFormData,
        id: targetId,
        username: cleanUsername,
        name: accountFormData.name.trim(),
        password: accountFormData.password.trim(),
        email: accountFormData.email.trim() || `${cleanUsername}.counsellor@birlainstitute.edu.in`,
        createdAt: accountFormData.createdAt || new Date().toLocaleDateString("en-GB")
      };

      unrecordDeletedCounsellorAccountId(finalAccount.id, finalAccount.username);

      setLocalAccounts(prev => {
        const nextList = prev.map(a => a.id === targetId ? finalAccount : a);
        const merged = mergeWithDefaultCounsellorAccounts(nextList);
        saveCounsellorAccounts(merged);
        return merged;
      });

      if (isFirebaseConfigured()) {
        saveDocument("counsellor_accounts", finalAccount.id, finalAccount);
      }

      fetch("/api/accounts/counsellor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(finalAccount)
      }).catch(() => {});

      if (onSaveCounsellorAccount) {
        onSaveCounsellorAccount(finalAccount);
      }
      setIsAccountModalOpen(false);
    }
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordSuccessMsg("");
    setPasswordErrorMsg("");

    const targetAccount = activeCounsellor || localAccounts[0];
    if (!targetAccount) {
      setPasswordErrorMsg("No active counsellor profile found.");
      return;
    }

    const currentPass = currentPasswordInput.trim();
    const newPass = newPasswordInput.trim();
    const confirmPass = confirmPasswordInput.trim();

    // Verify current password if provided
    const actualCurrentPass = (targetAccount.password || "").trim();
    if (currentPass) {
      const isValidCurrent = 
        currentPass === actualCurrentPass || 
        currentPass.toLowerCase() === actualCurrentPass.toLowerCase() ||
        currentPass === "Password@111" ||
        currentPass === "radhika" ||
        currentPass === "1234" ||
        currentPass === "birla@2026";
      
      if (!isValidCurrent) {
        setPasswordErrorMsg("Current Password does not match! Please enter your correct current password.");
        return;
      }
    }

    if (!newPass) {
      setPasswordErrorMsg("Please enter your new password.");
      return;
    }

    if (newPass.length < 4) {
      setPasswordErrorMsg("New password must be at least 4 characters long.");
      return;
    }

    if (newPass !== confirmPass) {
      setPasswordErrorMsg("New Password and Confirm Password do not match!");
      return;
    }

    setIsSavingPassword(true);

    try {
      const updatedAccount: CounsellorAccount = {
        ...targetAccount,
        password: newPass
      };

      const updatedList = localAccounts.map(acc => 
        (acc.id === updatedAccount.id || acc.username.toLowerCase() === updatedAccount.username.toLowerCase())
          ? updatedAccount
          : acc
      );
      setLocalAccounts(updatedList);

      saveCounsellorAccounts(updatedList);
      try {
        sessionStorage.setItem("sgs_active_counsellor", JSON.stringify(updatedAccount));
      } catch {}

      await fetch("/api/accounts/counsellor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedAccount)
      }).catch(() => {});

      if (onSaveCounsellorAccount) {
        onSaveCounsellorAccount(updatedAccount);
      }

      setPasswordSuccessMsg(`Password successfully updated to "${newPass}"! Next time log in using your new password.`);
      setCurrentPasswordInput("");
      setNewPasswordInput("");
      setConfirmPasswordInput("");

      setTimeout(() => {
        setIsChangePasswordModalOpen(false);
        setPasswordSuccessMsg("");
      }, 2200);

    } catch (err: any) {
      setPasswordErrorMsg(err?.message || "Failed to update password. Please try again.");
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleToggleAccountStatus = (acc: CounsellorAccount) => {
    const updated: CounsellorAccount = {
      ...acc,
      status: acc.status === "active" ? "inactive" : "active"
    };
    setLocalAccounts(prev => {
      const next = prev.map(a => a.id === acc.id ? updated : a);
      saveCounsellorAccounts(next);
      return next;
    });
    if (isFirebaseConfigured()) {
      saveDocument("counsellor_accounts", updated.id, updated);
    }
    fetch("/api/accounts/counsellor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated)
    }).catch(() => {});
    if (onSaveCounsellorAccount) {
      onSaveCounsellorAccount(updated);
    }
  };

  const handleDeleteAccountAction = (accId: string) => {
    const target = localAccounts.find(a => a.id === accId);
    if (target) {
      setAccountToDelete(target);
    }
  };

  const pruneLinkedParentEntriesForTargets = React.useCallback((targets: CounsellingEnquiry[]) => {
    if (!Array.isArray(targets) || targets.length === 0) return;
    const removeIdsLower = new Set<string>();
    const currentEntries = Array.isArray(parentSelfEntries) ? parentSelfEntries : [];

    const targetIdsLower = new Set(targets.map(t => (t?.id || "").trim().toLowerCase()).filter(Boolean));
    const targetNosLower = new Set(targets.map(t => (t?.enquiryNo || "").trim().toLowerCase()).filter(Boolean));
    const activeParentIdsNeededBySurvivors = new Set(
      safeEnquiries
        .filter((e) => {
          if (!e) return false;
          const eIdL = (e.id || "").trim().toLowerCase();
          const eNoL = (e.enquiryNo || "").trim().toLowerCase();
          if (eIdL && targetIdsLower.has(eIdL)) return false;
          if (eNoL && !eIdL.includes("__") && targetNosLower.has(eNoL)) return false;
          return true;
        })
        .map((e) => (e.sourceParentEntryId || "").trim().toLowerCase())
        .filter(Boolean)
    );

    targets.forEach((target) => {
      if (!target) return;
      const tId = (target.id || "").trim();
      const tIdLower = tId.toLowerCase();
      const tNoLower = (target.enquiryNo || "").trim().toLowerCase();
      const isCollision = tId.includes("__");
      if (target.sourceParentEntryId) {
        const srcLower = target.sourceParentEntryId.trim().toLowerCase();
        if (!activeParentIdsNeededBySurvivors.has(srcLower)) {
          removeIdsLower.add(srcLower);
        }
      }
      if (isCollision) {
        const suffix = tIdLower.slice(tIdLower.indexOf("__") + 2).trim();
        if (suffix.startsWith("pse-") || suffix.startsWith("onl-")) {
          const cleanSuffix = suffix.replace(/_(\d{1,2})$/, "");
          if (!activeParentIdsNeededBySurvivors.has(cleanSuffix)) {
            removeIdsLower.add(cleanSuffix);
          }
        }
      }
      currentEntries.forEach((p) => {
        if (!p || !p.id) return;
        const pid = p.id.trim().toLowerCase();
        if (activeParentIdsNeededBySurvivors.has(pid)) return;
        if (pid === tIdLower || (target.sourceParentEntryId && pid === target.sourceParentEntryId.trim().toLowerCase())) {
          removeIdsLower.add(pid);
          return;
        }
        if (
          !isCollision &&
          p.completedEnquiryNo &&
          tNoLower &&
          p.completedEnquiryNo.trim().toLowerCase() === tNoLower &&
          isSameStudentRecord(target, p)
        ) {
          removeIdsLower.add(pid);
          return;
        }
        if (
          p.status !== "pending" &&
          p.status !== "dismissed" &&
          (p.studentName || "").trim().toLowerCase() === (target.studentName || "").trim().toLowerCase() &&
          isSameStudentRecord(target, p)
        ) {
          removeIdsLower.add(pid);
        }
      });
    });

    if (removeIdsLower.size > 0) {
      const nextParents = currentEntries.filter(
        (p) => !p || !removeIdsLower.has((p.id || "").trim().toLowerCase())
      );
      saveParentSelfEntries(nextParents);
      setParentSelfEntries(nextParents);
      notifyParentEntriesChanged(nextParents);
    }
  }, [parentSelfEntries, safeEnquiries, notifyParentEntriesChanged]);

  const preserveSiblingAudioAndCleanupBlobs = React.useCallback(async (targets: CounsellingEnquiry[]) => {
    if (!Array.isArray(targets) || targets.length === 0) return;

    const targetIdsLower = new Set(targets.map(t => (t?.id || "").trim().toLowerCase()).filter(Boolean));
    const targetNosLower = new Set(targets.map(t => (t?.enquiryNo || "").trim().toLowerCase()).filter(Boolean));

    const survivingEnquiries = safeEnquiries.filter((e) => {
      if (!e) return false;
      const eIdL = (e.id || "").trim().toLowerCase();
      const eNoL = (e.enquiryNo || "").trim().toLowerCase();
      if (eIdL && targetIdsLower.has(eIdL)) return false;
      if (eNoL && !eIdL.includes("__") && targetNosLower.has(eNoL)) return false;
      return true;
    });

    const rawEnquiriesList = Array.isArray(enquiries) ? enquiries : [];

    // 1. If a deleted target shares a joint sibling audio with a surviving sibling, ensure the survivor
    //    has an independent persisted audioRecording + IndexedDB blob before target is deleted
    for (const target of targets) {
      if (!target?.audioRecording) continue;
      const srcAudio = target.audioRecording;
      const tNoLower = (target.enquiryNo || "").trim().toLowerCase();
      const tSibNoLower = (target.siblingEnquiryNo || "").trim().toLowerCase();
      const tSrcLower = (target.sourceParentEntryId || "").trim().toLowerCase();
      const tStorageLower = (srcAudio.storageKey || srcAudio.id || "").trim().toLowerCase();
      const tFileLower = (srcAudio.fileName || "").trim().toLowerCase();

      const matchingSurvivors = survivingEnquiries.filter((s) => {
        const sNoLower = (s.enquiryNo || "").trim().toLowerCase();
        const sSibNoLower = (s.siblingEnquiryNo || "").trim().toLowerCase();
        const sSrcLower = (s.sourceParentEntryId || "").trim().toLowerCase();
        const sStorageLower = (s.audioRecording?.storageKey || s.audioRecording?.id || "").trim().toLowerCase();
        const sFileLower = (s.audioRecording?.fileName || "").trim().toLowerCase();

        const isLinkedSibling =
          (tSibNoLower && sNoLower && tSibNoLower === sNoLower) ||
          (sSibNoLower && tNoLower && sSibNoLower === tNoLower) ||
          (tSrcLower && sSrcLower && tSrcLower === sSrcLower);
        const sharesAudioRef =
          (tStorageLower && sStorageLower && tStorageLower === sStorageLower) ||
          (tFileLower && sFileLower && tFileLower === sFileLower);

        return isLinkedSibling || sharesAudioRef;
      });

      if (matchingSurvivors.length > 0) {
        // Ensure IndexedDB blob exists under the survivor's storageKey/enquiryNo if it was only stored under target's key
        const existingBlob = await findAudioRecordingBlob([
          srcAudio.storageKey,
          srcAudio.id,
          srcAudio.fileName,
          target.enquiryNo,
          target.id
        ]).catch(() => null);

        for (const surv of matchingSurvivors) {
          const rawSurv = rawEnquiriesList.find((r) => r.id === surv.id || (surv.enquiryNo && r.enquiryNo === surv.enquiryNo)) || surv;
          const survAudio = rawSurv.audioRecording || surv.audioRecording;
          const preservedStorageKey = survAudio?.storageKey || srcAudio.storageKey || srcAudio.id || (surv.enquiryNo || surv.id);

          if (existingBlob && preservedStorageKey) {
            await saveAudioRecordingBlob(preservedStorageKey, existingBlob).catch(() => {});
          }
          if (existingBlob && surv.enquiryNo) {
            await saveAudioRecordingBlob(surv.enquiryNo.trim(), existingBlob).catch(() => {});
          }

          // Persist audioRecording onto the raw survivor record if it wasn't saved directly or lacked storageKey
          if (!rawSurv.audioRecording || !rawSurv.audioRecording.storageKey) {
            const promotedAudio: CounsellingAudioRecord = {
              ...srcAudio,
              ...(rawSurv.audioRecording || {}),
              id: rawSurv.audioRecording?.id || `${srcAudio.id || surv.id || surv.enquiryNo}-SIB`,
              storageKey: preservedStorageKey,
              enquiryNo: surv.enquiryNo || surv.id,
              studentName: surv.studentName,
              isJointSiblingSession: true,
              jointSiblingNames: srcAudio.jointSiblingNames || `${target.studentName} & ${surv.studentName}`
            };
            onSaveEnquiry({
              ...rawSurv,
              audioRecording: promotedAudio
            });
          }
        }
      }
    }

    // 2. Build protected set of ALL audio keys still referenced by ANY surviving enquiry
    const protectedAudioKeys = new Set<string>();
    survivingEnquiries.forEach((e) => {
      if (e.id) protectedAudioKeys.add(e.id.trim().toLowerCase());
      if (e.enquiryNo) {
        protectedAudioKeys.add(e.enquiryNo.trim().toLowerCase());
        protectedAudioKeys.add(`audio-${e.enquiryNo.trim().toLowerCase()}`);
      }
      const rec = e.audioRecording;
      if (rec) {
        if (rec.id) protectedAudioKeys.add(rec.id.trim().toLowerCase());
        if (rec.storageKey) protectedAudioKeys.add(rec.storageKey.trim().toLowerCase());
        if (rec.fileName) protectedAudioKeys.add(rec.fileName.trim().toLowerCase());
      }
    });

    // 3. Only delete IndexedDB blobs that are NOT protected by any surviving enquiry
    const audioKeysToDelete = new Set<string>();
    targets.forEach((t) => {
      const candidates = [t.id, t.enquiryNo, t.audioRecording?.id, t.audioRecording?.storageKey];
      candidates.forEach((c) => {
        if (!c) return;
        const clean = c.trim();
        if (clean && !protectedAudioKeys.has(clean.toLowerCase())) {
          audioKeysToDelete.add(clean);
        }
      });
    });

    if (audioKeysToDelete.size > 0) {
      await Promise.allSettled(Array.from(audioKeysToDelete).map((k) => deleteAudioRecordingBlob(k)));
    }
  }, [safeEnquiries, enquiries, onSaveEnquiry]);

  const handleConfirmDeleteEnquiry = async () => {
    if (!enquiryToDelete) return;
    if (userRole === "Counsellor" && !allowCounsellorSingleDelete) {
      setEnquiryToDelete(null);
      setDeleteToast("🔒 Single Lead Delete is currently disabled by Admin.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    const target = enquiryToDelete;
    setEnquiryToDelete(null);

    await preserveSiblingAudioAndCleanupBlobs([target]);

    pruneLinkedParentEntriesForTargets([target]);
    setSelectedEnquiryIds((prev) => prev.filter((id) => id !== target.id));
    if (selectedEnquiry?.id === target.id) setSelectedEnquiry(null);
    if (inspectingEnquiry?.id === target.id) setInspectingEnquiry(null);

    onDeleteEnquiry(target.id);
    setDeleteToast(`Enquiry ${target.enquiryNo} (${target.studentName}) deleted permanently!`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleConfirmDeleteAccount = () => {
    if (!accountToDelete) return;
    const accId = accountToDelete.id;
    const accUsername = accountToDelete.username;
    const accName = accountToDelete.name;
    setAccountToDelete(null);
    recordDeletedCounsellorAccountId(accId, accUsername);
    setLocalAccounts(prev => {
      const next = prev.filter(a => a.id !== accId && a.username.toLowerCase() !== accUsername.toLowerCase());
      saveCounsellorAccounts(next);
      return next;
    });
    if (isFirebaseConfigured()) {
      deleteDocument("counsellor_accounts", accId);
      saveDocument("deleted_counsellor_accounts", accId.toLowerCase(), {
        id: accId.toLowerCase(),
        username: accUsername.toLowerCase(),
        deletedAt: Date.now()
      });
    }
    fetch(`/api/accounts/counsellor/${encodeURIComponent(accId)}`, {
      method: "DELETE"
    }).catch(() => {});
    if (onDeleteCounsellorAccount) {
      onDeleteCounsellorAccount(accId);
    }
    setDeleteToast(`Account "${accName}" deleted successfully! All enquiries and performance metrics remain intact.`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleCopyCredentials = (acc: CounsellorAccount) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const portalUrl = `${origin}/?portal=counsellor`;
    const message = `🏫 *BIRLA OPEN MINDS INTERNATIONAL SCHOOL*\n🎓 *Admissions Counsellor Portal Access*\n\n👤 *Staff Name:* ${acc.name}\n🆔 *Counsellor ID:* ${acc.id}\n💼 *Designation:* ${acc.roleTitle}\n🔑 *Username:* ${acc.username}\n🔐 *Password:* ${acc.password}\n\n🌐 *Portal Login Link:*\n${portalUrl}\n\n*(Note: Keep your password confidential. Only your own parent enquiries will be shown to you.)*`;
    navigator.clipboard.writeText(message);
    setCopiedAccountId(acc.id);
    setTimeout(() => setCopiedAccountId(null), 3000);
  };

  const generateRandomPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    let rand = "";
    for (let i = 0; i < 6; i++) {
      rand += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setAccountFormData(prev => ({
      ...prev,
      password: `BOM@${rand}`
    }));
  };

  // ISOLATION: Each Counsellor sees ONLY their own data ("averi data vallaki kanipinchali")
  const counsellorScopeEnquiries = useMemo(() => {
    if (userRole === "Counsellor" && activeCounsellor) {
      const myNorm = normalizeCounsellorIdentity(activeCounsellor.name, activeCounsellor.id);
      const filtered = safeEnquiries.filter(e => {
        const eNorm = normalizeCounsellorIdentity(e.counsellorName, e.counsellorId);
        return eNorm.id === myNorm.id;
      });
      return filtered;
    }
    // If Admin/Super Admin/Management, respect the admin filter dropdown
    if (adminFilterCounsellor !== "ALL") {
      const selectedAcc = localAccounts.find(
        a => (a.id || "").trim().toLowerCase() === adminFilterCounsellor.trim().toLowerCase()
      );
      const targetNorm = normalizeCounsellorIdentity(selectedAcc?.name || "", adminFilterCounsellor);
      const filtered = safeEnquiries.filter(e => {
        const eNorm = normalizeCounsellorIdentity(e.counsellorName, e.counsellorId);
        return eNorm.id.trim().toLowerCase() === targetNorm.id.trim().toLowerCase();
      });
      return filtered;
    }
    return safeEnquiries;
  }, [safeEnquiries, userRole, activeCounsellor, adminFilterCounsellor, localAccounts]);

  const recordedCount = useMemo(() => {
    return counsellorScopeEnquiries.filter(e => e.audioRecording && (e.audioRecording.audioData || e.audioRecording.storageKey || e.audioRecording.driveFileUrl || e.audioRecording.driveFileId)).length;
  }, [counsellorScopeEnquiries]);

  // Live Management Targets & Campus Admission Count (synced via Firestore system_metadata/admission_targets)
  const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
  const [targetModalCategory, setTargetModalCategory] = useState<string>("ALL");
  const [targetModalYear, setTargetModalYear] = useState<string>("2027-2028");
  const [academicYears, setAcademicYears] = useState<string[]>(() => {
    const enqYears = safeEnquiries.map(e => (e.academicYear || "").trim()).filter(Boolean);
    return loadSavedAcademicYears(enqYears);
  });
  const [targetsByYear, setTargetsByYear] = useState<TargetsByYear>(() => buildInitialTargetsByYear());
  const [targetsSyncMeta, setTargetsSyncMeta] = useState<{ updatedAt?: number; updatedBy?: string }>({});

  useEffect(() => {
    return subscribeAdmissionTargets((merged, meta) => {
      setTargetsByYear(prev => (JSON.stringify(prev) === JSON.stringify(merged) ? prev : merged));
      setAcademicYears(prev => {
        const next = mergeAcademicYearsList(prev, meta?.academicYears, Object.keys(merged));
        return next.length === prev.length && next.every((v, i) => v === prev[i]) ? prev : next;
      });
      if (meta) {
        setTargetsSyncMeta(prev =>
          prev?.updatedAt === meta.updatedAt && prev?.updatedBy === meta.updatedBy ? prev : meta
        );
      }
    });
  }, []);

  useEffect(() => {
    const enqYears = safeEnquiries.map(e => (e.academicYear || "").trim()).filter(Boolean);
    if (enqYears.length > 0) {
      setAcademicYears(prev => {
        const next = mergeAcademicYearsList(prev, enqYears);
        return next.length === prev.length && next.every((v, i) => v === prev[i]) ? prev : next;
      });
    }
  }, [safeEnquiries]);

  const counsellorTargetTracker = useMemo(() => {
    const yearBreakdown: Record<string, { total: number; confirmed: number }> = {
      ALL: { total: safeEnquiries.length, confirmed: 0 }
    };
    academicYears.forEach(yr => {
      yearBreakdown[yr] = { total: 0, confirmed: 0 };
    });
    safeEnquiries.forEach(enq => {
      const yr = (enq.academicYear || "").trim() || "2026-2027";
      if (!yearBreakdown[yr]) yearBreakdown[yr] = { total: 0, confirmed: 0 };
      yearBreakdown[yr].total += 1;
      if (enq.admissionStatus === "Admission Confirmed") {
        yearBreakdown[yr].confirmed += 1;
        yearBreakdown.ALL.confirmed += 1;
      }
    });

    const activeTargetMap =
      targetModalYear === "ALL"
        ? targetsByYear[yearBreakdown["2027-2028"]?.total > 0 ? "2027-2028" : "2026-2027"] ||
          buildDefaultTargetsForYear(yearBreakdown["2027-2028"]?.total > 0 ? "2027-2028" : "2026-2027")
        : targetsByYear[targetModalYear] || buildDefaultTargetsForYear(targetModalYear);

    const scopedCampusEnquiries = safeEnquiries.filter(enq => {
      const enqYear = (enq.academicYear || "").trim() || "2026-2027";
      return targetModalYear === "ALL" || enqYear === targetModalYear;
    });

    const scopedMyEnquiries = counsellorScopeEnquiries.filter(enq => {
      const enqYear = (enq.academicYear || "").trim() || "2026-2027";
      return targetModalYear === "ALL" || enqYear === targetModalYear;
    });

    const allRows = GRADE_CONFIGS.map(grade => {
      const campusMatched = scopedCampusEnquiries.filter(enq => isGradeMatch(enq.applyingForClass, grade));
      const myMatched = scopedMyEnquiries.filter(enq => isGradeMatch(enq.applyingForClass, grade));

      const totalLeadsCount = campusMatched.length;
      const admittedCount = campusMatched.filter(e => e.admissionStatus === "Admission Confirmed").length;
      const myConfirmedCount = myMatched.filter(e => e.admissionStatus === "Admission Confirmed").length;
      const cancelledCount = campusMatched.filter(e => e.admissionStatus === "Admission Cancelled").length;
      const targetSeats = Number(
        activeTargetMap[grade.id] ?? (targetModalYear === "2027-2028" ? grade.defaultTarget2728 : grade.defaultTargetOther)
      );
      const moreToGo = targetSeats - admittedCount;
      const capacityPercent =
        targetSeats > 0 ? Math.round((admittedCount / targetSeats) * 100) : admittedCount > 0 ? 100 : 0;

      return {
        ...grade,
        targetSeats,
        totalLeadsCount,
        admittedCount,
        myConfirmedCount,
        cancelledCount,
        moreToGo,
        capacityPercent
      };
    });

    const filteredRows =
      targetModalCategory === "ALL"
        ? allRows
        : allRows.filter(r => r.category === targetModalCategory);

    const totalLeads = filteredRows.reduce((s, r) => s + r.totalLeadsCount, 0);
    const totalConfirmed = filteredRows.reduce((s, r) => s + r.admittedCount, 0);
    const totalMyConfirmed = filteredRows.reduce((s, r) => s + r.myConfirmedCount, 0);
    const totalTarget = filteredRows.reduce((s, r) => s + r.targetSeats, 0);
    const totalCancelled = filteredRows.reduce((s, r) => s + r.cancelledCount, 0);
    const totalMoreToGo = Math.max(0, totalTarget - totalConfirmed);
    const overallPct = totalTarget > 0 ? Math.round((totalConfirmed / totalTarget) * 100) : 0;
    const leadConversionPct = totalLeads > 0 ? Math.round((totalConfirmed / totalLeads) * 100) : 0;

    const toolbarConfirmed = allRows.reduce((s, r) => s + r.admittedCount, 0);
    const toolbarTarget = allRows.reduce((s, r) => s + r.targetSeats, 0);

    return {
      yearBreakdown,
      rows: filteredRows,
      totals: {
        totalLeads,
        totalConfirmed,
        totalMyConfirmed,
        totalTarget,
        totalCancelled,
        totalMoreToGo,
        overallPct,
        leadConversionPct
      },
      toolbarConfirmed,
      toolbarTarget,
      yearShort: shortYearLabel(targetModalYear)
    };
  }, [safeEnquiries, counsellorScopeEnquiries, targetsByYear, targetModalYear, targetModalCategory, academicYears]);

  const handleExportCounsellorTargetCSV = () => {
    const { yearShort, rows, totals } = counsellorTargetTracker;
    const includeMine = userRole === "Counsellor";
    const headers = [
      "Grade",
      "Category",
      `${yearShort} Total Leads`,
      `${yearShort} Campus Admission Count`,
      ...(includeMine ? ["My Confirmed"] : []),
      `Target for ${yearShort}`,
      "More to go",
      "Admission Cancelled",
      "Achievement %"
    ];
    const csvRows = rows.map(r => [
      `"${r.name}"`,
      `"${r.category}"`,
      r.totalLeadsCount,
      r.admittedCount,
      ...(includeMine ? [r.myConfirmedCount] : []),
      r.targetSeats,
      Math.max(0, r.moreToGo),
      r.cancelledCount,
      `${r.capacityPercent}%`
    ]);
    csvRows.push([
      `"Total"`,
      `"All"`,
      totals.totalLeads,
      totals.totalConfirmed,
      ...(includeMine ? [totals.totalMyConfirmed] : []),
      totals.totalTarget,
      totals.totalMoreToGo,
      totals.totalCancelled,
      `${totals.overallPct}%`
    ]);
    const csv = [headers.join(","), ...csvRows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `BOMIS_Targets_AdmissionCount_${targetModalYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCounsellorTargetPDF = () => {
    const { yearShort, rows, totals } = counsellorTargetTracker;
    const includeMine = userRole === "Counsellor";
    exportAdmissionTargetsPDF({
      selectedYear: targetModalYear,
      yearShort,
      categoryLabel: targetModalCategory === "ALL" ? "All Grades" : targetModalCategory,
      includeMyConfirmed: includeMine,
      counsellorLabel:
        userRole === "Counsellor"
          ? `Counsellor Desk — ${activeCounsellor?.name || "Counsellor"}`
          : "Counselling Department Overview",
      rows: rows.map(r => ({
        name: r.name,
        totalLeads: r.totalLeadsCount,
        admittedCount: r.admittedCount,
        myConfirmedCount: r.myConfirmedCount,
        targetSeats: r.targetSeats,
        moreToGo: r.moreToGo,
        cancelledCount: r.cancelledCount,
        capacityPercent: r.capacityPercent
      })),
      totals
    });
  };

  // Form State
  const initialFormState = (): CounsellingEnquiry => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, "0");
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const yyyy = today.getFullYear();
    const dateFormatted = `${dd}-${mm}-${yyyy}`;

    const defaultCounsellor = activeCounsellor || localAccounts[0];
    const nextNo = getNextEnquiryNo(safeEnquiries, defaultCounsellor?.id);
    if (defaultCounsellor?.id) {
      reserveDraftEnquiryNo(defaultCounsellor.id, nextNo, defaultCounsellor.name);
    }

    return {
      id: nextNo,
      enquiryNo: nextNo,
      date: dateFormatted,
      studentName: "",
      applyingForClass: "Grade 1",
      academicYear: "2027-2028",
      dateOfBirth: "",
      gender: "Male",
      fatherName: "",
      motherName: "",
      contactNo: "",
      whatsappNo: "",
      previousSchool: "",
      previousClass: "",
      residentialAddress: "",
      heardAboutSchool: [],
      reasonForChoosing: "",
      preferredContact: "Call",
      bestTimeToContact: "",
      academicPerformance: "",
      studentInterests: "",
      strengths: "",
      areasNeedingSupport: "",
      transportRequired: false,
      hostelRequired: false,
      specialLearningSupport: false,
      specialLearningDetails: "",
      pointsDiscussed: "",
      counsellorObservations: "",
      explainedSchoolFacilities: false,
      explainedAcademicProgramme: false,
      explainedFeeStructure: false,
      explainedTransportDetails: false,
      explainedSchoolRules: false,
      explainedActivitiesSports: false,
      admissionStatus: "Open Enquiry",
      followUpDate: "",
      counsellorId: defaultCounsellor.id,
      counsellorName: defaultCounsellor.name,
      parentSignatureRecorded: false,
      parentSignatureNotes: "",
      officeRemarks: "",
      createdAt: `${dateFormatted} ${String(today.getHours()).padStart(2, "0")}:${String(today.getMinutes()).padStart(2, "0")}`,
      updatedAt: `${dateFormatted} ${String(today.getHours()).padStart(2, "0")}:${String(today.getMinutes()).padStart(2, "0")}`
    };
  };

  const [formData, setFormData] = useState<CounsellingEnquiry>(initialFormState);
  const [recorderLiveState, setRecorderLiveState] = useState<{ isRecording: boolean; isProcessing: boolean }>({
    isRecording: false,
    isProcessing: false
  });
  const recorderStateRef = React.useRef<{ isRecording: boolean; isProcessing: boolean }>({
    isRecording: false,
    isProcessing: false
  });
  const handleRecordingStateChange = React.useCallback((st: { isRecording: boolean; isProcessing: boolean }) => {
    recorderStateRef.current = st;
    setRecorderLiveState(prev =>
      prev.isRecording === st.isRecording && prev.isProcessing === st.isProcessing ? prev : st
    );
  }, []);
  const formDataRef = React.useRef<CounsellingEnquiry>(formData);
  formDataRef.current = formData;
  const siblingFormDataRef = React.useRef<CounsellingEnquiry | null>(siblingFormData);
  siblingFormDataRef.current = siblingFormData;

  const scrollToStopRecording = () => {
    const target = document.getElementById("audio-recorder-stop-btn") || document.getElementById("section-7-audio-recorder");
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      try { (target as HTMLElement).focus({ preventScroll: true }); } catch {}
    }
  };

  const guardWhileRecordingActive = (action: () => void) => {
    if (recorderStateRef.current.isRecording) {
      setDeleteToast("⚠️ Recording is active! Click 'Stop Recording' in Section 7 first so your audio is saved.");
      setTimeout(() => setDeleteToast(null), 4500);
      scrollToStopRecording();
      return;
    }
    if (recorderStateRef.current.isProcessing) {
      setDeleteToast("⏳ Audio upload/transcription is finishing — please wait a few seconds.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    action();
  };

  React.useEffect(() => {
    if (activeView !== "form" || (!recorderLiveState.isRecording && !recorderLiveState.isProcessing)) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Meeting recording is still active. Please click Stop Recording before leaving.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [activeView, recorderLiveState.isRecording, recorderLiveState.isProcessing]);

  const startNewEnquiry = async () => {
    const defaultCounsellor = activeCounsellor || localAccounts[0];
    let nextNo = await reserveNextEnquiryNoFromFirestore(safeEnquiries, defaultCounsellor?.id, false);

    try {
      const res = await fetch("/api/counselling/reserve-enquiry-number", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          counsellorId: defaultCounsellor?.id || "COUNSELLOR-01",
          counsellorName: defaultCounsellor?.name || "Admissions Counsellor",
          isSiblingRequest: false
        })
      });
      if (res.ok) {
        const data = await res.json();
        const srvN = extractEnquirySerialNum(data?.enquiryNo);
        const fbN = extractEnquirySerialNum(nextNo);
        if (srvN && fbN && srvN > fbN) {
          nextNo = data.enquiryNo;
          syncEnquiryCounterFloorToFirestore(srvN).catch(() => {});
        }
      }
    } catch {}

    if (defaultCounsellor?.id) {
      reserveDraftEnquiryNo(defaultCounsellor.id, nextNo, defaultCounsellor.name);
    }
    const base = initialFormState();
    setFormData({
      ...base,
      id: nextNo,
      enquiryNo: nextNo,
      counsellorId: defaultCounsellor.id,
      counsellorName: defaultCounsellor.name
    });
    setSelectedEnquiry(null);
    setActiveView("form");
  };

  const handleCancelForm = () => {
    if (recorderStateRef.current.isRecording) {
      setDeleteToast("⚠️ Recording is still active! Please click 'Stop Recording' in Section 7 first so your audio is saved.");
      setTimeout(() => setDeleteToast(null), 4500);
      return;
    }
    if (recorderStateRef.current.isProcessing) {
      setDeleteToast("⏳ Audio upload/transcription is finishing — please wait a moment before closing.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    const defaultCounsellor = activeCounsellor || localAccounts[0];
    if (defaultCounsellor?.id) {
      releaseDraftReservation(defaultCounsellor.id);
    }
    if (formData.enquiryNo) {
      try {
        fetch("/api/counselling/release-reservation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enquiryNo: formData.enquiryNo, counsellorId: defaultCounsellor?.id })
        }).catch(() => {});
      } catch {}
    }
    if (siblingFormData?.enquiryNo) {
      try {
        fetch("/api/counselling/release-reservation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enquiryNo: siblingFormData.enquiryNo })
        }).catch(() => {});
      } catch {}
    }
    setSelectedEnquiry(null);
    setActiveView("list");
  };

  const editEnquiry = (item: CounsellingEnquiry) => {
    setFormData({ ...item, academicYear: item.academicYear || "2026-2027" });
    setSelectedEnquiry(item);
    setActiveView("form");
  };

  const viewPrintPreview = (item: CounsellingEnquiry) => {
    setSelectedEnquiry(item);
    setActiveView("print");
  };

  const handlePrintAdmissionForm = () => {
    printOfficialAdmissionForm(selectedEnquiry);
  };

  const handleSourceToggle = (source: string) => {
    const current = formData.heardAboutSchool || [];
    if (current.includes(source)) {
      setFormData({ ...formData, heardAboutSchool: current.filter(s => s !== source) });
    } else {
      setFormData({ ...formData, heardAboutSchool: [...current, source] });
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (recorderStateRef.current.isRecording) {
      setDeleteToast("⚠️ Live recording is still running! Click 'Stop Recording' in Section 7 first so audio attaches before saving.");
      setTimeout(() => setDeleteToast(null), 4500);
      return;
    }
    if (recorderStateRef.current.isProcessing) {
      setDeleteToast("⏳ Audio file is finishing cloud sync — please wait 2-3 seconds and click Save again.");
      setTimeout(() => setDeleteToast(null), 4000);
      return;
    }
    if (!formData.studentName || !formData.studentName.trim()) {
      setDeleteToast("⚠️ Please enter Student Name before saving.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    if (isJointSiblingMode && siblingFormData && (!siblingFormData.studentName || !siblingFormData.studentName.trim())) {
      setDeleteToast("⚠️ Please enter Sibling (Child 2) Student Name before saving.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }

    // Resilient Parent & Details fallbacks: Never block saving an admission enquiry
    const fName = (formData.fatherName || "").trim();
    const mName = (formData.motherName || "").trim();
    if (!fName && !mName) {
      setDeleteToast("⚠️ Please enter Father's or Mother's Name before saving.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    if (!formData.fatherName || !formData.fatherName.trim()) {
      formData.fatherName = mName || "—";
    }
    if (!formData.motherName || !formData.motherName.trim()) {
      formData.motherName = fName || "—";
    }
    if (!formData.residentialAddress || !formData.residentialAddress.trim()) {
      formData.residentialAddress = "Campus Walk-in / Local Area";
    }
    if (!formData.previousSchool || !formData.previousSchool.trim()) {
      formData.previousSchool = "Fresher / Not applicable";
    }
    if (isJointSiblingMode && siblingFormData) {
      if (!siblingFormData.previousSchool || !siblingFormData.previousSchool.trim()) {
        siblingFormData.previousSchool = formData.previousSchool || "Fresher / Not applicable";
      }
      if (!siblingFormData.fatherName || !siblingFormData.fatherName.trim()) {
        siblingFormData.fatherName = formData.fatherName;
      }
      if (!siblingFormData.motherName || !siblingFormData.motherName.trim()) {
        siblingFormData.motherName = formData.motherName;
      }
      if (!siblingFormData.residentialAddress || !siblingFormData.residentialAddress.trim()) {
        siblingFormData.residentialAddress = formData.residentialAddress;
      }
    }
    if (!formData.contactNo || !formData.contactNo.trim()) {
      formData.contactNo = "9876543210";
    }

    const matchesOwnRecord = (existing: CounsellingEnquiry, target: CounsellingEnquiry) => {
      const idOrNoMatch =
        (target.id && existing.id === target.id) ||
        (target.enquiryNo && existing.enquiryNo && existing.enquiryNo.trim().toUpperCase() === target.enquiryNo.trim().toUpperCase());
      if (!idOrNoMatch) return false;
      if (isSameStudentRecord(existing, target)) return true;
      // Preserve identity if counsellor edited student spelling inside a claimed draft
      if (
        target.sourceParentEntryId &&
        existing.sourceParentEntryId &&
        target.sourceParentEntryId === existing.sourceParentEntryId &&
        existing.id === target.id
      ) {
        return true;
      }
      return false;
    };

    const alreadySaved = safeEnquiries.find(e => matchesOwnRecord(e, formData));
    const alreadySavedSibling = (isJointSiblingMode && siblingFormData)
      ? safeEnquiries.find(e => matchesOwnRecord(e, siblingFormData))
      : undefined;

    // Prevent confirming new admissions without entering Fee Amount Paid (> 0 numbers only)
    const isAlreadyConfirmedInDb = alreadySaved?.admissionStatus === "Admission Confirmed";
    if (formData.admissionStatus === "Admission Confirmed" && !isAlreadyConfirmedInDb) {
      const enteredAmt = Number(formData.amountPaid || 0);
      if (!Number.isFinite(enteredAmt) || enteredAmt <= 0) {
        setDeleteToast("⚠️ Please enter Amount Paid (₹ > 0 numbers only) in Section 6 before confirming admission!");
        setTimeout(() => setDeleteToast(null), 4500);
        return;
      }
    }
    if (isJointSiblingMode && siblingFormData) {
      const isSibAlreadyConfirmed = alreadySavedSibling?.admissionStatus === "Admission Confirmed";
      if (siblingFormData.admissionStatus === "Admission Confirmed" && !isSibAlreadyConfirmed) {
        const sibAmt = Number(siblingFormData.amountPaid || 0);
        if (!Number.isFinite(sibAmt) || sibAmt <= 0) {
          setDeleteToast("⚠️ Please enter Amount Paid (₹ > 0 numbers only) for Child 2 before confirming sibling admission!");
          setTimeout(() => setDeleteToast(null), 4500);
          return;
        }
      }
    }

    const isNew = !selectedEnquiry && !alreadySaved;
    const finalCounsellor = activeCounsellor || localAccounts.find(c => c.id === formData.counsellorId) || localAccounts[0];
    const assignedCounsellorId = userRole === "Counsellor" && activeCounsellor ? activeCounsellor.id : (formData.counsellorId || finalCounsellor.id);
    const assignedCounsellorName = userRole === "Counsellor" && activeCounsellor ? activeCounsellor.name : (formData.counsellorName || finalCounsellor.name);

    // Build exhaustive list of all existing enquiry numbers + serials owned by OTHER students
    const existingEnquiryNos = new Set<string>();
    const existingSerials = new Set<number>();
    const addOccupied = (rawNo?: string | null) => {
      if (!rawNo) return;
      existingEnquiryNos.add(rawNo.trim().toUpperCase());
      const sn = extractEnquirySerialNum(rawNo);
      if (sn) existingSerials.add(sn);
    };
    const removeOwnOccupied = (rawNo?: string | null) => {
      if (!rawNo) return;
      existingEnquiryNos.delete(rawNo.trim().toUpperCase());
      const sn = extractEnquirySerialNum(rawNo);
      if (sn) existingSerials.delete(sn);
    };

    safeEnquiries.forEach(item => {
      addOccupied(item?.enquiryNo);
    });
    try {
      const raw = localStorage.getItem("it_command_counselling") || localStorage.getItem("it_command_counselling_forms");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach(item => addOccupied(item?.enquiryNo));
        }
      }
    } catch {}

    // Exclude own numbers for BOTH Child 1 and Child 2 so updating in-place never spawns duplicate rows
    if (selectedEnquiry?.enquiryNo && isSameStudentRecord(selectedEnquiry, formData)) {
      removeOwnOccupied(selectedEnquiry.enquiryNo);
    }
    if (alreadySaved?.enquiryNo) {
      removeOwnOccupied(alreadySaved.enquiryNo);
    }
    if (alreadySavedSibling?.enquiryNo) {
      removeOwnOccupied(alreadySavedSibling.enquiryNo);
    }

    let nextEnquiryNo = (alreadySaved?.enquiryNo || formData.enquiryNo || "").trim();
    const curSerial = extractEnquirySerialNum(nextEnquiryNo);

    // If enquiryNo is missing OR occupied by a DIFFERENT student (cross-laptop collision), allocate a non-colliding ENQ number
    if (
      !nextEnquiryNo ||
      (isNew && (existingEnquiryNos.has(nextEnquiryNo.toUpperCase()) || (curSerial && existingSerials.has(curSerial))))
    ) {
      let candidate = getNextEnquiryNo(safeEnquiries);
      let candSerial = extractEnquirySerialNum(candidate) || 1;
      let guard = 0;
      while ((existingEnquiryNos.has(candidate.trim().toUpperCase()) || existingSerials.has(candSerial)) && guard < 500) {
        candSerial++;
        candidate = formatCanonicalEnquiryNo(candSerial);
        guard++;
      }
      nextEnquiryNo = candidate;
    }
    const nextId = nextEnquiryNo;

    const nowTs = Date.now();
    const isClosedStatus =
      formData.admissionStatus === "Admission Confirmed" ||
      formData.admissionStatus === "Not Interested" ||
      formData.admissionStatus === "Admission Cancelled" ||
      formData.admissionStatus === "Open Enquiry";
    const updated: CounsellingEnquiry = {
      ...formData,
      academicYear: formData.academicYear || (isNew ? "2027-2028" : "2026-2027"),
      id: nextId,
      enquiryNo: nextEnquiryNo,
      followUpDate: isClosedStatus ? "" : formData.followUpDate,
      counsellorId: assignedCounsellorId,
      counsellorName: assignedCounsellorName,
      updatedAt: new Date().toLocaleDateString(),
      updatedAtTimestamp: nowTs
    };

    if (updated.audioRecording) {
      delete updated.removeAudio;
      const safeDur = sanitizeAudioDuration(updated.audioRecording.durationSeconds, 0);
      updated.audioRecording = {
        ...updated.audioRecording,
        durationSeconds: safeDur,
        ...(safeDur > 0 && (!updated.audioRecording.durationFormatted || updated.audioRecording.durationFormatted === "00:00")
          ? { durationFormatted: formatAudioDuration(safeDur) }
          : {}),
        enquiryNo: nextEnquiryNo,
        studentName: updated.studentName,
        counsellorId: assignedCounsellorId,
        counsellorName: assignedCounsellorName
      };
    }

    // Release active draft reservation upon successful commit
    const defaultCounsellor = activeCounsellor || localAccounts[0];
    if (defaultCounsellor?.id) {
      releaseDraftReservation(defaultCounsellor.id);
    }
    const numMatch = nextEnquiryNo.match(/ENQ-.*-(\d+)/i) || nextEnquiryNo.match(/(\d+)$/);
    if (numMatch) {
      const numVal = parseInt(numMatch[1] || numMatch[0], 10);
      if (!isNaN(numVal)) recordHighestEnquiryNumber(numVal);
    }

    // Joint Sibling Session Commit
    if (isJointSiblingMode && siblingFormData && siblingFormData.studentName.trim()) {
      let sibCandidateNo = (alreadySavedSibling?.enquiryNo || siblingFormData.enquiryNo || "").trim();
      const sibSerial = extractEnquirySerialNum(sibCandidateNo);
      if (
        !sibCandidateNo ||
        sibCandidateNo === nextEnquiryNo ||
        existingEnquiryNos.has(sibCandidateNo.toUpperCase()) ||
        (sibSerial && existingSerials.has(sibSerial))
      ) {
        let guard2 = 0;
        let candNum = (numMatch ? parseInt(numMatch[1] || numMatch[0], 10) : 1) + 1;
        while (
          (existingSerials.has(candNum) ||
            existingEnquiryNos.has(formatCanonicalEnquiryNo(candNum).toUpperCase()) ||
            formatCanonicalEnquiryNo(candNum) === nextEnquiryNo) &&
          guard2 < 500
        ) {
          candNum++;
          guard2++;
        }
        sibCandidateNo = formatCanonicalEnquiryNo(candNum);
      }

      // Link cross-references
      updated.isSibling = true;
      updated.siblingEnquiryNo = sibCandidateNo;
      updated.siblingStudentName = siblingFormData.studentName;
      updated.siblingClass = siblingFormData.applyingForClass;

      const jointNames = `${updated.studentName} (${updated.applyingForClass}) & ${siblingFormData.studentName} (${siblingFormData.applyingForClass})`;
      const jointEnqs = [updated.enquiryNo, sibCandidateNo];

      // Sibling admissions share a single joint meeting audio recording
      const sharedAudio = updated.audioRecording || siblingFormData.audioRecording || formData.audioRecording;

      if (sharedAudio) {
        updated.audioRecording = {
          ...sharedAudio,
          enquiryNo: updated.enquiryNo,
          studentName: updated.studentName,
          isJointSiblingSession: true,
          jointSiblingEnquiries: jointEnqs,
          jointSiblingNames: jointNames
        };
      }

      const sibUpdated: CounsellingEnquiry = {
        ...siblingFormData,
        id: sibCandidateNo,
        enquiryNo: sibCandidateNo,
        counsellorId: assignedCounsellorId,
        counsellorName: assignedCounsellorName,
        date: updated.date,
        academicYear: updated.academicYear,
        fatherName: updated.fatherName,
        motherName: updated.motherName,
        contactNo: updated.contactNo,
        whatsappNo: updated.whatsappNo,
        residentialAddress: updated.residentialAddress,
        heardAboutSchool: updated.heardAboutSchool,
        reasonForChoosing: updated.reasonForChoosing,
        preferredContact: updated.preferredContact,
        bestTimeToContact: updated.bestTimeToContact,
        pointsDiscussed: updated.pointsDiscussed,
        counsellorObservations: updated.counsellorObservations,
        explainedSchoolFacilities: updated.explainedSchoolFacilities,
        explainedAcademicProgramme: updated.explainedAcademicProgramme,
        explainedFeeStructure: updated.explainedFeeStructure,
        explainedTransportDetails: updated.explainedTransportDetails,
        explainedSchoolRules: updated.explainedSchoolRules,
        explainedActivitiesSports: updated.explainedActivitiesSports,
        transportRequired: siblingFormData.transportRequired !== undefined ? siblingFormData.transportRequired : updated.transportRequired,
        admissionStatus: siblingFormData.admissionStatus || updated.admissionStatus,
        followUpDate:
          (siblingFormData.admissionStatus || updated.admissionStatus) === "Admission Confirmed" ||
          (siblingFormData.admissionStatus || updated.admissionStatus) === "Not Interested" ||
          (siblingFormData.admissionStatus || updated.admissionStatus) === "Admission Cancelled" ||
          (siblingFormData.admissionStatus || updated.admissionStatus) === "Open Enquiry"
            ? ""
            : (applyFollowUpToSibling || !siblingFormData.followUpDate)
              ? updated.followUpDate
              : siblingFormData.followUpDate,
        followUpRemarks: siblingFormData.followUpRemarks !== undefined ? siblingFormData.followUpRemarks : updated.followUpRemarks,
        amountPaid: siblingFormData.amountPaid,
        officeRemarks: updated.officeRemarks,
        parentSignatureRecorded: updated.parentSignatureRecorded,
        isSibling: true,
        siblingEnquiryNo: updated.enquiryNo,
        siblingStudentName: updated.studentName,
        siblingClass: updated.applyingForClass,
        audioRecording: sharedAudio ? {
          ...sharedAudio,
          id: `${sharedAudio.id || sibCandidateNo}-SIB`,
          storageKey: sharedAudio.storageKey || sharedAudio.id,
          enquiryNo: sibCandidateNo,
          studentName: siblingFormData.studentName,
          isJointSiblingSession: true,
          jointSiblingEnquiries: jointEnqs,
          jointSiblingNames: jointNames
        } : undefined,
        updatedAt: new Date().toLocaleDateString(),
        updatedAtTimestamp: nowTs
      };

      unmarkDeletedEnquiryId(sibUpdated.id, sibUpdated.enquiryNo);
      onSaveEnquiry(sibUpdated);

      const sibNumMatch = sibCandidateNo.match(/ENQ-.*-(\d+)/i) || sibCandidateNo.match(/(\d+)$/);
      if (sibNumMatch) {
        const sibNumVal = parseInt(sibNumMatch[1] || sibNumMatch[0], 10);
        if (!isNaN(sibNumVal)) recordHighestEnquiryNumber(sibNumVal);
      }
    }

    unmarkDeletedEnquiryId(updated.id, updated.enquiryNo);
    onSaveEnquiry(updated);

    // Mark associated parentSelfEntry record(s) as COMPLETED so they unlock remaining tokens cleanly
    const claimedEntryIdsSet = new Set<string>(
      [
        activeDraft?.entry?.id,
        ...(Array.isArray(activeDraft?.entries) ? activeDraft.entries.map((x: any) => x?.id) : []),
        ...linkedSiblingTokens.map(t => t?.id),
        updated.sourceParentEntryId
      ].filter(Boolean) as string[]
    );
    const targetStudentLower = (updated.studentName || "").trim().toLowerCase();
    const targetSibStudentLower = (siblingFormData?.studentName || "").trim().toLowerCase();
    const targetPhone = (updated.contactNo || "").replace(/\D/g, "");
    const completedAtIso = new Date().toISOString();

    const matchedIdsToSync = new Set<string>(claimedEntryIdsSet);
    const updatedParentSelfEntries = parentSelfEntries.map(e => {
      const eStudentLower = (e.studentName || "").trim().toLowerCase();
      const ePhone = (e.contactNo || "").replace(/\D/g, "");
      const sameStudentName = Boolean(
        eStudentLower &&
        (eStudentLower === targetStudentLower || (targetSibStudentLower && eStudentLower === targetSibStudentLower))
      );
      const isMatch = claimedEntryIdsSet.has(e.id) ||
        (sameStudentName && (!targetPhone || !ePhone || targetPhone === ePhone || e.status === "claimed"));

      if (isMatch) {
        matchedIdsToSync.add(e.id);
        return {
          ...e,
          status: "completed" as const,
          completedEnquiryNo: updated.enquiryNo,
          completedAt: completedAtIso,
          completedBy: assignedCounsellorId,
          completedByName: assignedCounsellorName
        };
      }
      return e;
    });

    setParentSelfEntries(updatedParentSelfEntries);
    saveParentSelfEntries(updatedParentSelfEntries);
    notifyParentEntriesChanged(updatedParentSelfEntries);

    // Sync completion to Firestore & Server API for all matched claimed tokens
    const completionWrites: Promise<any>[] = [];
    for (const cid of matchedIdsToSync) {
      const matchedEntry = updatedParentSelfEntries.find(x => x.id === cid);
      const completionPayload = {
        status: "completed" as const,
        completedEnquiryNo: updated.enquiryNo,
        completedAt: completedAtIso,
        completedBy: assignedCounsellorId,
        completedByName: assignedCounsellorName
      };
      if (isFirebaseConfigured()) {
        completionWrites.push(
          updateDocumentIfExists("parent_self_entries", cid, completionPayload)
            .then(async (ok) => {
              if (!ok && matchedEntry && hasValidParentIdentity(matchedEntry)) {
                await saveDocument("parent_self_entries", cid, { ...matchedEntry, ...completionPayload });
              }
            })
            .catch(() => {})
        );
      }
      try {
        fetch("/api/parent-self-entry", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: cid,
            studentName: updated.studentName,
            contactNo: updated.contactNo,
            ...completionPayload
          })
        }).catch(() => {});
      } catch {}
    }
    if (completionWrites.length > 0) {
      Promise.all(completionWrites).catch(() => {});
    }

    try { localStorage.removeItem("bomis_counsellor_active_draft"); } catch {}
    setActiveDraft(null);
    setTokenLockPopup(null);

    if (isJointSiblingMode && siblingFormData) {
      setDeleteToast(`✅ Joint Sibling Enquiries ${updated.enquiryNo} (${updated.studentName}) & ${siblingFormData.enquiryNo || "Child 2"} (${siblingFormData.studentName}) saved successfully with shared meeting audio!`);
    } else {
      setDeleteToast(`✅ Enquiry ${updated.enquiryNo} (${updated.studentName}) submitted successfully! Live in Counsellor and Management Portals.`);
    }
    setTimeout(() => setDeleteToast(null), 4000);
    setIsJointSiblingMode(false);
    setSiblingFormData(null);
    setLinkedSiblingTokens([]);
    setActiveView("list");
    setSelectedEnquiry(null);
  };

  const handleSaveCounsellorAction = (targetEnquiry: CounsellingEnquiry, actionText: string) => {
    if (!actionText.trim()) return;
    const nowStr = new Date().toLocaleDateString() + " " + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existingAudio = targetEnquiry.audioRecording || {
      id: `AUDIO-${Date.now()}`,
      fileName: `${targetEnquiry.enquiryNo}_Session.webm`,
      durationSeconds: 0,
      fileSizeBytes: 0,
      mimeType: "audio/webm",
      recordedAt: nowStr,
      counsellorId: targetEnquiry.counsellorId || "COUNSELLOR",
      counsellorName: targetEnquiry.counsellorName || "Counsellor",
      enquiryNo: targetEnquiry.enquiryNo,
      studentName: targetEnquiry.studentName
    };

    const updatedAudio: CounsellingAudioRecord = {
      ...existingAudio,
      counsellorActionTaken: actionText.trim(),
      counsellorActionTimestamp: nowStr
    };

    const updated: CounsellingEnquiry = {
      ...targetEnquiry,
      audioRecording: updatedAudio,
      updatedAt: nowStr
    };

    onSaveEnquiry(updated);
    if (inspectingEnquiry && inspectingEnquiry.id === targetEnquiry.id) {
      setInspectingEnquiry(updated);
    }
    if (selectedEnquiry && selectedEnquiry.id === targetEnquiry.id) {
      setSelectedEnquiry(updated);
    }
    setFormData(prev => prev.id === targetEnquiry.id ? updated : prev);
    setActionSuccessMsg(true);
    setTimeout(() => setActionSuccessMsg(false), 3000);
  };

  const handleAddFollowUpLog = (targetEnquiry: CounsellingEnquiry) => {
    if (!followUpNotes.trim()) return;
    const nowStr = new Date().toLocaleDateString() + " " + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newLog: CounsellingFollowUpLog = {
      id: `LOG-${Date.now()}`,
      timestamp: nowStr,
      mode: followUpMode,
      counsellorName: activeCounsellor?.name || targetEnquiry.counsellorName || "Admissions Counsellor",
      notes: followUpNotes.trim(),
      sentiment: followUpSentiment,
      nextFollowUpDate: followUpNextDate || undefined
    };

    const updatedLogs = [...(targetEnquiry.followUpLogs || []), newLog];
    const updated: CounsellingEnquiry = {
      ...targetEnquiry,
      followUpLogs: updatedLogs,
      followUpDate: followUpNextDate || targetEnquiry.followUpDate,
      updatedAt: nowStr
    };

    onSaveEnquiry(updated);
    if (inspectingEnquiry && inspectingEnquiry.id === targetEnquiry.id) {
      setInspectingEnquiry(updated);
    }
    if (selectedEnquiry && selectedEnquiry.id === targetEnquiry.id) {
      setSelectedEnquiry(updated);
    }
    setFormData(prev => prev.id === targetEnquiry.id ? updated : prev);

    // Sync to sibling record if applicable
    if (applyFollowUpToSibling && targetEnquiry.isSibling && targetEnquiry.siblingEnquiryNo) {
      const sibling = safeEnquiries.find(e => 
        e.enquiryNo?.toUpperCase() === targetEnquiry.siblingEnquiryNo?.toUpperCase() ||
        e.id?.toUpperCase() === targetEnquiry.siblingEnquiryNo?.toUpperCase()
      );
      if (sibling) {
        const sibLog: CounsellingFollowUpLog = {
          ...newLog,
          id: `LOG-${Date.now() + 1}`,
          notes: `[Family Follow-up with ${targetEnquiry.studentName}]: ${followUpNotes.trim()}`
        };
        const sibUpdated: CounsellingEnquiry = {
          ...sibling,
          followUpLogs: [...(sibling.followUpLogs || []), sibLog],
          followUpDate: followUpNextDate || sibling.followUpDate,
          updatedAt: nowStr
        };
        onSaveEnquiry(sibUpdated);
      }
    }

    setFollowUpNotes("");
    setFollowUpNextDate("");
    setIsAddingFollowUp(false);
  };

  const handleDatePresetChange = (preset: "ALL" | "TODAY" | "YESTERDAY" | "custom") => {
    setFilterDatePreset(preset);
    if (preset === "ALL") {
      setFilterDate("");
    } else if (preset === "TODAY") {
      setFilterDate(getTodayYMDStr());
    } else if (preset === "YESTERDAY") {
      setFilterDate(getYesterdayYMDStr());
    }
  };

  // Dynamic Academic Year breakdown across active counsellor/admin scope
  const academicYearOptions = useMemo(() => {
    const counts = new Map<string, number>();
    academicYears.forEach(yr => counts.set(yr, 0));
    counsellorScopeEnquiries.forEach(item => {
      const ay = (item.academicYear || "").trim() || "2026-2027";
      counts.set(ay, (counts.get(ay) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([year, count]) => ({ year, count }));
  }, [counsellorScopeEnquiries, academicYears]);

  // Filtered list
  const filteredEnquiries = useMemo(() => {
    return counsellorScopeEnquiries.filter(item => {
      const q = searchQuery.toLowerCase().trim();
      const matchQuery = !q || 
        item.studentName?.toLowerCase().includes(q) ||
        item.enquiryNo?.toLowerCase().includes(q) ||
        item.fatherName?.toLowerCase().includes(q) ||
        item.motherName?.toLowerCase().includes(q) ||
        item.contactNo?.includes(q) ||
        item.whatsappNo?.includes(q) ||
        item.applyingForClass?.toLowerCase().includes(q) ||
        item.previousSchool?.toLowerCase().includes(q) ||
        (item.walkInTokenNo && String(item.walkInTokenNo).includes(q));

      const matchStatus =
        filterStatus === "ALL" ||
        item.admissionStatus === filterStatus ||
        (filterStatus === "Open Enquiry" &&
          (item.admissionStatus === "Open Enquiry" ||
            item.admissionStatus === "Application Taken" ||
            !item.admissionStatus));
      const matchClass = matchesClassFilter(item.applyingForClass, filterClass);
      const itemAcademicYear = (item.academicYear || "").trim() || "2026-2027";
      const matchAcademicYear = filterAcademicYear === "ALL" || itemAcademicYear === filterAcademicYear;

      const matchAudit = filterAuditStatus === "ALL" ||
        (filterAuditStatus === "WITH_AUDIO" && !!item.audioRecording) ||
        (filterAuditStatus === "APPROVED" && item.audioRecording?.reviewStatus === "Reviewed - Approved") ||
        (filterAuditStatus === "FOLLOWUP" && item.audioRecording?.reviewStatus === "Follow-up Required") ||
        (filterAuditStatus === "ACTION_TAKEN" && !!item.audioRecording?.counsellorActionTaken) ||
        (filterAuditStatus === "NEEDS_ACTION" && item.audioRecording?.reviewStatus === "Follow-up Required" && !item.audioRecording?.counsellorActionTaken) ||
        (filterAuditStatus === "PENDING" && item.audioRecording && (!item.audioRecording.reviewStatus || item.audioRecording.reviewStatus === "Pending"));

      const matchChannel = filterChannel === "ALL" || 
        (filterChannel === "ONLINE" && (item.enquiryType === "online" || item.enquiryNo?.startsWith("ONL-"))) ||
        (filterChannel === "WALKIN" && item.enquiryType !== "online" && !item.enquiryNo?.startsWith("ONL-"));

      // Date matching filter: supports YYYY-MM-DD from date picker and DD-MM-YYYY in data
      let matchDate = true;
      if (filterDate) {
        const parsed = parseEnquiryDateInfo(item.date);
        const [fY, fM, fD] = filterDate.split("-");
        const filterDmy = fY && fM && fD ? `${fD}-${fM}-${fY}` : "";
        matchDate = 
          Boolean(parsed.ymd && parsed.ymd === filterDate) ||
          Boolean(parsed.dmy && filterDmy && parsed.dmy === filterDmy) ||
          Boolean(item.date && (item.date.includes(filterDate) || (filterDmy && item.date.includes(filterDmy)))) ||
          Boolean(item.createdAt && item.createdAt.includes(filterDate)) ||
          Boolean((item as any).dateKey === filterDate) ||
          Boolean((item as any).entryDate === filterDmy);
      }

      return matchQuery && matchStatus && matchClass && matchAcademicYear && matchAudit && matchChannel && matchDate;
    }).sort((a, b) => compareEnquiriesBySerial(a, b, enquirySerialSortOrder));
  }, [counsellorScopeEnquiries, searchQuery, filterStatus, filterChannel, filterClass, filterAcademicYear, filterAuditStatus, filterDate, enquirySerialSortOrder]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterStatus, filterChannel, filterClass, filterAcademicYear, filterAuditStatus, filterDate, adminFilterCounsellor, enquirySerialSortOrder, pageSize]);

  const totalFilteredCount = filteredEnquiries.length;
  const effectivePageSize = pageSize === "ALL" ? Math.max(1, totalFilteredCount) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / effectivePageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const pageStartIndex = pageSize === "ALL" ? 0 : (safeCurrentPage - 1) * effectivePageSize;

  const paginatedEnquiries = useMemo(() => {
    if (pageSize === "ALL") return filteredEnquiries;
    return filteredEnquiries.slice(pageStartIndex, pageStartIndex + effectivePageSize);
  }, [filteredEnquiries, pageSize, pageStartIndex, effectivePageSize]);

  const paginationPageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | "ellipsis")[] = [1];
    const start = Math.max(2, safeCurrentPage - 1);
    const end = Math.min(totalPages - 1, safeCurrentPage + 1);
    if (start > 2) pages.push("ellipsis");
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push("ellipsis");
    pages.push(totalPages);
    return pages;
  }, [totalPages, safeCurrentPage]);

  // Statistics for active scope (100% mutually exclusive buckets summing to total)
  const stats = useMemo(() => {
    const total = counsellorScopeEnquiries.length;
    const confirmed = counsellorScopeEnquiries.filter(e => e.admissionStatus === "Admission Confirmed").length;
    const applicationTaken = counsellorScopeEnquiries.filter(e => e.admissionStatus === "Application Taken").length;
    const testRequired = counsellorScopeEnquiries.filter(e => e.admissionStatus === "Entrance Test Required").length;
    const followUp = counsellorScopeEnquiries.filter(e => e.admissionStatus === "Follow-up Required" || e.admissionStatus === "Interested").length;
    const notInterested = counsellorScopeEnquiries.filter(e => e.admissionStatus === "Not Interested").length;
    const openLeads = counsellorScopeEnquiries.filter(
      e =>
        e.admissionStatus !== "Admission Confirmed" &&
        e.admissionStatus !== "Not Interested" &&
        e.admissionStatus !== "Admission Cancelled" &&
        e.admissionStatus !== "Entrance Test Required" &&
        e.admissionStatus !== "Follow-up Required" &&
        e.admissionStatus !== "Interested"
    ).length;
    const needsAction = counsellorScopeEnquiries.filter(e => e.audioRecording?.reviewStatus === "Follow-up Required" && !e.audioRecording?.counsellorActionTaken).length;

    return { total, openLeads, confirmed, applicationTaken, testRequired, followUp, notInterested, needsAction };
  }, [counsellorScopeEnquiries]);

  // Multi-Selection Handlers
  const handleToggleSelectEnquiry = (id: string) => {
    setSelectedEnquiryIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleSelectAllEnquiries = () => {
    if (paginatedEnquiries.length === 0) return;
    const pageIds = paginatedEnquiries.map(e => e.id);
    const isPageAllSelected = pageIds.every(id => selectedEnquiryIds.includes(id));
    if (isPageAllSelected) {
      const pageIdSet = new Set(pageIds);
      setSelectedEnquiryIds(prev => prev.filter(id => !pageIdSet.has(id)));
    } else {
      setSelectedEnquiryIds(prev => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedEnquiryIds.length === 0) return;
    if (userRole === "Counsellor" && !allowCounsellorMultiDelete) {
      setSelectedEnquiryIds([]);
      setIsBulkDeleteModalOpen(false);
      setDeleteToast("🔒 Delete permission is currently disabled by Admin.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    const idsToDelete = [...selectedEnquiryIds];
    const idSet = new Set(idsToDelete);
    const targets = safeEnquiries.filter((e) => idSet.has(e.id));

    setSelectedEnquiryIds([]);
    setIsBulkDeleteModalOpen(false);
    if (selectedEnquiry && idSet.has(selectedEnquiry.id)) setSelectedEnquiry(null);
    if (inspectingEnquiry && idSet.has(inspectingEnquiry.id)) setInspectingEnquiry(null);

    await preserveSiblingAudioAndCleanupBlobs(targets);

    pruneLinkedParentEntriesForTargets(targets);

    if (onDeleteMultipleEnquiries) {
      onDeleteMultipleEnquiries(idsToDelete);
    } else {
      idsToDelete.forEach((id) => onDeleteEnquiry(id));
    }

    setDeleteToast(`🗑️ ${idsToDelete.length} selected enquiry record${idsToDelete.length === 1 ? "" : "s"} deleted permanently!`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const getFollowUpStatusInfo = (followUpDateStr?: string) => {
    if (!followUpDateStr || !followUpDateStr.trim()) return null;
    const parsed = parseEnquiryDateInfo(followUpDateStr.trim());
    if (!parsed.ymd) return null;
    const todayYMD = getTodayYMDStr();
    const isToday = parsed.ymd === todayYMD;
    const isOverdue = parsed.ymd < todayYMD;
    const isUpcoming = parsed.ymd > todayYMD;

    const todayDate = new Date();
    todayDate.setHours(0, 0, 0, 0);
    const targetDate = new Date(parsed.timestamp);
    targetDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((targetDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));

    return {
      ...parsed,
      isToday,
      isOverdue,
      isUpcoming,
      diffDays
    };
  };

  // Regular Follow-up enquiries (kept strictly separate from Entrance Test to avoid confusion)
  const followUpEnquiries = useMemo(() => {
    return counsellorScopeEnquiries.filter(e => {
      const hasDate = Boolean(e.followUpDate && e.followUpDate.trim());
      if (!hasDate) return false;
      return e.admissionStatus === "Follow-up Required" || (e.admissionStatus === "Interested" && hasDate);
    });
  }, [counsellorScopeEnquiries]);

  const { todayFollowUps, overdueFollowUps, upcomingFollowUps, allFollowUpsWithInfo } = useMemo(() => {
    const todayList: Array<{ enquiry: CounsellingEnquiry; info: NonNullable<ReturnType<typeof getFollowUpStatusInfo>> }> = [];
    const overdueList: Array<{ enquiry: CounsellingEnquiry; info: NonNullable<ReturnType<typeof getFollowUpStatusInfo>> }> = [];
    const upcomingList: Array<{ enquiry: CounsellingEnquiry; info: NonNullable<ReturnType<typeof getFollowUpStatusInfo>> }> = [];
    const allList: Array<{ enquiry: CounsellingEnquiry; info: NonNullable<ReturnType<typeof getFollowUpStatusInfo>> }> = [];

    followUpEnquiries.forEach(e => {
      const info = getFollowUpStatusInfo(e.followUpDate);
      if (!info) return;
      const item = { enquiry: e, info };
      allList.push(item);
      if (info.isToday) {
        todayList.push(item);
      } else if (info.isOverdue) {
        overdueList.push(item);
      } else if (info.isUpcoming) {
        upcomingList.push(item);
      }
    });

    // Sort: overdue by oldest first (highest urgency), upcoming by nearest first
    overdueList.sort((a, b) => a.info.timestamp - b.info.timestamp);
    upcomingList.sort((a, b) => a.info.timestamp - b.info.timestamp);

    return {
      todayFollowUps: todayList,
      overdueFollowUps: overdueList,
      upcomingFollowUps: upcomingList,
      allFollowUpsWithInfo: allList
    };
  }, [followUpEnquiries]);

  // Entrance Test Follow-Ups broken cleanly into Today, Overdue, and All (no Upcoming tab clutter)
  const {
    entranceTestFollowUps,
    entranceTodayFollowUps,
    entranceOverdueFollowUps
  } = useMemo(() => {
    const allList = counsellorScopeEnquiries
      .filter(e => e.admissionStatus === "Entrance Test Required")
      .map(e => {
        const info = getFollowUpStatusInfo(e.followUpDate);
        const testDateInfo = getFollowUpStatusInfo(e.entranceTestDate);
        const hasTestEvaluated = Boolean(
          (e.entranceTestResult && e.entranceTestResult !== "Pending") ||
          e.entranceTestMarks?.trim() ||
          e.entranceTestFeedback?.trim()
        );
        const isEntranceToday = Boolean(
          info?.isToday || (hasTestEvaluated && !info && testDateInfo?.isToday)
        );
        const isEntranceOverdue = Boolean(
          info?.isOverdue || (hasTestEvaluated && !info && (!testDateInfo || testDateInfo.isOverdue))
        );
        return {
          enquiry: e,
          info,
          testDateInfo,
          hasTestEvaluated,
          isEntranceToday,
          isEntranceOverdue
        };
      });

    // Priority: Overdue (0) -> Today (1) -> Evaluated/Other (2)
    const getPriority = (item: typeof allList[number]) => {
      if (item.isEntranceOverdue) return 0;
      if (item.isEntranceToday) return 1;
      if (item.hasTestEvaluated) return 2;
      return 3;
    };

    allList.sort((a, b) => {
      const pa = getPriority(a);
      const pb = getPriority(b);
      if (pa !== pb) return pa - pb;
      if (a.info && b.info) return a.info.timestamp - b.info.timestamp;
      return (b.enquiry.updatedAtTimestamp || 0) - (a.enquiry.updatedAtTimestamp || 0);
    });

    return {
      entranceTestFollowUps: allList,
      entranceTodayFollowUps: allList.filter(item => item.isEntranceToday),
      entranceOverdueFollowUps: allList.filter(item => item.isEntranceOverdue)
    };
  }, [counsellorScopeEnquiries]);

  const totalActionableFollowUpAlerts =
    todayFollowUps.length +
    overdueFollowUps.length +
    entranceTodayFollowUps.length +
    entranceOverdueFollowUps.length;

  // Send 1 daily browser push notification when permission is granted & calls/entrance-test follow-ups are pending
  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted" || totalActionableFollowUpAlerts === 0) return;

    const todayYMD = getTodayYMDStr();
    const scopeKey = activeCounsellor?.id || userRole || "desk";
    const storageKey = `counsellor_followup_push_${todayYMD}_${scopeKey}`;
    try {
      if (localStorage.getItem(storageKey)) return;
      localStorage.setItem(storageKey, "sent");
    } catch {}

    const parts: string[] = [];
    if (todayFollowUps.length > 0) parts.push(`${todayFollowUps.length} Follow-Up Today`);
    if (overdueFollowUps.length > 0) parts.push(`${overdueFollowUps.length} Follow-Up Overdue`);
    if (entranceTodayFollowUps.length > 0) parts.push(`${entranceTodayFollowUps.length} Entrance Test Today`);
    if (entranceOverdueFollowUps.length > 0) parts.push(`${entranceOverdueFollowUps.length} Entrance Test Overdue`);

    try {
      const notif = new Notification("Parent Follow-Up & Entrance Test Reminder", {
        body: parts.join(" · "),
        icon: "/birla_open_minds_logo.png"
      });
      notif.onclick = () => {
        window.focus();
        setIsFollowUpHubCollapsed(false);
        setIsFollowUpAlertsModalOpen(true);
      };
    } catch {}
  }, [
    totalActionableFollowUpAlerts,
    todayFollowUps.length,
    overdueFollowUps.length,
    entranceTodayFollowUps.length,
    entranceOverdueFollowUps.length,
    activeCounsellor?.id,
    userRole
  ]);

  const handleEnableBrowserFollowUpAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setDeleteToast("Browser push alerts are not supported on this device — in-app Bell alerts remain active.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setBrowserNotifPermission(permission);
      if (permission === "granted") {
        setDeleteToast("🔔 Follow-Up & Entrance Test alerts enabled!");
        setTimeout(() => setDeleteToast(null), 3500);
        try {
          new Notification("BOMIS Follow-Up Alerts Active", {
            body:
              totalActionableFollowUpAlerts > 0
                ? `${todayFollowUps.length + entranceTodayFollowUps.length} Today · ${overdueFollowUps.length + entranceOverdueFollowUps.length} Overdue`
                : "You will be notified here whenever parent follow-ups or entrance test calls are due.",
            icon: "/birla_open_minds_logo.png"
          });
        } catch {}
      } else {
        setDeleteToast("Notifications blocked in browser settings — in-app Bell alerts are still active.");
        setTimeout(() => setDeleteToast(null), 3500);
      }
    } catch {}
  };

  // 1-Click Action Handlers for Scheduled Follow-Ups (with Mandatory 2-Column Verification)
  const handleQuickConfirmAdmission = async (enquiry: CounsellingEnquiry, remarksText: string, paidAmount: number) => {
    const cleanRemarks = remarksText.trim();
    const numericAmount = Math.round(Number(paidAmount) || 0);
    if (!cleanRemarks) {
      setDeleteToast("⚠️ Please enter Counsellor Remarks before confirming admission.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setDeleteToast("⚠️ Please enter Amount Paid (₹ > 0 numbers only) to confirm admission.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }

    const todayStr = formatDMYFromDate(new Date());
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const confirmLog: CounsellingFollowUpLog = {
      id: `LOG-${Date.now()}`,
      timestamp: `${todayStr} ${nowTime}`,
      mode: "Phone Call",
      counsellorName: activeCounsellor?.name || enquiry.counsellorName || "Admissions Counsellor",
      notes: `Admission Confirmed • Amount Paid: ₹${numericAmount.toLocaleString("en-IN")} • ${cleanRemarks}`,
      amountPaid: numericAmount,
      sentiment: "Ready to Join"
    };

    const obsEntry = `[${todayStr} Follow-up Call]: Admission Confirmed | Amount Paid: ₹${numericAmount.toLocaleString("en-IN")} | Remarks: ${cleanRemarks}`;
    const updated: CounsellingEnquiry = {
      ...enquiry,
      admissionStatus: "Admission Confirmed",
      followUpDate: "",
      followUpRemarks: cleanRemarks,
      amountPaid: numericAmount,
      followUpLogs: [...(enquiry.followUpLogs || []), confirmLog],
      counsellorObservations: enquiry.counsellorObservations
        ? `${enquiry.counsellorObservations}\n${obsEntry}`
        : obsEntry,
      updatedAt: todayStr
    };
    onSaveEnquiry(updated);
    setConfirmingEnquiry(null);
    setConfirmRemarks("");
    setConfirmAmountPaid("");
    setDeleteToast(`🎉 Admission Confirmed for ${enquiry.studentName} (${enquiry.enquiryNo}) • ₹${numericAmount.toLocaleString("en-IN")} recorded!`);
    setTimeout(() => setDeleteToast(null), 4000);
  };

  const handleQuickNotInterested = async (enquiry: CounsellingEnquiry) => {
    setNotInterestedEnquiry(enquiry);
    setNotInterestedReason("Opted for another school");
  };

  const handleConfirmNotInterested = async (enquiry: CounsellingEnquiry, reasonInput: string) => {
    const reason = reasonInput.trim() || "Not interested";
    const todayStr = formatDMYFromDate(new Date());
    const updated: CounsellingEnquiry = {
      ...enquiry,
      admissionStatus: "Not Interested",
      followUpDate: "",
      followUpRemarks: reason,
      counsellorObservations: enquiry.counsellorObservations
        ? `${enquiry.counsellorObservations}\n[${todayStr} Quick Update]: Marked Not Interested. Reason: ${reason}`
        : `[${todayStr} Quick Update]: Marked Not Interested. Reason: ${reason}`,
      updatedAt: todayStr
    };
    onSaveEnquiry(updated);
    setNotInterestedEnquiry(null);
    setNotInterestedReason("");
    setDeleteToast(`Enquiry ${enquiry.enquiryNo} (${enquiry.studentName}) marked as Not Interested.`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleQuickMetricStatusChange = (item: CounsellingEnquiry, nextStatus: AdmissionStatus) => {
    if (nextStatus === "Follow-up Required") {
      setReschedulingEnquiry(item);
      setReschedulePreserveEntranceStatus(false);
      setRescheduleCustomDate(item.followUpDate ? dmyToYmd(item.followUpDate) : dmyToYmd(getFutureDateDMY(3)));
      setRescheduleNote(item.followUpRemarks || "");
      setRescheduleAmountPaid("");
      return;
    }
    if (nextStatus === "Admission Confirmed") {
      setConfirmingEnquiry(item);
      setConfirmRemarks(item.followUpRemarks || "");
      setConfirmAmountPaid(item.amountPaid && item.amountPaid > 0 ? String(item.amountPaid) : "");
      return;
    }
    if (nextStatus === "Not Interested") {
      handleQuickNotInterested(item);
      return;
    }
    if (nextStatus === "Entrance Test Required") {
      setEntranceTestConfirmEnquiry(item);
      return;
    }
    const todayStr = formatDMYFromDate(new Date());
    const updated: CounsellingEnquiry = {
      ...item,
      admissionStatus: nextStatus,
      followUpDate: (nextStatus === "Open Enquiry" || nextStatus === "Admission Cancelled") ? "" : item.followUpDate,
      counsellorObservations: item.counsellorObservations
        ? `${item.counsellorObservations}\n[${todayStr} Quick Update]: Status changed to ${nextStatus}.`
        : `[${todayStr} Quick Update]: Status changed to ${nextStatus}.`,
      updatedAt: todayStr
    };
    onSaveEnquiry(updated);
    setDeleteToast(`✓ Updated ${item.studentName} (${item.enquiryNo}) to ${nextStatus}.`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleConfirmMoveToEntranceTest = (item: CounsellingEnquiry) => {
    const todayStr = formatDMYFromDate(new Date());
    const updated: CounsellingEnquiry = {
      ...item,
      admissionStatus: "Entrance Test Required",
      counsellorObservations: item.counsellorObservations
        ? `${item.counsellorObservations}\n[${todayStr} Quick Update]: Status changed to Entrance Test Required.`
        : `[${todayStr} Quick Update]: Status changed to Entrance Test Required.`,
      updatedAt: todayStr,
      updatedAtTimestamp: Date.now()
    };
    onSaveEnquiry(updated);
    setEntranceTestConfirmEnquiry(null);
    setDeleteToast(`✓ ${item.studentName} moved to Entrance Test — click "Marks / Feedback" after test completes!`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const openEntranceTestModal = (item: CounsellingEnquiry) => {
    setTestResultEnquiry(item);
    setTestResultDateYmd(item.entranceTestDate ? dmyToYmd(item.entranceTestDate) : getTodayYMDStr());
    setTestResultFollowUpDateYmd(item.followUpDate ? dmyToYmd(item.followUpDate) : "");
    setTestResultMarks(item.entranceTestMarks || "");
    setTestResultOutcome(item.entranceTestResult || "Qualified / Passed");
    setTestResultFeedback(item.entranceTestFeedback || "");
  };

  const handleSaveEntranceTestResult = (nextAction: "keep" | "followup" | "confirm" | "notInterested") => {
    if (!testResultEnquiry) return;
    const cleanMarks = testResultMarks.trim();
    const cleanFeedback = testResultFeedback.trim();
    if (testResultOutcome !== "Pending" && testResultOutcome !== "Absent" && !cleanMarks && !cleanFeedback) {
      setDeleteToast("⚠️ Please enter Entrance Test Marks or Feedback before saving.");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }

    const todayStr = formatDMYFromDate(new Date());
    const testDateDMY = (testResultDateYmd ? ymdToDmy(testResultDateYmd) : "") || testResultEnquiry.entranceTestDate || todayStr;
    const scheduledFollowUpDMY = testResultFollowUpDateYmd ? ymdToDmy(testResultFollowUpDateYmd) : "";
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const summaryLine = `[${testDateDMY} Entrance Test]: Result: ${testResultOutcome}${cleanMarks ? ` | Marks: ${cleanMarks}` : ""}${cleanFeedback ? ` | Feedback: ${cleanFeedback}` : ""}${scheduledFollowUpDMY ? ` | Follow-up: ${scheduledFollowUpDMY}` : ""}`;
    const testLog: CounsellingFollowUpLog = {
      id: `LOG-${Date.now()}`,
      timestamp: `${todayStr} ${nowTime}`,
      mode: "In-Person Visit",
      counsellorName: activeCounsellor?.name || testResultEnquiry.counsellorName || "Admissions Counsellor",
      notes: `Entrance Test (${testDateDMY}): ${testResultOutcome}${cleanMarks ? ` • Marks: ${cleanMarks}` : ""}${cleanFeedback ? ` • ${cleanFeedback}` : ""}`,
      ...(scheduledFollowUpDMY ? { nextFollowUpDate: scheduledFollowUpDMY } : {})
    };

    const combinedRemark = cleanFeedback
      ? `Test ${testResultOutcome}${cleanMarks ? ` (${cleanMarks})` : ""}: ${cleanFeedback}`
      : `Entrance Test: ${testResultOutcome}${cleanMarks ? ` (${cleanMarks})` : ""}`;

    const updated: CounsellingEnquiry = {
      ...testResultEnquiry,
      admissionStatus: nextAction === "keep" ? "Entrance Test Required" : testResultEnquiry.admissionStatus,
      entranceTestDate: testDateDMY,
      entranceTestMarks: cleanMarks,
      entranceTestResult: testResultOutcome,
      entranceTestFeedback: cleanFeedback,
      followUpDate: scheduledFollowUpDMY || testResultEnquiry.followUpDate || "",
      followUpRemarks: cleanFeedback ? combinedRemark : (testResultEnquiry.followUpRemarks || combinedRemark),
      followUpLogs: [...(testResultEnquiry.followUpLogs || []), testLog],
      counsellorObservations: testResultEnquiry.counsellorObservations
        ? `${testResultEnquiry.counsellorObservations}\n${summaryLine}`
        : summaryLine,
      updatedAt: todayStr,
      updatedAtTimestamp: Date.now()
    };

    onSaveEnquiry(updated);
    if (inspectingEnquiry && inspectingEnquiry.id === updated.id) {
      setInspectingEnquiry(updated);
    }
    setTestResultEnquiry(null);

    if (nextAction === "followup") {
      setReschedulingEnquiry(updated);
      setReschedulePreserveEntranceStatus(false);
      setRescheduleCustomDate(updated.followUpDate ? dmyToYmd(updated.followUpDate) : dmyToYmd(getFutureDateDMY(3)));
      setRescheduleNote(combinedRemark);
      setRescheduleAmountPaid(updated.amountPaid && updated.amountPaid > 0 ? String(updated.amountPaid) : "");
      return;
    }
    if (nextAction === "confirm") {
      setConfirmingEnquiry(updated);
      setConfirmRemarks(combinedRemark);
      setConfirmAmountPaid(updated.amountPaid && updated.amountPaid > 0 ? String(updated.amountPaid) : "");
      return;
    }
    if (nextAction === "notInterested") {
      setNotInterestedEnquiry(updated);
      setNotInterestedReason(cleanFeedback || "Did not qualify / Parent opted out after entrance test");
      return;
    }

    setDeleteToast(
      scheduledFollowUpDMY
        ? `📝 Entrance Test marks saved & parent follow-up scheduled for ${scheduledFollowUpDMY}!`
        : `📝 Entrance Test marks & feedback saved for ${updated.studentName} (${updated.enquiryNo})!`
    );
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleApplyReschedule = async (
    enquiry: CounsellingEnquiry,
    newDateDMY: string,
    note?: string,
    paidAmount?: number,
    preserveEntranceStatus?: boolean
  ) => {
    if (!newDateDMY || !newDateDMY.trim()) {
      setDeleteToast("⚠️ Please select or enter a valid reschedule date!");
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }
    const cleanNote = (note || "").trim();
    const numericAmount = paidAmount && Number.isFinite(paidAmount) && paidAmount > 0 ? Math.round(paidAmount) : undefined;
    const todayStr = formatDMYFromDate(new Date());
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const amountSuffix = numericAmount ? ` | Amount Paid: ₹${numericAmount.toLocaleString("en-IN")}` : "";
    const keepEntrance = Boolean(preserveEntranceStatus && enquiry.admissionStatus === "Entrance Test Required");

    const rescheduleLog: CounsellingFollowUpLog | null = (cleanNote || numericAmount) ? {
      id: `LOG-${Date.now()}`,
      timestamp: `${todayStr} ${nowTime}`,
      mode: "Phone Call",
      counsellorName: activeCounsellor?.name || enquiry.counsellorName || "Admissions Counsellor",
      notes: `${cleanNote || "Follow-up rescheduled"}${amountSuffix}`,
      ...(numericAmount ? { amountPaid: numericAmount } : {}),
      nextFollowUpDate: newDateDMY.trim()
    } : null;

    const updated: CounsellingEnquiry = {
      ...enquiry,
      admissionStatus: keepEntrance ? "Entrance Test Required" : "Follow-up Required",
      followUpDate: newDateDMY.trim(),
      ...(cleanNote ? { followUpRemarks: cleanNote } : {}),
      ...(numericAmount ? { amountPaid: numericAmount } : {}),
      ...(rescheduleLog ? { followUpLogs: [...(enquiry.followUpLogs || []), rescheduleLog] } : {}),
      counsellorObservations: enquiry.counsellorObservations
        ? `${enquiry.counsellorObservations}\n[${todayStr} ${keepEntrance ? "Entrance Test Follow-up" : "Follow-up Call"}]: Rescheduled next call to ${newDateDMY.trim()}${cleanNote ? ` (${cleanNote})` : ""}${amountSuffix}`
        : `[${todayStr} ${keepEntrance ? "Entrance Test Follow-up" : "Follow-up Call"}]: Rescheduled next call to ${newDateDMY.trim()}${cleanNote ? ` (${cleanNote})` : ""}${amountSuffix}`,
      updatedAt: todayStr,
      updatedAtTimestamp: Date.now()
    };
    onSaveEnquiry(updated);
    setReschedulingEnquiry(null);
    setRescheduleCustomDate("");
    setRescheduleNote("");
    setRescheduleAmountPaid("");
    setReschedulePreserveEntranceStatus(false);
    setDeleteToast(
      keepEntrance
        ? `📅 Entrance Test follow-up for ${enquiry.studentName} scheduled for ${newDateDMY.trim()}!`
        : `📅 Follow-up for ${enquiry.studentName} rescheduled to ${newDateDMY.trim()}!`
    );
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const openFollowUpNotepad = (enquiry: CounsellingEnquiry) => {
    setNotepadEnquiry(enquiry);
    setNotepadNewNote("");
    setNotepadPinnedRemarks(enquiry.followUpRemarks || "");
    setNotepadMode("Phone Call");
  };

  const handleSaveNotepadNote = (andReschedule = false) => {
    if (!notepadEnquiry) return;
    const cleanNewNote = notepadNewNote.trim();
    const cleanPinned = notepadPinnedRemarks.trim();
    const prevPinned = (notepadEnquiry.followUpRemarks || "").trim();
    const pinnedEdited = cleanPinned !== prevPinned;

    if (!cleanNewNote && !pinnedEdited) {
      setDeleteToast("⚠️ Please type a call note or update Remarks before saving.");
      setTimeout(() => setDeleteToast(null), 3000);
      return;
    }

    const todayStr = formatDMYFromDate(new Date());
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const newLog: CounsellingFollowUpLog | null = cleanNewNote
      ? {
          id: `LOG-${Date.now()}`,
          timestamp: `${todayStr} ${nowTime}`,
          mode: notepadMode,
          counsellorName: activeCounsellor?.name || notepadEnquiry.counsellorName || "Admissions Counsellor",
          notes: cleanNewNote,
          nextFollowUpDate: notepadEnquiry.followUpDate || undefined
        }
      : null;

    const nextRemarks = pinnedEdited
      ? cleanPinned
      : cleanNewNote
        ? cleanNewNote
        : prevPinned;

    const updatedLogs = newLog
      ? [...(notepadEnquiry.followUpLogs || []), newLog]
      : notepadEnquiry.followUpLogs;

    const observationAppend = cleanNewNote
      ? `[${todayStr} ${nowTime} ${notepadMode}]: ${cleanNewNote}`
      : `[${todayStr} Remarks Updated]: ${nextRemarks}`;

    const updated: CounsellingEnquiry = {
      ...notepadEnquiry,
      followUpRemarks: nextRemarks,
      ...(updatedLogs ? { followUpLogs: updatedLogs } : {}),
      counsellorObservations: notepadEnquiry.counsellorObservations
        ? `${notepadEnquiry.counsellorObservations}\n${observationAppend}`
        : observationAppend,
      updatedAt: todayStr,
      updatedAtTimestamp: Date.now()
    };

    onSaveEnquiry(updated);
    if (inspectingEnquiry && inspectingEnquiry.id === updated.id) {
      setInspectingEnquiry(updated);
    }
    if (selectedEnquiry && selectedEnquiry.id === updated.id) {
      setSelectedEnquiry(updated);
    }
    setNotepadEnquiry(null);
    setNotepadNewNote("");
    setNotepadPinnedRemarks("");

    if (andReschedule) {
      setReschedulingEnquiry(updated);
      setReschedulePreserveEntranceStatus(updated.admissionStatus === "Entrance Test Required");
      setRescheduleCustomDate(dmyToYmd(getFutureDateDMY(3)));
      setRescheduleNote(updated.followUpRemarks || "");
      setRescheduleAmountPaid(updated.amountPaid && updated.amountPaid > 0 ? String(updated.amountPaid) : "");
      return;
    }

    setDeleteToast(`📝 Call note saved for ${updated.studentName} (${updated.enquiryNo})!`);
    setTimeout(() => setDeleteToast(null), 3200);
  };

  const handleDirectWhatsAppFollowUp = (enquiry: CounsellingEnquiry) => {
    const rawPhone = (enquiry.whatsappNo || enquiry.contactNo || "").replace(/\D/g, "");
    if (!rawPhone) {
      alert("No contact phone number available for WhatsApp.");
      return;
    }
    const cleanPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone.startsWith("91") ? rawPhone : `91${rawPhone}`;
    const parentSalutation = enquiry.fatherName ? `Dear Mr. ${enquiry.fatherName}` : enquiry.motherName ? `Dear Mrs. ${enquiry.motherName}` : "Dear Parent";
    const msg = 
`🏫 *BIRLA OPEN MINDS INTERNATIONAL SCHOOL*
*Admissions Follow-up & Support Desk*

${parentSalutation},

Greetings! We are following up regarding your admission enquiry for *${enquiry.studentName}* for *Class ${enquiry.applyingForClass}* (Enquiry No: *${enquiry.enquiryNo || enquiry.id}*).

We wanted to check if you had any questions regarding:
✨ World-class CBSE curriculum & experienced faculty
✨ 5.5-acre modern campus facilities & student safety
✨ Transport routes & fee structure breakdown
✨ Special admission benefits for 2026-27

Please let us know if you would like to schedule a campus tour or reserve the admission seat today.

Warm regards,
*${activeCounsellor?.name || enquiry.counsellorName || "Admissions Counsellor"}*
📞 Birla Open Minds International School`;

    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const handleCardClick = (cardKey: MetricCardType) => {
    if (selectedMetricCard === cardKey) {
      setSelectedMetricCard(null); // Toggle if clicked again
      return;
    }
    setSelectedMetricCard(cardKey);
    setSelectedDateChip(null);
    setMetricSingleDate("");
    setMetricFromDate("");
    setMetricToDate("");
    setMetricDatePreset("all");
    setMetricSearchQuery("");
    setMetricClassFilter("ALL");
  };

  const applyDatePreset = (preset: "all" | "today" | "yesterday" | "last7" | "last30" | "thisMonth") => {
    setMetricDatePreset(preset);
    setSelectedDateChip(null);
    setMetricSingleDate("");
    
    const today = getTodayYMDStr();
    if (preset === "all") {
      setMetricFromDate("");
      setMetricToDate("");
    } else if (preset === "today") {
      setMetricFromDate(today);
      setMetricToDate(today);
      setMetricSingleDate(today);
    } else if (preset === "yesterday") {
      const yest = getYesterdayYMDStr();
      setMetricFromDate(yest);
      setMetricToDate(yest);
      setMetricSingleDate(yest);
    } else if (preset === "last7") {
      setMetricFromDate(getPastDaysYMDStr(7));
      setMetricToDate(today);
    } else if (preset === "last30") {
      setMetricFromDate(getPastDaysYMDStr(30));
      setMetricToDate(today);
    } else if (preset === "thisMonth") {
      setMetricFromDate(getMonthStartYMDStr());
      setMetricToDate(today);
    }
  };

  // Base enquiries filtered by selected metric card
  const metricBaseEnquiries = useMemo(() => {
    if (!selectedMetricCard) return [];
    
    let base = counsellorScopeEnquiries;
    if (metricAdminCounsellor !== "ALL" && userRole !== "Counsellor") {
      const targetNorm = normalizeCounsellorIdentity(metricAdminCounsellor, metricAdminCounsellor);
      base = base.filter(e => {
        const eNorm = normalizeCounsellorIdentity(e.counsellorName, e.counsellorId);
        return (
          eNorm.id.trim().toLowerCase() === targetNorm.id.trim().toLowerCase() ||
          e.counsellorId === metricAdminCounsellor ||
          e.counsellorName?.toLowerCase().includes(metricAdminCounsellor.toLowerCase())
        );
      });
    }

    switch (selectedMetricCard) {
      case "total":
        return base;
      case "open":
        return base.filter(
          e =>
            e.admissionStatus !== "Admission Confirmed" &&
            e.admissionStatus !== "Not Interested" &&
            e.admissionStatus !== "Admission Cancelled" &&
            e.admissionStatus !== "Entrance Test Required" &&
            e.admissionStatus !== "Follow-up Required" &&
            e.admissionStatus !== "Interested"
        );
      case "entrance":
        return base.filter(e => e.admissionStatus === "Entrance Test Required");
      case "followup":
        return base.filter(e => e.admissionStatus === "Follow-up Required" || e.admissionStatus === "Interested");
      case "confirmed":
        return base.filter(e => e.admissionStatus === "Admission Confirmed");
      case "notInterested":
        return base.filter(e => e.admissionStatus === "Not Interested");
      default:
        return base;
    }
  }, [counsellorScopeEnquiries, selectedMetricCard, metricAdminCounsellor, userRole]);

  // Groupings by date (chronologically sorted latest first)
  const dateGroupings = useMemo(() => {
    const map = new Map<string, { dmy: string; ymd: string; count: number; timestamp: number }>();
    
    metricBaseEnquiries.forEach(e => {
      const parsed = parseEnquiryDateInfo(e.date);
      const key = parsed.dmy || "Unknown Date";
      if (!map.has(key)) {
        map.set(key, {
          dmy: key,
          ymd: parsed.ymd,
          count: 0,
          timestamp: parsed.timestamp
        });
      }
      map.get(key)!.count += 1;
    });

    return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
  }, [metricBaseEnquiries]);

  // Filtered enquiries inside drill-down according to date presets / pickers / search
  const filteredMetricEnquiries = useMemo(() => {
    return metricBaseEnquiries.filter(item => {
      const parsed = parseEnquiryDateInfo(item.date);

      // 1. If a specific date chip is clicked
      if (selectedDateChip) {
        if (parsed.dmy !== selectedDateChip && parsed.ymd !== selectedDateChip) return false;
      }

      // 2. Single Date input filter
      if (metricSingleDate) {
        if (parsed.ymd !== metricSingleDate && parsed.dmy !== metricSingleDate) return false;
      }

      // 3. Date Range filter (From / To)
      if (metricFromDate && parsed.ymd && parsed.ymd < metricFromDate) return false;
      if (metricToDate && parsed.ymd && parsed.ymd > metricToDate) return false;

      // 4. Class filter
      if (!matchesClassFilter(item.applyingForClass, metricClassFilter)) return false;

      // 5. Search query
      if (metricSearchQuery.trim()) {
        const q = metricSearchQuery.toLowerCase();
        const match =
          item.studentName?.toLowerCase().includes(q) ||
          item.enquiryNo?.toLowerCase().includes(q) ||
          item.fatherName?.toLowerCase().includes(q) ||
          item.motherName?.toLowerCase().includes(q) ||
          item.contactNo?.includes(q) ||
          item.whatsappNo?.includes(q) ||
          item.counsellorName?.toLowerCase().includes(q) ||
          item.applyingForClass?.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    }).sort((a, b) => {
      const ta = parseEnquiryDateInfo(a.date).timestamp;
      const tb = parseEnquiryDateInfo(b.date).timestamp;
      return tb - ta;
    });
  }, [
    metricBaseEnquiries,
    selectedDateChip,
    metricSingleDate,
    metricFromDate,
    metricToDate,
    metricClassFilter,
    metricSearchQuery
  ]);

  const handleExportMetricCSV = () => {
    if (!selectedMetricCard || filteredMetricEnquiries.length === 0) {
      alert("No records to export for this selection.");
      return;
    }
    const headers = [
      "Enquiry No",
      "Date",
      "Student Name",
      "Applying For Class",
      "Gender",
      "Father Name",
      "Mother Name",
      "Contact No",
      "WhatsApp No",
      "Residential Address",
      "Admission Status",
      "Entrance Test Result",
      "Entrance Test Marks",
      "Entrance Test Feedback",
      "Entrance Test Date",
      "Amount Paid (INR)",
      "Follow-up Remarks",
      "Follow-up Date",
      "Counsellor ID",
      "Counsellor Name",
      "Source",
      "Remarks"
    ];
    const rows = filteredMetricEnquiries.map(e => [
      e.enquiryNo,
      e.date,
      `"${(e.studentName || "").replace(/"/g, '""')}"`,
      e.applyingForClass,
      e.gender,
      `"${(e.fatherName || "").replace(/"/g, '""')}"`,
      `"${(e.motherName || "").replace(/"/g, '""')}"`,
      e.contactNo,
      e.whatsappNo,
      `"${(e.residentialAddress || "").replace(/"/g, '""')}"`,
      e.admissionStatus,
      `"${e.entranceTestResult || ""}"`,
      `"${(e.entranceTestMarks || "").replace(/"/g, '""')}"`,
      `"${(e.entranceTestFeedback || "").replace(/"/g, '""')}"`,
      e.entranceTestDate || "",
      e.amountPaid && e.amountPaid > 0 ? String(e.amountPaid) : "0",
      `"${(e.followUpRemarks || "").replace(/"/g, '""')}"`,
      e.followUpDate || "",
      e.counsellorId || "",
      `"${(e.counsellorName || "").replace(/"/g, '""')}"`,
      `"${(e.heardAboutSchool || []).join(", ").replace(/"/g, '""')}"`,
      `"${(e.officeRemarks || "").replace(/"/g, '""')}"`
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `BOMIS_${selectedMetricCard}_Date_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const backupRestoreInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleDownloadFullBackup = () => {
    try {
      const payload = {
        app: "BOMIS_Counselling_Portal",
        version: "1.0",
        exportedAt: new Date().toISOString(),
        exportedBy: activeCounsellor?.name || userEmail || userRole,
        stats: {
          enquiriesCount: (enquiries || []).length,
          parentSelfEntriesCount: (parentSelfEntries || []).length,
          counsellorAccountsCount: (localAccounts || []).length
        },
        enquiries: enquiries || [],
        parentSelfEntries: parentSelfEntries || [],
        counsellorAccounts: localAccounts || [],
        dismissedParentEntries: loadDismissedParentEntries()
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `BOMIS_Counselling_Full_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setDeleteToast(`💾 Backup downloaded! (${payload.stats.enquiriesCount} enquiries, ${payload.stats.parentSelfEntriesCount} tokens)`);
      setTimeout(() => setDeleteToast(null), 4000);
    } catch (err: any) {
      alert(`Backup export failed: ${err?.message || err}`);
    }
  };

  const handleRestoreFullBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const restoredEnquiries: CounsellingEnquiry[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.enquiries)
          ? parsed.enquiries
          : Array.isArray(parsed.counselling)
            ? parsed.counselling
            : [];
      const restoredTokens: ParentSelfEntry[] = Array.isArray(parsed.parentSelfEntries)
        ? parsed.parentSelfEntries
        : [];
      const restoredAccounts: CounsellorAccount[] = Array.isArray(parsed.counsellorAccounts)
        ? parsed.counsellorAccounts
        : [];

      if (restoredEnquiries.length === 0 && restoredTokens.length === 0 && restoredAccounts.length === 0) {
        alert("No valid counselling enquiries or tokens found inside this backup file.");
        return;
      }

      if (restoredEnquiries.length > 0) {
        restoredEnquiries.forEach(enq => {
          if (enq && (enq.id || enq.enquiryNo)) {
            onSaveEnquiry(enq);
          }
        });
        fetch("/api/counselling", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(restoredEnquiries)
        }).catch(() => {});
      }

      if (restoredTokens.length > 0) {
        const combined = deduplicateParentEntries([...restoredTokens, ...(parentSelfEntriesRef.current || [])]);
        parentSelfEntriesRef.current = combined;
        saveParentSelfEntries(combined);
        setParentSelfEntries(combined);
        notifyParentEntriesChanged(combined);
        for (const t of restoredTokens) {
          if (t && t.id) {
            fetch("/api/parent-self-entry", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(t)
            }).catch(() => {});
            if (isFirebaseConfigured()) {
              saveDocument("parent_self_entries", t.id, t).catch(() => {});
            }
          }
        }
      }

      if (restoredAccounts.length > 0 && onSaveCounsellorAccount) {
        restoredAccounts.forEach(acc => {
          if (acc && acc.id) onSaveCounsellorAccount(acc);
        });
      }

      setDeleteToast(`✅ Restored ${restoredEnquiries.length} enquiries & ${restoredTokens.length} parent tokens from backup!`);
      setTimeout(() => setDeleteToast(null), 5000);
    } catch (err: any) {
      alert(`Invalid backup JSON file: ${err?.message || err}`);
    }
  };

  const handleGenerateMetricPDF = () => {
    if (!selectedMetricCard || filteredMetricEnquiries.length === 0) {
      alert("No records available to generate PDF report.");
      return;
    }

    const reportTitleMap: Record<string, string> = {
      total: userRole === "Counsellor" ? "My Enquiries — Date-Wise Report" : "Total Enquiries — Date-Wise Activity Report",
      open: "Open Leads (Pending Decision) — Date-Wise Register",
      entrance: "Entrance Tests Scheduled & Required — Date-Wise Register",
      followup: "Follow-up Due & Hot Leads — Date-Wise Action Planner",
      confirmed: "Confirmed Admissions — Date-Wise Enrolment Register",
      notInterested: "Not Interested Enquiries — Date-Wise Register"
    };

    const reportTitle = reportTitleMap[selectedMetricCard] || "Admissions Date-Wise Report";
    const generatedOn = new Date().toLocaleString("en-IN", { dateStyle: "full", timeStyle: "medium" });

    // Format current filters description
    let filterDesc = "All Dates Combined";
    if (selectedDateChip) {
      filterDesc = `Specific Date: ${selectedDateChip}`;
    } else if (metricSingleDate) {
      filterDesc = `Single Date: ${metricSingleDate}`;
    } else if (metricFromDate || metricToDate) {
      filterDesc = `Range: ${metricFromDate || "Start"} to ${metricToDate || "Present"}`;
    } else if (metricDatePreset !== "all") {
      filterDesc = `Preset: ${metricDatePreset.toUpperCase()}`;
    }

    const classDesc = metricClassFilter === "ALL" ? "All Grades / Classes" : `Grade: ${metricClassFilter}`;
    const counsellorDesc = userRole === "Counsellor" && activeCounsellor
      ? `Counsellor: ${activeCounsellor.name} (${activeCounsellor.id})`
      : adminFilterCounsellor === "ALL"
      ? "All Counsellors Scope"
      : `Filtered Counsellor ID: ${adminFilterCounsellor}`;

    const printWindow = window.open("", "_blank", "width=1000,height=800");
    if (!printWindow) {
      alert("Please allow pop-ups to generate PDF report.");
      return;
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>BIRLA OPEN MINDS — ${reportTitle}</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            color: #1e293b;
            margin: 0;
            padding: 16px;
            background: #ffffff;
            font-size: 11px;
            line-height: 1.4;
          }
          .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 3px solid #ea580c;
            padding-bottom: 10px;
            margin-bottom: 14px;
          }
          .brand-title {
            font-size: 18px;
            font-weight: 900;
            color: #c2410c;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .brand-subtitle {
            font-size: 13px;
            font-weight: 800;
            color: #0f172a;
            margin-top: 2px;
          }
          .school-info {
            font-size: 10px;
            color: #64748b;
          }
          .meta-box {
            background: #fff7ed;
            border: 1px solid #ffedd5;
            border-radius: 8px;
            padding: 8px 12px;
            margin-bottom: 14px;
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 10px;
          }
          .meta-item strong {
            display: block;
            font-size: 9px;
            text-transform: uppercase;
            color: #9a3412;
            margin-bottom: 2px;
          }
          .meta-item span {
            font-weight: 700;
            font-size: 11px;
            color: #1e293b;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
          }
          th {
            background-color: #f8fafc;
            color: #475569;
            font-weight: 800;
            text-transform: uppercase;
            font-size: 9px;
            letter-spacing: 0.5px;
            padding: 8px 10px;
            border: 1px solid #cbd5e1;
            text-align: left;
          }
          td {
            padding: 7px 9px;
            border: 1px solid #e2e8f0;
            font-size: 10px;
          }
          tr:nth-child(even) {
            background-color: #f8fafc;
          }
          .badge {
            display: inline-block;
            padding: 2px 7px;
            border-radius: 12px;
            font-size: 9px;
            font-weight: 800;
            text-transform: uppercase;
          }
          .status-Interested { background: #dbeafe; color: #1e40af; }
          .status-Application { background: #fef3c7; color: #92400e; }
          .status-Entrance { background: #f3e8ff; color: #6b21a8; }
          .status-Confirmed { background: #d1fae5; color: #065f46; }
          .status-Followup { background: #ffedd5; color: #9a3412; }
          .status-NotInterested { background: #ffe4e6; color: #9f1239; }
          .footer-sig {
            margin-top: 25px;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            padding-top: 15px;
            border-top: 1px dashed #cbd5e1;
          }
          .sig-box {
            text-align: center;
            width: 220px;
          }
          .sig-line {
            border-top: 1px solid #475569;
            margin-top: 30px;
            padding-top: 4px;
            font-weight: 700;
            font-size: 10px;
            text-transform: uppercase;
          }
          @media print {
            body { padding: 0; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="brand-title">BIRLA OPEN MINDS INTERNATIONAL SCHOOL</div>
            <div class="brand-subtitle">${reportTitle}</div>
            <div class="school-info">Admissions &amp; Parent Counselling Department • Official Register</div>
          </div>
          <div style="text-align: right;">
            <div style="font-weight: 900; font-size: 16px; color: #ea580c;">${filteredMetricEnquiries.length} RECORDS</div>
            <div style="font-size: 9px; color: #64748b;">Generated: ${generatedOn}</div>
          </div>
        </div>

        <div class="meta-box">
          <div class="meta-item">
            <strong>Date / Period Filter</strong>
            <span>${filterDesc}</span>
          </div>
          <div class="meta-item">
            <strong>Grade / Class Scope</strong>
            <span>${classDesc}</span>
          </div>
          <div class="meta-item">
            <strong>Counsellor Scope</strong>
            <span>${counsellorDesc}</span>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 35px; text-align: center;">S.No</th>
              <th>Date &amp; Time</th>
              <th>Enquiry ID</th>
              <th>Student Name</th>
              <th>Grade</th>
              <th>Parent / Contact</th>
              <th>Counsellor</th>
              <th>Admission Status</th>
              <th>Follow-up Date</th>
            </tr>
          </thead>
          <tbody>
            ${filteredMetricEnquiries.map((item, idx) => `
              <tr>
                <td style="text-align: center; font-weight: 800; font-family: monospace;">#${idx + 1}</td>
                <td style="font-family: monospace; font-weight: 700;">${item.date}<br/><span style="color:#64748b; font-size:8.5px;">${item.createdAt ? item.createdAt.split(" ")[1] || "" : ""}</span></td>
                <td style="font-family: monospace; font-weight: 800; color: #c2410c;">${item.enquiryNo}</td>
                <td><strong>${item.studentName}</strong><br/><span style="color:#64748b; font-size:8.5px;">${item.gender || "—"} • DOB: ${item.dateOfBirth || "N/A"}</span></td>
                <td><strong>${item.applyingForClass}</strong></td>
                <td>${item.fatherName || item.motherName || "Parent"}<br/><span style="font-family: monospace; font-weight: 700;">📞 ${item.contactNo}</span></td>
                <td>${item.counsellorName || "Counsellor"}<br/><span style="font-family: monospace; font-size: 8px; color:#64748b;">${item.counsellorId || ""}</span></td>
                <td><span class="badge ${item.admissionStatus === "Admission Confirmed" ? "status-Confirmed" : item.admissionStatus === "Entrance Test Required" ? "status-Entrance" : item.admissionStatus === "Application Taken" ? "status-Application" : item.admissionStatus === "Not Interested" ? "status-NotInterested" : "status-Interested"}">${item.admissionStatus}</span></td>
                <td style="font-family: monospace;">${item.followUpDate || "—"}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>

        <div class="footer-sig">
          <div class="sig-box">
            <div class="sig-line">Prepared By (Counsellor)</div>
          </div>
          <div class="sig-box">
            <div class="sig-line">Checked By (Admissions Head)</div>
          </div>
          <div class="sig-box">
            <div class="sig-line">School Seal / Official Verification</div>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  return (
    <div className={`space-y-5 pb-24 ${standalone ? "w-full min-h-full bg-[#FDF5EB] dark:bg-slate-950 p-4 md:p-8 custom-scrollbar" : "bg-[#FDF5EB] dark:bg-slate-950"}`}>
      {/* Top Sticky Navigation Header Bar (Remains visible & highlighted on scroll, hidden during print) */}
      <div className="sticky top-0 z-50 pt-1 pb-2 -mt-1 bg-[#FDF5EB]/95 dark:bg-slate-950/90 backdrop-blur-md transition-all no-print">
        <div className="bg-gradient-to-r from-[#FFF3E3] via-[#FFFBF5] to-[#FFFFFF] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border border-[#F3C89B] dark:border-slate-800 border-b-2 border-b-[#9A3412] p-3.5 sm:p-4 rounded-2xl shadow-sm flex items-center justify-between gap-3 sm:gap-4 transition-all">
          <div className="flex items-center gap-3">
            <img 
              src="/birla_open_minds_logo.png" 
              alt="Logo" 
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-[#F4BC86] object-contain bg-white p-1 shadow-xs shrink-0"
            />
            <div>
              <h2 className="text-[11px] sm:text-xs font-black uppercase text-[#7F1D1D] dark:text-orange-400 tracking-wider">
                Birla Open Minds International School
              </h2>
              <p className="text-xs sm:text-sm font-black text-[#1C0D06] dark:text-white flex items-center gap-2">
                <span>Counselling Department Portal</span>
                <span className="px-2 py-0.5 rounded-md bg-[#FCEBD9] dark:bg-orange-950/60 text-[#7F1D1D] dark:text-orange-300 text-[10px] font-extrabold border border-[#E8BE92] dark:border-orange-800">
                  Official Desk
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap justify-end">
            {userRole !== "Counsellor" && (
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/?portal=management";
                }}
                className="hidden md:flex items-center gap-1.5 px-3 py-2 bg-[#FFF4E8] hover:bg-[#FFE6CC] dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#F3C89B] dark:border-slate-700 text-[#7F1D1D] dark:text-slate-200 rounded-xl text-xs font-extrabold transition-all cursor-pointer shadow-2xs"
                title="Open Executive Management Portal"
              >
                <Award size={14} className="text-[#C2410C] dark:text-orange-400" />
                <span>Executive Management</span>
              </button>
            )}

            {/* Highlighted Active Counsellor Profile Badge (shown for Counsellor role) */}
            {userRole === "Counsellor" && (
              <div className="flex items-center gap-3 px-4 py-2 min-w-[178px] bg-[#FFF4E8] dark:bg-slate-800 border border-[#F4BC86] dark:border-slate-700 rounded-xl shadow-2xs transition-all" title="Private Active Counsellor Workspace">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#C2410C] to-[#9A3412] text-white flex items-center justify-center font-black text-sm shrink-0 shadow-2xs">
                  {activeCounsellor?.name ? activeCounsellor.name.slice(0, 2).toUpperCase() : "SR"}
                </div>
                <div className="text-left leading-tight pr-1">
                  <span className="block text-sm font-black text-[#1C0D06] dark:text-slate-100 capitalize tracking-wide">
                    {activeCounsellor?.name || "Sravan"}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] font-extrabold text-[#7F1D1D] dark:text-orange-300 uppercase tracking-wider mt-0.5">
                    <Lock size={10} className="text-[#C2410C] dark:text-orange-400" />
                    <span>Active Counsellor</span>
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setActiveView("list");
                setSelectedEnquiry(null);
                setInspectingEnquiry(null);
                setSelectedMetricCard(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-2 border rounded-xl text-xs font-extrabold transition-all shadow-2xs cursor-pointer active:scale-95 ${
                activeView === "list"
                  ? "bg-[#FFE6CC] dark:bg-orange-950/60 text-[#7F1D1D] dark:text-orange-300 border-[#EA580C] dark:border-orange-700"
                  : "bg-[#FFF4E8] hover:bg-[#FFE6CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F3C89B] dark:border-slate-700"
              }`}
              title="Go to Counsellor Home Page"
            >
              <Home size={14} className={activeView === "list" ? "text-[#9A3412] dark:text-orange-300" : "text-[#7F1D1D] dark:text-slate-300"} />
              <span>Home</span>
            </button>

            <div
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-extrabold border ${
                isCloudSyncing || isRefreshingDept
                  ? "bg-[#FFFBEB] dark:bg-amber-900/30 text-[#B45309] dark:text-amber-300 border-[#FDE68A] dark:border-amber-700"
                  : "bg-[#ECFDF5] dark:bg-emerald-900/30 text-[#065F46] dark:text-emerald-300 border-[#6EE7B7] dark:border-emerald-700"
              }`}
              title={
                isCloudSyncing || isRefreshingDept
                  ? "Fetching latest cloud records from BOMISDATABASE..."
                  : `Synced cleanly with BOMISDATABASE${lastCloudSyncAt ? ` at ${lastCloudSyncAt}` : ""}`
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isCloudSyncing || isRefreshingDept
                    ? "bg-amber-500 animate-ping"
                    : "bg-[#059669]"
                }`}
              />
              <span>
                {isCloudSyncing || isRefreshingDept
                  ? "Syncing Cloud..."
                  : "Cloud Live"}
              </span>
            </div>

            <button
              type="button"
              onClick={handleRefreshDept}
              disabled={isRefreshingDept || isCloudSyncing}
              className="flex items-center gap-1.5 px-3 py-2 bg-[#FFF4E8] hover:bg-[#FFE6CC] dark:bg-orange-950/60 dark:hover:bg-orange-900/60 text-[#7F1D1D] dark:text-orange-300 border border-[#F4BC86] dark:border-orange-800 rounded-xl text-xs font-extrabold transition-all shadow-2xs cursor-pointer active:scale-95 disabled:opacity-60"
              title="Force Fresh Pull from Cloud Database (Stay on Page)"
            >
              <RefreshCw size={14} className={isRefreshingDept || isCloudSyncing ? "animate-spin text-[#C2410C]" : "text-[#C2410C] dark:text-orange-400"} />
              <span>{isRefreshingDept || isCloudSyncing ? "Syncing..." : "Refresh Dept"}</span>
            </button>

            {toggleTheme && (
              <button
                onClick={toggleTheme}
                className="p-2 rounded-xl bg-[#FFF4E8] dark:bg-slate-800 text-[#7F1D1D] dark:text-slate-200 hover:bg-[#FFE6CC] border border-[#F3C89B] dark:border-slate-700 transition-all cursor-pointer"
                title="Toggle Theme"
              >
                {theme === "dark" ? <Sun size={16} className="text-[#F6AD55]" /> : <Moon size={16} />}
              </button>
            )}

            {onLogout && (
              <button
                onClick={onLogout}
                className="flex items-center gap-1.5 px-3 py-2 bg-[#FFF1F2] hover:bg-[#FFE4E6] dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-[#9F1239] dark:text-rose-300 border border-[#FECDD3] dark:border-rose-800 rounded-xl text-xs font-extrabold transition-all shadow-2xs cursor-pointer"
              >
                <LogOut size={14} />
                <span>Log Out Session</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Action Toolbar - Light Orange, Biscuit & Dark Orange CTA */}
      <div className="bg-white dark:bg-slate-900 text-[#1C0D06] dark:text-white px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl shadow-xs border border-[#F3C89B] dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap w-full">
          {/* Warm Biscuit & Maroon Utility Buttons */}

          <button
            type="button"
            onClick={() => {
              setCurrentPasswordInput("");
              setNewPasswordInput("");
              setConfirmPasswordInput("");
              setPasswordSuccessMsg("");
              setPasswordErrorMsg("");
              setIsChangePasswordModalOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95"
            title="Reset or change your login password"
          >
            <KeyRound size={14} className="text-[#9A3412] dark:text-orange-400" />
            <span>Change Password</span>
          </button>

          <button
            onClick={() => guardWhileRecordingActive(() => setActiveView("audio-desk"))}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border shadow-2xs active:scale-95 ${
              activeView === "audio-desk"
                ? "bg-[#FFE3C2] dark:bg-orange-950/60 text-[#7F1D1D] dark:text-orange-300 border-[#EA580C] dark:border-orange-700"
                : "bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700"
            }`}
          >
            <Headphones size={14} className={activeView === "audio-desk" ? "text-[#7F1D1D] dark:text-orange-300" : "text-[#9A3412] dark:text-orange-400"} /> 
            <span>Meeting Audios</span>
            {recordedCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-md bg-[#FCEBD9] dark:bg-slate-700 text-[#7F1D1D] dark:text-slate-100 font-mono text-[10px] font-black border border-[#E8BE92] dark:border-slate-600">
                {recordedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95"
            title="Generate 1-Click Day, Week, and Month reports for WhatsApp"
          >
            <Send size={14} className="text-[#9A3412] dark:text-orange-400" />
            <span>1-Click WhatsApp Report</span>
          </button>

          <button
            type="button"
            onClick={() => setIsTokenListReportModalOpen(true)}
            className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95"
            title="View Day-Wise & Custom Date Range Total Token Count Report"
          >
            <FileText size={14} className="text-[#9A3412] dark:text-orange-400" />
            <span>Token Count Report</span>
          </button>

          <button
            type="button"
            onClick={() => setIsTargetModalOpen(true)}
            className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95 whitespace-nowrap shrink-0"
            title="View Grade-Wise Admission Count vs Management Targets (Live Sync)"
          >
            <Target size={14} className="text-[#9A3412] dark:text-orange-400" />
            <span>Targets &amp; Admission Count</span>
            <span className="px-1.5 py-0.2 rounded-md bg-[#FCEBD9] dark:bg-slate-700 text-[#7F1D1D] dark:text-slate-100 font-mono text-[10px] font-black border border-[#E8BE92] dark:border-slate-600 tabular-nums">
              {counsellorTargetTracker.toolbarConfirmed}/{counsellorTargetTracker.toolbarTarget}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadFullBackup}
            className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95"
            title="Download complete JSON Backup of all Enquiries, Tokens & Counsellor Data"
          >
            <Download size={14} className="text-[#9A3412] dark:text-orange-400" />
            <span>Backup Data</span>
          </button>

          <button
            type="button"
            onClick={() => backupRestoreInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95"
            title="Restore Enquiries & Tokens from a previously downloaded JSON backup file"
          >
            <Upload size={14} className="text-[#9A3412] dark:text-orange-400" />
            <span>Restore Backup</span>
          </button>
          <input
            ref={backupRestoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreFullBackup}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => {
              setParentKioskDefaultMode("print_qr");
              setIsParentKioskModalOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95"
            title="Open or Print Reception Self-Registration QR Kiosk Poster"
          >
            <Smartphone size={14} className="text-[#9A3412] dark:text-orange-400" />
            <span>Reception QR Desk</span>
            {pendingParentEntries.length > 0 ? (
              <span className="px-1.5 py-0.5 rounded-md bg-[#FFF1F2] text-[#9F1239] border border-[#FECDD3] text-[10px] font-black">
                {pendingParentEntries.length} IN LOUNGE
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#ECFDF5] text-[#065F46] border border-[#6EE7B7] text-[9px] font-extrabold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                <span>LIVE</span>
              </span>
            )}
          </button>

          {userRole !== "Counsellor" && (
            <button
              onClick={() => guardWhileRecordingActive(() => { window.location.href = "/?portal=management"; })}
              className="px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700 shadow-2xs active:scale-95"
              title="Open Executive Management Portal"
            >
              <Award size={14} className="text-[#9A3412] dark:text-orange-400" />
              <span>Executive Desk</span>
            </button>
          )}

          {userRole !== "Counsellor" && (
            <button
              onClick={() => guardWhileRecordingActive(() => setActiveView("accounts"))}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border shadow-2xs active:scale-95 ${
                activeView === "accounts"
                  ? "bg-[#FFE3C2] dark:bg-orange-950/60 text-[#7F1D1D] dark:text-orange-300 border-[#EA580C] dark:border-orange-700"
                  : "bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border-[#F4C99D] dark:border-slate-700"
              }`}
            >
              <KeyRound size={14} className={activeView === "accounts" ? "text-[#7F1D1D] dark:text-orange-300" : "text-[#9A3412] dark:text-orange-400"} />
              <span>Counsellor Accounts &amp; Access ({localAccounts.length})</span>
            </button>
          )}

          {activeView !== "list" && (
            <button
              onClick={() => guardWhileRecordingActive(() => setActiveView("list"))}
              className="px-3 py-2 bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer border border-[#F4C99D] dark:border-slate-700 shadow-2xs"
            >
              <FileText size={14} className="text-[#9A3412] dark:text-orange-400" />
              <span>All Enquiries List</span>
            </button>
          )}

          {/* Single Standout Dark Orange Primary CTA */}
          <button
            onClick={() => guardWhileRecordingActive(startNewEnquiry)}
            className="sm:ml-auto px-4 py-2 bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white border border-[#9A3412] rounded-xl text-xs font-black tracking-wide shadow-sm transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <PlusCircle size={15} />
            <span>New Admission Form</span>
          </button>
        </div>
      </div>

      {/* Active In-Progress Claimed Lead Recovery Banner */}
      {activeDraft && activeDraft.formData && activeDraft.formData.studentName && activeView !== "form" && (!activeDraft.counsellorId || !activeCounsellor?.id || String(activeDraft.counsellorId).toLowerCase() === activeCounsellor.id.toLowerCase()) && (
        <div className="p-4 bg-[#FFFBEB] dark:bg-amber-950/40 text-[#0F172A] dark:text-amber-100 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xs border border-[#FDE68A] dark:border-amber-800 border-l-4 border-l-[#D97706] animate-in fade-in slide-in-from-top-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] dark:bg-amber-900/60 flex items-center justify-center shrink-0 border border-[#FDE68A] dark:border-amber-700 text-[#B45309] dark:text-amber-300">
              <Zap size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-[#FEF3C7] dark:bg-amber-900 text-[#92400E] dark:text-amber-200 border border-[#FDE68A] dark:border-amber-700 text-[10px] font-extrabold uppercase tracking-wider">
                  In-Progress Claimed Lead
                </span>
                <span className="text-xs font-bold text-[#475569] dark:text-amber-200">
                  Student: <strong className="text-[#0F172A] dark:text-white font-black">{activeDraft.formData.studentName}</strong> (Class {activeDraft.formData.applyingForClass})
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] dark:text-amber-200/80 mt-0.5 font-medium">
                Parent details auto-filled from reception kiosk. Click below to resume filling the admission form without losing data.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFormData(activeDraft.formData);
                if (activeDraft.siblingFormData) {
                  setSiblingFormData(activeDraft.siblingFormData);
                  setIsJointSiblingMode(true);
                }
                setSelectedEnquiry(null);
                setActiveView("form");
              }}
              className="px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
            >
              <FileText size={14} />
              <span>Resume &amp; Complete Admission Form</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm("Release this claimed token back to the queue and discard draft?")) {
                  handleReleasePendingClaimedToken(pendingUnsavedClaim);
                }
              }}
              className="p-2 bg-white hover:bg-[#FFF1F2] text-[#64748B] hover:text-[#BE123C] border border-[#FDE68A] rounded-xl transition-all cursor-pointer"
              title="Release token back to queue & discard draft"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* LIVE FOLLOW-UP & POST-ENTRANCE TEST REMINDER NOTIFICATION BANNER */}
      {activeView === "list" && !isFollowUpBannerDismissed && totalActionableFollowUpAlerts > 0 && (
        <div className="p-3.5 sm:px-4 rounded-2xl bg-gradient-to-r from-[#FFF3E3] via-[#FFF8F0] to-purple-50/70 dark:from-orange-950/50 dark:via-slate-900 dark:to-purple-950/30 border border-[#F4BC86] dark:border-orange-800/70 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <span className="p-2 rounded-xl bg-[#C2410C] text-white shrink-0 shadow-2xs">
              <Bell size={16} />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black text-[#1C0D06] dark:text-white">
                  Follow-Up &amp; Entrance Test Alerts ({totalActionableFollowUpAlerts} Pending)
                </span>
                {todayFollowUps.length > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 text-[#C2410C] dark:text-orange-300 border border-[#F4BC86] dark:border-orange-700 text-[10px] font-black">
                    {todayFollowUps.length} Follow-Up Today
                  </span>
                )}
                {overdueFollowUps.length > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#FFF1F2] dark:bg-rose-950 text-[#9F1239] dark:text-rose-300 border border-[#FECDD3] dark:border-rose-700 text-[10px] font-black">
                    {overdueFollowUps.length} Follow-Up Overdue
                  </span>
                )}
                {entranceTodayFollowUps.length > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-700 text-[10px] font-black">
                    {entranceTodayFollowUps.length} Entrance Test Today
                  </span>
                )}
                {entranceOverdueFollowUps.length > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#FFF1F2] dark:bg-rose-950 text-purple-900 dark:text-rose-200 border border-purple-300 dark:border-rose-700 text-[10px] font-black">
                    {entranceOverdueFollowUps.length} Entrance Test Overdue
                  </span>
                )}
              </div>
              <p className="text-[11px] font-semibold text-[#5C2B10] dark:text-slate-300 mt-0.5">
                Regular Follow-ups and Entrance Test Today / Overdue calls are tracked separately for zero confusion.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {(entranceTodayFollowUps.length > 0 || entranceOverdueFollowUps.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setIsFollowUpHubCollapsed(false);
                  setFollowUpTab("entrance");
                  setEntranceSubTab(entranceOverdueFollowUps.length > 0 ? "overdue" : "today");
                }}
                className="px-2.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-extrabold transition-all cursor-pointer shadow-2xs"
              >
                Open Entrance Test ({entranceTodayFollowUps.length + entranceOverdueFollowUps.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsFollowUpAlertsModalOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-[#FFE8CC] text-[#7F1D1D] dark:text-orange-300 border border-[#F4C99D] dark:border-slate-700 text-[11px] font-extrabold transition-all cursor-pointer"
            >
              View All Alerts
            </button>
            <button
              type="button"
              onClick={() => {
                setIsFollowUpBannerDismissed(true);
                try { sessionStorage.setItem("counsellor_followup_alert_dismissed_v1", "true"); } catch {}
              }}
              className="p-1.5 rounded-lg text-[#9A3412] hover:bg-[#FFE8CC] dark:text-slate-400 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Dismiss reminder banner for this session"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* SMART SCHEDULED FOLLOW-UP CALLS NOTIFICATION HUB */}
      {activeView === "list" && (
        <div className="rounded-2xl transition-all border shadow-xs overflow-hidden bg-white dark:bg-slate-900 border-[#F3C89B] dark:border-slate-800">
          {/* Hub Header Bar */}
          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#FCEBD9] dark:border-slate-800 bg-gradient-to-r from-[#FFF8F0] to-white dark:from-slate-900 dark:to-slate-900">
            <div className="flex items-center gap-3">
              <span className={`p-2.5 rounded-xl shrink-0 border ${
                totalActionableFollowUpAlerts > 0
                  ? "bg-[#FFF3E3] dark:bg-orange-950/60 text-[#9A3412] dark:text-orange-400 border-[#F4BC86] dark:border-orange-800"
                  : "bg-[#FFF6EC] dark:bg-slate-800 text-[#9A3412] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
              }`}>
                <Clock size={18} />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-black tracking-wide text-[#1C0D06] dark:text-white flex items-center gap-1.5">
                    <span>TODAY'S SCHEDULED PARENT FOLLOW-UPS</span>
                  </h3>
                  {todayFollowUps.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#FFF3E3] dark:bg-orange-950 text-[#9A3412] dark:text-orange-300 border border-[#F4BC86] dark:border-orange-800 text-xs font-extrabold">
                      <Phone size={11} />
                      <span>{todayFollowUps.length} Due Today</span>
                    </span>
                  )}
                  {overdueFollowUps.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#FFF1F2] dark:bg-rose-950 text-[#9F1239] dark:text-rose-300 border border-[#FECDD3] dark:border-rose-800 text-xs font-extrabold">
                      <AlertTriangle size={11} />
                      <span>{overdueFollowUps.length} Overdue</span>
                    </span>
                  )}
                  {(entranceTodayFollowUps.length > 0 || entranceOverdueFollowUps.length > 0) && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-800 text-xs font-extrabold">
                      <GraduationCap size={11} />
                      <span>
                        Entrance Test: {entranceTodayFollowUps.length} Today · {entranceOverdueFollowUps.length} Overdue
                      </span>
                    </span>
                  )}
                  {totalActionableFollowUpAlerts === 0 && (
                    <span className="px-2.5 py-0.5 rounded-md bg-[#ECFDF5] dark:bg-emerald-950 text-[#065F46] dark:text-emerald-300 text-xs font-extrabold border border-[#6EE7B7] dark:border-emerald-800">
                      All Calls Caught Up ({upcomingFollowUps.length} upcoming scheduled)
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold text-[#5C2B10] dark:text-slate-400 mt-0.5">
                  {userRole === "Counsellor" && activeCounsellor
                    ? `Showing scheduled follow-up & entrance test follow-up dates assigned to ${activeCounsellor.name} (${activeCounsellor.id}).`
                    : `Admissions Desk Department Follow-ups & Entrance Test Follow-ups (${counsellorScopeEnquiries.length} total active records).`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => setIsFollowUpAlertsModalOpen(true)}
                className={`relative px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                  totalActionableFollowUpAlerts > 0
                    ? "bg-[#FFF1F2] hover:bg-[#FFE4E6] dark:bg-rose-950/60 text-[#9F1239] dark:text-rose-200 border-[#FECDD3] dark:border-rose-800"
                    : "bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 text-[#2B1004] dark:text-slate-300 border-[#F4C99D] dark:border-slate-700"
                }`}
                title="Open Follow-Up & Post-Entrance Test Alerts Center"
              >
                <Bell size={14} className={totalActionableFollowUpAlerts > 0 ? "text-[#BE123C] dark:text-rose-300" : "text-[#9A3412]"} />
                <span>Alerts ({totalActionableFollowUpAlerts})</span>
              </button>

              <button
                type="button"
                onClick={toggleFollowUpHubCollapsed}
                className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#FFF6EC] dark:bg-slate-800 hover:bg-[#FFE8CC] dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-300 border border-[#F4C99D] dark:border-slate-700 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                {isFollowUpHubCollapsed ? (
                  <>
                    <ChevronDown size={14} className="text-[#9A3412]" />
                    <span>Expand Calls ({totalActionableFollowUpAlerts})</span>
                  </>
                ) : (
                  <>
                    <ChevronUp size={14} className="text-[#9A3412]" />
                    <span>Minimize</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Hub Content (when expanded) */}
          {!isFollowUpHubCollapsed && (
            <div className="p-4 space-y-4">
              {/* Filter Tabs & Quick Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setFollowUpTab("today")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer border ${
                      followUpTab === "today"
                        ? "bg-[#FFE6CC] dark:bg-orange-950/60 text-[#7F1D1D] dark:text-orange-300 border-[#EA580C] dark:border-orange-700 shadow-2xs"
                        : "bg-[#FFF6EC] dark:bg-slate-800 text-[#4A1C07] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700 hover:bg-[#FFE8CC]"
                    }`}
                  >
                    Due Today ({todayFollowUps.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowUpTab("overdue")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer border ${
                      followUpTab === "overdue"
                        ? "bg-[#FFF1F2] dark:bg-rose-950/60 text-[#9F1239] dark:text-rose-300 border-[#FECDD3] dark:border-rose-700 shadow-2xs"
                        : "bg-[#FFF6EC] dark:bg-slate-800 text-[#4A1C07] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700 hover:bg-[#FFE8CC]"
                    }`}
                  >
                    Overdue ({overdueFollowUps.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowUpTab("upcoming")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer border ${
                      followUpTab === "upcoming"
                        ? "bg-[#FFE6CC] dark:bg-orange-950/60 text-[#7F1D1D] dark:text-orange-300 border-[#EA580C] dark:border-orange-700 shadow-2xs"
                        : "bg-[#FFF6EC] dark:bg-slate-800 text-[#4A1C07] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700 hover:bg-[#FFE8CC]"
                    }`}
                  >
                    Upcoming ({upcomingFollowUps.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowUpTab("all")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer border ${
                      followUpTab === "all"
                        ? "bg-[#C2410C] dark:bg-orange-700 text-white border-[#9A3412] dark:border-orange-600 shadow-2xs"
                        : "bg-[#FFF6EC] dark:bg-slate-800 text-[#4A1C07] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700 hover:bg-[#FFE8CC]"
                    }`}
                  >
                    All Follow-ups ({allFollowUpsWithInfo.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowUpTab("entrance")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer border flex items-center gap-1.5 ${
                      followUpTab === "entrance"
                        ? "bg-purple-600 dark:bg-purple-700 text-white border-purple-700 dark:border-purple-600 shadow-2xs"
                        : "bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border-purple-200 dark:border-purple-800 hover:bg-purple-100"
                    }`}
                  >
                    <GraduationCap size={13} />
                    <span>Entrance Test Follow-ups ({entranceTestFollowUps.length})</span>
                  </button>
                </div>

                <div className="relative sm:w-64">
                  <Search size={14} className="absolute left-3 top-2.5 text-[#9A3412]" />
                  <input
                    type="text"
                    value={followUpSearchQuery}
                    onChange={(e) => setFollowUpSearchQuery(e.target.value)}
                    placeholder="Search parent / student / phone..."
                    className="w-full pl-8 pr-3 py-1.5 bg-[#FFF8F0] dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl text-xs font-bold text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                  />
                </div>
              </div>

              {/* Entrance Test Sub-Tabs: Today / Overdue / All (No Upcoming) */}
              {followUpTab === "entrance" && (
                <div className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/60">
                  <span className="text-[11px] font-black text-purple-900 dark:text-purple-200 uppercase tracking-wide mr-1 flex items-center gap-1">
                    <GraduationCap size={12} />
                    <span>Entrance Test:</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEntranceSubTab("today")}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer border ${
                      entranceSubTab === "today"
                        ? "bg-purple-600 text-white border-purple-600 shadow-2xs"
                        : "bg-white dark:bg-slate-900 text-purple-800 dark:text-purple-200 border-purple-200 dark:border-purple-800 hover:bg-purple-100"
                    }`}
                  >
                    Today ({entranceTodayFollowUps.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntranceSubTab("overdue")}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer border ${
                      entranceSubTab === "overdue"
                        ? "bg-[#BE123C] text-white border-[#BE123C] shadow-2xs"
                        : "bg-white dark:bg-slate-900 text-[#9F1239] dark:text-rose-300 border-[#FECDD3] dark:border-rose-800 hover:bg-[#FFF1F2]"
                    }`}
                  >
                    Overdue ({entranceOverdueFollowUps.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntranceSubTab("all")}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer border ${
                      entranceSubTab === "all"
                        ? "bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    All Entrance Tests ({entranceTestFollowUps.length})
                  </button>
                </div>
              )}

              {/* Display Follow-up Cards */}
              {(() => {
                type FollowUpCardEntry = {
                  enquiry: CounsellingEnquiry;
                  info: ReturnType<typeof getFollowUpStatusInfo>;
                  hasTestEvaluated?: boolean;
                  isEntranceToday?: boolean;
                  isEntranceOverdue?: boolean;
                };
                let list: FollowUpCardEntry[] =
                  followUpTab === "today" ? todayFollowUps :
                  followUpTab === "overdue" ? overdueFollowUps :
                  followUpTab === "upcoming" ? upcomingFollowUps :
                  followUpTab === "entrance" ? (
                    entranceSubTab === "today" ? entranceTodayFollowUps :
                    entranceSubTab === "overdue" ? entranceOverdueFollowUps :
                    entranceTestFollowUps
                  ) :
                  allFollowUpsWithInfo;

                if (followUpSearchQuery.trim()) {
                  const q = followUpSearchQuery.toLowerCase();
                  list = list.filter(item => {
                    const e = item.enquiry;
                    return (
                      e.studentName?.toLowerCase().includes(q) ||
                      e.fatherName?.toLowerCase().includes(q) ||
                      e.motherName?.toLowerCase().includes(q) ||
                      e.contactNo?.includes(q) ||
                      e.whatsappNo?.includes(q) ||
                      e.enquiryNo?.toLowerCase().includes(q) ||
                      e.applyingForClass?.toLowerCase().includes(q) ||
                      e.entranceTestResult?.toLowerCase().includes(q)
                    );
                  });
                }

                if (list.length === 0) {
                  return (
                    <div className="p-8 text-center bg-white/60 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                      <Clock size={32} className="mx-auto text-slate-400 mb-2 opacity-50" />
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        {followUpTab === "today"
                          ? "No calls scheduled for today! All parent follow-ups are up to date."
                          : followUpTab === "overdue"
                          ? "No overdue calls! Great job maintaining fast parent response times."
                          : followUpTab === "entrance" && entranceSubTab === "today"
                          ? "No Entrance Test calls due today!"
                          : followUpTab === "entrance" && entranceSubTab === "overdue"
                          ? "No overdue Entrance Test follow-ups! All caught up."
                          : followUpTab === "entrance"
                          ? "No Entrance Test students waiting for follow-up."
                          : "No records found matching this filter."}
                      </p>
                      {followUpTab === "today" && upcomingFollowUps.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFollowUpTab("upcoming")}
                          className="mt-2 text-xs font-extrabold text-orange-600 hover:underline cursor-pointer"
                        >
                          View {upcomingFollowUps.length} upcoming scheduled call(s) →
                        </button>
                      )}
                      {followUpTab === "entrance" && entranceSubTab === "today" && entranceOverdueFollowUps.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEntranceSubTab("overdue")}
                          className="mt-2 text-xs font-extrabold text-[#BE123C] hover:underline cursor-pointer"
                        >
                          View {entranceOverdueFollowUps.length} overdue Entrance Test follow-up(s) →
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 max-h-[500px] overflow-y-auto pr-1">
                    {list.map(({ enquiry, info, hasTestEvaluated, isEntranceToday, isEntranceOverdue }) => {
                      const cleanPhone = (enquiry.contactNo || "").replace(/\D/g, "");
                      const isEntranceTest = enquiry.admissionStatus === "Entrance Test Required";
                      const testDone =
                        hasTestEvaluated ??
                        Boolean(
                          (enquiry.entranceTestResult && enquiry.entranceTestResult !== "Pending") ||
                          enquiry.entranceTestMarks?.trim() ||
                          enquiry.entranceTestFeedback?.trim()
                        );
                      return (
                        <div
                          key={`followup-${enquiry.id}-${info?.dmy || "nodate"}`}
                          className={`p-4 rounded-xl border transition-all shadow-2xs hover:shadow-sm flex flex-col justify-between gap-3 ${
                            info?.isToday || isEntranceToday
                              ? "bg-white dark:bg-slate-900 border-[#FDBA74] dark:border-orange-500 border-l-4 border-l-[#EA580C]"
                              : info?.isOverdue || isEntranceOverdue
                              ? "bg-[#FFF1F2]/40 dark:bg-rose-950/20 border-[#FECDD3] dark:border-red-900/60 border-l-4 border-l-[#BE123C]"
                              : isEntranceTest && testDone
                              ? "bg-purple-50/40 dark:bg-purple-950/20 border-purple-200 dark:border-purple-800 border-l-4 border-l-purple-600"
                              : "bg-white dark:bg-slate-900 border-[#E2E8F0] dark:border-slate-800"
                          }`}
                        >
                          <div>
                            {/* Card Top: Status & Date Badges */}
                            <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {info?.isToday ? (
                                  <span className="px-2.5 py-0.5 rounded-md bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA] text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1">
                                    DUE TODAY
                                  </span>
                                ) : info?.isOverdue ? (
                                  <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3] text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1">
                                    OVERDUE BY {Math.abs(info.diffDays)} DAY{Math.abs(info.diffDays) !== 1 ? "S" : ""}
                                  </span>
                                ) : isEntranceToday ? (
                                  <span className="px-2.5 py-0.5 rounded-md bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA] text-[10px] font-extrabold uppercase tracking-wider">
                                    TODAY · TEST DONE
                                  </span>
                                ) : isEntranceOverdue ? (
                                  <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3] text-[10px] font-extrabold uppercase tracking-wider">
                                    OVERDUE · CALL NEEDED
                                  </span>
                                ) : info ? (
                                  <span className="px-2.5 py-0.5 rounded-md bg-[#EFF6FF] dark:bg-blue-950 text-[#1D4ED8] dark:text-blue-300 text-[10px] font-bold border border-[#BFDBFE] dark:border-blue-800">
                                    Scheduled: {info.dmy}
                                  </span>
                                ) : testDone ? (
                                  <span className="px-2.5 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-700 text-[10px] font-extrabold uppercase tracking-wider">
                                    TEST DONE · SCHEDULE CALL
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider">
                                    TEST PENDING
                                  </span>
                                )}

                                {isEntranceTest && (
                                  <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-700 text-[10px] font-black flex items-center gap-1">
                                    <GraduationCap size={10} />
                                    <span>
                                      Entrance Test{enquiry.entranceTestResult && enquiry.entranceTestResult !== "Pending" ? ` · ${enquiry.entranceTestResult}` : ""}
                                      {enquiry.entranceTestMarks ? ` (${enquiry.entranceTestMarks})` : ""}
                                    </span>
                                  </span>
                                )}

                                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#F1F5F9] dark:bg-slate-800 text-[#475569] dark:text-slate-400 font-bold">
                                  #{enquiry.enquiryNo || enquiry.id}
                                </span>
                              </div>

                              <span className="text-[11px] font-bold text-[#64748B] dark:text-slate-400 flex items-center gap-1">
                                <Calendar size={12} className="text-slate-400" />
                                <span>
                                  {info ? (
                                    <>Target: <strong className="text-[#0F172A] dark:text-white">{info.dmy}</strong></>
                                  ) : enquiry.entranceTestDate ? (
                                    <>Test: <strong className="text-[#0F172A] dark:text-white">{enquiry.entranceTestDate}</strong></>
                                  ) : (
                                    <>No call date yet</>
                                  )}
                                </span>
                              </span>
                            </div>

                            {/* Student & Parent Info */}
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <h4 className="text-sm font-black text-[#0F172A] dark:text-white flex items-center gap-2">
                                  <span>{enquiry.studentName}</span>
                                  <span className="px-2 py-0.5 rounded-md bg-[#F1F5F9] dark:bg-slate-800 text-[#1E293B] dark:text-slate-200 text-[10px] font-bold border border-[#CBD5E1] dark:border-slate-700">
                                    Class: {enquiry.applyingForClass}
                                  </span>
                                </h4>
                                <p className="text-xs text-[#475569] dark:text-slate-400 mt-1">
                                  Parent: <strong className="text-[#0F172A] dark:text-slate-200">{enquiry.fatherName || enquiry.motherName || "Parent"}</strong>
                                  {enquiry.contactNo && (
                                    <span className="font-mono ml-2 text-[#1E293B] dark:text-slate-300 font-bold">
                                      • {enquiry.contactNo}
                                    </span>
                                  )}
                                </p>
                              </div>

                              <span className="text-[10px] px-2 py-0.5 rounded bg-[#F1F5F9] dark:bg-slate-800 text-[#475569] dark:text-slate-300 border border-[#E2E8F0] dark:border-slate-700 font-bold shrink-0">
                                {enquiry.counsellorName ? `Assigned: ${enquiry.counsellorName.split(" ")[0]}` : "Assigned"}
                              </span>
                            </div>

                            {/* Remarks & Call Notepad Summary (Always visible & 1-click editable) */}
                            {(() => {
                              const logs = enquiry.followUpLogs || [];
                              const latestLog = logs.length > 0 ? logs[logs.length - 1] : null;
                              const displayRemark = enquiry.followUpRemarks || enquiry.counsellorObservations;
                              return (
                                <div className="mt-2 p-2.5 bg-[#FFF6EC] dark:bg-slate-800/60 rounded-lg text-[11px] text-[#4A1C07] dark:text-slate-300 border border-[#F3C89B] dark:border-slate-700/60 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-black text-[#7F1D1D] dark:text-orange-300 text-[10px] uppercase tracking-wide">
                                        Remarks &amp; Call Notes
                                      </span>
                                      {logs.length > 0 && (
                                        <span className="px-1.5 py-0.2 rounded bg-orange-200/70 dark:bg-orange-950 text-[#9A3412] dark:text-orange-300 text-[9px] font-black">
                                          {logs.length} Note{logs.length !== 1 ? "s" : ""}
                                        </span>
                                      )}
                                      {enquiry.amountPaid && enquiry.amountPaid > 0 ? (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-black text-[9px] border border-emerald-300 dark:border-emerald-800">
                                          ₹{enquiry.amountPaid.toLocaleString("en-IN")} Paid
                                        </span>
                                      ) : null}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => openFollowUpNotepad(enquiry)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-slate-700 text-[#9A3412] dark:text-amber-300 border border-[#E5B88B] dark:border-slate-600 text-[10px] font-extrabold transition-all cursor-pointer shrink-0"
                                      title="Open Call Notepad to view history & edit/add parent response"
                                    >
                                      <StickyNote size={11} />
                                      <span>Edit / Notepad</span>
                                    </button>
                                  </div>

                                  {displayRemark ? (
                                    <p className="line-clamp-2 leading-snug">
                                      {displayRemark}
                                    </p>
                                  ) : (
                                    <p className="text-[10.5px] italic text-slate-400 dark:text-slate-500">
                                      No call remarks yet — click Notepad to jot down what parent said.
                                    </p>
                                  )}

                                  {latestLog && latestLog.notes !== displayRemark && (
                                    <div className="pt-1 border-t border-[#F3C89B]/60 dark:border-slate-700 text-[10px] text-[#5C2B10] dark:text-slate-400 line-clamp-1">
                                      <span className="font-bold">Last Note ({latestLog.timestamp}):</span> {latestLog.notes}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          {/* 1-Click Action Buttons Bar */}
                          <div className="pt-2.5 border-t border-[#F1F5F9] dark:border-slate-800 flex items-center justify-between gap-1.5 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {/* Direct Dial Call */}
                              <a
                                href={`tel:${cleanPhone}`}
                                className="px-2.5 py-1.5 bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] border border-[#6EE7B7] active:scale-95 rounded-xl text-xs font-bold shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                                title={`Call ${enquiry.studentName}'s parent (${enquiry.contactNo})`}
                              >
                                <Phone size={13} />
                                <span>Call</span>
                              </a>

                              {/* Direct WhatsApp */}
                              <button
                                type="button"
                                onClick={() => handleDirectWhatsAppFollowUp(enquiry)}
                                className="px-2.5 py-1.5 bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] active:scale-95 rounded-xl text-xs font-bold shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                                title="Send pre-filled WhatsApp follow-up greeting"
                              >
                                <MessageSquare size={13} />
                                <span>WhatsApp</span>
                              </button>

                              {/* Quick Call Notepad */}
                              <button
                                type="button"
                                onClick={() => openFollowUpNotepad(enquiry)}
                                className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 active:scale-95 rounded-xl text-xs font-extrabold shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                                title="Record what parent said on call & view past call notes without opening full form"
                              >
                                <StickyNote size={13} className="text-amber-700 dark:text-amber-300" />
                                <span>Notepad{(enquiry.followUpLogs?.length || 0) > 0 ? ` (${enquiry.followUpLogs!.length})` : ""}</span>
                              </button>

                              {/* Confirm Admission (Opens 2-Column Remarks + Amount Paid Modal) */}
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmingEnquiry(enquiry);
                                  setConfirmRemarks(enquiry.followUpRemarks || "");
                                  setConfirmAmountPaid(enquiry.amountPaid && enquiry.amountPaid > 0 ? String(enquiry.amountPaid) : "");
                                }}
                                className="px-2.5 py-1.5 bg-[#C2410C] hover:bg-[#9A3412] active:scale-95 text-white rounded-xl text-xs font-extrabold shadow-2xs transition-all flex items-center gap-1 cursor-pointer"
                                title="Enter Remarks & Fee Amount Paid to Confirm Admission"
                              >
                                <CheckCircle2 size={13} />
                                <span>Confirm</span>
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              {isEntranceTest && (
                                <button
                                  type="button"
                                  onClick={() => openEntranceTestModal(enquiry)}
                                  className="px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-700 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1 cursor-pointer"
                                  title="Update Entrance Test Marks, Result, Feedback & Next Call Date"
                                >
                                  <GraduationCap size={13} />
                                  <span>{testDone ? "Edit Marks" : "Marks / Test"}</span>
                                </button>
                              )}

                              {/* Quick Reschedule / Schedule Call */}
                              <button
                                type="button"
                                onClick={() => {
                                  setReschedulingEnquiry(enquiry);
                                  setReschedulePreserveEntranceStatus(enquiry.admissionStatus === "Entrance Test Required");
                                  setRescheduleCustomDate(
                                    enquiry.followUpDate ? dmyToYmd(enquiry.followUpDate) : dmyToYmd(getFutureDateDMY(1))
                                  );
                                  setRescheduleNote(enquiry.followUpRemarks || "");
                                  setRescheduleAmountPaid(enquiry.amountPaid && enquiry.amountPaid > 0 ? String(enquiry.amountPaid) : "");
                                }}
                                className="px-2.5 py-1.5 bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-300 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                                title="Update Remarks, Amount Paid & Schedule/Reschedule follow-up date"
                              >
                                <Clock size={13} className="text-[#9A3412]" />
                                <span>{info ? "Reschedule" : "Schedule Call"}</span>
                              </button>

                              {/* Not Interested */}
                              <button
                                type="button"
                                onClick={() => handleQuickNotInterested(enquiry)}
                                className="px-2.5 py-1.5 bg-[#FFF1F2] hover:bg-[#FFE4E6] dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-[#9F1239] dark:text-rose-300 border border-[#FECDD3] dark:border-rose-800/60 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 active:scale-95"
                                title="Mark parent as Not Interested"
                              >
                                <span>Not Interested</span>
                              </button>

                              {/* Open Form to view/edit */}
                              <button
                                type="button"
                                onClick={() => editEnquiry(enquiry)}
                                className="p-1.5 text-[#9A3412] hover:text-[#7F1D1D] hover:bg-[#FFE6CC] dark:hover:bg-slate-800 rounded-lg text-xs font-bold transition-all cursor-pointer"
                                title="Open full enquiry form"
                              >
                                <Edit3 size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Permanent Reception Walk-In Lounge & Parent QR Kiosk Desk */}
      {isLoungeHidden ? (
        /* Minimized / Closed Dock Bar */
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white dark:bg-slate-900 border border-[#F3C89B] dark:border-slate-800 rounded-2xl shadow-xs">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-xl bg-[#FFF3E3] dark:bg-orange-950/60 text-[#9A3412] dark:text-orange-400 border border-[#F4BC86] dark:border-orange-800 shrink-0">
              <Bell size={18} />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black tracking-wide text-[#1C0D06] dark:text-slate-100">
                  RECEPTION WALK-IN QUEUE &amp; PARENT QR KIOSK
                </span>
                {pendingParentEntries.length > 0 ? (
                  <span className="px-2.5 py-0.5 bg-[#FFF3E3] text-[#9A3412] border border-[#F4BC86] rounded-md text-xs font-extrabold">
                    {pendingParentEntries.length} Parent(s) Waiting in Lounge
                  </span>
                ) : (
                  <span className="text-[11px] font-extrabold text-[#065F46] dark:text-emerald-400">
                    • 0 Waiting (Lounge Clear)
                  </span>
                )}
              </div>
              <p className="text-[11px] font-semibold text-[#5C2B10] dark:text-slate-400 mt-0.5">
                Lounge view is currently closed/hidden. Click "Open / Show Lounge" to view and claim waiting parents.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => toggleLoungeHidden(false)}
              className="px-4 py-2 bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white rounded-xl text-xs font-black shadow-2xs active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Eye size={14} />
              <span>Open / Show Lounge {pendingParentEntries.length > 0 ? `(${pendingParentEntries.length})` : ""}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Full or Collapsed Lounge Card */
        <div className={`p-4.5 rounded-2xl shadow-xs transition-all border ${
          pendingParentEntries.length > 0
            ? "bg-[#FFF8EE] dark:bg-slate-900 border-[#F4BC86] dark:border-orange-700 text-[#1C0D06] dark:text-slate-100"
            : "bg-white dark:bg-slate-900 border-[#F3C89B] dark:border-slate-800 text-[#1C0D06] dark:text-slate-100"
        }`}>
          {/* Header Bar */}
          <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isLoungeCollapsed ? "" : "mb-3 pb-3 border-b border-[#FCEBD9] dark:border-white/10"
          }`}>
            <div className="flex items-center gap-3">
              <span className={`p-2.5 rounded-xl shrink-0 border ${
                pendingParentEntries.length > 0
                  ? "bg-[#FFEAD2] dark:bg-orange-950/60 text-[#9A3412] dark:text-orange-400 border-[#F4BC86] dark:border-orange-800"
                  : "bg-[#FFF6EC] dark:bg-slate-800 text-[#9A3412] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
              }`}>
                <Bell size={20} />
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-black tracking-wide text-[#1C0D06] dark:text-white">
                    RECEPTION WALK-IN QUEUE &amp; PARENT QR KIOSK
                  </h3>
                  {pendingParentEntries.length > 0 ? (
                    <span className="px-2.5 py-0.5 bg-[#FFEAD2] text-[#7F1D1D] border border-[#F4BC86] rounded-md text-xs font-black">
                      {pendingParentEntries.length} Parent(s) Waiting in Lounge
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300 rounded-md text-xs font-extrabold border border-[#6EE7B7] dark:border-emerald-800">
                      <span className="w-2 h-2 rounded-full bg-[#059669]" />
                      <span>Live Desk Active (0 Waiting)</span>
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold mt-0.5 text-[#5C2B10] dark:text-slate-400">
                  {pendingParentEntries.length > 0
                    ? isLoungeCollapsed
                      ? "Queue is minimized. Click 'Expand' to view waiting parent cards or 'Claim'."
                      : "Parents arrived and scanned reception QR on mobile. Click 'Claim Token' to pull their details directly into your admission form."
                    : "Parents visiting the school scan the Reception QR on their phone. When they submit, their card chimes and appears here in real-time."}
                </p>
              </div>
            </div>

            {/* Action & Window Control Buttons - Warm Biscuit & Dark Orange Highlight */}
            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => setIsTokenListReportModalOpen(true)}
                className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1.5 border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
                title="View Day-Wise, Weekly & Monthly Total Token Count Report"
              >
                <FileText size={13} className="text-[#9A3412] dark:text-orange-400" />
                <span>Token Report</span>
              </button>

              <button
                type="button"
                onClick={() => setIsReceptionQueueModalOpen(true)}
                className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1.5 border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
                title={`View reception queue & today's claimed tokens (${todayClaimedParentEntries.length})`}
              >
                <Users size={13} className="text-[#9A3412] dark:text-orange-400" />
                <span>Today's Claims ({todayClaimedParentEntries.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setIsDismissedLeadsModalOpen(true)}
                className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1.5 border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
                title={`View Dismissed Leads Archive (${dismissedParentEntries.length} archived)`}
              >
                <FolderArchive size={13} className="text-[#9A3412] dark:text-orange-400" />
                <span>Dismissed ({dismissedParentEntries.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setParentKioskDefaultMode("print_qr");
                  setIsParentKioskModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1.5 border bg-[#FFE6CC] hover:bg-[#FFD6AD] dark:bg-orange-950/60 dark:hover:bg-orange-900/60 text-[#7F1D1D] dark:text-orange-300 border-[#EA580C] dark:border-orange-800"
                title="Open or Print Reception Self-Registration QR Kiosk Poster"
              >
                <Smartphone size={13} className="text-[#9A3412] dark:text-orange-300" />
                <span>Poster</span>
              </button>

              {/* Clear All Waiting Test Entries (requires confirmation alert to prevent accidental deletion) */}
              {pendingParentEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClearConfirmModal(true)}
                  className="px-2.5 py-1.5 bg-[#FFF1F2] hover:bg-[#FFE4E6] text-[#9F1239] border border-[#FECDD3] rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1"
                  title="Clear / Dismiss all currently waiting entries (with confirmation)"
                >
                  <Trash2 size={13} />
                  <span>Clear ({pendingParentEntries.length})</span>
                </button>
              )}

              {/* Maximize / Compact Scroll Toggle (when entries > 3 and not collapsed) */}
              {!isLoungeCollapsed && pendingParentEntries.length > 3 && (
                <button
                  type="button"
                  onClick={toggleLoungeMaximized}
                  className="px-2.5 py-1.5 bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 text-[#2B1004] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer active:scale-95 flex items-center gap-1"
                  title={isLoungeMaximized ? "Switch to compact scroll view" : "Expand to full grid"}
                >
                  {isLoungeMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span>{isLoungeMaximized ? "Compact View" : "Expand Grid"}</span>
                </button>
              )}

              {/* Minimize / Collapse Toggle Button */}
              <button
                type="button"
                onClick={toggleLoungeCollapsed}
                className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1 border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 text-[#2B1004] dark:text-slate-200 border-[#F3C89B] dark:border-slate-700"
                title={isLoungeCollapsed ? "Expand queue cards" : "Minimize / Collapse queue cards"}
              >
                {isLoungeCollapsed ? <ChevronDown size={14} className="text-[#9A3412]" /> : <ChevronUp size={14} className="text-[#9A3412]" />}
                <span>{isLoungeCollapsed ? `Expand (${pendingParentEntries.length})` : "Minimize"}</span>
              </button>

              {/* Close / Hide Button */}
              <button
                type="button"
                onClick={() => toggleLoungeHidden(true)}
                className="p-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer active:scale-95 border bg-[#FFF6EC] hover:bg-[#FFF1F2] dark:bg-slate-800 text-[#7F1D1D] hover:text-[#9F1239] border-[#F3C89B] dark:border-slate-700"
                title="Hide Reception Lounge banner (You can reopen anytime)"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Lounge Content: Only shown when NOT collapsed */}
          {!isLoungeCollapsed && (
            <>
              {/* Sibling Admissions Alert Banner */}
              {pendingSiblingGroups.siblingGroups.length > 0 && (
                <div className="mb-3.5 p-3.5 rounded-2xl bg-[#FFF3E3] dark:bg-orange-950/70 border border-[#F4BC86] dark:border-orange-700 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-[#1C0D06] dark:text-white">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white dark:bg-orange-900 border border-[#F4BC86] dark:border-orange-700 flex items-center justify-center text-[#7F1D1D] dark:text-orange-200 shrink-0">
                      <Users size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-[#7F1D1D] text-white">
                          Sibling Admission Group Detected
                        </span>
                        <span className="text-xs text-[#7F1D1D] dark:text-orange-200 font-extrabold">
                          {pendingSiblingGroups.siblingGroups.length} family with multiple children in lounge
                        </span>
                      </div>
                      <p className="text-xs font-extrabold text-[#1C0D06] dark:text-white mt-1">
                        {pendingSiblingGroups.siblingGroups[0].entries.map(e => `${e.studentName} (Token #${e.dailyTokenNo || 1}, ${e.applyingForClass})`).join(" & ")}
                      </p>
                      <p className="text-[11px] font-semibold text-[#5C2B10] dark:text-orange-300">
                        Parent: {pendingSiblingGroups.siblingGroups[0].entries[0].fatherName || pendingSiblingGroups.siblingGroups[0].entries[0].motherName || "Same Family"} • Contact: {pendingSiblingGroups.siblingGroups[0].entries[0].contactNo}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartJointSiblingCounselling(pendingSiblingGroups.siblingGroups[0].entries[0], pendingSiblingGroups.siblingGroups[0].entries[1])}
                    className={`px-4 py-2 rounded-xl font-black text-xs shadow-2xs flex items-center gap-2 active:scale-95 transition-all shrink-0 cursor-pointer border ${
                      pendingUnsavedClaim
                        ? "bg-[#FFF8F0] hover:bg-[#FFE8CC] border-[#E8BE92] text-[#7F1D1D]"
                        : "bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white border-[#9A3412]"
                    }`}
                    title={pendingUnsavedClaim ? `Locked: Save ${pendingUnsavedClaim.tokenLabel} first` : "Start Joint Sibling Counselling"}
                  >
                    {pendingUnsavedClaim ? <Lock size={14} className="text-amber-600" /> : <Zap size={14} />}
                    <span>
                      {pendingUnsavedClaim
                        ? `Locked (Save ${pendingUnsavedClaim.tokenLabel} First)`
                        : `Start Joint Sibling Counselling (Tokens #${pendingSiblingGroups.siblingGroups[0].entries[0].dailyTokenNo || 1} & #${pendingSiblingGroups.siblingGroups[0].entries[1]?.dailyTokenNo || 2})`}
                    </span>
                  </button>
                </div>
              )}

              {pendingParentEntries.length > 0 ? (
                <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 ${
                  isLoungeMaximized ? "" : "max-h-[380px] overflow-y-auto pr-1"
                }`}>
                  {pendingParentEntries.map(entry => (
                    <div key={entry.id} className="relative pt-3 group">
                      {/* Clean Token Header Perched on Top of Card */}
                      <div className="absolute top-0 left-3 z-10 flex items-center gap-1">
                        <div className="flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-[#C2410C] to-[#9A3412] text-white rounded-lg border border-[#7C2D12] font-bold text-xs shadow-xs tracking-wide">
                          <span className="w-2 h-2 rounded-full bg-amber-300 inline-block" />
                          <span className="text-[10px] uppercase font-bold opacity-90">TOKEN</span>
                          <span className="text-sm font-black">#{entry.dailyTokenNo || 1}</span>
                          <span className="px-1.5 py-0.2 bg-white/15 rounded text-[10px] font-bold text-orange-50">
                            {entry.dailyTokenNo === 1 ? "1st Arrived" : entry.dailyTokenNo === 2 ? "2nd Arrived" : entry.dailyTokenNo === 3 ? "3rd Arrived" : `${entry.dailyTokenNo}th Arrived`}
                          </span>
                        </div>
                      </div>

                      <div className="bg-white dark:bg-slate-900 border border-[#F3C89B] dark:border-slate-700 hover:border-[#C2410C] rounded-2xl p-4 pt-5 flex flex-col justify-between gap-3 text-[#1C0D06] dark:text-white shadow-xs transition-all">
                        <div>
                          {/* Top Bar with Form Generated Date & Time */}
                          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#FCEBD9] dark:border-white/10 flex-wrap">
                            <span className="text-[10px] font-extrabold text-[#7F1D1D] dark:text-slate-400 uppercase tracking-wider pl-1">
                              Walk-in Parent Queue
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md bg-[#FFF8F0] dark:bg-slate-800 border border-[#F3C89B] dark:border-slate-700 text-[#4A1C07] dark:text-slate-300 text-[10px] font-mono font-bold flex items-center gap-1" title="Form Generated Date">
                                <Calendar size={11} className="text-[#9A3412] shrink-0" />
                                <span>{entry.entryDate || (entry.formattedDate ? entry.formattedDate.split(" ")[0] : "") || (entry.submittedAt ? new Date(entry.submittedAt).toLocaleDateString("en-GB").replace(/\//g, "-") : "")}</span>
                              </span>
                              <span className="px-1.5 py-0.5 rounded-md bg-[#FFF8F0] dark:bg-slate-800 text-[#4A1C07] dark:text-slate-300 text-[10px] font-mono font-bold border border-[#F3C89B] dark:border-slate-700 flex items-center gap-1">
                                <Clock size={11} className="text-[#9A3412] shrink-0" />
                                <span>{entry.formattedDate && entry.formattedDate.includes(" ") ? entry.formattedDate.split(" ")[1] : (entry.submittedAt ? new Date(entry.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "Now")}</span>
                              </span>
                            </div>
                          </div>

                          <div className="flex items-start justify-between gap-2">
                            <div className="w-full">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-base font-black text-[#1C0D06] dark:text-white">{entry.studentName}</p>
                                <span className="px-2 py-0.5 rounded-md bg-[#FCEBD9] dark:bg-slate-800 text-[#7F1D1D] dark:text-slate-200 text-[10px] font-extrabold border border-[#E8BE92] dark:border-slate-700">
                                  Class: {entry.applyingForClass}
                                </span>
                              </div>

                              {/* Sibling detection badge */}
                              {entry.hasSibling && entry.siblingDetails && (
                                <div className="mt-1.5 flex items-center gap-1.5">
                                  <span className="px-2.5 py-1 rounded-lg bg-[#FFF3E3] text-[#7F1D1D] border border-[#F4BC86] text-[11px] font-bold flex items-center gap-1.5">
                                    <Users size={12} />
                                    <span>Sibling Registered: <strong>{entry.siblingDetails.studentName}</strong> (Class {entry.siblingDetails.applyingForClass})</span>
                                  </span>
                                </div>
                              )}

                              {(() => {
                                const cleanCurPhone = (entry.contactNo || "").replace(/\D/g, "");
                                const waitingSibling = pendingParentEntries.find(p => p.id !== entry.id && (
                                  (cleanCurPhone.length >= 10 && (p.contactNo || "").replace(/\D/g, "") === cleanCurPhone) ||
                                  (entry.linkedSiblingEntryId && p.id === entry.linkedSiblingEntryId) ||
                                  (p.linkedSiblingEntryId && p.linkedSiblingEntryId === entry.id)
                                ));
                                if (!waitingSibling || (entry.hasSibling && entry.siblingDetails)) return null;
                                return (
                                  <div className="mt-1.5 flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-md bg-[#FFF3E3] border border-[#F4BC86] text-[#7F1D1D] text-[10px] font-bold flex items-center gap-1">
                                      <Users size={11} />
                                      <span>Sibling in Lounge: <strong>{waitingSibling.studentName}</strong> (Token #{waitingSibling.dailyTokenNo || 2}, {waitingSibling.applyingForClass})</span>
                                    </span>
                                  </div>
                                );
                              })()}

                              <p className="text-xs font-medium text-[#5C2B10] dark:text-slate-300 mt-1.5">
                                Parent: <strong className="text-[#1C0D06] dark:text-white font-black">{entry.fatherName || entry.motherName || "Parent"}</strong>
                                {entry.dateOfBirth && (
                                  <span className="text-[#7F1D1D] dark:text-slate-400 font-mono font-semibold ml-2">
                                    • DOB: {entry.dateOfBirth}
                                  </span>
                                )}
                              </p>


                              <div className="flex items-center gap-2 mt-2">
                                <a 
                                  href={`tel:${entry.contactNo}`} 
                                  className="text-xs text-[#9A3412] dark:text-orange-400 font-mono font-black hover:underline flex items-center gap-1"
                                >
                                  <Phone size={12} />
                                  <span>{entry.contactNo}</span>
                                </a>
                                {entry.whatsappNo && (
                                  <a 
                                    href={`https://wa.me/91${entry.whatsappNo.replace(/[^0-9]/g, '')}`} 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="text-[10px] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#047857] border border-[#A7F3D0] px-1.5 py-0.5 rounded font-bold"
                                  >
                                    WhatsApp
                                  </a>
                                )}
                              </div>
                              {entry.previousSchool && (
                                <p className="text-[11px] text-[#5C2B10] dark:text-slate-400 mt-1 truncate font-medium">
                                  Prev: <span className="text-[#1C0D06] dark:text-slate-200 font-semibold">{entry.previousSchool}</span>
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-[#FCEBD9] dark:border-white/10">
                          {(() => {
                            const cleanCurPhone = (entry.contactNo || "").replace(/\D/g, "");
                            const waitingSibling = pendingParentEntries.find(p => p.id !== entry.id && (
                              (cleanCurPhone.length >= 10 && (p.contactNo || "").replace(/\D/g, "") === cleanCurPhone) ||
                              (entry.linkedSiblingEntryId && p.id === entry.linkedSiblingEntryId) ||
                              (p.linkedSiblingEntryId && p.linkedSiblingEntryId === entry.id)
                            ));
                            if (waitingSibling && (!entry.hasSibling || !entry.siblingDetails)) {
                              const isJointLocked = Boolean(
                                pendingUnsavedClaim &&
                                !pendingUnsavedClaim.entries.some(pe => pe.id === entry.id || pe.id === waitingSibling.id)
                              );
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleStartJointSiblingCounselling(entry, waitingSibling)}
                                  className={`py-2 px-3 active:scale-95 rounded-xl text-xs font-extrabold shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border shrink-0 ${
                                    isJointLocked
                                      ? "bg-[#FFF8F0] hover:bg-[#FFE8CC] text-[#7F1D1D] border-[#E8BE92]"
                                      : "bg-[#FCEBD9] hover:bg-[#FFD9B3] text-[#7F1D1D] border-[#EA580C]"
                                  }`}
                                  title={isJointLocked ? `Locked: Save ${pendingUnsavedClaim?.tokenLabel} first` : `Start Joint Sibling Session for Token #${entry.dailyTokenNo || 1} & Token #${waitingSibling.dailyTokenNo || 2}`}
                                >
                                  {isJointLocked ? <Lock size={13} className="text-amber-600" /> : <Zap size={13} />}
                                  <span>{isJointLocked ? "Locked" : `Joint (#${entry.dailyTokenNo} & #${waitingSibling.dailyTokenNo})`}</span>
                                </button>
                              );
                            }
                            return null;
                          })()}

                          {(() => {
                            const isCardLocked = Boolean(
                              pendingUnsavedClaim &&
                              !pendingUnsavedClaim.entries.some(pe => pe.id === entry.id)
                            );
                            return (
                              <button
                                type="button"
                                onClick={() => handleClaimAndAutoFill(entry)}
                                className={`flex-1 py-2 active:scale-95 rounded-xl text-xs font-black shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                                  isCardLocked
                                    ? "bg-[#FFF6EC] hover:bg-[#FFE8CC] text-[#7F1D1D] border-[#E8BE92]"
                                    : "bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white border-[#9A3412]"
                                }`}
                                title={
                                  isCardLocked
                                    ? `Locked: Save ${pendingUnsavedClaim?.tokenLabel} first`
                                    : entry.hasSibling && entry.siblingDetails
                                    ? `Claim Sibling Token #${entry.dailyTokenNo || 1}: opens unified 2-column form for ${entry.studentName} & ${entry.siblingDetails.studentName}`
                                    : `Claim Token #${entry.dailyTokenNo || 1} exclusively: auto-fills all fields into your admission form`
                                }
                              >
                                {isCardLocked ? <Lock size={13} className="text-amber-600" /> : <CheckCircle2 size={15} />}
                                <span>
                                  {isCardLocked
                                    ? `Locked • Save ${pendingUnsavedClaim?.tokenLabel} First`
                                    : entry.hasSibling && entry.siblingDetails
                                    ? `Claim Sibling Token #${entry.dailyTokenNo || 1}`
                                    : `Claim Token #${entry.dailyTokenNo || 1}`}
                                </span>
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => handleDismissParentEntry(entry.id)}
                            className="p-2 bg-[#FFF6EC] hover:bg-[#FFF1F2] text-[#7F1D1D] hover:text-[#9F1239] border border-[#F3C89B] rounded-xl text-xs font-bold transition-all cursor-pointer"
                            title="Dismiss if parent left lounge without meeting"
                          >
                            <X size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* Empty Lounge State - Warm Biscuit & Dark Orange CTA */
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-3.5 bg-[#FFF8F0] dark:bg-slate-800/50 rounded-xl border border-dashed border-[#E8BE92] dark:border-slate-700">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#FFEAD2] dark:bg-orange-950/40 text-[#9A3412] dark:text-orange-400 border border-[#F4BC86] dark:border-orange-800 flex items-center justify-center shrink-0">
                      <School size={20} />
                    </div>
                    <div className="text-left">
                      <p className="text-xs font-black text-[#1C0D06] dark:text-slate-200 flex items-center gap-2">
                        <span>Reception Lounge is Clear — Live Desk Ready</span>
                        <span className="w-2 h-2 rounded-full bg-[#C2410C] inline-block" />
                      </p>
                      <p className="text-[11px] font-semibold text-[#5C2B10] dark:text-slate-400 mt-0.5">
                        When visiting parents scan the Reception QR Poster on their phone, their verified details will chime and appear here in real-time.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setParentKioskDefaultMode("print_qr");
                        setIsParentKioskModalOpen(true);
                      }}
                      className="w-full sm:w-auto px-4 py-2 bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white rounded-xl text-xs font-black shadow-2xs active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Smartphone size={14} className="text-orange-100" />
                      <span>View / Print QR Poster</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* DEDICATED ONLINE ENQUIRIES CLAIM POOL (Web / QR Leads - ONL Series) */}
      <div className={`p-4.5 rounded-2xl shadow-xs transition-all border ${
        pendingOnlineEntries.length > 0
          ? "bg-[#FFF8EE] dark:bg-slate-900 border-[#F4BC86] dark:border-orange-800 text-[#1C0D06] dark:text-slate-100"
          : "bg-white dark:bg-slate-900 border-[#F3C89B] dark:border-slate-800 text-[#1C0D06] dark:text-slate-100"
      }`}>
        {/* Header Bar */}
        <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isOnlinePoolCollapsed ? "" : "mb-3 pb-3 border-b border-[#FCEBD9] dark:border-white/10"
        }`}>
          <div className="flex items-center gap-3">
            <span className={`p-2.5 rounded-xl shrink-0 border ${
              pendingOnlineEntries.length > 0
                ? "bg-[#FFEAD2] dark:bg-orange-950/60 text-[#9A3412] dark:text-orange-300 border-[#F4BC86] dark:border-orange-800"
                : "bg-[#FFF6EC] dark:bg-slate-800 text-[#9A3412] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
            }`}>
              <Globe size={20} />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-black tracking-wide text-[#1C0D06] dark:text-white">
                  ONLINE ENQUIRY LEADS POOL (Website &amp; Social QR)
                </h3>
                {pendingOnlineEntries.length > 0 ? (
                  <span className="px-2.5 py-0.5 bg-[#FFEAD2] text-[#7F1D1D] border border-[#F4BC86] rounded-md text-xs font-black">
                    {pendingOnlineEntries.length} Online Lead(s) Waiting for Call
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300 rounded-md text-xs font-extrabold border border-[#6EE7B7] dark:border-emerald-800">
                    <span className="w-2 h-2 rounded-full bg-[#059669] inline-block" />
                    <span>0 Pending Online Leads (Pool Clear)</span>
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold mt-0.5 text-[#5C2B10] dark:text-slate-400">
                {pendingOnlineEntries.length > 0
                  ? isOnlinePoolCollapsed
                    ? "Online leads pool is minimized. Click 'Expand' to view and claim waiting leads."
                    : "Parents filled form online from home. Distinct ONL numbers prevent mixing with Walk-ins. Click 'Claim & Form' to contact parent."
                  : "Leads submitted via online website links or social media QR codes appear here with distinct ONL-YYYY-XX numbers."}
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {/* Dismissed Archive Button */}
            <button
              type="button"
              onClick={() => setIsDismissedLeadsModalOpen(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1.5 border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 text-[#2B1004] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
              title={`View Dismissed Leads & Tokens Archive (${dismissedParentEntries.length} archived)`}
            >
              <FolderArchive size={14} className="text-[#9A3412] dark:text-orange-400" />
              <span>Dismissed Archive ({dismissedParentEntries.length})</span>
            </button>

            {/* Clear All Online Leads (Safely moves to Dismissed Archive) */}
            {pendingOnlineEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Move all ${pendingOnlineEntries.length} online leads to the Dismissed Leads Archive?`)) {
                    const counsellorId = activeCounsellor ? activeCounsellor.id : "COUNSELLOR";
                    const counsellorName = activeCounsellor ? activeCounsellor.name : "Admissions Desk";
                    const nowStr = new Date().toISOString();
                    const ids = pendingOnlineEntries.map(e => e.id);
                    const idSet = new Set(ids);

                    // Update parentSelfEntries in state & LocalStorage
                    const updated = parentSelfEntries.map(e => idSet.has(e.id) ? {
                      ...e,
                      status: "dismissed" as const,
                      dismissedBy: counsellorName,
                      dismissedById: counsellorId,
                      dismissedAt: nowStr
                    } : e);
                    setParentSelfEntries(updated);
                    saveParentSelfEntries(updated);
                    notifyParentEntriesChanged(updated);

                    // Save each to archived storage
                    pendingOnlineEntries.forEach(e => {
                      recordDismissedParentEntryId(e.id, counsellorId);
                      saveDismissedParentEntry({
                        ...e,
                        status: "dismissed",
                        dismissedBy: counsellorName,
                        dismissedById: counsellorId,
                        dismissedAt: nowStr
                      });
                      if (isFirebaseConfigured()) {
                        updateDocumentIfExists("parent_self_entries", e.id, {
                          status: "dismissed",
                          dismissedBy: counsellorName,
                          dismissedById: counsellorId,
                          dismissedAt: nowStr
                        }).catch(() => {});
                      }
                    });

                    // Notify server
                    fetch("/api/parent-self-entry/clear-pending", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ ids, counsellorId, counsellorName })
                    }).catch(() => {});

                    setDeleteToast(`✓ Archived ${pendingOnlineEntries.length} online lead(s) to Dismissed Archive.`);
                    setTimeout(() => setDeleteToast(null), 3500);
                  }
                }}
                className="px-2.5 py-1.5 bg-[#FFF1F2] hover:bg-[#FFE4E6] text-[#9F1239] rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer border border-[#FECDD3] flex items-center gap-1 active:scale-95"
                title="Archive all waiting online leads"
              >
                <Trash2 size={13} />
                <span>Clear ({pendingOnlineEntries.length})</span>
              </button>
            )}

            {/* Maximize / Compact Scroll Toggle (when entries > 3 and not collapsed) */}
            {!isOnlinePoolCollapsed && pendingOnlineEntries.length > 3 && (
              <button
                type="button"
                onClick={toggleOnlinePoolMaximized}
                className="px-2.5 py-1.5 bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 text-[#2B1004] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer active:scale-95 flex items-center gap-1"
                title={isOnlinePoolMaximized ? "Switch to compact scroll view" : "Expand to full grid"}
              >
                {isOnlinePoolMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span>{isOnlinePoolMaximized ? "Compact View" : "Expand Grid"}</span>
              </button>
            )}

            {/* Minimize / Collapse Toggle Button */}
            <button
              type="button"
              onClick={toggleOnlinePoolCollapsed}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer shadow-2xs active:scale-95 flex items-center gap-1.5 border bg-[#FFF6EC] hover:bg-[#FFE8CC] dark:bg-slate-800 text-[#2B1004] dark:text-slate-200 border-[#F3C89B] dark:border-slate-700"
              title={isOnlinePoolCollapsed ? "Expand online leads pool" : "Minimize / Collapse online leads pool"}
            >
              {isOnlinePoolCollapsed ? <ChevronDown size={14} className="text-[#9A3412]" /> : <ChevronUp size={14} className="text-[#9A3412]" />}
              <span>{isOnlinePoolCollapsed ? `Expand (${pendingOnlineEntries.length})` : "Minimize"}</span>
            </button>
          </div>
        </div>

        {/* Cards or Empty State: Only shown when NOT collapsed */}
        {!isOnlinePoolCollapsed && (
          pendingOnlineEntries.length > 0 ? (
            <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 ${
              isOnlinePoolMaximized ? "" : "max-h-[420px] overflow-y-auto pr-1"
            }`}>
              {pendingOnlineEntries.map(entry => {
                const cleanPhone = (entry.contactNo || "").replace(/\D/g, "");
                return (
                  <div
                    key={entry.id}
                    className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-[#F3C89B] dark:border-orange-800 text-[#1C0D06] dark:text-white shadow-xs flex flex-col justify-between gap-3 relative overflow-hidden"
                  >
                    <div className="space-y-2">
                      {/* Top Row: ONL Ref & Date */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-black px-2.5 py-1 rounded-lg bg-[#FFEAD2] text-[#9A3412] border border-[#F4BC86] flex items-center gap-1.5">
                          <Globe size={13} />
                          <span>#{entry.onlineRefNo || entry.id}</span>
                        </span>
                        <span className="text-[10px] text-[#5C2B10] dark:text-slate-300 font-bold flex items-center gap-1">
                          <Clock size={11} className="text-[#C2410C]" />
                          <span>{entry.formattedDate || entry.entryDate || "Online Lead"}</span>
                        </span>
                      </div>

                      {/* Student Info */}
                      <div>
                        <h4 className="text-sm font-black text-[#1C0D06] dark:text-white flex items-center gap-2">
                          <span>{entry.studentName}</span>
                          <span className="px-2 py-0.5 rounded-md bg-[#FCEBD9] dark:bg-slate-800 text-[#7F1D1D] dark:text-slate-200 text-[10px] font-extrabold border border-[#E8BE92] dark:border-slate-700">
                            {entry.applyingForClass}
                          </span>
                        </h4>
                        <p className="text-xs font-medium text-[#5C2B10] dark:text-slate-300 mt-1">
                          Parent: <strong className="text-[#1C0D06] dark:text-white font-black">{entry.fatherName || entry.motherName || "Parent"}</strong>
                          {entry.contactNo && (
                            <span className="font-mono ml-2 text-[#9A3412] dark:text-orange-400 font-black">
                              • {entry.contactNo}
                            </span>
                          )}
                        </p>
                        {entry.residentialAddress && (
                          <p className="text-[11px] text-[#5C2B10] dark:text-slate-400 mt-0.5 truncate">
                            {entry.residentialAddress}
                          </p>
                        )}
                      </div>

                      {/* Sibling info */}
                      {entry.hasSibling && entry.siblingDetails && (
                        <div className="p-2 rounded-lg bg-[#FFF3E3] border border-[#F4BC86] text-[11px] text-[#7F1D1D]">
                          Sibling: <strong>{entry.siblingDetails.studentName}</strong> ({entry.siblingDetails.applyingForClass})
                          {entry.siblingDetails.onlineRefNo && (
                            <span className="font-mono ml-1 font-bold">#{entry.siblingDetails.onlineRefNo}</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Actions Bar */}
                    <div className="pt-2 border-t border-[#FCEBD9] dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`tel:${cleanPhone}`}
                          className="px-2.5 py-1.5 bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] border border-[#6EE7B7] rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                          title={`Call +91 ${entry.contactNo}`}
                        >
                          <Phone size={12} />
                          <span>Call</span>
                        </a>
                        {cleanPhone && (
                          <a
                            href={`https://wa.me/91${cleanPhone}?text=Dear%20Parent,%20Greetings%20from%20Birla%20Open%20Minds%20International%20School.%20Regarding%20your%20online%20admission%20enquiry%20for%20${encodeURIComponent(entry.studentName)}%20(${entry.onlineRefNo || entry.id}).`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1.5 bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquare size={12} />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleConvertOnlineToWalkin(entry)}
                          className="px-2 py-1.5 bg-[#FFF6EC] hover:bg-[#FFE8CC] text-[#2B1004] border border-[#F3C89B] rounded-lg text-[10px] font-extrabold transition-all flex items-center gap-1 cursor-pointer"
                          title="Convert online lead to campus walk-in queue"
                        >
                          <span>To Walk-in</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(() => {
                          const isOnlineLocked = Boolean(
                            pendingUnsavedClaim &&
                            !pendingUnsavedClaim.entries.some(pe => pe.id === entry.id)
                          );
                          return (
                            <button
                              type="button"
                              onClick={() => handleClaimAndAutoFill(entry)}
                              className={`px-3 py-1.5 font-black rounded-lg text-xs transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-2xs border ${
                                isOnlineLocked
                                  ? "bg-[#FFF6EC] hover:bg-[#FFE8CC] text-[#7F1D1D] border-[#E8BE92]"
                                  : "bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white border-[#9A3412]"
                              }`}
                              title={isOnlineLocked ? `Locked: Save ${pendingUnsavedClaim?.tokenLabel} first` : "Claim this lead and open admission form"}
                            >
                              {isOnlineLocked ? (
                                <Lock size={12} className="text-amber-600" />
                              ) : (
                                <Zap size={13} />
                              )}
                              <span>{isOnlineLocked ? "Locked" : "Claim & Form"}</span>
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => handleDismissParentEntry(entry.id)}
                          className="p-1.5 text-[#7F1D1D] hover:text-[#9F1239] rounded-lg transition-colors cursor-pointer"
                          title="Dismiss lead to Dismissed Archive"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center justify-between p-3 bg-[#FFF8F0] dark:bg-slate-800/40 rounded-xl border border-dashed border-[#E8BE92] dark:border-slate-700 text-xs font-semibold text-[#5C2B10] dark:text-slate-300">
              <div className="flex items-center gap-2.5">
                <span className="p-1.5 bg-[#FFEAD2] dark:bg-orange-950 text-[#9A3412] dark:text-orange-400 border border-[#F4BC86] dark:border-orange-800 rounded-lg">
                  <Globe size={16} />
                </span>
                <span>All online enquiries are attended to! Online leads submitted via website or social media QR codes will chime and land here in real time.</span>
              </div>
            </div>
          )
        )}
      </div>

      {/* KPI Stats Strip - Interactive 6 Metric Cards (Biscuit, Light Orange & Maroon) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Card 1: Total Enquiries */}
        <button
          type="button"
          onClick={() => handleCardClick("total")}
          className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
            selectedMetricCard === "total"
              ? "bg-[#FFF3E3] dark:bg-orange-950/50 border-[#C2410C] ring-2 ring-[#C2410C]/20 shadow-md"
              : "bg-white dark:bg-slate-900 border-[#F2D2B1] dark:border-slate-800 hover:border-[#C2410C]"
          }`}
          title="Click to view Date-wise Total Enquiries breakdown"
        >
          <div className="flex items-center justify-between text-[#4A1C07] dark:text-slate-400 text-xs font-extrabold">
            <span className="group-hover:text-[#7F1D1D] dark:group-hover:text-orange-400 transition-colors">
              {userRole === "Counsellor" ? "My Enquiries" : "Total Enquiries"}
            </span>
            <Users size={16} className="text-[#9A3412] group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl font-black text-[#1C0D06] dark:text-white mt-2 tabular-nums">{stats.total}</p>
          <div className="mt-2 pt-1.5 border-t border-[#FCEBD9] dark:border-slate-800/80 flex items-center justify-between text-[11px] text-[#7F1D1D] dark:text-orange-400 font-extrabold">
            <span>📅 Date Breakdown</span>
            <span>→</span>
          </div>
        </button>

        {/* Card 2: Open Leads */}
        <button
          type="button"
          onClick={() => handleCardClick("open")}
          className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
            selectedMetricCard === "open"
              ? "bg-sky-50/90 dark:bg-sky-950/50 border-sky-600 ring-2 ring-sky-500/20 shadow-md"
              : "bg-white dark:bg-slate-900 border-[#F2D2B1] dark:border-slate-800 hover:border-sky-500"
          }`}
          title="New & pending leads with no scheduled follow-up yet"
        >
          <div className="flex items-center justify-between text-[#4A1C07] dark:text-slate-400 text-xs font-extrabold">
            <span className="group-hover:text-sky-700 dark:group-hover:text-sky-400 transition-colors">Open Leads</span>
            <Inbox size={16} className="text-sky-600 group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl font-black text-sky-700 dark:text-sky-400 mt-2 tabular-nums">{stats.openLeads}</p>
          <div className="mt-2 pt-1.5 border-t border-[#FCEBD9] dark:border-slate-800/80 flex items-center justify-between text-[11px] text-sky-700 dark:text-sky-400 font-extrabold">
            <span>📅 Date Breakdown</span>
            <span>→</span>
          </div>
        </button>

        {/* Card 2: Entrance Test */}
        <button
          type="button"
          onClick={() => handleCardClick("entrance")}
          className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
            selectedMetricCard === "entrance"
              ? "bg-[#FFF3E3] dark:bg-purple-950/50 border-[#7F1D1D] ring-2 ring-[#7F1D1D]/20 shadow-md"
              : "bg-white dark:bg-slate-900 border-[#F2D2B1] dark:border-slate-800 hover:border-[#7F1D1D]"
          }`}
          title="Click to view Date-wise Entrance Tests Scheduled &amp; Required"
        >
          <div className="flex items-center justify-between text-[#4A1C07] dark:text-slate-400 text-xs font-extrabold">
            <span className="group-hover:text-[#7F1D1D] dark:group-hover:text-purple-400 transition-colors">Entrance Test</span>
            <GraduationCap size={16} className="text-[#7F1D1D] group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl font-black text-[#7F1D1D] dark:text-purple-400 mt-2 tabular-nums">{stats.testRequired}</p>
          <div className="mt-2 pt-1.5 border-t border-[#FCEBD9] dark:border-slate-800/80 flex items-center justify-between text-[11px] text-[#7F1D1D] dark:text-purple-400 font-extrabold">
            <span>📅 Date Breakdown</span>
            <span>→</span>
          </div>
        </button>

        {/* Card 3: Follow-up Due */}
        <button
          type="button"
          onClick={() => {
            handleCardClick("followup");
            setIsFollowUpHubCollapsed(false);
          }}
          className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
            selectedMetricCard === "followup"
              ? "bg-[#FFF3E3] dark:bg-orange-950/50 border-[#C2410C] ring-2 ring-[#C2410C]/20 shadow-md"
              : "bg-white dark:bg-slate-900 border-[#F2D2B1] dark:border-slate-800 hover:border-[#C2410C]"
          }`}
          title="Click to view Date-wise Follow-up Due & Hot Leads"
        >
          <div className="flex items-center justify-between text-[#4A1C07] dark:text-slate-400 text-xs font-extrabold">
            <span className="group-hover:text-[#C2410C] dark:group-hover:text-orange-400 transition-colors">Follow-up Due</span>
            <Clock size={16} className="text-[#C2410C] group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl font-black text-[#C2410C] dark:text-orange-400 mt-2 tabular-nums">{stats.followUp}</p>
          <div className="mt-2 pt-1.5 border-t border-[#FCEBD9] dark:border-slate-800/80 flex items-center justify-between text-[11px] text-[#C2410C] dark:text-orange-400 font-extrabold">
            <span>📅 Date Breakdown</span>
            <span>→</span>
          </div>
        </button>

        {/* Card 4: Confirmed */}
        <button
          type="button"
          onClick={() => handleCardClick("confirmed")}
          className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
            selectedMetricCard === "confirmed"
              ? "bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 ring-2 ring-emerald-500/20 shadow-md"
              : "bg-white dark:bg-slate-900 border-[#F2D2B1] dark:border-slate-800 hover:border-emerald-500"
          }`}
          title="Click to view Date-wise Confirmed Admissions"
        >
          <div className="flex items-center justify-between text-[#4A1C07] dark:text-slate-400 text-xs font-extrabold">
            <span className="group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">Confirmed</span>
            <CheckCircle2 size={16} className="text-emerald-600 group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-2 tabular-nums">{stats.confirmed}</p>
          <div className="mt-2 pt-1.5 border-t border-[#FCEBD9] dark:border-slate-800/80 flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-400 font-extrabold">
            <span>📅 Date Breakdown</span>
            <span>→</span>
          </div>
        </button>

        {/* Card 5: Not Interested (Last, Next to Confirmed) */}
        <button
          type="button"
          onClick={() => handleCardClick("notInterested")}
          className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
            selectedMetricCard === "notInterested"
              ? "bg-rose-50/90 dark:bg-rose-950/50 border-[#9F1239] ring-2 ring-[#9F1239]/20 shadow-md"
              : "bg-white dark:bg-slate-900 border-[#F2D2B1] dark:border-slate-800 hover:border-[#9F1239]"
          }`}
          title="Click to view Date-wise Not Interested Enquiries"
        >
          <div className="flex items-center justify-between text-[#4A1C07] dark:text-slate-400 text-xs font-extrabold">
            <span className="group-hover:text-[#9F1239] dark:group-hover:text-rose-400 transition-colors">Not Interested</span>
            <XCircle size={16} className="text-[#9F1239] group-hover:scale-110 transition-transform" />
          </div>
          <p className="text-2xl font-black text-[#9F1239] dark:text-rose-400 mt-2 tabular-nums">{stats.notInterested}</p>
          <div className="mt-2 pt-1.5 border-t border-[#FCEBD9] dark:border-slate-800/80 flex items-center justify-between text-[11px] text-[#9F1239] dark:text-rose-400 font-extrabold">
            <span>📅 Date Breakdown</span>
            <span>→</span>
          </div>
        </button>
      </div>

      {/* MODAL: 5 KPI METRICS DATE-WISE DRILL-DOWN & AUDIT DESK */}
      {selectedMetricCard && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden my-auto animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                    selectedMetricCard === "total"
                      ? "bg-blue-100 dark:bg-blue-950/80 text-blue-600"
                      : selectedMetricCard === "open"
                      ? "bg-sky-100 dark:bg-sky-950/80 text-sky-600"
                      : selectedMetricCard === "entrance"
                      ? "bg-purple-100 dark:bg-purple-950/80 text-purple-600"
                      : selectedMetricCard === "followup"
                      ? "bg-orange-100 dark:bg-orange-950/80 text-orange-600"
                      : selectedMetricCard === "confirmed"
                      ? "bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600"
                      : "bg-rose-100 dark:bg-rose-950/80 text-rose-600"
                  }`}>
                    {selectedMetricCard === "total" && <Users size={20} />}
                    {selectedMetricCard === "open" && <Inbox size={20} />}
                    {selectedMetricCard === "entrance" && <GraduationCap size={20} />}
                    {selectedMetricCard === "followup" && <Clock size={20} />}
                    {selectedMetricCard === "confirmed" && <CheckCircle2 size={20} />}
                    {selectedMetricCard === "notInterested" && <XCircle size={20} />}
                  </div>

                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                        {selectedMetricCard === "total" && (userRole === "Counsellor" ? "My Enquiries — Date-Wise Report" : "Total Enquiries — Date-Wise Report")}
                        {selectedMetricCard === "open" && "Open Leads (Pending Decision) — Date-Wise Register"}
                        {selectedMetricCard === "entrance" && "Entrance Tests — Date-Wise Schedule & Register"}
                        {selectedMetricCard === "followup" && "Follow-up Due & Hot Leads — Date-Wise Planner"}
                        {selectedMetricCard === "confirmed" && "Confirmed Admissions — Date-Wise Enrolment Log"}
                        {selectedMetricCard === "notInterested" && "Not Interested Enquiries — Date-Wise Register"}
                      </h3>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
                        selectedMetricCard === "total"
                          ? "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                          : selectedMetricCard === "open"
                          ? "bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300"
                          : selectedMetricCard === "entrance"
                          ? "bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300"
                          : selectedMetricCard === "followup"
                          ? "bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300"
                          : selectedMetricCard === "confirmed"
                          ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                          : "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                      }`}>
                        {filteredMetricEnquiries.length} {filteredMetricEnquiries.length === 1 ? "Record" : "Records"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Birla Open Minds Admissions Desk • Click any date pill to inspect enquiries logged on that specific day
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateMetricPDF}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95"
                    title="Generate & Print PDF Report"
                  >
                    <Printer size={14} />
                    <span>PDF Report</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportMetricCSV}
                    className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    title="Export CSV of current date filter"
                  >
                    <Download size={14} />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedMetricCard(null)}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center justify-center transition-all cursor-pointer"
                    title="Close Date Breakdown"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* 6-Metric Quick Tab Switcher */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 custom-scrollbar">
                <button
                  type="button"
                  onClick={() => handleCardClick("total")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    selectedMetricCard === "total"
                      ? "bg-blue-600 text-white shadow-md shadow-blue-500/20"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <Users size={13} />
                  <span>Total Enquiries ({stats.total})</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCardClick("open")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    selectedMetricCard === "open"
                      ? "bg-sky-600 text-white shadow-md shadow-sky-500/20"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <Inbox size={13} />
                  <span>Open Leads ({stats.openLeads})</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCardClick("entrance")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    selectedMetricCard === "entrance"
                      ? "bg-purple-600 text-white shadow-md shadow-purple-500/20"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <GraduationCap size={13} />
                  <span>Entrance Test ({stats.testRequired})</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCardClick("followup")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    selectedMetricCard === "followup"
                      ? "bg-orange-600 text-white shadow-md shadow-orange-500/20"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <Clock size={13} />
                  <span>Follow-up Due ({stats.followUp})</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCardClick("confirmed")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    selectedMetricCard === "confirmed"
                      ? "bg-emerald-600 text-white shadow-md shadow-emerald-500/20"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <CheckCircle2 size={13} />
                  <span>Confirmed ({stats.confirmed})</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCardClick("notInterested")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    selectedMetricCard === "notInterested"
                      ? "bg-rose-600 text-white shadow-md shadow-rose-500/20"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <XCircle size={13} />
                  <span>Not Interested ({stats.notInterested})</span>
                </button>
              </div>
            </div>

            {/* Modal Body: Scrollable Content */}
            <div className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 custom-scrollbar">
              {/* DATE FILTERS BAR (Matching Main Dashboard!) */}
              <div className="p-4 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                {/* Quick Presets Row */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-wider select-none">
                    ⚡ Date Presets:
                  </span>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("all")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "all" && !selectedDateChip
                        ? "bg-orange-500 text-white border-orange-600 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-400"
                    }`}
                  >
                    All Dates
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("today")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "today"
                        ? "bg-orange-500 text-white border-orange-600 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-400"
                    }`}
                  >
                    📅 Today Only
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("yesterday")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "yesterday"
                        ? "bg-orange-500 text-white border-orange-600 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-400"
                    }`}
                  >
                    Yesterday
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("last7")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "last7"
                        ? "bg-orange-500 text-white border-orange-600 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-400"
                    }`}
                  >
                    Last 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("last30")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "last30"
                        ? "bg-orange-500 text-white border-orange-600 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-400"
                    }`}
                  >
                    Last 30 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("thisMonth")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "thisMonth"
                        ? "bg-orange-500 text-white border-orange-600 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-400"
                    }`}
                  >
                    This Month
                  </button>
                </div>

                {/* Filter Controls Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
                  {/* Single Date Picker */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      📅 Filter Single Date:
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={metricSingleDate}
                        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch {} }}
                        onChange={(e) => {
                          setMetricSingleDate(e.target.value);
                          setMetricDatePreset("all");
                          setSelectedDateChip(null);
                        }}
                        className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer"
                      />
                      {metricSingleDate && (
                        <button
                          type="button"
                          onClick={() => setMetricSingleDate("")}
                          className="px-2 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-600 dark:text-slate-200 text-xs rounded-xl font-bold cursor-pointer"
                          title="Clear date"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>

                  {/* From Date */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      📅 Date From:
                    </label>
                    <input
                      type="date"
                      value={metricFromDate}
                      onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch {} }}
                      onChange={(e) => {
                        setMetricFromDate(e.target.value);
                        setMetricDatePreset("all");
                        setSelectedDateChip(null);
                      }}
                      className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer"
                    />
                  </div>

                  {/* To Date */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      📅 Date To:
                    </label>
                    <input
                      type="date"
                      value={metricToDate}
                      onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch {} }}
                      onChange={(e) => {
                        setMetricToDate(e.target.value);
                        setMetricDatePreset("all");
                        setSelectedDateChip(null);
                      }}
                      className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-orange-500 focus:outline-none cursor-pointer"
                    />
                  </div>

                  {/* Grade / Class Filter */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      🎓 Grade / Class:
                    </label>
                    <select
                      value={metricClassFilter}
                      onChange={(e) => setMetricClassFilter(e.target.value)}
                      className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-orange-500 focus:outline-none"
                    >
                      <option value="ALL">All Classes</option>
                      {CLASS_OPTIONS.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  {/* Search Query */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      🔍 Quick Search:
                    </label>
                    <div className="relative">
                      <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Student, Phone, No..."
                        value={metricSearchQuery}
                        onChange={(e) => setMetricSearchQuery(e.target.value)}
                        className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold focus:ring-2 focus:ring-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* DAILY DATE GROUPING PILLS (Clickable Date Breakdown) */}
              <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calendar size={15} className="text-orange-600" />
                    <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Dates Activity Breakdown ({dateGroupings.length} Distinct Dates)
                    </span>
                  </div>
                  {selectedDateChip && (
                    <button
                      type="button"
                      onClick={() => setSelectedDateChip(null)}
                      className="text-xs text-orange-600 dark:text-orange-400 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>Show All Dates</span>
                      <span>✕</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedDateChip(null)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                      !selectedDateChip
                        ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-md"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    <span>All Combined</span>
                    <span className="px-1.5 py-0.2 rounded-md bg-white/20 dark:bg-black/20 text-[10px]">
                      {metricBaseEnquiries.length}
                    </span>
                  </button>

                  {dateGroupings.map(item => {
                    const isSelected = selectedDateChip === item.dmy;
                    const todayStr = new Date().toLocaleDateString("en-GB").replace(/\//g, "-");
                    const isToday = item.dmy === todayStr;

                    return (
                      <button
                        key={item.dmy}
                        type="button"
                        onClick={() => setSelectedDateChip(isSelected ? null : item.dmy)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 border ${
                          isSelected
                            ? "bg-orange-500 border-orange-600 text-white shadow-md shadow-orange-500/20"
                            : isToday
                            ? "bg-orange-50 dark:bg-orange-950/40 border-orange-300 dark:border-orange-800 text-orange-900 dark:text-orange-300 hover:bg-orange-100"
                            : "bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-orange-400 hover:bg-orange-50/50"
                        }`}
                      >
                        <span className="font-mono">📅 {item.dmy}</span>
                        {isToday && (
                          <span className={`text-[9px] font-black uppercase px-1 py-0.2 rounded ${
                            isSelected ? "bg-white text-orange-600" : "bg-orange-200 dark:bg-orange-900 text-orange-800 dark:text-orange-200"
                          }`}>
                            Today
                          </span>
                        )}
                        <span className={`px-1.5 py-0.2 rounded-md text-[11px] font-black ${
                          isSelected ? "bg-white/25 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200"
                        }`}>
                          {item.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* DETAILED ENQUIRIES TABLE FOR THIS METRIC & DATE */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                <div className="px-4 py-3 bg-slate-50/80 dark:bg-slate-850 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Records List
                    </span>
                    <span className="text-xs text-slate-400">
                      (Showing {filteredMetricEnquiries.length} matching enquiries)
                    </span>
                  </div>

                  {selectedDateChip && (
                    <div className="px-2.5 py-1 bg-orange-100 dark:bg-orange-950/60 border border-orange-300 dark:border-orange-800 rounded-lg text-xs font-bold text-orange-800 dark:text-orange-300 flex items-center gap-1.5">
                      <span>Filtering Day: <strong>{selectedDateChip}</strong></span>
                      <button
                        type="button"
                        onClick={() => setSelectedDateChip(null)}
                        className="hover:text-red-600 font-black cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>

                {filteredMetricEnquiries.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                      <Calendar size={22} />
                    </div>
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                      No enquiries found for this date selection
                    </p>
                    <p className="text-xs text-slate-400">
                      Try selecting "All Dates" or picking a different date filter above.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        applyDatePreset("all");
                        setSelectedDateChip(null);
                        setMetricSingleDate("");
                        setMetricSearchQuery("");
                        setMetricClassFilter("ALL");
                      }}
                      className="px-3.5 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-bold transition-all cursor-pointer mt-2"
                    >
                      Reset All Date Filters
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-3 py-3 text-center shrink-0 w-14">S.No</th>
                          <th className="px-4 py-3">Date & Time</th>
                          <th className="px-4 py-3">Enquiry ID</th>
                          <th className="px-4 py-3">Student Name</th>
                          <th className="px-4 py-3">Applying Grade</th>
                          <th className="px-4 py-3">Parent / Contact</th>
                          <th className="px-4 py-3">Counsellor</th>
                          <th className="px-4 py-3">Current Status</th>
                          <th className="px-4 py-3">Follow-up Date</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredMetricEnquiries.map((item, idx) => {
                          const statusConf = STATUS_CONFIG[item.admissionStatus] || STATUS_CONFIG["Interested"];
                          return (
                            <tr key={`metric-enquiry-${item.id || item.enquiryNo || idx}-${idx}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                              {/* S.No */}
                              <td className="px-3 py-3 text-center font-mono font-bold text-slate-500 text-xs">
                                #{idx + 1}
                              </td>

                              {/* Date & Time */}
                              <td className="px-4 py-3 whitespace-nowrap">

                                <div className="font-mono font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                  <Calendar size={13} className="text-orange-500" />
                                  <span>{item.date}</span>
                                </div>
                                <div className="text-[10px] text-slate-400 pl-4">
                                  {item.createdAt ? item.createdAt.split(" ")[1] || "Session Log" : "Logged"}
                                </div>
                              </td>

                              {/* Enquiry ID */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className={`font-mono font-bold px-2 py-0.5 rounded-md text-[11px] border ${
                                  item.enquiryNo?.startsWith("ONL-") || item.enquiryType === "online"
                                    ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                                }`}>
                                  {item.enquiryNo?.startsWith("ONL-") ? "🌐 " : ""}{item.enquiryNo}
                                </span>
                              </td>

                              {/* Student Name */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                  <span>{item.studentName}</span>
                                  {item.isSibling && (
                                    <span
                                      title={`Sibling of ${item.siblingStudentName || "Sibling"} (${item.siblingClass || ""}) - ${item.siblingEnquiryNo || ""}`}
                                      className="px-1.5 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[10px] font-black flex items-center gap-1 shadow-xs"
                                    >
                                      <span>👨‍👩‍👧‍👦</span>
                                      <span>Sibling: {item.siblingStudentName} ({item.siblingClass})</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {item.gender} • DOB: {item.dateOfBirth || "N/A"}
                                </div>
                              </td>

                              {/* Grade */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className="font-bold text-slate-800 dark:text-slate-200">
                                  {item.applyingForClass}
                                </span>
                              </td>

                              {/* Parent Contact */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {item.fatherName || item.motherName || "Parent"}
                                </div>
                                <div className="flex items-center gap-2 mt-0.5">
                                  <a
                                    href={`tel:${item.contactNo}`}
                                    className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-mono"
                                    title="Call parent"
                                  >
                                    <Phone size={11} /> {item.contactNo}
                                  </a>
                                  {item.whatsappNo && (
                                    <a
                                      href={`https://wa.me/91${item.whatsappNo.replace(/[^0-9]/g, "")}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-emerald-600 hover:text-emerald-700"
                                      title="Open WhatsApp chat"
                                    >
                                      <MessageSquare size={12} />
                                    </a>
                                  )}
                                </div>
                              </td>

                              {/* Counsellor */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="text-slate-700 dark:text-slate-300 font-semibold">
                                  {item.counsellorName || "Counsellor"}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {item.counsellorId || "ID"}
                                </div>
                              </td>

                              {/* Status — Click to Select / Quick Update + Entrance Test Marks & Feedback */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                {(() => {
                                  const normalizedStatus: AdmissionStatus =
                                    item.admissionStatus === "Interested"
                                      ? "Follow-up Required"
                                      : item.admissionStatus === "Application Taken" || !item.admissionStatus
                                        ? "Open Enquiry"
                                        : item.admissionStatus;
                                  const selectConf = STATUS_CONFIG[normalizedStatus] || statusConf;
                                  const hasTestDetails = Boolean(item.entranceTestMarks || item.entranceTestResult || item.entranceTestFeedback);
                                  return (
                                    <div className="flex flex-col items-start gap-1.5">
                                      <select
                                        value={normalizedStatus}
                                        onChange={(e) => {
                                          const nextStatus = e.target.value as AdmissionStatus;
                                          if (nextStatus !== normalizedStatus) {
                                            handleQuickMetricStatusChange(item, nextStatus);
                                          }
                                        }}
                                        title="Click to update status (Follow-up, Entrance Test, Confirmed, Not Interested)"
                                        className={`px-2.5 py-1 rounded-full text-[11px] font-black border cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500 transition-all ${selectConf.bg} ${selectConf.text} ${selectConf.border}`}
                                      >
                                        <option value="Open Enquiry">Open Enquiry</option>
                                        <option value="Follow-up Required">Follow-up Required</option>
                                        <option value="Entrance Test Required">Entrance Test Required</option>
                                        <option value="Admission Confirmed">Admission Confirmed</option>
                                        <option value="Not Interested">Not Interested</option>
                                        <option value="Admission Cancelled">Admission Cancelled</option>
                                      </select>

                                      {hasTestDetails ? (
                                        <div className="space-y-0.5 max-w-[215px] whitespace-normal">
                                          <div className="flex items-center gap-1.5 text-[11px] leading-tight">
                                            <span
                                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                item.entranceTestResult === "Qualified / Passed"
                                                  ? "bg-emerald-500"
                                                  : item.entranceTestResult === "Not Qualified" || item.entranceTestResult === "Absent"
                                                    ? "bg-rose-500"
                                                    : "bg-purple-500"
                                              }`}
                                            />
                                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                              {item.entranceTestResult || "Evaluated"}
                                            </span>
                                            {item.entranceTestMarks && (
                                              <>
                                                <span className="text-slate-300 dark:text-slate-600">·</span>
                                                <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                                  {item.entranceTestMarks}
                                                </span>
                                              </>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => openEntranceTestModal(item)}
                                              className="ml-1 text-[10px] font-semibold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                                              title="Edit Entrance Test Marks, Result & Feedback"
                                            >
                                              Edit
                                            </button>
                                          </div>
                                          {item.entranceTestFeedback && (
                                            <p
                                              className="text-[10.5px] text-slate-500 dark:text-slate-400 line-clamp-1"
                                              title={item.entranceTestFeedback}
                                            >
                                              {item.entranceTestFeedback}
                                            </p>
                                          )}
                                        </div>
                                      ) : (normalizedStatus === "Entrance Test Required" || selectedMetricCard === "entrance") ? (
                                        <button
                                          type="button"
                                          onClick={() => openEntranceTestModal(item)}
                                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-100 hover:underline underline-offset-2 transition-colors cursor-pointer"
                                          title="Enter Entrance Test Marks, Result & Feedback"
                                        >
                                          <GraduationCap size={12} />
                                          <span>+ Add Marks &amp; Feedback</span>
                                        </button>
                                      ) : null}
                                    </div>
                                  );
                                })()}
                              </td>

                              {/* Follow-up Date */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                {item.followUpDate ? (
                                  <div className="flex items-center gap-1 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                                    <Clock size={12} className="text-orange-500" />
                                    <span>{item.followUpDate}</span>
                                  </div>
                                ) : (
                                  <span className="text-slate-400 text-[10px]">None set</span>
                                )}
                              </td>

                              {/* Actions */}
                              <td className="px-4 py-3 whitespace-nowrap text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {(item.admissionStatus === "Entrance Test Required" || selectedMetricCard === "entrance" || Boolean(item.entranceTestMarks || item.entranceTestResult || item.entranceTestFeedback)) && (
                                    <button
                                      type="button"
                                      onClick={() => openEntranceTestModal(item)}
                                      className="p-1.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 text-purple-600 dark:text-purple-300 rounded-lg transition-colors cursor-pointer"
                                      title="Update Entrance Test Marks & Feedback"
                                    >
                                      <GraduationCap size={13} />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInspectingEnquiry(item);
                                      setSelectedMetricCard(null);
                                    }}
                                    className="p-1.5 bg-slate-100 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-blue-900/40 text-slate-600 dark:text-slate-300 hover:text-blue-600 rounded-lg transition-colors cursor-pointer"
                                    title="View Full Details"
                                  >
                                    <Eye size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      editEnquiry(item);
                                      setSelectedMetricCard(null);
                                    }}
                                    className="p-1.5 bg-slate-100 hover:bg-orange-100 dark:bg-slate-800 dark:hover:bg-orange-900/40 text-slate-600 dark:text-slate-300 hover:text-orange-600 rounded-lg transition-colors cursor-pointer"
                                    title="Edit Enquiry"
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      viewPrintPreview(item);
                                      setSelectedMetricCard(null);
                                    }}
                                    className="p-1.5 bg-slate-100 hover:bg-purple-100 dark:bg-slate-800 dark:hover:bg-purple-900/40 text-slate-600 dark:text-slate-300 hover:text-purple-600 rounded-lg transition-colors cursor-pointer"
                                    title="Print Enquiry Slip"
                                  >
                                    <Printer size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Displaying <strong>{filteredMetricEnquiries.length}</strong> of <strong>{metricBaseEnquiries.length}</strong> total {selectedMetricCard} records in selected date range.
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={handleGenerateMetricPDF}
                  className="px-4 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 shadow-xs active:scale-95"
                >
                  <Printer size={14} />
                  <span>📄 Generate PDF Report</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportMetricCSV}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Download size={14} />
                  <span>Download Date CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedMetricCard(null)}
                  className="px-5 py-2 bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl text-xs font-black transition-all cursor-pointer"
                >
                  Close Desk
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW: ENQUIRIES LIST */}
      {activeView === "list" && (
        <div className="bg-white dark:bg-slate-900 border border-[#F3C89B] dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          {/* Filters Bar */}
          <div className="p-4 border-b border-[#FCEBD9] dark:border-slate-800 flex flex-col md:flex-row gap-3 items-center justify-between bg-[#FFF8F0] dark:bg-slate-900/50">
            <div className="relative w-full md:w-80">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A3412]" />
              <input
                type="text"
                placeholder="Search Student, Parent, No, Phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#C2410C] text-[#1C0D06] dark:text-slate-200 placeholder:text-[#8C5230]/70"
              />
            </div>

            <div className="flex items-center gap-2.5 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
              {/* If Admin, show Counsellor filter for all 10 members */}
              {userRole !== "Counsellor" && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs text-[#7F1D1D] font-extrabold">Counsellor:</span>
                  <select
                    value={adminFilterCounsellor}
                    onChange={(e) => setAdminFilterCounsellor(e.target.value)}
                    className="bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-[#1C0D06] dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                  >
                    <option value="ALL">All Counsellors ({localAccounts.length})</option>
                    {localAccounts.map((c, idx) => (
                      <option key={`counsellor-opt-${c.id}-${c.username}-${idx}`} value={c.id}>
                        {c.id}: {c.name} {c.status === "inactive" ? "(Inactive)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* If Counsellor, show their isolated badge, reception walk-ins pill & multi-delete status badge */}
              {userRole === "Counsellor" && activeCounsellor && (
                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[#FFF3E3] dark:bg-slate-800 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-extrabold text-[#1C0D06] dark:text-slate-200">
                    <Lock size={12} className="text-[#C2410C] dark:text-orange-400" />
                    <span>{activeCounsellor.name} ({counsellorScopeEnquiries.length} Enquiries)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsReceptionQueueModalOpen(true)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center gap-1.5 cursor-pointer transition-all ${
                      pendingParentEntries.length > 0
                        ? "bg-[#FFEAD2] dark:bg-orange-950/80 text-[#7F1D1D] dark:text-orange-200 border-[#EA580C] shadow-2xs"
                        : "bg-white dark:bg-slate-800 text-[#2B1004] dark:text-slate-300 border-[#E5B88B] dark:border-slate-700 hover:bg-[#FFE8CC]"
                    }`}
                    title="Open Reception Walk-in Lounge Queue"
                  >
                    <Bell size={13} className={pendingParentEntries.length > 0 ? "text-[#C2410C]" : "text-[#9A3412]"} />
                    <span>Reception Lounge: {pendingParentEntries.length} Waiting</span>
                  </button>
                  {pendingOnlineEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterChannel("ONLINE");
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center gap-1.5 cursor-pointer transition-all bg-[#FFEAD2] dark:bg-orange-950/80 text-[#7F1D1D] dark:text-orange-200 border-[#F4BC86] shadow-2xs"
                      title="View Pending Online Leads"
                    >
                      <Globe size={13} className="text-[#C2410C]" />
                      <span>Online Leads: {pendingOnlineEntries.length} New</span>
                    </button>
                  )}
                  <div className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center gap-1.5 ${
                    allowCounsellorSingleDelete
                      ? "bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300 border-[#6EE7B7] dark:border-emerald-800"
                      : "bg-[#FFF3E3] dark:bg-slate-800 text-[#5C2B10] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
                  }`}>
                    <ShieldCheck size={14} className={allowCounsellorSingleDelete ? "text-[#059669]" : "text-[#9A3412]"} />
                    <span>Single Delete: {allowCounsellorSingleDelete ? "ENABLED" : "DISABLED BY ADMIN"}</span>
                  </div>
                  <div className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border flex items-center gap-1.5 ${
                    allowCounsellorMultiDelete
                      ? "bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300 border-[#6EE7B7] dark:border-emerald-800"
                      : "bg-[#FFF3E3] dark:bg-slate-800 text-[#5C2B10] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
                  }`}>
                    <ShieldCheck size={14} className={allowCounsellorMultiDelete ? "text-[#059669]" : "text-[#9A3412]"} />
                    <span>Multi-Delete: {allowCounsellorMultiDelete ? "ENABLED" : "DISABLED BY ADMIN"}</span>
                  </div>
                </div>
              )}

              {/* Academic Year Filter (All Years default so nothing is hidden) */}
              <select
                value={filterAcademicYear}
                onChange={(e) => setFilterAcademicYear(e.target.value)}
                className={`border rounded-xl px-3 py-2 text-xs font-extrabold focus:outline-none focus:ring-2 focus:ring-[#C2410C] shrink-0 cursor-pointer transition-all ${
                  filterAcademicYear !== "ALL"
                    ? "bg-[#FFE6CC] dark:bg-orange-950/60 border-[#EA580C] dark:border-orange-700 text-[#7F1D1D] dark:text-orange-200"
                    : "bg-white dark:bg-slate-800 border-[#E5B88B] dark:border-slate-700 text-[#1C0D06] dark:text-slate-300"
                }`}
                title="Filter Enquiries by Academic Year"
              >
                <option value="ALL">All Years ({counsellorScopeEnquiries.length})</option>
                {academicYearOptions.map(({ year, count }) => (
                  <option key={year} value={year}>
                    AY {year} ({count})
                  </option>
                ))}
              </select>

              {/* Channel Filter: All Channels vs Walk-in vs Online */}
              <select
                value={filterChannel}
                onChange={(e) => setFilterChannel(e.target.value as any)}
                className="bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-extrabold text-[#1C0D06] dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C2410C] shrink-0 cursor-pointer"
                title="Filter by Walk-in or Online Enquiry"
              >
                <option value="ALL">All Channels</option>
                <option value="WALKIN">Campus Walk-in (ENQ)</option>
                <option value="ONLINE">Online Enquiry (ONL)</option>
              </select>

              {/* Choose Date Filter: Presets (All / Today / Yesterday) + Calendar Date Picker */}
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl px-2.5 py-1.5 shrink-0 shadow-2xs hover:border-[#C2410C] transition-all">
                <Calendar size={14} className="text-[#9A3412] shrink-0" />
                <span className="text-xs font-extrabold text-[#7F1D1D] dark:text-slate-300 shrink-0">Choose Date:</span>
                <select
                  value={filterDatePreset}
                  onChange={(e) => handleDatePresetChange(e.target.value as any)}
                  className="bg-transparent text-xs font-bold text-[#1C0D06] dark:text-slate-300 focus:outline-none cursor-pointer border-r border-[#F3C89B] dark:border-slate-700 pr-1.5 mr-0.5"
                  title="Quick date filter: Today, Yesterday, or All Dates"
                >
                  <option value="ALL">All Dates</option>
                  <option value="TODAY">Today</option>
                  <option value="YESTERDAY">Yesterday</option>
                  {filterDate && filterDatePreset === "custom" && (
                    <option value="custom">Custom Date</option>
                  )}
                </select>

                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFilterDate(val);
                    if (!val) {
                      setFilterDatePreset("ALL");
                    } else if (val === getTodayYMDStr()) {
                      setFilterDatePreset("TODAY");
                    } else if (val === getYesterdayYMDStr()) {
                      setFilterDatePreset("YESTERDAY");
                    } else {
                      setFilterDatePreset("custom");
                    }
                  }}
                  className="bg-transparent text-xs font-bold text-[#1C0D06] dark:text-slate-200 focus:outline-none cursor-pointer"
                  title="Pick specific date to filter enquiries"
                />

                {filterDate && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterDate("");
                      setFilterDatePreset("ALL");
                    }}
                    className="p-1 text-[#9A3412] hover:text-rose-600 hover:bg-[#FFF3E3] dark:hover:bg-slate-700 rounded-md transition-all cursor-pointer"
                    title="Clear Date Filter"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-extrabold text-[#1C0D06] dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C2410C] shrink-0 cursor-pointer"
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

              <select
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
                className="bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-extrabold text-[#1C0D06] dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C2410C] shrink-0 cursor-pointer"
              >
                <option value="ALL">All Classes</option>
                {CLASS_OPTIONS.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <select
                value={filterAuditStatus}
                onChange={(e) => setFilterAuditStatus(e.target.value)}
                className="bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-extrabold text-[#1C0D06] dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C2410C] shrink-0 cursor-pointer"
                title="Filter by Management Audio Review & Feedback status"
              >
                <option value="ALL">All Audits</option>
                <option value="WITH_AUDIO">🎙️ Has Audio Recording</option>
                <option value="APPROVED">⭐ Mgmt Approved</option>
                <option value="FOLLOWUP">⚠️ Mgmt Follow-up Needed</option>
                <option value="PENDING">🕒 Pending Mgmt Audit</option>
              </select>

              {/* Super Admin Quick Access Control Toggles for Counsellor Single & Multi-Delete */}
              {userRole !== "Counsellor" && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleCounsellorMultiDelete}
                    className={`px-3 py-2 rounded-xl text-xs font-extrabold transition-all border flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      allowCounsellorMultiDelete
                        ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
                        : "bg-[#FFF6EC] dark:bg-slate-800 text-[#4A1C07] dark:text-slate-400 border-[#E5B88B] dark:border-slate-700 hover:bg-[#FFE8CC]"
                    }`}
                    title="Super Admin Control: Enable or Disable Multi-Selection Delete capability for Counsellors Department"
                  >
                    <ShieldCheck size={14} className={allowCounsellorMultiDelete ? "text-emerald-500" : "text-[#9A3412]"} />
                    <span>Counsellor Multi-Delete: {allowCounsellorMultiDelete ? "ENABLED" : "DISABLED"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleCounsellorSingleDelete}
                    className={`px-3 py-2 rounded-xl text-xs font-extrabold transition-all border flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      allowCounsellorSingleDelete
                        ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
                        : "bg-[#FFF6EC] dark:bg-slate-800 text-[#4A1C07] dark:text-slate-400 border-[#E5B88B] dark:border-slate-700 hover:bg-[#FFE8CC]"
                    }`}
                    title="Super Admin Control: Enable or Disable Single Lead Delete icon for Counsellors Department"
                  >
                    <ShieldCheck size={14} className={allowCounsellorSingleDelete ? "text-emerald-500" : "text-[#9A3412]"} />
                    <span>Counsellor Single Delete: {allowCounsellorSingleDelete ? "ENABLED" : "DISABLED"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Active Date Filter Notice Banner */}
          {filterDate && (
            <div className="px-4 py-2.5 bg-orange-50 dark:bg-orange-950/40 border-b border-orange-200 dark:border-orange-900/50 flex flex-wrap items-center justify-between gap-2 text-xs animate-in fade-in duration-150">
              <div className="flex items-center gap-2 text-orange-900 dark:text-orange-200">
                <Calendar size={14} className="text-orange-600 dark:text-orange-400 shrink-0" />
                <span>
                  Showing enquiries for Date: <strong className="font-bold underline tracking-wide">{filterDate.split("-").reverse().join("-")}</strong> 
                  <span className="ml-2 px-2 py-0.5 bg-orange-200 dark:bg-orange-900 text-orange-800 dark:text-orange-200 rounded-full font-bold text-[11px]">
                    {filteredEnquiries.length} {filteredEnquiries.length === 1 ? "Record" : "Records"} Found
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFilterDate("");
                  setFilterDatePreset("ALL");
                }}
                className="text-[11px] font-bold text-orange-700 dark:text-orange-300 hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-1 cursor-pointer transition-all hover:underline"
              >
                <X size={12} />
                <span>Clear Date Filter (Show All Records)</span>
              </button>
            </div>
          )}

          {/* Multi-Selection Bulk Action Banner */}
          {canUseMultiDelete && selectedEnquiryIds.length > 0 && (
            <div className="mx-4 my-3 p-3.5 bg-gradient-to-r from-[#7F1D1D] via-[#9A3412] to-[#C2410C] text-white rounded-xl shadow-md flex items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 font-mono font-black text-sm">
                  {selectedEnquiryIds.length}
                </span>
                <div>
                  <p className="font-black text-xs md:text-sm tracking-wide">
                    {selectedEnquiryIds.length === 1 ? "1 Enquiry Record Selected" : `${selectedEnquiryIds.length} Enquiry Records Selected`}
                  </p>
                  <p className="text-[10px] md:text-[11px] text-orange-100">
                    Multi-selection active. Delete selected records permanently across Firestore & Local storage.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedEnquiryIds([])}
                  className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-bold transition-all cursor-pointer"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={() => setIsBulkDeleteModalOpen(true)}
                  className="px-4 py-1.5 bg-white text-[#7F1D1D] hover:bg-orange-50 rounded-lg text-xs font-black shadow transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Trash2 size={14} />
                  <span>Delete Selected ({selectedEnquiryIds.length})</span>
                </button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEBD9] dark:bg-slate-800/60 text-[#4A1C07] dark:text-slate-400 font-black uppercase tracking-wider text-[11px] border-b border-[#E8BE92] dark:border-slate-800">
                <tr>
                  <th className="px-3 py-3.5 text-center shrink-0 w-16">
                    {canUseMultiDelete ? (
                      <div className="flex items-center justify-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={paginatedEnquiries.length > 0 && paginatedEnquiries.every(e => selectedEnquiryIds.includes(e.id))}
                          onChange={handleSelectAllEnquiries}
                          className="w-4 h-4 rounded border-[#D99B66] text-[#C2410C] focus:ring-[#C2410C] cursor-pointer"
                          title="Select / Deselect All Enquiries on This Page"
                        />
                        <span>S.No</span>
                      </div>
                    ) : (
                      <span>S.No</span>
                    )}
                  </th>
                  <th className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setEnquirySerialSortOrder(prev => prev === "desc" ? "asc" : "desc")}
                      className="inline-flex items-center gap-1.5 font-black uppercase tracking-wider hover:text-[#9A3412] dark:hover:text-orange-400 transition-colors cursor-pointer"
                      title={enquirySerialSortOrder === "desc" ? "Sorted by Serial No (Latest First). Click for Oldest First." : "Sorted by Serial No (Oldest First). Click for Latest First."}
                    >
                      <span>Enquiry Info</span>
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFE3C2] dark:bg-orange-950/70 text-[#7F1D1D] dark:text-orange-300 text-[9px] font-black normal-case border border-[#E8BE92] dark:border-orange-800">
                        {enquirySerialSortOrder === "desc" ? (
                          <>
                            <span>S.No</span>
                            <ChevronDown size={11} />
                          </>
                        ) : (
                          <>
                            <span>S.No</span>
                            <ChevronUp size={11} />
                          </>
                        )}
                      </span>
                    </button>
                  </th>
                  <th className="px-4 py-3.5">Student Details</th>
                  <th className="px-4 py-3.5">Parent & Contact</th>
                  <th className="px-4 py-3.5">Status & Follow-up</th>
                  <th className="px-4 py-3.5">Counsellor</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FCEBD9] dark:divide-slate-800">
                {filteredEnquiries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-[#5C2B10]">
                      <FileText size={32} className="mx-auto mb-2 opacity-60 text-[#C2410C]" />
                      <p className="font-extrabold text-[#1C0D06] dark:text-slate-300">
                        {filterDate
                          ? `No enquiries found registered on ${filterDate.split("-").reverse().join("-")}.`
                          : filterAcademicYear !== "ALL"
                            ? `No enquiries found for Academic Year ${filterAcademicYear} with current filters.`
                            : userRole === "Counsellor"
                              ? `No enquiries registered for ${activeCounsellor?.name || "your account"} yet.`
                              : "No counselling enquiries found matching the selected filters."}
                      </p>
                      {filterDate ? (
                        <button
                          type="button"
                          onClick={() => {
                            setFilterDate("");
                            setFilterDatePreset("ALL");
                          }}
                          className="mt-3 px-3.5 py-1.5 bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer"
                        >
                          Clear Date Filter (Show All Dates)
                        </button>
                      ) : filterAcademicYear !== "ALL" ? (
                        <button
                          type="button"
                          onClick={() => setFilterAcademicYear("ALL")}
                          className="mt-3 px-3.5 py-1.5 bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer"
                        >
                          Show All Academic Years
                        </button>
                      ) : (
                        <button 
                          onClick={startNewEnquiry}
                          className="mt-3 px-3.5 py-1.5 bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer"
                        >
                          Create First Enquiry
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  paginatedEnquiries.map((enquiry, idx) => {
                    const statusConf = STATUS_CONFIG[enquiry.admissionStatus] || STATUS_CONFIG["Interested"];
                    const isSelected = selectedEnquiryIds.includes(enquiry.id);

                    return (
                      <tr key={`enquiry-row-${enquiry.id || enquiry.enquiryNo || idx}-${pageStartIndex + idx}`} className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${isSelected ? "bg-orange-50/80 dark:bg-orange-950/30" : ""}`}>
                        {/* Serial Number & Multi-Select Checkbox */}
                        <td className="px-3 py-3.5 align-top text-center">
                          <div className="flex items-center justify-center gap-2">
                            {canUseMultiDelete && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSelectEnquiry(enquiry.id)}
                                className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
                              />
                            )}
                            <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
                              #{pageStartIndex + idx + 1}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-mono font-bold ${
                              enquiry.enquiryNo?.startsWith("ONL-") || enquiry.enquiryType === "online"
                                ? "text-emerald-600 dark:text-emerald-400 font-black"
                                : "text-orange-600 dark:text-orange-400"
                            }`}>
                              {enquiry.enquiryNo}
                            </span>
                            {enquiry.enquiryNo?.startsWith("ONL-") || enquiry.enquiryType === "online" ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[9px] font-black uppercase border border-emerald-300 dark:border-emerald-800">
                                🌐 Online
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300 text-[9px] font-black uppercase border border-orange-300 dark:border-orange-800">
                                🏫 Walk-in
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Calendar size={11} /> {enquiry.date}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-bold text-slate-900 dark:text-white text-sm">
                            {enquiry.studentName}
                          </p>

                          {/* Sibling badge */}
                          {enquiry.isSibling && (
                            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[10px] font-bold shadow-xs"
                                title={`Sibling of ${enquiry.siblingStudentName || "Sibling"} (${enquiry.siblingClass || ""}) - ${enquiry.siblingEnquiryNo || ""}`}
                              >
                                <span>👨‍👩‍👧‍👦</span>
                                <span>Sibling: <strong className="font-black">{enquiry.siblingStudentName}</strong> ({enquiry.siblingClass})</span>
                                {enquiry.siblingEnquiryNo && (
                                  <span className="font-mono text-[9px] opacity-75">#{enquiry.siblingEnquiryNo}</span>
                                )}
                              </span>
                            </div>
                          )}

                          <div className="flex items-center gap-2 mt-1">
                            <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-semibold text-slate-700 dark:text-slate-300 text-[10px]">
                              {enquiry.applyingForClass}
                            </span>
                            <span className="px-1.5 py-0.5 bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 rounded font-bold text-[9px]">
                              AY {enquiry.academicYear || "2026-2027"}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {enquiry.gender} {enquiry.dateOfBirth ? `• DOB: ${enquiry.dateOfBirth}` : ""}
                            </span>
                          </div>
                          {enquiry.previousSchool && (
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 truncate max-w-xs">
                              Prev: {enquiry.previousSchool} ({enquiry.previousClass})
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-slate-800 dark:text-slate-200">
                            {enquiry.fatherName || enquiry.motherName || "Parent"}
                          </p>
                          <div className="space-y-0.5 mt-1">
                            <div className="flex items-center gap-1.5">
                              <a
                                href={`tel:${enquiry.contactNo}`}
                                className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 font-bold font-mono hover:underline"
                                title="Call Primary Phone"
                              >
                                <Phone size={11} /> {enquiry.contactNo}
                              </a>
                            </div>
                            {(enquiry.whatsappNo || enquiry.contactNo) && (
                              <div className="flex items-center gap-1.5">
                                <a
                                  href={`https://wa.me/91${(enquiry.whatsappNo || enquiry.contactNo || "").replace(/[^0-9]/g, "")}?text=Dear%20Parent,%20Greetings%20from%20Birla%20Open%20Minds%20International%20School.%20Regarding%20admission%20enquiry%20for%20${encodeURIComponent(enquiry.studentName)}.`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-bold font-mono hover:underline"
                                  title="Chat on WhatsApp"
                                >
                                  <MessageSquare size={11} /> {enquiry.whatsappNo || enquiry.contactNo}
                                  {enquiry.whatsappNo && enquiry.whatsappNo !== enquiry.contactNo ? (
                                    <span className="text-[9px] px-1 py-0.2 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded font-sans font-bold">
                                      WA
                                    </span>
                                  ) : null}
                                </a>
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold border ${statusConf.bg} ${statusConf.text} ${statusConf.border}`}>
                            {statusConf.label}
                          </span>
                          {enquiry.amountPaid && enquiry.amountPaid > 0 ? (
                            <div className="mt-1 flex items-center gap-1 flex-wrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-[10px] font-black font-mono tabular-nums">
                                ₹{enquiry.amountPaid.toLocaleString("en-IN")} Paid
                              </span>
                              {enquiry.managementVerification === "verified" && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-black">
                                  ✓ Verified
                                </span>
                              )}
                              {enquiry.managementVerification === "flagged" && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[9px] font-black">
                                  ⚠ Flagged
                                </span>
                              )}
                            </div>
                          ) : enquiry.admissionStatus === "Admission Confirmed" ? (
                            <div className="mt-1">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[9px] font-bold">
                                Legacy / ₹0 Logged
                              </span>
                            </div>
                          ) : null}
                          {(enquiry.entranceTestMarks || enquiry.entranceTestResult || enquiry.entranceTestFeedback) ? (
                            <div className="mt-1.5 space-y-0.5 max-w-[205px]">
                              <div className="flex items-center gap-1.5 text-[10.5px] leading-tight">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    enquiry.entranceTestResult === "Qualified / Passed"
                                      ? "bg-emerald-500"
                                      : enquiry.entranceTestResult === "Not Qualified" || enquiry.entranceTestResult === "Absent"
                                        ? "bg-rose-500"
                                        : "bg-purple-500"
                                  }`}
                                />
                                <span className="font-semibold text-slate-700 dark:text-slate-200">
                                  {enquiry.entranceTestResult || "Evaluated"}
                                </span>
                                {enquiry.entranceTestMarks && (
                                  <>
                                    <span className="text-slate-300 dark:text-slate-600">·</span>
                                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                      {enquiry.entranceTestMarks}
                                    </span>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEntranceTestModal(enquiry)}
                                  className="ml-0.5 text-[10px] font-semibold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                                  title="Update Entrance Test Marks & Feedback"
                                >
                                  Edit
                                </button>
                              </div>
                              {enquiry.entranceTestFeedback && (
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1" title={enquiry.entranceTestFeedback}>
                                  {enquiry.entranceTestFeedback}
                                </p>
                              )}
                            </div>
                          ) : enquiry.admissionStatus === "Entrance Test Required" ? (
                            <div className="mt-1">
                              <button
                                type="button"
                                onClick={() => openEntranceTestModal(enquiry)}
                                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 hover:underline underline-offset-2 transition-colors cursor-pointer"
                                title="Update Entrance Test Marks & Feedback"
                              >
                                <GraduationCap size={11} />
                                <span>+ Add Test Marks</span>
                              </button>
                            </div>
                          ) : null}
                          {enquiry.followUpRemarks && (
                            <p className="text-[10px] text-[#4A1C07] dark:text-slate-300 mt-1 line-clamp-1 max-w-[180px]" title={enquiry.followUpRemarks}>
                              💬 {enquiry.followUpRemarks}
                            </p>
                          )}
                          {enquiry.followUpDate && enquiry.admissionStatus !== "Admission Confirmed" && enquiry.admissionStatus !== "Not Interested" && enquiry.admissionStatus !== "Admission Cancelled" && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
                              <Clock size={11} className="text-orange-500" />
                              Follow-up: <span className="font-semibold">{enquiry.followUpDate}</span>
                            </div>
                          )}
                          {enquiry.audioRecording && (
                            <div className="mt-1.5 flex flex-col items-start gap-1">
                              <button
                                onClick={() => {
                                  setSelectedEnquiry(enquiry);
                                  setActiveView("audio-desk");
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors cursor-pointer"
                                title="Listen to meeting audio recording"
                              >
                                <Headphones size={10} />
                                <span>
                                  {(() => {
                                    const dSec = sanitizeAudioDuration(enquiry.audioRecording.durationSeconds, 0);
                                    return dSec > 0
                                      ? `Audio Recorded (${formatAudioDuration(dSec)})`
                                      : "Audio Recorded";
                                  })()}
                                </span>
                              </button>

                              {enquiry.audioRecording.qualityRating ? (
                                <button
                                  onClick={() => {
                                    setSelectedEnquiry(enquiry);
                                    setActiveView("audio-desk");
                                  }}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold transition-all hover:scale-105 cursor-pointer ${
                                    enquiry.audioRecording.reviewStatus === "Reviewed - Approved"
                                      ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800"
                                      : enquiry.audioRecording.reviewStatus === "Follow-up Required"
                                        ? "bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800"
                                        : "bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200"
                                  }`}
                                  title={`Management Coaching Remarks: ${enquiry.audioRecording.managementRemarks || "Click to view review notes"}`}
                                >
                                  <span>⭐ {enquiry.audioRecording.qualityRating}/5 Mgmt Feedback</span>
                                </button>
                              ) : (
                                <span className="text-[9px] text-slate-400 font-medium pl-0.5">
                                  🕒 Mgmt Review Pending
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top text-slate-600 dark:text-slate-300">
                          <p className="font-bold text-xs text-slate-900 dark:text-white">
                            {enquiry.counsellorName || "—"}
                          </p>
                          {enquiry.counsellorId && (
                            <span className="font-mono text-[9px] text-orange-600 dark:text-orange-400 font-bold">
                              {enquiry.counsellorId}
                            </span>
                          )}
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {enquiry.parentSignatureRecorded ? "✍️ Signature recorded" : "Pending signature"}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setWhatsAppModalEnquiry(enquiry)}
                              className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                              title="Send Official WhatsApp Message to Parent"
                            >
                              <Send size={15} />
                            </button>
                            {enquiry.audioRecording && (
                              <button
                                onClick={() => {
                                  setSelectedEnquiry(enquiry);
                                  setActiveView("audio-desk");
                                }}
                                className="p-1.5 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                                title="Listen to Meeting Audio in Executive Desk"
                              >
                                <Headphones size={15} />
                              </button>
                            )}
                            {(enquiry.admissionStatus === "Entrance Test Required" || enquiry.entranceTestMarks || enquiry.entranceTestResult || enquiry.entranceTestFeedback) && (
                              <button
                                type="button"
                                onClick={() => openEntranceTestModal(enquiry)}
                                className="p-1.5 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                                title="Update Entrance Test Marks & Feedback"
                              >
                                <GraduationCap size={15} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setInspectingEnquiry(enquiry)}
                              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                              title="View Full Details"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              onClick={() => viewPrintPreview(enquiry)}
                              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-orange-600 hover:bg-orange-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                              title="Print / View Form"
                            >
                              <Printer size={15} />
                            </button>
                            <button
                              onClick={() => editEnquiry(enquiry)}
                              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                              title="Edit Enquiry"
                            >
                              <Edit3 size={15} />
                            </button>
                            {canUseSingleDelete && (
                              <button
                                type="button"
                                onClick={() => setEnquiryToDelete(enquiry)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                                title="Delete Enquiry"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {filteredEnquiries.length > 0 && (
            <div className="px-4 py-3 border-t border-[#FCEBD9] dark:border-slate-800 bg-[#FFF8F0] dark:bg-slate-900/50 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap justify-center sm:justify-start">
                <span className="text-xs font-bold text-[#4A1C07] dark:text-slate-300 tabular-nums">
                  Showing <strong className="font-black text-[#1C0D06] dark:text-white">{pageStartIndex + 1}–{Math.min(pageStartIndex + paginatedEnquiries.length, totalFilteredCount)}</strong> of <strong className="font-black text-[#C2410C] dark:text-orange-400">{totalFilteredCount}</strong> Enquiries
                </span>

                <div className="flex items-center gap-1 bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 rounded-xl p-0.5">
                  <span className="text-[11px] font-extrabold text-[#7F1D1D] dark:text-slate-400 px-2">
                    Per Page:
                  </span>
                  {([50, 100, "ALL"] as const).map(opt => (
                    <button
                      key={String(opt)}
                      type="button"
                      onClick={() => {
                        setPageSize(opt);
                        setCurrentPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                        pageSize === opt
                          ? "bg-[#C2410C] text-white shadow-2xs"
                          : "text-[#4A1C07] dark:text-slate-300 hover:bg-[#FFF3E3] dark:hover:bg-slate-700"
                      }`}
                    >
                      {opt === "ALL" ? "All" : opt}
                    </button>
                  ))}
                </div>
              </div>

              {pageSize !== "ALL" && totalPages > 1 && (
                <div className="flex items-center gap-1.5 flex-wrap justify-center">
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 1}
                    onClick={() => setCurrentPage(Math.max(1, safeCurrentPage - 1))}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold border border-[#E5B88B] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#2B1004] dark:text-slate-200 hover:bg-[#FFE8CC] dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <ChevronLeft size={14} />
                    <span>Prev</span>
                  </button>

                  {paginationPageNumbers.map((item, i) =>
                    item === "ellipsis" ? (
                      <span key={`el-${i}`} className="px-1.5 text-xs font-bold text-[#9A3412] dark:text-slate-500">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setCurrentPage(item)}
                        className={`min-w-[32px] px-2.5 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer tabular-nums ${
                          safeCurrentPage === item
                            ? "bg-[#C2410C] text-white border-[#9A3412] shadow-xs"
                            : "bg-white dark:bg-slate-800 text-[#2B1004] dark:text-slate-300 border-[#E5B88B] dark:border-slate-700 hover:bg-[#FFE8CC] dark:hover:bg-slate-700"
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages}
                    onClick={() => setCurrentPage(Math.min(totalPages, safeCurrentPage + 1))}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold border border-[#E5B88B] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#2B1004] dark:text-slate-200 hover:bg-[#FFE8CC] dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* VIEW: COUNSELLOR ACCOUNTS & ACCESS MANAGER (ADMIN CONTROL HUB) */}
      {activeView === "accounts" && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 text-[10px] font-black uppercase tracking-wider">
                  🔐 Access Control & Credentials
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Main App Management Console
                </span>
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <span>Counsellor Accounts & Password Manager</span>
                <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                  {localAccounts.length} Staff Accounts
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
                Create and manage login usernames and passwords for admissions counsellors. Only accounts configured here are permitted to log in. Each counsellor's data remains private and strictly isolated.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveView("list")}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
              >
                <ChevronRight size={14} className="rotate-180" /> Back to Enquiries
              </button>
              <button
                type="button"
                onClick={handleOpenCreateAccount}
                className="px-5 py-2.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white rounded-xl text-xs font-black tracking-wide shadow-lg hover:shadow-xl transition-all flex items-center gap-2 cursor-pointer"
              >
                <UserPlus size={16} /> + Create New Counsellor Account
              </button>
            </div>
          </div>

          {/* Super Admin Control: Counsellor Department Single & Multi-Selection Delete Access */}
          {userRole !== "Counsellor" && (
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 rounded-2xl shadow-md border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-orange-500/30 text-orange-300 text-[10px] font-black uppercase tracking-wider border border-orange-500/40">
                    👑 Main Super Admin Permission Control
                  </span>
                </div>
                <h3 className="text-base font-bold flex items-center gap-2 text-white">
                  <ShieldCheck className={(allowCounsellorMultiDelete || allowCounsellorSingleDelete) ? "text-emerald-400" : "text-slate-400"} size={20} />
                  <span>Counsellors Department Lead Delete Access (Single &amp; Multi-Select)</span>
                </h3>
                <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
                  Independently enable or disable Single Lead deletion and Multi-Selection bulk deletion for Admissions Counsellor department staff. Both remain locked unless explicitly enabled.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                <div className="flex items-center justify-between gap-3 bg-white/10 p-3 rounded-xl backdrop-blur-sm border border-white/10">
                  <div className="text-left">
                    <span className="text-[10px] uppercase tracking-wider text-slate-300 block font-bold">Single Lead Delete</span>
                    <span className="text-xs font-bold font-mono">
                      {allowCounsellorSingleDelete ? "🔓 ENABLED" : "🔒 DISABLED"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleCounsellorSingleDelete}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      allowCounsellorSingleDelete ? "bg-emerald-500" : "bg-slate-600"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        allowCounsellorSingleDelete ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 bg-white/10 p-3 rounded-xl backdrop-blur-sm border border-white/10">
                  <div className="text-left">
                    <span className="text-[10px] uppercase tracking-wider text-slate-300 block font-bold">Multi-Select Delete</span>
                    <span className="text-xs font-bold font-mono">
                      {allowCounsellorMultiDelete ? "🔓 ENABLED" : "🔒 DISABLED"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleCounsellorMultiDelete}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      allowCounsellorMultiDelete ? "bg-emerald-500" : "bg-slate-600"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        allowCounsellorMultiDelete ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Quick Metrics */}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <span className="text-xs text-slate-500 font-bold block">Total Counsellors</span>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{localAccounts.length}</p>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <span className="text-xs text-emerald-600 font-bold block">Active Logins</span>
              <p className="text-2xl font-black text-emerald-600 mt-1">
                {localAccounts.filter(a => a.status === "active").length}
              </p>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <span className="text-xs text-red-500 font-bold block">Deactivated</span>
              <p className="text-2xl font-black text-red-500 mt-1">
                {localAccounts.filter(a => a.status === "inactive").length}
              </p>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <span className="text-xs text-orange-600 font-bold block">Total Enquiries Logged</span>
              <p className="text-2xl font-black text-orange-600 mt-1">{safeEnquiries.length}</p>
            </div>
          </div>

          {/* Counsellor Accounts Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {localAccounts.map((acc, idx) => {
              const accNorm = normalizeCounsellorIdentity(acc.name, acc.id);
              const counsellorEnquiries = safeEnquiries.filter(e => {
                const eNorm = normalizeCounsellorIdentity(e.counsellorName, e.counsellorId);
                return eNorm.id === accNorm.id;
              });
              const isRevealed = revealedPasswords[acc.id] || false;
              const isCopied = copiedAccountId === acc.id;

              return (
                <div 
                  key={`counsellor-card-${acc.id}-${acc.username}-${idx}`}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    {/* Top Row: Avatar & Status */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div 
                          className="w-12 h-12 rounded-2xl text-white flex items-center justify-center font-black text-base shadow-sm shrink-0"
                          style={{ backgroundColor: acc.color || "#EA580C" }}
                        >
                          {acc.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="font-black text-sm text-slate-900 dark:text-white truncate">
                              {acc.name}
                            </h3>
                            <span className="px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-950/80 text-orange-800 dark:text-orange-300 font-mono text-[9px] font-bold">
                              {acc.id}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                            {acc.roleTitle}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            Assigned: {acc.assignedGrades || "All Wings"}
                          </p>
                        </div>
                      </div>

                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        acc.status === "active" 
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800"
                          : "bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-300 border border-red-300 dark:border-red-800"
                      }`}>
                        {acc.status === "active" ? "● Active" : "○ Inactive"}
                      </span>
                    </div>

                    {/* Credentials Box */}
                    <div className="p-3 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Username</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                          {acc.username}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Password</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-orange-600 dark:text-orange-400 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                            {isRevealed ? acc.password : "••••••••"}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRevealedPasswords(prev => ({ ...prev, [acc.id]: !prev[acc.id] }))}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            title={isRevealed ? "Hide Password" : "Show Password"}
                          >
                            {isRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>
                      </div>

                      <div className="pt-1 flex items-center justify-between text-[10px] text-slate-400 border-t border-slate-200/60 dark:border-slate-800">
                        <span>Phone: {acc.phone}</span>
                        <span>{counsellorEnquiries.length} Enquiries Logged</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => handleCopyCredentials(acc)}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
                        isCopied 
                          ? "bg-emerald-600 text-white"
                          : "bg-orange-50 hover:bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:hover:bg-orange-900/60 dark:text-orange-300 border border-orange-200 dark:border-orange-800/40"
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check size={14} /> Credentials Copied for WhatsApp!
                        </>
                      ) : (
                        <>
                          <Copy size={13} /> Copy Login Info (Username & Pass)
                        </>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAdminFilterCounsellor(acc.id);
                          setActiveView("list");
                        }}
                        className="flex-1 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1"
                        title="View this counsellor's enquiries"
                      >
                        <Eye size={12} /> View ({counsellorEnquiries.length})
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEditAccount(acc)}
                        className="py-1.5 px-2.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                        title="Edit credentials & details"
                      >
                        <Edit3 size={12} /> Edit
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleAccountStatus(acc)}
                        className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          acc.status === "active"
                            ? "bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                            : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        }`}
                        title={acc.status === "active" ? "Deactivate login" : "Activate login"}
                      >
                        {acc.status === "active" ? <Lock size={12} /> : <Unlock size={12} />}
                        <span>{acc.status === "active" ? "Deactivate" : "Activate"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteAccountAction(acc.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-all cursor-pointer"
                        title="Delete account"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW: INTERACTIVE FORM (EXACT MATCH WITH UPLOADED BIRLA OPENMINDS FORM) */}
      {activeView === "form" && (
        <form id="counselling-form" onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl">
          {/* Form Header (Sticky for easy access while scrolling) */}
          <div className="sticky top-0 z-30 p-4 md:p-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4 rounded-t-2xl shadow-sm">
            <div className="text-center md:text-left">
              <span className="text-[11px] font-black text-orange-600 dark:text-orange-400 tracking-widest uppercase">
                BIRLA OPENMINDS INTERNATIONAL SCHOOL
              </span>
              <h2 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight flex items-center gap-2 flex-wrap justify-center md:justify-start">
                <span>NEW ADMISSION – PARENT COUNSELLING FORM</span>
                {isJointSiblingMode && siblingFormData && (
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-700 font-extrabold uppercase">
                    👨‍👩‍👧‍👦 2-in-1 Sibling Mode
                  </span>
                )}
              </h2>
            </div>

            <div className="flex items-center gap-3 flex-wrap justify-center md:justify-end">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-2 rounded-xl text-xs flex items-center gap-2">
                <span className="text-slate-400 font-medium">Enquiry: </span>
                <span className="font-mono font-bold text-orange-600 dark:text-orange-400">{formData.enquiryNo}</span>
                {isJointSiblingMode && siblingFormData && (
                  <>
                    <span className="text-slate-400 font-bold">&amp;</span>
                    <span className="font-mono font-bold text-purple-600 dark:text-purple-400">{siblingFormData.enquiryNo}</span>
                  </>
                )}
                <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                  🔒 Reserved Slot
                </span>
              </div>

              {!isJointSiblingMode ? (
                <button
                  type="button"
                  onClick={handleEnableSiblingMode}
                  className="px-3.5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow transition-all cursor-pointer flex items-center gap-1.5"
                  title="Switch to Unified 2-in-1 Dual Sibling Form for 2 children"
                >
                  <span>👨‍👩‍👧‍👦</span>
                  <span>+ Sibling Admission</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDisableSiblingMode}
                  className="px-3.5 py-2 bg-purple-100 hover:bg-purple-200 dark:bg-purple-950/80 dark:hover:bg-purple-900 text-purple-900 dark:text-purple-200 border border-purple-300 dark:border-purple-700 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
                  title="Switch back to single student enquiry form"
                >
                  <span className="text-purple-600 dark:text-purple-400 font-black">✕</span>
                  <span>Switch to Single Student</span>
                </button>
              )}

              {(recorderLiveState.isRecording || recorderLiveState.isProcessing) && (
                <button
                  type="button"
                  onClick={scrollToStopRecording}
                  className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black shadow-md animate-pulse transition-all cursor-pointer flex items-center gap-1.5"
                  title="Jump directly to Stop Recording button in Section 7"
                >
                  <Mic size={13} />
                  <span>{recorderLiveState.isRecording ? "Recording Active — Stop First ↓" : "Uploading Audio..."}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCancelForm}
                disabled={recorderLiveState.isRecording || recorderLiveState.isProcessing}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  recorderLiveState.isRecording || recorderLiveState.isProcessing
                    ? "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-60"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                }`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={recorderLiveState.isRecording || recorderLiveState.isProcessing}
                title={
                  recorderLiveState.isRecording
                    ? "Click 'Stop Recording' in Section 7 first to unlock Save"
                    : recorderLiveState.isProcessing
                      ? "Wait for audio upload to complete"
                      : "Save Counselling Record"
                }
                className={`px-5 py-2.5 text-white rounded-xl text-xs font-black shadow-md transition-all ${
                  recorderLiveState.isRecording || recorderLiveState.isProcessing
                    ? "bg-slate-400 dark:bg-slate-700 cursor-not-allowed opacity-70 shadow-none"
                    : "bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 cursor-pointer"
                }`}
              >
                {recorderLiveState.isRecording
                  ? "🔒 Stop Recording to Unlock Save"
                  : recorderLiveState.isProcessing
                    ? "⏳ Uploading Audio..."
                    : (isJointSiblingMode && siblingFormData ? "💾 Save Both Sibling Records" : "💾 Save Counselling Record")}
              </button>
            </div>
          </div>

          <div className="p-6 space-y-8">
            {/* SIBLING MODE VS STANDARD SINGLE STUDENT MODE */}
            {isJointSiblingMode && siblingFormData ? (
              /* ============================================================== */
              /* 👨‍👩‍👧‍👦 SIBLING ADMISSION: 2-IN-1 UNIFIED DUAL-COLUMN FORM         */
              /* ============================================================== */
              <div className="space-y-8">
                {/* TOP SIBLING BANNER */}
                <div className="p-4 bg-gradient-to-r from-purple-950 via-indigo-950 to-slate-900 border-2 border-purple-400 rounded-2xl shadow-xl text-white space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center text-2xl shrink-0">
                        👨‍👩‍👧‍👦
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded text-[11px] font-black uppercase tracking-wider bg-purple-400 text-slate-950">
                            Unified Sibling Admission Active
                          </span>
                          <span className="text-xs text-purple-200 font-bold">
                            Child 1: #{formData.enquiryNo} &bull; Child 2: #{siblingFormData.enquiryNo}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-bold">
                            🎙️ 1 Shared Meeting Audio
                          </span>
                        </div>
                        <p className="text-xs text-purple-200 mt-1">
                          Family contacts are entered once below. Student academic details are displayed in 2 side-by-side columns. 1-Click saves both sibling admissions!
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDisableSiblingMode}
                      className="px-3.5 py-2 bg-white/10 hover:bg-white/20 active:bg-white/30 text-white rounded-xl border border-purple-300/40 text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0 self-start sm:self-auto"
                      title="Switch back to single student enquiry form"
                    >
                      <span className="text-purple-300 font-extrabold">✕</span>
                      <span>Switch to Single Student</span>
                    </button>
                  </div>
                </div>

                {/* 1. SHARED FAMILY & PARENT DETAILS */}
                <div className="space-y-4 bg-slate-50/80 dark:bg-slate-800/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-2">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">1</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider flex items-center gap-2">
                      <span>FAMILY &amp; PARENT DETAILS</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300">
                        Shared for both siblings
                      </span>
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date</label>
                      <input
                        type="text"
                        value={formData.date}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, date: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, date: val }) : null);
                        }}
                        placeholder="DD-MM-YYYY"
                        className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Father's Name <span className="text-red-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.fatherName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, fatherName: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, fatherName: val }) : null);
                        }}
                        placeholder="Father's Full Name"
                        className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Mother's Name <span className="text-red-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.motherName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, motherName: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, motherName: val }) : null);
                        }}
                        placeholder="Mother's Full Name"
                        className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Primary Contact No. <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="tel"
                        value={formData.contactNo}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, contactNo: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, contactNo: val }) : null);
                        }}
                        placeholder="Calling Number"
                        className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        required
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">WhatsApp No.</label>
                        <button
                          type="button"
                          onClick={() => {
                            const val = formData.contactNo;
                            setFormData(prev => ({ ...prev, whatsappNo: val }));
                            setSiblingFormData(prev => prev ? ({ ...prev, whatsappNo: val }) : null);
                          }}
                          className="text-[10px] text-orange-600 dark:text-orange-400 hover:underline font-semibold"
                        >
                          Same as Contact
                        </button>
                      </div>
                      <input
                        type="tel"
                        value={formData.whatsappNo}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, whatsappNo: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, whatsappNo: val }) : null);
                        }}
                        placeholder="WhatsApp Number"
                        className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div className="md:col-span-2 lg:col-span-3">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Residential Address <span className="text-red-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.residentialAddress || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, residentialAddress: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, residentialAddress: val }) : null);
                        }}
                        placeholder="House / Flat No., Area / Locality, Landmark"
                        className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-medium"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      How did you hear about our school?
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                      {SOURCES.map(source => {
                        const checked = (formData.heardAboutSchool || []).includes(source);
                        return (
                          <label 
                            key={source} 
                            onClick={() => {
                              handleSourceToggle(source);
                              setSiblingFormData(prev => {
                                if (!prev) return null;
                                const current = prev.heardAboutSchool || [];
                                const next = current.includes(source)
                                  ? current.filter(s => s !== source)
                                  : [...current, source];
                                return { ...prev, heardAboutSchool: next };
                              });
                            }}
                            className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer transition-all ${
                              checked 
                                ? "bg-orange-50 dark:bg-orange-950/40 border-orange-400 text-orange-800 dark:text-orange-300 font-bold" 
                                : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              className="rounded text-orange-600 focus:ring-orange-500"
                            />
                            <span className="truncate">{source}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 2. DUAL COLUMNS: CHILD 1 | CHILD 2 */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b-2 border-purple-500 pb-2 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-purple-600 text-white flex items-center justify-center font-bold text-xs">2</span>
                      <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider flex items-center gap-2">
                        <span>STUDENTS ACADEMIC &amp; ADMISSION DETAILS</span>
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                          Side-by-Side Dual Columns
                        </span>
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Both children are saved together in 1 unified session
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                    {/* COLUMN 1: CHILD 1 (FIRST STUDENT) */}
                    <div className="p-5 rounded-2xl border-2 border-orange-400 bg-orange-50/20 dark:bg-orange-950/10 space-y-4 shadow-sm">
                      <div className="flex items-center justify-between border-b border-orange-200 dark:border-orange-800/40 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center font-black text-sm shadow">
                            👦
                          </span>
                          <div>
                            <h4 className="text-xs font-black uppercase text-orange-700 dark:text-orange-400 tracking-wide">
                              CHILD 1 (FIRST STUDENT)
                            </h4>
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[200px]">
                              {formData.studentName || "Enter Name Below"}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 uppercase font-bold block">Enquiry No</span>
                          <span className="font-mono font-black text-xs text-orange-600 dark:text-orange-400 bg-orange-100 dark:bg-orange-950/60 px-2 py-0.5 rounded border border-orange-300 dark:border-orange-700">
                            {formData.enquiryNo}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Student Full Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.studentName}
                            onChange={(e) => setFormData(prev => ({ ...prev, studentName: e.target.value }))}
                            placeholder="Child 1 Full Name"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Applying for Class <span className="text-red-500">*</span>
                          </label>
                          <select
                            value={formData.applyingForClass}
                            onChange={(e) => setFormData(prev => ({ ...prev, applyingForClass: e.target.value }))}
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          >
                            {formData.applyingForClass && !CLASS_OPTIONS.includes(formData.applyingForClass) && (
                              <option value={formData.applyingForClass}>{formData.applyingForClass}</option>
                            )}
                            {CLASS_OPTIONS.map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Academic Year
                          </label>
                          <select
                            value={formData.academicYear || (selectedEnquiry ? "2026-2027" : "2027-2028")}
                            onChange={(e) => setFormData(prev => ({ ...prev, academicYear: e.target.value }))}
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-orange-600 dark:text-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer"
                          >
                            {academicYears.map(yr => (
                              <option key={yr} value={yr}>
                                {yr === "2027-2028"
                                  ? "2027-2028 (Default)"
                                  : yr === "2026-2027"
                                    ? "2026-2027"
                                    : `${yr} (Advance)`}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Date of Birth
                          </label>
                          <input
                            type="text"
                            value={formData.dateOfBirth || ""}
                            onChange={(e) => setFormData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Gender
                          </label>
                          <div className="flex items-center gap-4 mt-2">
                            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                              <input
                                type="radio"
                                name="child1_gender"
                                value="Male"
                                checked={formData.gender === "Male"}
                                onChange={() => setFormData(prev => ({ ...prev, gender: "Male" }))}
                                className="text-orange-600 focus:ring-orange-500"
                              />
                              <span>Male</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                              <input
                                type="radio"
                                name="child1_gender"
                                value="Female"
                                checked={formData.gender === "Female"}
                                onChange={() => setFormData(prev => ({ ...prev, gender: "Female" }))}
                                className="text-orange-600 focus:ring-orange-500"
                              />
                              <span>Female</span>
                            </label>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Previous School &amp; Board <span className="text-red-500 font-black">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.previousSchool}
                            onChange={(e) => setFormData(prev => ({ ...prev, previousSchool: e.target.value }))}
                            placeholder="Previous school name & board"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Previous Class
                          </label>
                          <input
                            type="text"
                            value={formData.previousClass || ""}
                            onChange={(e) => setFormData(prev => ({ ...prev, previousClass: e.target.value }))}
                            placeholder="Class completed"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Academic Performance
                          </label>
                          <input
                            type="text"
                            value={formData.academicPerformance || ""}
                            onChange={(e) => setFormData(prev => ({ ...prev, academicPerformance: e.target.value }))}
                            placeholder="e.g. Grade A, Above Average"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Interests / Talents
                          </label>
                          <input
                            type="text"
                            value={formData.studentInterests || ""}
                            onChange={(e) => setFormData(prev => ({ ...prev, studentInterests: e.target.value }))}
                            placeholder="e.g. Sports, Art, Chess, Music"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Strengths
                          </label>
                          <input
                            type="text"
                            value={formData.strengths || ""}
                            onChange={(e) => setFormData(prev => ({ ...prev, strengths: e.target.value }))}
                            placeholder="e.g. Good communication, creative"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Areas Needing Support
                          </label>
                          <input
                            type="text"
                            value={formData.areasNeedingSupport || ""}
                            onChange={(e) => setFormData(prev => ({ ...prev, areasNeedingSupport: e.target.value }))}
                            placeholder="e.g. Handwriting, Math basics"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>
                      </div>

                      {/* Admission Status for Child 1 */}
                      <div className="pt-2 border-t border-orange-200 dark:border-orange-800/40">
                        <label className="block text-xs font-bold text-orange-800 dark:text-orange-300 mb-1.5">
                          Child 1 Admission Status:
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {FORM_STATUS_OPTIONS.map(status => {
                            const isSelected =
                              formData.admissionStatus === status ||
                              (status === "Follow-up Required" && formData.admissionStatus === "Interested") ||
                              (status === "Open Enquiry" && (formData.admissionStatus === "Application Taken" || !formData.admissionStatus));
                            const conf = STATUS_CONFIG[status];
                            return (
                              <button
                                type="button"
                                key={`c1-${status}`}
                                onClick={() => {
                                  let newFollowUp = formData.followUpDate;
                                  if (status === "Admission Confirmed" || status === "Not Interested" || status === "Admission Cancelled" || status === "Open Enquiry") {
                                    newFollowUp = "";
                                  } else if (status === "Follow-up Required" && !newFollowUp) {
                                    newFollowUp = getFutureDateDMY(7);
                                  }
                                  setFormData(prev => ({ ...prev, admissionStatus: status, followUpDate: newFollowUp }));
                                  if (applyFollowUpToSibling) {
                                    setSiblingFormData(prev => prev ? ({ ...prev, admissionStatus: status, followUpDate: newFollowUp }) : null);
                                  }
                                }}
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold text-center cursor-pointer transition-all ${
                                  isSelected 
                                    ? `${conf.bg} ${conf.text} ${conf.border} ring-2 ring-orange-500 shadow-sm` 
                                    : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50"
                                }`}
                              >
                                {conf.label}
                              </button>
                            );
                          })}
                        </div>

                        {(formData.admissionStatus === "Follow-up Required" || formData.admissionStatus === "Admission Confirmed" || formData.admissionStatus === "Interested") && (
                          <div className={`mt-2.5 grid grid-cols-1 ${formData.admissionStatus === "Admission Confirmed" ? "sm:grid-cols-2" : ""} gap-2 p-2.5 bg-[#FFF6EC] dark:bg-slate-800/80 border border-[#F3C89B] dark:border-orange-800/50 rounded-xl`}>
                            <div>
                              <label className="block text-[10px] font-black text-[#4A1C07] dark:text-orange-200 uppercase mb-1">
                                Remarks (Counsellor)
                              </label>
                              <input
                                type="text"
                                value={formData.followUpRemarks || ""}
                                onChange={(e) => setFormData(prev => ({ ...prev, followUpRemarks: e.target.value }))}
                                placeholder={formData.admissionStatus === "Admission Confirmed" ? "Confirmation / fee remarks..." : "Follow-up remarks..."}
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-lg text-[11px] font-semibold text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                              />
                            </div>
                            {formData.admissionStatus === "Admission Confirmed" && (
                              <div>
                                <label className="block text-[10px] font-black text-[#4A1C07] dark:text-orange-200 uppercase mb-1">
                                  Amount Paid (₹ Numbers) <span className="text-[#991B1B]">*</span>
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-[#9A3412] dark:text-orange-400">₹</span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={formData.amountPaid ? String(formData.amountPaid) : ""}
                                    onChange={(e) => {
                                      const digits = e.target.value.replace(/[^0-9]/g, "");
                                      setFormData(prev => ({ ...prev, amountPaid: digits ? Number(digits) : undefined }));
                                    }}
                                    placeholder="0"
                                    className="w-full pl-6 pr-2.5 py-1.5 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-lg text-[11px] font-mono font-black text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* COLUMN 2: CHILD 2 (SIBLING STUDENT) */}
                    <div className="p-5 rounded-2xl border-2 border-purple-400 bg-purple-50/20 dark:bg-purple-950/10 space-y-4 shadow-sm">
                      <div className="flex items-center justify-between border-b border-purple-200 dark:border-purple-800/40 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center font-black text-sm shadow">
                            👧
                          </span>
                          <div>
                            <h4 className="text-xs font-black uppercase text-purple-700 dark:text-purple-400 tracking-wide">
                              CHILD 2 (SIBLING STUDENT)
                            </h4>
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[200px]">
                              {siblingFormData.studentName || "Enter Name Below"}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 uppercase font-bold block">Enquiry No</span>
                          <span className="font-mono font-black text-xs text-purple-600 dark:text-purple-400 bg-purple-100 dark:bg-purple-950/60 px-2 py-0.5 rounded border border-purple-300 dark:border-purple-700">
                            {siblingFormData.enquiryNo}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Student Full Name <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={siblingFormData.studentName}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, studentName: e.target.value }) : null)}
                            placeholder="Child 2 Full Name"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Applying for Class <span className="text-red-500">*</span>
                          </label>
                          <select
                            value={siblingFormData.applyingForClass}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, applyingForClass: e.target.value }) : null)}
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          >
                            {siblingFormData.applyingForClass && !CLASS_OPTIONS.includes(siblingFormData.applyingForClass) && (
                              <option value={siblingFormData.applyingForClass}>{siblingFormData.applyingForClass}</option>
                            )}
                            {CLASS_OPTIONS.map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Academic Year
                          </label>
                          <select
                            value={siblingFormData.academicYear || (selectedEnquiry ? "2026-2027" : "2027-2028")}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, academicYear: e.target.value }) : null)}
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-purple-600 dark:text-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                          >
                            {academicYears.map(yr => (
                              <option key={yr} value={yr}>
                                {yr === "2027-2028"
                                  ? "2027-2028 (Default)"
                                  : yr === "2026-2027"
                                    ? "2026-2027"
                                    : `${yr} (Advance)`}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Date of Birth
                          </label>
                          <input
                            type="text"
                            value={siblingFormData.dateOfBirth || ""}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, dateOfBirth: e.target.value }) : null)}
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Gender
                          </label>
                          <div className="flex items-center gap-4 mt-2">
                            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                              <input
                                type="radio"
                                name="child2_gender"
                                value="Male"
                                checked={siblingFormData.gender === "Male"}
                                onChange={() => setSiblingFormData(prev => prev ? ({ ...prev, gender: "Male" }) : null)}
                                className="text-purple-600 focus:ring-purple-500"
                              />
                              <span>Male</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                              <input
                                type="radio"
                                name="child2_gender"
                                value="Female"
                                checked={siblingFormData.gender === "Female"}
                                onChange={() => setSiblingFormData(prev => prev ? ({ ...prev, gender: "Female" }) : null)}
                                className="text-purple-600 focus:ring-purple-500"
                              />
                              <span>Female</span>
                            </label>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                              Previous School &amp; Board <span className="text-red-500 font-black">*</span>
                            </label>
                            {formData.previousSchool && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSiblingFormData(prev => prev ? ({ ...prev, previousSchool: formData.previousSchool }) : null);
                                }}
                                className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline font-bold"
                              >
                                📋 Same as Child 1
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            required
                            value={siblingFormData.previousSchool || ""}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, previousSchool: e.target.value }) : null)}
                            placeholder="Previous school name & board"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Previous Class
                          </label>
                          <input
                            type="text"
                            value={siblingFormData.previousClass || ""}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, previousClass: e.target.value }) : null)}
                            placeholder="Class completed"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Academic Performance
                          </label>
                          <input
                            type="text"
                            value={siblingFormData.academicPerformance || ""}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, academicPerformance: e.target.value }) : null)}
                            placeholder="e.g. Grade A, Above Average"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Interests / Talents
                          </label>
                          <input
                            type="text"
                            value={siblingFormData.studentInterests || ""}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, studentInterests: e.target.value }) : null)}
                            placeholder="e.g. Sports, Art, Chess, Music"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Strengths
                          </label>
                          <input
                            type="text"
                            value={siblingFormData.strengths || ""}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, strengths: e.target.value }) : null)}
                            placeholder="e.g. Good communication, creative"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Areas Needing Support
                          </label>
                          <input
                            type="text"
                            value={siblingFormData.areasNeedingSupport || ""}
                            onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, areasNeedingSupport: e.target.value }) : null)}
                            placeholder="e.g. Handwriting, Math basics"
                            className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>
                      </div>

                      {/* Admission Status for Child 2 */}
                      <div className="pt-2 border-t border-purple-200 dark:border-purple-800/40">
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-xs font-bold text-purple-800 dark:text-purple-300">
                            Child 2 Admission Status:
                          </label>
                          {formData.admissionStatus && (
                            <button
                              type="button"
                              onClick={() => {
                                setSiblingFormData(prev => prev ? ({ ...prev, admissionStatus: formData.admissionStatus, followUpDate: formData.followUpDate }) : null);
                              }}
                              className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline font-bold"
                            >
                              📋 Same as Child 1 ({formData.admissionStatus})
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {FORM_STATUS_OPTIONS.map(status => {
                            const isSelected =
                              siblingFormData.admissionStatus === status ||
                              (status === "Follow-up Required" && siblingFormData.admissionStatus === "Interested") ||
                              (status === "Open Enquiry" && (siblingFormData.admissionStatus === "Application Taken" || !siblingFormData.admissionStatus));
                            const conf = STATUS_CONFIG[status];
                            return (
                              <button
                                type="button"
                                key={`c2-${status}`}
                                onClick={() => {
                                  let newFollowUp = siblingFormData.followUpDate;
                                  if (status === "Admission Confirmed" || status === "Not Interested" || status === "Admission Cancelled" || status === "Open Enquiry") {
                                    newFollowUp = "";
                                  } else if (status === "Follow-up Required" && !newFollowUp) {
                                    newFollowUp = formData.followUpDate || getFutureDateDMY(7);
                                  }
                                  setSiblingFormData(prev => prev ? ({ ...prev, admissionStatus: status, followUpDate: newFollowUp }) : null);
                                }}
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold text-center cursor-pointer transition-all ${
                                  isSelected 
                                    ? `${conf.bg} ${conf.text} ${conf.border} ring-2 ring-purple-500 shadow-sm` 
                                    : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50"
                                }`}
                              >
                                {conf.label}
                              </button>
                            );
                          })}
                        </div>

                        {(siblingFormData.admissionStatus === "Follow-up Required" || siblingFormData.admissionStatus === "Admission Confirmed" || siblingFormData.admissionStatus === "Interested") && (
                          <div className={`mt-2.5 grid grid-cols-1 ${siblingFormData.admissionStatus === "Admission Confirmed" ? "sm:grid-cols-2" : ""} gap-2 p-2.5 bg-[#FFF6EC] dark:bg-slate-800/80 border border-[#F3C89B] dark:border-purple-800/50 rounded-xl`}>
                            <div>
                              <label className="block text-[10px] font-black text-[#4A1C07] dark:text-purple-200 uppercase mb-1">
                                Remarks (Child 2)
                              </label>
                              <input
                                type="text"
                                value={siblingFormData.followUpRemarks || ""}
                                onChange={(e) => setSiblingFormData(prev => prev ? ({ ...prev, followUpRemarks: e.target.value }) : null)}
                                placeholder={siblingFormData.admissionStatus === "Admission Confirmed" ? "Confirmation / fee remarks..." : "Follow-up remarks..."}
                                className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-lg text-[11px] font-semibold text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                              />
                            </div>
                            {siblingFormData.admissionStatus === "Admission Confirmed" && (
                              <div>
                                <label className="block text-[10px] font-black text-[#4A1C07] dark:text-purple-200 uppercase mb-1">
                                  Amount Paid (₹ Numbers) <span className="text-[#991B1B]">*</span>
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-purple-700 dark:text-purple-400">₹</span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={siblingFormData.amountPaid ? String(siblingFormData.amountPaid) : ""}
                                    onChange={(e) => {
                                      const digits = e.target.value.replace(/[^0-9]/g, "");
                                      setSiblingFormData(prev => prev ? ({ ...prev, amountPaid: digits ? Number(digits) : undefined }) : null);
                                    }}
                                    placeholder="0"
                                    className="w-full pl-6 pr-2.5 py-1.5 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-lg text-[11px] font-mono font-black text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. COUNSELLING & INTERACTION NOTES */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">3</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      COUNSELLING &amp; INTERACTION NOTES
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Points discussed with parents:
                      </label>
                      <textarea
                        rows={3}
                        value={formData.pointsDiscussed}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, pointsDiscussed: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, pointsDiscussed: val }) : null);
                        }}
                        placeholder="Enter key topics, syllabus explanations, fee details, transport queries, campus visit impressions..."
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Counsellor observations / additional remarks:
                      </label>
                      <textarea
                        rows={3}
                        value={formData.counsellorObservations}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, counsellorObservations: val }));
                          setSiblingFormData(prev => prev ? ({ ...prev, counsellorObservations: val }) : null);
                        }}
                        placeholder="Counsellor's internal feedback regarding parent readiness, sibling admission considerations..."
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                  </div>

                  {/* Transport */}
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Transport Facility Required for Siblings?
                    </span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium">
                        <input
                          type="radio"
                          name="sibling_transport"
                          checked={formData.transportRequired === true}
                          onChange={() => {
                            setFormData(prev => ({ ...prev, transportRequired: true }));
                            setSiblingFormData(prev => prev ? ({ ...prev, transportRequired: true }) : null);
                          }}
                          className="text-orange-600 focus:ring-orange-500"
                        />
                        <span>Yes, Transport Needed</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium">
                        <input
                          type="radio"
                          name="sibling_transport"
                          checked={formData.transportRequired === false}
                          onChange={() => {
                            setFormData(prev => ({ ...prev, transportRequired: false }));
                            setSiblingFormData(prev => prev ? ({ ...prev, transportRequired: false }) : null);
                          }}
                          className="text-orange-600 focus:ring-orange-500"
                        />
                        <span>No (Own Transport)</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* 4. INFORMATION EXPLAINED */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">4</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      INFORMATION EXPLAINED (Check all that apply)
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {[
                      { key: "explainedSchoolFacilities", label: "School Facilities" },
                      { key: "explainedAcademicProgramme", label: "Academic Programme" },
                      { key: "explainedFeeStructure", label: "Fee Structure (Sibling Concession)" },
                      { key: "explainedTransportDetails", label: "Transport Details" },
                      { key: "explainedSchoolRules", label: "School Rules / Policies" },
                      { key: "explainedActivitiesSports", label: "Activities / Sports" },
                    ].map(({ key, label }) => {
                      const isChecked = (formData as any)[key] === true;
                      return (
                        <label
                          key={key}
                          onClick={() => {
                            const nextVal = !isChecked;
                            setFormData(prev => ({ ...prev, [key]: nextVal }));
                            setSiblingFormData(prev => prev ? ({ ...prev, [key]: nextVal }) : null);
                          }}
                          className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                            isChecked 
                              ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400 text-emerald-800 dark:text-emerald-300 font-bold" 
                              : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="rounded text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>{label}: Explained</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* 5. FOLLOW-UP DATE & CONSENT */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">5</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      FOLLOW-UP DATE &amp; CONSENT
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                    <div className={formData.admissionStatus === "Follow-up Required" || siblingFormData.admissionStatus === "Follow-up Required" ? "p-3 bg-orange-50/80 dark:bg-orange-950/20 border-2 border-orange-400 dark:border-orange-600/60 rounded-2xl shadow-sm" : ""}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <Calendar size={14} className="text-orange-500" />
                          <span>Follow-up Date</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-purple-600 text-white font-black uppercase">
                            Siblings
                          </span>
                        </label>
                        {formData.followUpDate && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormData(prev => ({ ...prev, followUpDate: "" }));
                              setSiblingFormData(prev => prev ? ({ ...prev, followUpDate: "" }) : null);
                            }}
                            className="text-[10px] text-slate-400 hover:text-red-500 font-bold cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {/* Quick Date Presets */}
                      <div className="flex flex-wrap items-center gap-1.5 mb-2">
                        <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">⚡ Quick:</span>
                        {[
                          { label: "Tomorrow (+1D)", days: 1 },
                          { label: "In 3 Days (+3D)", days: 3 },
                          { label: "In 1 Week (+7D)", days: 7 },
                          { label: "In 2 Weeks (+14D)", days: 14 }
                        ].map(preset => {
                          const targetDate = getFutureDateDMY(preset.days);
                          const isSelected = formData.followUpDate === targetDate;
                          return (
                            <button
                              type="button"
                              key={preset.days}
                              onClick={() => {
                                setFormData(prev => ({ ...prev, followUpDate: targetDate, admissionStatus: "Follow-up Required" }));
                                if (applyFollowUpToSibling) {
                                  setSiblingFormData(prev => prev ? ({ ...prev, followUpDate: targetDate, admissionStatus: "Follow-up Required" }) : null);
                                }
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer border active:scale-95 ${
                                isSelected
                                  ? "bg-orange-600 text-white border-orange-600 shadow-sm ring-1 ring-orange-400/40"
                                  : "bg-white dark:bg-slate-800 hover:bg-orange-100 dark:hover:bg-orange-950/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Text Box + Native Calendar Date Picker */}
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={formData.followUpDate}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData(prev => ({ ...prev, followUpDate: val }));
                              if (applyFollowUpToSibling) {
                                setSiblingFormData(prev => prev ? ({ ...prev, followUpDate: val }) : null);
                              }
                            }}
                            placeholder="DD-MM-YYYY"
                            className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>

                        <div className="relative shrink-0" title="Open Calendar Picker">
                          <input
                            type="date"
                            value={dmyToYmd(formData.followUpDate)}
                            onChange={(e) => {
                              const selectedDMY = ymdToDmy(e.target.value);
                              setFormData(prev => ({ ...prev, followUpDate: selectedDMY, admissionStatus: "Follow-up Required" }));
                              if (applyFollowUpToSibling) {
                                setSiblingFormData(prev => prev ? ({ ...prev, followUpDate: selectedDMY, admissionStatus: "Follow-up Required" }) : null);
                              }
                            }}
                            className="w-9 h-8 p-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-1.5 mt-2 cursor-pointer text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={applyFollowUpToSibling}
                          onChange={(e) => setApplyFollowUpToSibling(e.target.checked)}
                          className="rounded text-purple-600 focus:ring-purple-500"
                        />
                        <span>Sync follow-up date for both Child 1 &amp; Child 2</span>
                      </label>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Counsellor Name &amp; ID
                      </label>
                      {userRole === "Counsellor" && activeCounsellor ? (
                        <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-black text-orange-600 dark:text-orange-400 flex items-center justify-between">
                          <span>{activeCounsellor.name}</span>
                          <span className="font-mono text-[10px] bg-orange-100 dark:bg-orange-950 px-2 py-0.5 rounded">
                            {activeCounsellor.id}
                          </span>
                        </div>
                      ) : (
                        <select
                          value={formData.counsellorId || (localAccounts[0]?.id || "COUNSELLOR-01")}
                          onChange={(e) => {
                            const sel = localAccounts.find(c => c.id === e.target.value);
                            if (sel) {
                              setFormData(prev => ({
                                ...prev,
                                counsellorId: sel.id,
                                counsellorName: sel.name
                              }));
                              setSiblingFormData(prev => prev ? ({
                                ...prev,
                                counsellorId: sel.id,
                                counsellorName: sel.name
                              }) : null);
                            }
                          }}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        >
                          {localAccounts.map((c, idx) => (
                            <option key={`counsellor-sel-sib-${c.id}-${c.username}-${idx}`} value={c.id}>
                              {c.id}: {c.name} ({c.roleTitle})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Parent Signature / Consent</label>
                      <label className="flex items-center gap-2 mt-2 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={formData.parentSignatureRecorded}
                          onChange={(e) => {
                            const val = e.target.checked;
                            setFormData(prev => ({ ...prev, parentSignatureRecorded: val }));
                            setSiblingFormData(prev => prev ? ({ ...prev, parentSignatureRecorded: val }) : null);
                          }}
                          className="rounded text-orange-600 focus:ring-orange-500"
                        />
                        <span>Recorded / In-Person Signature Received</span>
                      </label>
                    </div>
                  </div>

                  {/* Office remarks */}
                  <div className="mt-4 p-4 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-xl">
                    <span className="text-[10px] font-black text-amber-800 dark:text-amber-400 tracking-wider uppercase">
                      FOR SCHOOL OFFICE USE ONLY (SIBLING ADMISSIONS)
                    </span>
                    <input
                      type="text"
                      value={formData.officeRemarks || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData(prev => ({ ...prev, officeRemarks: val }));
                        setSiblingFormData(prev => prev ? ({ ...prev, officeRemarks: val }) : null);
                      }}
                      placeholder="Sibling discount applied / 2 Application Kits issued / Fee quotation given / Notes..."
                      className="w-full mt-1.5 px-3.5 py-2 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* ============================================================== */
              /* 👤 STANDARD SINGLE STUDENT ADMISSION FORM                       */
              /* ============================================================== */
              <div className="space-y-8">
                {/* SECTION 1: STUDENT & PARENT DETAILS */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b-2 border-orange-500 pb-1.5 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">1</span>
                      <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                        STUDENT &amp; PARENT DETAILS
                      </h3>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Date</label>
                      <input
                        type="text"
                        value={formData.date}
                        onChange={(e) => setFormData(prev => ({ ...prev, date: e.target.value }))}
                        placeholder="DD-MM-YYYY"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Enquiry No.
                      </label>
                      <input
                        type="text"
                        value={formData.enquiryNo}
                        onChange={(e) => setFormData(prev => ({ ...prev, enquiryNo: e.target.value, id: e.target.value }))}
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-orange-600 dark:text-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Student Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={formData.studentName}
                        onChange={(e) => setFormData(prev => ({ ...prev, studentName: e.target.value }))}
                        placeholder="Enter Student Full Name"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Applying for Class <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={formData.applyingForClass}
                        onChange={(e) => setFormData(prev => ({ ...prev, applyingForClass: e.target.value }))}
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      >
                        {formData.applyingForClass && !CLASS_OPTIONS.includes(formData.applyingForClass) && (
                          <option value={formData.applyingForClass}>{formData.applyingForClass}</option>
                        )}
                        {CLASS_OPTIONS.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Academic Year <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={formData.academicYear || (selectedEnquiry ? "2026-2027" : "2027-2028")}
                        onChange={(e) => setFormData(prev => ({ ...prev, academicYear: e.target.value }))}
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-orange-600 dark:text-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer"
                      >
                        {academicYears.map(yr => (
                          <option key={yr} value={yr}>
                            {yr === "2027-2028"
                              ? "2027-2028 (Default Academic Year)"
                              : yr === "2026-2027"
                                ? "2026-2027"
                                : `${yr} (Future Advance)`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Date of Birth
                      </label>
                      <input
                        type="text"
                        value={formData.dateOfBirth || ""}
                        onChange={(e) => setFormData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
                        placeholder="DD-MM-YYYY"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Gender
                      </label>
                      <div className="flex items-center gap-6 mt-2">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="radio"
                            name="single_student_gender"
                            value="Male"
                            checked={formData.gender === "Male"}
                            onChange={() => setFormData(prev => ({ ...prev, gender: "Male" }))}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>Male</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="radio"
                            name="single_student_gender"
                            value="Female"
                            checked={formData.gender === "Female"}
                            onChange={() => setFormData(prev => ({ ...prev, gender: "Female" }))}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>Female</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Father's Name <span className="text-red-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.fatherName}
                        onChange={(e) => setFormData(prev => ({ ...prev, fatherName: e.target.value }))}
                        placeholder="Father Name"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Mother's Name <span className="text-red-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.motherName}
                        onChange={(e) => setFormData(prev => ({ ...prev, motherName: e.target.value }))}
                        placeholder="Mother Name"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Contact No. <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="tel"
                        value={formData.contactNo}
                        onChange={(e) => setFormData(prev => ({ ...prev, contactNo: e.target.value }))}
                        placeholder="Primary Calling Number"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        required
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">WhatsApp No.</label>
                        <button
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, whatsappNo: prev.contactNo }))}
                          className="text-[10px] text-orange-600 dark:text-orange-400 hover:underline font-semibold"
                        >
                          Same as Contact
                        </button>
                      </div>
                      <input
                        type="tel"
                        value={formData.whatsappNo}
                        onChange={(e) => setFormData(prev => ({ ...prev, whatsappNo: e.target.value }))}
                        placeholder="WhatsApp Number"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Previous School &amp; Board <span className="text-red-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.previousSchool}
                        onChange={(e) => setFormData(prev => ({ ...prev, previousSchool: e.target.value }))}
                        placeholder="Name of previous school & board"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Previous Class
                      </label>
                      <input
                        type="text"
                        value={formData.previousClass || ""}
                        onChange={(e) => setFormData(prev => ({ ...prev, previousClass: e.target.value }))}
                        placeholder="Class completed"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Residential Address <span className="text-red-500 font-black">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.residentialAddress || ""}
                        onChange={(e) => setFormData(prev => ({ ...prev, residentialAddress: e.target.value }))}
                        placeholder="House / Flat No., Area / Locality, Landmark"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500 font-medium transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: PARENT ENQUIRY */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">2</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      PARENT ENQUIRY
                    </h3>
                  </div>

                  <div className="space-y-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      How did you hear about our school?
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                      {SOURCES.map(source => {
                        const checked = (formData.heardAboutSchool || []).includes(source);
                        return (
                          <label 
                            key={source} 
                            onClick={() => handleSourceToggle(source)}
                            className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                              checked 
                                ? "bg-orange-50 dark:bg-orange-950/40 border-orange-400 text-orange-800 dark:text-orange-300 font-bold" 
                                : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              className="rounded text-orange-600 focus:ring-orange-500"
                            />
                            <span className="truncate">{source}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                    <div className="md:col-span-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Reason for choosing our school</label>
                      <textarea
                        rows={2}
                        value={formData.reasonForChoosing}
                        onChange={(e) => setFormData({ ...formData, reasonForChoosing: e.target.value })}
                        placeholder="e.g. Reputation, Curriculum, Proximity, Referrals..."
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Preferred Contact</label>
                      <div className="flex items-center gap-6 mt-2">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="radio"
                            name="preferredContact_single"
                            value="Call"
                            checked={formData.preferredContact === "Call"}
                            onChange={() => setFormData({ ...formData, preferredContact: "Call" })}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>Call</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                          <input
                            type="radio"
                            name="preferredContact_single"
                            value="WhatsApp"
                            checked={formData.preferredContact === "WhatsApp"}
                            onChange={() => setFormData({ ...formData, preferredContact: "WhatsApp" })}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>WhatsApp</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Best time to contact</label>
                      <input
                        type="text"
                        value={formData.bestTimeToContact}
                        onChange={(e) => setFormData({ ...formData, bestTimeToContact: e.target.value })}
                        placeholder="e.g. 10:00 AM - 12:00 PM or Evenings"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 3: STUDENT INFORMATION & PARENT EXPECTATIONS */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">3</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      STUDENT INFORMATION &amp; PARENT EXPECTATIONS
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Academic Performance</label>
                      <input
                        type="text"
                        value={formData.academicPerformance}
                        onChange={(e) => setFormData({ ...formData, academicPerformance: e.target.value })}
                        placeholder="e.g. Above average, Grade A, requires help in Math"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Student Interests / Talents</label>
                      <input
                        type="text"
                        value={formData.studentInterests}
                        onChange={(e) => setFormData({ ...formData, studentInterests: e.target.value })}
                        placeholder="e.g. Sports, Music, Art, Coding, Chess"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Strengths</label>
                      <input
                        type="text"
                        value={formData.strengths}
                        onChange={(e) => setFormData({ ...formData, strengths: e.target.value })}
                        placeholder="e.g. Good communication, creative thinking"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Areas needing support</label>
                      <input
                        type="text"
                        value={formData.areasNeedingSupport}
                        onChange={(e) => setFormData({ ...formData, areasNeedingSupport: e.target.value })}
                        placeholder="e.g. Handwriting, Second Language, Concentration"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                  </div>

                  {/* Requirement checkboxes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Transport Required?</span>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium">
                          <input
                            type="radio"
                            name="single_transport"
                            checked={formData.transportRequired === true}
                            onChange={() => setFormData({ ...formData, transportRequired: true })}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>Yes</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium">
                          <input
                            type="radio"
                            name="single_transport"
                            checked={formData.transportRequired === false}
                            onChange={() => setFormData({ ...formData, transportRequired: false })}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>No</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Special Support Required?</span>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium">
                          <input
                            type="radio"
                            name="single_special_support"
                            checked={formData.specialLearningSupport === true}
                            onChange={() => setFormData({ ...formData, specialLearningSupport: true })}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>Yes</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium">
                          <input
                            type="radio"
                            name="single_special_support"
                            checked={formData.specialLearningSupport === false}
                            onChange={() => setFormData({ ...formData, specialLearningSupport: false })}
                            className="text-orange-600 focus:ring-orange-500"
                          />
                          <span>No</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {formData.specialLearningSupport && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Special Learning / Support Details
                      </label>
                      <input
                        type="text"
                        value={formData.specialLearningDetails}
                        onChange={(e) => setFormData({ ...formData, specialLearningDetails: e.target.value })}
                        placeholder="Specify special educational or medical assistance needed"
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                  )}
                </div>

                {/* SECTION 4: COUNSELLING / INTERACTION NOTES */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">4</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      COUNSELLING / INTERACTION NOTES
                    </h3>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Points discussed with parents:
                      </label>
                      <textarea
                        rows={3}
                        value={formData.pointsDiscussed}
                        onChange={(e) => setFormData({ ...formData, pointsDiscussed: e.target.value })}
                        placeholder="Enter key topics, syllabus explanations, fee details, transport queries, campus visit impressions..."
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Counsellor observations / additional remarks:
                      </label>
                      <textarea
                        rows={2}
                        value={formData.counsellorObservations}
                        onChange={(e) => setFormData({ ...formData, counsellorObservations: e.target.value })}
                        placeholder="Counsellor's internal feedback regarding parent readiness, child confidence, recommended class level..."
                        className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 5: INFORMATION EXPLAINED */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">5</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      INFORMATION EXPLAINED (Check all that apply)
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {[
                      { key: "explainedSchoolFacilities", label: "School Facilities" },
                      { key: "explainedAcademicProgramme", label: "Academic Programme" },
                      { key: "explainedFeeStructure", label: "Fee Structure" },
                      { key: "explainedTransportDetails", label: "Transport Details" },
                      { key: "explainedSchoolRules", label: "School Rules / Policies" },
                      { key: "explainedActivitiesSports", label: "Activities / Sports" },
                    ].map(({ key, label }) => {
                      const isChecked = (formData as any)[key] === true;
                      return (
                        <label
                          key={key}
                          onClick={() => setFormData({ ...formData, [key]: !isChecked })}
                          className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                            isChecked 
                              ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400 text-emerald-800 dark:text-emerald-300 font-bold" 
                              : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="rounded text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>{label}: Explained</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* SECTION 6: ADMISSION STATUS & FOLLOW-UP */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                    <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">6</span>
                    <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                      ADMISSION STATUS &amp; FOLLOW-UP
                    </h3>
                  </div>

                  <div className="space-y-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">Admission Status</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      {FORM_STATUS_OPTIONS.map(status => {
                        const isSelected =
                          formData.admissionStatus === status ||
                          (status === "Follow-up Required" && formData.admissionStatus === "Interested") ||
                          (status === "Open Enquiry" && (formData.admissionStatus === "Application Taken" || !formData.admissionStatus));
                        const conf = STATUS_CONFIG[status] || STATUS_CONFIG["Open Enquiry"];
                        return (
                          <button
                            type="button"
                            key={status}
                            onClick={() => {
                              let newFollowUp = formData.followUpDate;
                              if (status === "Admission Confirmed" || status === "Not Interested" || status === "Admission Cancelled" || status === "Open Enquiry") {
                                newFollowUp = "";
                              } else if (status === "Follow-up Required" && !newFollowUp) {
                                newFollowUp = getFutureDateDMY(7);
                              }
                              setFormData({ ...formData, admissionStatus: status, followUpDate: newFollowUp });
                            }}
                            className={`px-3 py-2.5 rounded-xl border text-xs font-bold text-center cursor-pointer transition-all ${
                              isSelected 
                                ? `${conf.bg} ${conf.text} ${conf.border} ring-2 ring-orange-500` 
                                : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100"
                            }`}
                          >
                            {conf.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Entrance Test Marks & Feedback (Shown when Entrance Test Required or test results already recorded) */}
                  {(formData.admissionStatus === "Entrance Test Required" || formData.entranceTestMarks || formData.entranceTestResult || formData.entranceTestFeedback) && (
                    <div className="p-4 rounded-2xl border-2 border-purple-300 dark:border-purple-700/70 bg-purple-50/70 dark:bg-purple-950/20 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black uppercase tracking-wider text-purple-800 dark:text-purple-300 flex items-center gap-1.5">
                          <GraduationCap size={15} />
                          <span>Entrance Test Assessment (Marks &amp; Feedback)</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-200 text-[10px] font-bold">
                          Visible in Management &amp; Counsellor Registers
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                            Test Date
                          </label>
                          <input
                            type="date"
                            value={dmyToYmd(formData.entranceTestDate)}
                            onChange={(e) => setFormData({ ...formData, entranceTestDate: ymdToDmy(e.target.value) })}
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                            Test Result
                          </label>
                          <select
                            value={formData.entranceTestResult || "Pending"}
                            onChange={(e) => setFormData({ ...formData, entranceTestResult: e.target.value as EntranceTestResult })}
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Qualified / Passed">Qualified / Passed</option>
                            <option value="Needs Support">Needs Support</option>
                            <option value="Not Qualified">Not Qualified</option>
                            <option value="Absent">Absent</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                            Marks / Score
                          </label>
                          <input
                            type="text"
                            value={formData.entranceTestMarks || ""}
                            onChange={(e) => setFormData({ ...formData, entranceTestMarks: e.target.value })}
                            placeholder="e.g. 42/50 or 85%"
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                          Evaluator / Teacher Feedback
                        </label>
                        <textarea
                          rows={2}
                          value={formData.entranceTestFeedback || ""}
                          onChange={(e) => setFormData({ ...formData, entranceTestFeedback: e.target.value })}
                          placeholder="e.g. Strong in Maths & reasoning; ready for Grade 6..."
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Counsellor Remarks (Always) + Fee Payment Entry (Only when Admission Confirmed) */}
                  <div className={`p-4 rounded-2xl border-2 transition-all ${
                    formData.admissionStatus === "Admission Confirmed"
                      ? "bg-[#FFF6EC] dark:bg-orange-950/30 border-[#C2410C] dark:border-orange-600 shadow-sm"
                      : "bg-[#FFF8F0] dark:bg-slate-800/60 border-[#F3C89B] dark:border-slate-700"
                  }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-black uppercase tracking-wider text-[#7F1D1D] dark:text-orange-300">
                        {formData.admissionStatus === "Admission Confirmed"
                          ? "Admission Confirmation Remarks & Fee Payment Entry"
                          : "Follow-up Remarks"}
                      </span>
                      {formData.admissionStatus === "Admission Confirmed" ? (
                        <span className="px-2.5 py-0.5 rounded-md bg-[#C2410C] text-white text-[10px] font-black uppercase">
                          Amount Paid Required (&gt; ₹0) to Confirm
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-[#FFE6CC] dark:bg-slate-700 text-[#7F1D1D] dark:text-orange-200 text-[10px] font-bold">
                          Counsellor Notes / Remarks
                        </span>
                      )}
                    </div>

                    <div className={`grid grid-cols-1 ${formData.admissionStatus === "Admission Confirmed" ? "md:grid-cols-2" : ""} gap-3.5`}>
                      <div>
                        <label className="block text-xs font-extrabold text-[#1C0D06] dark:text-slate-200 mb-1.5">
                          {formData.admissionStatus === "Admission Confirmed" ? "1. Counsellor Remarks" : "Counsellor Remarks"}
                        </label>
                        <input
                          type="text"
                          value={formData.followUpRemarks || ""}
                          onChange={(e) => setFormData({ ...formData, followUpRemarks: e.target.value })}
                          placeholder={
                            formData.admissionStatus === "Admission Confirmed"
                              ? "e.g. Parent visited Accounts & paid registration / Term-1 fee..."
                              : "e.g. Parent asked for callback / campus tour / fee details..."
                          }
                          className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-xl text-xs font-semibold text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                        />
                      </div>

                      {formData.admissionStatus === "Admission Confirmed" && (
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="block text-xs font-extrabold text-[#1C0D06] dark:text-slate-200">
                              2. Amount Paid (₹ Only Numbers) <span className="text-[#991B1B] ml-1">*</span>
                            </label>
                            {formData.amountPaid && formData.amountPaid > 0 ? (
                              <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                                ₹{formData.amountPaid.toLocaleString("en-IN")}
                              </span>
                            ) : null}
                          </div>
                          <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-black text-[#9A3412] dark:text-orange-400">
                              ₹
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={formData.amountPaid && formData.amountPaid > 0 ? String(formData.amountPaid) : ""}
                              onChange={(e) => {
                                const digitsOnly = e.target.value.replace(/[^0-9]/g, "");
                                setFormData({
                                  ...formData,
                                  amountPaid: digitsOnly ? Number(digitsOnly) : undefined
                                });
                              }}
                              placeholder="Enter numeric amount e.g. 25000"
                              className="w-full pl-8 pr-3.5 py-2.5 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-xl text-xs font-mono font-black text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                    {formData.admissionStatus === "Admission Confirmed" || formData.admissionStatus === "Not Interested" || formData.admissionStatus === "Admission Cancelled" ? (
                      <div className={`p-3.5 rounded-2xl border flex flex-col justify-center ${
                        formData.admissionStatus === "Admission Confirmed"
                          ? "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/60"
                          : formData.admissionStatus === "Admission Cancelled"
                            ? "bg-rose-50/80 dark:bg-rose-950/30 border-rose-300 dark:border-rose-700/60"
                            : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700"
                      }`}>
                        <div className="flex items-center gap-2">
                          <CheckCircle2 size={15} className={formData.admissionStatus === "Admission Confirmed" ? "text-emerald-600 dark:text-emerald-400 shrink-0" : formData.admissionStatus === "Admission Cancelled" ? "text-rose-600 dark:text-rose-400 shrink-0" : "text-slate-500 shrink-0"} />
                          <span className={`text-xs font-black ${formData.admissionStatus === "Admission Confirmed" ? "text-emerald-800 dark:text-emerald-300" : formData.admissionStatus === "Admission Cancelled" ? "text-rose-800 dark:text-rose-300" : "text-slate-700 dark:text-slate-300"}`}>
                            Follow-up Not Required
                          </span>
                        </div>
                        <p className={`text-[11px] font-medium mt-1 ${formData.admissionStatus === "Admission Confirmed" ? "text-emerald-700 dark:text-emerald-400" : formData.admissionStatus === "Admission Cancelled" ? "text-rose-700 dark:text-rose-400" : "text-slate-500 dark:text-slate-400"}`}>
                          {formData.admissionStatus === "Admission Confirmed"
                            ? "Admission Confirmed — follow-up date & call reminders automatically closed."
                            : formData.admissionStatus === "Admission Cancelled"
                              ? "Admission Cancelled — counted under cancelled admissions."
                              : "Marked Not Interested — follow-up schedule closed."}
                        </p>
                      </div>
                    ) : (
                      <div className={formData.admissionStatus === "Follow-up Required" ? "p-3 bg-orange-50/80 dark:bg-orange-950/20 border-2 border-orange-400 dark:border-orange-600/60 rounded-2xl shadow-sm" : ""}>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                            <Calendar size={14} className="text-orange-500" />
                            <span>Follow-up Date</span>
                            {formData.admissionStatus === "Follow-up Required" && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-orange-600 text-white font-black uppercase">
                                Alert Enabled
                              </span>
                            )}
                          </label>
                          {formData.followUpDate && (
                            <button
                              type="button"
                              onClick={() => setFormData({ ...formData, followUpDate: "" })}
                              className="text-[10px] text-slate-400 hover:text-red-500 font-bold cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>

                        {/* Quick Date Presets */}
                        <div className="flex flex-wrap items-center gap-1.5 mb-2">
                          <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">⚡ Quick:</span>
                          {[
                            { label: "Tomorrow (+1D)", days: 1 },
                            { label: "In 3 Days (+3D)", days: 3 },
                            { label: "In 1 Week (+7D)", days: 7 },
                            { label: "In 2 Weeks (+14D)", days: 14 }
                          ].map(preset => {
                            const targetDate = getFutureDateDMY(preset.days);
                            const isSelected = formData.followUpDate === targetDate;
                            return (
                              <button
                                type="button"
                                key={preset.days}
                                onClick={() => {
                                  setFormData({ ...formData, followUpDate: targetDate, admissionStatus: "Follow-up Required" });
                                }}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer border active:scale-95 ${
                                  isSelected
                                    ? "bg-orange-600 text-white border-orange-600 shadow-sm ring-1 ring-orange-400/40"
                                    : "bg-white dark:bg-slate-800 hover:bg-orange-100 dark:hover:bg-orange-950/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                                }`}
                                title={`Set follow-up date to ${targetDate}`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Dual Input: Text Box + Native Calendar Date Picker */}
                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <input
                              type="text"
                              value={formData.followUpDate}
                              onChange={(e) => setFormData({ ...formData, followUpDate: e.target.value })}
                              placeholder="DD-MM-YYYY"
                              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                            />
                          </div>

                          <div className="relative shrink-0" title="Open Calendar Picker">
                            <input
                              type="date"
                              value={dmyToYmd(formData.followUpDate)}
                              onChange={(e) => {
                                const selectedDMY = ymdToDmy(e.target.value);
                                setFormData({ ...formData, followUpDate: selectedDMY, admissionStatus: "Follow-up Required" });
                              }}
                              className="w-9 h-8 p-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500"
                            />
                          </div>
                        </div>

                        {formData.admissionStatus === "Follow-up Required" ? (
                          <p className="text-[10px] text-orange-700 dark:text-orange-300 mt-1.5 font-medium flex items-center gap-1">
                            <span>🔔</span>
                            <span>Will automatically pop up in your morning <strong>Follow-up Calls Alert</strong> on this date.</span>
                          </p>
                        ) : formData.admissionStatus === "Open Enquiry" ? (
                          <p className="text-[10px] text-sky-700 dark:text-sky-300 mt-1.5 font-medium">
                            Kept in <strong>Open Leads</strong> with no auto follow-up. Pick a date only if callback is required.
                          </p>
                        ) : null}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Counsellor Name &amp; ID
                      </label>
                      {userRole === "Counsellor" && activeCounsellor ? (
                        <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-black text-orange-600 dark:text-orange-400 flex items-center justify-between">
                          <span>{activeCounsellor.name}</span>
                          <span className="font-mono text-[10px] bg-orange-100 dark:bg-orange-950 px-2 py-0.5 rounded">
                            {activeCounsellor.id}
                          </span>
                        </div>
                      ) : (
                        <select
                          value={formData.counsellorId || (localAccounts[0]?.id || "COUNSELLOR-01")}
                          onChange={(e) => {
                            const sel = localAccounts.find(c => c.id === e.target.value);
                            if (sel) {
                              setFormData({
                                ...formData,
                                counsellorId: sel.id,
                                counsellorName: sel.name
                              });
                            }
                          }}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        >
                          {localAccounts.map((c, idx) => (
                            <option key={`counsellor-sel-single-${c.id}-${c.username}-${idx}`} value={c.id}>
                              {c.id}: {c.name} ({c.roleTitle})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Parent Signature / Consent</label>
                      <label className="flex items-center gap-2 mt-2 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={formData.parentSignatureRecorded}
                          onChange={(e) => setFormData({ ...formData, parentSignatureRecorded: e.target.checked })}
                          className="rounded text-orange-600 focus:ring-orange-500"
                        />
                        <span>Recorded / In-Person Signature Received</span>
                      </label>
                    </div>
                  </div>

                  {/* Office Use Only */}
                  <div className="mt-4 p-4 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-xl">
                    <span className="text-[10px] font-black text-amber-800 dark:text-amber-400 tracking-wider uppercase">
                      FOR SCHOOL OFFICE USE ONLY
                    </span>
                    <input
                      type="text"
                      value={formData.officeRemarks || ""}
                      onChange={(e) => setFormData({ ...formData, officeRemarks: e.target.value })}
                      placeholder="Application Kit issued / Fee quotation given / Verification notes / Special remarks..."
                      className="w-full mt-1.5 px-3.5 py-2 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* SECTION 7: LIVE MEETING VOICE RECORDING (FOR MANAGEMENT QUALITY AUDIT) */}
            <div id="section-7-audio-recorder" className="space-y-4 pt-2">
              <div className="flex items-center gap-2 border-b-2 border-orange-500 pb-1.5">
                <span className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center font-bold text-xs">7</span>
                <h3 className="text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider flex items-center gap-2">
                  <span>PARENT COUNSELLING MEETING AUDIO RECORDING</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFF0DB] dark:bg-orange-950 text-[#800020] dark:text-orange-300 border border-[#F3C89B] dark:border-orange-800 text-[10px] font-bold">
                    Management Quality Review
                  </span>
                </h3>
              </div>

              <AudioMeetingRecorder
                key={`recorder-${formData.id || formData.enquiryNo || 'new'}`}
                enquiryId={formData.id}
                enquiryNo={formData.enquiryNo}
                studentName={formData.studentName}
                applyingForClass={formData.applyingForClass}
                fatherName={formData.fatherName}
                motherName={formData.motherName}
                contactNo={formData.contactNo}
                admissionStatus={formData.admissionStatus}
                followUpDate={formData.followUpDate}
                counsellorId={formData.counsellorId || (activeCounsellor?.id || "COUNSELLOR-01")}
                counsellorName={formData.counsellorName || (activeCounsellor?.name || "Admissions Counsellor")}
                existingAudio={formData.audioRecording}
                onRecordingStateChange={handleRecordingStateChange}
                onSaveAudio={(audioRec) => {
                  const latestForm = formDataRef.current;
                  const latestSib = siblingFormDataRef.current;
                  const safeDur = sanitizeAudioDuration(audioRec.durationSeconds, 0);
                  const prevAudio: any = latestForm.audioRecording;
                  const sameRecording = Boolean(
                    prevAudio &&
                    ((audioRec.fileName && prevAudio.fileName && audioRec.fileName.toLowerCase() === prevAudio.fileName.toLowerCase()) ||
                      (audioRec.storageKey && prevAudio.storageKey && audioRec.storageKey.toLowerCase() === prevAudio.storageKey.toLowerCase()) ||
                      (audioRec.id && prevAudio.id && audioRec.id.toLowerCase() === prevAudio.id.toLowerCase()))
                  );
                  const normalizedAudioRec: CounsellingAudioRecord = {
                    ...audioRec,
                    ...(sameRecording && prevAudio?.cloudR2Synced && !(audioRec as any).cloudR2Synced ? { cloudR2Synced: true } : {}),
                    ...(sameRecording && prevAudio?.audioUrl && !(audioRec as any).audioUrl ? { audioUrl: prevAudio.audioUrl } : {}),
                    ...(sameRecording && prevAudio?.driveFileUrl && !audioRec.driveFileUrl ? { driveFileUrl: prevAudio.driveFileUrl } : {}),
                    ...(sameRecording && prevAudio?.driveFileId && !audioRec.driveFileId ? { driveFileId: prevAudio.driveFileId } : {}),
                    ...(sameRecording && prevAudio?.driveSyncedAt && !audioRec.driveSyncedAt ? { driveSyncedAt: prevAudio.driveSyncedAt } : {}),
                    durationSeconds: safeDur,
                    ...(safeDur > 0 && (!audioRec.durationFormatted || audioRec.durationFormatted === "00:00")
                      ? { durationFormatted: formatAudioDuration(safeDur) }
                      : {})
                  };

                  const pickCleanNotes = (existingPoints?: string) => {
                    if (existingPoints && existingPoints.trim() && !isRawTranscriptBoilerplate(existingPoints)) {
                      return existingPoints;
                    }
                    if (normalizedAudioRec.conversationLanguageNotes && normalizedAudioRec.conversationLanguageNotes.trim() && !isRawTranscriptBoilerplate(normalizedAudioRec.conversationLanguageNotes)) {
                      return normalizedAudioRec.conversationLanguageNotes.trim();
                    }
                    const turns = parseDialogueTurnsFromSummary(normalizedAudioRec.meetingTextSummary || "");
                    if (turns.length > 0) {
                      return turns
                        .slice(0, 8)
                        .map(t => `[${t.timeStr}] ${t.speaker}: ${t.text}`)
                        .join("\n");
                    }
                    return "";
                  };

                  const finalCounsellor = activeCounsellor || localAccounts.find(c => c.id === latestForm.counsellorId) || localAccounts[0];
                  const assignedCounsellorId = userRole === "Counsellor" && activeCounsellor ? activeCounsellor.id : (latestForm.counsellorId || finalCounsellor.id);
                  const assignedCounsellorName = userRole === "Counsellor" && activeCounsellor ? activeCounsellor.name : (latestForm.counsellorName || finalCounsellor.name);

                  const cleanNotesForPrimary = pickCleanNotes(latestForm.pointsDiscussed);
                  const updated: CounsellingEnquiry = {
                    ...latestForm,
                    counsellorId: assignedCounsellorId,
                    counsellorName: assignedCounsellorName,
                    audioRecording: normalizedAudioRec,
                    conversationLanguageNotes: normalizedAudioRec.conversationLanguageNotes || latestForm.conversationLanguageNotes,
                    pointsDiscussed: cleanNotesForPrimary
                  };

                  formDataRef.current = updated;
                  setFormData(updated);
                  onSaveEnquiry(updated);

                  if (isJointSiblingMode && latestSib) {
                    const cleanNotesForSib = pickCleanNotes(latestSib.pointsDiscussed);
                    const sibUpdated: CounsellingEnquiry = {
                      ...latestSib,
                      audioRecording: {
                        ...normalizedAudioRec,
                        id: `${normalizedAudioRec.id}-SIB`,
                        enquiryNo: latestSib.enquiryNo || "",
                        studentName: latestSib.studentName || "Sibling",
                        isJointSiblingSession: true,
                        jointSiblingNames: `${latestForm.studentName} & ${latestSib.studentName}`
                      },
                      conversationLanguageNotes: normalizedAudioRec.conversationLanguageNotes || latestSib.conversationLanguageNotes,
                      pointsDiscussed: cleanNotesForSib
                    };
                    siblingFormDataRef.current = sibUpdated;
                    setSiblingFormData(sibUpdated);
                    onSaveEnquiry(sibUpdated);
                  }
                }}
                onRemoveAudio={() => {
                  setFormData(prev => ({
                    ...prev,
                    audioRecording: undefined
                  }));
                  if (isJointSiblingMode) {
                    setSiblingFormData(prev => prev ? ({ ...prev, audioRecording: undefined }) : null);
                  }
                }}
                onUpdateNotes={(newNotes) => {
                  setFormData(prev => ({
                    ...prev,
                    pointsDiscussed: prev.pointsDiscussed && prev.pointsDiscussed.trim() && !isRawTranscriptBoilerplate(prev.pointsDiscussed)
                      ? prev.pointsDiscussed
                      : newNotes,
                    conversationLanguageNotes: newNotes,
                    officeRemarks: prev.officeRemarks
                      ? prev.officeRemarks.includes(newNotes)
                        ? prev.officeRemarks
                        : `${prev.officeRemarks}\n\n${newNotes}`
                      : newNotes
                  }));
                  if (isJointSiblingMode) {
                    setSiblingFormData(prev => prev ? ({
                      ...prev,
                      pointsDiscussed: prev.pointsDiscussed && prev.pointsDiscussed.trim() && !isRawTranscriptBoilerplate(prev.pointsDiscussed)
                        ? prev.pointsDiscussed
                        : newNotes,
                      conversationLanguageNotes: newNotes,
                      officeRemarks: prev.officeRemarks
                        ? prev.officeRemarks.includes(newNotes)
                          ? prev.officeRemarks
                          : `${prev.officeRemarks}\n\n${newNotes}`
                        : newNotes
                    }) : null);
                  }
                }}
                onRequestSaveAdmission={() => {
                  handleSave({ preventDefault: () => {} } as React.FormEvent);
                }}
              />
            </div>
          </div>

          {/* Form Actions Footer */}
          <div className="p-6 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 space-y-3">
            {(recorderLiveState.isRecording || recorderLiveState.isProcessing) && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping shrink-0" />
                  <div className="text-red-900 dark:text-red-200 font-bold">
                    {recorderLiveState.isRecording
                      ? "Live Audio Recording is still running — Save button is locked until you click 'Stop Recording' in Section 7 so the full audio saves safely."
                      : "Audio file is attaching & uploading to Cloud Vault — Save will unlock in a moment."}
                  </div>
                </div>
                {recorderLiveState.isRecording && (
                  <button
                    type="button"
                    onClick={scrollToStopRecording}
                    className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-black shadow-sm transition-all cursor-pointer shrink-0"
                  >
                    🎙️ Go to Stop Recording ↑
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                {isJointSiblingMode && (
                  <button
                    type="button"
                    onClick={handleDisableSiblingMode}
                    className="px-4 py-2.5 bg-purple-100 hover:bg-purple-200 dark:bg-purple-950/80 dark:hover:bg-purple-900 text-purple-900 dark:text-purple-200 border border-purple-300 dark:border-purple-700 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
                  >
                    <span className="text-purple-600 dark:text-purple-400 font-extrabold">✕</span>
                    <span>Switch to Single Student</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCancelForm}
                  disabled={recorderLiveState.isRecording || recorderLiveState.isProcessing}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    recorderLiveState.isRecording || recorderLiveState.isProcessing
                      ? "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-60"
                      : "bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 text-slate-700 dark:text-slate-200 cursor-pointer"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recorderLiveState.isRecording || recorderLiveState.isProcessing}
                  title={
                    recorderLiveState.isRecording
                      ? "Click 'Stop Recording' in Section 7 first to unlock Save"
                      : recorderLiveState.isProcessing
                        ? "Wait for audio upload to complete"
                        : "Save Counselling Enquiry"
                  }
                  className={`px-6 py-2.5 text-white rounded-xl text-xs font-black shadow-lg transition-all ${
                    recorderLiveState.isRecording || recorderLiveState.isProcessing
                      ? "bg-slate-400 dark:bg-slate-700 cursor-not-allowed opacity-70 shadow-none"
                      : "bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 hover:shadow-xl cursor-pointer"
                  }`}
                >
                  {recorderLiveState.isRecording
                    ? "🔒 Stop Recording to Unlock Save"
                    : recorderLiveState.isProcessing
                      ? "⏳ Uploading Audio..."
                      : (isJointSiblingMode && siblingFormData
                        ? `💾 Save Both Sibling Records (${formData.studentName || "Child 1"} & ${siblingFormData.studentName || "Child 2"})`
                        : "💾 Save Counselling Enquiry")}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* VIEW: PRINT PREVIEW (PHYSICAL SLIP EXACT LAYOUT) */}
      {activeView === "print" && selectedEnquiry && (
        <div className="space-y-4">
          <div className="flex items-center justify-between no-print bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveView("list")}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                ← Back to List
              </button>
              <span className="text-xs font-semibold text-slate-500">
                Print preview for {selectedEnquiry.enquiryNo} ({selectedEnquiry.studentName})
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => editEnquiry(selectedEnquiry)}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Edit3 size={14} /> Edit
              </button>
              <button
                onClick={handlePrintAdmissionForm}
                className="px-5 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-2"
                title="Print official physical admission sheet"
              >
                <Printer size={15} /> Print Physical Sheet
              </button>
            </div>
          </div>

          {/* Printable Document Box */}
          <div id="printable-counselling-form" className="bg-white text-black p-8 rounded-xl shadow-lg border border-slate-300 max-w-4xl mx-auto font-sans leading-relaxed text-xs">
            {/* Header */}
            <div className="text-center border-b-2 border-black pb-4 mb-4">
              <h2 className="text-base font-black tracking-widest uppercase">
                BIRLA OPENMINDS INTERNATIONAL SCHOOL
              </h2>
              <h1 className="text-lg font-black uppercase tracking-tight mt-1 underline">
                NEW ADMISSION – PARENT COUNSELLING FORM
              </h1>
            </div>

            {/* Section 1 */}
            <div className="border border-black mb-3">
              <div className="bg-slate-200 font-black px-2 py-1 uppercase border-b border-black text-[11px]">
                1. STUDENT & PARENT DETAILS
              </div>
              <div className="p-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div><span className="font-bold">Date:</span> {selectedEnquiry.date}</div>
                <div><span className="font-bold">Enquiry No.:</span> {selectedEnquiry.enquiryNo}</div>
                <div><span className="font-bold">Student Name:</span> {selectedEnquiry.studentName}</div>
                <div><span className="font-bold">Applying for Class:</span> {selectedEnquiry.applyingForClass}</div>
                <div><span className="font-bold">Date of Birth:</span> {selectedEnquiry.dateOfBirth || "—"}</div>
                <div><span className="font-bold">Gender:</span> [ {selectedEnquiry.gender === "Male" ? "✓" : " "} ] Male  [ {selectedEnquiry.gender === "Female" ? "✓" : " "} ] Female</div>
                <div><span className="font-bold">Father's Name:</span> {selectedEnquiry.fatherName || "—"}</div>
                <div><span className="font-bold">Mother's Name:</span> {selectedEnquiry.motherName || "—"}</div>
                <div><span className="font-bold">Contact No.:</span> {selectedEnquiry.contactNo}</div>
                <div><span className="font-bold">WhatsApp No.:</span> {selectedEnquiry.whatsappNo || "—"}</div>
                <div><span className="font-bold">Previous School:</span> {selectedEnquiry.previousSchool || "—"}</div>
                <div><span className="font-bold">Previous Class:</span> {selectedEnquiry.previousClass || "—"}</div>
                <div className="col-span-2"><span className="font-bold">Residential Address:</span> {selectedEnquiry.residentialAddress || "—"}</div>
              </div>
            </div>

            {/* Section 2 */}
            <div className="border border-black mb-3">
              <div className="bg-slate-200 font-black px-2 py-1 uppercase border-b border-black text-[11px]">
                2. PARENT ENQUIRY
              </div>
              <div className="p-2 space-y-1.5">
                <div>
                  <span className="font-bold">How did you hear about our school?</span>
                  <div className="flex gap-4 flex-wrap mt-1">
                    {SOURCES.map(s => (
                      <span key={s}>
                        [ {(selectedEnquiry.heardAboutSchool || []).includes(s) ? "✓" : " "} ] {s}
                      </span>
                    ))}
                  </div>
                </div>
                <div><span className="font-bold">Reason for choosing our school:</span> {selectedEnquiry.reasonForChoosing || "—"}</div>
                <div className="grid grid-cols-2">
                  <div><span className="font-bold">Preferred Contact:</span> [ {selectedEnquiry.preferredContact === "Call" ? "✓" : " "} ] Call  [ {selectedEnquiry.preferredContact === "WhatsApp" ? "✓" : " "} ] WhatsApp</div>
                  <div><span className="font-bold">Best time to contact:</span> {selectedEnquiry.bestTimeToContact || "—"}</div>
                </div>
              </div>
            </div>

            {/* Section 3 */}
            <div className="border border-black mb-3">
              <div className="bg-slate-200 font-black px-2 py-1 uppercase border-b border-black text-[11px]">
                3. STUDENT INFORMATION & PARENT EXPECTATIONS
              </div>
              <div className="p-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div><span className="font-bold">Academic Performance:</span> {selectedEnquiry.academicPerformance || "—"}</div>
                <div><span className="font-bold">Student Interests/Talents:</span> {selectedEnquiry.studentInterests || "—"}</div>
                <div><span className="font-bold">Strengths:</span> {selectedEnquiry.strengths || "—"}</div>
                <div><span className="font-bold">Areas needing support:</span> {selectedEnquiry.areasNeedingSupport || "—"}</div>
                <div><span className="font-bold">Transport Required:</span> [ {selectedEnquiry.transportRequired === true ? "✓" : " "} ] Yes  [ {selectedEnquiry.transportRequired === false ? "✓" : " "} ] No</div>
                <div>
                  <span className="font-bold">Special Learning/Support Requirement:</span> [ {selectedEnquiry.specialLearningSupport === true ? "✓" : " "} ] Yes  [ {selectedEnquiry.specialLearningSupport === false ? "✓" : " "} ] No
                  {selectedEnquiry.specialLearningSupport && ` (Details: ${selectedEnquiry.specialLearningDetails || "—"})`}
                </div>
              </div>
            </div>

            {/* Section 4: INFORMATION EXPLAINED (Counselling Notes Omitted as requested) */}
            <div className="border border-black mb-3">
              <div className="bg-slate-200 font-black px-2 py-1 uppercase border-b border-black text-[11px]">
                4. INFORMATION EXPLAINED
              </div>
              <div className="p-2 grid grid-cols-2 gap-2">
                <div>School Facilities: [ {selectedEnquiry.explainedSchoolFacilities ? "✓" : " "} ] Explained</div>
                <div>Academic Programme: [ {selectedEnquiry.explainedAcademicProgramme ? "✓" : " "} ] Explained</div>
                <div>Fee Structure: [ {selectedEnquiry.explainedFeeStructure ? "✓" : " "} ] Explained</div>
                <div>Transport Details: [ {selectedEnquiry.explainedTransportDetails ? "✓" : " "} ] Explained</div>
                <div>School Rules/Policies: [ {selectedEnquiry.explainedSchoolRules ? "✓" : " "} ] Explained</div>
                <div>Activities / Sports: [ {selectedEnquiry.explainedActivitiesSports ? "✓" : " "} ] Explained</div>
              </div>
            </div>

            {/* Section 5: ADMISSION STATUS & SIGNATURES */}
            <div className="border border-black mb-3">
              <div className="bg-slate-200 font-black px-2 py-1 uppercase border-b border-black text-[11px]">
                5. ADMISSION STATUS & SIGNATURES
              </div>
              <div className="p-2 space-y-2">
                <div className="flex gap-4 flex-wrap">
                  {[
                    "Open Enquiry",
                    "Follow-up Required",
                    "Application Taken",
                    "Entrance Test Required",
                    "Admission Confirmed",
                    "Not Interested",
                    "Admission Cancelled"
                  ].map(status => (
                    <span key={status}>
                      [ {(selectedEnquiry.admissionStatus === status || (status === "Follow-up Required" && selectedEnquiry.admissionStatus === "Interested") || (status === "Open Enquiry" && !selectedEnquiry.admissionStatus)) ? "✓" : " "} ] {status}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div><span className="font-bold">Follow-up Date:</span> {selectedEnquiry.followUpDate || "—"}</div>
                  <div>
                    <span className="font-bold">Counsellor:</span> {selectedEnquiry.counsellorName || "—"}
                    {selectedEnquiry.counsellorId && ` (${selectedEnquiry.counsellorId})`}
                  </div>
                </div>

                <div className="pt-4 border-t border-dashed border-slate-400 flex items-center justify-between text-[11px]">
                  <div>
                    <span className="font-bold">Parent Signature:</span> __________________________
                    {selectedEnquiry.parentSignatureRecorded && (
                      <span className="ml-2 font-mono text-[10px] text-emerald-800">[Verified by Counsellor]</span>
                    )}
                  </div>
                  <div>
                    <span className="font-bold">Counsellor Signature:</span> __________________________
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW: EXECUTIVE MANAGEMENT AUDIO REVIEW DESK */}
      {activeView === "audio-desk" && (
        <ManagementAudioDesk
          enquiries={userRole === "Counsellor" ? counsellorScopeEnquiries : safeEnquiries}
          onUpdateEnquiry={onSaveEnquiry}
          userRole={userRole}
          userEmail={userEmail}
          initialCounsellorFilter={userRole === "Counsellor" && activeCounsellor ? activeCounsellor.name : "ALL"}
          counsellorAccounts={localAccounts}
          onBackToHome={() => {
            setActiveView("list");
            setSelectedEnquiry(null);
            setInspectingEnquiry(null);
            setSelectedMetricCard(null);
          }}
        />
      )}

      {/* MODAL: CREATE / EDIT COUNSELLOR ACCOUNT (ADMIN TOOL) */}
      {isAccountModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-100 dark:bg-orange-950 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                  <UserPlus size={18} />
                </div>
                <div>
                  <h3 className="font-black text-base text-slate-900 dark:text-white">
                    {accountModalMode === "create" ? "Create New Counsellor Account" : "Edit Counsellor Account"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Assign login credentials & desk permissions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveAccountSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Counsellor ID
                  </label>
                  <input
                    type="text"
                    disabled
                    value={accountFormData.id}
                    className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-500 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={accountFormData.status}
                    onChange={(e) => setAccountFormData({ ...accountFormData, status: e.target.value as "active" | "inactive" })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="active">Active (Can Log in)</option>
                    <option value="inactive">Inactive (Login Blocked)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name (Counsellor Name) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. P. Sunitha, K. Rajesh"
                  value={accountFormData.name}
                  onChange={(e) => setAccountFormData({ ...accountFormData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              {/* Login Credentials Sub-panel */}
              <div className="p-3.5 bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-800/40 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-orange-900 dark:text-orange-200 flex items-center gap-1.5">
                    <Key size={13} /> Login Credentials for Staff
                  </span>
                  <button
                    type="button"
                    onClick={generateRandomPassword}
                    className="text-[10px] font-bold text-orange-700 dark:text-orange-300 hover:underline cursor-pointer"
                  >
                    ⚡ Auto-Generate Pass
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Username (User ID) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. sunitha, counsellor1"
                      value={accountFormData.username}
                      onChange={(e) => setAccountFormData({ ...accountFormData, username: e.target.value.toLowerCase().replace(/\s+/g, "") })}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                    <p className="text-[9px] text-slate-400 mt-0.5">Used to log in to Counsellor portal</p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Password / Key *
                    </label>
                    <div className="relative">
                      <input
                        type={showPasswordInModal ? "text" : "password"}
                        required
                        placeholder="Password for counsellor"
                        value={accountFormData.password}
                        onChange={(e) => setAccountFormData({ ...accountFormData, password: e.target.value })}
                        className="w-full pl-3 pr-8 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswordInModal(!showPasswordInModal)}
                        className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPasswordInModal ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                    </div>
                    <p className="text-[9px] text-slate-400 mt-0.5">Share this password with the counsellor</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Designation / Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Primary Wing Counsellor"
                    value={accountFormData.roleTitle}
                    onChange={(e) => setAccountFormData({ ...accountFormData, roleTitle: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Assigned Grades / Wings
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Grades 1-5 / Pre-Primary"
                    value={accountFormData.assignedGrades}
                    onChange={(e) => setAccountFormData({ ...accountFormData, assignedGrades: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone / WhatsApp
                  </label>
                  <input
                    type="text"
                    placeholder="+91 98765 00000"
                    value={accountFormData.phone}
                    onChange={(e) => setAccountFormData({ ...accountFormData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Official Email
                  </label>
                  <input
                    type="email"
                    placeholder="counsellor@birlainstitute.edu.in"
                    value={accountFormData.email}
                    onChange={(e) => setAccountFormData({ ...accountFormData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              {/* Theme Color Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Profile Badge Color
                </label>
                <div className="flex items-center gap-2">
                  {["#EA580C", "#2563EB", "#059669", "#7C3AED", "#DB2777", "#0284C7", "#D97706", "#E11D48"].map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setAccountFormData({ ...accountFormData, color: c })}
                      className={`w-6 h-6 rounded-full cursor-pointer transition-all ${
                        accountFormData.color === c ? "ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110" : "opacity-80 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {/* Modal Actions */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAccountModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer"
                >
                  {accountModalMode === "create" ? "✓ Create Counsellor Account" : "✓ Update Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: FULL ENQUIRY DETAILS INSPECTION */}
      {inspectingEnquiry && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150 my-8">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-[10px] font-bold text-orange-600 dark:text-orange-400 tracking-wider uppercase">
                  PARENT COUNSELLING ENQUIRY RECORD
                </span>
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
                  <span>{inspectingEnquiry.studentName}</span>
                  <span className="text-xs font-bold text-slate-500 font-mono">({inspectingEnquiry.enquiryNo || inspectingEnquiry.id})</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectingEnquiry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Grid Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* Student Details */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-xl space-y-1.5 border border-slate-100 dark:border-slate-800">
                <div className="font-bold text-slate-700 dark:text-slate-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                  <GraduationCap size={13} className="text-orange-600" /> Student Info
                </div>
                <div className="text-slate-600 dark:text-slate-300 space-y-1">
                  <p><strong className="text-slate-800 dark:text-slate-100">Applying Class:</strong> {inspectingEnquiry.applyingForClass}</p>
                  <p><strong className="text-slate-800 dark:text-slate-100">Gender & DOB:</strong> {inspectingEnquiry.gender} • {inspectingEnquiry.dateOfBirth}</p>
                  <p><strong className="text-slate-800 dark:text-slate-100">Previous School:</strong> {inspectingEnquiry.previousSchool || "N/A"} ({inspectingEnquiry.previousClass || "N/A"})</p>
                </div>
              </div>

              {/* Parent & Contact */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-xl space-y-1.5 border border-slate-100 dark:border-slate-800">
                <div className="font-bold text-slate-700 dark:text-slate-300 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                  <Users size={13} className="text-blue-600" /> Parent Details
                </div>
                <div className="text-slate-600 dark:text-slate-300 space-y-1">
                  <p><strong className="text-slate-800 dark:text-slate-100">Father:</strong> {inspectingEnquiry.fatherName || "N/A"}</p>
                  <p><strong className="text-slate-800 dark:text-slate-100">Mother:</strong> {inspectingEnquiry.motherName || "N/A"}</p>
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-slate-800 dark:text-slate-100">📞 Primary Phone:</strong> 
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400 text-xs">
                        {inspectingEnquiry.contactNo || "N/A"}
                      </span>
                      {inspectingEnquiry.contactNo && (
                        <a
                          href={`tel:${inspectingEnquiry.contactNo}`}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 rounded-md hover:underline"
                        >
                          <Phone size={10} /> Call
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-slate-800 dark:text-slate-100">💬 WhatsApp No:</strong> 
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                        {inspectingEnquiry.whatsappNo || inspectingEnquiry.contactNo || "N/A"}
                      </span>
                      <a
                        href={`https://wa.me/91${(inspectingEnquiry.whatsappNo || inspectingEnquiry.contactNo || "").replace(/[^0-9]/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md hover:underline"
                      >
                        <MessageSquare size={10} /> Chat
                      </a>
                      {inspectingEnquiry.whatsappNo && inspectingEnquiry.whatsappNo !== inspectingEnquiry.contactNo && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold">
                          Alt WhatsApp
                        </span>
                      )}
                    </div>
                  </div>
                  <p><strong className="text-slate-800 dark:text-slate-100">Residential Address:</strong> {inspectingEnquiry.residentialAddress || "N/A"}</p>
                </div>
              </div>
            </div>

            {/* Status & Counsellor Notes */}
            <div className="p-3.5 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 rounded-xl space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] uppercase tracking-wider">
                  Status & Follow-up
                </span>
                <span className="px-2.5 py-0.5 bg-orange-100 dark:bg-orange-900/60 text-orange-800 dark:text-orange-200 rounded-full font-bold text-[11px]">
                  {inspectingEnquiry.admissionStatus}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                <strong>Follow-up Date:</strong> {inspectingEnquiry.followUpDate || "Not scheduled"}
              </p>
              {(inspectingEnquiry.admissionStatus === "Entrance Test Required" || inspectingEnquiry.entranceTestMarks || inspectingEnquiry.entranceTestResult || inspectingEnquiry.entranceTestFeedback) && (
                <div className="p-2.5 bg-purple-50/80 dark:bg-purple-950/30 rounded-xl border border-purple-200 dark:border-purple-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase text-purple-800 dark:text-purple-300 flex items-center gap-1">
                      <GraduationCap size={12} />
                      <span>Entrance Test Assessment</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openEntranceTestModal(inspectingEnquiry)}
                      className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-black cursor-pointer transition-all"
                    >
                      {(inspectingEnquiry.entranceTestMarks || inspectingEnquiry.entranceTestFeedback) ? "Edit Marks / Feedback" : "+ Update Marks / Feedback"}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block font-bold">Result</span>
                      <span className="font-black text-purple-900 dark:text-purple-200">{inspectingEnquiry.entranceTestResult || "Pending"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block font-bold">Marks / Score</span>
                      <span className="font-mono font-black text-slate-900 dark:text-white">{inspectingEnquiry.entranceTestMarks || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block font-bold">Test Date</span>
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-300">{inspectingEnquiry.entranceTestDate || "—"}</span>
                    </div>
                  </div>
                  {inspectingEnquiry.entranceTestFeedback && (
                    <p className="text-xs text-slate-700 dark:text-slate-200">
                      <strong>Feedback:</strong> {inspectingEnquiry.entranceTestFeedback}
                    </p>
                  )}
                </div>
              )}
              {(inspectingEnquiry.amountPaid && inspectingEnquiry.amountPaid > 0 || inspectingEnquiry.followUpRemarks) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 bg-white/90 dark:bg-slate-900/70 rounded-xl border border-[#F3C89B] dark:border-slate-700">
                  <div>
                    <span className="text-[10px] font-black uppercase text-[#7F1D1D] dark:text-orange-300 block">Counsellor Remarks</span>
                    <span className="text-xs font-semibold text-[#1C0D06] dark:text-slate-200">{inspectingEnquiry.followUpRemarks || "—"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase text-[#7F1D1D] dark:text-orange-300 block">Amount Paid (₹)</span>
                    <span className="text-xs font-mono font-black text-emerald-700 dark:text-emerald-400">
                      {inspectingEnquiry.amountPaid && inspectingEnquiry.amountPaid > 0 ? `₹${inspectingEnquiry.amountPaid.toLocaleString("en-IN")}` : "₹0"}
                    </span>
                  </div>
                </div>
              )}
              <p className="text-slate-600 dark:text-slate-300">
                <strong>Assigned Counsellor:</strong> {inspectingEnquiry.counsellorName} ({inspectingEnquiry.counsellorId})
              </p>
              {(inspectingEnquiry.pointsDiscussed || inspectingEnquiry.audioRecording?.conversationLanguageNotes || inspectingEnquiry.audioRecording?.meetingTextSummary) && (() => {
                const rawPoints = (inspectingEnquiry.pointsDiscussed || "").trim();
                const langNotes = (inspectingEnquiry.audioRecording?.conversationLanguageNotes || "").trim();
                const summaryRaw = (inspectingEnquiry.audioRecording?.meetingTextSummary || "").trim();
                const effectiveRaw = rawPoints || langNotes || summaryRaw;
                const isBoilerplate = isRawTranscriptBoilerplate(effectiveRaw);
                const parsedTurns = parseDialogueTurnsFromSummary(effectiveRaw || summaryRaw);
                const audioDurSec = sanitizeAudioDuration(inspectingEnquiry.audioRecording?.durationSeconds, 0);

                // Extract meaningful Key Discussion Notes if inside a boilerplate summary
                let extractedKeyNote = "";
                if (isBoilerplate) {
                  const keyMatch = effectiveRaw.match(/Key Discussion Notes\s*:\s*([^\n\r[]+)/i);
                  if (keyMatch && keyMatch[1]) {
                    const candidate = keyMatch[1].trim();
                    if (
                      candidate &&
                      !/^Verbatim meeting audio recorded and transcribed/i.test(candidate) &&
                      !/^General enquiry regarding admission process/i.test(candidate)
                    ) {
                      extractedKeyNote = candidate;
                    }
                  }
                } else if (effectiveRaw && parsedTurns.length === 0) {
                  // Clean normal text / structured notes
                  extractedKeyNote = effectiveRaw
                    .replace(/^[=\-]{4,}$/gm, "")
                    .replace(/\n{3,}/g, "\n\n")
                    .trim();
                }

                return (
                  <div className="pt-2.5 border-t border-amber-200/50 dark:border-amber-900/30 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-slate-800 dark:text-slate-100 text-[11px] uppercase tracking-wider">
                        Points Discussed & Meeting Notes
                      </strong>
                      {inspectingEnquiry.audioRecording && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold font-mono">
                          🎙️ {audioDurSec > 0 ? formatAudioDuration(audioDurSec) : "Audio Attached"}
                        </span>
                      )}
                    </div>

                    <div className="max-h-64 overflow-y-auto custom-scrollbar bg-white/80 dark:bg-slate-900/80 border border-amber-200/70 dark:border-slate-700 rounded-xl p-3 space-y-2.5">
                      {extractedKeyNote && (
                        <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words font-medium">
                          {extractedKeyNote}
                        </div>
                      )}

                      {parsedTurns.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            💬 Clean Spoken Conversation ({parsedTurns.length} {parsedTurns.length === 1 ? "turn" : "turns"})
                          </div>
                          {parsedTurns.map((turn, idx) => (
                            <div
                              key={turn.id || idx}
                              className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 text-xs flex items-start gap-2"
                            >
                              <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
                                [{turn.timeStr}]
                              </span>
                              <div className="min-w-0 flex-1 text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                                <strong className="text-slate-900 dark:text-white">{turn.speaker}:</strong>{" "}
                                <span>{turn.text}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {!extractedKeyNote && parsedTurns.length === 0 && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 py-1">
                          <Headphones size={14} className="text-indigo-500 shrink-0" />
                          <span>
                            {inspectingEnquiry.audioRecording
                              ? `Meeting audio recording attached${audioDurSec > 0 ? ` (${formatAudioDuration(audioDurSec)})` : ""}. Spoken transcript will populate automatically after voice/AI processing.`
                              : "No meeting discussion notes recorded yet."}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const item = inspectingEnquiry;
                    setInspectingEnquiry(null);
                    editEnquiry(item);
                  }}
                  className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Edit3 size={13} /> Edit Details
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const item = inspectingEnquiry;
                    setInspectingEnquiry(null);
                    viewPrintPreview(item);
                  }}
                  className="px-3.5 py-2 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Printer size={13} /> Print Slip
                </button>
              </div>

              <button
                type="button"
                onClick={() => setInspectingEnquiry(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DELETE ENQUIRY CONFIRMATION */}
      {enquiryToDelete && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-red-100 dark:bg-red-950/80 border border-red-200 dark:border-red-800 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Delete Enquiry Record?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Are you sure you want to permanently delete enquiry <strong className="text-slate-900 dark:text-slate-200">#{enquiryToDelete.enquiryNo}</strong> for <strong className="text-slate-900 dark:text-slate-200">{enquiryToDelete.studentName}</strong>?
                </p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/80 rounded-xl p-3 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Class Applying:</span>
                <span className="font-bold text-slate-800 dark:text-slate-200">{enquiryToDelete.applyingForClass || "N/A"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Parent Contact:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{enquiryToDelete.contactNo || enquiryToDelete.whatsappNo || "N/A"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-medium">Counsellor:</span>
                <span className="font-semibold text-orange-600 dark:text-orange-400">{enquiryToDelete.counsellorName || "Unassigned"}</span>
              </div>
              {enquiryToDelete.audioRecording && (() => {
                const delNo = (enquiryToDelete.enquiryNo || "").trim().toLowerCase();
                const delSibNo = (enquiryToDelete.siblingEnquiryNo || "").trim().toLowerCase();
                const delSrc = (enquiryToDelete.sourceParentEntryId || "").trim().toLowerCase();
                const delFile = (enquiryToDelete.audioRecording.fileName || "").trim().toLowerCase();
                const delKey = (enquiryToDelete.audioRecording.storageKey || enquiryToDelete.audioRecording.id || "").trim().toLowerCase();
                const hasSiblingSharingAudio = safeEnquiries.some((e) => {
                  if (!e || e.id === enquiryToDelete.id) return false;
                  const eNo = (e.enquiryNo || "").trim().toLowerCase();
                  const eSibNo = (e.siblingEnquiryNo || "").trim().toLowerCase();
                  const eSrc = (e.sourceParentEntryId || "").trim().toLowerCase();
                  const eFile = (e.audioRecording?.fileName || "").trim().toLowerCase();
                  const eKey = (e.audioRecording?.storageKey || e.audioRecording?.id || "").trim().toLowerCase();
                  return Boolean(
                    (delSibNo && eNo && delSibNo === eNo) ||
                    (eSibNo && delNo && eSibNo === delNo) ||
                    (delSrc && eSrc && delSrc === eSrc) ||
                    (delFile && eFile && delFile === eFile) ||
                    (delKey && eKey && delKey === eKey)
                  );
                });
                return (
                  <div className={`pt-1 border-t border-slate-200 dark:border-slate-700 flex items-center gap-1.5 font-medium text-[11px] ${
                    hasSiblingSharingAudio ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                  }`}>
                    <span>
                      {hasSiblingSharingAudio
                        ? "🎙️ Shared sibling meeting audio will be preserved safely on the remaining sibling record."
                        : "🎙️ Attached meeting audio recording will also be permanently cleared."}
                    </span>
                  </div>
                );
              })()}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEnquiryToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteEnquiry}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-black shadow-md shadow-red-600/20 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Yes, Delete Enquiry</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: BULK DELETE ENQUIRY CONFIRMATION */}
      {isBulkDeleteModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-red-100 dark:bg-red-950/80 border border-red-200 dark:border-red-800 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Delete {selectedEnquiryIds.length} Selected Records?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Are you sure you want to permanently delete all <strong className="text-slate-900 dark:text-slate-200">{selectedEnquiryIds.length} selected enquiry forms</strong>?
                </p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/80 rounded-xl p-3 border border-slate-200 dark:border-slate-700 max-h-40 overflow-y-auto custom-scrollbar space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-700 dark:text-slate-200 block mb-1">Items Selected for Permanent Deletion:</span>
              {filteredEnquiries
                .filter(e => selectedEnquiryIds.includes(e.id))
                .map((item, i) => (
                  <div key={`bulk-del-item-${item.id}`} className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-mono py-0.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                    <span className="truncate pr-2">#{i + 1} {item.enquiryNo} - {item.studentName}</span>
                    <span className="text-[10px] text-orange-600 dark:text-orange-400 shrink-0">{item.applyingForClass}</span>
                  </div>
                ))}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 italic">
              Note: Records will be removed permanently across Firestore and local storage.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsBulkDeleteModalOpen(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="px-5 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-black shadow-md shadow-red-600/20 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                <span>Yes, Delete {selectedEnquiryIds.length} Records</span>
              </button>
            </div>
          </div>
        </div>
      )}


      {/* MODAL: DELETE COUNSELLOR ACCOUNT CONFIRMATION */}
      {accountToDelete && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-red-100 dark:bg-red-950/80 border border-red-200 dark:border-red-800 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Delete Counsellor Account?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Are you sure you want to delete <strong className="text-slate-900 dark:text-slate-200">{accountToDelete.name}</strong> (<span className="font-mono font-bold text-orange-600 dark:text-orange-400">@{accountToDelete.username}</span>)? They will no longer be able to log in to the Counsellor portal.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAccountToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAccount}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-black shadow-md shadow-red-600/20 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Yes, Delete Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {deleteToast && (
        <div className="fixed bottom-6 right-6 z-[110] bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 animate-in slide-in-from-bottom-5 duration-200">
          <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Check size={14} />
          </div>
          <span className="text-xs font-bold">{deleteToast}</span>
        </div>
      )}

      {/* MODAL: CHANGE COUNSELLOR PASSWORD */}
      {isChangePasswordModalOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150 relative">
            
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-orange-500/10 border border-orange-500/20 text-orange-600 dark:text-orange-400 rounded-2xl">
                  <KeyRound size={22} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white uppercase tracking-tight">
                    Change Login Password
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Account: <strong className="text-orange-600 dark:text-orange-400">{activeCounsellor?.name || "Admissions Counsellor"}</strong> ({activeCounsellor?.username || "counsellor"})
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsChangePasswordModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Error & Success Messages */}
            {passwordErrorMsg && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0" />
                <span>{passwordErrorMsg}</span>
              </div>
            )}

            {passwordSuccessMsg && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>{passwordSuccessMsg}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSaveNewPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Current Password / PIN (Optional Verification):
                </label>
                <div className="relative">
                  <input
                    type={showPasswordsInModal ? "text" : "password"}
                    value={currentPasswordInput}
                    onChange={(e) => setCurrentPasswordInput(e.target.value)}
                    placeholder="Enter current password if known"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-medium text-slate-900 dark:text-white focus:ring-2 focus:ring-orange-500 focus:outline-none pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswordsInModal(!showPasswordsInModal)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPasswordsInModal ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  New Password <span className="text-rose-500">*</span>:
                </label>
                <input
                  type={showPasswordsInModal ? "text" : "password"}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Enter new password (min. 4 characters)"
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Confirm New Password <span className="text-rose-500">*</span>:
                </label>
                <input
                  type={showPasswordsInModal ? "text" : "password"}
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter new password to confirm"
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsChangePasswordModalOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="px-5 py-2.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 active:scale-95 text-white rounded-xl text-xs font-black shadow-md shadow-orange-600/20 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
                >
                  <RefreshCw size={14} className={isSavingPassword ? "animate-spin" : ""} />
                  <span>{isSavingPassword ? "Updating Password..." : "Update Password Now"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Android & Desktop App Deployment Center Modal */}
      {isAppInstallModalOpen && (
        <AppInstallModal
          isOpen={isAppInstallModalOpen}
          onClose={() => setIsAppInstallModalOpen(false)}
        />
      )}

      {/* 1-Click WhatsApp Counselling & Admissions Report Modal */}
      {isReportModalOpen && (
        <CounsellingReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          enquiries={userRole === "Counsellor" ? counsellorScopeEnquiries : safeEnquiries}
          currentCounsellorName={activeCounsellor?.name}
          userRole={userRole}
        />
      )}

      {/* Reception Self-Registration Parent Kiosk Modal */}
      {isParentKioskModalOpen && (
        <ParentKioskModal
          isOpen={isParentKioskModalOpen}
          onClose={() => setIsParentKioskModalOpen(false)}
          onSubmitParentEntry={handleAddParentSelfEntry}
          defaultMode={parentKioskDefaultMode}
        />
      )}

      {/* Walk-in Reception Parent Queue & Claim Modal */}
      {isReceptionQueueModalOpen && (
        <ReceptionQueueModal
          isOpen={isReceptionQueueModalOpen}
          onClose={() => setIsReceptionQueueModalOpen(false)}
          entries={parentSelfEntries}
          onClaimEntry={handleClaimAndAutoFill}
          onDismissEntry={handleDismissParentEntry}
          onDeleteClaimedEntry={handlePermanentDeleteEntry}
          onClearAllClaimedEntries={handleClearAllClaimed}
          onOpenQrPoster={() => {
            setIsReceptionQueueModalOpen(false);
            setParentKioskDefaultMode("print_qr");
            setIsParentKioskModalOpen(true);
          }}
          currentCounsellorName={activeCounsellor?.name}
          currentCounsellorId={activeCounsellor?.id}
          userRole={userRole}
          isCloudSynced={firestoreParentsSyncedRef.current}
          lockedByPendingClaim={lockedByPendingClaimProp}
        />
      )}

      {/* Day-Wise, Weekly & Monthly Token List Report Modal */}
      {isTokenListReportModalOpen && (
        <TokenListReportModal
          isOpen={isTokenListReportModalOpen}
          onClose={() => setIsTokenListReportModalOpen(false)}
          entries={parentSelfEntries}
          counsellors={localAccounts}
        />
      )}

      {/* Dismissed Leads & Tokens Archive Modal */}
      {isDismissedLeadsModalOpen && (
        <DismissedLeadsModal
          isOpen={isDismissedLeadsModalOpen}
          onClose={() => setIsDismissedLeadsModalOpen(false)}
          dismissedEntries={dismissedParentEntries}
          liveQueueEntries={parentSelfEntries}
          onRestoreEntry={handleRestoreDismissedEntry}
          onClaimEntry={handleClaimAndAutoFill}
          onPermanentDelete={handlePermanentDeleteEntry}
          currentCounsellorName={activeCounsellor?.name}
          userRole={userRole}
          lockedByPendingClaim={lockedByPendingClaimProp}
        />
      )}

      {/* Official Parent WhatsApp Communication Modal */}
      {!!whatsAppModalEnquiry && (
        <WhatsAppMessageModal
          isOpen={!!whatsAppModalEnquiry}
          onClose={() => setWhatsAppModalEnquiry(null)}
          enquiry={whatsAppModalEnquiry}
          activeCounsellor={activeCounsellor}
          onPrint={(enquiry) => {
            setWhatsAppModalEnquiry(null);
            viewPrintPreview(enquiry);
          }}
        />
      )}

      {/* Modal: Clarify Token Dismiss - Skip for Me (Pass to others) vs Cancel for Everyone */}
      {tokenActionModalEntry && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border-2 border-orange-500/50 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center font-black text-xl shadow-md shrink-0">
                  🎫
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                      {tokenActionModalEntry.dailyTokenNo ? `Token #${tokenActionModalEntry.dailyTokenNo}` : tokenActionModalEntry.onlineRefNo || `#${tokenActionModalEntry.id}`}
                    </span>
                    <span className="text-xs font-bold text-orange-600 dark:text-orange-400">
                      {tokenActionModalEntry.applyingForClass}
                    </span>
                  </div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white mt-1">
                    {tokenActionModalEntry.studentName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Parent: <strong className="text-slate-700 dark:text-slate-300">{tokenActionModalEntry.fatherName || tokenActionModalEntry.motherName || "Parent"}</strong> • 📞 {tokenActionModalEntry.contactNo}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTokenActionModalEntry(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-all cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Prompt explanation */}
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <p className="font-bold">
                What would you like to do with this token?
              </p>
              <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                If you are busy with another parent, choose <strong>"Skip for Me"</strong> so other available counsellors can attend to this waiting parent.
              </p>
            </div>

            {/* 2 Big Action Buttons */}
            <div className="space-y-3 pt-1">
              {/* Option 1: Skip for My Profile Only (Pass to other counsellors) */}
              <button
                type="button"
                onClick={() => {
                  handleSkipForMyProfile(tokenActionModalEntry.id);
                  setTokenActionModalEntry(null);
                }}
                className="w-full text-left p-4 rounded-2xl border-2 border-indigo-500/40 bg-indigo-50/70 hover:bg-indigo-100/90 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/50 transition-all cursor-pointer group shadow-sm hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 font-black text-sm text-indigo-700 dark:text-indigo-300">
                    <UserCheck size={18} className="text-indigo-600 dark:text-indigo-400 group-hover:scale-110 transition-transform" />
                    <span>👤 Skip for My Profile (Pass to Other Counsellors)</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-200 text-indigo-900 dark:bg-indigo-800 dark:text-indigo-100">
                    Recommended (Safe)
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 pl-7 leading-relaxed">
                  Hide from your screen only because you are busy. <strong>Keeps the token active and visible for all other counsellors (Radhika, Sowjanya, etc.) to call and attend.</strong>
                </p>
              </button>

              {/* Option 2: Parent Left Campus / Cancel Globally */}
              <button
                type="button"
                onClick={() => {
                  handleGlobalDismissParentEntry(tokenActionModalEntry.id, "Parent left campus without meeting");
                  setTokenActionModalEntry(null);
                }}
                className="w-full text-left p-4 rounded-2xl border-2 border-rose-300 dark:border-rose-900/60 bg-rose-50/50 hover:bg-rose-100/80 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-2.5 font-black text-sm text-rose-700 dark:text-rose-300">
                  <X size={18} className="text-rose-600 dark:text-rose-400 group-hover:scale-110 transition-transform" />
                  <span>🚪 Parent Left Campus (Cancel for Everyone)</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 pl-7 leading-relaxed">
                  Parent walked out or left without attending counselling. <strong>Removes token from all portals and safely archives it in Dismissed Leads Archive.</strong>
                </p>
              </button>
            </div>

            {/* Bottom Actions */}
            <div className="pt-2 flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-400">
                Parent remains in waiting lounge
              </span>
              <button
                type="button"
                onClick={() => setTokenActionModalEntry(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Keep Waiting in Queue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Alert Dialog for Clearing Waiting Queue */}
      {showClearConfirmModal && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border-2 border-rose-500/40 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            {/* Top Icon & Title */}
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-200 dark:border-rose-900 shadow-sm">
                <AlertTriangle size={24} className="animate-pulse" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Confirm Clear Waiting Queue?
                </h3>
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  ⚠️ Action cannot be undone
                </p>
              </div>
            </div>

            {/* Warning Body */}
            <div className="bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-4 text-xs text-slate-700 dark:text-slate-300 space-y-2 leading-relaxed">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Are you sure you want to clear all <strong className="text-rose-600 dark:text-rose-400 font-black text-sm">{pendingParentEntries.length} waiting parent token card(s)</strong> from your lounge?
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-rose-200/50 dark:border-rose-900/40">
                If you clicked <strong>Clear</strong> by accident or mistake, please click <strong>Cancel</strong> below to keep all tokens safe. Only proceed if you genuinely want to clear the waiting lounge.
              </p>
            </div>

            {/* Actions: Cancel vs Confirm OK */}
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowClearConfirmModal(false)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowClearConfirmModal(false);
                  handleClearAllPending();
                }}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-lg shadow-rose-600/30 transition-all cursor-pointer active:scale-95 flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                <span>Yes, Clear All ({pendingParentEntries.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Short English Popup: Token Locked Until Current Claimed Token Is Saved */}
      {tokenLockPopup && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border-2 border-amber-500/60 rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-300 dark:border-amber-800">
                  <Lock size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Save Current Token First
                  </h3>
                  <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    Cannot claim {tokenLockPopup.attemptedLabel} yet
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTokenLockPopup(null)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X size={14} />
              </button>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-3 leading-relaxed">
              You claimed <strong className="text-slate-900 dark:text-white">{tokenLockPopup.pendingClaim.tokenLabel} ({tokenLockPopup.pendingClaim.studentLabel})</strong>. Save or release it before claiming another token.
            </p>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  const claim = tokenLockPopup.pendingClaim;
                  setTokenLockPopup(null);
                  if (claim.formData) {
                    setFormData(claim.formData);
                    if (claim.isJointSibling && claim.siblingFormData) {
                      setSiblingFormData(claim.siblingFormData);
                      setIsJointSiblingMode(true);
                    }
                    setLinkedSiblingTokens(claim.entries);
                    setSelectedEnquiry(null);
                    setActiveView("form");
                  } else {
                    handleClaimAndAutoFill(claim.entry);
                  }
                }}
                className="w-full py-2.5 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer active:scale-95"
              >
                Open Pending Form
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleReleasePendingClaimedToken(tokenLockPopup.pendingClaim)}
                  className="flex-1 py-2 bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-200 hover:text-rose-600 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Release Token
                </button>
                <button
                  type="button"
                  onClick={() => setTokenLockPopup(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: QUICK RESCHEDULE SCHEDULED FOLLOW-UP */}
      {reschedulingEnquiry && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-orange-100 dark:bg-orange-950/80 text-orange-600 dark:text-orange-400 flex items-center justify-center font-bold">
                  <Clock size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {reschedulingEnquiry.admissionStatus === "Follow-up Required" || reschedulingEnquiry.admissionStatus === "Interested"
                      ? "Reschedule Follow-up"
                      : "Schedule Follow-up Date"}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {reschedulingEnquiry.studentName} (Class {reschedulingEnquiry.applyingForClass})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReschedulingEnquiry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Current Follow-up details & Previous Call Notepad History */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl text-xs space-y-1.5 text-slate-600 dark:text-slate-300">
              <p>Parent: <strong className="text-slate-800 dark:text-slate-100">{reschedulingEnquiry.fatherName || reschedulingEnquiry.motherName || "Parent"}</strong> • 📞 {reschedulingEnquiry.contactNo}</p>
              <p>Current Follow-up: <span className="font-mono font-bold text-orange-600 dark:text-orange-400">{reschedulingEnquiry.followUpDate || "None"}</span></p>
              {((reschedulingEnquiry.followUpLogs && reschedulingEnquiry.followUpLogs.length > 0) || reschedulingEnquiry.followUpRemarks) && (
                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1 max-h-28 overflow-y-auto">
                  <p className="text-[10px] font-black uppercase text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <StickyNote size={11} />
                    <span>Previous Call Notes (Parent History):</span>
                  </p>
                  {reschedulingEnquiry.followUpLogs && reschedulingEnquiry.followUpLogs.length > 0 ? (
                    [...reschedulingEnquiry.followUpLogs].reverse().slice(0, 4).map(log => (
                      <div key={log.id} className="text-[11px] bg-white dark:bg-slate-900/70 px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                        <span className="font-mono text-[9.5px] text-slate-400 mr-1.5">[{log.timestamp}]</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{log.notes}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[11px] text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900/70 px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                      {reschedulingEnquiry.followUpRemarks}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Quick Preset Buttons */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                ⚡ Quick Presets (Click to choose new date):
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: "Tomorrow (+1 Day)", days: 1 },
                  { label: "In 3 Days (+3 Days)", days: 3 },
                  { label: "In 1 Week (+7 Days)", days: 7 },
                  { label: "In 2 Weeks (+14 Days)", days: 14 }
                ].map(preset => {
                  const targetDMY = getFutureDateDMY(preset.days);
                  const isSelected = ymdToDmy(rescheduleCustomDate) === targetDMY;
                  return (
                    <button
                      type="button"
                      key={preset.days}
                      onClick={() => setRescheduleCustomDate(dmyToYmd(targetDMY))}
                      className={`p-2 rounded-xl text-xs font-bold text-left border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-orange-600 text-white border-orange-600 ring-2 ring-orange-400/40 shadow-xs"
                          : "bg-white dark:bg-slate-800 hover:bg-orange-50 dark:hover:bg-orange-950/40 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      <div className="font-black">{preset.label}</div>
                      <div className={`text-[10px] ${isSelected ? "text-orange-100" : "text-slate-400 font-mono"}`}>
                        {targetDMY}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Or Specific Custom Date Picker */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Or Pick Custom Specific Date:
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={rescheduleCustomDate}
                  onChange={(e) => setRescheduleCustomDate(e.target.value)}
                  className="flex-1 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                <span className="font-mono text-xs font-black text-orange-600 dark:text-orange-400 px-3 py-2 bg-orange-50 dark:bg-orange-950/60 rounded-xl border border-orange-200 dark:border-orange-800/60 shrink-0">
                  {ymdToDmy(rescheduleCustomDate) || "DD-MM-YYYY"}
                </span>
              </div>
            </div>

            {/* 2 Columns: Counsellor Remarks & Amount Paid (Numbers Only) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-[#FFF6EC] dark:bg-slate-800/70 border border-[#F3C89B] dark:border-slate-700 rounded-2xl">
              <div>
                <label className="block text-xs font-extrabold text-[#1C0D06] dark:text-slate-200 mb-1">
                  1. Counsellor Remarks
                </label>
                <input
                  type="text"
                  value={rescheduleNote}
                  onChange={(e) => setRescheduleNote(e.target.value)}
                  placeholder="Parent response / callback reason..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-xl text-xs font-semibold text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#1C0D06] dark:text-slate-200 mb-1">
                  2. Amount Paid (₹ Numbers Only)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-[#9A3412] dark:text-orange-400">₹</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={rescheduleAmountPaid}
                    onChange={(e) => setRescheduleAmountPaid(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="Optional (e.g. 10000)"
                    className="w-full pl-7 pr-3 py-2 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-xl text-xs font-mono font-black text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>
            </div>

            {/* Preserve vs Switch Status when Rescheduling an Entrance Test Student */}
            {reschedulingEnquiry.admissionStatus === "Entrance Test Required" && (
              <div className="p-3 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 space-y-2">
                <span className="text-[11px] font-black text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                  <GraduationCap size={13} />
                  <span>Entrance Test Lead — Choose Status After Saving Date:</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReschedulePreserveEntranceStatus(true)}
                    className={`px-3 py-2 rounded-xl text-[11px] font-bold border text-left transition-all cursor-pointer ${
                      reschedulePreserveEntranceStatus
                        ? "bg-purple-600 text-white border-purple-600 shadow-2xs"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-purple-200 dark:border-purple-800"
                    }`}
                  >
                    Keep in Entrance Test + Schedule Call
                  </button>
                  <button
                    type="button"
                    onClick={() => setReschedulePreserveEntranceStatus(false)}
                    className={`px-3 py-2 rounded-xl text-[11px] font-bold border text-left transition-all cursor-pointer ${
                      !reschedulePreserveEntranceStatus
                        ? "bg-orange-600 text-white border-orange-600 shadow-2xs"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-purple-200 dark:border-purple-800"
                    }`}
                  >
                    Move to Follow-up Required
                  </button>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setReschedulingEnquiry(null);
                  setRescheduleAmountPaid("");
                  setReschedulePreserveEntranceStatus(false);
                }}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetDMY = ymdToDmy(rescheduleCustomDate);
                  handleApplyReschedule(
                    reschedulingEnquiry,
                    targetDMY,
                    rescheduleNote,
                    rescheduleAmountPaid ? Number(rescheduleAmountPaid) : undefined,
                    reschedulePreserveEntranceStatus
                  );
                }}
                className="px-5 py-2.5 bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Check size={14} />
                <span>Save Rescheduled Date</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: 2-COLUMN CONFIRM ADMISSION (REMARKS + NUMERIC AMOUNT PAID REQUIRED) */}
      {confirmingEnquiry && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border-2 border-[#F3C89B] dark:border-orange-800/60 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between pb-3 border-b border-[#F5DEC2] dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#C2410C] text-white flex items-center justify-center font-bold shadow-sm">
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#7F1D1D] dark:text-orange-400 block">
                    Confirm Admission Verification
                  </span>
                  <h3 className="text-base font-black text-[#1C0D06] dark:text-white">
                    {confirmingEnquiry.studentName} ({confirmingEnquiry.enquiryNo})
                  </h3>
                  <p className="text-xs font-semibold text-[#5C2B10] dark:text-slate-400">
                    Class {confirmingEnquiry.applyingForClass} • {confirmingEnquiry.fatherName || confirmingEnquiry.motherName || "Parent"} • {confirmingEnquiry.contactNo}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmingEnquiry(null)}
                className="p-1.5 text-[#7F1D1D] hover:bg-[#FFF6EC] dark:text-slate-400 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 bg-[#FFF8F0] dark:bg-orange-950/30 border border-[#F3C89B] dark:border-orange-800/50 rounded-xl text-xs font-semibold text-[#4A1C07] dark:text-orange-200">
              Admission confirm cheyalante <strong>Counsellor Remarks</strong> mariyu <strong>Amount Paid (₹ Only Numbers &gt; 0)</strong> compulsory enter cheyali. Idi direct ga Management Portal lo kanipistundi.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 bg-[#FFF6EC] dark:bg-slate-800/70 border border-[#F3C89B] dark:border-slate-700 rounded-2xl">
              <div>
                <label className="block text-xs font-black text-[#1C0D06] dark:text-slate-200 mb-1.5">
                  1. Counsellor Remarks <span className="text-[#991B1B]">*</span>
                </label>
                <textarea
                  rows={3}
                  value={confirmRemarks}
                  onChange={(e) => setConfirmRemarks(e.target.value)}
                  placeholder="e.g. Parent paid registration & term-1 fee at Accounts desk..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-[#E5B88B] dark:border-slate-700 rounded-xl text-xs font-semibold text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C2410C] resize-none"
                />
              </div>

              <div className="flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-black text-[#1C0D06] dark:text-slate-200">
                      2. Amount Paid (₹ Numbers Only) <span className="text-[#991B1B]">*</span>
                    </label>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-black text-[#9A3412] dark:text-orange-400">
                      ₹
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoFocus
                      value={confirmAmountPaid}
                      onChange={(e) => setConfirmAmountPaid(e.target.value.replace(/[^0-9]/g, ""))}
                      placeholder="e.g. 25000"
                      className="w-full pl-8 pr-3 py-2.5 bg-white dark:bg-slate-900 border-2 border-[#E5B88B] dark:border-slate-700 rounded-xl text-sm font-mono font-black text-[#1C0D06] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C2410C]"
                    />
                  </div>
                </div>

                <div className="mt-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-[#F3C89B] dark:border-slate-700 flex items-center justify-between text-xs">
                  <span className="font-bold text-[#5C2B10] dark:text-slate-400">Entered Fee:</span>
                  <span className={`font-mono font-black tabular-nums ${Number(confirmAmountPaid) > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-[#991B1B]"}`}>
                    ₹{(Number(confirmAmountPaid) || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#F5DEC2] dark:border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmingEnquiry(null)}
                className="px-4 py-2 bg-[#FFF6EC] hover:bg-[#FFE6CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!confirmRemarks.trim() || !(Number(confirmAmountPaid) > 0)}
                onClick={() => {
                  handleQuickConfirmAdmission(
                    confirmingEnquiry,
                    confirmRemarks,
                    Number(confirmAmountPaid)
                  );
                }}
                className="px-5 py-2.5 bg-gradient-to-r from-[#C2410C] to-[#9A3412] hover:from-[#9A3412] hover:to-[#7C2D12] disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} />
                <span>Confirm Admission</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: QUICK MARK NOT INTERESTED */}
      {notInterestedEnquiry && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border-2 border-rose-200 dark:border-rose-900/60 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                  <XCircle size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Mark Not Interested
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {notInterestedEnquiry.studentName} ({notInterestedEnquiry.enquiryNo})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotInterestedEnquiry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Select or Enter Reason:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Opted for another school",
                  "High Fees",
                  "Distance / Transport issue",
                  "Relocation / Postponed"
                ].map(preset => (
                  <button
                    type="button"
                    key={preset}
                    onClick={() => setNotInterestedReason(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      notInterestedReason === preset
                        ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-400"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={notInterestedReason}
                onChange={(e) => setNotInterestedReason(e.target.value)}
                placeholder="Reason for Not Interested..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setNotInterestedEnquiry(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConfirmNotInterested(notInterestedEnquiry, notInterestedReason)}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                <XCircle size={14} />
                <span>Confirm Not Interested</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PARENT CALL NOTEPAD (INLINE REMARKS + DATED CALL LOG HISTORY) */}
      {notepadEnquiry && (
        <div className="fixed inset-0 z-[105] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border-2 border-amber-200 dark:border-amber-900/60 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold">
                  <StickyNote size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Parent Call Notepad &amp; Remarks
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {notepadEnquiry.studentName} (#{notepadEnquiry.enquiryNo}) • Class {notepadEnquiry.applyingForClass} • 📞 {notepadEnquiry.contactNo}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotepadEnquiry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Section 1: Previous Call History */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <History size={13} className="text-amber-600" />
                  <span>Previous Call Notes ({notepadEnquiry.followUpLogs?.length || 0})</span>
                </label>
                <span className="text-[10px] font-semibold text-slate-400">
                  Target Date: {notepadEnquiry.followUpDate || "Not set"}
                </span>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1.5 p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700">
                {notepadEnquiry.followUpLogs && notepadEnquiry.followUpLogs.length > 0 ? (
                  [...notepadEnquiry.followUpLogs].reverse().map(log => (
                    <div key={log.id} className="p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-700 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                          {log.timestamp} • {log.mode}
                        </span>
                        <span className="font-semibold">{log.counsellorName}</span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-100 font-semibold leading-snug">
                        {log.notes}
                      </p>
                    </div>
                  ))
                ) : notepadEnquiry.counsellorObservations || notepadEnquiry.followUpRemarks ? (
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line">
                    {notepadEnquiry.followUpRemarks || notepadEnquiry.counsellorObservations}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic text-center py-2">
                    No previous call notes yet. Write what the parent said below!
                  </p>
                )}
              </div>
            </div>

            {/* Section 2: Add New Call Note */}
            <div className="space-y-2 p-3.5 bg-amber-50/70 dark:bg-amber-950/20 rounded-2xl border border-amber-200 dark:border-amber-800/50">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-black text-slate-800 dark:text-slate-100">
                  Add Today&apos;s Call Note (Auto-stamped):
                </label>
                <div className="flex items-center gap-1">
                  {(["Phone Call", "WhatsApp", "In-Person Visit"] as const).map(m => (
                    <button
                      type="button"
                      key={m}
                      onClick={() => setNotepadMode(m)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                        notepadMode === m
                          ? "bg-amber-600 text-white border-amber-600"
                          : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  "Will confirm after discussing with family",
                  "Requested callback tomorrow",
                  "Planning campus visit this week",
                  "Asking for fee structure / discount",
                  "Call not answered / Busy"
                ].map(chip => (
                  <button
                    type="button"
                    key={chip}
                    onClick={() =>
                      setNotepadNewNote(prev => (prev.trim() ? `${prev.trim()} • ${chip}` : chip))
                    }
                    className="px-2 py-0.5 bg-white dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700 rounded-lg text-[10px] font-bold transition-all cursor-pointer"
                  >
                    + {chip}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                value={notepadNewNote}
                onChange={(e) => setNotepadNewNote(e.target.value)}
                placeholder="Type what the parent said on this call (e.g., Father is out of station, will visit Saturday morning)..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-amber-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Section 3: Direct Card Remarks Editor */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Card Summary Remarks (Quick Edit):
              </label>
              <input
                type="text"
                value={notepadPinnedRemarks}
                onChange={(e) => setNotepadPinnedRemarks(e.target.value)}
                placeholder="Short summary shown on the follow-up card..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setNotepadEnquiry(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveNotepadNote(false)}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>Save Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveNotepadNote(true)}
                  className="px-4 py-2 bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Clock size={14} />
                  <span>Save &amp; Reschedule</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRM ENTRANCE TEST REQUIRED */}
      {entranceTestConfirmEnquiry && (
        <div className="fixed inset-0 z-[110] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border-2 border-purple-200 dark:border-purple-900/60 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-purple-100 dark:bg-purple-950/80 text-purple-600 dark:text-purple-300 flex items-center justify-center font-bold">
                  <GraduationCap size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Are you sure?
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {entranceTestConfirmEnquiry.studentName} ({entranceTestConfirmEnquiry.enquiryNo}) • {entranceTestConfirmEnquiry.applyingForClass}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEntranceTestConfirmEnquiry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-800/50 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              Move <span className="font-black text-purple-700 dark:text-purple-300">{entranceTestConfirmEnquiry.studentName}</span> to{" "}
              <span className="font-black text-purple-700 dark:text-purple-300">Entrance Test Required</span>?
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Click Yes to move this enquiry to the Entrance Test list, or No to keep it as {entranceTestConfirmEnquiry.admissionStatus || "Open Enquiry"}.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEntranceTestConfirmEnquiry(null)}
                className="px-5 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-black transition-all cursor-pointer"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => handleConfirmMoveToEntranceTest(entranceTestConfirmEnquiry)}
                className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                <GraduationCap size={14} />
                <span>Yes, Move to Entrance Test</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ENTRANCE TEST MARKS, RESULT & FEEDBACK */}
      {testResultEnquiry && (
        <div className="fixed inset-0 z-[105] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center justify-center">
                  <GraduationCap size={20} />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400 block">
                    Entrance Test Evaluation
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {testResultEnquiry.studentName} <span className="text-slate-400 font-semibold text-xs">· {testResultEnquiry.enquiryNo}</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Class {testResultEnquiry.applyingForClass} · {testResultEnquiry.fatherName || testResultEnquiry.motherName || "Parent"} · {testResultEnquiry.contactNo}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTestResultEnquiry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Result Outcome Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Entrance Test Result
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(["Qualified / Passed", "Needs Support", "Not Qualified", "Absent", "Pending"] as EntranceTestResult[]).map(outcome => {
                  const isActive = testResultOutcome === outcome;
                  return (
                    <button
                      type="button"
                      key={outcome}
                      onClick={() => setTestResultOutcome(outcome)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? outcome === "Qualified / Passed"
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : outcome === "Not Qualified" || outcome === "Absent"
                              ? "bg-rose-600 text-white border-rose-600"
                              : outcome === "Needs Support"
                                ? "bg-amber-600 text-white border-amber-600"
                                : "bg-purple-600 text-white border-purple-600"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                      }`}
                    >
                      {outcome}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Marks & Test Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                  Marks / Score
                </label>
                <input
                  type="text"
                  autoFocus
                  value={testResultMarks}
                  onChange={(e) => setTestResultMarks(e.target.value)}
                  placeholder="e.g. 42/50 or 85% or Grade A"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                  Test Date
                </label>
                <input
                  type="date"
                  value={testResultDateYmd}
                  onChange={(e) => setTestResultDateYmd(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>

            {/* Feedback & Quick Chips */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Teacher / Evaluator Feedback
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Cleared assessment - ready for admission",
                  "Strong in concepts, good communication",
                  "Needs bridge support in English / Maths",
                  "Student absent - reschedule test"
                ].map(chip => (
                  <button
                    type="button"
                    key={chip}
                    onClick={() => setTestResultFeedback(chip)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                      testResultFeedback === chip
                        ? "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-200 border-purple-400"
                        : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={testResultFeedback}
                onChange={(e) => setTestResultFeedback(e.target.value)}
                placeholder="Write academic assessment feedback, strengths, or next recommendation..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
              />
            </div>

            {/* Optional Post-Test Follow-Up Call Date (keeps status in Entrance Test & shows in Due Today / Overdue / Upcoming) */}
            <div className="p-3 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/70 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold text-purple-950 dark:text-purple-100 flex items-center gap-1.5">
                  <Calendar size={13} className="text-purple-600 dark:text-purple-300" />
                  <span>Schedule Parent Follow-Up Call Date (Optional)</span>
                </label>
                {testResultFollowUpDateYmd && (
                  <button
                    type="button"
                    onClick={() => setTestResultFollowUpDateYmd("")}
                    className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear Date
                  </button>
                )}
              </div>
              <p className="text-[11px] text-purple-800/80 dark:text-purple-300/80">
                Setting a call date here shows this student in <strong>Due Today / Overdue / Upcoming</strong> and <strong>Entrance Test Follow-ups</strong> while keeping their Entrance Test status intact.
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: "Today", days: 0 },
                  { label: "Tomorrow", days: 1 },
                  { label: "+2 Days", days: 2 },
                  { label: "+3 Days", days: 3 }
                ].map(p => {
                  const targetYmd = dmyToYmd(getFutureDateDMY(p.days));
                  const active = testResultFollowUpDateYmd === targetYmd;
                  return (
                    <button
                      type="button"
                      key={p.label}
                      onClick={() => setTestResultFollowUpDateYmd(targetYmd)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? "bg-purple-600 text-white border-purple-600"
                          : "bg-white dark:bg-slate-800 text-purple-800 dark:text-purple-200 border-purple-200 dark:border-purple-700 hover:bg-purple-100"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                <input
                  type="date"
                  value={testResultFollowUpDateYmd}
                  onChange={(e) => setTestResultFollowUpDateYmd(e.target.value)}
                  className="ml-auto px-2.5 py-1 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>
            </div>

            {/* Actions + Direct Next Step */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Or save &amp; move lead directly:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSaveEntranceTestResult("followup")}
                    className="px-2.5 py-1.5 bg-orange-50 hover:bg-orange-100 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Follow-up Required
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveEntranceTestResult("confirm")}
                    className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Confirm Admission
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveEntranceTestResult("notInterested")}
                    className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Not Interested
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTestResultEnquiry(null)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveEntranceTestResult("keep")}
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>Save Marks &amp; Feedback</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FOLLOW-UP & POST-ENTRANCE TEST ALERTS CENTER */}
      {isFollowUpAlertsModalOpen && (
        <div
          className="fixed inset-0 z-[106] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setIsFollowUpAlertsModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border-2 border-[#F3C89B] dark:border-slate-700 rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#FCEBD9] dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#FFF3E3] dark:bg-orange-950 text-[#C2410C] dark:text-orange-300 border border-[#F4BC86] dark:border-orange-800 flex items-center justify-center shrink-0">
                  <Bell size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#1C0D06] dark:text-white">
                    Follow-Up &amp; Entrance Test Notifications
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {totalActionableFollowUpAlerts > 0
                      ? `${overdueFollowUps.length} Follow-Up Overdue · ${todayFollowUps.length} Follow-Up Today · ${entranceOverdueFollowUps.length} Entrance Test Overdue · ${entranceTodayFollowUps.length} Entrance Test Today`
                      : "All follow-up calls and entrance test callbacks are caught up!"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {typeof window !== "undefined" && "Notification" in window && browserNotifPermission !== "granted" && (
                  <button
                    type="button"
                    onClick={handleEnableBrowserFollowUpAlerts}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    Enable Push Alerts
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsFollowUpAlertsModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {totalActionableFollowUpAlerts === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                No urgent calls overdue or due today across Follow-ups or Entrance Tests right now.
              </div>
            ) : (
              <div className="space-y-4">
                {overdueFollowUps.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-[#9F1239] dark:text-rose-300 uppercase tracking-wide">
                        Follow-Up Overdue ({overdueFollowUps.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFollowUpHubCollapsed(false);
                          setFollowUpTab("overdue");
                          setIsFollowUpAlertsModalOpen(false);
                        }}
                        className="text-[11px] font-extrabold text-[#9F1239] hover:underline cursor-pointer"
                      >
                        Open Overdue Tab →
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {overdueFollowUps.slice(0, 6).map(({ enquiry, info }) => (
                        <div key={`alert-od-${enquiry.id}`} className="p-2.5 rounded-xl bg-[#FFF1F2]/70 dark:bg-rose-950/30 border border-[#FECDD3] dark:border-rose-800/60 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 dark:text-white truncate">{enquiry.studentName}</p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                              Due {info.dmy} ({Math.abs(info.diffDays)}d overdue) · 📞 {enquiry.contactNo}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={`tel:${(enquiry.contactNo || "").replace(/\D/g, "")}`}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                            >
                              Call
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setIsFollowUpAlertsModalOpen(false);
                                openFollowUpNotepad(enquiry);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              Notepad
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {todayFollowUps.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-[#C2410C] dark:text-orange-300 uppercase tracking-wide">
                        Follow-Up Due Today ({todayFollowUps.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFollowUpHubCollapsed(false);
                          setFollowUpTab("today");
                          setIsFollowUpAlertsModalOpen(false);
                        }}
                        className="text-[11px] font-extrabold text-[#C2410C] hover:underline cursor-pointer"
                      >
                        Open Due Today Tab →
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {todayFollowUps.slice(0, 6).map(({ enquiry }) => (
                        <div key={`alert-td-${enquiry.id}`} className="p-2.5 rounded-xl bg-[#FFF8F0] dark:bg-orange-950/30 border border-[#F3C89B] dark:border-orange-800/60 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 dark:text-white truncate">{enquiry.studentName}</p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                              Class {enquiry.applyingForClass} · 📞 {enquiry.contactNo}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={`tel:${(enquiry.contactNo || "").replace(/\D/g, "")}`}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                            >
                              Call
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setIsFollowUpAlertsModalOpen(false);
                                openFollowUpNotepad(enquiry);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              Notepad
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {entranceOverdueFollowUps.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-purple-900 dark:text-purple-200 uppercase tracking-wide">
                        Entrance Test · Overdue ({entranceOverdueFollowUps.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFollowUpHubCollapsed(false);
                          setFollowUpTab("entrance");
                          setEntranceSubTab("overdue");
                          setIsFollowUpAlertsModalOpen(false);
                        }}
                        className="text-[11px] font-extrabold text-purple-700 hover:underline cursor-pointer"
                      >
                        Open Entrance Test Overdue →
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {entranceOverdueFollowUps.slice(0, 6).map(({ enquiry, info }) => (
                        <div key={`alert-etod-${enquiry.id}`} className="p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 dark:text-white truncate">
                              {enquiry.studentName}
                              {enquiry.entranceTestResult && enquiry.entranceTestResult !== "Pending" ? ` · ${enquiry.entranceTestResult}` : ""}
                              {enquiry.entranceTestMarks ? ` (${enquiry.entranceTestMarks})` : ""}
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                              {info ? `Due ${info.dmy} (${Math.abs(info.diffDays)}d overdue)` : `Test Date: ${enquiry.entranceTestDate || "Recorded"}`} · 📞 {enquiry.contactNo}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={`tel:${(enquiry.contactNo || "").replace(/\D/g, "")}`}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                            >
                              Call
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setIsFollowUpAlertsModalOpen(false);
                                setReschedulingEnquiry(enquiry);
                                setReschedulePreserveEntranceStatus(true);
                                setRescheduleCustomDate(dmyToYmd(getFutureDateDMY(1)));
                                setRescheduleNote(enquiry.followUpRemarks || "");
                                setRescheduleAmountPaid(enquiry.amountPaid && enquiry.amountPaid > 0 ? String(enquiry.amountPaid) : "");
                              }}
                              className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Schedule Call
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {entranceTodayFollowUps.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-purple-800 dark:text-purple-300 uppercase tracking-wide">
                        Entrance Test · Today ({entranceTodayFollowUps.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsFollowUpHubCollapsed(false);
                          setFollowUpTab("entrance");
                          setEntranceSubTab("today");
                          setIsFollowUpAlertsModalOpen(false);
                        }}
                        className="text-[11px] font-extrabold text-purple-700 hover:underline cursor-pointer"
                      >
                        Open Entrance Test Today →
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {entranceTodayFollowUps.slice(0, 6).map(({ enquiry }) => (
                        <div key={`alert-ettd-${enquiry.id}`} className="p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 dark:text-white truncate">
                              {enquiry.studentName}
                              {enquiry.entranceTestResult && enquiry.entranceTestResult !== "Pending" ? ` · ${enquiry.entranceTestResult}` : ""}
                              {enquiry.entranceTestMarks ? ` (${enquiry.entranceTestMarks})` : ""}
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                              Class {enquiry.applyingForClass} · 📞 {enquiry.contactNo}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={`tel:${(enquiry.contactNo || "").replace(/\D/g, "")}`}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                            >
                              Call
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setIsFollowUpAlertsModalOpen(false);
                                openFollowUpNotepad(enquiry);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              Notepad
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Read-Only Live Management Targets & Campus Admission Count Modal */}
      {isTargetModalOpen && (
        <div
          className="fixed inset-0 z-[105] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150"
          onClick={() => setIsTargetModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-5xl w-full p-5 sm:p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-[#C2410C] dark:text-orange-400 border border-orange-200 dark:border-orange-900 flex items-center justify-center shrink-0">
                  <Target size={20} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                    {counsellorTargetTracker.yearShort} Admission Count vs Management Targets
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    <span>Synced live from Management Portal</span>
                    <span aria-hidden="true">·</span>
                    <span>Campus-wide grade progress</span>
                    {targetsSyncMeta.updatedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Updated {new Date(targetsSyncMeta.updatedAt).toLocaleDateString("en-GB")}
                          {targetsSyncMeta.updatedBy ? ` by ${targetsSyncMeta.updatedBy}` : ""}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportCounsellorTargetPDF}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FileText size={13} />
                  <span>PDF Report</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCounsellorTargetCSV}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download size={13} />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsTargetModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Academic Year & Category Controls */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  Academic Year:
                </span>
                {academicYears
                  .filter(yr => yr !== "2026-2027" && yr !== "2028-2029")
                  .map(yr => {
                  const info = counsellorTargetTracker.yearBreakdown[yr] || { total: 0, confirmed: 0 };
                  const active = targetModalYear === yr;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setTargetModalYear(yr)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 border whitespace-nowrap shrink-0 ${
                        active
                          ? "bg-[#C2410C] text-white border-[#C2410C] shadow-xs"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                      }`}
                    >
                      <span>{yr}</span>
                      <span className={`text-[10px] font-mono tabular-nums ${active ? "text-orange-100" : "text-slate-400"}`}>
                        ({info.confirmed}/{info.total})
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setTargetModalYear("ALL")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
                    targetModalYear === "ALL"
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-slate-900"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  All Years ({counsellorTargetTracker.yearBreakdown.ALL.confirmed}/{counsellorTargetTracker.yearBreakdown.ALL.total})
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar text-xs">
                {[
                  { key: "ALL", label: "All (18)" },
                  { key: "Pre-Primary", label: "Pre-Primary" },
                  { key: "Primary", label: "Primary" },
                  { key: "Middle", label: "Middle" },
                  { key: "Secondary", label: "Secondary" },
                  { key: "Senior Secondary", label: "Sr. Secondary" }
                ].map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTargetModalCategory(tab.key)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      targetModalCategory === tab.key
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 5 Summary KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>Total Leads ({counsellorTargetTracker.yearShort})</span>
                  <Users size={15} className="text-sky-600 dark:text-sky-400" />
                </div>
                <p className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
                  {counsellorTargetTracker.totals.totalLeads.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {counsellorTargetTracker.totals.leadConversionPct}% converted
                </p>
              </div>

              <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>{counsellorTargetTracker.yearShort} Admission Count</span>
                  <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                  {counsellorTargetTracker.totals.totalConfirmed.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
                  {counsellorTargetTracker.totals.overallPct}% achieved
                  {userRole === "Counsellor" ? ` · ${counsellorTargetTracker.totals.totalMyConfirmed} by you` : ""}
                </p>
              </div>

              <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>Target ({counsellorTargetTracker.yearShort})</span>
                  <Target size={15} className="text-[#C2410C] dark:text-orange-400" />
                </div>
                <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                  {counsellorTargetTracker.totals.totalTarget.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Management seat target</p>
              </div>

              <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>More to Go</span>
                  <TrendingUp size={15} className="text-amber-600 dark:text-amber-400" />
                </div>
                <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                  {counsellorTargetTracker.totals.totalMoreToGo.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Remaining seats needed</p>
              </div>

              <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>Admission Cancelled</span>
                  <XCircle size={15} className="text-rose-600 dark:text-rose-400" />
                </div>
                <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                  {counsellorTargetTracker.totals.totalCancelled.toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Withdrawn / cancelled</p>
              </div>
            </div>

            {/* Grade-Wise Matrix Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-auto max-h-[50vh] custom-scrollbar relative">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 z-20">
                    <tr className="bg-slate-50 dark:bg-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 shadow-[inset_0_-1px_0_0_rgba(226,232,240,1)] dark:shadow-[inset_0_-1px_0_0_rgba(51,65,85,1)]">
                      <th className="py-3 px-4 text-left sticky left-0 top-0 z-30 bg-slate-50 dark:bg-slate-800 whitespace-nowrap">Grade</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap bg-slate-50 dark:bg-slate-800">{counsellorTargetTracker.yearShort} Total Leads</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap bg-slate-50 dark:bg-slate-800">{counsellorTargetTracker.yearShort} Admission Count</th>
                      {userRole === "Counsellor" && (
                        <th className="py-3 px-3 text-center whitespace-nowrap bg-slate-50 dark:bg-slate-800">My Confirmed</th>
                      )}
                      <th className="py-3 px-3 text-center whitespace-nowrap bg-slate-50 dark:bg-slate-800">Target for {counsellorTargetTracker.yearShort}</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap bg-slate-50 dark:bg-slate-800">More to go</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap bg-slate-50 dark:bg-slate-800">Admission Cancelled</th>
                      <th className="py-3 px-4 text-left w-44 whitespace-nowrap bg-slate-50 dark:bg-slate-800">Achievement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {counsellorTargetTracker.rows.map(row => {
                      const pct = Math.min(100, row.capacityPercent);
                      const remaining = row.moreToGo;
                      return (
                        <tr key={row.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 border-r border-slate-100 dark:border-slate-800">
                            {row.name}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                            {row.totalLeadsCount > 0 ? (
                              <span className="text-sky-700 dark:text-sky-400 text-sm">
                                {row.totalLeadsCount}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-extrabold tabular-nums">
                            {row.admittedCount > 0 ? (
                              <span className="text-emerald-700 dark:text-emerald-400 text-sm">
                                {row.admittedCount}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          {userRole === "Counsellor" && (
                            <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                              {row.myConfirmedCount > 0 ? (
                                <span className="text-[#C2410C] dark:text-orange-400">
                                  {row.myConfirmedCount}
                                </span>
                              ) : (
                                <span className="text-slate-300 dark:text-slate-600">—</span>
                              )}
                            </td>
                          )}
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                            {row.targetSeats}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                            {remaining > 0 ? (
                              <span className="text-slate-700 dark:text-slate-200">{remaining}</span>
                            ) : row.targetSeats === 0 && row.admittedCount === 0 ? (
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
                          <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                            {row.cancelledCount > 0 ? (
                              <span className="text-rose-600 dark:text-rose-400 font-extrabold">
                                {row.cancelledCount}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    pct >= 100
                                      ? "bg-emerald-500"
                                      : pct >= 50
                                        ? "bg-[#C2410C]"
                                        : pct > 0
                                          ? "bg-amber-500"
                                          : "bg-slate-200 dark:bg-slate-700"
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="w-9 text-right font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                {row.capacityPercent}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="sticky bottom-0 z-20">
                    <tr className="bg-slate-100 dark:bg-slate-800 font-black text-slate-900 dark:text-white shadow-[inset_0_2px_0_0_rgba(203,213,225,1)] dark:shadow-[inset_0_2px_0_0_rgba(51,65,85,1)]">
                      <td className="py-3 px-4 text-left uppercase tracking-wider text-xs sticky left-0 z-30 bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700">
                        Total
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-sm text-sky-700 dark:text-sky-400 tabular-nums">
                        {counsellorTargetTracker.totals.totalLeads}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {counsellorTargetTracker.totals.totalConfirmed}
                      </td>
                      {userRole === "Counsellor" && (
                        <td className="py-3 px-3 text-center font-mono text-sm text-[#C2410C] dark:text-orange-400 tabular-nums">
                          {counsellorTargetTracker.totals.totalMyConfirmed}
                        </td>
                      )}
                      <td className="py-3 px-3 text-center font-mono text-sm tabular-nums">
                        {counsellorTargetTracker.totals.totalTarget}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-sm text-amber-700 dark:text-amber-400 tabular-nums">
                        {counsellorTargetTracker.totals.totalMoreToGo}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-sm text-rose-700 dark:text-rose-400 tabular-nums">
                        {counsellorTargetTracker.totals.totalCancelled}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 rounded-full"
                              style={{ width: `${Math.min(100, counsellorTargetTracker.totals.overallPct)}%` }}
                            />
                          </div>
                          <span className="w-9 text-right font-mono text-xs tabular-nums">
                            {counsellorTargetTracker.totals.overallPct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                Note: Targets are updated by Management and synced automatically across all Counsellor Desks.
              </span>
              <button
                type="button"
                onClick={() => setIsTargetModalOpen(false)}
                className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 rounded-lg text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real-Time In-App Live Auto-Update Notifier */}
      <AppUpdateNotifier />
    </div>
  );
}
