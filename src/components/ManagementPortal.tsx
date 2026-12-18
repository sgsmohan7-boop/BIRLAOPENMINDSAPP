import React, { useState, useMemo, useEffect } from "react";
import { 
  Award, 
  Headphones, 
  Users, 
  BarChart3, 
  TrendingUp, 
  GraduationCap, 
  CheckCircle, 
  Clock, 
  Star, 
  PhoneCall, 
  FileText, 
  Download, 
  LogOut, 
  Sun, 
  Moon, 
  Search, 
  Filter, 
  ShieldCheck, 
  Building2, 
  Sparkles,
  ArrowUpRight,
  AlertTriangle,
  KeyRound,
  Plus,
  Trash2,
  Edit3,
  Copy,
  Check,
  Lock,
  Eye,
  EyeOff,
  UserCheck,
  X,
  HardDrive,
  Calendar,
  CheckCircle2,
  RefreshCw,
  FolderArchive,
  Inbox,
  XCircle
} from "lucide-react";
import { 
  CounsellingEnquiry, 
  CounsellorAccount, 
  ManagementAccount, 
  loadManagementAccounts, 
  saveManagementAccounts, 
  recordDeletedManagementAccountId,
  unrecordDeletedManagementAccountId,
  Ticket, 
  Room, 
  InventoryItem,
  ADMISSION_CLASSES,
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
  loadDismissedParentEntries,
  removeDismissedParentEntryFromArchive,
  getDeletedEnquiryIds
} from "../utils/storage";
import { normalizeCounsellorIdentity, cleanAndNormalizeCounsellorAccounts } from "../utils/counsellorNormalizer";
import ManagementAudioDesk from "./ManagementAudioDesk";
import ManagementAdmissionDesk from "./ManagementAdmissionDesk";
import { isFirebaseConfigured, saveDocument, deleteDocument, syncCollection, syncDocument } from "../utils/firebase";
import { DismissedLeadsModal } from "./DismissedLeadsModal";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  loadSavedAcademicYears,
  mergeAcademicYearsList,
  normalizeAcademicYearInput,
  shortYearLabel,
  subscribeAdmissionTargets
} from "../utils/admissionTargets";


interface ManagementPortalProps {
  enquiries: CounsellingEnquiry[];
  onSaveEnquiry: (enquiry: CounsellingEnquiry) => void;
  onDeleteEnquiry?: (id: string) => void;
  counsellorAccounts?: CounsellorAccount[];
  managementAccounts?: ManagementAccount[];
  onSaveManagementAccount?: (acc: ManagementAccount) => void;
  onDeleteManagementAccount?: (id: string) => void;
  onSaveCounsellorAccount?: (acc: CounsellorAccount) => void;
  onDeleteCounsellorAccount?: (id: string) => void;
  tickets?: Ticket[];
  rooms?: Room[];
  inventory?: InventoryItem[];
  userRole?: string;
  userEmail?: string;
  onLogout?: () => void;
  theme?: "light" | "dark";
  toggleTheme?: () => void;
  standalone?: boolean;
  onSyncRefresh?: () => void;
}

export default function ManagementPortal({
  enquiries,
  onSaveEnquiry,
  onDeleteEnquiry,
  counsellorAccounts = [],
  managementAccounts = [],
  onSaveManagementAccount,
  onDeleteManagementAccount,
  onSaveCounsellorAccount,
  onDeleteCounsellorAccount,
  tickets = [],
  rooms = [],
  inventory = [],
  userRole = "Management",
  userEmail = "management@birla.edu.in",
  onLogout,
  theme = "light",
  toggleTheme,
  standalone = false,
  onSyncRefresh
}: ManagementPortalProps) {
  const [activeTab, setActiveTab] = useState<"audios" | "counsellors" | "admissions" | "accounts">("admissions");
  const [searchQuery, setSearchQuery] = useState("");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [selectedCounsellorForAudit, setSelectedCounsellorForAudit] = useState<string>("ALL");
  const [admissionsSectionFilter, setAdmissionsSectionFilter] = useState<"all" | "pre_primary" | "primary" | "middle" | "senior">("all");
  const [selectedClassForDetails, setSelectedClassForDetails] = useState<string | null>(null);
  const [confirmedAuditFilter, setConfirmedAuditFilter] = useState<"all" | "with_amount" | "needs_check" | "verified" | "flagged">("all");
  const [isConfirmedAuditOpen, setIsConfirmedAuditOpen] = useState<boolean>(true);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>("2027-2028");
  const [academicYears, setAcademicYears] = useState<string[]>(() => {
    const enqYears = (Array.isArray(enquiries) ? enquiries : [])
      .map(e => (e?.academicYear || "").trim())
      .filter(Boolean);
    return loadSavedAcademicYears(enqYears);
  });

  // Local accounts state initialized from props or storage
  const [localManagementAccounts, setLocalManagementAccounts] = useState<ManagementAccount[]>(() => {
    return (managementAccounts && managementAccounts.length > 0)
      ? managementAccounts
      : loadManagementAccounts();
  });

  const [localCounsellorAccounts, setLocalCounsellorAccounts] = useState<CounsellorAccount[]>(() => {
    return (counsellorAccounts && counsellorAccounts.length > 0)
      ? mergeWithDefaultCounsellorAccounts(counsellorAccounts)
      : loadCounsellorAccounts();
  });

  const [allowCounsellorMultiDelete, setAllowCounsellorMultiDeleteState] = useState<boolean>(() => getAllowCounsellorMultiDelete());
  const [allowCounsellorSingleDelete, setAllowCounsellorSingleDeleteState] = useState<boolean>(() => getAllowCounsellorSingleDelete());

  useEffect(() => {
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
    } catch {
      // keep local value cleanly
    }
    return () => {
      if (unsub) unsub();
    };
  }, []);


  useEffect(() => {
    if (managementAccounts && managementAccounts.length > 0) {
      setLocalManagementAccounts(prev => (JSON.stringify(prev) === JSON.stringify(managementAccounts) ? prev : managementAccounts));
    }
  }, [managementAccounts]);

  useEffect(() => {
    if (counsellorAccounts && counsellorAccounts.length > 0) {
      const next = mergeWithDefaultCounsellorAccounts(counsellorAccounts);
      setLocalCounsellorAccounts(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }
  }, [counsellorAccounts]);

  const isCounsellorAccountsControlled = Array.isArray(counsellorAccounts);

  useEffect(() => {
    const updateCounsellorsIfChanged = (next: CounsellorAccount[]) => {
      setLocalCounsellorAccounts(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };

    const handleCounsellorSync = (e?: any) => {
      if (e && "key" in e) {
        if (!e.key || (e.key !== "it_command_counsellor_accounts" && e.key !== "sgs_counsellor_accounts")) {
          return;
        }
      }
      if (e?.detail && Array.isArray(e.detail)) {
        updateCounsellorsIfChanged(mergeWithDefaultCounsellorAccounts(e.detail));
      } else {
        updateCounsellorsIfChanged(loadCounsellorAccounts());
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
              updateCounsellorsIfChanged(mergeWithDefaultCounsellorAccounts(event.data.accounts));
            } else {
              updateCounsellorsIfChanged(loadCounsellorAccounts());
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
                updateCounsellorsIfChanged(merged);
                saveCounsellorAccounts(merged);
              }
            },
            []
          );
        } catch (err) {
          console.warn("Management counsellor Firestore sync error:", err);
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
              updateCounsellorsIfChanged(merged);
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

  // Dismissed Leads & Walk-in Archive state
  const [isDismissedLeadsModalOpen, setIsDismissedLeadsModalOpen] = useState(false);
  const [dismissedEntries, setDismissedEntries] = useState<ParentSelfEntry[]>(() => {
    return loadDismissedParentEntries();
  });

  useEffect(() => {
    let unsubFirestore: (() => void) | undefined;
    if (isFirebaseConfigured()) {
      try {
        unsubFirestore = syncCollection<ParentSelfEntry>(
          "parent_self_entries",
          (items) => {
            if (Array.isArray(items)) {
              const dismissed = items.filter(i =>
                Boolean(
                  i &&
                  i.status === "dismissed" &&
                  (i.studentName?.trim() || i.contactNo?.trim() || i.fatherName?.trim() || i.motherName?.trim())
                )
              );
              const local = loadDismissedParentEntries();
              const map = new Map<string, ParentSelfEntry>();
              local.forEach(e => map.set(e.id, e));
              dismissed.forEach(e => map.set(e.id, e));
              const merged = Array.from(map.values()).sort((a, b) => (b.submittedAt || "").localeCompare(a.submittedAt || ""));
              setDismissedEntries(merged);
            }
          },
          []
        );
      } catch (err) {
        console.warn("Management dismissed leads Firestore sync error:", err);
      }
    }

    const fetchDismissed = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch("/api/parent-self-entry/dismissed");
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            const local = loadDismissedParentEntries();
            const map = new Map<string, ParentSelfEntry>();
            local.forEach(e => map.set(e.id, e));
            json.data.forEach((e: ParentSelfEntry) => map.set(e.id, e));
            const merged = Array.from(map.values()).sort((a, b) => (b.submittedAt || "").localeCompare(a.submittedAt || ""));
            setDismissedEntries(merged);
          }
        }
      } catch {}
    };
    fetchDismissed();
    const interval = setInterval(fetchDismissed, 25000);

    return () => {
      clearInterval(interval);
      if (unsubFirestore) unsubFirestore();
    };
  }, []);

  const handleRestoreDismissedEntry = async (entry: ParentSelfEntry) => {
    const restored: ParentSelfEntry = {
      ...entry,
      status: "pending",
      dismissedAt: undefined,
      dismissedBy: undefined,
      dismissedById: undefined,
      dismissedReason: undefined
    };
    setDismissedEntries(prev => prev.filter(e => e.id !== entry.id));
    removeDismissedParentEntryFromArchive(entry.id);

    try {
      await fetch("/api/parent-self-entry/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id })
      });
    } catch {}

    if (isFirebaseConfigured()) {
      try {
        await saveDocument("parent_self_entries", entry.id, restored);
      } catch {}
    }
    const leadIdLabel = entry.onlineRefNo || (entry.dailyTokenNo ? `Token #${entry.dailyTokenNo}` : entry.id);
    setDeleteToast(`Lead ${leadIdLabel} restored to Active Queue!`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  // Management Account modal states
  const [isMgmtModalOpen, setIsMgmtModalOpen] = useState(false);
  const [mgmtModalMode, setMgmtModalMode] = useState<"create" | "edit">("create");
  const [mgmtFormData, setMgmtFormData] = useState<ManagementAccount>({
    id: "",
    name: "",
    username: "",
    password: "",
    email: "",
    roleTitle: "Academic Director",
    phone: "",
    status: "active",
    createdAt: ""
  });
  const [showMgmtPassword, setShowMgmtPassword] = useState(false);
  const [copiedMgmtId, setCopiedMgmtId] = useState<string | null>(null);

  // Counsellor Account modal states
  const [isCounsellorModalOpen, setIsCounsellorModalOpen] = useState(false);
  const [counsellorModalMode, setCounsellorModalMode] = useState<"create" | "edit">("create");
  const [counsellorFormData, setCounsellorFormData] = useState<CounsellorAccount>({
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
  const [showCounsellorPassword, setShowCounsellorPassword] = useState(false);
  const [copiedCounsellorId, setCopiedCounsellorId] = useState<string | null>(null);

  // In-app Delete Confirmation Modals (Avoids sandboxed iframe window.confirm blocking)
  const [mgmtAccountToDelete, setMgmtAccountToDelete] = useState<ManagementAccount | null>(null);
  const [counsellorAccountToDelete, setCounsellorAccountToDelete] = useState<CounsellorAccount | null>(null);
  const [deleteToast, setDeleteToast] = useState<string | null>(null);

  // Action Handlers for Management Accounts
  const handleOpenCreateMgmt = () => {
    const nextIdx = localManagementAccounts.length + 1;
    const uniqueId = `MGMT-${String(nextIdx).padStart(2, "0")}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    setMgmtFormData({
      id: uniqueId,
      name: "",
      username: `executive${nextIdx}`,
      password: `Executive@${2026 + nextIdx}`,
      email: `mgmt${nextIdx}@birla.edu.in`,
      roleTitle: "Academic Director",
      phone: "+91 99887 00000",
      status: "active",
      createdAt: new Date().toLocaleDateString("en-GB")
    });
    setMgmtModalMode("create");
    setShowMgmtPassword(false);
    setIsMgmtModalOpen(true);
  };

  const handleOpenEditMgmt = (acc: ManagementAccount) => {
    setMgmtFormData({ ...acc });
    setMgmtModalMode("edit");
    setShowMgmtPassword(false);
    setIsMgmtModalOpen(true);
  };

  const handleSaveMgmtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mgmtFormData.name.trim() || !mgmtFormData.username.trim() || !mgmtFormData.password.trim()) {
      alert("Please fill all required fields (Name, Username, Password).");
      return;
    }
    const cleanUser = mgmtFormData.username.trim().toLowerCase();
    const finalAcc: ManagementAccount = {
      ...mgmtFormData,
      name: mgmtFormData.name.trim(),
      username: cleanUser,
      password: mgmtFormData.password.trim(),
      email: mgmtFormData.email.trim() || `${cleanUser}@birla.edu.in`,
      createdAt: mgmtFormData.createdAt || new Date().toLocaleDateString("en-GB")
    };

    // Un-delete this username and ID from deleted tracking so fresh creation is never blocked
    unrecordDeletedManagementAccountId(finalAcc.id, cleanUser);

    setLocalManagementAccounts(prev => {
      const idx = prev.findIndex(a => a.id === finalAcc.id || a.username.toLowerCase() === cleanUser);
      let updated: ManagementAccount[];
      if (idx >= 0) {
        updated = [...prev];
        updated[idx] = finalAcc;
      } else {
        updated = [...prev, finalAcc];
      }
      saveManagementAccounts(updated);
      return updated;
    });

    if (isFirebaseConfigured()) {
      deleteDocument("deleted_management_accounts", (finalAcc.id || "").toLowerCase());
      deleteDocument("deleted_management_accounts", cleanUser);
      saveDocument("management_accounts", finalAcc.id || finalAcc.username, finalAcc);
    }

    fetch("/api/accounts/management", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(finalAcc)
    }).catch(() => {});

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("management_accounts_updated"));
    }

    if (onSaveManagementAccount) {
      onSaveManagementAccount(finalAcc);
    }
    setIsMgmtModalOpen(false);
  };

  const handleToggleMgmtStatus = (acc: ManagementAccount) => {
    const updated: ManagementAccount = {
      ...acc,
      status: acc.status === "active" ? "inactive" : "active"
    };
    setLocalManagementAccounts(prev => {
      const next = prev.map(a => a.id === acc.id ? updated : a);
      saveManagementAccounts(next);
      return next;
    });

    if (isFirebaseConfigured()) {
      saveDocument("management_accounts", updated.id || updated.username, updated);
    }

    fetch("/api/accounts/management", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated)
    }).catch(() => {});

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("management_accounts_updated"));
    }

    if (onSaveManagementAccount) onSaveManagementAccount(updated);
  };

  const handleDeleteMgmtAction = (id: string) => {
    const target = localManagementAccounts.find(a => a.id === id);
    if (target) setMgmtAccountToDelete(target);
  };

  const handleConfirmDeleteMgmt = () => {
    if (!mgmtAccountToDelete) return;
    const target = mgmtAccountToDelete;
    setMgmtAccountToDelete(null);

    recordDeletedManagementAccountId(target.id, target.username);

    setLocalManagementAccounts(prev => {
      const next = prev.filter(a => a.id !== target.id && a.username.toLowerCase() !== target.username.toLowerCase());
      saveManagementAccounts(next);
      return next;
    });

    if (isFirebaseConfigured()) {
      deleteDocument("management_accounts", target.id);
      deleteDocument("management_accounts", target.username.toLowerCase());
      saveDocument("deleted_management_accounts", target.id.toLowerCase(), {
        id: target.id.toLowerCase(),
        username: target.username.toLowerCase(),
        deletedAt: Date.now()
      });
    }

    fetch(`/api/accounts/management/${encodeURIComponent(target.id)}`, {
      method: "DELETE"
    }).catch(() => {});

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("management_accounts_updated"));
    }

    if (onDeleteManagementAccount) onDeleteManagementAccount(target.id);
    setDeleteToast(`Management account "${target.name}" deleted successfully!`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleCopyMgmtCredentials = (acc: ManagementAccount) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const portalUrl = `${origin}/?portal=management`;
    const message = `🏫 *BIRLA OPEN MINDS INTERNATIONAL SCHOOL*\n👑 *Executive Management Portal Access*\n\n👤 *Officer Name:* ${acc.name}\n🆔 *Officer ID:* ${acc.id}\n💼 *Role Title:* ${acc.roleTitle}\n🔑 *Username:* ${acc.username}\n🔐 *Passcode:* ${acc.password}\n\n🌐 *Executive Portal Login Link:*\n${portalUrl}\n\n*(Confidential: Authorized for Board & Directors only)*`;
    navigator.clipboard.writeText(message);
    setCopiedMgmtId(acc.id);
    setTimeout(() => setCopiedMgmtId(null), 3000);
  };

  // Action Handlers for Counsellor Accounts
  const handleOpenCreateCounsellor = () => {
    let maxNum = 0;
    localCounsellorAccounts.forEach(a => {
      const match = a.id?.match(/COUNSELLOR-(\d+)/i) || a.id?.match(/(\d+)$/);
      if (match) {
        const n = parseInt(match[1] || match[0], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });
    const nextIdx = maxNum + 1;
    const colorPalette = ["#EA580C", "#2563EB", "#059669", "#7C3AED", "#DB2777", "#0284C7", "#D97706", "#0D9488", "#4F46E5", "#E11D48"];
    setCounsellorFormData({
      id: `COUNSELLOR-${String(nextIdx).padStart(2, "0")}`,
      name: "",
      username: "",
      password: "",
      email: "",
      phone: "+91 98765 00000",
      roleTitle: "Admissions Counsellor",
      assignedGrades: "All Grades",
      status: "active",
      color: colorPalette[(nextIdx - 1) % colorPalette.length],
      createdAt: new Date().toLocaleDateString("en-GB")
    });
    setCounsellorModalMode("create");
    setShowCounsellorPassword(false);
    setIsCounsellorModalOpen(true);
  };

  const handleOpenEditCounsellor = (acc: CounsellorAccount) => {
    setCounsellorFormData({ ...acc });
    setCounsellorModalMode("edit");
    setShowCounsellorPassword(false);
    setIsCounsellorModalOpen(true);
  };

  const handleSaveCounsellorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!counsellorFormData.name.trim() || !counsellorFormData.username.trim() || !counsellorFormData.password.trim()) {
      alert("Please fill all required fields (Name, Username, Password).");
      return;
    }
    const cleanUser = counsellorFormData.username.trim().toLowerCase();

    // Check for duplicate username
    if (counsellorModalMode === "create") {
      const existingUser = localCounsellorAccounts.find(a => a.username.toLowerCase() === cleanUser);
      if (existingUser) {
        alert(`❌ The username "${cleanUser}" is already taken by "${existingUser.name}" (${existingUser.id})!\n\nPlease choose a unique username so login credentials do not conflict.`);
        return;
      }

      // Guaranteed non-colliding ID
      let maxNum = 0;
      localCounsellorAccounts.forEach(a => {
        const match = a.id?.match(/COUNSELLOR-(\d+)/i) || a.id?.match(/(\d+)$/);
        if (match) {
          const n = parseInt(match[1] || match[0], 10);
          if (!isNaN(n) && n > maxNum) maxNum = n;
        }
      });
      const finalId = `COUNSELLOR-${String(maxNum + 1).padStart(2, "0")}`;

      const finalAcc: CounsellorAccount = {
        ...counsellorFormData,
        id: finalId,
        name: counsellorFormData.name.trim(),
        username: cleanUser,
        password: counsellorFormData.password.trim(),
        email: counsellorFormData.email.trim() || `${cleanUser}.counsellor@birlainstitute.edu.in`,
        createdAt: counsellorFormData.createdAt || new Date().toLocaleDateString("en-GB")
      };

      unrecordDeletedCounsellorAccountId(finalAcc.id, finalAcc.username);

      setLocalCounsellorAccounts(prev => {
        const nextList = [...prev.filter(a => a.id !== finalAcc.id), finalAcc];
        const merged = mergeWithDefaultCounsellorAccounts(nextList);
        saveCounsellorAccounts(merged);
        return merged;
      });

      if (isFirebaseConfigured()) {
        deleteDocument("deleted_counsellor_accounts", (finalAcc.id || "").toLowerCase());
        deleteDocument("deleted_counsellor_accounts", cleanUser);
        saveDocument("counsellor_accounts", finalAcc.id, finalAcc);
      }

      fetch("/api/accounts/counsellor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(finalAcc)
      }).catch(() => {});

      if (onSaveCounsellorAccount) onSaveCounsellorAccount(finalAcc);
      setDeleteToast(`✓ New Counsellor account "${finalAcc.name}" (Username: ${finalAcc.username}) created successfully!`);
      setTimeout(() => setDeleteToast(null), 3500);
      setIsCounsellorModalOpen(false);
    } else {
      // EDIT MODE: Match strictly by ID
      const targetId = counsellorFormData.id;
      const userConflict = localCounsellorAccounts.find(
        a => a.id !== targetId && a.username.toLowerCase() === cleanUser
      );
      if (userConflict) {
        alert(`❌ The username "${cleanUser}" is already in use by "${userConflict.name}" (${userConflict.id})!\n\nPlease choose a different username.`);
        return;
      }

      const finalAcc: CounsellorAccount = {
        ...counsellorFormData,
        id: targetId,
        name: counsellorFormData.name.trim(),
        username: cleanUser,
        password: counsellorFormData.password.trim(),
        email: counsellorFormData.email.trim() || `${cleanUser}.counsellor@birlainstitute.edu.in`,
        createdAt: counsellorFormData.createdAt || new Date().toLocaleDateString("en-GB")
      };

      unrecordDeletedCounsellorAccountId(finalAcc.id, finalAcc.username);

      setLocalCounsellorAccounts(prev => {
        const nextList = prev.map(a => a.id === targetId ? finalAcc : a);
        const merged = mergeWithDefaultCounsellorAccounts(nextList);
        saveCounsellorAccounts(merged);
        return merged;
      });

      if (isFirebaseConfigured()) {
        saveDocument("counsellor_accounts", finalAcc.id, finalAcc);
      }

      fetch("/api/accounts/counsellor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(finalAcc)
      }).catch(() => {});

      if (onSaveCounsellorAccount) onSaveCounsellorAccount(finalAcc);
      setDeleteToast(`✓ Counsellor account "${finalAcc.name}" (${finalAcc.username}) updated successfully!`);
      setTimeout(() => setDeleteToast(null), 3500);
      setIsCounsellorModalOpen(false);
    }
  };

  const handleToggleCounsellorStatus = (acc: CounsellorAccount) => {
    const updated: CounsellorAccount = {
      ...acc,
      status: acc.status === "active" ? "inactive" : "active"
    };
    setLocalCounsellorAccounts(prev => {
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
    if (onSaveCounsellorAccount) onSaveCounsellorAccount(updated);
  };

  const handleDeleteCounsellorAction = (id: string) => {
    const target = localCounsellorAccounts.find(a => a.id === id);
    if (target) setCounsellorAccountToDelete(target);
  };

  const handleConfirmDeleteCounsellor = () => {
    if (!counsellorAccountToDelete) return;
    const target = counsellorAccountToDelete;
    setCounsellorAccountToDelete(null);
    recordDeletedCounsellorAccountId(target.id, target.username);
    setLocalCounsellorAccounts(prev => {
      const next = prev.filter(a => a.id !== target.id && a.username.toLowerCase() !== target.username.toLowerCase());
      saveCounsellorAccounts(next);
      return next;
    });
    if (isFirebaseConfigured()) {
      deleteDocument("counsellor_accounts", target.id);
      saveDocument("deleted_counsellor_accounts", target.id.toLowerCase(), {
        id: target.id.toLowerCase(),
        username: target.username.toLowerCase(),
        deletedAt: Date.now()
      });
    }
    fetch(`/api/accounts/counsellor/${encodeURIComponent(target.id)}`, {
      method: "DELETE"
    }).catch(() => {});
    if (onDeleteCounsellorAccount) onDeleteCounsellorAccount(target.id);
    setDeleteToast(`Counsellor account "${target.name}" deleted successfully! All enquiries and performance metrics remain intact.`);
    setTimeout(() => setDeleteToast(null), 3500);
  };

  const handleCopyCounsellorCredentials = (acc: CounsellorAccount) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const portalUrl = `${origin}/?portal=counsellor`;
    const message = `🏫 *BIRLA OPEN MINDS INTERNATIONAL SCHOOL*\n🎓 *Admissions Counsellor Portal Access*\n\n👤 *Staff Name:* ${acc.name}\n🆔 *Counsellor ID:* ${acc.id}\n💼 *Designation:* ${acc.roleTitle}\n🔑 *Username:* ${acc.username}\n🔐 *Password:* ${acc.password}\n\n🌐 *Portal Login Link:*\n${portalUrl}\n\n*(Note: Keep password secure. Only your assigned parent enquiries will be shown.)*`;
    navigator.clipboard.writeText(message);
    setCopiedCounsellorId(acc.id);
    setTimeout(() => setCopiedCounsellorId(null), 3000);
  };

  // Safe enquiries source with deleted IDs filtered out & linked sibling audio hydration
  const safeEnquiries = useMemo(() => {
    const rawList = Array.isArray(enquiries) ? enquiries : [];
    const deletedSet = new Set(getDeletedEnquiryIds().map(x => x.toLowerCase()));
    const list = rawList.filter(e => {
      if (!e) return false;
      const eId = (e.id || "").toLowerCase();
      const eNo = (e.enquiryNo || "").toLowerCase();
      return (!eId || !deletedSet.has(eId)) && (!eNo || !deletedSet.has(eNo));
    });
    
    // Audio map by enquiry number & ID for fast linked sibling resolution
    const audioMap = new Map<string, any>();
    list.forEach(e => {
      if (e?.audioRecording && (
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

    return list.map(e => {
      if (!e) return e;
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
        const linkedOther = list.find(o =>
          o && o !== e && (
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
            enquiryNo: e.enquiryNo || e.id,
            studentName: e.studentName,
            isJointSiblingSession: true,
            jointSiblingNames: sharedAudio.jointSiblingNames || `${sharedAudio.studentName || 'Child 1'} & ${e.studentName}`
          }
        };
      }

      return e;
    });
  }, [enquiries]);

  const resolveEnquiryAcademicYear = (enq: CounsellingEnquiry): string => {
    const raw = (enq?.academicYear || "").trim();
    if (raw) {
      const normalized = normalizeAcademicYearInput(raw);
      if (normalized) return normalized;
      const fullRange = raw.match(/(20\d{2})\s*[-/]\s*(20\d{2})/);
      if (fullRange) {
        const start = parseInt(fullRange[1], 10);
        const end = parseInt(fullRange[2], 10);
        if (end > start) return `${start}-${end}`;
      }
      const shortRange = raw.match(/(?:^|[^0-9])(\d{2})\s*[-/]\s*(\d{2})(?:$|[^0-9])/);
      if (shortRange) {
        const start = 2000 + parseInt(shortRange[1], 10);
        const end = 2000 + parseInt(shortRange[2], 10);
        if (end === start + 1) return `${start}-${end}`;
      }
      if (raw.includes("2026")) return "2026-2027";
      if (raw.includes("2027")) return "2027-2028";
      if (raw.includes("2028")) return "2028-2029";
      if (raw.includes("2029")) return "2029-2030";
      return raw;
    }
    const rawNo = (enq?.enquiryNo || enq?.id || "").toUpperCase();
    const noRange = rawNo.match(/(20\d{2})\s*[-/]\s*(20\d{2})/);
    if (noRange) {
      const start = parseInt(noRange[1], 10);
      const end = parseInt(noRange[2], 10);
      if (end > start) return `${start}-${end}`;
    }
    if (/(?:^|[^0-9])29-30(?:$|[^0-9])/.test(rawNo) || /(?:^|[-_])2029(?:$|[-_])/.test(rawNo)) return "2029-2030";
    if (/(?:^|[^0-9])28-29(?:$|[^0-9])/.test(rawNo) || /(?:^|[-_])2028(?:$|[-_])/.test(rawNo)) return "2028-2029";
    if (/(?:^|[^0-9])27-28(?:$|[^0-9])/.test(rawNo) || /(?:^|[-_])2027(?:$|[-_])/.test(rawNo)) return "2027-2028";
    return "2026-2027";
  };

  useEffect(() => {
    const enqYears = safeEnquiries.map(resolveEnquiryAcademicYear);
    setAcademicYears(prev => mergeAcademicYearsList(prev, enqYears));
  }, [safeEnquiries]);

  useEffect(() => {
    const unsub = subscribeAdmissionTargets((_byYear, meta) => {
      if (meta?.academicYears && meta.academicYears.length > 0) {
        setAcademicYears(prev => mergeAcademicYearsList(prev, meta.academicYears));
      }
    });
    return () => unsub();
  }, []);

  const academicYearSummary = useMemo(() => {
    const map: Record<string, { year: string; shortLabel: string; totalLeads: number; confirmed: number; conversionRate: number; confirmedAmount: number }> = {};
    academicYears.forEach(yr => {
      map[yr] = {
        year: yr,
        shortLabel: shortYearLabel(yr),
        totalLeads: 0,
        confirmed: 0,
        conversionRate: 0,
        confirmedAmount: 0
      };
    });
    let allLeads = 0;
    let allConfirmed = 0;
    let allAmount = 0;

    safeEnquiries.forEach(e => {
      const yr = resolveEnquiryAcademicYear(e);
      if (!map[yr]) {
        map[yr] = {
          year: yr,
          shortLabel: shortYearLabel(yr),
          totalLeads: 0,
          confirmed: 0,
          conversionRate: 0,
          confirmedAmount: 0
        };
      }
      map[yr].totalLeads += 1;
      allLeads += 1;
      if (e.admissionStatus === "Admission Confirmed") {
        map[yr].confirmed += 1;
        allConfirmed += 1;
        const amt = Number(e.amountPaid || 0) > 0 ? Number(e.amountPaid) : 0;
        map[yr].confirmedAmount += amt;
        allAmount += amt;
      }
    });

    Object.values(map).forEach(entry => {
      entry.conversionRate = entry.totalLeads > 0 ? Math.round((entry.confirmed / entry.totalLeads) * 100) : 0;
    });

    return {
      byYear: map,
      all: {
        year: "ALL",
        shortLabel: "All Years",
        totalLeads: allLeads,
        confirmed: allConfirmed,
        conversionRate: allLeads > 0 ? Math.round((allConfirmed / allLeads) * 100) : 0,
        confirmedAmount: allAmount
      }
    };
  }, [safeEnquiries, academicYears]);

  const yearFilteredEnquiries = useMemo(() => {
    if (selectedAcademicYear === "ALL") return safeEnquiries;
    return safeEnquiries.filter(e => resolveEnquiryAcademicYear(e) === selectedAcademicYear);
  }, [safeEnquiries, selectedAcademicYear]);

  // KPI Metric Cards Date-Wise Drill-Down State for Executive Management
  type MetricCardType = "total" | "open" | "entrance" | "followup" | "confirmed" | "notInterested";
  const [selectedMetricCard, setSelectedMetricCard] = useState<MetricCardType | null>(null);
  const [metricDatePreset, setMetricDatePreset] = useState<"all" | "today" | "yesterday" | "last7" | "last30" | "thisMonth">("all");
  const [metricDateMode, setMetricDateMode] = useState<"status" | "enquiry">("status");
  const [metricSingleDate, setMetricSingleDate] = useState<string>("");
  const [metricFromDate, setMetricFromDate] = useState<string>("");
  const [metricToDate, setMetricToDate] = useState<string>("");
  const [metricSearchQuery, setMetricSearchQuery] = useState<string>("");
  const [metricClassFilter, setMetricClassFilter] = useState<string>("ALL");
  const [metricAdminCounsellor, setMetricAdminCounsellor] = useState<string>("ALL");

  // Admissions Metric Statistics (100% mutually exclusive buckets summing to total)
  const admissionStats = useMemo(() => {
    const total = yearFilteredEnquiries.length;
    const confirmedList = yearFilteredEnquiries.filter(e => e.admissionStatus === "Admission Confirmed");
    const confirmed = confirmedList.length;
    const confirmedWithAmount = confirmedList.filter(e => Number(e.amountPaid || 0) > 0).length;
    const confirmedZeroAmount = confirmed - confirmedWithAmount;
    const confirmedVerified = confirmedList.filter(e => e.managementVerification === "verified").length;
    const confirmedFlagged = confirmedList.filter(e => e.managementVerification === "flagged").length;
    const totalConfirmedFeeAmount = confirmedList.reduce((sum, e) => sum + (Number(e.amountPaid) > 0 ? Number(e.amountPaid) : 0), 0);
    const applicationTaken = yearFilteredEnquiries.filter(e => e.admissionStatus === "Application Taken").length;
    const testRequired = yearFilteredEnquiries.filter(e => e.admissionStatus === "Entrance Test Required").length;
    const followUp = yearFilteredEnquiries.filter(e => e.admissionStatus === "Follow-up Required" || e.admissionStatus === "Interested").length;
    const notInterested = yearFilteredEnquiries.filter(e => e.admissionStatus === "Not Interested").length;
    const openLeads = yearFilteredEnquiries.filter(
      e =>
        e.admissionStatus !== "Admission Confirmed" &&
        e.admissionStatus !== "Not Interested" &&
        e.admissionStatus !== "Admission Cancelled" &&
        e.admissionStatus !== "Entrance Test Required" &&
        e.admissionStatus !== "Follow-up Required" &&
        e.admissionStatus !== "Interested"
    ).length;
    return {
      total,
      openLeads,
      confirmed,
      confirmedWithAmount,
      confirmedZeroAmount,
      confirmedVerified,
      confirmedFlagged,
      totalConfirmedFeeAmount,
      applicationTaken,
      testRequired,
      followUp,
      notInterested
    };
  }, [yearFilteredEnquiries]);

  const confirmedAdmissionsAuditList = useMemo(() => {
    const confirmed = yearFilteredEnquiries.filter(e => e.admissionStatus === "Admission Confirmed");
    return confirmed.filter(e => {
      const amt = Number(e.amountPaid || 0);
      if (confirmedAuditFilter === "with_amount") return amt > 0;
      if (confirmedAuditFilter === "needs_check") return e.managementVerification !== "verified";
      if (confirmedAuditFilter === "verified") return e.managementVerification === "verified";
      if (confirmedAuditFilter === "flagged") return e.managementVerification === "flagged" || amt <= 0;
      return true;
    });
  }, [yearFilteredEnquiries, confirmedAuditFilter]);

  const handleManagementVerifyConfirm = (enquiry: CounsellingEnquiry, action: "verified" | "flagged" | "revert") => {
    const nowLabel = new Date().toLocaleDateString("en-IN") + " " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const reviewer = userEmail || "Management";
    if (action === "revert") {
      const reasonNote = `[${nowLabel} Management Audit]: Reverted from Confirmed to Follow-up Required (Payment verification failed).`;
      const updated: CounsellingEnquiry = {
        ...enquiry,
        admissionStatus: "Follow-up Required",
        managementVerification: "flagged",
        managementVerifiedAt: nowLabel,
        managementVerifiedBy: reviewer,
        counsellorObservations: enquiry.counsellorObservations
          ? `${enquiry.counsellorObservations}\n${reasonNote}`
          : reasonNote,
        updatedAt: nowLabel
      };
      onSaveEnquiry(updated);
      setDeleteToast(`↩️ ${enquiry.studentName} reverted to Follow-up Required & flagged.`);
      setTimeout(() => setDeleteToast(null), 3500);
      return;
    }

    const updated: CounsellingEnquiry = {
      ...enquiry,
      managementVerification: action,
      managementVerifiedAt: nowLabel,
      managementVerifiedBy: reviewer,
      updatedAt: nowLabel
    };
    onSaveEnquiry(updated);
    setDeleteToast(
      action === "verified"
        ? `✅ Marked ${enquiry.studentName} (${enquiry.enquiryNo}) as Genuine Verified!`
        : `⚠️ Flagged ${enquiry.studentName} (${enquiry.enquiryNo}) for Accounts check.`
    );
    setTimeout(() => setDeleteToast(null), 3500);
  };

  // Date Parsing & Utilities
  const parseEnquiryDateInfo = (dateStr: string) => {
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

  const parseFlexibleDateInfo = (rawStr: string | undefined, assumeDMYWhenAmbiguous = true) => {
    if (!rawStr) return { ymd: "", dmy: "", timestamp: 0 };
    const clean = rawStr.trim().split(/[\sT,]+/)[0]?.replace(/[\/\.]/g, "-") || "";
    const parts = clean.split("-");
    if (parts.length !== 3) return { ymd: "", dmy: "", timestamp: 0 };
    const p0 = parseInt(parts[0], 10);
    const p1 = parseInt(parts[1], 10);
    const p2 = parseInt(parts[2], 10);
    if (isNaN(p0) || isNaN(p1) || isNaN(p2)) return { ymd: "", dmy: "", timestamp: 0 };

    let y = 0;
    let m = 0;
    let d = 0;
    if (parts[0].length === 4) {
      y = p0;
      m = p1;
      d = p2;
    } else if (parts[2].length === 4) {
      y = p2;
      if (p0 > 12) {
        d = p0;
        m = p1;
      } else if (p1 > 12) {
        m = p0;
        d = p1;
      } else if (assumeDMYWhenAmbiguous) {
        d = p0;
        m = p1;
      } else {
        m = p0;
        d = p1;
      }
    }
    if (y < 2000 || m < 1 || m > 12 || d < 1 || d > 31) {
      return { ymd: "", dmy: "", timestamp: 0 };
    }
    const dd = String(d).padStart(2, "0");
    const mm = String(m).padStart(2, "0");
    return {
      ymd: `${y}-${mm}-${dd}`,
      dmy: `${dd}-${mm}-${y}`,
      timestamp: new Date(y, m - 1, d).getTime()
    };
  };

  const getStatusUpdatedDateInfo = (item: CounsellingEnquiry, cardType: MetricCardType | null) => {
    if (cardType === "entrance" && item.entranceTestDate) {
      const parsedTestDate = parseFlexibleDateInfo(item.entranceTestDate, true);
      if (parsedTestDate.ymd) return parsedTestDate;
    }
    const logs = Array.isArray(item.followUpLogs) ? item.followUpLogs : [];
    const targetRegex =
      cardType === "notInterested"
        ? /not interested/i
        : cardType === "entrance"
          ? /entrance test/i
          : /admission confirmed/i;
    for (let i = logs.length - 1; i >= 0; i--) {
      const log = logs[i];
      if (log?.notes && targetRegex.test(log.notes) && log.timestamp) {
        const parsedLog = parseEnquiryDateInfo(log.timestamp);
        if (parsedLog.ymd) return parsedLog;
      }
    }
    if ((cardType === "notInterested" || cardType === "entrance") && item.counsellorObservations) {
      const obsLines = item.counsellorObservations.split("\n");
      for (let i = obsLines.length - 1; i >= 0; i--) {
        const line = obsLines[i];
        if (targetRegex.test(line)) {
          const match = line.match(/\[(\d{1,2}[-\/\.]\d{1,2}[-\/\.]\d{4})/);
          if (match?.[1]) {
            const parsedObs = parseEnquiryDateInfo(match[1]);
            if (parsedObs.ymd) return parsedObs;
          }
        }
      }
    }
    if (typeof item.updatedAtTimestamp === "number" && item.updatedAtTimestamp > 0) {
      const dt = new Date(item.updatedAtTimestamp);
      if (!isNaN(dt.getTime())) {
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, "0");
        const d = String(dt.getDate()).padStart(2, "0");
        return {
          ymd: `${y}-${m}-${d}`,
          dmy: `${d}-${m}-${y}`,
          timestamp: new Date(y, dt.getMonth(), dt.getDate()).getTime()
        };
      }
    }
    if (item.updatedAt) {
      const isSlash = item.updatedAt.includes("/");
      const browserUsesDMY = new Date(2000, 0, 25).toLocaleDateString().startsWith("25");
      const parsedUpd = parseFlexibleDateInfo(item.updatedAt, isSlash ? browserUsesDMY : true);
      if (parsedUpd.ymd) return parsedUpd;
    }
    return parseEnquiryDateInfo(item.date);
  };

  const getTodayYMDStr = (): string => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const getYesterdayYMDStr = (): string => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const getPastDaysYMDStr = (daysAgo: number): string => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const getMonthStartYMDStr = (): string => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-01`;
  };

  const handleCardClick = (cardKey: MetricCardType) => {
    if (selectedMetricCard === cardKey) {
      setSelectedMetricCard(null);
      return;
    }
    setSelectedMetricCard(cardKey);
    setMetricSingleDate("");
    setMetricFromDate("");
    setMetricToDate("");
    setMetricDatePreset("all");
    setMetricDateMode(cardKey === "confirmed" || cardKey === "notInterested" || cardKey === "entrance" ? "status" : "enquiry");
    setMetricSearchQuery("");
    setMetricClassFilter("ALL");
    setMetricAdminCounsellor("ALL");
  };

  const applyDatePreset = (preset: "all" | "today" | "yesterday" | "last7" | "last30" | "thisMonth") => {
    setMetricDatePreset(preset);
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

  // Base enquiries filtered by selected metric card in Management
  const metricBaseEnquiries = useMemo(() => {
    if (!selectedMetricCard) return [];
    let base = yearFilteredEnquiries;
    if (metricAdminCounsellor !== "ALL") {
      base = base.filter(e => 
        e.counsellorId === metricAdminCounsellor || 
        (e.counsellorName && e.counsellorName.toLowerCase().includes(metricAdminCounsellor.toLowerCase()))
      );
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
  }, [yearFilteredEnquiries, selectedMetricCard, metricAdminCounsellor]);

  // Filtered enquiries inside drill-down according to date presets / pickers / search
  const filteredMetricEnquiries = useMemo(() => {
    const useStatusDate = (selectedMetricCard === "confirmed" || selectedMetricCard === "notInterested" || selectedMetricCard === "entrance") && metricDateMode === "status";
    return metricBaseEnquiries.filter(item => {
      const parsed = useStatusDate ? getStatusUpdatedDateInfo(item, selectedMetricCard) : parseEnquiryDateInfo(item.date);

      if (metricSingleDate) {
        if (parsed.ymd !== metricSingleDate && parsed.dmy !== metricSingleDate) return false;
      }
      if (metricFromDate && parsed.ymd && parsed.ymd < metricFromDate) return false;
      if (metricToDate && parsed.ymd && parsed.ymd > metricToDate) return false;
      if (metricClassFilter !== "ALL" && item.applyingForClass !== metricClassFilter) return false;

      if (metricSearchQuery.trim()) {
        const q = metricSearchQuery.toLowerCase();
        const matches = 
          item.studentName?.toLowerCase().includes(q) ||
          item.fatherName?.toLowerCase().includes(q) ||
          item.contactNo?.includes(q) ||
          item.enquiryNo?.toLowerCase().includes(q) ||
          item.counsellorName?.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [metricBaseEnquiries, selectedMetricCard, metricDateMode, metricSingleDate, metricFromDate, metricToDate, metricClassFilter, metricSearchQuery]);

  const handleExportMetricCSV = () => {
    if (filteredMetricEnquiries.length === 0) return;
    const headers = [
      "Enquiry No", "Date", "Student Name", "Class", "Parent Name", 
      "Contact No", "WhatsApp No", "Status", "Entrance Test Result", "Entrance Test Marks", "Entrance Test Feedback", "Entrance Test Date", "Amount Paid (INR)", "Follow-up Remarks", "Management Verification", "Counsellor ID", "Counsellor Name", "Follow-up Date"
    ];
    const rows = filteredMetricEnquiries.map(e => [
      `"${e.enquiryNo || e.id}"`,
      `"${e.date}"`,
      `"${e.studentName}"`,
      `"${e.applyingForClass}"`,
      `"${e.fatherName || e.motherName || ""}"`,
      `"${e.contactNo}"`,
      `"${e.whatsappNo || ""}"`,
      `"${e.admissionStatus}"`,
      `"${e.entranceTestResult || ""}"`,
      `"${(e.entranceTestMarks || "").replace(/"/g, '""')}"`,
      `"${(e.entranceTestFeedback || "").replace(/"/g, '""')}"`,
      `"${e.entranceTestDate || ""}"`,
      `"${e.amountPaid && e.amountPaid > 0 ? e.amountPaid : 0}"`,
      `"${(e.followUpRemarks || "").replace(/"/g, '""')}"`,
      `"${e.managementVerification || "Pending Check"}"`,
      `"${e.counsellorId || ""}"`,
      `"${e.counsellorName || ""}"`,
      `"${e.followUpDate || ""}"`
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `BOMIS_Executive_${selectedMetricCard || "Admissions"}_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Executive High-Level KPI Calculations
  const totalEnquiries = yearFilteredEnquiries.length;
  const confirmedAdmissions = yearFilteredEnquiries.filter(e => e.admissionStatus === "Admission Confirmed").length;
  const inProgressEnquiries = yearFilteredEnquiries.filter(e => e.admissionStatus === "Follow-up Required" || e.admissionStatus === "Application Taken" || e.admissionStatus === "Interested").length;
  const conversionRate = totalEnquiries > 0 ? Math.round((confirmedAdmissions / totalEnquiries) * 100) : 0;

  // Audio Recordings Metrics (Comprehensive check covering local base64, R2, Drive, audio storage keys, and meeting minutes)
  const isAudioEnquiry = (e: CounsellingEnquiry) => Boolean(
    (e.audioRecording && (
      e.audioRecording.audioData ||
      e.audioRecording.storageKey ||
      e.audioRecording.driveFileUrl ||
      e.audioRecording.driveFileId ||
      e.audioRecording.audioUrl ||
      e.audioRecording.fileName ||
      (e.audioRecording.durationSeconds && e.audioRecording.durationSeconds > 0) ||
      e.audioRecording.meetingTextSummary
    )) ||
    (e.momReport && e.momReport.content && e.momReport.content.trim().length > 0) ||
    (e as any).hasAudio
  );

  const recordingsWithAudio = yearFilteredEnquiries.filter(isAudioEnquiry);
  const reviewedAudios = recordingsWithAudio.filter(e => e.audioRecording?.reviewStatus === "Reviewed - Approved");
  const pendingAudios = recordingsWithAudio.filter(e => !e.audioRecording?.reviewStatus || e.audioRecording.reviewStatus === "Pending");
  
  // Calculate Average Quality Star Rating
  const ratedAudios = recordingsWithAudio.filter(e => e.audioRecording?.qualityRating && e.audioRecording.qualityRating > 0);
  const avgRating = ratedAudios.length > 0
    ? (ratedAudios.reduce((acc, curr) => acc + (curr.audioRecording?.qualityRating || 0), 0) / ratedAudios.length).toFixed(1)
    : "4.8";

  // Counsellor Performance Leaderboard Data (Preserves former & deleted accounts + Year-Wise Breakdown!)
  const counsellorLeaderboard = useMemo(() => {
    type YearStat = { totalLeads: number; confirmed: number; amount: number };
    const counsellorMap: { [id: string]: {
      id: string;
      name: string;
      roleTitle: string;
      totalLeads: number;
      confirmed: number;
      confirmedAmountTotal: number;
      confirmedVerified: number;
      confirmedFlagged: number;
      audioSessions: number;
      auditedSessions: number;
      totalStars: number;
      ratedCount: number;
      byYear: Record<string, YearStat>;
      isArchived?: boolean;
    } } = {};

    const createEmptyByYear = () => {
      const rec: Record<string, YearStat> = {};
      academicYears.forEach(yr => {
        rec[yr] = { totalLeads: 0, confirmed: 0, amount: 0 };
      });
      return rec;
    };

    // Seed from active counsellor accounts (excluding obsolete duplicates like R SOWJANYA)
    const cleanedAccounts = cleanAndNormalizeCounsellorAccounts(localCounsellorAccounts);
    cleanedAccounts.forEach(acc => {
      const norm = normalizeCounsellorIdentity(acc.name, acc.id);
      counsellorMap[norm.id] = {
        id: norm.id,
        name: norm.name,
        roleTitle: acc.roleTitle || "Admissions Counsellor",
        totalLeads: 0,
        confirmed: 0,
        confirmedAmountTotal: 0,
        confirmedVerified: 0,
        confirmedFlagged: 0,
        audioSessions: 0,
        auditedSessions: 0,
        totalStars: 0,
        ratedCount: 0,
        byYear: createEmptyByYear(),
        isArchived: false
      };
    });

    // Populate year-by-year breakdown from all safeEnquiries + scoped metrics from yearFilteredEnquiries
    safeEnquiries.forEach(enq => {
      const norm = normalizeCounsellorIdentity(enq.counsellorName, enq.counsellorId);
      const cid = norm.id;
      if (!counsellorMap[cid]) {
        counsellorMap[cid] = {
          id: cid,
          name: norm.name,
          roleTitle: "Admissions Counsellor",
          totalLeads: 0,
          confirmed: 0,
          confirmedAmountTotal: 0,
          confirmedVerified: 0,
          confirmedFlagged: 0,
          audioSessions: 0,
          auditedSessions: 0,
          totalStars: 0,
          ratedCount: 0,
          byYear: createEmptyByYear(),
          isArchived: true
        };
      }

      const yr = resolveEnquiryAcademicYear(enq);
      if (!counsellorMap[cid].byYear[yr]) {
        counsellorMap[cid].byYear[yr] = { totalLeads: 0, confirmed: 0, amount: 0 };
      }
      counsellorMap[cid].byYear[yr].totalLeads += 1;
      if (enq.admissionStatus === "Admission Confirmed") {
        counsellorMap[cid].byYear[yr].confirmed += 1;
        if (Number(enq.amountPaid || 0) > 0) {
          counsellorMap[cid].byYear[yr].amount += Number(enq.amountPaid);
        }
      }

      const inSelectedYear = selectedAcademicYear === "ALL" || yr === selectedAcademicYear;
      if (!inSelectedYear) return;

      counsellorMap[cid].totalLeads += 1;
      if (enq.admissionStatus === "Admission Confirmed") {
        counsellorMap[cid].confirmed += 1;
        if (Number(enq.amountPaid || 0) > 0) {
          counsellorMap[cid].confirmedAmountTotal += Number(enq.amountPaid);
        }
        if (enq.managementVerification === "verified") {
          counsellorMap[cid].confirmedVerified += 1;
        }
        if (enq.managementVerification === "flagged") {
          counsellorMap[cid].confirmedFlagged += 1;
        }
      }
      if (isAudioEnquiry(enq)) {
        counsellorMap[cid].audioSessions += 1;
        if (enq.audioRecording?.reviewStatus === "Reviewed - Approved") {
          counsellorMap[cid].auditedSessions += 1;
        }
        if (enq.audioRecording?.qualityRating && enq.audioRecording.qualityRating > 0) {
          counsellorMap[cid].totalStars += enq.audioRecording.qualityRating;
          counsellorMap[cid].ratedCount += 1;
        }
      }
    });

    return Object.values(counsellorMap).map(c => {
      const convRate = c.totalLeads > 0 ? Math.round((c.confirmed / c.totalLeads) * 100) : 0;
      const cAvgStars = c.ratedCount > 0 ? (c.totalStars / c.ratedCount).toFixed(1) : "5.0";
      return {
        ...c,
        convRate,
        avgStars: cAvgStars
      };
    }).sort((a, b) => b.confirmed - a.confirmed || b.totalLeads - a.totalLeads || b.convRate - a.convRate);
  }, [safeEnquiries, localCounsellorAccounts, selectedAcademicYear, academicYears]);

  const leaderboardTotals = useMemo(() => {
    const byYear: Record<string, { totalLeads: number; confirmed: number; amount: number }> = {};
    academicYears.forEach(yr => {
      byYear[yr] = { totalLeads: 0, confirmed: 0, amount: 0 };
    });
    let totalLeads = 0;
    let confirmed = 0;
    let confirmedAmountTotal = 0;
    let audioSessions = 0;

    counsellorLeaderboard.forEach(c => {
      totalLeads += c.totalLeads;
      confirmed += c.confirmed;
      confirmedAmountTotal += c.confirmedAmountTotal;
      audioSessions += c.audioSessions;
      Object.entries(c.byYear).forEach(([yr, st]) => {
        if (!byYear[yr]) byYear[yr] = { totalLeads: 0, confirmed: 0, amount: 0 };
        byYear[yr].totalLeads += st.totalLeads;
        byYear[yr].confirmed += st.confirmed;
        byYear[yr].amount += st.amount;
      });
    });

    return {
      totalLeads,
      confirmed,
      confirmedAmountTotal,
      audioSessions,
      convRate: totalLeads > 0 ? Math.round((confirmed / totalLeads) * 100) : 0,
      byYear
    };
  }, [counsellorLeaderboard, academicYears]);

  const comparisonAcademicYears = useMemo(() => {
    return academicYears.filter(yr => {
      const st = academicYearSummary.byYear[yr];
      return yr === "2026-2027" || yr === "2027-2028" || (st && st.totalLeads > 0);
    });
  }, [academicYears, academicYearSummary]);

  const handleExportCounsellorReportCSV = () => {
    const headers = [
      "Rank",
      "Counsellor Name",
      "Staff ID",
      `Scope (${selectedAcademicYear === "ALL" ? "All Years" : selectedAcademicYear}) Leads`,
      `Scope Confirmed Admissions`,
      "Conversion Rate (%)",
      "Fee Collected (INR)",
      ...comparisonAcademicYears.flatMap(yr => [
        `AY ${yr} Enquiries`,
        `AY ${yr} Confirmed Admissions`,
        `AY ${yr} Fee Collected (INR)`
      ]),
      "Audio Sessions",
      "Quality Rating"
    ];

    const rows = counsellorLeaderboard.map((c, idx) => [
      idx + 1,
      `"${c.name}"`,
      `"${c.id}"`,
      c.totalLeads,
      c.confirmed,
      `${c.convRate}%`,
      c.confirmedAmountTotal,
      ...comparisonAcademicYears.flatMap(yr => {
        const yst = c.byYear[yr] || { totalLeads: 0, confirmed: 0, amount: 0 };
        return [yst.totalLeads, yst.confirmed, yst.amount];
      }),
      c.audioSessions,
      c.avgStars
    ]);

    rows.push([
      "\"TOTAL\"",
      `"All Counsellors (${counsellorLeaderboard.length})"`,
      "\"\"",
      leaderboardTotals.totalLeads,
      leaderboardTotals.confirmed,
      `${leaderboardTotals.convRate}%`,
      leaderboardTotals.confirmedAmountTotal,
      ...comparisonAcademicYears.flatMap(yr => {
        const yst = leaderboardTotals.byYear[yr] || { totalLeads: 0, confirmed: 0, amount: 0 };
        return [yst.totalLeads, yst.confirmed, yst.amount];
      }),
      leaderboardTotals.audioSessions,
      "\"\""
    ] as any);

    const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csv));
    const yrTag = selectedAcademicYear === "ALL" ? "All_Years" : selectedAcademicYear;
    link.setAttribute("download", `BOMIS_Counsellor_Admission_Report_${yrTag}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportCounsellorReportPDF = () => {
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const nowStr = new Date().toLocaleDateString("en-GB");
    const timeStr = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    const scopeLabel = selectedAcademicYear === "ALL" ? "All Academic Years (Year-Wise Comparison)" : `Academic Year ${selectedAcademicYear}`;

    pdf.setFillColor(30, 27, 75);
    pdf.rect(0, 0, 297, 26, "F");

    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text("BIRLA OPEN MINDS INTERNATIONAL SCHOOL", 14, 11);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9.5);
    pdf.text(`Super Admin — Counsellor Academic Year Admission Report (${scopeLabel})`, 14, 18.5);

    pdf.setFontSize(8.5);
    pdf.setTextColor(203, 213, 225);
    pdf.text(`Generated: ${nowStr} ${timeStr}`, 283, 11, { align: "right" });
    pdf.text(`Reviewed By: ${userEmail} (${userRole})`, 283, 18.5, { align: "right" });

    let cursorY = 33;
    const summaryCards = [
      ...comparisonAcademicYears.map(yr => {
        const s = academicYearSummary.byYear[yr] || { totalLeads: 0, confirmed: 0, conversionRate: 0, confirmedAmount: 0 };
        return {
          title: `AY ${yr} TOTAL`,
          val: `${s.confirmed} Confirmed`,
          sub: `${s.totalLeads} Leads · ${s.conversionRate}% · Rs.${s.confirmedAmount.toLocaleString("en-IN")}`
        };
      }),
      {
        title: selectedAcademicYear === "ALL" ? "COMBINED ALL YEARS" : `SELECTED (${selectedAcademicYear})`,
        val: `${leaderboardTotals.confirmed} Confirmed`,
        sub: `${leaderboardTotals.totalLeads} Leads · ${leaderboardTotals.convRate}% Conv.`
      }
    ];

    const cardCount = Math.max(1, summaryCards.length);
    const gap = 4;
    const cardW = (269 - gap * (cardCount - 1)) / cardCount;
    summaryCards.forEach((c, idx) => {
      const x = 14 + idx * (cardW + gap);
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(203, 213, 225);
      pdf.roundedRect(x, cursorY, cardW, 17, 2, 2, "FD");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.5);
      pdf.setTextColor(79, 70, 229);
      pdf.text(c.title, x + 3, cursorY + 5);
      pdf.setFontSize(11);
      pdf.setTextColor(15, 23, 42);
      pdf.text(c.val, x + 3, cursorY + 10.5);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      pdf.setTextColor(100, 116, 139);
      pdf.text(c.sub, x + 3, cursorY + 14.8);
    });

    cursorY += 23;

    const headRow = [
      "#",
      "Counsellor",
      "Staff ID",
      ...(selectedAcademicYear === "ALL"
        ? comparisonAcademicYears.map(yr => `AY ${shortYearLabel(yr)}\n(Conf / Leads)`)
        : []),
      selectedAcademicYear === "ALL" ? "Total Leads" : `${shortYearLabel(selectedAcademicYear)} Leads`,
      selectedAcademicYear === "ALL" ? "Total Conf." : `${shortYearLabel(selectedAcademicYear)} Conf.`,
      "Conv. %",
      "Fee Collected (INR)",
      "Audits"
    ];

    const bodyRows = counsellorLeaderboard.map((c, idx) => [
      String(idx + 1),
      c.name,
      c.id,
      ...(selectedAcademicYear === "ALL"
        ? comparisonAcademicYears.map(yr => {
            const st = c.byYear[yr] || { totalLeads: 0, confirmed: 0 };
            return `${st.confirmed} / ${st.totalLeads}`;
          })
        : []),
      String(c.totalLeads),
      String(c.confirmed),
      `${c.convRate}%`,
      `Rs. ${c.confirmedAmountTotal.toLocaleString("en-IN")}`,
      `${c.audioSessions} (${c.avgStars}*)`
    ]);

    const footRow = [
      "",
      "TOTAL SCHOOL",
      `${counsellorLeaderboard.length} Staff`,
      ...(selectedAcademicYear === "ALL"
        ? comparisonAcademicYears.map(yr => {
            const st = leaderboardTotals.byYear[yr] || { totalLeads: 0, confirmed: 0 };
            return `${st.confirmed} / ${st.totalLeads}`;
          })
        : []),
      String(leaderboardTotals.totalLeads),
      String(leaderboardTotals.confirmed),
      `${leaderboardTotals.convRate}%`,
      `Rs. ${leaderboardTotals.confirmedAmountTotal.toLocaleString("en-IN")}`,
      String(leaderboardTotals.audioSessions)
    ];

    autoTable(pdf, {
      head: [headRow],
      body: bodyRows,
      foot: [footRow],
      startY: cursorY,
      theme: "grid",
      styles: {
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        halign: "center",
        valign: "middle"
      },
      headStyles: {
        fillColor: [30, 27, 75],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 8
      },
      footStyles: {
        fillColor: [238, 242, 255],
        textColor: [30, 27, 75],
        fontStyle: "bold",
        fontSize: 8.5
      },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { halign: "left", fontStyle: "bold" }
      }
    });

    const yrTag = selectedAcademicYear === "ALL" ? "All_Years" : selectedAcademicYear;
    pdf.save(`BOMIS_Counsellor_Year_Report_${yrTag}_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  // Export Executive Summary TXT
  const handleExportExecutiveReport = () => {
    const yearBreakLines = comparisonAcademicYears.map(yr => {
      const s = academicYearSummary.byYear[yr] || { totalLeads: 0, confirmed: 0, conversionRate: 0, confirmedAmount: 0 };
      return `• AY ${yr} : ${s.confirmed} Confirmed Admissions / ${s.totalLeads} Total Enquiries (${s.conversionRate}% conv. | ₹${s.confirmedAmount.toLocaleString("en-IN")})`;
    }).join("\n");

    const reportText = `================================================================================
BIRLA OPEN MINDS INTERNATIONAL SCHOOL
EXECUTIVE MANAGEMENT ADMISSIONS & QUALITY AUDIT REPORT
================================================================================
Report Generated Date : ${new Date().toLocaleString()}
Executive Reviewer    : ${userEmail} (${userRole})
Academic Year Scope   : ${selectedAcademicYear === "ALL" ? "All Academic Years Combined" : selectedAcademicYear}
--------------------------------------------------------------------------------

[1. ACADEMIC YEAR-WISE TOTAL ADMISSIONS SUMMARY]
${yearBreakLines}

[2. SELECTED SCOPE HIGH-LEVEL ADMISSIONS KPI]
• Total Parent Enquiries Logged : ${totalEnquiries}
• Confirmed Admissions Closed   : ${confirmedAdmissions}
• In-Progress / Follow-up Leads : ${inProgressEnquiries}
• Overall Conversion Ratio      : ${conversionRate}%

[3. VOICE RECORDING QUALITY AUDIT SUMMARY]
• Total Counselling Audio Files : ${recordingsWithAudio.length}
• Executive Audited & Approved  : ${reviewedAudios.length}
• Pending Management Review     : ${pendingAudios.length}
• Average Counsellor Star Rating: ${avgRating} / 5.0 Stars

[4. COUNSELLOR PERFORMANCE LEADERBOARD]
${counsellorLeaderboard.map((c, i) => {
  const perYear = comparisonAcademicYears
    .map(yr => `AY ${shortYearLabel(yr)}: ${c.byYear[yr]?.confirmed || 0}/${c.byYear[yr]?.totalLeads || 0}`)
    .join(" | ");
  return `#${i + 1} ${c.name} (${c.id})
   - Scope Total Leads: ${c.totalLeads} | Confirmed: ${c.confirmed} | Conversion: ${c.convRate}% | Fee: ₹${c.confirmedAmountTotal.toLocaleString("en-IN")}
   - Year Breakdown: ${perYear}
   - Audio Sessions: ${c.audioSessions} | Quality Stars: ${c.avgStars} / 5.0`;
}).join("\n\n")}

================================================================================
CONFIDENTIAL - FOR BOARD OF DIRECTORS & PRINCIPAL REVIEW ONLY
================================================================================`;

    const blob = new Blob([reportText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const yrTag = selectedAcademicYear === "ALL" ? "All_Years" : selectedAcademicYear;
    link.download = `BOMIS_Executive_Management_Report_${yrTag}_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans p-4 md:p-6 space-y-6">
      {/* EXECUTIVE HEADER */}
      <div className="sticky top-0 z-50 -mt-4 -mx-4 md:-mt-6 md:-mx-6 mb-6 bg-gradient-to-r from-[#FFF4E6] via-white to-[#FFF7ED] dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 text-[#1C0D06] dark:text-white rounded-b-2xl px-4 py-3 md:px-5 md:py-3.5 shadow-md border-b-2 border-[#F3C89B] dark:border-slate-800 backdrop-blur-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center min-w-0">
          <h1 className="text-lg xl:text-xl font-black tracking-tight text-[#800020] dark:text-white whitespace-nowrap truncate">
            Birla Open Minds International School
          </h1>
        </div>

        {/* Executive Actions */}
        <div className="flex items-center gap-2 flex-wrap lg:flex-nowrap shrink-0 self-start lg:self-auto">
          {onSyncRefresh && (
            <button
              type="button"
              onClick={onSyncRefresh}
              className="px-2.5 py-1.5 bg-white hover:bg-[#FFF0DB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#800020] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
              title="Refresh Executive Management Data & Stay on Page"
            >
              <RefreshCw size={13} className="text-[#800020] dark:text-orange-400 shrink-0" />
              <span>Refresh Dept</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              window.location.href = "/?portal=counsellor";
            }}
            className="px-2.5 py-1.5 bg-white hover:bg-[#FFF0DB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#800020] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
            title="Switch to Admissions Counselling Portal"
          >
            <GraduationCap size={13} className="text-[#800020] dark:text-orange-400 shrink-0" />
            <span>Counselling Dept</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDismissedLeadsModalOpen(true)}
            className="px-2.5 py-1.5 bg-white hover:bg-[#FFF0DB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#800020] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
            title="View Archived & Dismissed Leads across Online and Walk-ins"
          >
            <FolderArchive size={13} className="text-[#800020] dark:text-orange-400 shrink-0" />
            <span>Dismissed Leads ({dismissedEntries.length})</span>
          </button>

          <button
            type="button"
            onClick={handleExportExecutiveReport}
            className="px-2.5 py-1.5 bg-white hover:bg-[#FFF0DB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#800020] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
          >
            <Download size={13} className="text-[#800020] dark:text-orange-400 shrink-0" />
            <span>Export Executive Report (.txt)</span>
          </button>

          {toggleTheme && (
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 bg-white hover:bg-[#FFF0DB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#800020] dark:text-slate-200 rounded-xl border border-[#F3C89B] dark:border-slate-700 transition-all shadow-xs cursor-pointer shrink-0"
              title="Toggle Theme"
            >
              {theme === "dark" ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} className="text-[#800020]" />}
            </button>
          )}

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="px-2.5 py-1.5 bg-white hover:bg-[#FFF0DB] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#800020] dark:text-slate-200 border border-[#F3C89B] dark:border-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
            >
              <LogOut size={13} className="text-[#800020] dark:text-orange-400 shrink-0" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </div>

      {/* EXECUTIVE ADMISSIONS PIPELINE - 5 INTERACTIVE DATE METRIC CARDS */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
              📊 Admissions Pipeline — Interactive Date-Wise Metrics
            </h2>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-900">
              {selectedAcademicYear === "ALL" ? "All Years Combined" : `AY ${selectedAcademicYear}`}
            </span>
          </div>

          {/* Academic Year Global Report Switcher */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
              Academic Year:
            </span>
            <button
              type="button"
              onClick={() => setSelectedAcademicYear("ALL")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
                selectedAcademicYear === "ALL"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-slate-900 shadow-xs"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
              }`}
            >
              All Years ({academicYearSummary.all.confirmed}/{academicYearSummary.all.totalLeads})
            </button>
            {comparisonAcademicYears.filter(yr => yr !== "2026-2027").map(yr => {
              const info = academicYearSummary.byYear[yr] || { confirmed: 0, totalLeads: 0 };
              const active = selectedAcademicYear === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedAcademicYear(yr)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 border whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span>AY {yr}</span>
                  <span className={`text-[10px] font-mono tabular-nums ${active ? "text-indigo-100" : "text-slate-400"}`}>
                    ({info.confirmed}/{info.totalLeads})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {/* Card 1: Total Enquiries */}
          <button
            type="button"
            onClick={() => handleCardClick("total")}
            className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
              selectedMetricCard === "total"
                ? "bg-blue-50/90 dark:bg-blue-950/50 border-blue-500 ring-2 ring-blue-500/20 shadow-md"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-400"
            }`}
            title="Click to view Date-wise Total Enquiries breakdown"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
              <span className="group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                Total Enquiries
              </span>
              <Users size={16} className="text-blue-500 group-hover:scale-110 transition-transform" />
            </div>
            <div className="flex items-baseline justify-between mt-2">
              <p className="text-2xl font-black text-slate-800 dark:text-white">{admissionStats.total}</p>
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-blue-600 dark:text-blue-400 font-bold">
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
                ? "bg-sky-50/90 dark:bg-sky-950/50 border-sky-500 ring-2 ring-sky-500/20 shadow-md"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-sky-400"
            }`}
            title="Click to view Date-wise Open Leads (Pending Decision)"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
              <span className="group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">Open Leads</span>
              <Inbox size={16} className="text-sky-500 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-2 tabular-nums">{admissionStats.openLeads}</p>
            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-sky-600 dark:text-sky-400 font-bold">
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
                ? "bg-purple-50/90 dark:bg-purple-950/50 border-purple-500 ring-2 ring-purple-500/20 shadow-md"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-purple-400"
            }`}
            title="Click to view Date-wise Entrance Tests Scheduled & Required"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
              <span className="group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors">Entrance Test</span>
              <GraduationCap size={16} className="text-purple-500 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-2 tabular-nums">{admissionStats.testRequired}</p>
            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-purple-600 dark:text-purple-400 font-bold">
              <span>📅 Date Breakdown</span>
              <span>→</span>
            </div>
          </button>

          {/* Card 3: Follow-up Due */}
          <button
            type="button"
            onClick={() => handleCardClick("followup")}
            className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
              selectedMetricCard === "followup"
                ? "bg-orange-50/90 dark:bg-orange-950/50 border-orange-500 ring-2 ring-orange-500/20 shadow-md"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-orange-400"
            }`}
            title="Click to view Date-wise Follow-up Due & Hot Leads"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
              <span className="group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">Follow-up Due</span>
              <Clock size={16} className="text-orange-500 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-2xl font-black text-orange-600 dark:text-orange-400 mt-2">{admissionStats.followUp}</p>
            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-orange-600 dark:text-orange-400 font-bold">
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
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-400"
            }`}
            title="Click to view Date-wise Confirmed Admissions"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
              <span className="group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">Confirmed</span>
              <CheckCircle2 size={16} className="text-emerald-500 group-hover:scale-110 transition-transform" />
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-2">
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">{admissionStats.confirmed}</p>
              <span className="text-[11px] font-mono font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800 tabular-nums">
                ₹{admissionStats.totalConfirmedFeeAmount.toLocaleString("en-IN")}
              </span>
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px] font-bold">
              <span className="text-emerald-600 dark:text-emerald-400">
                ✓ {admissionStats.confirmedWithAmount} Paid • ⚠ {admissionStats.confirmedZeroAmount} ₹0
              </span>
              <span className="text-emerald-600 dark:text-emerald-400">→</span>
            </div>
          </button>

          {/* Card 6: Not Interested */}
          <button
            type="button"
            onClick={() => handleCardClick("notInterested")}
            className={`text-left p-4 rounded-xl border shadow-sm transition-all duration-200 cursor-pointer group hover:-translate-y-0.5 hover:shadow-md ${
              selectedMetricCard === "notInterested"
                ? "bg-rose-50/90 dark:bg-rose-950/50 border-rose-500 ring-2 ring-rose-500/20 shadow-md"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-rose-400"
            }`}
            title="Click to view Date-wise Not Interested Enquiries"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
              <span className="group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors">Not Interested</span>
              <XCircle size={16} className="text-rose-500 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2 tabular-nums">{admissionStats.notInterested}</p>
            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-rose-600 dark:text-rose-400 font-bold">
              <span>📅 Date Breakdown</span>
              <span>→</span>
            </div>
          </button>
        </div>
      </div>

      {/* CONFIRMED ADMISSIONS — FEE PAYMENT & COUNSELLOR REMARKS AUDIT SNAPSHOT */}
      {admissionStats.confirmed > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-[#F3C89B] dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 bg-gradient-to-r from-[#FFF6EC] via-white to-[#FFF8F0] dark:from-slate-900 dark:to-slate-900 border-b border-[#F3C89B] dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#C2410C] text-white flex items-center justify-center shrink-0 shadow-xs">
                <ShieldCheck size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-black text-[#1C0D06] dark:text-white tracking-tight">
                    Confirmed Admissions — Fee &amp; Remarks Audit
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10px] font-black font-mono border border-emerald-300 dark:border-emerald-800 tabular-nums">
                    Total Fee: ₹{admissionStats.totalConfirmedFeeAmount.toLocaleString("en-IN")}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[#FFE6CC] dark:bg-slate-800 text-[#7F1D1D] dark:text-orange-300 text-[10px] font-black border border-[#F3C89B] dark:border-slate-700">
                    {admissionStats.confirmedVerified} Verified • {admissionStats.confirmedZeroAmount} ₹0 / Legacy
                  </span>
                </div>
                <p className="text-[11px] font-medium text-[#5C2B10] dark:text-slate-400">
                  Instantly inspect Amount Paid (₹) and Counsellor Remarks for every confirmed admission. Mark Genuine or Flag if payment does not match Accounts.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { key: "all", label: `All (${admissionStats.confirmed})` },
                { key: "with_amount", label: `With Fee ₹ (${admissionStats.confirmedWithAmount})` },
                { key: "needs_check", label: `Pending Check (${admissionStats.confirmed - admissionStats.confirmedVerified})` },
                { key: "verified", label: `✓ Genuine (${admissionStats.confirmedVerified})` }
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setConfirmedAuditFilter(tab.key as any);
                    setIsConfirmedAuditOpen(true);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all cursor-pointer ${
                    confirmedAuditFilter === tab.key
                      ? "bg-[#C2410C] text-white border-[#9A3412] shadow-2xs"
                      : "bg-[#FFF6EC] hover:bg-[#FFE6CC] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#2B1004] dark:text-slate-300 border-[#F3C89B] dark:border-slate-700"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsConfirmedAuditOpen(prev => !prev)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-[#E5B88B] dark:border-slate-700 text-[#7F1D1D] dark:text-slate-300 hover:bg-[#FFF6EC] cursor-pointer"
              >
                {isConfirmedAuditOpen ? "Hide List" : "Show List"}
              </button>
            </div>
          </div>

          {isConfirmedAuditOpen && (
            <div className="overflow-x-auto max-h-[290px] custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FCEBD9] dark:bg-slate-800/80 sticky top-0 z-10 text-[10px] font-black uppercase text-[#4A1C07] dark:text-slate-300 border-b border-[#F3C89B] dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3.5">Enquiry &amp; Date</th>
                    <th className="py-2.5 px-3.5">Student &amp; Class</th>
                    <th className="py-2.5 px-3.5">Counsellor</th>
                    <th className="py-2.5 px-3.5">Amount Paid (₹)</th>
                    <th className="py-2.5 px-3.5">Counsellor Remarks</th>
                    <th className="py-2.5 px-3.5 text-right">Management Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5DEC2] dark:divide-slate-800">
                  {confirmedAdmissionsAuditList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-xs font-semibold text-[#5C2B10] dark:text-slate-400">
                        No confirmed admissions match this filter.
                      </td>
                    </tr>
                  ) : (
                    confirmedAdmissionsAuditList.map((enq) => {
                      const amt = Number(enq.amountPaid || 0);
                      return (
                        <tr key={`audit-confirm-${enq.id}`} className="hover:bg-[#FFF8F0] dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-2.5 px-3.5 align-top">
                            <div className="font-mono font-black text-[#1C0D06] dark:text-white">{enq.enquiryNo || enq.id}</div>
                            <div className="text-[10px] font-semibold text-[#5C2B10] dark:text-slate-400">{enq.date}</div>
                          </td>
                          <td className="py-2.5 px-3.5 align-top">
                            <div className="font-black text-[#1C0D06] dark:text-white">{enq.studentName}</div>
                            <div className="text-[10px] font-semibold text-[#5C2B10] dark:text-slate-400">{enq.applyingForClass} • {enq.contactNo}</div>
                          </td>
                          <td className="py-2.5 px-3.5 align-top">
                            <div className="font-bold text-[#2B1004] dark:text-slate-200">{enq.counsellorName || "—"}</div>
                            <div className="text-[10px] font-mono text-[#9A3412] dark:text-orange-400">{enq.counsellorId || ""}</div>
                          </td>
                          <td className="py-2.5 px-3.5 align-top">
                            {amt > 0 ? (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 font-mono font-black text-xs tabular-nums">
                                ₹{amt.toLocaleString("en-IN")}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 font-bold text-[10px]">
                                ⚠ ₹0 / Legacy
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 align-top max-w-xs">
                            <p className="text-xs font-medium text-[#1C0D06] dark:text-slate-200 break-words">
                              {enq.followUpRemarks || enq.counsellorObservations || <span className="text-slate-400 italic">No remark entered</span>}
                            </p>
                          </td>
                          <td className="py-2.5 px-3.5 align-top text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              {enq.managementVerification === "verified" ? (
                                <span className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-black inline-flex items-center gap-1">
                                  <Check size={11} /> Genuine
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleManagementVerifyConfirm(enq, "verified")}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer transition-all"
                                  title="Accounts confirmed fee received — mark Genuine"
                                >
                                  ✓ Mark Genuine
                                </button>
                              )}
                              {enq.managementVerification !== "flagged" ? (
                                <button
                                  type="button"
                                  onClick={() => handleManagementVerifyConfirm(enq, "flagged")}
                                  className="px-2 py-1 rounded-lg bg-[#FFF1F2] hover:bg-rose-100 text-[#9F1239] border border-[#FECDD3] text-[10px] font-bold cursor-pointer transition-all"
                                  title="Flag discrepancy for Accounts check"
                                >
                                  Flag
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleManagementVerifyConfirm(enq, "revert")}
                                  className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black cursor-pointer transition-all"
                                  title="Revert fake confirmation back to Follow-up Required"
                                >
                                  ↩ Revert Fake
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
          )}
        </div>
      )}

      {/* EXECUTIVE TABS SELECTOR */}
      <div className="flex bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 gap-1.5 flex-wrap shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab("admissions")}
          className={`flex-1 min-w-[160px] py-3 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === "admissions"
              ? "bg-orange-600 text-white shadow-md"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <BarChart3 size={16} />
          <span>📋 Admissions Master Data Desk ({safeEnquiries.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("audios")}
          className={`flex-1 min-w-[160px] py-3 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === "audios"
              ? "bg-indigo-600 text-white shadow-md"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <Headphones size={16} />
          <span>Parent Audio &amp; Minutes Audit Desk{recordingsWithAudio.length > 0 ? ` (${recordingsWithAudio.length})` : ""}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("counsellors")}
          className={`flex-1 min-w-[160px] py-3 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === "counsellors"
              ? "bg-indigo-600 text-white shadow-md"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <TrendingUp size={16} />
          <span>Counsellor Performance Leaderboard</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("accounts")}
          className={`flex-1 min-w-[160px] py-3 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === "accounts"
              ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <KeyRound size={16} />
          <span>Staff Accounts ({localManagementAccounts.length + localCounsellorAccounts.length})</span>
        </button>
      </div>

      {/* TAB CONTENT 1: AUDIO & MINUTES AUDIT DESK */}
      {activeTab === "audios" && (
        <div className="space-y-4">
          <ManagementAudioDesk
            enquiries={safeEnquiries}
            onUpdateEnquiry={onSaveEnquiry}
            userRole={userRole}
            userEmail={userEmail}
            initialCounsellorFilter={selectedCounsellorForAudit}
            counsellorAccounts={localCounsellorAccounts}
          />
        </div>
      )}

      {/* TAB CONTENT 2: COUNSELLOR PERFORMANCE LEADERBOARD & ACADEMIC YEAR ADMISSION REPORT */}
      {activeTab === "counsellors" && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>🏆 Counsellor Academic Year Admission Report</span>
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                  {selectedAcademicYear === "ALL" ? "All Years (26-27 & 27-28 Comparison)" : `AY ${selectedAcademicYear}`}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inspect each counsellor's total enquiries, confirmed admissions, fee collected, and conversion rate by Academic Year.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleExportCounsellorReportPDF}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0 transition-all"
              >
                <FileText size={14} />
                <span>Download PDF Report</span>
              </button>
              <button
                type="button"
                onClick={handleExportCounsellorReportCSV}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-all"
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* ACADEMIC YEAR TOTAL ADMISSION REPORT CARDS (Click any card to filter) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setSelectedAcademicYear("ALL")}
              className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                selectedAcademicYear === "ALL"
                  ? "bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-slate-900/20"
                  : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-400"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                <span className={selectedAcademicYear === "ALL" ? "text-slate-300" : "text-slate-500"}>
                  All Years Combined
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${selectedAcademicYear === "ALL" ? "bg-white/15 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"}`}>
                  {academicYearSummary.all.conversionRate}% Conv
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-black tabular-nums">{academicYearSummary.all.confirmed}</span>
                <span className={`text-xs font-semibold tabular-nums ${selectedAcademicYear === "ALL" ? "text-slate-300" : "text-slate-500"}`}>
                  Confirmed / {academicYearSummary.all.totalLeads} Leads
                </span>
              </div>
              <div className={`mt-1.5 text-[11px] font-mono font-bold tabular-nums ${selectedAcademicYear === "ALL" ? "text-emerald-300" : "text-emerald-600 dark:text-emerald-400"}`}>
                Fee Recorded: ₹{academicYearSummary.all.confirmedAmount.toLocaleString("en-IN")}
              </div>
            </button>

            {comparisonAcademicYears.map((yr) => {
              const info = academicYearSummary.byYear[yr] || { year: yr, shortLabel: shortYearLabel(yr), totalLeads: 0, confirmed: 0, conversionRate: 0, confirmedAmount: 0 };
              const active = selectedAcademicYear === yr;
              const isNextYr = yr.startsWith("2027-");
              return (
                <button
                  key={`report-card-${yr}`}
                  type="button"
                  onClick={() => setSelectedAcademicYear(yr)}
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? isNextYr
                        ? "bg-cyan-700 text-white border-cyan-700 shadow-md ring-2 ring-cyan-600/25"
                        : "bg-orange-600 text-white border-orange-600 shadow-md ring-2 ring-orange-500/25"
                      : "bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                    <span className={active ? "text-white/90" : isNextYr ? "text-cyan-700 dark:text-cyan-300" : "text-orange-700 dark:text-orange-300"}>
                      AY {yr} Total Report
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono ${active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200"}`}>
                      {info.conversionRate}% Conv
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-black tabular-nums">{info.confirmed}</span>
                    <span className={`text-xs font-semibold tabular-nums ${active ? "text-white/85" : "text-slate-500 dark:text-slate-400"}`}>
                      Confirmed / {info.totalLeads} Leads
                    </span>
                  </div>
                  <div className={`mt-1.5 text-[11px] font-mono font-bold tabular-nums ${active ? "text-white" : "text-emerald-600 dark:text-emerald-400"}`}>
                    Fee Recorded: ₹{info.confirmedAmount.toLocaleString("en-IN")}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Rank & Counsellor</th>
                  <th className="py-3 px-4">Staff ID</th>
                  {selectedAcademicYear === "ALL" && comparisonAcademicYears.filter(yr => yr !== "2026-2027").map(yr => (
                    <th key={`th-${yr}`} className="py-3 px-3 text-center whitespace-nowrap">
                      AY {shortYearLabel(yr)}
                      <span className="block text-[9px] font-normal text-slate-400 normal-case">Conf / Leads</span>
                    </th>
                  ))}
                  <th className="py-3 px-4 text-center">
                    {selectedAcademicYear === "ALL" ? "Total Leads" : `${shortYearLabel(selectedAcademicYear)} Leads`}
                  </th>
                  <th className="py-3 px-4 text-center">
                    {selectedAcademicYear === "ALL" ? "Confirmed" : `${shortYearLabel(selectedAcademicYear)} Conf.`}
                  </th>
                  <th className="py-3 px-4">Conversion Rate</th>
                  <th className="py-3 px-4 text-center">Voice Audits</th>
                  <th className="py-3 px-4 text-center">Coaching Status</th>
                  <th className="py-3 px-4 text-right">Voice Audits & Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                {counsellorLeaderboard.map((c, idx) => (
                  <tr key={`leaderboard-tr-${c.id}-${c.name}-${idx}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                        idx === 0 ? "bg-amber-500 text-white shadow-md shadow-amber-500/30" :
                        idx === 1 ? "bg-slate-400 text-white" :
                        idx === 2 ? "bg-amber-700 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                      }`}>
                        {idx + 1}
                      </span>
                      <span>{c.name}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-500 text-[11px]">{c.id}</td>
                    {selectedAcademicYear === "ALL" && comparisonAcademicYears.filter(yr => yr !== "2026-2027").map(yr => {
                      const st = c.byYear[yr] || { totalLeads: 0, confirmed: 0, amount: 0 };
                      return (
                        <td key={`td-${c.id}-${yr}`} className="py-3.5 px-3 text-center font-mono tabular-nums">
                          <span className="font-black text-emerald-600 dark:text-emerald-400">{st.confirmed}</span>
                          <span className="text-slate-400"> / {st.totalLeads}</span>
                        </td>
                      );
                    })}
                    <td className="py-3.5 px-4 text-center font-bold tabular-nums">{c.totalLeads}</td>
                    <td className="py-3.5 px-4 text-center font-bold">
                      <div className="text-emerald-600 dark:text-emerald-400 font-black tabular-nums">{c.confirmed}</div>
                      {c.confirmed > 0 && (
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          ₹{c.confirmedAmountTotal.toLocaleString("en-IN")}
                          {c.confirmedVerified > 0 && <span className="text-emerald-600 ml-1">• {c.confirmedVerified}✓</span>}
                          {c.confirmedFlagged > 0 && <span className="text-rose-600 font-black ml-1">• {c.confirmedFlagged}⚠</span>}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-24 bg-slate-200 dark:bg-slate-700 rounded-full h-2 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              c.convRate >= 40 ? "bg-emerald-500" : c.convRate >= 25 ? "bg-amber-500" : "bg-rose-500"
                            }`}
                            style={{ width: `${Math.min(100, c.convRate)}%` }}
                          />
                        </div>
                        <span className="font-bold text-xs tabular-nums">{c.convRate}%</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono">
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold">{c.audioSessions}</span>
                      <span className="text-slate-400 text-[10px]"> ({c.auditedSessions} done)</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        c.convRate >= 40
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300"
                          : c.convRate >= 20
                            ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300"
                      }`}>
                        {c.convRate >= 40 ? "🏆 Top Performer" : c.convRate >= 20 ? "⭐ On Track" : "⚠️ Needs Coaching"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCounsellorForAudit(c.name);
                          setActiveTab("audios");
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold transition-all shadow-sm cursor-pointer"
                        title={`Review ${c.name}'s recordings and leave coaching feedback`}
                      >
                        <Headphones size={13} />
                        <span>Audits & Feedback ({c.audioSessions})</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 font-black text-slate-900 dark:text-white">
                  <td className="py-3 px-4" colSpan={2}>
                    TOTAL ({counsellorLeaderboard.length} Counsellors)
                  </td>
                  {selectedAcademicYear === "ALL" && comparisonAcademicYears.filter(yr => yr !== "2026-2027").map(yr => {
                    const st = leaderboardTotals.byYear[yr] || { totalLeads: 0, confirmed: 0 };
                    return (
                      <td key={`tfoot-${yr}`} className="py-3 px-3 text-center font-mono tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">{st.confirmed}</span>
                        <span className="text-slate-400 font-semibold"> / {st.totalLeads}</span>
                      </td>
                    );
                  })}
                  <td className="py-3 px-4 text-center tabular-nums">{leaderboardTotals.totalLeads}</td>
                  <td className="py-3 px-4 text-center">
                    <div className="text-emerald-600 dark:text-emerald-400 tabular-nums">{leaderboardTotals.confirmed}</div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      ₹{leaderboardTotals.confirmedAmountTotal.toLocaleString("en-IN")}
                    </div>
                  </td>
                  <td className="py-3 px-4 tabular-nums">{leaderboardTotals.convRate}%</td>
                  <td className="py-3 px-4 text-center font-mono tabular-nums">{leaderboardTotals.audioSessions}</td>
                  <td className="py-3 px-4" colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB CONTENT: ADMISSIONS MASTER DATA & GRADE PIPELINE DESK */}
      {activeTab === "admissions" && (
        <ManagementAdmissionDesk
          enquiries={safeEnquiries}
          onSaveEnquiry={onSaveEnquiry}
          onDeleteEnquiry={onDeleteEnquiry}
          userRole={userRole}
          userEmail={userEmail}
          counsellorAccounts={localCounsellorAccounts}
        />
      )}

      {/* TAB CONTENT 5: EXECUTIVE & STAFF ACCOUNTS ACCESS CONTROLLER */}
      {activeTab === "accounts" && (
        <div className="space-y-8 animate-in fade-in">
          {/* Top Banner Notice */}
          <div className="bg-gradient-to-r from-purple-900/90 via-indigo-900/90 to-slate-900 text-white rounded-2xl p-5 border border-purple-500/30 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center shrink-0 mt-0.5 border border-purple-500/30">
                <KeyRound size={20} />
              </div>
              <div>
                <h3 className="font-black text-base text-white flex items-center gap-2">
                  <span>Executive & Staff Access Control Hub</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/30 text-purple-200 border border-purple-400/30">
                    Live Server Synced
                  </span>
                </h3>
                <p className="text-xs text-purple-200/90 mt-1 max-w-2xl leading-relaxed">
                  Only accounts created by Admin have access to their respective portals. All authorized Management accounts share the exact same synchronized parent enquiry data, audio vault, and verbatim text minutes.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenCreateMgmt}
                className="px-3.5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} />
                <span>+ Add Executive Account</span>
              </button>

              <button
                type="button"
                onClick={handleOpenCreateCounsellor}
                className="px-3.5 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} />
                <span>+ Add Counsellor Account</span>
              </button>
            </div>
          </div>

          {/* SECTION 1: EXECUTIVE MANAGEMENT ACCOUNTS */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Award size={18} className="text-purple-600 dark:text-purple-400" />
                  <span>Executive Management Accounts ({localManagementAccounts.length})</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Principals, Managing Directors, Academic Deans &amp; Audit Committee.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCreateMgmt}
                className="self-start sm:self-auto px-3 py-1.5 bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus size={14} />
                <span>Create New Executive Account</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {localManagementAccounts.map((acc) => (
                <div 
                  key={acc.id}
                  className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-xl space-y-3 relative hover:shadow-md transition-shadow"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-purple-600/10 dark:bg-purple-500/20 border border-purple-500/30 text-purple-600 dark:text-purple-400 flex items-center justify-center font-black text-base shrink-0">
                        {acc.name ? acc.name.charAt(0) : "M"}
                      </div>
                      <div className="min-w-0">
                        <h5 className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {acc.name}
                        </h5>
                        <p className="text-[11px] text-purple-600 dark:text-purple-400 font-semibold truncate">
                          {acc.roleTitle}
                        </p>
                      </div>
                    </div>

                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                      acc.status === "active"
                        ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300"
                        : "bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300 border border-red-300"
                    }`}>
                      {acc.status}
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200/60 dark:border-slate-800/80 space-y-1 font-mono text-[11px]">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400 text-[10px]">Username:</span>
                      <strong className="text-purple-600 dark:text-purple-400">{acc.username}</strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400 text-[10px]">Passcode:</span>
                      <strong>{acc.password}</strong>
                    </div>
                    {acc.email && (
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 text-[10px] pt-0.5 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-slate-400">Email:</span>
                        <span className="truncate max-w-[150px]">{acc.email}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopyMgmtCredentials(acc)}
                      className="flex-1 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                      title="Copy credentials card for WhatsApp"
                    >
                      {copiedMgmtId === acc.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      <span>{copiedMgmtId === acc.id ? "Copied!" : "Copy Card"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEditMgmt(acc)}
                      className="p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg text-[10px] font-bold cursor-pointer transition-all"
                      title="Edit Account Details"
                    >
                      <Edit3 size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleMgmtStatus(acc)}
                      className={`p-1.5 rounded-lg text-[10px] font-bold cursor-pointer transition-all ${
                        acc.status === "active"
                          ? "bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                          : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      }`}
                      title={acc.status === "active" ? "Deactivate Account" : "Activate Account"}
                    >
                      {acc.status === "active" ? "⏸" : "▶"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteMgmtAction(acc.id)}
                      className="p-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 rounded-lg text-[10px] font-bold cursor-pointer transition-all"
                      title="Delete Account"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* SUPER ADMIN ACCESS CONTROL: COUNSELLOR MULTI-DELETE PERMISSION */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 rounded-2xl shadow-md border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-orange-500/30 text-orange-300 text-[10px] font-black uppercase tracking-wider border border-orange-500/40">
                  👑 Executive Super Admin Control
                </span>
              </div>
              <h3 className="text-base font-bold flex items-center gap-2 text-white">
                <ShieldCheck className={(allowCounsellorMultiDelete || allowCounsellorSingleDelete) ? "text-emerald-400" : "text-slate-400"} size={20} />
                <span>Counsellors Department Lead Delete Access (Single &amp; Multi-Select)</span>
              </h3>
              <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
                Independently enable or disable Single Lead deletion and Multi-Selection bulk deletion capability for Admissions Counsellor department staff. Both remain locked unless explicitly enabled.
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
                  onClick={() => {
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
                  }}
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
                  onClick={() => {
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
                  }}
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

          {/* SECTION 2: ADMISSIONS COUNSELLOR ACCOUNTS */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <GraduationCap size={18} className="text-orange-600 dark:text-orange-400" />
                  <span>Admissions Counsellor Staff Accounts ({localCounsellorAccounts.length})</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Admissions counsellors authorized to record parent voice meetings, review minutes, and manage inquiries.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCreateCounsellor}
                className="self-start sm:self-auto px-3 py-1.5 bg-orange-50 dark:bg-orange-950/60 hover:bg-orange-100 border border-orange-200 dark:border-orange-800 text-orange-700 dark:text-orange-300 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus size={14} />
                <span>Create New Counsellor Account</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {localCounsellorAccounts.map((acc, idx) => (
                <div 
                  key={`mgmt-counsellor-${acc.id}-${acc.username}-${idx}`}
                  className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 rounded-xl space-y-3 relative hover:shadow-md transition-shadow"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div 
                        style={{ backgroundColor: `${acc.color || "#EA580C"}25`, color: acc.color || "#EA580C" }}
                        className="w-10 h-10 rounded-xl border border-orange-500/30 flex items-center justify-center font-black text-base shrink-0"
                      >
                        {acc.name ? acc.name.charAt(0) : "C"}
                      </div>
                      <div className="min-w-0">
                        <h5 className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {acc.name}
                        </h5>
                        <p className="text-[11px] text-orange-600 dark:text-orange-400 font-semibold truncate">
                          {acc.roleTitle}
                        </p>
                      </div>
                    </div>

                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                      acc.status === "active"
                        ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300"
                        : "bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300 border border-red-300"
                    }`}>
                      {acc.status}
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200/60 dark:border-slate-800/80 space-y-1 font-mono text-[11px]">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400 text-[10px]">Username:</span>
                      <strong className="text-orange-600 dark:text-orange-400">{acc.username}</strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400 text-[10px]">Password:</span>
                      <strong>{acc.password}</strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 text-[10px] pt-0.5 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-slate-400">Grades:</span>
                      <span className="truncate max-w-[150px] font-sans font-medium">{acc.assignedGrades || "All"}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopyCounsellorCredentials(acc)}
                      className="flex-1 py-1.5 px-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                      title="Copy credentials card for WhatsApp"
                    >
                      {copiedCounsellorId === acc.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      <span>{copiedCounsellorId === acc.id ? "Copied!" : "Copy Card"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEditCounsellor(acc)}
                      className="p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg text-[10px] font-bold cursor-pointer transition-all"
                      title="Edit Account Details"
                    >
                      <Edit3 size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleCounsellorStatus(acc)}
                      className={`p-1.5 rounded-lg text-[10px] font-bold cursor-pointer transition-all ${
                        acc.status === "active"
                          ? "bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                          : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      }`}
                      title={acc.status === "active" ? "Deactivate Account" : "Activate Account"}
                    >
                      {acc.status === "active" ? "⏸" : "▶"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteCounsellorAction(acc.id)}
                      className="p-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 rounded-lg text-[10px] font-bold cursor-pointer transition-all"
                      title="Delete Account"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT MANAGEMENT ACCOUNT */}
      {isMgmtModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-600 flex items-center justify-center font-bold">
                  👑
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white">
                    {mgmtModalMode === "create" ? "Create Executive Management Account" : "Edit Management Account"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    ID: {mgmtFormData.id} • Authorized for Leadership Audit Desk
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMgmtModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveMgmtSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name / Officer Title *
                </label>
                <input
                  type="text"
                  required
                  value={mgmtFormData.name}
                  onChange={(e) => setMgmtFormData({ ...mgmtFormData, name: e.target.value })}
                  placeholder="e.g. Dr. K. Radhika / Dr. Suresh Sharma"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Designation / Role Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={mgmtFormData.roleTitle}
                    onChange={(e) => setMgmtFormData({ ...mgmtFormData, roleTitle: e.target.value })}
                    placeholder="e.g. Academic Director / Dean / Trustee"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Username (Login ID) *
                  </label>
                  <input
                    type="text"
                    required
                    value={mgmtFormData.username}
                    onChange={(e) => setMgmtFormData({ ...mgmtFormData, username: e.target.value })}
                    placeholder="e.g. radhika or director"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Security Passcode / Password *
                </label>
                <div className="relative">
                  <input
                    type={showMgmtPassword ? "text" : "password"}
                    required
                    value={mgmtFormData.password}
                    onChange={(e) => setMgmtFormData({ ...mgmtFormData, password: e.target.value })}
                    placeholder="Enter login password or PIN"
                    className="w-full pl-3 pr-10 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMgmtPassword(!showMgmtPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showMgmtPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={mgmtFormData.email}
                    onChange={(e) => setMgmtFormData({ ...mgmtFormData, email: e.target.value })}
                    placeholder="radhika.mgmt@birla.edu.in"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={mgmtFormData.status}
                    onChange={(e) => setMgmtFormData({ ...mgmtFormData, status: e.target.value as "active" | "inactive" })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="active">Active (Can Log In)</option>
                    <option value="inactive">Inactive (Access Blocked)</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsMgmtModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black transition-all shadow-md cursor-pointer"
                >
                  {mgmtModalMode === "create" ? "👑 Save & Grant Access" : "💾 Update Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT COUNSELLOR ACCOUNT */}
      {isCounsellorModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-orange-100 dark:bg-orange-950/60 text-orange-600 flex items-center justify-center font-bold">
                  🎓
                </div>
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white">
                    {counsellorModalMode === "create" ? "Create Admissions Counsellor Account" : "Edit Counsellor Account"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    ID: {counsellorFormData.id} • Authorized for Counselling Desk &amp; Audio Transcripts
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCounsellorModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCounsellorSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Counsellor Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={counsellorFormData.name}
                  onChange={(e) => setCounsellorFormData({ ...counsellorFormData, name: e.target.value })}
                  placeholder="e.g. K. Radhika / M. Haritha"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Designation / Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={counsellorFormData.roleTitle}
                    onChange={(e) => setCounsellorFormData({ ...counsellorFormData, roleTitle: e.target.value })}
                    placeholder="e.g. Admissions Counsellor"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Username (Login ID) *
                  </label>
                  <input
                    type="text"
                    required
                    value={counsellorFormData.username}
                    onChange={(e) => setCounsellorFormData({ ...counsellorFormData, username: e.target.value })}
                    placeholder="e.g. radhika"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Password *
                </label>
                <div className="relative">
                  <input
                    type={showCounsellorPassword ? "text" : "password"}
                    required
                    value={counsellorFormData.password}
                    onChange={(e) => setCounsellorFormData({ ...counsellorFormData, password: e.target.value })}
                    placeholder="Enter login password"
                    className="w-full pl-3 pr-10 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCounsellorPassword(!showCounsellorPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showCounsellorPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Assigned Grades
                  </label>
                  <input
                    type="text"
                    value={counsellorFormData.assignedGrades}
                    onChange={(e) => setCounsellorFormData({ ...counsellorFormData, assignedGrades: e.target.value })}
                    placeholder="e.g. Grades 1 to 5 / All Grades"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Status
                  </label>
                  <select
                    value={counsellorFormData.status}
                    onChange={(e) => setCounsellorFormData({ ...counsellorFormData, status: e.target.value as "active" | "inactive" })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="active">Active (Can Log In)</option>
                    <option value="inactive">Inactive (Access Blocked)</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCounsellorModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white rounded-xl text-xs font-black transition-all shadow-md cursor-pointer"
                >
                  {counsellorModalMode === "create" ? "🎓 Save & Grant Access" : "💾 Update Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELETE MANAGEMENT ACCOUNT CONFIRMATION */}
      {mgmtAccountToDelete && (
        <div className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-red-100 dark:bg-red-950/80 border border-red-200 dark:border-red-800 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Delete Management Account?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Are you sure you want to delete <strong className="text-slate-900 dark:text-slate-200">{mgmtAccountToDelete.name}</strong> (<span className="font-mono font-bold text-purple-600 dark:text-purple-400">@{mgmtAccountToDelete.username}</span>)? They will no longer have access to the Executive Management portal.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setMgmtAccountToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteMgmt}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-black shadow-md shadow-red-600/20 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Yes, Delete Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DELETE COUNSELLOR ACCOUNT CONFIRMATION */}
      {counsellorAccountToDelete && (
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
                  Are you sure you want to delete <strong className="text-slate-900 dark:text-slate-200">{counsellorAccountToDelete.name}</strong> (<span className="font-mono font-bold text-orange-600 dark:text-orange-400">@{counsellorAccountToDelete.username}</span>)? They will no longer be able to log in to the Counsellor portal.
                </p>
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-[11px] text-amber-800 dark:text-amber-300 font-medium space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                    <ShieldCheck size={14} className="text-amber-600 shrink-0" />
                    <span>🛡️ Historical Data Safety Guaranteed</span>
                  </p>
                  <p>
                    All parent enquiries, admissions records, and meeting audio recordings created by this counsellor will <strong>never be lost</strong>. They remain permanently preserved here in the Management Portal and on the Leaderboard.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCounsellorAccountToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteCounsellor}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-black shadow-md shadow-red-600/20 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Yes, Delete Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: 5 KPI ADMISSIONS METRICS DATE-WISE DRILL-DOWN & EXECUTIVE AUDIT */}
      {/* ========================================================================= */}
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
                        {selectedMetricCard === "total" && "Total Admissions Enquiries — Executive Date-Wise Report"}
                        {selectedMetricCard === "open" && "Open Leads (Pending Decision) — Executive Date-Wise Register"}
                        {selectedMetricCard === "entrance" && "Entrance Tests — Executive Date-Wise Schedule & Register"}
                        {selectedMetricCard === "followup" && "Follow-up Due & Hot Leads — Executive Date-Wise Planner"}
                        {selectedMetricCard === "confirmed" && "Confirmed Admissions — Executive Date-Wise Enrolment Log"}
                        {selectedMetricCard === "notInterested" && "Not Interested Enquiries — Executive Date-Wise Register"}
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
                      Birla Open Minds International School • Filter enquiries by date presets, range, counsellor, or search
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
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
                  <span>Total Enquiries ({admissionStats.total})</span>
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
                  <span>Open Leads ({admissionStats.openLeads})</span>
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
                  <span>Entrance Tests ({admissionStats.testRequired})</span>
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
                  <span>Follow-up Due ({admissionStats.followUp})</span>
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
                  <span>Confirmed ({admissionStats.confirmed})</span>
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
                  <span>Not Interested ({admissionStats.notInterested})</span>
                </button>
              </div>
            </div>

            {/* Modal Body: Scrollable Content */}
            <div className="overflow-y-auto p-4 sm:p-6 space-y-4 flex-1 custom-scrollbar">
              {/* DATE FILTERS BAR (Matching Main Dashboard!) */}
              <div className="p-4 bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
                {(selectedMetricCard === "confirmed" || selectedMetricCard === "notInterested" || selectedMetricCard === "entrance") && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider select-none">
                        📆 Date Filter By:
                      </span>
                      <div className="inline-flex items-center bg-white dark:bg-slate-900 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setMetricDateMode("status")}
                          className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            metricDateMode === "status"
                              ? selectedMetricCard === "notInterested"
                                ? "bg-rose-600 text-white shadow-xs"
                                : selectedMetricCard === "entrance"
                                  ? "bg-purple-600 text-white shadow-xs"
                                  : "bg-emerald-600 text-white shadow-xs"
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          {selectedMetricCard === "notInterested"
                            ? "Marked / Updated Date"
                            : selectedMetricCard === "entrance"
                              ? "Test / Updated Date"
                              : "Confirmed Date"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMetricDateMode("enquiry")}
                          className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            metricDateMode === "enquiry"
                              ? "bg-indigo-600 text-white shadow-xs"
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          Enquiry Date
                        </button>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {metricDateMode === "status"
                        ? selectedMetricCard === "notInterested"
                          ? "Filtering by Not Interested / Updated Date"
                          : selectedMetricCard === "entrance"
                            ? "Filtering by Entrance Test / Updated Date"
                            : "Filtering by Admission Confirmed / Updated Date"
                        : "Filtering by Original Enquiry Date"}
                    </span>
                  </div>
                )}

                {/* Quick Presets Row */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-wider select-none">
                    ⚡ Date Presets:
                  </span>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("all")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "all"
                        ? "bg-indigo-600 text-white border-indigo-700 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    All Dates
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("today")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "today"
                        ? "bg-indigo-600 text-white border-indigo-700 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    📅 Today Only
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("yesterday")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "yesterday"
                        ? "bg-indigo-600 text-white border-indigo-700 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    Yesterday
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("last7")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "last7"
                        ? "bg-indigo-600 text-white border-indigo-700 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    Last 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("last30")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "last30"
                        ? "bg-indigo-600 text-white border-indigo-700 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    Last 30 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset("thisMonth")}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      metricDatePreset === "thisMonth"
                        ? "bg-indigo-600 text-white border-indigo-700 shadow-sm"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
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
                        onChange={(e) => {
                          setMetricSingleDate(e.target.value);
                          setMetricDatePreset("all");
                        }}
                        className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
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
                      onChange={(e) => {
                        setMetricFromDate(e.target.value);
                        setMetricDatePreset("all");
                      }}
                      className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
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
                      onChange={(e) => {
                        setMetricToDate(e.target.value);
                        setMetricDatePreset("all");
                      }}
                      className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>

                  {/* Filter by Counsellor (Includes active and archived) */}
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      👤 Counsellor Staff:
                    </label>
                    <select
                      value={metricAdminCounsellor}
                      onChange={(e) => setMetricAdminCounsellor(e.target.value)}
                      className="w-full py-1.5 px-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    >
                      <option value="ALL">All Counsellors ({counsellorLeaderboard.length})</option>
                      {counsellorLeaderboard.map((c, idx) => (
                        <option key={`leaderboard-opt-${c.id}-${c.name}-${idx}`} value={c.name}>
                          {c.name} {c.isArchived ? "(Archived)" : ""} ({c.totalLeads} leads)
                        </option>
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
                        className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl text-xs bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* ENQUIRIES TABLE FOR SELECTED METRIC & DATE CRITERIA */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-black text-slate-700 dark:text-slate-300">
                    Detailed Register ({filteredMetricEnquiries.length} Enquiries Matching)
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    Scroll horizontally if needed
                  </span>
                </div>

                <div className="overflow-x-auto max-h-[460px] custom-scrollbar">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800/80 sticky top-0 z-10 text-[11px] font-black uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-3 px-3.5 text-center shrink-0 w-14">S.No</th>
                        <th className="py-3 px-3.5">Enquiry No & Date</th>
                        <th className="py-3 px-3.5">Student Name & Grade</th>
                        <th className="py-3 px-3.5">Parent / Contact</th>
                        <th className="py-3 px-3.5">Status & Follow-up</th>
                        <th className="py-3 px-3.5">Counsellor</th>
                        <th className="py-3 px-3.5 text-center">Audio Session</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                      {filteredMetricEnquiries.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-slate-400">
                            <FileText size={32} className="mx-auto mb-2 opacity-40" />
                            <p className="font-bold">No enquiries match this date or filter.</p>
                            <p className="text-[11px]">Click "All Dates" or clear the search filters.</p>
                          </td>
                        </tr>
                      ) : (
                        filteredMetricEnquiries.map((enq, idx) => {
                          const hasAudio = isAudioEnquiry(enq);
                          return (
                            <tr key={enq.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="py-3 px-3.5 text-center font-mono font-bold text-slate-500 text-xs">
                                #{idx + 1}
                              </td>
                              <td className="py-3 px-3.5">
                                <div className="font-mono font-bold text-slate-900 dark:text-white">
                                  {enq.enquiryNo || enq.id}
                                </div>

                                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                                  <Calendar size={11} className="text-slate-400" />
                                  <span>{selectedMetricCard === "confirmed" || selectedMetricCard === "notInterested" || selectedMetricCard === "entrance" ? `Enq: ${enq.date}` : enq.date}</span>
                                </div>
                                {(selectedMetricCard === "confirmed" || selectedMetricCard === "notInterested" || selectedMetricCard === "entrance") && (() => {
                                  const statusDateInfo = getStatusUpdatedDateInfo(enq, selectedMetricCard);
                                  if (!statusDateInfo.dmy || statusDateInfo.dmy === enq.date) return null;
                                  return (
                                    <div className={`text-[10px] font-bold flex items-center gap-1 mt-0.5 ${
                                      selectedMetricCard === "notInterested"
                                        ? "text-rose-700 dark:text-rose-400"
                                        : selectedMetricCard === "entrance"
                                          ? "text-purple-700 dark:text-purple-400"
                                          : "text-emerald-700 dark:text-emerald-400"
                                    }`}>
                                      {selectedMetricCard === "notInterested" ? (
                                        <XCircle size={10} className="shrink-0" />
                                      ) : selectedMetricCard === "entrance" ? (
                                        <GraduationCap size={10} className="shrink-0" />
                                      ) : (
                                        <CheckCircle2 size={10} className="shrink-0" />
                                      )}
                                      <span>
                                        {selectedMetricCard === "notInterested"
                                          ? `Marked: ${statusDateInfo.dmy}`
                                          : selectedMetricCard === "entrance"
                                            ? `Test: ${statusDateInfo.dmy}`
                                            : `Conf: ${statusDateInfo.dmy}`}
                                      </span>
                                    </div>
                                  );
                                })()}
                              </td>

                              <td className="py-3 px-3.5">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {enq.studentName}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {enq.applyingForClass} • {enq.gender}
                                </div>
                              </td>

                              <td className="py-3 px-3.5">
                                <div className="text-slate-800 dark:text-slate-200 font-medium">
                                  {enq.fatherName || enq.motherName || "Parent"}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                  <PhoneCall size={11} className="text-slate-400" />
                                  <span>{enq.contactNo}</span>
                                </div>
                              </td>

                              <td className="py-3 px-3.5">
                                <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${
                                  enq.admissionStatus === "Admission Confirmed"
                                    ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                                    : enq.admissionStatus === "Admission Cancelled"
                                    ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                                    : enq.admissionStatus === "Application Taken"
                                    ? "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
                                    : enq.admissionStatus === "Entrance Test Required"
                                    ? "bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300"
                                    : "bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300"
                                }`}>
                                  {enq.admissionStatus}
                                </span>
                                {enq.amountPaid && enq.amountPaid > 0 ? (
                                  <div className="mt-1 flex items-center gap-1 flex-wrap">
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-[10px] font-mono font-black tabular-nums">
                                      ₹{enq.amountPaid.toLocaleString("en-IN")} Paid
                                    </span>
                                    {enq.managementVerification === "verified" && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black">✓ Genuine</span>
                                    )}
                                    {enq.managementVerification === "flagged" && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black">⚠ Flagged</span>
                                    )}
                                  </div>
                                ) : enq.admissionStatus === "Admission Confirmed" ? (
                                  <div className="mt-1">
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">⚠ ₹0 / Legacy</span>
                                  </div>
                                ) : null}
                                {(enq.entranceTestMarks || enq.entranceTestResult || enq.entranceTestFeedback) && (
                                  <div className="mt-1.5 space-y-0.5 max-w-[210px]">
                                    <div className="flex items-center gap-1.5 text-[10.5px] leading-tight">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          enq.entranceTestResult === "Qualified / Passed"
                                            ? "bg-emerald-500"
                                            : enq.entranceTestResult === "Not Qualified" || enq.entranceTestResult === "Absent"
                                              ? "bg-rose-500"
                                              : "bg-purple-500"
                                        }`}
                                      />
                                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                                        {enq.entranceTestResult || "Test Evaluated"}
                                      </span>
                                      {enq.entranceTestMarks && (
                                        <>
                                          <span className="text-slate-300 dark:text-slate-600">·</span>
                                          <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                                            {enq.entranceTestMarks}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                    {enq.entranceTestFeedback && (
                                      <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1" title={enq.entranceTestFeedback}>
                                        {enq.entranceTestFeedback}
                                      </div>
                                    )}
                                  </div>
                                )}
                                {enq.followUpRemarks && (
                                  <div className="text-[10px] text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-1 max-w-[200px]" title={enq.followUpRemarks}>
                                    💬 {enq.followUpRemarks}
                                  </div>
                                )}
                                {enq.followUpDate && (
                                  <div className="text-[10px] text-slate-400 mt-0.5">
                                    Next: {enq.followUpDate}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-3.5">
                                <div className="font-bold text-slate-800 dark:text-slate-200">
                                  {enq.counsellorName || "Admissions Staff"}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  {enq.counsellorId || "ID Unset"}
                                </div>
                              </td>

                              <td className="py-3 px-3.5 text-center">
                                {hasAudio ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                    <Headphones size={11} />
                                    <span>Recorded</span>
                                  </span>
                                ) : (
                                  <span className="text-slate-400 text-[11px]">No Audio</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                Showing {filteredMetricEnquiries.length} of {metricBaseEnquiries.length} enquiries for this category
              </span>
              <button
                type="button"
                onClick={() => setSelectedMetricCard(null)}
                className="px-5 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 rounded-xl text-xs font-black transition-all cursor-pointer shadow-md"
              >
                Close Report Desk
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

      {/* DISMISSED LEADS ARCHIVE MODAL */}
      {isDismissedLeadsModalOpen && (
        <DismissedLeadsModal
          isOpen={isDismissedLeadsModalOpen}
          onClose={() => setIsDismissedLeadsModalOpen(false)}
          dismissedEntries={dismissedEntries}
          onRestoreEntry={handleRestoreDismissedEntry}
          onClaimEntry={(entry) => {
            setIsDismissedLeadsModalOpen(false);
            window.location.href = `/?portal=counsellor&claimId=${entry.id}`;
          }}
          currentCounsellorName="Executive Management"
          userRole="Management"
        />
      )}
    </div>
  );
}
