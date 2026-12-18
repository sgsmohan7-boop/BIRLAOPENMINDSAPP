import { AnimatedLoading } from "./components/AnimatedLoading";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import Login from "./components/Login";
import AppUpdateNotifier from "./components/AppUpdateNotifier";

// Resilient Lazy Import Wrapper: Retries on Vite dev-server transforms or slow Wi-Fi, then auto-recovers once cleanly on stale chunks
function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  componentName: string
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    const delays = [600, 1200, 2000, 3000];
    let lastError: any;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await factory();
      } catch (err: any) {
        lastError = err;
        if (attempt < delays.length) {
          console.warn(`[DynamicImportRetry] Attempt ${attempt + 1} failed for ${componentName}. Retrying in ${delays[attempt]}ms...`);
          await new Promise(r => setTimeout(r, delays[attempt]));
        }
      }
    }

    const msg = String(lastError?.message || lastError || "");
    const isDynamicFetchFailure = /dynamically imported module|Loading chunk|Importing a module script failed|Failed to fetch|MIME type|Unexpected token '<|Outdated Optimize Dep|504/i.test(msg);
    if (isDynamicFetchFailure && typeof window !== "undefined") {
      try {
        const key = "bomis_chunk_recover_ts";
        const last = parseInt(sessionStorage.getItem(key) || "0", 10);
        if (!last || Date.now() - last > 15000) {
          sessionStorage.setItem(key, String(Date.now()));
          console.warn(`[DynamicImportRetry] Triggering automatic clean reload for ${componentName}...`);
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      } catch {}
    }

    console.error(`[DynamicImportRetry] All attempts exhausted for ${componentName}:`, lastError);
    throw lastError;
  });
}

// Lazy-load portals and modals to keep initial bundle ultra-light and boot instantly (<500ms)
const Sidebar = lazyWithRetry(() => import("./components/Sidebar"), "Sidebar");
const Dashboard = lazyWithRetry(() => import("./components/Dashboard"), "Dashboard");
const InventoryMaster = lazyWithRetry(() => import("./components/InventoryMaster"), "InventoryMaster");
const RoomMaster = lazyWithRetry(() => import("./components/RoomMaster"), "RoomMaster");
const EmployeeMaster = lazyWithRetry(() => import("./components/EmployeeMaster"), "EmployeeMaster");
const CounsellingPortal = lazyWithRetry(() => import("./components/CounsellingPortal"), "CounsellingPortal");
const ManagementPortal = lazyWithRetry(() => import("./components/ManagementPortal"), "ManagementPortal");
const WarrantyTracker = lazyWithRetry(() => import("./components/WarrantyTracker"), "WarrantyTracker");
const RaiseTicket = lazyWithRetry(() => import("./components/RaiseTicket"), "RaiseTicket");
const SettingsView = lazyWithRetry(() => import("./components/Settings"), "Settings");
const Analytics = lazyWithRetry(() => import("./components/Analytics"), "Analytics");
const TeacherPortal = lazyWithRetry(() => import("./components/TeacherPortal"), "TeacherPortal");
const AiAssistant = lazyWithRetry(() => import("./components/AiAssistant"), "AiAssistant");
const StudentPortal = lazyWithRetry(() => import("./components/StudentPortal"), "StudentPortal");
const GoogleDriveManager = lazyWithRetry(() => import("./components/GoogleDriveManager"), "GoogleDriveManager");
const CctvNvrStorageModal = lazyWithRetry(() => import("./components/CctvNvrStorageModal"), "CctvNvrStorageModal");
const PortalLinksModal = lazyWithRetry(() => import("./components/PortalLinksModal"), "PortalLinksModal");
const AppInstallModal = lazyWithRetry(() => import("./components/AppInstallModal"), "AppInstallModal");
const ParentFormMobileOnly = lazyWithRetry(() => import("./components/ParentFormMobileOnly"), "ParentFormMobileOnly");
import PortalErrorBoundary from "./components/PortalErrorBoundary";


import { loadData, saveData, calculateExpiryDate, resetToDefaults, clearAllData, loadCounselling, saveCounselling, deduplicateEnquiries, loadCounsellorAccounts, saveCounsellorAccounts, mergeWithDemoEnquiries, mergeWithDefaultCounsellorAccounts, recordDeletedCounsellorAccountId, unrecordDeletedCounsellorAccountId, recordDeletedCounsellorAccountIds, recordDeletedEnquiryId, recordDeletedEnquiryIds, replaceDeletedEnquiryIds, getDeletedEnquiryIds, unmarkDeletedEnquiryId, mergeWithDefaultITStaffAccounts, saveITStaffAccounts, loadITStaffAccounts, recordDeletedITStaffAccountId, getUnsyncedEnquiryIds, markEnquiryUnsynced, unmarkEnquiryUnsynced, loadParentSelfEntries, saveParentSelfEntries } from "./utils/storage";
import { isObsoleteOrDuplicateCounsellorAccount, cleanAndNormalizeCounsellorAccounts, normalizeAllEnquiries, normalizeEnquiryCounsellor, normalizeCounsellorIdentity } from "./utils/counsellorNormalizer";
import { synthesizeAndMergeEnquiries, isSameStudentRecord, extractEnquirySerialNum, formatCanonicalEnquiryNo } from "./utils/enquirySynthesis";
import { AlertTriangle, X, Bell, ArrowRight, RefreshCw, Share2, Smartphone, Cloud, CheckCircle2 } from "lucide-react";
import { Ticket, InventoryItem, Room, EmployeeAllocation, WarrantyContract, SchoolBranch, getNextTicketId, getNowFormatted, CounsellingEnquiry, CounsellorAccount, ManagementAccount, loadManagementAccounts, saveManagementAccounts, recordDeletedManagementAccountId, unrecordDeletedManagementAccountId, mergeWithDefaultManagementAccounts, ITStaffAccount, ParentSelfEntry, recordHighestEnquiryNumber } from "./types";
import { motion, AnimatePresence } from "motion/react";
import { 
  syncCollection, 
  syncDocument,
  saveDocument, 
  deleteDocument, 
  isFirebaseConfigured, 
  syncBulkArrayToFirebase, 
  purgeAllCollectionsFromFirebase,
  isFirestoreQuotaExhausted,
  clearQuotaExhausted,
  fetchCollectionDocs,
  fetchPendingParentEntriesFromFirestore,
  prepareEnquiryForFirestore
} from "./utils/firebase";
import { checkBackupStatus, syncAllToMongoBackup, fetchFromMongoBackup, saveToMongoBackup, deleteFromMongoBackup } from "./utils/backupClient";
import { sanitizeAudioDuration, formatAudioDuration, findAudioRecordingBlob } from "./utils/audioStorage";
import {
  enqueueBackgroundAudioUpload,
  subscribeBackgroundAudioQueue,
  onBackgroundAudioComplete,
  retryFailedBackgroundAudioUploads,
  dismissFailedBackgroundAudioUploads,
  isJobInBackgroundAudioQueue,
  BackgroundAudioQueueSnapshot
} from "./utils/backgroundAudioQueue";
import { loadR2Credentials, listR2FilesDirect } from "./utils/cloudflareR2Client";


export default function App() {
  // Theme state initialization with theme class synchronization
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem("santinostech_theme");
      return (saved as "light" | "dark") || "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    const root = window.document.documentElement;
    const body = window.document.body;
    if (theme === "dark") {
      root.classList.add("dark");
      body.classList.add("dark");
    } else {
      root.classList.remove("dark");
      body.classList.remove("dark");
    }
    try {
      localStorage.setItem("santinostech_theme", theme);
    } catch {}

    // Notify Electron about theme change to prevent white flash during refresh!
    if (typeof window !== "undefined" && (window as any).electronAPI?.setTheme) {
      (window as any).electronAPI.setTheme(theme);
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  };

  // Tab-isolated session & tab navigation state retrieval helper
  const getTabSession = () => {
    try {
      if (typeof window === "undefined") return null;
      // Tab-isolated session: read from sessionStorage ONLY so new tabs always start fresh at Login
      const sessionRaw = sessionStorage.getItem("it_pro_session");
      if (sessionRaw) {
        return JSON.parse(sessionRaw);
      }
    } catch {}
    return null;
  };

  const getInitialTab = () => {
    try {
      if (typeof window === "undefined") return "dashboard";
      // 1. Check URL hash first (e.g. #counselling, #management, #inventory, #rooms, etc.)
      if (window.location.hash) {
        const hash = window.location.hash.replace("#", "").trim();
        if (hash) {
          if (hash === "counsellor" || hash === "counselling-dept") return "counselling";
          if (hash === "management-desk" || hash === "management-portal") return "management";
          return hash;
        }
      }
      // 2. Check URL search query params (e.g. ?portal=counselling or ?portal=management)
      const params = new URLSearchParams(window.location.search);
      const urlPortal = params.get("portal") || params.get("tab") || params.get("mode");
      if (urlPortal) {
        if (urlPortal === "counselling" || urlPortal === "counsellor") return "counselling";
        if (urlPortal === "management") return "management";
        if (urlPortal === "teacher") return "teacher-desk";
        if (urlPortal === "admin") return "dashboard";
        return urlPortal;
      }

      // 3. Check clean pathname routing: /counselling, /management, /admin, etc.
      const path = (window.location.pathname || "").toLowerCase().replace(/^\/+/, "").split("/")[0];
      if (path === "counselling" || path === "counsellor") return "counselling";
      if (path === "management") return "management";
      if (path === "teacher" || path === "teachers") return "teacher-desk";
      if (path === "admin" || path === "superadmin") return "dashboard";

      // 4. Check custom domain hostname: e.g. birlaopenmindscounselling.com
      const host = (window.location.hostname || "").toLowerCase();
      if (host.includes("counselling") || host.startsWith("counsellor")) return "counselling";
      if (host.includes("management")) return "management";
      if (host.includes("admin")) return "dashboard";

      // 5. Check sessionStorage (strictly tab-isolated, never cross-tab localStorage)
      const savedTab = sessionStorage.getItem("santinostech_current_tab");
      if (savedTab) return savedTab;

      return "dashboard";
    } catch {
      return "dashboard";
    }
  };

  const checkInitialParentKiosk = () => {
    if (typeof window === "undefined") return false;
    const href = window.location.href.toLowerCase();
    const search = window.location.search.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const path = window.location.pathname.toLowerCase();

    // Robust check for any mobile QR scanner or link containing parent or kiosk
    return (
      href.includes("parent") ||
      href.includes("kiosk") ||
      search.includes("parent") ||
      search.includes("kiosk") ||
      hash.includes("parent") ||
      hash.includes("kiosk") ||
      path.includes("parent") ||
      path.includes("kiosk")
    );
  };

  const [isParentKioskMode, setIsParentKioskMode] = useState<boolean>(() => checkInitialParentKiosk());

  // Session details states with synchronous initialization
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    return getTabSession() !== null;
  });
  const [userBranch, setUserBranch] = useState<SchoolBranch>(() => {
    return getTabSession()?.branch || "Birla Open Minds International School";
  });
  const [userEmail, setUserEmail] = useState<string>(() => {
    return getTabSession()?.email || "";
  });
  const [userRole, setUserRole] = useState<string>(() => {
    return getTabSession()?.role || "IT Admin";
  });
  const [allowedTabs, setAllowedTabs] = useState<string[] | null>(() => {
    return getTabSession()?.allowedTabs || null;
  });

  const [currentTab, setCurrentTab] = useState<string>(() => {
    return getInitialTab();
  });

  // Sync currentTab to sessionStorage and URL hash so page refresh stays on exact same page in this tab
  useEffect(() => {
    try {
      if (currentTab) {
        sessionStorage.setItem("santinostech_current_tab", currentTab);
        if (typeof window !== "undefined") {
          window.location.hash = `#${currentTab}`;
        }
      }
    } catch {}
  }, [currentTab]);

  // Hash navigation change listener
  useEffect(() => {
    const handleHashChange = () => {
      if (typeof window !== "undefined" && window.location.hash) {
        const hash = window.location.hash.replace("#", "").trim();
        if (hash && hash !== currentTab) {
          setCurrentTab(hash);
        }
      }
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, [currentTab]);

  // Security Enforcement for Restricted IT Staff Accounts: Prevent unauthorized URL hash traversal
  useEffect(() => {
    const isMainSuperAdmin = (userEmail || "").toLowerCase().includes("sgsmohan7@gmail.com");
    if (!isMainSuperAdmin && allowedTabs && Array.isArray(allowedTabs) && allowedTabs.length > 0) {
      if (!allowedTabs.includes(currentTab)) {
        console.warn(`[Security Alert] Access denied to tab "${currentTab}". Bouncing to authorized tab "${allowedTabs[0]}".`);
        setCurrentTab(allowedTabs[0]);
      }
    }
  }, [currentTab, allowedTabs, userEmail]);

  // Proactively wipe any legacy cross-tab session leakage from localStorage
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem("it_pro_session");
      localStorage.removeItem("santinostech_current_tab");
    } catch {}
  }

  // Core database tables states (synchronously initialized from storage/demo defaults)
  const [tickets, setTickets] = useState<Ticket[]>(() => loadData().tickets);
  const [history, setHistory] = useState<Ticket[]>(() => loadData().history);
  const [inventory, setInventory] = useState<InventoryItem[]>(() => loadData().inventory);
  const [rooms, setRooms] = useState<Room[]>(() => loadData().rooms);
  const [allocations, setAllocations] = useState<EmployeeAllocation[]>(() => loadData().allocations);
  const [warranty, setWarranty] = useState<WarrantyContract[]>(() => loadData().warranty);
  const [counsellingEnquiries, setCounsellingEnquiries] = useState<CounsellingEnquiry[]>(() => loadCounselling());
  const [parentSelfEntries, setParentSelfEntries] = useState<ParentSelfEntry[]>(() => loadParentSelfEntries());
  const [counsellorAccounts, setCounsellorAccounts] = useState<CounsellorAccount[]>(() => loadCounsellorAccounts());
  const [managementAccounts, setManagementAccounts] = useState<ManagementAccount[]>(() => loadManagementAccounts());
  const [itStaffAccounts, setItStaffAccounts] = useState<ITStaffAccount[]>(() => loadITStaffAccounts());
  const [isPortalLinksModalOpen, setIsPortalLinksModalOpen] = useState(false);
  const [isAppInstallModalOpen, setIsAppInstallModalOpen] = useState(false);

  // Real-time server fallback ONLY when Firestore is unconfigured, offline, or quota-exhausted (never pollutes live cloud laptops with stale local JSON)
  useEffect(() => {
    if (isParentKioskMode || !isLoggedIn) return;
    let active = true;
    const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
    const shouldUseLocalFallbackImmediately = !isFirebaseConfigured() || isFirestoreQuotaExhausted() || isOffline;

    const fetchServerAccounts = async () => {
      try {
        const res = await fetch("/api/accounts");
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.accounts && active) {
            const extraDeleted = Array.isArray(json.accounts.deletedCounsellors) ? json.accounts.deletedCounsellors : [];
            if (extraDeleted.length > 0) {
              recordDeletedCounsellorAccountIds(extraDeleted);
            }
            if (Array.isArray(json.accounts.counsellors) && json.accounts.counsellors.length > 0) {
              const merged = mergeWithDefaultCounsellorAccounts(json.accounts.counsellors, extraDeleted);
              setCounsellorAccounts(merged);
              saveCounsellorAccounts(merged);
            }

            const extraMgmtDeleted = Array.isArray(json.accounts.deletedManagement) ? json.accounts.deletedManagement : [];
            if (Array.isArray(json.accounts.management) && json.accounts.management.length > 0) {
              const mergedMgmt = mergeWithDefaultManagementAccounts(json.accounts.management, extraMgmtDeleted);
              setManagementAccounts(mergedMgmt);
              saveManagementAccounts(mergedMgmt);
            }

            const extraItDeleted = Array.isArray(json.accounts.deletedItStaff) ? json.accounts.deletedItStaff : [];
            if (Array.isArray(json.accounts.itStaff)) {
              const mergedIT = mergeWithDefaultITStaffAccounts(json.accounts.itStaff, extraItDeleted);
              setItStaffAccounts(mergedIT);
              saveITStaffAccounts(mergedIT);
            }
          }
        }
      } catch (e) {
        console.warn("Server accounts fetch warning:", e);
      }
    };
    if (shouldUseLocalFallbackImmediately) {
      fetchServerAccounts();
    }

    const fetchLocalServerParentEntries = async () => {
      if (cloudParentsRef.current !== null) return;
      try {
        const pRes = await fetch("/api/parent-self-entry");
        if (pRes.ok) {
          const pJson = await pRes.json();
          if (pJson.success && Array.isArray(pJson.entries) && active && cloudParentsRef.current === null) {
            const map = new Map<string, ParentSelfEntry>();
            [...(parentSelfEntriesRef.current || []), ...pJson.entries].forEach((e: ParentSelfEntry) => {
              if (e && e.id) map.set(e.id, { ...map.get(e.id), ...e });
            });
            const merged = Array.from(map.values());
            parentSelfEntriesRef.current = merged;
            saveParentSelfEntries(merged);
            setParentSelfEntries(prev => (JSON.stringify(prev) === JSON.stringify(merged) ? prev : merged));
          }
        }
      } catch {}
    };

    const fetchLocalServerCounselling = async () => {
      if (cloudFormsRef.current !== null || cloudSyncVerifiedRef.current) return;
      try {
        const res = await fetch("/api/counselling");
        if (res.ok) {
          const json = await res.json();
          if (json.success && active && cloudFormsRef.current === null && !cloudSyncVerifiedRef.current) {
            if (Array.isArray(json.deletedIds) && json.deletedIds.length > 0) {
              recordDeletedEnquiryIds(json.deletedIds);
            }
            const deletedSet = new Set(getDeletedEnquiryIds().map(x => x.toLowerCase()));
            const serverEnquiries = (Array.isArray(json.enquiries) ? json.enquiries : []).filter((e: any) => {
              if (!e) return false;
              const eId = (e.id || "").toLowerCase();
              const eNo = (e.enquiryNo || "").toLowerCase();
              return (!eId || !deletedSet.has(eId)) && (!eNo || !deletedSet.has(eNo));
            });
            const prevFiltered = (counsellingEnquiriesRef.current || []).filter((e: any) => {
              if (!e) return false;
              const eId = (e.id || "").toLowerCase();
              const eNo = (e.enquiryNo || "").toLowerCase();
              return (!eId || !deletedSet.has(eId)) && (!eNo || !deletedSet.has(eNo));
            });
            const combined = deduplicateEnquiries([...serverEnquiries, ...prevFiltered]);
            counsellingEnquiriesRef.current = combined;
            saveCounselling(combined);
            setCounsellingEnquiries(prev => (JSON.stringify(prev) === JSON.stringify(combined) ? prev : combined));
          }
        }
      } catch (e) {
        console.warn("Server counselling fetch warning:", e);
      }
    };

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    if (shouldUseLocalFallbackImmediately) {
      fetchLocalServerParentEntries();
      fetchLocalServerCounselling();
    } else {
      // Only fall back to local Express cache if live Firestore hasn't responded even after 10s
      fallbackTimer = setTimeout(() => {
        if (active && !cloudSyncVerifiedRef.current) {
          if (cloudParentsRef.current === null) fetchLocalServerParentEntries();
          if (cloudFormsRef.current === null) fetchLocalServerCounselling();
        }
      }, 10000);
    }

    const handleQuotaExhaustedEvent = () => {
      if (active) {
        if (cloudParentsRef.current === null) fetchLocalServerParentEntries();
        if (cloudFormsRef.current === null) fetchLocalServerCounselling();
      }
    };
    window.addEventListener("firestore-quota-exhausted", handleQuotaExhaustedEvent);

    return () => {
      active = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      window.removeEventListener("firestore-quota-exhausted", handleQuotaExhaustedEvent);
    };
  }, [isLoggedIn, isParentKioskMode]);

  // Expiring Warranty states
  const [expiringWarranties, setExpiringWarranties] = useState<WarrantyContract[]>([]);
  const [showWarrantyBanner, setShowWarrantyBanner] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isWiping, setIsWiping] = useState(false);
  const [isSyncRefreshing, setIsSyncRefreshing] = useState(false);
  const [isCloudSyncing, setIsCloudSyncing] = useState<boolean>(() => isLoggedIn && !isParentKioskMode && isFirebaseConfigured());
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);

  const deletedFormsLoadedRef = React.useRef<boolean>(false);
  const cloudSyncVerifiedRef = React.useRef<boolean>(false);
  const lastVisibilitySyncRef = React.useRef<number>(Date.now());
  const backfilledIdsRef = React.useRef<Set<string>>(new Set());
  const normalizedMigratedIdsRef = React.useRef<Set<string>>(new Set());
  const cloudFormsRef = React.useRef<CounsellingEnquiry[] | null>(null);
  const cloudParentsRef = React.useRef<ParentSelfEntry[] | null>(null);
  const counsellingEnquiriesRef = React.useRef<CounsellingEnquiry[]>(counsellingEnquiries);
  const parentSelfEntriesRef = React.useRef<ParentSelfEntry[]>(parentSelfEntries);
  const rawFormDocIdsRef = React.useRef<Map<string, Set<string>>>(new Map());
  const pendingDeletedIdsRef = React.useRef<Map<string, number>>(new Map());

  counsellingEnquiriesRef.current = counsellingEnquiries;
  parentSelfEntriesRef.current = parentSelfEntries;

  const extractDeletedDocTokens = React.useCallback(
    (d: { id?: string; enquiryNo?: string; sourceParentEntryId?: string; preserveParent?: boolean }): string[] => {
      const tokens: string[] = [];
      const pushTok = (val?: string) => {
        const clean = String(val || "").trim().toLowerCase();
        if (clean) tokens.push(clean);
      };
      pushTok(d?.id);
      pushTok(d?.enquiryNo);
      if (!d?.preserveParent) {
        pushTok(d?.sourceParentEntryId);
        const idStr = String(d?.id || "").trim().toLowerCase();
        if (idStr.includes("__")) {
          const suffix = idStr.slice(idStr.indexOf("__") + 2).trim();
          if (suffix.startsWith("pse-") || suffix.startsWith("onl-")) {
            pushTok(suffix);
          }
        }
      }
      return tokens;
    },
    []
  );

  const mergeWithPendingDeletes = React.useCallback((serverIds: string[]): string[] => {
    const now = Date.now();
    const serverSet = new Set(serverIds.map((x) => String(x || "").trim().toLowerCase()).filter(Boolean));
    for (const [k, exp] of pendingDeletedIdsRef.current.entries()) {
      if (exp <= now || serverSet.has(k)) {
        pendingDeletedIdsRef.current.delete(k);
      } else {
        serverSet.add(k);
      }
    }
    return Array.from(serverSet);
  }, []);

  const isLegacyTestOrGhostItem = (item: Partial<CounsellingEnquiry> | null | undefined): boolean => {
    if (!item) return true;
    const id = String(item.id || "").trim();
    if (/^(TEST_DELETE_CHECK|TEST_DEBUG_|TEST_ENQ_1|TEST-01)/i.test(id)) return true;
    if (!item.studentName || !item.studentName.trim()) {
      if ((item as any).audioRecording) return false;
      return true;
    }
    // Ignore stale sravan October demo records from local JSON caches
    const cname = String(item.counsellorName || "").trim().toLowerCase();
    if (cname === "sravan" || String(item.counsellorId || "").toUpperCase() === "COUNSELLOR-02") {
      if (["dd", "aaa", "wwww", "w", "23", "mohanarao", "wasdfghj", "yokshitha", "test1"].includes(item.studentName.trim().toLowerCase())) {
        return true;
      }
    }
    return false;
  };

  // Identify genuinely unsynced local creations/edits that should be preserved & pushed to Firestore without overwriting colliding students
  const collectPendingUnsyncedLocals = React.useCallback(
    (
      cloudForms: CounsellingEnquiry[],
      cloudParents: ParentSelfEntry[],
      prevLocal: CounsellingEnquiry[],
      deletedSet: Set<string>
    ): CounsellingEnquiry[] => {
      if (!Array.isArray(prevLocal) || prevLocal.length === 0) return [];
      const unsyncedIdSet = new Set(getUnsyncedEnquiryIds().map(x => x.toLowerCase()));
      const pending: CounsellingEnquiry[] = [];

      const findHighestSerial = (): number => {
        let maxN = 0;
        [...cloudForms, ...prevLocal, ...pending].forEach(it => {
          const n = extractEnquirySerialNum(it?.enquiryNo);
          if (n && n > maxN) maxN = n;
        });
        deletedSet.forEach(d => {
          const n = extractEnquirySerialNum(d);
          if (n && n > maxN) maxN = n;
        });
        return maxN;
      };

      for (const localItem of prevLocal) {
        if (!localItem || (!localItem.id && !localItem.enquiryNo)) continue;
        if (isLegacyTestOrGhostItem(localItem)) continue;

        const idLower = (localItem.id || "").trim().toLowerCase();
        const noLower = (localItem.enquiryNo || "").trim().toLowerCase();
        const srcLower = (localItem.sourceParentEntryId || "").trim().toLowerCase();
        if (
          (idLower && deletedSet.has(idLower)) ||
          (noLower && !idLower.includes("__") && deletedSet.has(noLower)) ||
          (srcLower && deletedSet.has(srcLower))
        ) {
          continue;
        }

        const isExplicitlyUnsynced = unsyncedIdSet.has(idLower) || unsyncedIdSet.has(noLower);

        // Cached synthetic parent rows (__pse-...) are derived dynamically from parent_self_entries; never re-push as missing forms unless explicitly saved offline
        if (!isExplicitlyUnsynced && (idLower.includes("__pe-") || idLower.includes("__pse-") || idLower.includes("__onl-") || localItem.counsellorObservations === "Walk-in parent registered via kiosk" || localItem.counsellorObservations === "Admissions counselling meeting completed")) {
          if (localItem.sourceParentEntryId || idLower.includes("__")) {
            continue;
          }
        }

        // Match against cloudForms by SAME student (never match a different student who happens to hold same ENQ number)
        const cloudSameStudent = cloudForms.find(cf => isSameStudentRecord(cf, localItem));
        if (cloudSameStudent) {
          const localTs = Number(localItem.updatedAtTimestamp || 0);
          const cloudTs = Number(cloudSameStudent.updatedAtTimestamp || 0);
          const localConfirmed = localItem.admissionStatus === "Admission Confirmed";
          const cloudConfirmedOrCancelled =
            cloudSameStudent.admissionStatus === "Admission Confirmed" ||
            cloudSameStudent.admissionStatus === "Admission Cancelled";

          if (isExplicitlyUnsynced && localTs > cloudTs) {
            pending.push(localItem);
          } else if (isExplicitlyUnsynced && localConfirmed && !cloudConfirmedOrCancelled) {
            // Preserve unsynced local Admission Confirmed even if a background sweep bumped cloud timestamp
            pending.push({
              ...cloudSameStudent,
              ...localItem,
              admissionStatus: "Admission Confirmed",
              followUpDate: "",
              amountPaid: Math.max(Number(localItem.amountPaid || 0), Number(cloudSameStudent.amountPaid || 0)),
              updatedAtTimestamp: Math.max(localTs, cloudTs) + 1
            });
          } else {
            unmarkEnquiryUnsynced(localItem.id, localItem.enquiryNo);
          }
          continue;
        }

        // Also check if already represented by a parent entry in cloudParents (so claimed tokens don't duplicate/push legacy local ghosts)
        const matchesParent = cloudParents.some(cp => isSameStudentRecord(cp, localItem));
        if (matchesParent && !isExplicitlyUnsynced) {
          continue;
        }

        // If cloudForms already loaded and this local record was NOT explicitly marked unsynced offline on this device,
        // treat cloud as authoritative (prevents stale laptop localStorage cache from resurrecting deleted/renamed records)
        if (cloudForms.length > 0 && !isExplicitlyUnsynced) {
          continue;
        }

        // Genuine offline/unsynced student missing from Firestore! Ensure we never collide/overwrite an existing cloud ENQ document
        let safeDocId = (localItem.enquiryNo || localItem.id).trim();
        const collidingCloud = cloudForms.find(
          cf => (cf.id || "").trim().toLowerCase() === safeDocId.toLowerCase() ||
                (cf.enquiryNo || "").trim().toLowerCase() === safeDocId.toLowerCase()
        );
        if (collidingCloud && !isSameStudentRecord(collidingCloud, localItem)) {
          // Safe auto-reallocate only if already occupied in Firestore by a DIFFERENT student
          const nextNum = findHighestSerial() + 1;
          safeDocId = formatCanonicalEnquiryNo(nextNum);
        }

        pending.push({
          ...localItem,
          id: safeDocId,
          enquiryNo: safeDocId
        });
      }

      return pending;
    },
    []
  );

  // Automatically push any genuinely unsynced local enquiries up to Firestore cleanly
  const pushUnsyncedLocalEnquiriesToCloud = React.useCallback(
    (cloudForms: CounsellingEnquiry[], pendingLocals: CounsellingEnquiry[], deletedSet: Set<string>) => {
      if (!isFirebaseConfigured() || !Array.isArray(pendingLocals) || pendingLocals.length === 0) return;

      const cloudByKey = new Map<string, CounsellingEnquiry>();
      (cloudForms || []).forEach((fItem) => {
        if (!fItem) return;
        const fId = (fItem.id || "").trim().toLowerCase();
        const fNo = (fItem.enquiryNo || "").trim().toLowerCase();
        if (fId) cloudByKey.set(fId, fItem);
        if (fNo) cloudByKey.set(fNo, fItem);
      });

      pendingLocals.forEach((localItem) => {
        if (!localItem || (!localItem.id && !localItem.enquiryNo)) return;
        if (isLegacyTestOrGhostItem(localItem)) return;

        const targetDocId = (localItem.enquiryNo || localItem.id).trim();
        const idLower = (localItem.id || "").trim().toLowerCase();
        const noLower = (localItem.enquiryNo || "").trim().toLowerCase();

        if ((idLower && deletedSet.has(idLower)) || (noLower && deletedSet.has(noLower))) {
          return;
        }

        const cloudMatch = (noLower && cloudByKey.get(noLower)) || (idLower && cloudByKey.get(idLower));
        if (cloudMatch && !isSameStudentRecord(cloudMatch, localItem)) {
          return;
        }

        const localTs = Number(localItem.updatedAtTimestamp || 0);
        const cloudTs = Number(cloudMatch?.updatedAtTimestamp || 0);

        if (!cloudMatch || (localTs > 0 && localTs > cloudTs)) {
          const syncSig = `${targetDocId.toLowerCase()}:${localTs}`;
          if (!backfilledIdsRef.current.has(syncSig)) {
            backfilledIdsRef.current.add(syncSig);
            const { normalized } = normalizeEnquiryCounsellor({
              ...localItem,
              id: targetDocId,
              enquiryNo: localItem.enquiryNo || targetDocId
            });
            const safePayload = prepareEnquiryForFirestore(normalized);
            saveDocument("counselling_forms", targetDocId, safePayload)
              .then((ok) => {
                if (ok) {
                  unmarkEnquiryUnsynced(targetDocId, localItem.id, localItem.enquiryNo);
                } else {
                  backfilledIdsRef.current.delete(syncSig);
                }
              })
              .catch(() => {
                backfilledIdsRef.current.delete(syncSig);
              });
          }
        }
      });
    },
    []
  );

  // Recompute unified cloud-authoritative counselling state from Firestore snapshots
  const computeCloudAuthoritativeEnquiries = React.useCallback(
    (
      cloudForms: CounsellingEnquiry[],
      cloudParents: ParentSelfEntry[],
      prevLocal: CounsellingEnquiry[],
      allowPush: boolean
    ): CounsellingEnquiry[] => {
      const deletedIds = getDeletedEnquiryIds();
      const deletedSet = new Set(deletedIds.map(x => x.toLowerCase()));

      const pendingLocals = collectPendingUnsyncedLocals(cloudForms, cloudParents, prevLocal, deletedSet);
      if (allowPush && pendingLocals.length > 0) {
        pushUnsyncedLocalEnquiriesToCloud(cloudForms, pendingLocals, deletedSet);
      }

      // Combine authoritative Firestore forms + genuinely pending unsynced locals, then run deterministic synthesis
      const formsPlusPending = [...cloudForms];
      pendingLocals.forEach(pItem => {
        const idx = formsPlusPending.findIndex(f => isSameStudentRecord(f, pItem));
        if (idx >= 0) {
          formsPlusPending[idx] = pItem;
        } else {
          formsPlusPending.push(pItem);
        }
      });

      const unified = synthesizeAndMergeEnquiries(formsPlusPending, cloudParents, deletedIds);
      const { enquiries: normalized } = normalizeAllEnquiries(unified);
      return normalized;
    },
    [collectPendingUnsyncedLocals, pushUnsyncedLocalEnquiriesToCloud]
  );

  // Server-authoritative cloud sync across laptops/desktops (bypasses IndexedDB/localStorage caches via getDocsFromServer)
  const performAuthoritativeCloudSync = React.useCallback(async (forceServer = true): Promise<boolean> => {
    if (isParentKioskMode || !isLoggedIn || userRole === "Student" || !isFirebaseConfigured()) {
      setIsCloudSyncing(false);
      return false;
    }

    setIsCloudSyncing(true);
    if (forceServer) {
      clearQuotaExhausted();
    }

    try {
      const [cloudDeletedDocs, cloudEnquiries, cloudAccounts, cloudAllParents] = await Promise.all([
        fetchCollectionDocs<{ id: string; enquiryNo?: string; sourceParentEntryId?: string }>("deleted_counselling_forms", forceServer),
        fetchCollectionDocs<CounsellingEnquiry>("counselling_forms", forceServer),
        fetchCollectionDocs<CounsellorAccount>("counsellor_accounts", forceServer),
        fetchCollectionDocs<ParentSelfEntry>("parent_self_entries", forceServer)
      ]);

      // 1. Replace local deleted IDs with server-authoritative deletions (preserving actively pending deletes)
      if (Array.isArray(cloudDeletedDocs)) {
        const delIds = mergeWithPendingDeletes(cloudDeletedDocs.flatMap(extractDeletedDocTokens));
        replaceDeletedEnquiryIds(delIds);
        deletedFormsLoadedRef.current = true;
      }

      // 2. Replace local parent_self_entries with authoritative cloud snapshot (filtered by deleted tombstones)
      if (Array.isArray(cloudAllParents)) {
        const deletedSetForParents = new Set(getDeletedEnquiryIds().map(x => x.toLowerCase()));
        const filteredParents = cloudAllParents.filter(p =>
          Boolean(
            p &&
            !deletedSetForParents.has((p.id || "").trim().toLowerCase()) &&
            (p.studentName?.trim() || p.contactNo?.trim() || p.fatherName?.trim() || p.motherName?.trim())
          )
        );
        cloudParentsRef.current = filteredParents;
        setParentSelfEntries(filteredParents);
        saveParentSelfEntries(filteredParents);
      }

      // 3. Compute unified enquiries deterministically from authoritative server docs
      if (Array.isArray(cloudEnquiries)) {
        const deletedSet = new Set(getDeletedEnquiryIds().map(x => x.toLowerCase()));
        const cleanCloudForms = cloudEnquiries
          .filter(e => {
            if (!e) return false;
            const eId = (e.id || "").trim().toLowerCase();
            const eNo = (e.enquiryNo || "").trim().toLowerCase();
            const eSrc = (e.sourceParentEntryId || "").trim().toLowerCase();
            if (eId && deletedSet.has(eId)) return false;
            if (eNo && !eId.includes("__") && deletedSet.has(eNo)) return false;
            if (eSrc && deletedSet.has(eSrc)) return false;
            return true;
          })
          .map(e => {
            const rawDocId = (e.id || "").trim();
            const preferredDocId = (rawDocId && rawDocId.includes("__")) ? rawDocId : (e.enquiryNo || rawDocId);
            if (rawDocId && preferredDocId) {
              const key = preferredDocId.trim().toLowerCase();
              if (!rawFormDocIdsRef.current.has(key)) rawFormDocIdsRef.current.set(key, new Set());
              rawFormDocIdsRef.current.get(key)!.add(rawDocId);
            }
            const { normalized } = normalizeEnquiryCounsellor({ ...e, id: preferredDocId });
            return normalized;
          });

        cloudFormsRef.current = cleanCloudForms;
        const effectiveParents = cloudParentsRef.current ?? loadParentSelfEntries();
        const prevEnq = counsellingEnquiriesRef.current || [];
        const baseLocal = prevEnq.length > 0 ? prevEnq : loadCounselling();
        const unified = computeCloudAuthoritativeEnquiries(
          cleanCloudForms,
          effectiveParents,
          baseLocal,
          deletedFormsLoadedRef.current
        );
        counsellingEnquiriesRef.current = unified;
        saveCounselling(unified);
        setCounsellingEnquiries(prev => (JSON.stringify(prev) === JSON.stringify(unified) ? prev : unified));

        cloudSyncVerifiedRef.current = true;
        setLastCloudSyncAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      }

      // 4. Sync authoritative counsellor accounts
      if (Array.isArray(cloudAccounts) && cloudAccounts.length > 0) {
        const mergedAccs = cleanAndNormalizeCounsellorAccounts(mergeWithDefaultCounsellorAccounts(cloudAccounts));
        setCounsellorAccounts(prev => (JSON.stringify(prev) === JSON.stringify(mergedAccs) ? prev : mergedAccs));
        saveCounsellorAccounts(mergedAccs);
      }

      return Array.isArray(cloudEnquiries);
    } catch (err) {
      console.warn("Authoritative server cloud sync notice:", err);
      return false;
    } finally {
      setIsCloudSyncing(false);
    }
  }, [isParentKioskMode, isLoggedIn, userRole, computeCloudAuthoritativeEnquiries]);

  // Live onSnapshot listeners handle login/boot, offline cache, and network reconnects using delta sync (saving daily Firestore read quota).
  // Reserve full getDocsFromServer scans (performAuthoritativeCloudSync) strictly for explicit manual Refresh clicks.
  useEffect(() => {
    if (isParentKioskMode || !isLoggedIn || userRole === "Student" || userRole === "Teacher" || !isFirebaseConfigured() || isFirestoreQuotaExhausted()) {
      setIsCloudSyncing(false);
      return;
    }

    const handleQuotaStop = () => setIsCloudSyncing(false);
    window.addEventListener("firestore-quota-exhausted", handleQuotaStop);

    const safetyTimer = setTimeout(() => {
      setIsCloudSyncing(false);
    }, 6000);

    return () => {
      clearTimeout(safetyTimer);
      window.removeEventListener("firestore-quota-exhausted", handleQuotaStop);
    };
  }, [isLoggedIn, isParentKioskMode, userRole]);

  const handleSyncRefresh = async (): Promise<boolean> => {
    if (isSyncRefreshing) return false;
    setIsSyncRefreshing(true);
    let firestoreEnquiriesSynced = false;
    try {
      // 1. Load cached state briefly only if cloud hasn't verified yet
      if (!cloudSyncVerifiedRef.current) {
        const localData = loadData();
        setTickets(localData.tickets);
        setHistory(localData.history);
        setInventory(localData.inventory);
        setRooms(localData.rooms);
        setAllocations(localData.allocations);
        setWarranty(localData.warranty);
      }

      // 2. Authoritative Server-Fresh Pull via getDocsFromServer (bypasses stale IndexedDB / localStorage)
      firestoreEnquiriesSynced = await performAuthoritativeCloudSync(true);

      // 3. Only hit local Express fallbacks if Firestore server pull did not complete
      if (!firestoreParentsSyncedOrCloudLoaded(cloudParentsRef.current)) {
        try {
          const pRes = await fetch("/api/parent-self-entry");
          if (pRes.ok) {
            const pJson = await pRes.json();
            if (pJson.success && Array.isArray(pJson.entries) && cloudParentsRef.current === null) {
              setParentSelfEntries(prev => {
                const map = new Map<string, ParentSelfEntry>();
                [...(prev || []), ...pJson.entries].forEach((e: ParentSelfEntry) => {
                  if (e && e.id) map.set(e.id, { ...map.get(e.id), ...e });
                });
                const merged = Array.from(map.values());
                saveParentSelfEntries(merged);
                return merged;
              });
            }
          }
        } catch (_) {}
      }

      if (!firestoreEnquiriesSynced && cloudFormsRef.current === null) {
        try {
          const cRes = await fetch("/api/counselling");
          if (cRes.ok) {
            const cJson = await cRes.json();
            if (cJson.success && Array.isArray(cJson.enquiries)) {
              if (Array.isArray(cJson.deletedIds) && cJson.deletedIds.length > 0) {
                recordDeletedEnquiryIds(cJson.deletedIds);
              }
              const deletedSet = new Set(getDeletedEnquiryIds().map(x => x.toLowerCase()));
              const serverItems = cJson.enquiries.filter((e: any) => {
                if (!e) return false;
                const eId = (e.id || "").toLowerCase();
                const eNo = (e.enquiryNo || "").toLowerCase();
                return (!eId || !deletedSet.has(eId)) && (!eNo || !deletedSet.has(eNo));
              });
              const currentEnq = counsellingEnquiriesRef.current || [];
              const combined = deduplicateEnquiries([...currentEnq, ...serverItems]);
              counsellingEnquiriesRef.current = combined;
              saveCounselling(combined);
              setCounsellingEnquiries(prev => (JSON.stringify(prev) === JSON.stringify(combined) ? prev : combined));
            }
          }
        } catch (_) {}
      }

      await new Promise((resolve) => setTimeout(resolve, 400));
      return firestoreEnquiriesSynced;
    } catch (err) {
      console.error("Sync state refresh failed:", err);
      return false;
    } finally {
      setIsSyncRefreshing(false);
    }
  };

  function firestoreParentsSyncedOrCloudLoaded(val: ParentSelfEntry[] | null): boolean {
    return Array.isArray(val);
  }

  // Safely maintain latest tickets for background polling without stale closures
  const ticketsRef = React.useRef(tickets);
  const historyRef = React.useRef(history);
  useEffect(() => {
    ticketsRef.current = tickets;
  }, [tickets]);
  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  // Load datasets on mount (skip test Firestore read on unauthenticated/QR screens to save daily quota)
  useEffect(() => {

    // Load initial local data (cached local state or fallback seeds)
    const localData = loadData();
    setTickets(localData.tickets);
    setHistory(localData.history);
    setInventory(localData.inventory);
    setRooms(localData.rooms);
    setAllocations(localData.allocations);
    setWarranty(localData.warranty);
    setCounsellingEnquiries(loadCounselling());
    setCounsellorAccounts(loadCounsellorAccounts());

    // Auto update automatic notification of latest features (v2.1.0)
    const CURRENT_VERSION = "2.1.0";
    const lastNotified = localStorage.getItem("santinostech_last_version");
    if (lastNotified !== CURRENT_VERSION) {
      const timer = setTimeout(() => {
        setShowUpdateModal(true);
      }, 800);
      return () => clearTimeout(timer);
    }
  }, []);

  // Root-level Background Audio Upload Queue listener (survives form save/close across back-to-back parents)
  const [bgAudioQueueSnap, setBgAudioQueueSnap] = useState<BackgroundAudioQueueSnapshot | null>(null);
  const [bgAudioCompletedBanner, setBgAudioCompletedBanner] = useState<{ enquiryNo: string; studentName?: string } | null>(null);
  const bgAudioCompletedTimerRef = React.useRef<any>(null);
  const sweptAudioKeysRef = React.useRef<Set<string>>(new Set());
  const r2KeyCacheRef = React.useRef<{ keys: Set<string>; fetchedAt: number } | null>(null);
  const recoverySweepRunningRef = React.useRef<boolean>(false);
  const lastRecoverySweepSigRef = React.useRef<string>("");

  useEffect(() => {
    const unsubQueue = subscribeBackgroundAudioQueue((snap) => {
      setBgAudioQueueSnap(prev => {
        if (prev && snap && JSON.stringify(prev) === JSON.stringify(snap)) return prev;
        return snap;
      });
    });

    const unsubComplete = onBackgroundAudioComplete((res) => {
      setBgAudioCompletedBanner({
        enquiryNo: res.enquiryNo || "Audio",
        studentName: undefined
      });
      if (bgAudioCompletedTimerRef.current) clearTimeout(bgAudioCompletedTimerRef.current);
      bgAudioCompletedTimerRef.current = setTimeout(() => {
        setBgAudioCompletedBanner(null);
      }, 4500);

      const current = counsellingEnquiriesRef.current || [];
      let changed = false;
      const changedItems: CounsellingEnquiry[] = [];
      const targetNoLower = (res.enquiryNo || "").trim().toLowerCase();
      const targetFileLower = (res.fileName || "").trim().toLowerCase();
      const targetRecLower = (res.recordingId || "").trim().toLowerCase();
      const targetStorageLower = (res.storageKey || "").trim().toLowerCase();

      const updatedList = current.map((item) => {
        if (!item || !item.audioRecording) return item;
        const rec = item.audioRecording as any;
        const itemNoLower = (item.enquiryNo || "").trim().toLowerCase();
        const itemRecNoLower = (rec.enquiryNo || "").trim().toLowerCase();
        const itemFileLower = (rec.fileName || "").trim().toLowerCase();
        const itemRecIdLower = (rec.id || "").trim().toLowerCase();
        const itemStorageLower = (rec.storageKey || "").trim().toLowerCase();

        const matches =
          (res.enquiryId && item.id === res.enquiryId) ||
          (targetNoLower && targetNoLower !== "enq-pending" && (itemNoLower === targetNoLower || itemRecNoLower === targetNoLower)) ||
          (targetFileLower && itemFileLower === targetFileLower) ||
          (targetStorageLower && (itemStorageLower === targetStorageLower || itemRecIdLower === targetStorageLower)) ||
          (targetRecLower && (itemRecIdLower === targetRecLower || itemRecIdLower === `${targetRecLower}-sib` || itemStorageLower === targetRecLower));

        if (!matches) return item;

        changed = true;
        const safeDur = sanitizeAudioDuration(rec.durationSeconds ?? res.durationSeconds, 0);
        const nextRec: any = {
          ...rec,
          durationSeconds: safeDur,
          ...(safeDur > 0 && (!rec.durationFormatted || rec.durationFormatted === "00:00")
            ? { durationFormatted: formatAudioDuration(safeDur) }
            : {}),
          fileName: rec.fileName || res.fileName,
          storageKey: rec.storageKey || res.storageKey || rec.id || res.recordingId,
          ...(res.r2Synced ? { cloudR2Synced: true } : {}),
          ...(res.serverAudioUrl
            ? {
                audioUrl: res.serverAudioUrl,
                driveFileUrl:
                  typeof rec.driveFileUrl === "string" && /^https?:\/\//i.test(rec.driveFileUrl)
                    ? rec.driveFileUrl
                    : res.serverAudioUrl,
                driveFileId: rec.driveFileId || res.recordingId
              }
            : {}),
          ...(res.driveFileId ? { driveFileId: res.driveFileId } : {}),
          ...(res.driveFileUrl ? { driveFileUrl: res.driveFileUrl } : {}),
          ...(res.driveSyncedAt ? { driveSyncedAt: res.driveSyncedAt } : {}),
          ...(res.enhancedTranscript ? { meetingTextSummary: res.enhancedTranscript } : {})
        };
        delete nextRec.queuedBackgroundUpload;
        delete nextRec.cloudUploadedThisSession;

        const cloudMatch = (cloudFormsRef.current || []).find(cf =>
          (cf.id && item.id && cf.id.toLowerCase() === item.id.toLowerCase()) ||
          (cf.enquiryNo && item.enquiryNo && cf.enquiryNo.toLowerCase() === item.enquiryNo.toLowerCase())
        );
        const authoritativeBase =
          cloudMatch &&
          (cloudMatch.admissionStatus === "Admission Confirmed" || cloudMatch.admissionStatus === "Admission Cancelled") &&
          item.admissionStatus !== cloudMatch.admissionStatus
            ? {
                ...item,
                admissionStatus: cloudMatch.admissionStatus,
                amountPaid: Math.max(Number(item.amountPaid || 0), Number(cloudMatch.amountPaid || 0)),
                followUpDate: cloudMatch.followUpDate ?? item.followUpDate,
                followUpRemarks: cloudMatch.followUpRemarks || item.followUpRemarks,
                followUpLogs: (cloudMatch.followUpLogs?.length || 0) >= (item.followUpLogs?.length || 0) ? cloudMatch.followUpLogs : item.followUpLogs,
                updatedAt: cloudMatch.updatedAt || item.updatedAt
              }
            : item;

        const updatedItem: CounsellingEnquiry = {
          ...authoritativeBase,
          audioRecording: nextRec,
          updatedAtTimestamp: Date.now()
        };
        changedItems.push(updatedItem);
        return updatedItem;
      });

      if (changed) {
        counsellingEnquiriesRef.current = updatedList;
        if (cloudFormsRef.current) {
          const changedMap = new Map(changedItems.map((ci) => [(ci.id || "").toLowerCase(), ci]));
          cloudFormsRef.current = cloudFormsRef.current.map((cf) => {
            const hit = changedMap.get((cf.id || "").toLowerCase()) || changedMap.get((cf.enquiryNo || "").toLowerCase());
            return hit ? { ...cf, audioRecording: hit.audioRecording, updatedAtTimestamp: hit.updatedAtTimestamp } : cf;
          });
        }
        saveCounselling(updatedList);
        setCounsellingEnquiries(updatedList);
        changedItems.forEach((updatedItem) => {
          if (isFirebaseConfigured()) {
            const targetDocId = (updatedItem.enquiryNo || updatedItem.id || `ENQ-${Date.now()}`).trim();
            saveDocument("counselling_forms", targetDocId, prepareEnquiryForFirestore(updatedItem)).catch(() => {});
          }
          const cleanServerItem: any = { ...updatedItem };
          if (cleanServerItem.audioRecording) {
            cleanServerItem.audioRecording = { ...cleanServerItem.audioRecording };
            delete cleanServerItem.audioRecording.audioData;
          }
          fetch("/api/counselling", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(cleanServerItem)
          }).catch(() => {});
        });
      }
    });

    return () => {
      unsubQueue();
      unsubComplete();
      if (bgAudioCompletedTimerRef.current) clearTimeout(bgAudioCompletedTimerRef.current);
    };
  }, []);

  // Full Recovery Sweep: Scan all local enquiries (including joint siblings and >25th records), reconcile against R2 once per session, and auto-upload trapped IndexedDB blobs
  useEffect(() => {
    if (!isLoggedIn || isParentKioskMode) return;
    if (!counsellingEnquiries || counsellingEnquiries.length === 0) return;

    const pendingSweepSig = counsellingEnquiries
      .filter((item) => {
        const rec: any = item?.audioRecording;
        if (!rec) return false;
        const hasExternalHttpUrl = typeof rec.driveFileUrl === "string" && /^https?:\/\//i.test(rec.driveFileUrl);
        return !rec.cloudR2Synced && !hasExternalHttpUrl;
      })
      .map((item) => {
        const rec: any = item.audioRecording!;
        return (rec.fileName || rec.storageKey || item.enquiryNo || item.id || "").trim().toLowerCase();
      })
      .filter(Boolean)
      .sort()
      .join("|");

    if (!pendingSweepSig || pendingSweepSig === lastRecoverySweepSigRef.current) return;
    lastRecoverySweepSigRef.current = pendingSweepSig;

    const timer = setTimeout(async () => {
      if (recoverySweepRunningRef.current) return;
      recoverySweepRunningRef.current = true;
      try {
        const candidates = (counsellingEnquiriesRef.current || counsellingEnquiries).filter((item) => {
          const rec: any = item?.audioRecording;
          if (!rec) return false;
          const hasExternalHttpUrl = typeof rec.driveFileUrl === "string" && /^https?:\/\//i.test(rec.driveFileUrl);
          if (rec.cloudR2Synced || hasExternalHttpUrl) return false;
          const dedupKey = (rec.fileName || rec.storageKey || item.enquiryNo || item.id || "").trim().toLowerCase();
          if (!dedupKey || sweptAudioKeysRef.current.has(dedupKey) || isJobInBackgroundAudioQueue(dedupKey)) return false;
          return true;
        });

        if (candidates.length === 0) return;

        // Fetch R2 key index at most once every 5 minutes so already-uploaded legacy records aren't re-uploaded
        let r2Keys: Set<string> | null = null;
        if (r2KeyCacheRef.current && Date.now() - r2KeyCacheRef.current.fetchedAt < 5 * 60 * 1000) {
          r2Keys = r2KeyCacheRef.current.keys;
        } else {
          try {
            const files = await listR2FilesDirect(loadR2Credentials());
            if (Array.isArray(files) && files.length > 0) {
              const keys = new Set<string>();
              files.forEach((f: any) => {
                const k = String(f?.key || f?.name || "").trim().toLowerCase();
                if (k) keys.add(k);
              });
              r2KeyCacheRef.current = { keys, fetchedAt: Date.now() };
              r2Keys = keys;
            }
          } catch {}
        }

        const alreadySyncedKeysToHeal = new Set<string>();

        for (const item of candidates) {
          const rec: any = item.audioRecording!;
          const dedupKey = (rec.fileName || rec.storageKey || item.enquiryNo || item.id || "").trim().toLowerCase();
          const fileName = rec.fileName || `${item.enquiryNo || item.id}_Meeting_${new Date().toISOString().slice(0, 10)}.webm`;
          const fileNameLower = fileName.trim().toLowerCase();
          const storageKeyLower = (rec.storageKey || "").trim().toLowerCase();
          const recIdLower = (rec.id || "").trim().toLowerCase();

          sweptAudioKeysRef.current.add(dedupKey);

          if (r2Keys && (r2Keys.has(fileNameLower) || (storageKeyLower && r2Keys.has(storageKeyLower)) || (recIdLower && r2Keys.has(recIdLower)))) {
            alreadySyncedKeysToHeal.add(fileNameLower);
            continue;
          }

          if (isJobInBackgroundAudioQueue(fileName) || (rec.storageKey && isJobInBackgroundAudioQueue(rec.storageKey))) {
            continue;
          }

          const localBlob = await findAudioRecordingBlob([
            rec.storageKey,
            rec.id,
            rec.fileName,
            item.enquiryNo,
            item.id,
            item.enquiryNo ? `audio-${item.enquiryNo.trim()}` : undefined,
            item.studentName ? `audio-${item.studentName.toLowerCase().replace(/\s+/g, "_")}` : undefined
          ]);

          if (localBlob instanceof Blob && localBlob.size > 500) {
            enqueueBackgroundAudioUpload({
              enquiryId: item.id,
              enquiryNo: item.enquiryNo || item.id,
              recordingId: rec.id || fileName,
              storageKey: rec.storageKey || rec.id || fileName,
              fileName,
              mimeType: rec.mimeType || localBlob.type || "audio/webm",
              durationSeconds: sanitizeAudioDuration(rec.durationSeconds, 10),
              fileSizeBytes: localBlob.size,
              studentName: item.studentName,
              counsellorId: item.counsellorId,
              counsellorName: item.counsellorName,
              applyingForClass: item.applyingForClass,
              parentLanguage: rec.parentLanguage,
              meetingTextSummary: rec.meetingTextSummary,
              audioSource: rec.audioSource || "Hardware Microphone",
              runServerTranscribe: false,
              blob: localBlob
            });
          } else if (typeof rec.audioData === "string" && rec.audioData.length > 50) {
            enqueueBackgroundAudioUpload({
              enquiryId: item.id,
              enquiryNo: item.enquiryNo || item.id,
              recordingId: rec.id || fileName,
              storageKey: rec.storageKey || rec.id || fileName,
              fileName,
              mimeType: rec.mimeType || "audio/webm",
              durationSeconds: sanitizeAudioDuration(rec.durationSeconds, 10),
              fileSizeBytes: rec.fileSizeBytes,
              studentName: item.studentName,
              counsellorId: item.counsellorId,
              counsellorName: item.counsellorName,
              applyingForClass: item.applyingForClass,
              parentLanguage: rec.parentLanguage,
              meetingTextSummary: rec.meetingTextSummary,
              audioSource: rec.audioSource || "Hardware Microphone",
              runServerTranscribe: false,
              fallbackBase64Data: rec.audioData
            });
          }
        }

        if (alreadySyncedKeysToHeal.size > 0) {
          const current = counsellingEnquiriesRef.current || [];
          let changed = false;
          const healedItems: CounsellingEnquiry[] = [];
          const next = current.map((it) => {
            const r: any = it?.audioRecording;
            if (!r || r.cloudR2Synced) return it;
            const fLower = (r.fileName || `${it.enquiryNo || it.id}_Meeting_${new Date().toISOString().slice(0, 10)}.webm`).trim().toLowerCase();
            if (!alreadySyncedKeysToHeal.has(fLower)) return it;
            changed = true;
            const healed: CounsellingEnquiry = {
              ...it,
              audioRecording: { ...r, cloudR2Synced: true }
            };
            healedItems.push(healed);
            return healed;
          });
          if (changed) {
            counsellingEnquiriesRef.current = next;
            saveCounselling(next);
            setCounsellingEnquiries(next);
            healedItems.forEach((h) => {
              if (isFirebaseConfigured()) {
                const targetDocId = (h.enquiryNo || h.id || `ENQ-${Date.now()}`).trim();
                saveDocument("counselling_forms", targetDocId, prepareEnquiryForFirestore(h)).catch(() => {});
              }
            });
          }
        }
      } catch {}
      finally {
        recoverySweepRunningRef.current = false;
      }
    }, 2500);

    return () => clearTimeout(timer);
  }, [isLoggedIn, isParentKioskMode, counsellingEnquiries]);

  // Automatic daily JSON snapshot backup downloader (RESTRICTED: ONLY FOR MAIN SUPER ADMIN ACCOUNT ON MAIN DASHBOARD)
  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. User must be logged in
    if (!isLoggedIn) return;

    // 2. User MUST strictly be the Main Super Admin account
    const isMainSuperAdmin = 
      (userEmail || "").toLowerCase().includes("sgsmohan7@gmail.com") ||
      (userEmail || "").toLowerCase().includes("superadmin") ||
      (userRole || "").toLowerCase() === "super admin";
    
    if (!isMainSuperAdmin) return;

    // 3. Must ONLY execute when open on Main Super Admin Command Dashboard ("dashboard" or "admin"), NEVER on sub-portals
    if (currentTab !== "dashboard" && currentTab !== "admin") return;

    // 4. Double check URL parameters and pathnames to prevent any automatic download on sub-portals
    const searchParams = new URLSearchParams(window.location.search);
    const portalParam = (searchParams.get("portal") || searchParams.get("mode") || "").toLowerCase();
    if (portalParam && !["admin", "dashboard"].includes(portalParam)) {
      return;
    }

    const pathStr = (window.location.pathname || "").toLowerCase();
    if (["counselling", "management", "teacher", "student", "counsellor"].some(p => pathStr.includes(p))) {
      return;
    }

    const runAutoBackup = () => {
      try {
        const lastBackupStr = localStorage.getItem("sgs_last_auto_backup_download");
        const now = Date.now();
        const ONE_DAY_MS = 24 * 60 * 60 * 1000;
        
        let shouldBackup = false;
        if (!lastBackupStr) {
          shouldBackup = true;
        } else {
          const lastBackupTime = parseInt(lastBackupStr, 10);
          if (isNaN(lastBackupTime) || now - lastBackupTime >= ONE_DAY_MS) {
            shouldBackup = true;
          }
        }

        if (shouldBackup) {
          const dataToBackup = {
            backupVersion: "1.0",
            downloadedAt: new Date().toISOString(),
            tickets,
            history,
            inventory,
            rooms,
            allocations,
            warranty
          };

          const totalRecords = 
            dataToBackup.tickets.length + 
            dataToBackup.history.length + 
            dataToBackup.inventory.length + 
            dataToBackup.rooms.length + 
            dataToBackup.allocations.length + 
            dataToBackup.warranty.length;
          
          if (totalRecords === 0) {
            const localData = loadData();
            dataToBackup.tickets = localData.tickets;
            dataToBackup.history = localData.history;
            dataToBackup.inventory = localData.inventory;
            dataToBackup.rooms = localData.rooms;
            dataToBackup.allocations = localData.allocations;
            dataToBackup.warranty = localData.warranty;
            
            const localRecords = 
              dataToBackup.tickets.length + 
              dataToBackup.history.length + 
              dataToBackup.inventory.length + 
              dataToBackup.rooms.length + 
              dataToBackup.allocations.length + 
              dataToBackup.warranty.length;
              
            if (localRecords === 0) {
              return;
            }
          }

          // Trigger download for Super Admin only
          const jsonString = JSON.stringify(dataToBackup, null, 2);
          const blob = new Blob([jsonString], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          
          const a = document.createElement("a");
          const dateStr = new Date().toISOString().slice(0, 10);
          a.style.display = "none";
          a.href = url;
          a.download = `BIRLA_SUPER_ADMIN_DB_SNAPSHOT_${dateStr}.json`;
          
          document.body.appendChild(a);
          a.click();
          
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          
          localStorage.setItem("sgs_last_auto_backup_download", String(now));
          console.log("Automatic 24-hour Super Admin backup snapshot downloaded successfully.");
        }
      } catch (err) {
        console.error("Failed to perform automatic Super Admin backup download:", err);
      }
    };

    const timer = setTimeout(runAutoBackup, 5000);
    return () => clearTimeout(timer);
  }, [isLoggedIn, userRole, userEmail, currentTab, tickets, history, inventory, rooms, allocations, warranty]);


  // Google Cloud Data Server Real-Time Synchronization (Role-scoped to minimize daily Firestore read units)
  useEffect(() => {
    if (isParentKioskMode || !isLoggedIn) return;
    if (userRole === "Student") return; // Student portal manages transport_fleet directly
    const isFb = isFirebaseConfigured();
    if (isFb) {
      const localData = loadData();
      const isCounsellingOnlyRole = userRole === "Counsellor";
      const isTeacherRole = userRole === "Teacher";
      const isManagementRole = userRole === "Management";
      const isAdminRole = !isCounsellingOnlyRole && !isTeacherRole && !isManagementRole;

      const itUnsubs = (isCounsellingOnlyRole || isManagementRole) ? [] : [
        syncCollection<Ticket>("tickets", (items) => {
          if (localStorage.getItem("sgs_wiping_database") === "true") {
            setTickets([]);
            return;
          }
          if (Array.isArray(items)) {
            setTickets(items);
            saveData({ tickets: items });
            localStorage.setItem("sgs_last_sync_tickets", new Date().toISOString());
          }
        }, localData.tickets),

        syncCollection<Room>("rooms", (items) => {
          if (localStorage.getItem("sgs_wiping_database") === "true") {
            setRooms([]);
            return;
          }
          if (Array.isArray(items)) {
            setRooms(items);
            saveData({ rooms: items });
            localStorage.setItem("sgs_last_sync_rooms", new Date().toISOString());
          }
        }, localData.rooms),

        ...(!isTeacherRole ? [
          syncCollection<InventoryItem>("inventory", (items) => {
            if (localStorage.getItem("sgs_wiping_database") === "true") {
              setInventory([]);
              return;
            }
            if (Array.isArray(items)) {
              setInventory(items);
              saveData({ inventory: items });
              localStorage.setItem("sgs_last_sync_inventory", new Date().toISOString());
            }
          }, localData.inventory)
        ] : []),

        ...(isAdminRole ? [
          syncCollection<Ticket>("history", (items) => {
            if (localStorage.getItem("sgs_wiping_database") === "true") {
              setHistory([]);
              return;
            }
            if (Array.isArray(items)) {
              setHistory(items);
              saveData({ history: items });
              localStorage.setItem("sgs_last_sync_history", new Date().toISOString());
            }
          }, localData.history),

          syncCollection<EmployeeAllocation>("allocations", (items) => {
            if (localStorage.getItem("sgs_wiping_database") === "true") {
              setAllocations([]);
              return;
            }
            if (Array.isArray(items)) {
              setAllocations(items);
              saveData({ allocations: items });
              localStorage.setItem("sgs_last_sync_allocations", new Date().toISOString());
            }
          }, localData.allocations),

          syncCollection<WarrantyContract>("warranty", (items) => {
            if (localStorage.getItem("sgs_wiping_database") === "true") {
              setWarranty([]);
              return;
            }
            if (Array.isArray(items)) {
              setWarranty(items);
              saveData({ warranty: items });
              localStorage.setItem("sgs_last_sync_warranty", new Date().toISOString());
            }
          }, localData.warranty)
        ] : [])
      ];

      const counsellingUnsubs = isTeacherRole ? [] : [
        syncCollection<{ id: string; enquiryNo?: string; sourceParentEntryId?: string }>("deleted_counselling_forms", (deletedDocs, meta) => {
          if (Array.isArray(deletedDocs)) {
            const rawIds = deletedDocs.flatMap(extractDeletedDocTokens);
            if (!meta?.fromCache) {
              deletedFormsLoadedRef.current = true;
              replaceDeletedEnquiryIds(mergeWithPendingDeletes(rawIds));
            } else if (rawIds.length > 0) {
              recordDeletedEnquiryIds(rawIds);
            }
            if (cloudFormsRef.current !== null) {
              const effectiveParents = cloudParentsRef.current ?? loadParentSelfEntries();
              const unified = computeCloudAuthoritativeEnquiries(
                cloudFormsRef.current || [],
                effectiveParents,
                counsellingEnquiriesRef.current || [],
                deletedFormsLoadedRef.current && !meta?.fromCache
              );
              counsellingEnquiriesRef.current = unified;
              saveCounselling(unified);
              setCounsellingEnquiries(prev => (JSON.stringify(prev) === JSON.stringify(unified) ? prev : unified));
            }
          }
        }, []),

        syncCollection<ParentSelfEntry>("parent_self_entries", (parentDocs, meta) => {
          if (!Array.isArray(parentDocs)) return;
          // Never overwrite already-verified server state with a stale IndexedDB cache snapshot
          if (meta?.fromCache && cloudSyncVerifiedRef.current && cloudParentsRef.current !== null) return;
          const deletedSetForParents = new Set(getDeletedEnquiryIds().map(x => x.toLowerCase()));
          const filteredParents = parentDocs.filter(p =>
            Boolean(
              p &&
              !deletedSetForParents.has((p.id || "").trim().toLowerCase()) &&
              (p.studentName?.trim() || p.contactNo?.trim() || p.fatherName?.trim() || p.motherName?.trim())
            )
          );
          cloudParentsRef.current = filteredParents;
          parentSelfEntriesRef.current = filteredParents;
          saveParentSelfEntries(filteredParents);
          setParentSelfEntries(prev => (JSON.stringify(prev) === JSON.stringify(filteredParents) ? prev : filteredParents));
          if (cloudFormsRef.current !== null) {
            const unified = computeCloudAuthoritativeEnquiries(
              cloudFormsRef.current || [],
              filteredParents,
              counsellingEnquiriesRef.current || [],
              deletedFormsLoadedRef.current && !meta?.fromCache
            );
            counsellingEnquiriesRef.current = unified;
            saveCounselling(unified);
            setCounsellingEnquiries(prev => (JSON.stringify(prev) === JSON.stringify(unified) ? prev : unified));
          }
        }, []),

        syncCollection<CounsellingEnquiry>("counselling_forms", (items, meta) => {
          if (localStorage.getItem("sgs_wiping_database") === "true") {
            setCounsellingEnquiries([]);
            return;
          }
          // Ignore stale cached snapshots once fresh server data has arrived in this session
          if (meta?.fromCache && cloudSyncVerifiedRef.current && cloudFormsRef.current !== null) return;

          const deletedSet = new Set(getDeletedEnquiryIds().map(x => x.toLowerCase()));
          if (!items) return;

          if (items.length === 0) {
            if (localStorage.getItem("sgs_wiping_database") === "true") {
              cloudFormsRef.current = [];
              counsellingEnquiriesRef.current = [];
              saveCounselling([]);
              setCounsellingEnquiries([]);
            }
            return;
          }

          // Clean up any legacy timestamp-suffixed or explicitly deleted documents in Firestore (only from live server snapshots)
          if (!meta?.fromCache) {
            items.forEach(item => {
              if (item.id && /_(\d{10,})$/.test(item.id)) {
                deleteDocument("counselling_forms", item.id).catch(() => {});
              }
              const eId = (item.id || "").trim().toLowerCase();
              const eNo = (item.enquiryNo || "").trim().toLowerCase();
              const eSrc = (item.sourceParentEntryId || "").trim().toLowerCase();
              if (
                (eId && deletedSet.has(eId)) ||
                (eNo && !eId.includes("__") && deletedSet.has(eNo)) ||
                (eSrc && deletedSet.has(eSrc))
              ) {
                if (item.id) deleteDocument("counselling_forms", item.id).catch(() => {});
                if (item.enquiryNo && !eId.includes("__")) deleteDocument("counselling_forms", item.enquiryNo).catch(() => {});
              }
            });
          }

          // Standardize ID & normalize counsellor without dropping colliding students
          const nonDeletedItems = items
            .filter(e => {
              if (!e) return false;
              const eId = (e.id || "").trim().toLowerCase();
              const eNo = (e.enquiryNo || "").trim().toLowerCase();
              const eSrc = (e.sourceParentEntryId || "").trim().toLowerCase();
              if (eId && deletedSet.has(eId)) return false;
              if (eNo && !eId.includes("__") && deletedSet.has(eNo)) return false;
              if (eSrc && deletedSet.has(eSrc)) return false;
              return true;
            })
            .map(e => {
              const rawDocId = (e.id || "").trim();
              const preferredDocId = (rawDocId && rawDocId.includes("__")) ? rawDocId : (e.enquiryNo || rawDocId);
              if (rawDocId && preferredDocId) {
                const key = preferredDocId.trim().toLowerCase();
                if (!rawFormDocIdsRef.current.has(key)) rawFormDocIdsRef.current.set(key, new Set());
                rawFormDocIdsRef.current.get(key)!.add(rawDocId);
              }
              const base = { ...e, id: preferredDocId };
              const { normalized, wasChanged } = normalizeEnquiryCounsellor(base);
              if (wasChanged && !meta?.fromCache && normalized.id && !normalizedMigratedIdsRef.current.has(normalized.id)) {
                normalizedMigratedIdsRef.current.add(normalized.id);
                saveDocument("counselling_forms", normalized.id, prepareEnquiryForFirestore(normalized)).catch(() => {});
              }
              return normalized;
            });

          cloudFormsRef.current = nonDeletedItems;
          const effectiveParents = cloudParentsRef.current ?? loadParentSelfEntries();
          const allowPush = deletedFormsLoadedRef.current && !meta?.fromCache;

          const unified = computeCloudAuthoritativeEnquiries(
            nonDeletedItems,
            effectiveParents,
            counsellingEnquiriesRef.current || [],
            allowPush
          );
          counsellingEnquiriesRef.current = unified;
          saveCounselling(unified);

          if (!meta?.fromCache) {
            fetch("/api/counselling", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(unified)
            }).catch(() => {});
          }
          setCounsellingEnquiries(prev => (JSON.stringify(prev) === JSON.stringify(unified) ? prev : unified));

          if (!meta?.fromCache) {
            cloudSyncVerifiedRef.current = true;
            setIsCloudSyncing(false);
            setLastCloudSyncAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
          }
        }, []),

        syncCollection<CounsellorAccount>("counsellor_accounts", (items) => {
          if (localStorage.getItem("sgs_wiping_database") === "true") {
            setCounsellorAccounts([]);
            return;
          }
          // Actively purge any obsolete duplicate documents like "R SOWJANYA" from Firestore
          (items || []).forEach(item => {
            if (isObsoleteOrDuplicateCounsellorAccount(item)) {
              if (item.id) deleteDocument("counsellor_accounts", item.id).catch(() => {});
              if (item.username) deleteDocument("counsellor_accounts", item.username.toLowerCase()).catch(() => {});
            }
          });
          const merged = mergeWithDefaultCounsellorAccounts(items || []);
          const cleaned = cleanAndNormalizeCounsellorAccounts(merged);
          setCounsellorAccounts(prev => (JSON.stringify(prev) === JSON.stringify(cleaned) ? prev : cleaned));
          saveCounsellorAccounts(cleaned);
        }, loadCounsellorAccounts()),

        ...(!isCounsellingOnlyRole ? [
          syncCollection<{ id: string; username?: string }>("deleted_counsellor_accounts", (deletedDocs) => {
            if (deletedDocs && deletedDocs.length > 0) {
              const ids = deletedDocs.map(d => d.id || d.username || "").filter(Boolean);
              recordDeletedCounsellorAccountIds(ids);
              setCounsellorAccounts(prev => {
                const next = mergeWithDefaultCounsellorAccounts(prev, ids);
                return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
              });
            }
          }, []),

          syncDocument<{ lastWipedAt?: number }>("system_metadata", "status", (statusDoc) => {
            if (statusDoc?.lastWipedAt) {
              const localLastWipe = localStorage.getItem("sgs_local_last_wiped") 
                ? parseInt(localStorage.getItem("sgs_local_last_wiped")!, 10) 
                : 0;
              if (statusDoc.lastWipedAt > localLastWipe) {
                localStorage.setItem("sgs_local_last_wiped", String(statusDoc.lastWipedAt));
                clearAllData();
                setTickets([]);
                setHistory([]);
                setInventory([]);
                setRooms([]);
                setAllocations([]);
                setWarranty([]);
              }
            }
          })
        ] : []),
      ];

      const itAccountUnsubs = (isCounsellingOnlyRole || isTeacherRole) ? [] : [
        ...(isAdminRole ? [
          syncCollection<{ id: string; username?: string }>("deleted_it_staff_accounts", (deletedDocs) => {
            if (deletedDocs && deletedDocs.length > 0) {
              const ids = deletedDocs.map(d => d.id || d.username || "").filter(Boolean);
              if (ids.length > 0) recordDeletedITStaffAccountId(ids[0]);
            }
          }, []),

          syncCollection<ITStaffAccount>("it_staff_accounts", (items) => {
            if (localStorage.getItem("sgs_wiping_database") === "true") {
              return;
            }
            const merged = mergeWithDefaultITStaffAccounts(items || []);
            setItStaffAccounts(merged);
            saveITStaffAccounts(merged);
          }, loadITStaffAccounts()),

          syncCollection<{ id: string; username?: string }>("deleted_management_accounts", (deletedDocs) => {
            if (deletedDocs && deletedDocs.length > 0) {
              deletedDocs.forEach(d => {
                if (d.id || d.username) recordDeletedManagementAccountId(d.id, d.username);
              });
              setManagementAccounts(prev => mergeWithDefaultManagementAccounts(prev));
            }
          }, [])
        ] : []),

        syncCollection<ManagementAccount>("management_accounts", (items) => {
          if (localStorage.getItem("sgs_wiping_database") === "true") {
            return;
          }
          const merged = mergeWithDefaultManagementAccounts(items || []);
          setManagementAccounts(merged);
          saveManagementAccounts(merged);
        }, loadManagementAccounts()),
      ];

      const unsubs = [...itUnsubs, ...counsellingUnsubs, ...itAccountUnsubs];

      return () => {
        unsubs.forEach((unsub) => unsub());
      };
    }
  }, [isLoggedIn, isParentKioskMode, userRole]);

  // Sync utility to update documents on Firestore and process deletions with MongoDB dual-write
  const syncUpdates = <T extends { id: string }>(
    col: string,
    newList: T[],
    oldList: T[]
  ) => {
    // 1. Local Storage persistence
    saveData({ [col]: newList });

    const newKeys = new Set(newList.map((i) => i.id));
    const oldMap = new Map((oldList || []).map((i) => [i.id, i]));

    // 2. Principal Firestore sync (Only write items that actually changed; decoupled from read quota)
    if (isFirebaseConfigured()) {
      newList.forEach((item) => {
        const prev = oldMap.get(item.id);
        if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) {
          saveDocument(col, item.id, item);
        }
      });
      oldList.forEach((item) => {
        if (!newKeys.has(item.id)) {
          deleteDocument(col, item.id);
        }
      });
    }

    // 3. Mirror to Active Online Replication Node (MongoDB Cluster0)
    newList.forEach((item) => {
      const prev = oldMap.get(item.id);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) {
        saveToMongoBackup(col, item);
      }
    });
    oldList.forEach((item) => {
      if (!newKeys.has(item.id)) {
        deleteFromMongoBackup(col, item.id);
      }
    });
  };

  const handleImportFromBackup = (data: {
    tickets: Ticket[];
    history: Ticket[];
    inventory: InventoryItem[];
    rooms: Room[];
    allocations: EmployeeAllocation[];
    warranty: WarrantyContract[];
  }) => {
    saveData(data);

    setTickets(data.tickets);
    setHistory(data.history);
    setInventory(data.inventory);
    setRooms(data.rooms);
    setAllocations(data.allocations);
    setWarranty(data.warranty);

    if (isFirebaseConfigured()) {
      syncBulkArrayToFirebase("tickets", data.tickets);
      syncBulkArrayToFirebase("history", data.history);
      syncBulkArrayToFirebase("inventory", data.inventory);
      syncBulkArrayToFirebase("rooms", data.rooms);
      syncBulkArrayToFirebase("allocations", data.allocations);
      syncBulkArrayToFirebase("warranty", data.warranty);
    }
  };

  // Update global tickets array + auto persistence
  const handleUpdateTickets = (
    tkts: Ticket[],
    hst?: Ticket[],
    inv?: InventoryItem[],
    rms?: Room[],
    allocs?: EmployeeAllocation[]
  ) => {
    syncUpdates("tickets", tkts, tickets);
    setTickets(tkts);

    if (hst) {
      syncUpdates("history", hst, history);
      setHistory(hst);
    }
    if (inv) {
      syncUpdates("inventory", inv, inventory);
      setInventory(inv);
    }
    if (rms) {
      syncUpdates("rooms", rms, rooms);
      setRooms(rms);
    }
    if (allocs) {
      syncUpdates("allocations", allocs, allocations);
      setAllocations(allocs);
    }
  };

  // Update other arrays + persistence
  const handleUpdateInventory = (inv: InventoryItem[]) => {
    syncUpdates("inventory", inv, inventory);
    setInventory(inv);
  };

  const handleUpdateRooms = (rms: Room[]) => {
    syncUpdates("rooms", rms, rooms);
    setRooms(rms);
  };

  const handleUpdateAllocations = (allocs: EmployeeAllocation[], inv?: InventoryItem[]) => {
    syncUpdates("allocations", allocs, allocations);
    setAllocations(allocs);
    if (inv) {
      syncUpdates("inventory", inv, inventory);
      setInventory(inv);
    }
  };

  const handleUpdateWarranty = (war: WarrantyContract[]) => {
    syncUpdates("warranty", war, warranty);
    setWarranty(war);
  };

  const handleSaveCounselling = (enquiry: CounsellingEnquiry) => {
    const saveTimestamp = Date.now();
    // Guard against ENQ-number collisions with a DIFFERENT student in cloud or current state
    let resolvedNo = (enquiry.enquiryNo || enquiry.id || "").trim();
    const knownPool = cloudFormsRef.current || counsellingEnquiries;
    if (resolvedNo) {
      const colliding = knownPool.find(
        e => e && ((e.id || "").trim().toLowerCase() === resolvedNo.toLowerCase() || (e.enquiryNo || "").trim().toLowerCase() === resolvedNo.toLowerCase())
      );
      const isSameSourceDraft = Boolean(
        colliding &&
        colliding.sourceParentEntryId &&
        enquiry.sourceParentEntryId &&
        colliding.sourceParentEntryId === enquiry.sourceParentEntryId &&
        (colliding.id === enquiry.id || (colliding.enquiryNo || "").trim().toLowerCase() === resolvedNo.toLowerCase())
      );
      if (colliding && !isSameStudentRecord(colliding, enquiry) && !isSameSourceDraft) {
        let maxN = 0;
        knownPool.forEach(e => {
          const n = extractEnquirySerialNum(e?.enquiryNo);
          if (n && n > maxN) maxN = n;
        });
        resolvedNo = formatCanonicalEnquiryNo(maxN + 1);
      }
    }
    const serial = extractEnquirySerialNum(resolvedNo);
    if (serial) recordHighestEnquiryNumber(serial);

    const alreadyQueuedOrUploadedByRecorder = Boolean(
      (enquiry.audioRecording as any)?.cloudUploadedThisSession ||
      (enquiry.audioRecording as any)?.queuedBackgroundUpload
    );
    const existingStateMatch = (counsellingEnquiriesRef.current || knownPool).find((e) =>
      e &&
      (e.id === (resolvedNo || enquiry.id) ||
        (resolvedNo && e.enquiryNo && e.enquiryNo.toLowerCase() === resolvedNo.toLowerCase()))
    );
    const sanitizedAudioRec = enquiry.audioRecording ? (() => {
      const copy: any = { ...enquiry.audioRecording };
      delete copy.cloudUploadedThisSession;
      delete copy.queuedBackgroundUpload;
      const existingRec: any = existingStateMatch?.audioRecording;
      if (existingRec) {
        const sameAudio =
          (copy.fileName && existingRec.fileName && copy.fileName.toLowerCase() === existingRec.fileName.toLowerCase()) ||
          (copy.storageKey && existingRec.storageKey && copy.storageKey.toLowerCase() === existingRec.storageKey.toLowerCase()) ||
          (copy.id && existingRec.id && copy.id.toLowerCase() === existingRec.id.toLowerCase());
        if (sameAudio) {
          if (existingRec.cloudR2Synced && !copy.cloudR2Synced) copy.cloudR2Synced = true;
          if (existingRec.audioUrl && !copy.audioUrl) copy.audioUrl = existingRec.audioUrl;
          if (existingRec.driveFileUrl && !copy.driveFileUrl) copy.driveFileUrl = existingRec.driveFileUrl;
          if (existingRec.driveFileId && !copy.driveFileId) copy.driveFileId = existingRec.driveFileId;
          if (existingRec.driveSyncedAt && !copy.driveSyncedAt) copy.driveSyncedAt = existingRec.driveSyncedAt;
        }
      }
      const safeDur = sanitizeAudioDuration(copy.durationSeconds, 0);
      copy.durationSeconds = safeDur;
      if (safeDur > 0 && (!copy.durationFormatted || copy.durationFormatted === "00:00")) {
        copy.durationFormatted = formatAudioDuration(safeDur);
      }
      return copy;
    })() : undefined;

    const cleanEnquiry: CounsellingEnquiry = {
      ...enquiry,
      ...(sanitizedAudioRec ? { audioRecording: sanitizedAudioRec } : {}),
      id: resolvedNo || enquiry.id,
      enquiryNo: resolvedNo || enquiry.enquiryNo,
      updatedAtTimestamp: saveTimestamp
    };

    // Unmark from deleted records & track pending cloud sync until confirmed in Firestore
    unmarkDeletedEnquiryId(cleanEnquiry.id, cleanEnquiry.enquiryNo);
    if (cleanEnquiry.id) pendingDeletedIdsRef.current.delete(cleanEnquiry.id.trim().toLowerCase());
    if (cleanEnquiry.enquiryNo) pendingDeletedIdsRef.current.delete(cleanEnquiry.enquiryNo.trim().toLowerCase());
    markEnquiryUnsynced(cleanEnquiry.id, cleanEnquiry.enquiryNo);
    if (isFirebaseConfigured()) {
      deleteDocument("deleted_counselling_forms", (cleanEnquiry.id || "").toLowerCase()).catch(() => {});
      if (cleanEnquiry.enquiryNo) {
        deleteDocument("deleted_counselling_forms", cleanEnquiry.enquiryNo.toLowerCase()).catch(() => {});
      }
    }

    // Helper function to persist to Firestore safely without exceeding 1MB doc size
    const saveToFirestore = (targetEnquiry: CounsellingEnquiry) => {
      if (!isFirebaseConfigured()) return;
      const firestoreEnquiry = prepareEnquiryForFirestore(targetEnquiry);
      const targetDocId = (targetEnquiry.enquiryNo || targetEnquiry.id || `ENQ-${Date.now()}`).trim();
      const syncSig = `${targetDocId.toLowerCase()}:${targetEnquiry.updatedAtTimestamp || saveTimestamp}`;
      backfilledIdsRef.current.add(syncSig);

      // Strictly save 1 document per form into canonical counselling_forms collection with automatic retry
      const attemptSave = (attempt: number) => {
        saveDocument("counselling_forms", targetDocId, firestoreEnquiry)
          .then((ok) => {
            if (ok) {
              unmarkEnquiryUnsynced(targetDocId, targetEnquiry.id, targetEnquiry.enquiryNo);
            } else if (attempt < 2) {
              setTimeout(() => attemptSave(attempt + 1), attempt === 0 ? 900 : 2500);
            } else {
              backfilledIdsRef.current.delete(syncSig);
            }
          })
          .catch(() => {
            if (attempt < 2) {
              setTimeout(() => attemptSave(attempt + 1), attempt === 0 ? 900 : 2500);
            } else {
              backfilledIdsRef.current.delete(syncSig);
            }
          });
      };
      attemptSave(0);

      // Clean up legacy document if targetEnquiry previously had a timestamp-suffixed ID
      if (enquiry.id && enquiry.id !== targetDocId && /_(\d{10,})$/.test(enquiry.id)) {
        deleteDocument("counselling_forms", enquiry.id);
      }
    };

    // 1. Immediately persist synchronously to LocalStorage & update state
    setCounsellingEnquiries((prev) => {
      const idx = prev.findIndex((e) => {
        const idOrNoMatches = (e.id === cleanEnquiry.id) || (cleanEnquiry.enquiryNo && e.enquiryNo && e.enquiryNo.toLowerCase() === cleanEnquiry.enquiryNo.toLowerCase());
        if (!idOrNoMatches) return false;
        if (isSameStudentRecord(e, cleanEnquiry)) return true;
        return Boolean(
          e.sourceParentEntryId &&
          cleanEnquiry.sourceParentEntryId &&
          e.sourceParentEntryId === cleanEnquiry.sourceParentEntryId &&
          e.id === cleanEnquiry.id
        );
      });
      let nextList: CounsellingEnquiry[];
      if (idx >= 0) {
        const existingRec: any = prev[idx]?.audioRecording;
        const incomingRec: any = cleanEnquiry.audioRecording;
        let mergedAudio = incomingRec;
        if (existingRec && incomingRec) {
          const sameAudio =
            (incomingRec.fileName && existingRec.fileName && incomingRec.fileName.toLowerCase() === existingRec.fileName.toLowerCase()) ||
            (incomingRec.storageKey && existingRec.storageKey && incomingRec.storageKey.toLowerCase() === existingRec.storageKey.toLowerCase()) ||
            (incomingRec.id && existingRec.id && incomingRec.id.toLowerCase() === existingRec.id.toLowerCase());
          if (sameAudio) {
            mergedAudio = {
              ...incomingRec,
              cloudR2Synced: Boolean(incomingRec.cloudR2Synced || existingRec.cloudR2Synced),
              audioUrl: incomingRec.audioUrl || existingRec.audioUrl,
              driveFileUrl: incomingRec.driveFileUrl || existingRec.driveFileUrl,
              driveFileId: incomingRec.driveFileId || existingRec.driveFileId,
              driveSyncedAt: incomingRec.driveSyncedAt || existingRec.driveSyncedAt
            };
          }
        }
        nextList = [...prev];
        nextList[idx] = mergedAudio ? { ...cleanEnquiry, audioRecording: mergedAudio } : cleanEnquiry;
      } else {
        nextList = [cleanEnquiry, ...prev];
      }

      // If this enquiry has audio recording and is part of a sibling admission, ensure linked sibling also gets the shared recording
      if (cleanEnquiry.audioRecording && (cleanEnquiry.isSibling || cleanEnquiry.siblingEnquiryNo)) {
        const sibIdx = nextList.findIndex((o) => 
          o && o.id !== cleanEnquiry.id && (
            (cleanEnquiry.siblingEnquiryNo && (o.enquiryNo || o.id).toLowerCase() === cleanEnquiry.siblingEnquiryNo.toLowerCase()) ||
            (o.siblingEnquiryNo && (cleanEnquiry.enquiryNo || cleanEnquiry.id).toLowerCase() === o.siblingEnquiryNo.toLowerCase())
          )
        );
        if (sibIdx >= 0 && !nextList[sibIdx].audioRecording) {
          const linkedSib: CounsellingEnquiry = {
            ...nextList[sibIdx],
            updatedAtTimestamp: saveTimestamp,
            audioRecording: {
              ...cleanEnquiry.audioRecording,
              id: `${cleanEnquiry.audioRecording.id || nextList[sibIdx].id || nextList[sibIdx].enquiryNo}-SIB`,
              storageKey: cleanEnquiry.audioRecording.storageKey || cleanEnquiry.audioRecording.id,
              enquiryNo: nextList[sibIdx].enquiryNo || nextList[sibIdx].id,
              studentName: nextList[sibIdx].studentName,
              isJointSiblingSession: true,
              jointSiblingNames: cleanEnquiry.audioRecording.jointSiblingNames || `${cleanEnquiry.studentName} & ${nextList[sibIdx].studentName}`
            }
          };
          nextList[sibIdx] = linkedSib;
          saveToFirestore(linkedSib);
        }
      }

      counsellingEnquiriesRef.current = nextList;
      saveCounselling(nextList);
      return nextList;
    });

    // 2. Save to Firestore
    saveToFirestore(cleanEnquiry);

    // 3. Background Cloud R2 / Server Audio Upload (deduplicated by fileName/storageKey so joint siblings upload once without getting skipped)
    const recMeta: any = cleanEnquiry.audioRecording;
    const queueLookupKey = recMeta?.fileName || recMeta?.storageKey || cleanEnquiry.enquiryNo || cleanEnquiry.id;
    if (
      !alreadyQueuedOrUploadedByRecorder &&
      recMeta &&
      !recMeta.cloudR2Synced &&
      !isJobInBackgroundAudioQueue(queueLookupKey) &&
      ((recMeta.audioData && recMeta.audioData.length > 50) || recMeta.storageKey || recMeta.fileName)
    ) {
      const r2FileName = recMeta.fileName || `${cleanEnquiry.enquiryNo || cleanEnquiry.id || "ENQ"}_Meeting_${new Date().toISOString().slice(0, 10)}.webm`;
      enqueueBackgroundAudioUpload({
        enquiryId: cleanEnquiry.id,
        enquiryNo: cleanEnquiry.enquiryNo || cleanEnquiry.id,
        recordingId: recMeta.id || r2FileName,
        storageKey: recMeta.storageKey || recMeta.id || r2FileName,
        fileName: r2FileName,
        mimeType: recMeta.mimeType || "audio/webm",
        durationSeconds: sanitizeAudioDuration(recMeta.durationSeconds, 10),
        fileSizeBytes: recMeta.fileSizeBytes,
        studentName: cleanEnquiry.studentName,
        counsellorId: cleanEnquiry.counsellorId,
        counsellorName: cleanEnquiry.counsellorName,
        applyingForClass: cleanEnquiry.applyingForClass,
        parentLanguage: recMeta.parentLanguage,
        meetingTextSummary: recMeta.meetingTextSummary,
        audioSource: recMeta.audioSource || "Hardware Microphone",
        runServerTranscribe: false,
        fallbackBase64Data: typeof recMeta.audioData === "string" ? recMeta.audioData : undefined
      });
    }

    // 4. Express Server API metadata sync (lightweight — strips inline audioData)
    try {
      const cleanServerEnquiry = { ...cleanEnquiry };
      if (cleanServerEnquiry.audioRecording) {
        cleanServerEnquiry.audioRecording = { ...cleanServerEnquiry.audioRecording };
        delete (cleanServerEnquiry.audioRecording as any).audioData;
      }
      fetch("/api/counselling", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleanServerEnquiry)
      }).catch(() => {});
    } catch (_) {}
  };

  const executeCounsellingDelete = (rawIds: string[]) => {
    if (!Array.isArray(rawIds) || rawIds.length === 0) return;

    const currentList =
      counsellingEnquiriesRef.current && counsellingEnquiriesRef.current.length > 0
        ? counsellingEnquiriesRef.current
        : loadCounselling();
    const currentParents =
      parentSelfEntriesRef.current && parentSelfEntriesRef.current.length > 0
        ? parentSelfEntriesRef.current
        : loadParentSelfEntries();

    const exactRemoveIdsLower = new Set<string>();
    const primaryRemoveNosLower = new Set<string>();
    const parentIdsToRemoveLower = new Set<string>();
    const tombstoneTokens = new Set<string>();
    const expiry = Date.now() + 60000;

    type ResolvedDeleteItem = {
      rawId: string;
      rawIdLower: string;
      target: CounsellingEnquiry | undefined;
      effectiveId: string;
      effectiveIdLower: string;
      isCollisionSuffixed: boolean;
      effectiveNo: string;
      effectiveNoLower: string;
    };

    const resolvedItems: ResolvedDeleteItem[] = [];

    // Pass 1: Resolve exact target records & IDs first before touching any shared parent_self_entries
    rawIds.forEach((rawIdInput) => {
      const rawId = String(rawIdInput || "").trim();
      if (!rawId) return;
      const rawIdLower = rawId.toLowerCase();

      // Match exact ID first so colliding ENQ numbers never delete the wrong sibling/student
      const target =
        currentList.find((e) => (e.id || "").trim().toLowerCase() === rawIdLower) ||
        (cloudFormsRef.current || []).find((e) => (e.id || "").trim().toLowerCase() === rawIdLower) ||
        currentList.find((e) => (e.enquiryNo || "").trim().toLowerCase() === rawIdLower);

      const effectiveId = (target?.id || rawId).trim();
      const effectiveIdLower = effectiveId.toLowerCase();
      const isCollisionSuffixed = effectiveId.includes("__");
      const effectiveNo = (target?.enquiryNo || (!isCollisionSuffixed ? rawId : "")).trim();
      const effectiveNoLower = effectiveNo.toLowerCase();

      exactRemoveIdsLower.add(rawIdLower);
      exactRemoveIdsLower.add(effectiveIdLower);
      tombstoneTokens.add(rawIdLower);
      tombstoneTokens.add(effectiveIdLower);
      if (!isCollisionSuffixed && effectiveNoLower) {
        primaryRemoveNosLower.add(effectiveNoLower);
        tombstoneTokens.add(effectiveNoLower);
      }

      resolvedItems.push({
        rawId,
        rawIdLower,
        target,
        effectiveId,
        effectiveIdLower,
        isCollisionSuffixed,
        effectiveNo,
        effectiveNoLower
      });
    });

    // Check which enquiries remain alive after deleting ONLY the requested targets (protects surviving sibling)
    const isExplicitlyRemovedEnquiry = (e?: CounsellingEnquiry | null): boolean => {
      if (!e) return true;
      const eIdLower = (e.id || "").trim().toLowerCase();
      const eNoLower = (e.enquiryNo || "").trim().toLowerCase();
      if (eIdLower && exactRemoveIdsLower.has(eIdLower)) return true;
      if (eNoLower && !eIdLower.includes("__") && primaryRemoveNosLower.has(eNoLower)) return true;
      return false;
    };

    const survivingEnquiries = [
      ...currentList,
      ...(cloudFormsRef.current || [])
    ].filter((e) => e && !isExplicitlyRemovedEnquiry(e));

    const activeParentIdsNeededBySurvivors = new Set<string>(
      survivingEnquiries
        .map((e) => (e.sourceParentEntryId || "").trim().toLowerCase())
        .filter(Boolean)
    );

    // Pass 2: Handle linked parent_self_entries & Firestore/server persistence safely
    resolvedItems.forEach(({
      rawId,
      rawIdLower,
      target,
      effectiveId,
      effectiveIdLower,
      isCollisionSuffixed,
      effectiveNoLower
    }) => {
      const candidateParentIds = new Set<string>();
      if (target?.sourceParentEntryId) {
        candidateParentIds.add(target.sourceParentEntryId.trim());
      }
      if (effectiveId.includes("__")) {
        const suffix = effectiveId.slice(effectiveId.indexOf("__") + 2).trim();
        if (/^(pse|onl)-/i.test(suffix)) {
          const cleanSuffix = suffix.replace(/_(\d{1,2})$/, "");
          candidateParentIds.add(cleanSuffix);
        }
      }
      currentParents.forEach((p) => {
        if (!p || !p.id) return;
        const pIdLower = p.id.trim().toLowerCase();
        if (candidateParentIds.has(p.id) || pIdLower === rawIdLower || pIdLower === effectiveIdLower) {
          candidateParentIds.add(p.id);
          return;
        }
        if (
          !isCollisionSuffixed &&
          p.completedEnquiryNo &&
          effectiveNoLower &&
          p.completedEnquiryNo.trim().toLowerCase() === effectiveNoLower &&
          (!target || isSameStudentRecord(target, p))
        ) {
          candidateParentIds.add(p.id);
          return;
        }
        if (
          target &&
          p.status !== "pending" &&
          p.status !== "dismissed" &&
          (p.studentName || "").trim().toLowerCase() === (target.studentName || "").trim().toLowerCase() &&
          isSameStudentRecord(target, p)
        ) {
          candidateParentIds.add(p.id);
        }
      });

      // Only remove parent_self_entries if NO surviving sibling still shares that parent entry ID
      const hasSharedParentSurvivor = Array.from(candidateParentIds).some((pid) =>
        activeParentIdsNeededBySurvivors.has(pid.trim().toLowerCase())
      );

      const matchedParentIds = new Set<string>(
        Array.from(candidateParentIds).filter(
          (pid) => !activeParentIdsNeededBySurvivors.has(pid.trim().toLowerCase())
        )
      );

      matchedParentIds.forEach((pid) => {
        parentIdsToRemoveLower.add(pid.toLowerCase());
        tombstoneTokens.add(pid.toLowerCase());
      });

      const firstParentId = Array.from(matchedParentIds)[0];
      unmarkEnquiryUnsynced(rawId, target?.id, isCollisionSuffixed ? undefined : target?.enquiryNo, firstParentId);

      // Persist deletion to Express server (tell server whether a surviving sibling still needs shared parent/audio)
      try {
        fetch(
          `/api/counselling/${encodeURIComponent(effectiveId)}?collision=${isCollisionSuffixed ? "1" : "0"}&preserveParent=${hasSharedParentSurvivor ? "1" : "0"}`,
          { method: "DELETE" }
        ).catch(() => {});
      } catch (_) {}

      matchedParentIds.forEach((pid) => {
        try {
          fetch(`/api/parent-self-entry/${encodeURIComponent(pid)}`, { method: "DELETE" }).catch(() => {});
        } catch (_) {}
      });

      // Persist permanent deletion + tombstone in Firestore
      if (isFirebaseConfigured()) {
        const rawDocIds = rawFormDocIdsRef.current.get(effectiveIdLower);
        if (rawDocIds) {
          rawDocIds.forEach((origDocId) => {
            deleteDocument("counselling_forms", origDocId).catch(() => {});
          });
          rawFormDocIdsRef.current.delete(effectiveIdLower);
        }

        deleteDocument("counselling_forms", rawId).catch(() => {});
        if (target?.id && target.id !== rawId) {
          deleteDocument("counselling_forms", target.id).catch(() => {});
        }
        if (!isCollisionSuffixed && target?.enquiryNo) {
          deleteDocument("counselling_forms", target.enquiryNo).catch(() => {});
        }

        matchedParentIds.forEach((pid) => {
          deleteDocument("parent_self_entries", pid).catch(() => {});
        });

        const delDocId = effectiveIdLower.replace(/\//g, "_");
        const delPayload: Record<string, any> = {
          id: delDocId,
          deletedAt: Date.now()
        };
        if (hasSharedParentSurvivor) {
          delPayload.preserveParent = true;
        }
        if (!isCollisionSuffixed && effectiveNoLower) {
          delPayload.enquiryNo = effectiveNoLower;
        }
        if (firstParentId) {
          delPayload.sourceParentEntryId = firstParentId.toLowerCase();
        }
        saveDocument("deleted_counselling_forms", delDocId, delPayload).catch(() => {});
      }
    });

    tombstoneTokens.forEach((tok) => {
      pendingDeletedIdsRef.current.set(tok, expiry);
    });
    recordDeletedEnquiryIds(Array.from(tombstoneTokens));

    const filterEnquiryList = (list: CounsellingEnquiry[]) =>
      list.filter((e) => {
        if (!e) return false;
        const eIdLower = (e.id || "").trim().toLowerCase();
        const eNoLower = (e.enquiryNo || "").trim().toLowerCase();
        const eSrcLower = (e.sourceParentEntryId || "").trim().toLowerCase();
        if (eIdLower && exactRemoveIdsLower.has(eIdLower)) return false;
        if (eNoLower && !eIdLower.includes("__") && primaryRemoveNosLower.has(eNoLower)) return false;
        if (eSrcLower && parentIdsToRemoveLower.has(eSrcLower)) return false;
        return true;
      });

    if (cloudFormsRef.current) {
      cloudFormsRef.current = filterEnquiryList(cloudFormsRef.current);
    }

    setCounsellingEnquiries((prev) => {
      const base = prev && prev.length > 0 ? prev : loadCounselling();
      const nextEnquiries = filterEnquiryList(base);
      counsellingEnquiriesRef.current = nextEnquiries;
      saveCounselling(nextEnquiries);
      return nextEnquiries;
    });

    if (parentIdsToRemoveLower.size > 0) {
      if (cloudParentsRef.current) {
        cloudParentsRef.current = cloudParentsRef.current.filter(
          (p) => !p || !parentIdsToRemoveLower.has((p.id || "").trim().toLowerCase())
        );
      }
      const nextParents = currentParents.filter(
        (p) => !p || !parentIdsToRemoveLower.has((p.id || "").trim().toLowerCase())
      );
      saveParentSelfEntries(nextParents);
      setParentSelfEntries(nextParents);
    }
  };

  const handleDeleteCounselling = (id: string) => {
    if (!id) return;
    executeCounsellingDelete([id]);
  };

  const handleDeleteMultipleCounselling = (ids: string[]) => {
    if (!Array.isArray(ids) || ids.length === 0) return;
    executeCounsellingDelete(ids);
  };


  const handleSaveCounsellorAccount = (account: CounsellorAccount) => {
    unrecordDeletedCounsellorAccountId(account.id, account.username);

    setCounsellorAccounts((prev) => {
      const base = prev && prev.length > 0 ? prev : loadCounsellorAccounts();
      const idx = base.findIndex((a) => a.id === account.id);
      let nextList: CounsellorAccount[];
      if (idx >= 0) {
        nextList = [...base];
        nextList[idx] = account;
      } else {
        nextList = [...base, account];
      }
      const merged = mergeWithDefaultCounsellorAccounts(nextList);
      saveCounsellorAccounts(merged);
      if (isFirebaseConfigured()) {
        deleteDocument("deleted_counsellor_accounts", (account.id || "").toLowerCase());
        if (account.username) {
          deleteDocument("deleted_counsellor_accounts", account.username.toLowerCase());
        }
        saveDocument("counsellor_accounts", account.id, account);
      }
      try {
        window.dispatchEvent(new Event("counsellor_accounts_updated"));
      } catch {}
      return merged;
    });

    // Persistent server save
    fetch("/api/accounts/counsellor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(account)
    }).catch(err => console.warn("Failed to sync counsellor account to server:", err));
  };

  const handleDeleteCounsellorAccount = (id: string) => {
    setCounsellorAccounts((prev) => {
      const base = prev && prev.length > 0 ? prev : loadCounsellorAccounts();
      const target = base.find((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
      if (target) {
        recordDeletedCounsellorAccountId(target.id, target.username);
      } else {
        recordDeletedCounsellorAccountId(id);
      }
      const nextList = base.filter((a) => a.id !== id && a.username.toLowerCase() !== id.toLowerCase());
      saveCounsellorAccounts(nextList);
      if (isFirebaseConfigured()) {
        deleteDocument("counsellor_accounts", id);
        if (target?.id) deleteDocument("counsellor_accounts", target.id);
        const delId = (target?.id || id).toLowerCase();
        saveDocument("deleted_counsellor_accounts", delId, {
          id: delId,
          username: (target?.username || id).toLowerCase(),
          deletedAt: Date.now()
        });
      }
      try {
        window.dispatchEvent(new Event("counsellor_accounts_updated"));
      } catch {}
      return nextList;
    });

    // Persistent server delete
    fetch(`/api/accounts/counsellor/${encodeURIComponent(id)}`, {
      method: "DELETE"
    }).catch(err => console.warn("Failed to delete counsellor account on server:", err));
  };

  const handleSaveManagementAccount = (account: ManagementAccount) => {
    unrecordDeletedManagementAccountId(account.id, account.username);
    setManagementAccounts((prev) => {
      const idx = prev.findIndex((a) => a.id === account.id || a.username.toLowerCase() === account.username.toLowerCase());
      let nextList: ManagementAccount[];
      if (idx >= 0) {
        nextList = [...prev];
        nextList[idx] = account;
      } else {
        nextList = [...prev, account];
      }
      saveManagementAccounts(nextList);
      if (isFirebaseConfigured()) {
        deleteDocument("deleted_management_accounts", (account.id || "").toLowerCase());
        deleteDocument("deleted_management_accounts", (account.username || "").toLowerCase());
        saveDocument("management_accounts", account.id || account.username, account);
      }
      return nextList;
    });

    // Persistent server save
    fetch("/api/accounts/management", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(account)
    }).catch(err => console.warn("Failed to sync management account to server:", err));

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("management_accounts_updated"));
    }
  };

  const handleDeleteManagementAccount = (id: string) => {
    setManagementAccounts((prev) => {
      const target = prev.find((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
      if (target) {
        recordDeletedManagementAccountId(target.id, target.username);
      } else {
        recordDeletedManagementAccountId(id);
      }
      const nextList = prev.filter((a) => a.id !== id && a.username.toLowerCase() !== id.toLowerCase());
      saveManagementAccounts(nextList);
      if (isFirebaseConfigured()) {
        deleteDocument("management_accounts", id);
        if (target?.id) deleteDocument("management_accounts", target.id);
        const delId = (target?.id || id).toLowerCase();
        saveDocument("deleted_management_accounts", delId, {
          id: delId,
          username: (target?.username || id).toLowerCase(),
          deletedAt: Date.now()
        });
      }
      return nextList;
    });

    // Persistent server delete
    fetch(`/api/accounts/management/${encodeURIComponent(id)}`, {
      method: "DELETE"
    }).catch(err => console.warn("Failed to delete management account on server:", err));
  };

  const handleWipeDatabase = async () => {
    setIsWiping(true);
    localStorage.setItem("sgs_wiping_database", "true");
    try {
      // 1. Instantly clear data in local Storage to []
      const data = clearAllData();
      
      // 2. Instantly reset local React states to reflect changes on UI
      setTickets([]);
      setHistory([]);
      setInventory([]);
      setRooms([]);
      setAllocations([]);
      setWarranty([]);

      // 3. Purge Firestore Collections if connected
      const wipeTimestamp = Date.now();
      localStorage.setItem("sgs_local_last_wiped", String(wipeTimestamp));
      if (isFirebaseConfigured()) {
        await purgeAllCollectionsFromFirebase();
        await saveDocument("system_metadata", "status", {
          lastWipedAt: wipeTimestamp
        });
      }

      // 4. (No MongoDB Mirror)
      // Removed syncToMongoBackup

      // Settle time for subscription snapshot updates to quiet down before refreshing
      await new Promise((resolve) => setTimeout(resolve, 1500));
      localStorage.removeItem("sgs_wiping_database");
      window.location.reload();
    } catch (err) {
      console.error("Wipe failed:", err);
      localStorage.removeItem("sgs_wiping_database");
      window.location.reload();
    } finally {
      setIsWiping(false);
    }
  };

  const handleRestoreDatabaseMock = () => {
    const data = resetToDefaults();
    
    syncUpdates("tickets", data.tickets, tickets);
    syncUpdates("history", data.history, history);
    syncUpdates("inventory", data.inventory, inventory);
    syncUpdates("rooms", data.rooms, rooms);
    syncUpdates("allocations", data.allocations, allocations);
    syncUpdates("warranty", data.warranty, warranty);

    setTickets(data.tickets);
    setHistory(data.history);
    setInventory(data.inventory);
    setRooms(data.rooms);
    setAllocations(data.allocations);
    setWarranty(data.warranty);
  };

  // Dynamically derive automatic warranty items from Inventory Stock registers
  const allWarranties = React.useMemo(() => {
    const autoContracts: WarrantyContract[] = inventory
      .map((item) => {
        const calculatedExpiry = calculateExpiryDate(item.date, item.warranty);
        const isNoCover = !item.warranty || 
                          item.warranty.toLowerCase().includes("no warranty") || 
                          item.warranty.toLowerCase().includes("no warrenty") || 
                          item.warranty.toLowerCase().trim() === "none" ||
                          item.warranty.toLowerCase().trim() === "no" ||
                          item.warranty.toLowerCase().trim() === "n/a" ||
                          item.warranty.toLowerCase().trim() === "na" ||
                          item.warranty.toLowerCase().trim() === "unprotected" ||
                          item.warranty.toLowerCase().trim() === "no active";
        return {
          id: `INV-WAR-${item.id}`,
          itemName: `${item.itemName} (${item.category})`,
          type: (item.warranty || "").toLowerCase().includes("amc") 
            ? ("AMC (Annual Maintenance)" as const) 
            : ("Hardware Warranty" as const),
          expiryDate: isNoCover ? "No Warranty" : calculatedExpiry,
          vendor: item.vendor || "Unknown Supplier",
          registeredOn: item.date,
          isAutoFromInventory: true,
          isNoWarranty: isNoCover
        };
      })
      .filter((w) => !w.isNoWarranty);

    return autoContracts;
  }, [inventory]);

  // Daily check on load/update of warranty contract items
  useEffect(() => {
    if (allWarranties.length > 0) {
      const parseExpiryDate = (dateStr: string): Date | null => {
        if (!dateStr || typeof dateStr !== "string") return null;
        const parts = dateStr.includes("/") ? dateStr.split("/") : dateStr.split("-");
        if (parts.length !== 3) return null;
        const day = parseInt(parts[0].trim(), 10);
        const month = parseInt(parts[1].trim(), 10) - 1;
        const year = parseInt(parts[2].trim(), 10);
        if (isNaN(day) || isNaN(month) || isNaN(year)) return null;
        return new Date(year, month, day);
      };

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const sevenDaysLater = new Date(today);
      sevenDaysLater.setDate(today.getDate() + 7);
      sevenDaysLater.setHours(23, 59, 59, 999);

      const expiring = allWarranties.filter((item) => {
        if (item.isNoWarranty) return false; // skip items without active warranty shield
        const expDate = parseExpiryDate(item.expiryDate);
        if (!expDate) return false;
        
        const cleanExp = new Date(expDate.getFullYear(), expDate.getMonth(), expDate.getDate());
        return cleanExp >= today && cleanExp <= sevenDaysLater;
      });

      if (expiring.length > 0) {
        setExpiringWarranties(prev => (JSON.stringify(prev) === JSON.stringify(expiring) ? prev : expiring));
        setShowWarrantyBanner(prev => (prev ? prev : true));

        if (typeof window !== "undefined" && "Notification" in window) {
          if (Notification.permission === "granted") {
            const listNames = expiring.map(i => i.itemName).slice(0, 3).join(", ");
            const bodyText = expiring.length > 1
              ? `${expiring.length} contracts are expiring in the next 7 days: ${listNames}...`
              : `Warranty for ${listNames} is expiring within 7 days.`;

            new Notification("🛡️ Warranty Service Expiry Warning", {
              body: bodyText,
              icon: "/it_pwa_icon.png"
            });
          }
        }
      } else {
        setExpiringWarranties(prev => (prev.length === 0 ? prev : []));
        setShowWarrantyBanner(prev => (prev ? false : prev));
      }
    } else {
      setExpiringWarranties(prev => (prev.length === 0 ? prev : []));
      setShowWarrantyBanner(prev => (prev ? false : prev));
    }
  }, [allWarranties]);

  const handleRequestNotificationPermission = () => {
    if (typeof window !== "undefined" && "Notification" in window) {
      Notification.requestPermission().then((permission) => {
        if (permission === "granted" && expiringWarranties.length > 0) {
          const listNames = expiringWarranties.map(i => i.itemName).slice(0, 3).join(", ");
          const bodyText = expiringWarranties.length > 1
            ? `${expiringWarranties.length} contracts are expiring in the next 7 days: ${listNames}...`
            : `Warranty for ${listNames} is expiring within 7 days.`;

          new Notification("🛡️ Warranty Service Expiry Warning", {
            body: bodyText,
            icon: "/it_pwa_icon.png"
          });
        }
      });
    }
  };

  // Login handler (strictly tab-isolated session + immediate server-fresh verification)
  const handleLogin = (branch: SchoolBranch, email: string, role: string, allowedTabsParam?: string[] | null) => {
    cloudSyncVerifiedRef.current = false;
    setIsCloudSyncing(isFirebaseConfigured() && role !== "Student" && role !== "Teacher");
    setUserBranch(branch);
    setUserEmail(email);
    setUserRole(role);
    setIsLoggedIn(true);

    if (allowedTabsParam && Array.isArray(allowedTabsParam)) {
      setAllowedTabs(allowedTabsParam);
      if (allowedTabsParam.length > 0 && !allowedTabsParam.includes(currentTab)) {
        setCurrentTab(allowedTabsParam[0]);
      }
    } else {
      setAllowedTabs(null);
    }

    const sessionObj = { branch, email, role, allowedTabs: allowedTabsParam || null };
    const sessionStr = JSON.stringify(sessionObj);
    try {
      sessionStorage.setItem("it_pro_session", sessionStr);
      localStorage.removeItem("it_pro_session");
      localStorage.removeItem("santinostech_current_tab");
    } catch {}
  };

  // Logout handler
  const handleLogout = () => {
    cloudSyncVerifiedRef.current = false;
    cloudFormsRef.current = null;
    cloudParentsRef.current = null;
    deletedFormsLoadedRef.current = false;
    setIsCloudSyncing(false);
    setIsLoggedIn(false);
    setUserEmail("");
    try {
      sessionStorage.removeItem("it_pro_session");
      sessionStorage.removeItem("santinostech_current_tab");
      sessionStorage.removeItem("sgs_active_counsellor");
      sessionStorage.removeItem("sgs_counsellor_override_id");
      localStorage.removeItem("it_pro_session");
      localStorage.removeItem("santinostech_current_tab");
      localStorage.removeItem("sgs_active_counsellor");
      if (typeof window !== "undefined" && window.location.hash) {
        window.location.hash = "";
      }
    } catch {}
    setCurrentTab("dashboard");
  };

  // Switch tabs
  const renderTabContent = () => {
    switch (currentTab) {
      case "dashboard":
        return (
          <Dashboard
            tickets={tickets}
            history={history}
            inventory={inventory}
            rooms={rooms}
            allocations={allocations}
            onNavigateTab={setCurrentTab}
            updateTickets={handleUpdateTickets}
          />
        );
      case "raise-ticket":
        return (
          <RaiseTicket
            rooms={rooms}
            tickets={tickets}
            history={history}
            updateTickets={(tkts) => handleUpdateTickets(tkts)}
            jumpToTab={setCurrentTab}
          />
        );
      case "inventory":
        return (
          <InventoryMaster
            inventory={inventory}
            updateInventory={handleUpdateInventory}
          />
        );
      case "emp-assets":
        return (
          <EmployeeMaster
            allocations={allocations}
            inventory={inventory}
            rooms={rooms}
            updateAllocations={handleUpdateAllocations}
          />
        );
      case "room-master":
        return (
          <RoomMaster
            rooms={rooms}
            updateRooms={handleUpdateRooms}
            allocations={allocations}
          />
        );
      case "analytics":
        return (
          <Analytics
            tickets={tickets}
            history={history}
            inventory={inventory}
            rooms={rooms}
          />
        );
      case "warranty-tracker":
        return (
          <WarrantyTracker
            warranty={allWarranties}
            inventory={inventory}
            updateWarranty={handleUpdateWarranty}
          />
        );
      case "ai-assistant":
        return <AiAssistant tickets={tickets} />;
      case "management":
      case "management-desk":
      case "management-portal":
        return (
          <div className="h-full w-full overflow-y-auto custom-scrollbar">
            <ManagementPortal
              enquiries={counsellingEnquiries}
              onSaveEnquiry={handleSaveCounselling}
              onDeleteEnquiry={handleDeleteCounselling}
              counsellorAccounts={counsellorAccounts}
              managementAccounts={managementAccounts}
              onSaveManagementAccount={handleSaveManagementAccount}
              onDeleteManagementAccount={handleDeleteManagementAccount}
              onSaveCounsellorAccount={handleSaveCounsellorAccount}
              onDeleteCounsellorAccount={handleDeleteCounsellorAccount}
              tickets={tickets}
              rooms={rooms}
              inventory={inventory}
              userRole={userRole}
              userEmail={userEmail}
              theme={theme}
              toggleTheme={toggleTheme}
            />
          </div>
        );
      case "counselling":
      case "counsellor":
      case "counselling-dept":
      case "counselling-portal":
        return (
          <div className="h-full w-full overflow-y-auto custom-scrollbar">
            <CounsellingPortal
              enquiries={counsellingEnquiries}
              parentSelfEntriesProp={parentSelfEntries}
              onParentSelfEntriesChange={setParentSelfEntries}
              onSaveEnquiry={handleSaveCounselling}
              onDeleteEnquiry={handleDeleteCounselling}
              onDeleteMultipleEnquiries={handleDeleteMultipleCounselling}
              counsellorAccounts={counsellorAccounts}
              onSaveCounsellorAccount={handleSaveCounsellorAccount}
              onDeleteCounsellorAccount={handleDeleteCounsellorAccount}
              userRole={userRole}
              userEmail={userEmail}
              onSyncRefresh={handleSyncRefresh}
              isCloudSyncing={isCloudSyncing}
              lastCloudSyncAt={lastCloudSyncAt}
            />
          </div>
        );
      case "google-drive":
        return (
          <div className="h-full w-full overflow-y-auto custom-scrollbar">
            <GoogleDriveManager
              userEmail={userEmail}
              userRole={userRole}
              counsellingEnquiries={counsellingEnquiries}
              tickets={tickets}
              history={history}
              inventory={inventory}
              rooms={rooms}
              allocations={allocations}
              warranty={warranty}
              onUpdateEnquiry={handleSaveCounselling}
              theme={theme}
            />
          </div>
        );
      case "portal-links":
        return (
          <div className="h-full w-full overflow-y-auto p-4 md:p-6 custom-scrollbar bg-slate-950/10">
            <PortalLinksModal isEmbedded={true} isOpen={true} onClose={() => setCurrentTab("dashboard")} theme={theme} />
          </div>
        );
      case "cloudflare-r2":
        return (
          <div className="h-full w-full overflow-y-auto p-4 md:p-6 custom-scrollbar bg-slate-950/10">
            <CctvNvrStorageModal isEmbedded={true} />
          </div>
        );
      case "settings":
        return (
          <SettingsView
            userEmail={userEmail}
            userRole={userRole}
            onWipeDatabase={handleWipeDatabase}
            onRestoreDatabaseMock={handleRestoreDatabaseMock}
            onImportFromBackup={handleImportFromBackup}
            tickets={tickets}
            history={history}
            inventory={inventory}
            rooms={rooms}
            allocations={allocations}
            warranty={warranty}
          />
        );
      default:
        if (userRole === "Counsellor") {
          return (
            <div className="h-full w-full overflow-y-auto custom-scrollbar">
              <CounsellingPortal
                enquiries={counsellingEnquiries}
                parentSelfEntriesProp={parentSelfEntries}
                onParentSelfEntriesChange={setParentSelfEntries}
                onSaveEnquiry={handleSaveCounselling}
                onDeleteEnquiry={handleDeleteCounselling}
                onDeleteMultipleEnquiries={handleDeleteMultipleCounselling}
                counsellorAccounts={counsellorAccounts}
                onSaveCounsellorAccount={handleSaveCounsellorAccount}
                onDeleteCounsellorAccount={handleDeleteCounsellorAccount}
                userRole={userRole}
                userEmail={userEmail}
                onSyncRefresh={handleSyncRefresh}
                isCloudSyncing={isCloudSyncing}
                lastCloudSyncAt={lastCloudSyncAt}
              />
            </div>
          );
        }
        return (
          <Dashboard
            tickets={tickets}
            history={history}
            inventory={inventory}
            rooms={rooms}
            allocations={allocations}
            onNavigateTab={setCurrentTab}
            updateTickets={handleUpdateTickets}
          />
        );
    }
  };

  if (isParentKioskMode) {
    return (
      <React.Suspense fallback={<div className="flex h-screen w-screen items-center justify-center bg-slate-900"><AnimatedLoading size="w-16 h-16" /></div>}>
        <PortalErrorBoundary sectionName="Parent Registration Kiosk" onReset={() => setIsParentKioskMode(true)}>
          <ParentFormMobileOnly
            onSubmitSuccess={(entry) => {
              setCounsellingEnquiries(prev => deduplicateEnquiries([entry as any, ...prev]));
            }}
          />
        </PortalErrorBoundary>
      </React.Suspense>
    );
  }

  if (!isLoggedIn) {
    return (
      <Login 
        onLogin={handleLogin} 
        theme={theme} 
        toggleTheme={toggleTheme} 
        counsellorAccounts={counsellorAccounts} 
        managementAccounts={managementAccounts} 
        onOpenParentKiosk={() => setIsParentKioskMode(true)}
      />
    );
  }

  if (userRole === "Teacher") {
    return (
      <React.Suspense fallback={<div className="flex h-screen w-screen items-center justify-center bg-slate-900"><AnimatedLoading size="w-16 h-16" /></div>}>
        <PortalErrorBoundary sectionName="Teacher Department Desk">
          <TeacherPortal
            rooms={rooms}
            tickets={tickets}
            history={history}
            userBranch={userBranch}
            userEmail={userEmail}
            onLogout={handleLogout}
            updateTickets={handleUpdateTickets}
            theme={theme}
            toggleTheme={toggleTheme}
            onSyncRefresh={handleSyncRefresh}
          />
        </PortalErrorBoundary>
      </React.Suspense>
    );
  }

  if (userRole === "Student") {
    return (
      <React.Suspense fallback={<div className="flex h-screen w-screen items-center justify-center bg-slate-900"><AnimatedLoading size="w-16 h-16" /></div>}>
        <div className="min-h-screen w-full overflow-y-auto bg-slate-100 dark:bg-slate-950 custom-scrollbar">
          <PortalErrorBoundary sectionName="Student & Parent Portal">
            <StudentPortal onLogout={handleLogout} />
          </PortalErrorBoundary>
        </div>
      </React.Suspense>
    );
  }

  if (userRole === "Counsellor") {
    return (
      <React.Suspense fallback={<div className="flex h-screen w-screen items-center justify-center bg-slate-900"><AnimatedLoading size="w-16 h-16" /></div>}>
        <div className="h-screen w-full overflow-y-auto bg-[#FDF5EB] dark:bg-slate-950 custom-scrollbar">
          <PortalErrorBoundary sectionName="Parent Counselling & Admissions Department" onReset={handleSyncRefresh}>
            <CounsellingPortal
              enquiries={counsellingEnquiries}
              parentSelfEntriesProp={parentSelfEntries}
              onParentSelfEntriesChange={setParentSelfEntries}
              onSaveEnquiry={handleSaveCounselling}
              onDeleteEnquiry={handleDeleteCounselling}
              onDeleteMultipleEnquiries={handleDeleteMultipleCounselling}
              counsellorAccounts={counsellorAccounts}
              onSaveCounsellorAccount={handleSaveCounsellorAccount}
              onDeleteCounsellorAccount={handleDeleteCounsellorAccount}
              userRole={userRole}
              userEmail={userEmail}
              onLogout={handleLogout}
              standalone={true}
              theme={theme}
              toggleTheme={toggleTheme}
              onSyncRefresh={handleSyncRefresh}
              isCloudSyncing={isCloudSyncing}
              lastCloudSyncAt={lastCloudSyncAt}
            />
          </PortalErrorBoundary>
        </div>
      </React.Suspense>
    );
  }

  if (userRole === "Management") {
    return (
      <React.Suspense fallback={<div className="flex h-screen w-screen items-center justify-center bg-slate-900"><AnimatedLoading size="w-16 h-16" /></div>}>
        <div className="h-screen w-full overflow-y-auto bg-slate-100 dark:bg-slate-950 custom-scrollbar">
          <PortalErrorBoundary sectionName="Executive Management Portal" onReset={handleSyncRefresh}>
            <ManagementPortal
              enquiries={counsellingEnquiries}
              onSaveEnquiry={handleSaveCounselling}
              onDeleteEnquiry={handleDeleteCounselling}
              counsellorAccounts={counsellorAccounts}
              managementAccounts={managementAccounts}
              onSaveManagementAccount={handleSaveManagementAccount}
              onDeleteManagementAccount={handleDeleteManagementAccount}
              onSaveCounsellorAccount={handleSaveCounsellorAccount}
              onDeleteCounsellorAccount={handleDeleteCounsellorAccount}
              tickets={tickets}
              rooms={rooms}
              inventory={inventory}
              userRole={userRole}
              userEmail={userEmail}
              onLogout={handleLogout}
              standalone={true}
              theme={theme}
              toggleTheme={toggleTheme}
              onSyncRefresh={handleSyncRefresh}
            />
          </PortalErrorBoundary>
        </div>
      </React.Suspense>
    );
  }

  return (
    <div id="app-workspace" className="flex h-screen w-screen overflow-hidden bg-gradient-to-br from-[#FFFDF9] via-[#FDF6EC] to-[#F9E8D2] font-sans selection:bg-[#EA580C] selection:text-white transition-colors duration-200">
      {isWiping && (
        <div className="fixed inset-0 bg-[#3B1505]/85 backdrop-blur-md z-[9999] flex flex-col items-center justify-center text-center p-6 space-y-4 font-sans text-white select-none animate-in fade-in duration-200">
          <div className="w-16 h-16 border-4 border-[#EA580C] border-t-transparent rounded-full animate-spin"></div>
          <div className="space-y-1">
            <h3 className="text-base font-black uppercase tracking-wider text-white">
              🚨 Wiping System Database
            </h3>
            <p className="text-xs text-[#EFE0D1] font-medium max-w-sm leading-relaxed">
              Permanently clearing all service tickets, inventories, assets, and active live sync nodes. Please hold on...
            </p>
          </div>
        </div>
      )}
      {isSyncRefreshing && (
        <div className="fixed inset-0 bg-[#FFFDF9]/90 backdrop-blur-md z-[9999] flex flex-col items-center justify-center text-center p-6 space-y-4 font-sans select-none animate-in fade-in duration-200">
          <AnimatedLoading size="w-24 h-24" />
          <div className="space-y-1">
            <h3 className="text-sm font-black uppercase tracking-wider text-[#3B1505]">
              🔄 Syncing Live Systems
            </h3>
            <p className="text-xs text-[#7A3512] font-medium max-w-sm leading-relaxed">
              Synchronizing active nodes and refreshing local client state...
            </p>
          </div>
        </div>
      )}
      <React.Suspense fallback={<div className="w-64 shrink-0 bg-slate-900" />}>
        <Sidebar
          currentTab={currentTab}
          setCurrentTab={setCurrentTab}
          userEmail={userEmail}
          userRole={userRole}
          userBranch={userBranch}
          onLogout={handleLogout}
          theme={theme}
          toggleTheme={toggleTheme}
          onSyncRefresh={handleSyncRefresh}
          allowedTabs={allowedTabs}
        />
      </React.Suspense>
      <main className="flex-1 h-full overflow-hidden flex flex-col">
        {/* Top Header Bar - Cleaned & Uncluttered (Hidden on print) */}
        <div className="bg-[#FFFDF9] border-b border-[#E2CBB5] px-4 py-2 flex items-center justify-between shrink-0 relative z-30 shadow-xs no-print">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-[#3B1505] truncate">
              {currentTab === "portal-links" ? "Staff Department Portal Links Directory" :
               currentTab === "counselling" ? "Parent Counselling & Admission Department" :
               currentTab === "management" ? "Executive Management Portal" :
               currentTab === "inventory-master" ? "Inventory & IT Asset Master" :
               currentTab === "room-master" ? "Room & Location Master" :
               currentTab === "employee-master" ? "Employee & Staff Master" :
               currentTab === "warranty-tracker" ? "Warranty & Service Contracts" :
               currentTab === "raise-ticket" ? "Service Ticket Management" :
               currentTab === "google-drive" ? "Google Drive Cloud Storage" :
               currentTab === "analytics" ? "System Analytics & Performance" :
               currentTab === "settings" ? "System Configuration & Settings" :
               "IT Support Dashboard"}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Default Department Refresh Button */}
            <button
              type="button"
              onClick={handleSyncRefresh}
              disabled={isSyncRefreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-[#EA580C] to-[#D94E06] hover:from-[#D94E06] hover:to-[#B83E04] text-white rounded-xl text-xs font-black transition-all shadow-sm cursor-pointer active:scale-95 disabled:opacity-50 font-sans"
              title="Refresh this department's data and stay on current page"
            >
              <RefreshCw size={13} className={isSyncRefreshing ? "animate-spin" : ""} />
              <span>Refresh Department</span>
            </button>
          </div>
        </div>

        {/* Prominent Warranty Expiration Banner */}
        {showWarrantyBanner && expiringWarranties.length > 0 && (
          <div id="warranty-expiry-banner" className="bg-amber-100 border-b border-amber-300 px-4 py-3 flex items-center justify-between text-slate-900 shadow-md relative z-50 animate-fade-in shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 shrink-0">
                <AlertTriangle size={16} className="animate-pulse" />
              </div>
              <div className="text-xs">
                <p className="font-bold text-amber-900">
                  ⚠️ Warranty Service Alert: {expiringWarranties.length} items expiring within 7 days!
                </p>
                <p className="text-amber-800 font-medium">
                  The following assets require replacement or renewal soon:{" "}
                  <span className="font-bold underline">
                    {expiringWarranties.map(w => `${w.itemName} (${w.expiryDate})`).join(", ")}
                  </span>
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setCurrentTab("warranty-tracker")}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] uppercase tracking-wide rounded-lg transition-all flex items-center gap-1 cursor-pointer"
              >
                <span>Manage</span>
                <ArrowRight size={12} />
              </button>

              {typeof window !== "undefined" && "Notification" in window && Notification.permission !== "granted" && (
                <button
                  onClick={handleRequestNotificationPermission}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-[10px] uppercase tracking-wide rounded-lg transition-all flex items-center gap-1 cursor-pointer"
                  title="Enable Browser Alerts"
                >
                  <Bell size={12} />
                  <span>Notify Me</span>
                </button>
              )}

              <button
                onClick={() => setShowWarrantyBanner(false)}
                className="p-1 px-1.5 hover:bg-amber-200 rounded text-amber-900 hover:text-black transition-all cursor-pointer font-bold text-xs"
                title="Dismiss Alert"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-hidden relative">
          <React.Suspense fallback={<div className="flex h-full w-full items-center justify-center p-8"><AnimatedLoading size="w-16 h-16" /></div>}>
            <AnimatePresence mode="wait">
              <motion.div
                key={currentTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="h-full w-full overflow-hidden flex flex-col"
              >
                <PortalErrorBoundary sectionName={`Department View (${currentTab})`}>
                  {renderTabContent()}
                </PortalErrorBoundary>
              </motion.div>
            </AnimatePresence>
          </React.Suspense>
        </div>
      </main>

      {/* Modern "Latest Version & Key Features" Automatic Update Notification Modal */}
      {showUpdateModal && (
        <div id="latest-update-modal" className="fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center z-[9999] p-4 animate-fade-in text-slate-100 font-sans">
          <div className="bg-slate-900 border border-indigo-500/35 shadow-2xl shadow-indigo-500/10 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto custom-scrollbar flex flex-col p-6 md:p-8 space-y-6">
            
            {/* Animated Badge & Header */}
            <div className="flex flex-col items-center text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-500 to-indigo-500 p-0.5 shadow-xl">
                <div className="w-full h-full bg-slate-900 rounded-2xl flex items-center justify-center text-2xl">
                  🚀
                </div>
              </div>
              <span className="px-3 py-1 bg-indigo-500/10 border border-indigo-400/20 rounded-full text-[10px] font-black text-indigo-450 tracking-widest uppercase">
                System Update v2.1.0 - Live!
              </span>
              <h3 className="text-xl md:text-2xl font-black text-white tracking-wide">
                Upgrade Successful & Installed!
              </h3>
              <p className="text-xs text-slate-400 font-medium">
                BIRLA OPEN MINDS INTERNATIONAL SCHOOL Core IT Support System has been successfully upgraded
              </p>
            </div>

            {/* Feature Highlights Grid */}
            <div className="space-y-4">
              <p className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                ✨ LATEST KEY FEATURES & IMPROVEMENTS:
              </p>

              <div className="space-y-3">
                {/* Feature 1 */}
                <div className="p-3.5 bg-slate-950/60 border border-slate-800/80 rounded-xl flex items-start gap-3">
                  <span className="text-xl shrink-0">📊</span>
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-indigo-400">Google Form Service Desk Sync</p>
                    <p className="text-slate-300 leading-relaxed font-semibold">
                      Completely integrate with any public Google Form link. Submissions from teachers will sync automatically to your admin support dashboard within seconds!
                    </p>
                  </div>
                </div>

                {/* Feature 2 */}
                <div className="p-3.5 bg-slate-950/60 border border-slate-800/80 rounded-xl flex items-start gap-3">
                  <span className="text-xl shrink-0">💻</span>
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-emerald-400">All-Platform Installable App (Desktop & Mobile)</p>
                    <p className="text-slate-300 leading-relaxed font-semibold">
                      Launch this application on any iOS, Android, or PC as an official lightweight app. Installing creates desktop shortcuts and enables support for offline alerts!
                    </p>
                  </div>
                </div>

                {/* Feature 3 */}
                <div className="p-3.5 bg-slate-950/60 border border-slate-800/80 rounded-xl flex items-start gap-3">
                  <span className="text-xl shrink-0">🛡️</span>
                  <div className="space-y-0.5 text-xs">
                    <p className="font-bold text-amber-400">Active Warranty Watch Alerts</p>
                    <p className="text-slate-300 leading-relaxed font-semibold">
                      Receive live warnings and custom dashboard alerts 7 days before warranties on school laptops, smart projectors, or visualizers expire!
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* How to run as desktop app instructions */}
            <div className="p-4 bg-indigo-950/40 border border-indigo-500/20 rounded-xl space-y-1.5 text-xs">
              <p className="font-bold text-indigo-200 flex items-center gap-1.5">
                🖥️ How to Install & Launch on PC/Network?
              </p>
              <p className="text-[11px] text-indigo-300/95 leading-relaxed font-semibold">
                To install, click the monitor icon in your browser's address bar on Desktop, or use the "INSTALL MOBILE / PC APP" button in the dashboard sidebar on Mobile to get offline support.
              </p>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={() => {
                  localStorage.setItem("santinostech_last_version", "2.1.0");
                  setShowUpdateModal(false);
                }}
                className="flex-1 py-3 px-5 bg-gradient-to-r from-emerald-600 to-indigo-650 hover:from-emerald-700 hover:to-indigo-700 font-extrabold text-[#ffffff] rounded-xl text-xs uppercase tracking-wider transition-all shadow-md active:scale-[0.98] cursor-pointer text-center flex items-center justify-center gap-1.5"
              >
                <span>Launch & Explore Portal Now</span>
                <ArrowRight size={14} />
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Staff Department Portal Links Modal (Super Admin Directory) */}
      <React.Suspense fallback={null}>
        {isPortalLinksModalOpen && (
          <PortalLinksModal
            isOpen={isPortalLinksModalOpen}
            onClose={() => setIsPortalLinksModalOpen(false)}
            theme={theme}
          />
        )}

        {/* Android & Desktop App Deployment Center Modal */}
        {isAppInstallModalOpen && (
          <AppInstallModal
            isOpen={isAppInstallModalOpen}
            onClose={() => setIsAppInstallModalOpen(false)}
          />
        )}
      </React.Suspense>

      {/* Floating Background Cloud Audio Upload Status Pill (Non-Blocking — appears only during active/failed/recent upload) */}
      {!isParentKioskMode && isLoggedIn && (
        (bgAudioQueueSnap && (bgAudioQueueSnap.pendingCount > 0 || bgAudioQueueSnap.failedJobs.length > 0)) || bgAudioCompletedBanner
      ) && (
        <div className="fixed bottom-4 right-4 z-[9990] flex flex-col gap-2 max-w-sm pointer-events-auto">
          {bgAudioQueueSnap && bgAudioQueueSnap.pendingCount > 0 && (
            <div className="bg-slate-900/95 text-white border border-sky-500/40 rounded-2xl px-4 py-3 shadow-2xl backdrop-blur-md flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0 mt-0.5">
                <RefreshCw size={15} className="animate-spin text-sky-400" />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                    <Cloud size={12} />
                    Cloud Audio Sync ({bgAudioQueueSnap.pendingCount} left)
                  </span>
                </div>
                <p className="text-xs font-bold text-white truncate">
                  {bgAudioQueueSnap.activeJob?.enquiryNo || "Audio"}
                  {bgAudioQueueSnap.activeJob?.studentName ? ` • ${bgAudioQueueSnap.activeJob.studentName}` : ""}
                </p>
                <p className="text-[11px] text-slate-300">
                  {bgAudioQueueSnap.activeJob?.phase === "uploading_r2"
                    ? "Uploading audio to Cloud R2..."
                    : bgAudioQueueSnap.activeJob?.phase === "uploading_server"
                    ? "Syncing audio & speech transcript..."
                    : bgAudioQueueSnap.activeJob?.phase === "syncing_drive"
                    ? "Backing up to Google Drive..."
                    : "Preparing background upload..."}
                </p>
                <p className="text-[10px] font-bold text-emerald-300">
                  Save &amp; Next Parent unlocked — keep working normally!
                </p>
              </div>
            </div>
          )}

          {bgAudioQueueSnap && bgAudioQueueSnap.failedJobs.length > 0 && (
            <div className="bg-amber-950/95 text-amber-50 border border-amber-500/50 rounded-2xl px-4 py-3 shadow-2xl backdrop-blur-md flex items-start gap-3">
              <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs font-black text-amber-200">
                  {bgAudioQueueSnap.failedJobs.length} Cloud Audio Upload{bgAudioQueueSnap.failedJobs.length > 1 ? "s" : ""} Paused
                </p>
                <p className="text-[11px] text-amber-100/90 leading-snug">
                  Audio is safely saved on this device ({bgAudioQueueSnap.failedJobs.map(f => f.enquiryNo).join(", ")}). Will auto-retry when internet reconnects.
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => retryFailedBackgroundAudioUploads()}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black cursor-pointer transition-all"
                  >
                    Retry Upload Now
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissFailedBackgroundAudioUploads()}
                    className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-amber-100 text-[11px] font-bold cursor-pointer transition-all"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}

          {bgAudioCompletedBanner && (!bgAudioQueueSnap || bgAudioQueueSnap.pendingCount === 0) && (
            <div className="bg-emerald-950/95 text-emerald-50 border border-emerald-500/40 rounded-2xl px-4 py-2.5 shadow-xl backdrop-blur-md flex items-center gap-2.5">
              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              <div className="text-xs font-bold">
                ✅ {bgAudioCompletedBanner.enquiryNo} audio synced to Cloud Vault!
              </div>
            </div>
          )}
        </div>
      )}

      {/* Real-Time In-App Live Auto-Update Notifier */}
      <AppUpdateNotifier />
    </div>
  );
}
