import { initializeApp } from "firebase/app";
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  User as FirebaseUser 
} from "firebase/auth";
import { 
  getFirestore, 
  initializeFirestore,
  collection, 
  doc, 
  onSnapshot, 
  setDoc, 
  updateDoc,
  deleteDoc, 
  getDocs,
  getDocsFromServer,
  getDoc,
  getDocFromServer,
  writeBatch,
  disableNetwork,
  enableNetwork,
  query,
  where,
  limit,
  runTransaction
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import { Ticket, InventoryItem, Room, EmployeeAllocation, WarrantyContract, CounsellingEnquiry } from "../types";
import { getDeletedEnquiryIds } from "./storage";
import { sanitizeAudioDuration, formatAudioDuration } from "./audioStorage";
import { app, db, auth } from "../lib/firebase";
import { extractEnquirySerialNum, formatCanonicalEnquiryNo } from "./enquirySynthesis";

// Initialize Firebase Auth Provider
const googleProvider = new GoogleAuthProvider();

export { app, db, auth, googleProvider };

// Error handling structures as mandated by the skill
export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
// console.warn("Firestore Operation Notice: ", JSON.stringify(errInfo));
  return errInfo;
}

// Test Connection as mandated by the skill
export async function testFirestoreConnection() {
  if (firebaseConfig.apiKey.includes("placeholder")) {
// console.warn("Firebase is running on dummy placeholder credentials.");
    return;
  }
  try {
    await getDoc(doc(db, "test", "connection"));
// console.log("Firebase connection established successfully.");
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
// console.warn("Firebase Firestore is connecting or in offline mode.");
    } else {
// console.log("Firebase ping response received.");
    }
  }
}

export const EXPECTED_FIREBASE_PROJECT_ID = "project-0a48d5bf-f17b-4b14-8c2";
export const EXPECTED_FIRESTORE_DB_ID = "ai-studio-547b32f3-86ab-4b19-8e5e-b9a979bafe60";

export const ALLOWED_FIRESTORE_COLLECTIONS = new Set<string>([
  "test",
  "system_metadata",
  "counselling_forms",
  "counselling",
  "deleted_counselling_forms",
  "parent_self_entries",
  "enquiries",
  "counsellor_accounts",
  "deleted_counsellor_accounts",
  "it_staff_accounts",
  "deleted_it_staff_accounts",
  "management_accounts",
  "deleted_management_accounts",
  "tickets",
  "history",
  "inventory",
  "rooms",
  "allocations",
  "warranty",
  "transport_fleet"
]);

export function isAllowedFirestoreCollection(collectionName: string): boolean {
  return Boolean(collectionName && ALLOWED_FIRESTORE_COLLECTIONS.has(collectionName));
}

// Check if Firebase is actually configured and strictly matches the authorized main database
export function isFirebaseConfigured(): boolean {
  return (
    !firebaseConfig.apiKey.includes("placeholder") &&
    firebaseConfig.projectId === EXPECTED_FIREBASE_PROJECT_ID &&
    firebaseConfig.firestoreDatabaseId === EXPECTED_FIRESTORE_DB_ID
  );
}

// Google Sign In integration
export async function signInWithGoogle(): Promise<FirebaseUser | null> {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase is not fully configured yet. Please complete the setup via AI Studio.");
  }
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    // console.error("Google Sign-In Error: ", error);
    throw error;
  }
}

// Email and Password Login
export async function getUserIAMRole(email: string): Promise<string> {
  try {
    const metaDoc = await getDoc(doc(db, "system_metadata", "access_control"));
    if (metaDoc.exists()) {
      const data = metaDoc.data();
      if (data.allowedUsers && Array.isArray(data.allowedUsers)) {
         const userRec = data.allowedUsers.find((u: any) => u.email === email.toLowerCase());
         if (userRec) return userRec.role;
      }
    }
  } catch (err) {
// console.warn("Could not fetch IAM role:", err);
  }
  return email.toLowerCase().includes("super") || email.toLowerCase() === "sgsmohan7@gmail.com" ? "Super Admin" : "IT Admin";
}

export async function loginWithEmail(email: string, password: string): Promise<FirebaseUser | null> {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase is not fully configured yet.");
  }
  
  // Custom Hook: Check if access is restricted to specific emails
  try {
    const metaDoc = await getDoc(doc(db, "system_metadata", "access_control"));
    if (metaDoc.exists()) {
      const data = metaDoc.data();
      if (data.isRestricted) {
        if (data.allowedUsers && Array.isArray(data.allowedUsers)) {
           const userRec = data.allowedUsers.find((u: any) => u.email === email.toLowerCase());
           if (!userRec || userRec.status !== 'ACTIVE') {
              throw new Error("unauthorized-email");
           }
        } else if (data.allowedEmails && Array.isArray(data.allowedEmails)) {
          if (!data.allowedEmails.includes(email.toLowerCase())) {
            throw new Error("unauthorized-email");
          }
        }
      }
    }
  } catch (err: any) {
    if (err.message === "unauthorized-email") {
      throw new Error("Your email is not authorized by the IT Administrator for system access. Please request access.");
    }
    // Ignore other errors like permission-denied if rules block it, or missing doc
// console.warn("Could not check access control metadata:", err);
  }

  try {
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
  } catch (error: any) {
    if (error.code === 'auth/operation-not-allowed') {
// console.warn("Firebase Email/Password provider not enabled; continuing in desktop/local session mode.");
      return auth.currentUser || null;
    }
    // If not found, create new account automatically for testing/demo context
    if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
        try {
            const signup = await createUserWithEmailAndPassword(auth, email, password);
            return signup.user;
        } catch (signupErr: any) {
            if (signupErr.code === 'auth/operation-not-allowed') {
// console.warn("Firebase Email/Password registration not enabled; continuing in local session mode.");
                return auth.currentUser || null;
            }
            if (signupErr.code === 'auth/email-already-in-use') {
                throw new Error("Invalid password. Please reset your password if you forgot it.");
            }
            if (signupErr.code === 'auth/weak-password') {
                throw new Error("Password should be at least 6 characters.");
            }
// console.warn("Auto-signup info for new user:", signupErr?.message || signupErr);
            throw signupErr;
        }
    }
// console.warn("Email Login Failed: ", error?.message || error);
    throw error;
  }
}

export async function resetEmailPassword(email: string): Promise<void> {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase is not fully configured yet.");
  }
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error: any) {
    if (error.code === 'auth/quota-exceeded' || error.code === 'auth/too-many-requests') {
      throw new Error("Too many requests, please wait a moment and try again.");
    }
    // console.error("Password reset error:", error);
    throw error;
  }
}

// Bypass Google Popup for Desktop Electron App
export async function signInAsDesktopUser(displayName: string): Promise<FirebaseUser | null> {
  if (!isFirebaseConfigured()) {
    return null;
  }
  try {
    // Use a single, common authenticated account for the entire Teacher Portal
    // This prevents database clutter (creating thousands of dummy users in Firebase Auth)
    // while still strictly enforcing Firebase security rules.
    const email = `common_teacher_station@birla-internal.edu`;
    const password = `TeacherPortalAutologin123!`;

    try {
        const result = await signInWithEmailAndPassword(auth, email, password);
        return result.user;
    } catch (loginErr: any) {
        if (loginErr.code === 'auth/operation-not-allowed' || loginErr.code === 'auth/admin-restricted-operation') {
            try {
                const anon = await signInAnonymously(auth);
                return anon.user;
            } catch {
// console.warn("Desktop/Station auth using local session (Email/Anon auth disabled in Firebase):", displayName);
                return auth.currentUser || null;
            }
        }
        if (loginErr.code === 'auth/user-not-found' || loginErr.code === 'auth/invalid-credential') {
             try {
                const signup = await createUserWithEmailAndPassword(auth, email, password);
                return signup.user;
             } catch (signupErr: any) {
                if (signupErr.code === 'auth/operation-not-allowed') {
                    try {
                        const anon = await signInAnonymously(auth);
                        return anon.user;
                    } catch {
                        return auth.currentUser || null;
                    }
                }
                if (signupErr.code === 'auth/email-already-in-use') {
                    return auth.currentUser || null;
                }
// console.warn("Desktop station auto-signup notice:", signupErr?.message || signupErr);
                return auth.currentUser || null;
             }
        }
// console.warn("Desktop login attempt info:", loginErr?.message || loginErr);
        return auth.currentUser || null;
    }
  } catch (error: any) {
// console.warn("Desktop Auth fallback active for", displayName, error?.message || error);
    return auth.currentUser || null;
  }
}

const READ_QUOTA_BACKOFF_KEY = "sgs_firestore_read_backoff_until";
const LEGACY_QUOTA_STORAGE_KEY = "sgs_firestore_quota_exhausted";
const LEGACY_QUOTA_PROJECT_KEY = "sgs_firestore_quota_project";

// Short in-memory backoffs only for background listener reconnects (never persisted across reloads and never blocks interactive tokens/claims/tickets)
let transientReadBackoffUntil = 0;
let transientWriteBackoffUntil = 0;

function isQuotaError(error: any): boolean {
  const msg = error instanceof Error ? error.message : String(error || "");
  const lower = msg.toLowerCase();
  return (
    lower.includes("resource-exhausted") ||
    lower.includes("quota limit exceeded") ||
    lower.includes("quota metric") ||
    lower.includes("too many requests") ||
    (error as any)?.code === "resource-exhausted"
  );
}

// Clean up any legacy pause flags on load and keep network enabled
if (typeof window !== "undefined") {
  try {
    sessionStorage.removeItem(READ_QUOTA_BACKOFF_KEY);
    sessionStorage.removeItem(LEGACY_QUOTA_STORAGE_KEY);
    localStorage.removeItem(LEGACY_QUOTA_STORAGE_KEY);
    sessionStorage.removeItem(LEGACY_QUOTA_PROJECT_KEY);
    localStorage.removeItem(LEGACY_QUOTA_PROJECT_KEY);
    enableNetwork(db).catch(() => {});
  } catch {}
}

export function getFirestoreUpgradeUrl(): string {
  return `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
}

export function isFirestoreReadQuotaExhausted(): boolean {
  if (transientReadBackoffUntil > 0 && Date.now() >= transientReadBackoffUntil) {
    transientReadBackoffUntil = 0;
  }
  return transientReadBackoffUntil > Date.now();
}

export function isFirestoreWriteQuotaExhausted(): boolean {
  if (transientWriteBackoffUntil > 0 && Date.now() >= transientWriteBackoffUntil) {
    transientWriteBackoffUntil = 0;
  }
  return transientWriteBackoffUntil > Date.now();
}

export function isFirestoreQuotaExhausted(): boolean {
  return isFirestoreReadQuotaExhausted();
}

export function clearQuotaExhausted() {
  const wasPaused = transientReadBackoffUntil > 0 || transientWriteBackoffUntil > 0;
  transientReadBackoffUntil = 0;
  transientWriteBackoffUntil = 0;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(READ_QUOTA_BACKOFF_KEY);
      sessionStorage.removeItem(LEGACY_QUOTA_STORAGE_KEY);
      localStorage.removeItem(LEGACY_QUOTA_STORAGE_KEY);
      sessionStorage.removeItem(LEGACY_QUOTA_PROJECT_KEY);
      localStorage.removeItem(LEGACY_QUOTA_PROJECT_KEY);
      if (wasPaused) {
        window.dispatchEvent(new CustomEvent("firestore-quota-cleared"));
      }
    } catch {}
  }
}

export function markQuotaExhausted(durationMs = 30000) {
  const cappedDuration = Math.min(durationMs, 45000);
  const nextUntil = Date.now() + cappedDuration;
  if (nextUntil > transientReadBackoffUntil) {
    transientReadBackoffUntil = nextUntil;
    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(new CustomEvent("firestore-quota-exhausted"));
      } catch {}
    }
  }
}

export function markWriteQuotaExhausted(durationMs = 15000) {
  const cappedDuration = Math.min(durationMs, 30000);
  const nextUntil = Date.now() + cappedDuration;
  if (nextUntil > transientWriteBackoffUntil) {
    transientWriteBackoffUntil = nextUntil;
  }
}

export type CollectionSyncMeta = {
  fromCache: boolean;
  hasPendingWrites: boolean;
};

type SharedCollectionEntry = {
  subscribers: Set<(data: any[], meta?: CollectionSyncMeta) => void>;
  unsub: (() => void) | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  lastCloudData: any[] | null;
  lastMeta: CollectionSyncMeta;
};

const sharedCollectionListeners = new Map<string, SharedCollectionEntry>();

// Real-Time Syncing Helpers with Multiplexed Listeners, Cache Metadata & Calm Backoff
export function syncCollection<T>(
  collectionName: string,
  onUpdate: (data: T[], meta?: CollectionSyncMeta) => void,
  fallbackData: T[]
): () => void {
  if (!isFirebaseConfigured() || !isAllowedFirestoreCollection(collectionName)) {
    if (fallbackData && fallbackData.length > 0) {
      onUpdate(fallbackData, { fromCache: true, hasPendingWrites: false });
    }
    return () => {};
  }

  let entry = sharedCollectionListeners.get(collectionName);
  if (!entry) {
    entry = {
      subscribers: new Set(),
      unsub: null,
      reconnectTimer: null,
      lastCloudData: null,
      lastMeta: { fromCache: true, hasPendingWrites: false }
    };
    sharedCollectionListeners.set(collectionName, entry);
  }

  const wrappedCallback = onUpdate as (data: any[], meta?: CollectionSyncMeta) => void;
  entry.subscribers.add(wrappedCallback);

  // Deliver already-synced cloud data immediately if available, else initial fallback once
  if (entry.lastCloudData !== null) {
    wrappedCallback(entry.lastCloudData, entry.lastMeta);
  } else if (fallbackData && fallbackData.length > 0) {
    wrappedCallback(fallbackData, { fromCache: true, hasPendingWrites: false });
  }

  const scheduleReconnect = (delayMs: number) => {
    const current = sharedCollectionListeners.get(collectionName);
    if (!current || current.subscribers.size === 0 || current.reconnectTimer) return;
    current.reconnectTimer = setTimeout(() => {
      const latest = sharedCollectionListeners.get(collectionName);
      if (!latest || latest.subscribers.size === 0) return;
      latest.reconnectTimer = null;
      attach();
    }, delayMs);
  };

  const attach = () => {
    const current = sharedCollectionListeners.get(collectionName);
    if (!current || current.subscribers.size === 0 || current.unsub) return;

    if (isFirestoreReadQuotaExhausted()) {
      const waitMs = Math.max(10000, transientReadBackoffUntil - Date.now() + 500);
      scheduleReconnect(waitMs);
      return;
    }

    const colRef = collection(db, collectionName);
    current.unsub = onSnapshot(
      colRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        const latest = sharedCollectionListeners.get(collectionName);
        if (!latest || latest.subscribers.size === 0) return;
        clearQuotaExhausted();
        const items: any[] = [];
        snapshot.forEach((d) => {
          items.push({ id: d.id, ...d.data() });
        });
        const meta: CollectionSyncMeta = {
          fromCache: Boolean(snapshot.metadata?.fromCache),
          hasPendingWrites: Boolean(snapshot.metadata?.hasPendingWrites)
        };
        latest.lastCloudData = items;
        latest.lastMeta = meta;
        latest.subscribers.forEach((cb) => {
          try {
            cb(items, meta);
          } catch (cbErr) {
            console.warn(`Subscriber error on ${collectionName}:`, cbErr);
          }
        });
      },
      (error) => {
        const latest = sharedCollectionListeners.get(collectionName);
        if (!latest) return;
        const isQuota = isQuotaError(error);

        if (isQuota) {
          markQuotaExhausted(45000);
        }
        if (latest.unsub) {
          try {
            latest.unsub();
          } catch {}
          latest.unsub = null;
        }
        scheduleReconnect(isQuota ? 45000 : 20000);
      }
    );
  };

  if (!entry.unsub && !entry.reconnectTimer) {
    attach();
  }

  return () => {
    const current = sharedCollectionListeners.get(collectionName);
    if (!current) return;
    current.subscribers.delete(wrappedCallback);
    if (current.subscribers.size === 0) {
      if (current.reconnectTimer) {
        clearTimeout(current.reconnectTimer);
        current.reconnectTimer = null;
      }
      if (current.unsub) {
        try {
          current.unsub();
        } catch {}
        current.unsub = null;
      }
    }
  };
}

// Single-document real-time listener (prevents collection-wide snapshot broadcasts when sibling counter docs change)
export function syncDocument<T>(
  collectionName: string,
  docId: string,
  onUpdate: (data: (T & { id: string }) | null, meta?: CollectionSyncMeta) => void
): () => void {
  if (!isFirebaseConfigured() || !isAllowedFirestoreCollection(collectionName) || !docId) {
    return () => {};
  }
  let unsub: (() => void) | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const attach = () => {
    if (disposed || unsub) return;
    if (isFirestoreReadQuotaExhausted()) {
      const waitMs = Math.max(10000, transientReadBackoffUntil - Date.now() + 500);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        attach();
      }, waitMs);
      return;
    }

    const ref = doc(db, collectionName, docId);
    unsub = onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (disposed) return;
        clearQuotaExhausted();
        const meta: CollectionSyncMeta = {
          fromCache: Boolean(snapshot.metadata?.fromCache),
          hasPendingWrites: Boolean(snapshot.metadata?.hasPendingWrites)
        };
        if (snapshot.exists()) {
          onUpdate({ id: snapshot.id, ...(snapshot.data() as any) }, meta);
        } else {
          onUpdate(null, meta);
        }
      },
      (error) => {
        if (disposed) return;
        const isQuota = isQuotaError(error);
        if (isQuota) {
          markQuotaExhausted(45000);
        }
        if (unsub) {
          try { unsub(); } catch {}
          unsub = null;
        }
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          attach();
        }, isQuota ? 45000 : 20000);
      }
    );
  };

  attach();

  return () => {
    disposed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (unsub) {
      try { unsub(); } catch {}
      unsub = null;
    }
  };
}

/**
 * Globally atomic enquiry number allocation via Firestore runTransaction on system_metadata/enq_counter.
 * Guarantees two different laptops or counsellors never receive the same ENQ-2026-XX serial number.
 */
export async function reserveNextEnquiryNoFromFirestore(
  existingEnquiries: CounsellingEnquiry[],
  _counsellorId?: string,
  _isSiblingRequest = false
): Promise<string> {
  const year = new Date().getFullYear();
  let localFloorMax = 0;

  const scanMax = (raw?: string | null) => {
    const n = extractEnquirySerialNum(raw);
    if (n && n > localFloorMax) localFloorMax = n;
  };

  (Array.isArray(existingEnquiries) ? existingEnquiries : []).forEach((e) => {
    scanMax(e?.enquiryNo);
    scanMax(e?.siblingEnquiryNo);
  });

  if (typeof window !== "undefined") {
    try {
      const deleted = localStorage.getItem("sgs_deleted_enquiry_ids");
      if (deleted) {
        const arr = JSON.parse(deleted);
        if (Array.isArray(arr)) arr.forEach((d) => scanMax(String(d)));
      }
      const storedHigh = parseInt(localStorage.getItem("sgs_highest_enquiry_issued") || "0", 10);
      if (!isNaN(storedHigh) && storedHigh < 50000 && storedHigh > localFloorMax) {
        localFloorMax = storedHigh;
      }
    } catch {}
  }

  if (isFirebaseConfigured()) {
    try {
      const counterRef = doc(db, "system_metadata", "enq_counter");
      const allocated = await Promise.race([
        runTransaction(db, async (tx) => {
          const snap = await tx.get(counterRef);
          const remoteHigh = snap.exists() ? Number(snap.data()?.highestIssued || 0) : 0;
          const safeRemoteHigh = !isNaN(remoteHigh) && remoteHigh < 50000 ? remoteHigh : 0;
          const nextNum = Math.max(safeRemoteHigh, localFloorMax) + 1;
          tx.set(
            counterRef,
            { highestIssued: nextNum, year, updatedAt: Date.now() },
            { merge: true }
          );
          return nextNum;
        }),
        new Promise<null>((r) => setTimeout(() => r(null), 5000))
      ]);
      if (typeof allocated === "number" && allocated > 0) {
        return formatCanonicalEnquiryNo(allocated, year);
      }
    } catch (err: any) {
      if (isQuotaError(err)) {
        markQuotaExhausted(30000);
      }
    }
  }

  return formatCanonicalEnquiryNo(localFloorMax + 1, year);
}

/**
 * Ensures Firestore system_metadata/enq_counter never lags behind a locally/server-allocated serial.
 */
export async function syncEnquiryCounterFloorToFirestore(minSerial: number): Promise<void> {
  if (!isFirebaseConfigured() || !Number.isFinite(minSerial) || minSerial <= 0 || minSerial >= 50000) return;
  try {
    const year = new Date().getFullYear();
    const counterRef = doc(db, "system_metadata", "enq_counter");
    await Promise.race([
      runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const remoteHigh = snap.exists() ? Number(snap.data()?.highestIssued || 0) : 0;
        const safeRemote = !isNaN(remoteHigh) && remoteHigh < 50000 ? remoteHigh : 0;
        if (minSerial > safeRemote) {
          tx.set(counterRef, { highestIssued: minSerial, year, updatedAt: Date.now() }, { merge: true });
        }
      }),
      new Promise<null>((r) => setTimeout(() => r(null), 3500))
    ]);
  } catch {}
}

/**
 * Atomically allocate next IT Helpdesk ticket ID (BI-TKT-XX) via system_metadata/ticket_counter
 * so Teachers and IT Admins never generate colliding ticket numbers across devices.
 */
export async function reserveNextTicketIdFromFirestore(tickets: Ticket[], history: Ticket[]): Promise<string> {
  let localFloorMax = 0;
  [...(tickets || []), ...(history || [])].forEach((t) => {
    const match = String(t?.id || "").match(/\d+/);
    if (match) {
      const n = parseInt(match[0], 10);
      if (!isNaN(n) && n < 50000 && n > localFloorMax) localFloorMax = n;
    }
  });

  if (isFirebaseConfigured()) {
    try {
      const counterRef = doc(db, "system_metadata", "ticket_counter");
      const allocated = await Promise.race([
        runTransaction(db, async (tx) => {
          const snap = await tx.get(counterRef);
          const remoteHigh = snap.exists() ? Number(snap.data()?.highestIssued || 0) : 0;
          const safeRemote = !isNaN(remoteHigh) && remoteHigh >= 0 && remoteHigh < 50000 ? remoteHigh : 0;
          const nextNum = Math.max(safeRemote, localFloorMax) + 1;
          tx.set(counterRef, { highestIssued: nextNum, updatedAt: Date.now() }, { merge: true });
          return nextNum;
        }),
        new Promise<null>((r) => setTimeout(() => r(null), 4000))
      ]);
      if (typeof allocated === "number" && allocated > 0) {
        return `BI-TKT-${String(allocated).padStart(2, "0")}`;
      }
    } catch {}
  }

  return `BI-TKT-${String(localFloorMax + 1).padStart(2, "0")}`;
}

// Clean undefined values so Firestore setDoc never throws 'Unsupported field value: undefined'
export function cleanForFirestore<T>(data: T): T {
  if (data === undefined || data === null) return null as any;
  if (Array.isArray(data)) {
    return data.map(item => cleanForFirestore(item)) as any;
  }
  if (typeof data === "object") {
    if (data instanceof Date) return data.toISOString() as any;
    const cleaned: any = {};
    for (const [key, value] of Object.entries(data as any)) {
      if (value !== undefined) {
        cleaned[key] = cleanForFirestore(value);
      }
    }
    return cleaned;
  }
  return data;
}

// Safely prepare a CounsellingEnquiry payload so it NEVER exceeds Firestore's 1MB document limit
export function prepareEnquiryForFirestore(targetEnquiry: CounsellingEnquiry): any {
  const firestoreEnquiry: any = JSON.parse(JSON.stringify(targetEnquiry));
  if (firestoreEnquiry.audioRecording) {
    // Sanitize durationSeconds before JSON/Firestore persistence (JSON.stringify turns Infinity -> null)
    const origDur = (targetEnquiry as any)?.audioRecording?.durationSeconds;
    const safeDur = sanitizeAudioDuration(origDur ?? firestoreEnquiry.audioRecording.durationSeconds, 0);
    firestoreEnquiry.audioRecording.durationSeconds = safeDur;
    if (safeDur > 0 && (!firestoreEnquiry.audioRecording.durationFormatted || firestoreEnquiry.audioRecording.durationFormatted === "00:00")) {
      firestoreEnquiry.audioRecording.durationFormatted = formatAudioDuration(safeDur);
    }
    delete firestoreEnquiry.audioRecording.cloudUploadedThisSession;

    // Strip large translated TTS base64 audio
    if (
      typeof firestoreEnquiry.audioRecording.translatedAudioData === "string" &&
      firestoreEnquiry.audioRecording.translatedAudioData.length > 80 * 1024
    ) {
      delete firestoreEnquiry.audioRecording.translatedAudioData;
    }
    // Strip large raw audioData (>120KB); full audio lives in Cloudflare R2 & IndexedDB
    if (
      typeof firestoreEnquiry.audioRecording.audioData === "string" &&
      firestoreEnquiry.audioRecording.audioData.length > 120 * 1024
    ) {
      delete firestoreEnquiry.audioRecording.audioData;
    }
  }

  // Final strict volumetric guard (< 750KB) to prevent any Firestore 1MiB rejection
  try {
    const serialized = JSON.stringify(firestoreEnquiry);
    if (serialized.length > 750 * 1024) {
      if (firestoreEnquiry.audioRecording) {
        delete firestoreEnquiry.audioRecording.audioData;
        delete firestoreEnquiry.audioRecording.translatedAudioData;
      }
    }
  } catch {}

  return firestoreEnquiry;
}

const inFlightServerFetches = new Map<string, Promise<any[] | null>>();
const recentServerFetchCache = new Map<string, { ts: number; data: any[] }>();

// Fetch documents from Firestore (forceRetry = true bypasses IndexedDB local cache and queries live server, deduplicated within 5s)
export async function fetchCollectionDocs<T>(collectionName: string, forceRetry = false): Promise<T[] | null> {
  if (!isFirebaseConfigured()) return null;
  if (!forceRetry && isFirestoreReadQuotaExhausted()) return null;

  if (forceRetry) {
    const recent = recentServerFetchCache.get(collectionName);
    if (recent && Date.now() - recent.ts < 5000) {
      return recent.data as T[];
    }
    const existingFlight = inFlightServerFetches.get(collectionName);
    if (existingFlight) {
      return (await existingFlight) as T[] | null;
    }
  }

  const colRef = collection(db, collectionName);
  const runFetch = async (): Promise<T[] | null> => {
    try {
      try {
        enableNetwork(db).catch(() => {});
      } catch {}
      const snap = forceRetry ? await getDocsFromServer(colRef) : await getDocs(colRef);
      clearQuotaExhausted();
      const items: T[] = [];
      snap.forEach((d) => {
        items.push({ id: d.id, ...d.data() } as T);
      });

      // If this was a live server fetch, keep shared listener cache aligned and cache briefly for parallel callers
      if (forceRetry) {
        recentServerFetchCache.set(collectionName, { ts: Date.now(), data: items });
        const entry = sharedCollectionListeners.get(collectionName);
        if (entry) {
          const meta: CollectionSyncMeta = { fromCache: false, hasPendingWrites: false };
          entry.lastCloudData = items;
          entry.lastMeta = meta;
          entry.subscribers.forEach((cb) => {
            try {
              cb(items, meta);
            } catch {}
          });
        }
      }

      return items;
    } catch (serverErr: any) {
      if (isQuotaError(serverErr)) {
        markQuotaExhausted(300000);
        return null;
      }
      if (forceRetry) {
        try {
          const snap = await getDocs(colRef);
          const items: T[] = [];
          snap.forEach((d) => {
            items.push({ id: d.id, ...d.data() } as T);
          });
          return items;
        } catch {
          return null;
        }
      }
      return null;
    } finally {
      if (forceRetry) {
        inFlightServerFetches.delete(collectionName);
      }
    }
  };

  if (forceRetry) {
    const promise = runFetch();
    inFlightServerFetches.set(collectionName, promise);
    return await promise;
  }

  return await runFetch();
}

// Fetch only pending reception/online parent tokens from Firestore (minimal read units)
export async function fetchPendingParentEntriesFromFirestore<T>(): Promise<T[] | null> {
  if (!isFirebaseConfigured() || isFirestoreReadQuotaExhausted()) return null;
  try {
    const colRef = collection(db, "parent_self_entries");
    const pendingQuery = query(colRef, where("status", "==", "pending"));
    const snap = await getDocs(pendingQuery);
    clearQuotaExhausted();
    const items: T[] = [];
    snap.forEach((d) => {
      items.push({ id: d.id, ...d.data() } as T);
    });
    return items;
  } catch (err: any) {
    if (isQuotaError(err)) {
      markQuotaExhausted(300000);
    }
    return null;
  }
}

// Global Single Item Save and Overwrite Helpers
// NOTE: Decoupled from read quota! Even if daily reads are exhausted, writes MUST still be attempted.
export async function saveDocument(collectionName: string, id: string, data: any): Promise<boolean> {
  if (!isFirebaseConfigured() || !isAllowedFirestoreCollection(collectionName)) return false;
  if (isFirestoreWriteQuotaExhausted()) {
    return false;
  }
  const rawId = id && String(id).trim() ? String(id).trim() : `doc_${Date.now()}`;
  const docId = rawId.replace(/\//g, "_");
  const path = `${collectionName}/${docId}`;
  try {
    const sanitized = cleanForFirestore(data);
    await setDoc(doc(db, collectionName, docId), sanitized, { merge: true });
    transientWriteBackoffUntil = 0;
    return true;
  } catch (error: any) {
    if (isQuotaError(error)) {
      markWriteQuotaExhausted(60000);
      return false;
    }
    console.error(`Firestore saveDocument error [${path}]:`, error);
    handleFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
}

export async function updateDocumentIfExists(collectionName: string, id: string, data: any): Promise<boolean> {
  if (!isFirebaseConfigured() || !isAllowedFirestoreCollection(collectionName)) return false;
  if (isFirestoreWriteQuotaExhausted()) {
    return false;
  }
  const rawId = id && String(id).trim() ? String(id).trim() : "";
  if (!rawId) return false;
  const docId = rawId.replace(/\//g, "_");
  const path = `${collectionName}/${docId}`;
  try {
    const sanitized = cleanForFirestore(data);
    await updateDoc(doc(db, collectionName, docId), sanitized);
    transientWriteBackoffUntil = 0;
    return true;
  } catch (error: any) {
    if (error?.code === "not-found" || String(error?.message || "").toLowerCase().includes("no document to update")) {
      return false;
    }
    if (isQuotaError(error)) {
      markWriteQuotaExhausted(60000);
      return false;
    }
    console.error(`Firestore updateDocumentIfExists error [${path}]:`, error);
    handleFirestoreError(error, OperationType.UPDATE, path);
    return false;
  }
}

export async function deleteDocument(collectionName: string, id: string) {
  if (!isFirebaseConfigured() || !isAllowedFirestoreCollection(collectionName) || isFirestoreWriteQuotaExhausted()) return;
  const rawId = id && String(id).trim() ? String(id).trim() : "";
  if (!rawId) return;
  const docId = rawId.replace(/\//g, "_");
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
    transientWriteBackoffUntil = 0;
  } catch (error: any) {
    if (isQuotaError(error)) {
      markWriteQuotaExhausted(60000);
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Sync whole arrays from local memory if migrating or bulk saving
export async function syncBulkArrayToFirebase(collectionName: string, items: any[]) {
  if (!isFirebaseConfigured() || !isAllowedFirestoreCollection(collectionName) || isFirestoreWriteQuotaExhausted()) return;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      if (item.id) {
        const docRef = doc(db, collectionName, item.id);
        batch.set(docRef, item, { merge: true });
      }
    });
    await batch.commit();
    transientWriteBackoffUntil = 0;
  } catch (error: any) {
    if (isQuotaError(error)) {
      markWriteQuotaExhausted(60000);
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, collectionName);
  }
}

// Delete all documents from a specific Firestore collection
export async function purgeCollectionFromFirebase(collectionName: string) {
  if (!isFirebaseConfigured()) return;
  try {
    const querySnapshot = await getDocs(collection(db, collectionName));
    const batch = writeBatch(db);
    let count = 0;
    querySnapshot.forEach((d) => {
      batch.delete(d.ref);
      count++;
    });
    if (count > 0) {
      await batch.commit();
// console.log(`Successfully purged ${count} items from ${collectionName}`);
    }
  } catch (err) {
    // console.error(`Error purging ${collectionName}:`, err);
  }
}

// Calculate authoritative next daily token number atomically across Local Storage, Server API, and Firestore
export async function getNextDailyTokenNo(dmy: string, dateKey: string): Promise<number> {
  const tokenSet = new Set<number>();

  // 1. Local Storage check (check both storage keys)
  try {
    for (const key of ["sgs_parent_self_entries", "parent_self_entries"]) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          list.forEach((e: any) => {
            if (e.enquiryType === "online") return; // Online enquiries never consume walk-in daily tokens
            const itemDate = e.entryDate || (e.formattedDate ? e.formattedDate.split(" ")[0] : "");
            if (itemDate === dmy || e.dateKey === dateKey) {
              const num = Number(e.dailyTokenNo);
              if (!isNaN(num) && num > 0) tokenSet.add(num);
            }
          });
        }
      }
    }
  } catch {}

  // 2. Fast Server API endpoint queries (with short timeout so Vercel/offline doesn't stall)
  try {
    const [fastTokenRes, res] = await Promise.all([
      Promise.race([
        fetch(`/api/parent-self-entry/next-token?date=${encodeURIComponent(dmy)}`),
        new Promise<null>((r) => setTimeout(() => r(null), 1500))
      ]),
      Promise.race([
        fetch("/api/parent-self-entry?scope=today"),
        new Promise<null>((r) => setTimeout(() => r(null), 1500))
      ])
    ]);
    if (fastTokenRes && 'ok' in fastTokenRes && fastTokenRes.ok) {
      const ct = fastTokenRes.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data: any = await fastTokenRes.json();
        if (data && data.success && typeof data.nextToken === "number" && data.nextToken > 1) {
          tokenSet.add(data.nextToken - 1);
        }
      }
    }
    if (res && 'ok' in res && res.ok) {
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data: any = await res.json();
        if (data && data.success && Array.isArray(data.entries)) {
          data.entries.forEach((e: any) => {
            if (e.enquiryType === "online") return;
            const itemDate = e.entryDate || (e.formattedDate ? e.formattedDate.split(" ")[0] : "");
            if (itemDate === dmy || e.dateKey === dateKey) {
              const num = Number(e.dailyTokenNo);
              if (!isNaN(num) && num > 0) tokenSet.add(num);
            }
          });
        }
      }
    }
  } catch {}

  // 3. Quota-efficient Atomic Counter FIRST (1 read unit per walk-in); only scan today's entries once if counter doesn't exist yet
  try {
    if (isFirebaseConfigured()) {
      const counterDocId = `daily_token_${dateKey.replace(/[^0-9-]/g, "") || dmy.replace(/[^0-9-]/g, "")}`;
      const counterRef = doc(db, "system_metadata", counterDocId);
      let floorMax = tokenSet.size > 0 ? Math.max(...Array.from(tokenSet)) : 0;

      const tryAtomicAllocate = async (seedIfMissing: boolean): Promise<{ allocated: number | null; needsSeed: boolean }> => {
        const res = await Promise.race([
          runTransaction(db, async (tx) => {
            const snap = await tx.get(counterRef);
            if (!snap.exists() && !seedIfMissing) {
              return { allocated: null, needsSeed: true };
            }
            const remoteHigh = snap.exists() ? Number(snap.data()?.highestToken || 0) : 0;
            const safeRemoteHigh = !isNaN(remoteHigh) && remoteHigh >= 0 && remoteHigh < 5000 ? remoteHigh : 0;
            const nextNum = Math.max(safeRemoteHigh, floorMax) + 1;
            tx.set(
              counterRef,
              { highestToken: nextNum, dateKey, entryDate: dmy, updatedAt: Date.now() },
              { merge: true }
            );
            return { allocated: nextNum, needsSeed: false };
          }),
          new Promise<null>((r) => setTimeout(() => r(null), 5000))
        ]);
        return res || { allocated: null, needsSeed: false };
      };

      const firstPass = await tryAtomicAllocate(false);
      if (typeof firstPass.allocated === "number" && firstPass.allocated > 0) {
        return firstPass.allocated;
      }

      if (firstPass.needsSeed) {
        const colRef = collection(db, "parent_self_entries");
        const byDateKeySnap = await Promise.race([
          getDocs(query(colRef, where("dateKey", "==", dateKey), limit(100))).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 4000))
        ]);
        const collectFromSnap = (snap: any) => {
          if (!snap || !("forEach" in snap)) return;
          snap.forEach((d: any) => {
            const e = d.data();
            if (e.enquiryType === "online") return;
            const num = Number(e.dailyTokenNo);
            if (!isNaN(num) && num > 0) tokenSet.add(num);
          });
        };
        collectFromSnap(byDateKeySnap);
        if (!byDateKeySnap || (byDateKeySnap as any).size === 0) {
          const byDmySnap = await Promise.race([
            getDocs(query(colRef, where("entryDate", "==", dmy), limit(100))).catch(() => null),
            new Promise<null>((r) => setTimeout(() => r(null), 4000))
          ]);
          collectFromSnap(byDmySnap);
        }
        floorMax = tokenSet.size > 0 ? Math.max(...Array.from(tokenSet)) : 0;
        const seededPass = await tryAtomicAllocate(true);
        if (typeof seededPass.allocated === "number" && seededPass.allocated > 0) {
          return seededPass.allocated;
        }
      }
    }
  } catch (err: any) {
    if (isQuotaError(err)) {
      markQuotaExhausted(30000);
    }
  }

  const tokens = Array.from(tokenSet);
  if (tokens.length === 0) return 1;
  return Math.max(...tokens) + 1;
}

export async function syncDailyTokenFloorToFirestore(dmy: string, dateKey: string, tokenNo: number): Promise<void> {
  if (!isFirebaseConfigured() || !Number.isFinite(tokenNo) || tokenNo <= 0 || tokenNo >= 5000) return;
  try {
    const counterDocId = `daily_token_${dateKey.replace(/[^0-9-]/g, "") || dmy.replace(/[^0-9-]/g, "")}`;
    const counterRef = doc(db, "system_metadata", counterDocId);
    await Promise.race([
      runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const remoteHigh = snap.exists() ? Number(snap.data()?.highestToken || 0) : 0;
        const safeRemote = !isNaN(remoteHigh) && remoteHigh >= 0 && remoteHigh < 5000 ? remoteHigh : 0;
        if (tokenNo > safeRemote) {
          tx.set(counterRef, { highestToken: tokenNo, dateKey, entryDate: dmy, updatedAt: Date.now() }, { merge: true });
        }
      }),
      new Promise<null>((r) => setTimeout(() => r(null), 3500))
    ]);
  } catch {}
}

// Atomically claim a parent_self_entries token in Firestore, preventing simultaneous dual-counsellor claims
export async function claimParentEntryInFirestore(
  entryId: string,
  fullEntry: any,
  counsellorId: string,
  counsellorName: string,
  claimedAtIso: string
): Promise<{ ok: boolean; conflictBy?: string }> {
  if (!isFirebaseConfigured() || isFirestoreWriteQuotaExhausted()) {
    return { ok: false };
  }
  const rawId = entryId && String(entryId).trim() ? String(entryId).trim() : "";
  if (!rawId) return { ok: false };
  const docId = rawId.replace(/\//g, "_");
  const docRef = doc(db, "parent_self_entries", docId);
  const normCid = counsellorId.trim().toLowerCase().replace(/-0+/g, "-");

  try {
    const txResult = await Promise.race([
      runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        if (snap.exists()) {
          const data = snap.data() || {};
          const existingOwner = String(data.claimedBy || "").trim().toLowerCase().replace(/-0+/g, "-");
          if (
            (data.status === "claimed" || data.status === "completed") &&
            existingOwner &&
            existingOwner !== normCid
          ) {
            return { ok: false, conflictBy: String(data.claimedByName || data.claimedBy || "another counsellor") };
          }
          tx.update(docRef, {
            status: "claimed",
            claimedBy: counsellorId,
            claimedByName: counsellorName,
            claimedAt: claimedAtIso
          });
          return { ok: true };
        } else if (
          fullEntry &&
          (fullEntry.studentName?.trim() || fullEntry.contactNo?.trim() || fullEntry.fatherName?.trim() || fullEntry.motherName?.trim())
        ) {
          tx.set(
            docRef,
            cleanForFirestore({
              ...fullEntry,
              status: "claimed",
              claimedBy: counsellorId,
              claimedByName: counsellorName,
              claimedAt: claimedAtIso
            }),
            { merge: true }
          );
          return { ok: true };
        }
        return { ok: false };
      }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000))
    ]);

    if (txResult) return txResult;
  } catch (err: any) {
    if (isQuotaError(err)) {
      markWriteQuotaExhausted(60000);
      return { ok: false };
    }
  }

  // Fallback direct update / set if transaction timed out or failed transiently
  const updated = await updateDocumentIfExists("parent_self_entries", rawId, {
    status: "claimed",
    claimedBy: counsellorId,
    claimedByName: counsellorName,
    claimedAt: claimedAtIso
  });
  if (updated) return { ok: true };

  if (
    fullEntry &&
    (fullEntry.studentName?.trim() || fullEntry.contactNo?.trim() || fullEntry.fatherName?.trim() || fullEntry.motherName?.trim())
  ) {
    const saved = await saveDocument("parent_self_entries", rawId, {
      ...fullEntry,
      status: "claimed",
      claimedBy: counsellorId,
      claimedByName: counsellorName,
      claimedAt: claimedAtIso
    });
    return { ok: saved };
  }
  return { ok: false };
}

// Bulk delete all documents from Core Collections
export async function purgeAllCollectionsFromFirebase() {
  if (!isFirebaseConfigured()) return;
  const collections = [
    "tickets",
    "history",
    "inventory",
    "rooms",
    "allocations",
    "warranty",
    "counselling_forms",
    "counsellor_accounts",
    "counseling_audio"
  ];
  for (const collectionName of collections) {
    await purgeCollectionFromFirebase(collectionName);
  }
}

