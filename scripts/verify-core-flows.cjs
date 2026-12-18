/**
 * Automated Core Flows Regression Guard (runs before `vite build`)
 * Protects critical school workflows:
 *  1. Academic Year calculation (2026-2027 / 2027-2028 / 2028-2029)
 *  2. Parent QR token generation (local IST dateKey, Firestore atomic counter, non-blocking save)
 *  3. Counsellor claim locking, ghost-entry filtering & completion sync
 *  4. Real unit tests on admissionTargets & enquirySynthesis modules
 *  5. Firebase project/database ID & Firestore rules integrity
 */
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function loadTsModule(relPath) {
  const esbuild = require("esbuild");
  const absPath = path.join(ROOT, relPath);
  const result = esbuild.buildSync({
    entryPoints: [absPath],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    logLevel: "silent",
    external: ["firebase/*", "jspdf", "jspdf-autotable"]
  });
  const code = result.outputFiles[0].text;
  const mod = { exports: {} };
  const fn = new Function("exports", "require", "module", "__filename", "__dirname", code);
  fn(mod.exports, require, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

const checks = [];
function test(name, fn) {
  checks.push({ name, fn });
}

// 1. Real behavioral unit tests on admissionTargets.ts
test("Academic Year normalization & merging keeps 2026-2027, 2027-2028, 2028-2029 exact", () => {
  const targets = loadTsModule("src/utils/admissionTargets.ts");
  assert.strictEqual(targets.normalizeAcademicYearInput("2026-2027"), "2026-2027");
  assert.strictEqual(targets.normalizeAcademicYearInput("2027-2028"), "2027-2028");
  assert.strictEqual(targets.normalizeAcademicYearInput("2028-2029"), "2028-2029");
  assert.strictEqual(targets.normalizeAcademicYearInput("26-27"), "2026-2027");
  assert.strictEqual(targets.normalizeAcademicYearInput("27-28"), "2027-2028");
  assert.strictEqual(targets.shortYearLabel("2027-2028"), "27-28");
  const merged = targets.mergeAcademicYearsList(["2027-2028", "26-27"]);
  assert(merged.includes("2026-2027") && merged.includes("2027-2028"));
});

// 2. Real behavioral unit tests on enquirySynthesis.ts
test("Enquiry synthesis filters ghost entries and avoids duplicate serials", () => {
  const synth = loadTsModule("src/utils/enquirySynthesis.ts");
  assert.strictEqual(synth.extractEnquirySerialNum("ENQ-2026-410"), 410);
  assert.strictEqual(synth.formatCanonicalEnquiryNo(411, 2026), "ENQ-2026-411");

  const forms = [
    {
      id: "ENQ-2026-100",
      enquiryNo: "ENQ-2026-100",
      studentName: "Valid Student",
      contactNo: "9876543210",
      date: "08-12-2026",
      academicYear: "2027-2028",
      admissionStatus: "Admission Confirmed",
      amountPaid: 50000
    }
  ];
  const parents = [
    // Ghost/skeleton entry with no studentName or contactNo must NEVER synthesize a form
    { id: "PSE-GHOST-1", status: "pending" },
    // Valid completed parent entry not yet in forms should synthesize cleanly
    {
      id: "PSE-2026-999",
      studentName: "Walkin Backup",
      contactNo: "9123456789",
      fatherName: "Parent A",
      applyingForClass: "Grade 1",
      dateKey: "2026-12-08",
      entryDate: "08-12-2026",
      submittedAt: "2026-12-08T06:00:00.000Z",
      status: "completed",
      dailyTokenNo: 2
    }
  ];
  const merged = synth.synthesizeAndMergeEnquiries(forms, parents, []);
  assert.strictEqual(merged.some(e => String(e.id).includes("PSE-GHOST-1")), false, "Ghost parent entry leaked into enquiries");
  assert.strictEqual(merged.some(e => e.studentName === "Valid Student"), true, "Valid form missing");
  assert.strictEqual(merged.some(e => e.studentName === "Walkin Backup"), true, "Valid completed parent fallback failed to synthesize");
});

// 3. ManagementPortal & CounsellingReportModal academic year bug regression guard
test("ManagementPortal & CounsellingReportModal never shift 2027-2028 into 2028-2029", () => {
  const mgmt = readRel("src/components/ManagementPortal.tsx");
  const report = readRel("src/components/CounsellingReportModal.tsx");

  const resolveMatch = mgmt.match(/const resolveEnquiryAcademicYear[\s\S]*?return "2026-2027";\s*\};/);
  assert(resolveMatch, "resolveEnquiryAcademicYear not found in ManagementPortal.tsx");
  const resolveBody = resolveMatch[0];
  const idx2026 = resolveBody.indexOf('includes("2026")');
  const idx2028 = resolveBody.indexOf('includes("2028")');
  const idxRange = resolveBody.indexOf("normalizeAcademicYearInput(raw)");
  assert(idxRange !== -1, "resolveEnquiryAcademicYear must call normalizeAcademicYearInput(raw) first");
  assert(idx2026 !== -1 && idx2028 !== -1 && idx2026 < idx2028, "Single-year fallback must check 2026/2027 before 2028");
  assert(!mgmt.includes('const isNextYr = yr.includes("2027")'), 'isNextYr must use yr.startsWith("2027-"), not yr.includes("2027")');

  const repMatch = report.match(/const getEnquiryAcademicYear[\s\S]*?return "2026-2027";\s*\};/);
  assert(repMatch, "getEnquiryAcademicYear not found in CounsellingReportModal.tsx");
  const repBody = repMatch[0];
  assert(repBody.includes("(20\\d{2})\\s*[-/]\\s*(20\\d{2})"), "CounsellingReportModal must parse full YYYY-YYYY range before single-year fallback");
});

// 4. QR Parent Form dateKey & Cloud-First submission guard
test("QR Parent forms use local dateKey and non-blocking parallel Firestore save", () => {
  for (const file of ["src/components/ParentFormMobileOnly.tsx", "src/components/ParentKioskView.tsx"]) {
    const src = readRel(file);
    assert(!src.includes('const dateKey = now.toISOString().split("T")[0]'), `${file} must not use UTC toISOString() for dateKey`);
    assert(src.includes('saveDocument("parent_self_entries"'), `${file} must save directly to parent_self_entries in Firestore`);
    assert(src.includes("Promise.all([saveToCloud(), syncToServer()])"), `${file} must run Firestore save in parallel with bounded server sync`);
  }
});

// 5. Firebase atomic token & atomic claim guard
test("Firebase helpers enforce atomic daily tokens, atomic claims, and safe updates", () => {
  const fb = readRel("src/utils/firebase.ts");
  assert(fb.includes("daily_token_"), "getNextDailyTokenNo must use atomic system_metadata/daily_token_* counter");
  assert(fb.includes("export async function claimParentEntryInFirestore"), "claimParentEntryInFirestore helper missing");
  assert(fb.includes("export async function updateDocumentIfExists"), "updateDocumentIfExists helper missing");
});

// 6. CounsellingPortal & ReceptionQueueModal claim/ghost-filtering guard
test("CounsellingPortal & ReceptionQueueModal enforce atomic claims and ghost-entry filtering", () => {
  const cp = readRel("src/components/CounsellingPortal.tsx");
  const rqm = readRel("src/components/ReceptionQueueModal.tsx");
  assert(cp.includes("claimParentEntryInFirestore("), "CounsellingPortal must use atomic claimParentEntryInFirestore");
  assert(cp.includes("hasValidParentIdentity(e)"), "CounsellingPortal must enforce hasValidParentIdentity on queue lists");
  assert(!cp.includes("activeDraft?.formData?.studentName?.toLowerCase() === entry.studentName.toLowerCase()"), "Draft resume must match by entry ID, never studentName alone");
  assert(rqm.includes("hasIdentity(e)"), "ReceptionQueueModal must filter out empty/ghost entries");
});

// 7. Firebase config & Firestore security rules guard
test("Firebase config and Firestore rules remain aligned for core collections", () => {
  const cfg = JSON.parse(readRel("firebase-applet-config.json"));
  const fb = readRel("src/utils/firebase.ts");
  const rules = readRel("firestore.rules");
  assert(fb.includes(cfg.projectId), "firebase.ts EXPECTED_FIREBASE_PROJECT_ID mismatch with firebase-applet-config.json");
  assert(fb.includes(cfg.firestoreDatabaseId), "firebase.ts EXPECTED_FIRESTORE_DB_ID mismatch with firebase-applet-config.json");
  for (const col of ["'parent_self_entries'", "'counselling_forms'", "'system_metadata'"]) {
    assert(rules.includes(col), `firestore.rules missing allowed collection ${col}`);
  }
});

// 8. Admission confirmation persistence & anti-downgrade protection guard
test("App.tsx retries failed form saves and protects unsynced Admission Confirmed from stale overwrite", () => {
  const appSrc = readRel("src/App.tsx");
  assert(appSrc.includes('localConfirmed && !cloudConfirmedOrCancelled'), "collectPendingUnsyncedLocals must preserve unsynced local Admission Confirmed");
  assert(appSrc.includes("const attemptSave = (attempt: number)"), "saveToFirestore must retry transient Firestore write failures");
});

// 9. Firestore read-quota efficiency guard
test("Firestore sync & token allocation avoid redundant full-collection scans", () => {
  const appSrc = readRel("src/App.tsx");
  const fbSrc = readRel("src/utils/firebase.ts");
  const cpSrc = readRel("src/components/CounsellingPortal.tsx");
  assert(!appSrc.includes("handleVisibilityRefresh"), "App.tsx must not run automatic full-collection getDocsFromServer on tab visibility changes");
  assert(appSrc.includes('syncDocument<{ lastWipedAt?: number }>("system_metadata", "status"'), "App.tsx must subscribe to system_metadata/status via syncDocument, not full collection");
  assert(cpSrc.includes('syncDocument<{ allowCounsellorMultiDelete?: boolean; allowCounsellorSingleDelete?: boolean }>(\n        "system_metadata",\n        "counselling_settings"'), "CounsellingPortal must subscribe to system_metadata/counselling_settings via syncDocument, not full collection");
  assert(fbSrc.includes("tryAtomicAllocate(false)"), "getNextDailyTokenNo must check daily_token_* counter doc first via 1-read transaction before scanning entries");
});

// 10. Permanent non-blocking parent tokens, atomic tickets, and claim integrity guard
test("Parent tokens, counsellor claims, and IT tickets never regress to quota lockouts or colliding IDs", () => {
  const fbSrc = readRel("src/utils/firebase.ts");
  const cpSrc = readRel("src/components/CounsellingPortal.tsx");
  const pfmSrc = readRel("src/components/ParentFormMobileOnly.tsx");
  const pkvSrc = readRel("src/components/ParentKioskView.tsx");
  const rtSrc = readRel("src/components/RaiseTicket.tsx");
  const tpSrc = readRel("src/components/TeacherPortal.tsx");

  assert(!fbSrc.includes("sessionStorage.setItem(READ_QUOTA_BACKOFF_KEY"), "firebase.ts must never lock out tabs with persistent sessionStorage quota backoff");
  assert(fbSrc.includes("export async function reserveNextTicketIdFromFirestore"), "firebase.ts must provide atomic reserveNextTicketIdFromFirestore");
  assert(rtSrc.includes("reserveNextTicketIdFromFirestore("), "RaiseTicket.tsx must allocate ticket numbers atomically");
  assert(tpSrc.includes("reserveNextTicketIdFromFirestore("), "TeacherPortal.tsx must allocate ticket numbers atomically");

  for (const [name, src] of [["ParentFormMobileOnly", pfmSrc], ["ParentKioskView", pkvSrc]]) {
    assert(!src.includes("Cloud Sync Quota Reached"), `${name} must never show scary quota lockout text to parents`);
    assert(src.includes("bomis_pending_parent_cloud_sync"), `${name} must queue and retry offline/transiently failed parent token saves`);
  }

  assert(!cpSrc.includes("isReadQuotaPaused"), "CounsellingPortal must not render quota-lockout banners");
  assert(cpSrc.includes("normalizeParentDayKey"), "CounsellingPortal must normalize YYYY-MM-DD and DD-MM-YYYY keys when deduplicating walk-in tokens");
  assert(!cpSrc.includes('const dateKey = now.toISOString().split("T")[0]'), "CounsellingPortal must not use UTC toISOString() for walk-in dateKey");
});

let passed = 0;
for (const c of checks) {
  try {
    c.fn();
    passed++;
  } catch (err) {
    console.error(`\n[CORE GUARD FAILED] ${c.name}:\n  ${err && err.message ? err.message : err}\n`);
    process.exit(1);
  }
}

console.log(`[CORE GUARD OK] All ${passed}/${checks.length} core flow checks passed.`);
