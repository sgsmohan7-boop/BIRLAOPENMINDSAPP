import React, { useState, useEffect } from "react";
import { 
  School, 
  CheckCircle2, 
  Check,
  Sparkles, 
  ArrowRight, 
  HeartHandshake, 
  Smartphone,
  Phone,
  User,
  GraduationCap,
  Building2,
  Globe,
  Camera,
  Calendar,
  Clock
} from "lucide-react";
import { ParentSelfEntry, EnquiryType, getNextOnlineEnquiryNo, recordHighestOnlineEnquiryNumber } from "../types";
import { isFirebaseConfigured, saveDocument, getNextDailyTokenNo, syncDailyTokenFloorToFirestore } from "../utils/firebase";

interface ParentFormMobileOnlyProps {
  onSubmitSuccess?: (entry: ParentSelfEntry) => void;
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

const SOURCES = [
  "Google / Online Search",
  "Social Media / Ads",
  "Reference / Friend",
  "Existing Parent",
  "School Hoarding / Billboard",
  "Walk-in / Direct Visit"
];

export default function ParentFormMobileOnly({ onSubmitSuccess }: ParentFormMobileOnlyProps) {
  // Detect URL parameter (?type=online or ?mode=online) to pre-select Online Enquiry for website/social links
  const [enquiryType, setEnquiryType] = useState<EnquiryType>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const t = (params.get("type") || params.get("mode") || "").toLowerCase();
      if (t === "online" || t === "web" || t === "social") return "online";
    }
    return "walkin";
  });

  const [isSubmittedSuccess, setIsSubmittedSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cloudSyncSuccess, setCloudSyncSuccess] = useState(true);
  const [serverSyncSuccess, setServerSyncSuccess] = useState(true);
  const [assignedToken, setAssignedToken] = useState<number>(1);
  const [assignedOnlineRef, setAssignedOnlineRef] = useState<string>("");
  const [siblingAssignedOnlineRef, setSiblingAssignedOnlineRef] = useState<string | null>(null);
  const [submissionTimestamp, setSubmissionTimestamp] = useState<{ date: string; time: string }>({
    date: "",
    time: ""
  });

  useEffect(() => {
    const PENDING_SYNC_KEY = "bomis_pending_parent_cloud_sync";
    const flushPendingParentEntries = async () => {
      if (!isFirebaseConfigured() || (typeof navigator !== "undefined" && !navigator.onLine)) return;
      try {
        const raw = localStorage.getItem(PENDING_SYNC_KEY);
        if (!raw) return;
        const queue: ParentSelfEntry[] = JSON.parse(raw);
        if (!Array.isArray(queue) || queue.length === 0) return;
        const remaining: ParentSelfEntry[] = [];
        for (const item of queue) {
          if (!item?.id) continue;
          const ok = await saveDocument("parent_self_entries", item.id, item).catch(() => false);
          if (!ok) {
            remaining.push(item);
          } else if (item.enquiryType !== "online" && item.dailyTokenNo && item.entryDate && item.dateKey) {
            syncDailyTokenFloorToFirestore(item.entryDate, item.dateKey, item.dailyTokenNo).catch(() => {});
          }
        }
        if (remaining.length === 0) {
          localStorage.removeItem(PENDING_SYNC_KEY);
          setCloudSyncSuccess(true);
        } else {
          localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(remaining));
        }
      } catch {}
    };

    flushPendingParentEntries();
    const timer = setInterval(flushPendingParentEntries, 6000);
    window.addEventListener("online", flushPendingParentEntries);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", flushPendingParentEntries);
    };
  }, []);

  // Form fields
  const [studentName, setStudentName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [applyingForClass, setApplyingForClass] = useState("Grade 1");
  const [gender, setGender] = useState<"Male" | "Female" | "Other">("Male");
  const [parentNames, setParentNames] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [motherName, setMotherName] = useState("");
  const [contactNo, setContactNo] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [whatsappNo, setWhatsappNo] = useState("");
  const [previousSchool, setPreviousSchool] = useState("");
  const [residentialAddress, setResidentialAddress] = useState("");
  const [heardAboutSchool, setHeardAboutSchool] = useState<string[]>([]);
  const [reasonForChoosing, setReasonForChoosing] = useState("");

  // Sibling (2nd Child) State
  const [hasSibling, setHasSibling] = useState(false);
  const [siblingName, setSiblingName] = useState("");
  const [siblingDob, setSiblingDob] = useState("");
  const [siblingClass, setSiblingClass] = useState("LY3 (LKG)");
  const [siblingGender, setSiblingGender] = useState<"Male" | "Female" | "Other">("Female");
  const [siblingPrevSchool, setSiblingPrevSchool] = useState("");
  const [siblingAssignedToken, setSiblingAssignedToken] = useState<number | null>(null);

  const handlePhoneChange = (val: string) => {
    // Strictly restrict to digits only and maximum 10 numbers
    const digitsOnly = val.replace(/\D/g, "").slice(0, 10);
    setContactNo(digitsOnly);
    if (digitsOnly.length > 0 && digitsOnly.length < 10) {
      setPhoneError(`Entered ${digitsOnly.length}/10 digits. Exactly 10 digits required.`);
    } else {
      setPhoneError("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim()) {
      alert("Please enter the student's full name.");
      return;
    }
    if (!dateOfBirth) {
      alert("Please enter the student's date of birth.");
      return;
    }
    const cleanPhone = contactNo.replace(/\D/g, "");
    if (cleanPhone.length !== 10) {
      alert("Please enter a valid 10-digit mobile contact number.");
      return;
    }

    if (!fatherName.trim()) {
      alert("Please enter the Father's full name.");
      return;
    }
    if (!motherName.trim()) {
      alert("Please enter the Mother's full name.");
      return;
    }

    const finalFather = fatherName.trim();
    const finalMother = motherName.trim();

    if (!previousSchool.trim()) {
      alert("Please enter the student's previous school.");
      return;
    }
    if (!residentialAddress.trim()) {
      alert("Please enter the residential address (Area / Locality).");
      return;
    }
    if (!heardAboutSchool.length || !heardAboutSchool[0]) {
      alert("Please select how you heard about Birla Open Minds.");
      return;
    }

    if (hasSibling && !siblingName.trim()) {
      alert("Please enter the Sibling (2nd Child)'s full name, or untick the Sibling option.");
      return;
    }

    setIsSubmitting(true);
    const now = new Date();
    const dmy = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const id1 = `PSE-${now.getFullYear()}-${Math.floor(100 + Math.random() * 900)}-${Date.now()}`;
    const id2 = `PSE-${now.getFullYear()}-${Math.floor(100 + Math.random() * 900)}-${Date.now() + 1}`;

    let dailyTokenNo1: number | undefined = undefined;
    let onlineRefNo1 = "";
    let onlineRefNo2: string | null = null;

    if (enquiryType === "online") {
      // 1. Online Enquiry: Distinct sequence numbering (e.g. ONL-2026-01) - check server first so new phones don't collide
      onlineRefNo1 = getNextOnlineEnquiryNo();
      try {
        const refRes = await Promise.race([
          fetch("/api/parent-self-entry/next-online-ref"),
          new Promise<null>((r) => setTimeout(() => r(null), 1200))
        ]);
        if (refRes && "ok" in refRes && refRes.ok) {
          const ct = refRes.headers.get("content-type") || "";
          if (ct.includes("application/json")) {
            const refJson: any = await refRes.json();
            if (refJson?.success && refJson.nextRef) {
              const srvNum = Number(refJson.nextNumber || 0);
              const locMatch = onlineRefNo1.match(/(\d+)$/);
              const locNum = locMatch ? parseInt(locMatch[1], 10) : 1;
              if (srvNum > locNum) {
                onlineRefNo1 = refJson.nextRef;
              }
            }
          }
        }
      } catch {}

      const match = onlineRefNo1.match(/ONL-.*-(\d+)/i) || onlineRefNo1.match(/(\d+)$/);
      const curNum = match ? parseInt(match[1] || match[0], 10) : 1;
      recordHighestOnlineEnquiryNumber(curNum);

      if (hasSibling && siblingName.trim()) {
        const nextNum = curNum + 1;
        const formatPad = (n: number) => n < 100 ? String(n).padStart(2, "0") : String(n);
        onlineRefNo2 = `ONL-${now.getFullYear()}-${formatPad(nextNum)}`;
        recordHighestOnlineEnquiryNumber(nextNum);
      }
    } else {
      // 2. Campus Walk-in: Authoritative daily token S.No across Server API, Local Storage, and Firestore atomic counter
      try {
        dailyTokenNo1 = await getNextDailyTokenNo(dmy, dateKey);
      } catch {
        dailyTokenNo1 = 1;
      }
    }

    let finalEntry1: ParentSelfEntry = {
      id: id1,
      enquiryType,
      onlineRefNo: enquiryType === "online" ? onlineRefNo1 : undefined,
      studentName: studentName.trim(),
      dateOfBirth: dateOfBirth.trim(),
      applyingForClass,
      gender,
      fatherName: finalFather || "—",
      motherName: finalMother || "—",
      contactNo: cleanPhone,
      whatsappNo: (whatsappNo.trim() || cleanPhone).replace(/\D/g, "").slice(0, 10),
      previousSchool: previousSchool.trim(),
      residentialAddress: residentialAddress.trim(),
      heardAboutSchool,
      reasonForChoosing: reasonForChoosing.trim() || (enquiryType === "online" ? "Online Website / Social Media QR Enquiry" : "Campus Reception Walk-in Visit"),
      submittedAt: now.toISOString(),
      formattedDate: `${dmy} ${timeStr}`,
      status: "pending",
      dailyTokenNo: enquiryType === "walkin" ? dailyTokenNo1 : undefined,
      entryDate: dmy,
      dateKey,
      hasSibling: hasSibling && Boolean(siblingName.trim()),
      siblingDetails: hasSibling && siblingName.trim() ? {
        studentName: siblingName.trim(),
        dateOfBirth: siblingDob.trim() || dateOfBirth.trim(),
        applyingForClass: siblingClass,
        previousSchool: siblingPrevSchool.trim() || previousSchool.trim(),
        gender: siblingGender,
        onlineRefNo: enquiryType === "online" && onlineRefNo2 ? onlineRefNo2 : undefined
      } : undefined
    };

    // 1. Direct real-time Firebase Firestore save (with multi-attempt retry + offline queue fallback) + server API sync in parallel
    let fsOk = false;
    let srvOk = false;
    const PENDING_SYNC_KEY = "bomis_pending_parent_cloud_sync";

    const enqueuePendingCloudRetry = (entryToQueue: ParentSelfEntry) => {
      try {
        const raw = localStorage.getItem(PENDING_SYNC_KEY);
        const existing: ParentSelfEntry[] = raw ? JSON.parse(raw) : [];
        const next = [entryToQueue, ...(Array.isArray(existing) ? existing.filter(x => x?.id !== entryToQueue.id) : [])].slice(0, 20);
        localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(next));
      } catch {}
    };

    const saveToCloud = async () => {
      if (!isFirebaseConfigured()) return false;
      const delays = [0, 600, 1500];
      for (const delay of delays) {
        if (delay > 0) await new Promise((r) => setTimeout(r, delay));
        try {
          const ok = await saveDocument("parent_self_entries", finalEntry1.id, finalEntry1);
          if (ok) return true;
        } catch (fErr) {
          console.warn("Firestore parent entry save warning:", fErr);
        }
      }
      enqueuePendingCloudRetry(finalEntry1);
      return false;
    };

    const syncToServer = async () => {
      try {
        const res = await Promise.race([
          fetch("/api/parent-self-entry", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(finalEntry1)
          }),
          new Promise<null>((r) => setTimeout(() => r(null), 2500))
        ]);
        if (res && "ok" in res && res.ok) {
          const ct = res.headers.get("content-type") || "";
          if (ct.includes("application/json")) {
            const json = await res.json();
            if (json.success && json.entry) {
              srvOk = true;
              let needsFirestoreAdjust = false;
              if (enquiryType === "walkin" && json.entry.dailyTokenNo && Number(json.entry.dailyTokenNo) > Number(finalEntry1.dailyTokenNo || 0)) {
                finalEntry1.dailyTokenNo = json.entry.dailyTokenNo;
                dailyTokenNo1 = json.entry.dailyTokenNo;
                needsFirestoreAdjust = true;
                syncDailyTokenFloorToFirestore(dmy, dateKey, Number(finalEntry1.dailyTokenNo)).catch(() => {});
              }
              if (enquiryType === "online" && json.entry.onlineRefNo && json.entry.onlineRefNo !== finalEntry1.onlineRefNo) {
                finalEntry1.onlineRefNo = json.entry.onlineRefNo;
                onlineRefNo1 = json.entry.onlineRefNo;
                needsFirestoreAdjust = true;
                if (json.entry.siblingDetails?.onlineRefNo && finalEntry1.siblingDetails) {
                  finalEntry1.siblingDetails.onlineRefNo = json.entry.siblingDetails.onlineRefNo;
                  onlineRefNo2 = json.entry.siblingDetails.onlineRefNo;
                }
              }
              if (needsFirestoreAdjust && isFirebaseConfigured()) {
                const updatedOk = await saveDocument("parent_self_entries", finalEntry1.id, finalEntry1).catch(() => false);
                if (!updatedOk) enqueuePendingCloudRetry(finalEntry1);
              }
            }
          }
        }
      } catch (err) {
        console.warn("Server parent entry post error:", err);
      }
    };

    const [cloudRes] = await Promise.all([saveToCloud(), syncToServer()]);
    fsOk = cloudRes;
    setServerSyncSuccess(srvOk);
    setCloudSyncSuccess(!isFirebaseConfigured() || fsOk);

    if (enquiryType === "online") {
      setAssignedOnlineRef(onlineRefNo1);
      setSiblingAssignedOnlineRef(onlineRefNo2);
    } else {
      setAssignedToken(dailyTokenNo1 || 1);
      setSiblingAssignedToken(hasSibling && siblingName.trim() ? (dailyTokenNo1 || 1) : null);
    }

    setSubmissionTimestamp({
      date: dmy,
      time: timeStr
    });

    // 3. Save locally for instantaneous offline updates & cross-tab broadcast
    try {
      const existingRaw = localStorage.getItem("sgs_parent_self_entries") || localStorage.getItem("parent_self_entries");
      const existing: ParentSelfEntry[] = existingRaw ? JSON.parse(existingRaw) : [];
      let updated = [finalEntry1, ...existing.filter(e => e.id !== finalEntry1.id && e.id !== id1 && e.id !== id2)];
      localStorage.removeItem("parent_self_entries");
      localStorage.setItem("sgs_parent_self_entries", JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent("parent_self_entry_added", { detail: finalEntry1 }));
      if (typeof BroadcastChannel !== "undefined") {
        const bc = new BroadcastChannel("bomis_parent_queue_channel");
        bc.postMessage({ type: "parent_self_entry_added", entry: finalEntry1 });
        bc.close();
      }
    } catch (err) {
      console.warn("Local storage save error:", err);
    }

    if (onSubmitSuccess) {
      onSubmitSuccess(finalEntry1);
    }

    setIsSubmittedSuccess(true);
    setIsSubmitting(false);
  };

  const handleResetForm = () => {
    setStudentName("");
    setDateOfBirth("");
    setApplyingForClass("Grade 1");
    setGender("Male");
    setParentNames("");
    setFatherName("");
    setMotherName("");
    setContactNo("");
    setPhoneError("");
    setWhatsappNo("");
    setPreviousSchool("");
    setResidentialAddress("");
    setHeardAboutSchool([]);
    setReasonForChoosing("");
    setHasSibling(false);
    setSiblingName("");
    setSiblingDob("");
    setSiblingClass("LY3 (LKG)");
    setSiblingGender("Female");
    setSiblingPrevSchool("");
    setSiblingAssignedToken(null);
    setAssignedOnlineRef("");
    setSiblingAssignedOnlineRef(null);
    setSubmissionTimestamp({ date: "", time: "" });
    setIsSubmittedSuccess(false);
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#FFF5EB] via-[#FFFBF6] to-[#FFFFFF] text-[#111827] flex flex-col font-sans selection:bg-[#EA580C] selection:text-white">
      
      {/* Clean Professional School Header - Light Orange & White Corporate */}
      <header className="bg-gradient-to-r from-[#FFF5EB] via-[#FFFBF6] to-[#FFFFFF] text-[#111827] px-4 py-3.5 sm:px-6 sm:py-4 shadow-xs sticky top-0 z-40 border-b border-[#FED7AA]">
        <div className="max-w-xl mx-auto flex items-center gap-3.5">
          <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-2xl bg-white p-1 shadow-xs flex items-center justify-center shrink-0 border border-[#FED7AA]">
            <img
              src="/birla_open_minds_logo.png"
              alt="Birla Open Minds International School"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-wide leading-tight text-[#C2410C] truncate">
                BIRLA OPEN MINDS
              </h1>
            </div>
            <p className="text-[11px] sm:text-xs text-[#EA580C] font-extrabold tracking-wider uppercase truncate">
              International School • LB Nagar
            </p>
            <div className="mt-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#FFEDD5] text-[#9A3412] font-black text-[10px] sm:text-[11px] shadow-2xs uppercase tracking-wider border border-[#FDBA74]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#EA580C]"></span>
                Admission Enquiry Form
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 max-w-xl w-full mx-auto p-4 sm:p-6 space-y-6">
        {isSubmittedSuccess ? (
          <div className="relative bg-gradient-to-b from-[#FFFBF6] via-white to-[#FFF5EB] text-slate-800 rounded-3xl shadow-2xl overflow-hidden border border-[#FED7AA] p-5 sm:p-8 space-y-5 animate-in zoom-in-95 duration-200 my-2">
            {/* Top-Left Decorative Ribbon Swag */}
            <div className="absolute top-0 left-0 w-32 sm:w-48 h-24 sm:h-36 pointer-events-none z-0 overflow-hidden rounded-tl-3xl">
              <svg viewBox="0 0 220 180" className="w-full h-full" preserveAspectRatio="none">
                <path d="M 0 0 L 215 0 C 178 26 122 58 74 112 C 40 148 18 172 0 188 Z" fill="#FB923C" />
                <path d="M 0 0 L 195 0 C 160 22 110 50 62 102 C 30 136 12 158 0 172 Z" fill="#EA580C" />
                <path d="M 0 0 L 160 0 C 130 18 90 42 45 88 C 20 114 8 132 0 145 Z" fill="#C2410C" />
              </svg>
            </div>

            {/* Bottom-Right Decorative Ribbon Swag */}
            <div className="absolute bottom-0 right-0 w-28 sm:w-36 h-20 sm:h-26 pointer-events-none z-0 overflow-hidden rounded-br-3xl">
              <svg viewBox="0 0 220 180" className="w-full h-full rotate-180" preserveAspectRatio="none">
                <path d="M 0 0 L 215 0 C 178 26 122 58 74 112 C 40 148 18 172 0 188 Z" fill="#FB923C" />
                <path d="M 0 0 L 195 0 C 160 22 110 50 62 102 C 30 136 12 158 0 172 Z" fill="#EA580C" />
                <path d="M 0 0 L 160 0 C 130 18 90 42 45 88 C 20 114 8 132 0 145 Z" fill="#C2410C" />
              </svg>
            </div>

            <div className="relative z-10 text-center space-y-4 pt-1 sm:pt-2">
              {/* Brand Logo & Header */}
              <div className="flex flex-col items-center">
                <img
                  src="/birla_open_minds_logo.png"
                  alt="Birla Open Minds International School"
                  className="h-20 sm:h-24 w-auto object-contain mx-auto drop-shadow-xs mb-1"
                />
                <h2 className="text-xl sm:text-2xl font-black text-[#C2410C] tracking-wide uppercase">
                  BIRLA OPEN MINDS
                </h2>
                <p className="text-xs sm:text-sm font-black text-[#EA580C] tracking-widest uppercase">
                  INTERNATIONAL SCHOOL
                </p>
                <div className="flex items-center justify-center gap-2 mt-1 w-full max-w-xs">
                  <span className="h-[1.5px] flex-1 bg-[#FDBA74] rounded-full"></span>
                  <span className="text-[#9A3412] font-bold text-xs tracking-wider">LB Nagar Branch</span>
                  <span className="h-[1.5px] flex-1 bg-[#FDBA74] rounded-full"></span>
                </div>
              </div>

              {/* Checkmark with Sunburst Accent Lines */}
              <div className="pt-2 flex flex-col items-center justify-center">
                <div className="flex items-center justify-center gap-3">
                  {/* Left sunburst rays */}
                  <div className="flex gap-1.5 opacity-90 -rotate-12">
                    <span className="w-1.5 h-6 bg-[#FB923C] rounded-full block transform -rotate-12"></span>
                    <span className="w-1.5 h-7 bg-[#EA580C] rounded-full block transform -rotate-6"></span>
                  </div>

                  {/* Center circular badge */}
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-[#EA580C] to-[#C2410C] text-white flex items-center justify-center shadow-lg shadow-orange-950/20 border-2 border-[#FED7AA]">
                    <Check size={34} strokeWidth={3.5} className="text-white" />
                  </div>

                  {/* Right sunburst rays */}
                  <div className="flex gap-1.5 opacity-90 rotate-12">
                    <span className="w-1.5 h-7 bg-[#EA580C] rounded-full block transform rotate-6"></span>
                    <span className="w-1.5 h-6 bg-[#FB923C] rounded-full block transform rotate-12"></span>
                  </div>
                </div>

                {/* Pill Banner */}
                <div className="mt-3">
                  <span className="inline-block bg-gradient-to-r from-[#800020] to-[#C2410C] text-white font-black text-lg sm:text-2xl px-8 sm:px-10 py-1.5 sm:py-2 rounded-full shadow-md tracking-tight">
                    Submission Successful!
                  </span>
                </div>
                <p className="mt-2 text-slate-700 font-bold text-xs sm:text-sm">
                  Your enquiry form has been submitted successfully!
                </p>

                {/* Submission Date & Time Badge */}
                <div className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FFF5EB] border border-[#FDBA74] rounded-full text-slate-800 text-[11px] sm:text-xs font-semibold shadow-xs">
                  <Clock size={13} className="text-[#C2410C] shrink-0" />
                  <span className="text-[#9A3412] font-bold uppercase tracking-wider text-[10px]">Submitted On:</span>
                  <strong className="font-mono text-[#C2410C] font-black">
                    {submissionTimestamp.date || new Date().toLocaleDateString("en-GB").replace(/\//g, "-")} at {submissionTimestamp.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </strong>
                </div>
              </div>

              {/* Conditional Display: Online Enquiry vs Campus Walk-in Token */}
              {enquiryType === "online" ? (
                <div className="bg-emerald-50/95 border-2 border-emerald-500 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3 text-left">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
                      <Globe size={24} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-200/80 px-2.5 py-0.5 rounded-full inline-block mb-1">
                        🌐 Online Enquiry Reference
                      </span>
                      <h4 className="text-base sm:text-lg font-black text-emerald-950 font-mono flex items-center gap-2 flex-wrap">
                        <span className="px-3 py-1 bg-emerald-700 text-white rounded-lg shadow-sm">
                          #{assignedOnlineRef || "ONL-PENDING"}
                        </span>
                        {studentName && <span className="text-sm font-bold text-slate-700">({studentName})</span>}
                        {siblingAssignedOnlineRef && (
                          <span className="px-3 py-1 bg-purple-700 text-white rounded-lg shadow-sm">
                            #{siblingAssignedOnlineRef} ({siblingName})
                          </span>
                        )}
                      </h4>
                    </div>
                  </div>

                  <div className="p-3 bg-white/90 rounded-xl border border-emerald-200 text-xs text-slate-800 space-y-1.5">
                    <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                      <span>📞 What happens next?</span>
                    </p>
                    <p className="text-slate-700 leading-relaxed font-medium">
                      Your admission enquiry has been sent directly to our Admissions Counsellor pool. Our counsellor will call you on <strong className="font-mono text-slate-900">+91 {contactNo}</strong> or send curriculum and fee details via WhatsApp.
                    </p>
                    <p className="text-[11px] text-emerald-800 font-semibold pt-1 border-t border-emerald-100 flex items-center gap-1">
                      <span>ℹ️</span> Our Admissions Team will follow up directly via Phone / WhatsApp regarding fee structure and admission.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Box 1: Waiting Area & Live Token */}
                  <div className="bg-white border-2 border-[#FDBA74] rounded-2xl p-3.5 sm:p-4 shadow-xs flex items-center gap-3 sm:gap-4 text-left">
                    <div className="shrink-0 flex items-center justify-center text-[#C2410C]">
                      <div className="relative p-2 bg-[#FFF5EB] rounded-xl border border-[#FDBA74]">
                        <svg className="w-7 h-7 sm:w-8 sm:h-8 text-[#C2410C]" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 4a2 2 0 100-4 2 2 0 000 4zm1 5h-2c-1.1 0-2 .9-2 2v6h2v5h2v-5h3v-2h-3v-4h2a1 1 0 001-1V9a1 1 0 00-1-1zm6.5 4a3.5 3.5 0 100 7 3.5 3.5 0 000-7zm0 1a2.5 2.5 0 110 5 2.5 2.5 0 010-5zm-.5 1h1v1.5l1 .5-.5.8-1.5-.8V15z"/>
                        </svg>
                      </div>
                    </div>
                    <div className="w-[1.5px] h-12 bg-[#FED7AA] shrink-0"></div>
                    <div className="flex-1 text-slate-800 text-xs sm:text-sm leading-relaxed">
                      {siblingAssignedToken ? (
                        <div>
                          <p className="font-bold text-slate-900">
                            Family Sibling Admission Tokens:{" "}
                            <span className="inline-block bg-[#C2410C] text-white font-extrabold px-2 py-0.5 rounded-md shadow-xs text-xs sm:text-sm mx-0.5">
                              #{assignedToken} ({studentName})
                            </span>{" "}
                            &amp;{" "}
                            <span className="inline-block bg-purple-700 text-white font-extrabold px-2 py-0.5 rounded-md shadow-xs text-xs sm:text-sm mx-0.5">
                              #{siblingAssignedToken} ({siblingName})
                            </span>
                          </p>
                          <p className="text-purple-700 font-semibold text-[11px] sm:text-xs mt-1">
                            Both tokens are linked for one single family counselling meeting.
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p className="font-medium text-slate-900">
                            Your{" "}
                            <span className="inline-block bg-[#C2410C] text-white font-extrabold px-2.5 py-0.5 rounded-md shadow-xs text-xs sm:text-sm mx-0.5">
                              Token #{assignedToken}
                            </span>{" "}
                            {cloudSyncSuccess
                              ? "is live at our Admissions Counsellor's desk."
                              : serverSyncSuccess
                                ? "is registered on the reception server."
                                : "has been generated on your device."}
                          </p>
                          <p className="text-slate-600 text-[11px] sm:text-xs mt-0.5">
                            If you are at school, please relax in our waiting area; you will be called shortly.
                          </p>
                          {!cloudSyncSuccess && (
                            <p className="text-[#9A3412] bg-[#FFEDD5] border border-[#FDBA74] rounded-lg px-2.5 py-1.5 text-[11px] font-bold mt-2">
                              Your token is saved on this device. Please show this Token #{assignedToken} screen at the Admissions Reception Desk.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Box 2: Online / Remote Submission Notice */}
                  <div className="bg-white border-2 border-[#FDBA74] rounded-2xl p-3.5 sm:p-4 shadow-xs flex items-center gap-3 sm:gap-4 text-left">
                    <div className="shrink-0 flex items-center justify-center text-[#C2410C]">
                      <div className="relative p-2 bg-[#FFF5EB] rounded-xl border border-[#FDBA74]">
                        <svg className="w-7 h-7 sm:w-8 sm:h-8 text-[#C2410C]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                          <rect x="3" y="4" width="18" height="12" rx="2" />
                          <path d="M2 20h20" />
                          <circle cx="12" cy="10" r="3" />
                          <path d="M12 7c-1.5 1-2 2-2 3s.5 2 2 3c1.5-1 2-2 2-3s-.5-2-2-3z" />
                        </svg>
                      </div>
                    </div>
                    <div className="w-[1.5px] h-10 bg-[#FED7AA] shrink-0"></div>
                    <div className="flex-1 text-slate-700 text-xs sm:text-sm leading-relaxed">
                      If you have submitted this form online from another location, our Admissions Team will contact you if required.
                    </div>
                  </div>
                </>
              )}

              {/* Candidate Verification Summary Details */}
              <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-3 text-left text-xs space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">
                      {siblingAssignedToken ? "Child 1 Name" : "Student Name"}
                    </span>
                    <span className="font-extrabold text-[#C2410C] text-sm">{studentName}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">Class</span>
                    <span className="font-bold text-slate-800">{applyingForClass}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">Date of Birth</span>
                    <span className="font-semibold text-slate-700">{dateOfBirth || "—"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">Contact Phone</span>
                    <span className="font-mono font-bold text-slate-800">+91 {contactNo}</span>
                  </div>
                </div>

                {siblingAssignedToken && siblingName && (
                  <div className="pt-2 border-t border-[#FED7AA] grid grid-cols-2 gap-2 bg-purple-50/80 -mx-3 -mb-3 p-3 rounded-b-xl border-purple-200">
                    <div>
                      <span className="text-[10px] text-purple-700 uppercase font-bold block">Child 2 (Sibling)</span>
                      <span className="font-extrabold text-purple-900 text-sm">{siblingName}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-purple-700 uppercase font-bold block">Class</span>
                      <span className="font-bold text-purple-800">{siblingClass}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Centered Register Another Student Button */}
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="w-full sm:w-auto px-8 py-3 bg-gradient-to-r from-[#EA580C] via-[#C2410C] to-[#800020] hover:from-[#C2410C] hover:to-[#6b001a] text-white rounded-xl text-xs sm:text-sm font-black shadow-lg shadow-orange-950/15 transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95"
                >
                  <Sparkles size={16} />
                  <span>Register Another Student</span>
                </button>
              </div>

              {/* Corporate Confirmation Screenshot Notice Below Register Another Student */}
              <div className="bg-[#FFF5EB] border border-[#FDBA74] rounded-2xl px-4 py-3 text-center space-y-1 shadow-2xs">
                <div className="inline-flex items-center justify-center gap-1.5 text-[#C2410C] font-black text-xs sm:text-[13px] uppercase tracking-wide">
                  <Camera size={15} className="text-[#EA580C] shrink-0" />
                  <span>Save Your Digital Token Pass — Take a Screenshot</span>
                </div>
                <p className="text-[11px] sm:text-xs text-[#7C2D12] font-semibold leading-relaxed">
                  Please take a screenshot of this confirmation screen for swift verification at the Admissions Reception Desk.
                </p>
              </div>

              {/* Bottom Tagline with Orange Separators */}
              <div className="flex items-center justify-center gap-2 pt-1 pb-1 w-full">
                <span className="h-[1.5px] flex-1 max-w-[60px] sm:max-w-[100px] bg-[#FDBA74] rounded-full"></span>
                <span className="text-[#C2410C] italic font-black text-xs sm:text-sm tracking-wide">
                  Thank you for choosing Birla Open Minds!
                </span>
                <span className="h-[1.5px] flex-1 max-w-[60px] sm:max-w-[100px] bg-[#FDBA74] rounded-full"></span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-[#FED7AA] rounded-3xl p-5 sm:p-7 shadow-xl space-y-6">
            
            {/* Friendly Greeting Banner - Light Orange & Bold Black */}
            <div className="p-4 bg-gradient-to-r from-[#FFF5EB] via-[#FFF7ED] to-[#FFFFFF] border border-[#FED7AA] border-l-4 border-l-[#EA580C] rounded-2xl text-xs flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FFEDD5] border border-[#FDBA74] flex items-center justify-center shrink-0 text-[#C2410C]">
                <HeartHandshake size={20} />
              </div>
              <div className="space-y-1">
                <p className="font-black text-sm text-[#111827]">
                  Welcome Parents!
                </p>
                <p className="text-[#374151] leading-relaxed font-semibold">
                  Please fill in your basic details below. Your response will automatically appear on our Admissions Counsellor's desk in real time.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              
              {/* Enquiry Mode Selector: Campus Walk-in vs Online Enquiry */}
              <div className="bg-[#FFFBF6] border border-[#FED7AA] rounded-2xl p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase tracking-wider text-[#111827] flex items-center gap-1.5">
                    <span>Admission Enquiry Mode</span>
                    <span className="text-[#EA580C] font-black">*</span>
                  </label>
                  <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-extrabold uppercase tracking-wider ${
                    enquiryType === "walkin" 
                      ? "bg-[#FFEDD5] text-[#C2410C] border border-[#FDBA74]" 
                      : "bg-[#ECFDF5] text-[#0F6E6A] border border-[#A7F3D0]"
                  }`}>
                    {enquiryType === "walkin" ? "Campus Visit" : "Online Lead"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Option 1: Campus Walk-in */}
                  <button
                    type="button"
                    onClick={() => setEnquiryType("walkin")}
                    className={`p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 text-left cursor-pointer ${
                      enquiryType === "walkin"
                        ? "bg-gradient-to-br from-[#FFF5EB] via-[#FFFBF6] to-[#FFFFFF] border-[#EA580C] text-[#111827] shadow-sm ring-2 ring-[#EA580C]/15"
                        : "bg-white border-[#E5E7EB] text-[#374151] hover:border-[#FDBA74]"
                    }`}
                  >
                    <div className={`p-2.5 rounded-xl shrink-0 mt-0.5 ${
                      enquiryType === "walkin" ? "bg-[#EA580C] text-white shadow-xs" : "bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA]"
                    }`}>
                      <Building2 size={19} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black text-[#111827]">Campus Walk-in</span>
                        {enquiryType === "walkin" && (
                          <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C] ring-4 ring-[#FFEDD5]"></span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#374151] font-medium mt-1 leading-snug">
                        Currently visiting the school campus reception lounge
                      </p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFEDD5] text-[#9A3412] text-[10px] font-bold border border-[#FDBA74]">
                          <span>🏛️</span>
                          <span>In-Person Lounge Token</span>
                        </span>
                      </div>
                    </div>
                  </button>

                  {/* Option 2: Online Enquiry */}
                  <button
                    type="button"
                    onClick={() => setEnquiryType("online")}
                    className={`p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 text-left cursor-pointer ${
                      enquiryType === "online"
                        ? "bg-gradient-to-br from-[#ECFDF5] via-[#F4FBF8] to-[#FFFFFF] border-[#0F6E6A] text-[#111827] shadow-sm ring-2 ring-[#0F6E6A]/15"
                        : "bg-white border-[#E5E7EB] text-[#374151] hover:border-[#A7F3D0]"
                    }`}
                  >
                    <div className={`p-2.5 rounded-xl shrink-0 mt-0.5 ${
                      enquiryType === "online" ? "bg-[#0F6E6A] text-white shadow-xs" : "bg-[#F3F4F6] text-[#4B5563]"
                    }`}>
                      <Globe size={19} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black text-[#111827]">Online Enquiry</span>
                        {enquiryType === "online" && (
                          <span className="w-2.5 h-2.5 rounded-full bg-[#0F6E6A] ring-4 ring-[#D1FAE5]"></span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#374151] font-medium mt-1 leading-snug">
                        Applying remotely via Website, QR code, or Social Media
                      </p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECFDF5] text-[#0F6E6A] text-[10px] font-bold border border-[#A7F3D0]">
                          <span>📱</span>
                          <span>Telephonic &amp; WhatsApp Follow-up</span>
                        </span>
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Student Name */}
              <div className="space-y-1.5">
                <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                  Student's Full Name <span className="text-[#EA580C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Master Sravan Kumar / Baby Ananya"
                  className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold placeholder:text-[#9CA3AF] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all"
                />
              </div>

              {/* 1. Student Date of Birth (DOB) - Click box opens date picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                    Student Date of Birth (DOB) <span className="text-[#EA580C]">*</span>
                  </label>
                  <span className="text-[10px] text-[#C2410C] font-extrabold uppercase tracking-wider">
                    Birth Date
                  </span>
                </div>
                <input
                  type="date"
                  required
                  value={dateOfBirth}
                  max={new Date().toISOString().split("T")[0]}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.();
                    } catch {}
                  }}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all [color-scheme:light] cursor-pointer"
                />
              </div>

              {/* Class Applying */}
              <div className="space-y-1.5">
                <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                  Applying for Class <span className="text-[#EA580C]">*</span>
                </label>
                <select
                  value={applyingForClass}
                  onChange={(e) => setApplyingForClass(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all cursor-pointer"
                >
                  {CLASS_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              {/* Gender for Child 1 */}
              <div className="space-y-1.5">
                <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                  Student Gender
                </label>
                <div className="flex items-center gap-6">
                  <label className="flex items-center gap-2 cursor-pointer text-xs sm:text-[13px] font-bold text-[#111827]">
                    <input
                      type="radio"
                      name="gender"
                      value="Male"
                      checked={gender === "Male"}
                      onChange={() => setGender("Male")}
                      className="accent-[#EA580C] focus:ring-[#EA580C]"
                    />
                    <span>Boy (Male)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-xs sm:text-[13px] font-bold text-[#111827]">
                    <input
                      type="radio"
                      name="gender"
                      value="Female"
                      checked={gender === "Female"}
                      onChange={() => setGender("Female")}
                      className="accent-[#EA580C] focus:ring-[#EA580C]"
                    />
                    <span>Girl (Female)</span>
                  </label>
                </div>
              </div>

              {/* SIBLING (2ND CHILD) OPTIONAL SECTION */}
              <div className="p-3.5 sm:p-4 bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs sm:text-[13px] font-black text-[#111827]">
                    Add Siblings
                  </span>
                  <button
                    type="button"
                    onClick={() => setHasSibling(!hasSibling)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      hasSibling
                        ? "bg-[#EA580C] text-white shadow-xs"
                        : "bg-white text-[#C2410C] border border-[#FDBA74] hover:bg-[#FFEDD5]"
                    }`}
                  >
                    {hasSibling ? "✓ Sibling Added" : "+ Add Siblings"}
                  </button>
                </div>

                {hasSibling && (
                  <div className="pt-3 border-t border-[#FED7AA] space-y-3 animate-in fade-in duration-200">
                    <div className="space-y-1">
                      <label className="block text-xs font-black text-[#111827]">
                        Sibling (2nd Child) Full Name <span className="text-[#EA580C]">*</span>
                      </label>
                      <input
                        type="text"
                        value={siblingName}
                        onChange={(e) => setSiblingName(e.target.value)}
                        placeholder="e.g. Baby Ananya / Master Rahul"
                        className="w-full px-3.5 py-2.5 bg-white border border-[#FED7AA] rounded-xl text-xs text-[#111827] font-bold placeholder:text-[#9CA3AF] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="block text-xs font-black text-[#111827]">
                          Sibling Class <span className="text-[#EA580C]">*</span>
                        </label>
                        <select
                          value={siblingClass}
                          onChange={(e) => setSiblingClass(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-[#FED7AA] rounded-xl text-xs text-[#111827] font-bold focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 cursor-pointer"
                        >
                          {CLASS_OPTIONS.map((c) => (
                            <option key={`sib-${c}`} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-black text-[#111827]">
                          Sibling Date of Birth
                        </label>
                        <input
                          type="date"
                          value={siblingDob}
                          max={new Date().toISOString().split("T")[0]}
                          onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch {} }}
                          onChange={(e) => setSiblingDob(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-[#FED7AA] rounded-xl text-xs text-[#111827] font-bold focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 [color-scheme:light] cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-4 pt-1">
                      <span className="text-xs font-black text-[#111827]">Sibling Gender:</span>
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-[#111827]">
                        <input
                          type="radio"
                          name="siblingGender"
                          value="Male"
                          checked={siblingGender === "Male"}
                          onChange={() => setSiblingGender("Male")}
                          className="accent-[#EA580C] focus:ring-[#EA580C]"
                        />
                        <span>Boy</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold text-[#111827]">
                        <input
                          type="radio"
                          name="siblingGender"
                          value="Female"
                          checked={siblingGender === "Female"}
                          onChange={() => setSiblingGender("Female")}
                          className="accent-[#EA580C] focus:ring-[#EA580C]"
                        />
                        <span>Girl</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Contact Number - Strictly 10 Digits */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                    Contact Number <span className="text-[#EA580C]">*</span>
                  </label>
                  <span className={`text-[10px] font-extrabold ${contactNo.length === 10 ? 'text-[#0F6E6A]' : 'text-[#C2410C]'}`}>
                    {contactNo.length === 10 ? '✓ Valid 10 Digits' : `${contactNo.length}/10 digits`}
                  </span>
                </div>
                <div className="relative">
                  <div className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-[#111827] font-extrabold text-xs pointer-events-none">
                    <span>🇮🇳 +91</span>
                    <span className="text-[#D1D5DB]">|</span>
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    maxLength={10}
                    required
                    value={contactNo}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full pl-20 pr-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-mono font-bold tracking-wider placeholder:text-[#9CA3AF] placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all"
                  />
                </div>
                {phoneError && (
                  <p className="text-[11px] font-bold text-[#BE123C] animate-in fade-in">
                    {phoneError}
                  </p>
                )}
              </div>

              {/* Father's & Mother's Names - 2 Columns Side-by-Side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                    Father's Full Name <span className="text-[#EA580C]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={fatherName}
                    onChange={(e) => {
                      setFatherName(e.target.value);
                      setParentNames(`${e.target.value} / ${motherName}`);
                    }}
                    placeholder="e.g. Ramesh Kumar"
                    className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold placeholder:text-[#9CA3AF] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                    Mother's Full Name <span className="text-[#EA580C]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={motherName}
                    onChange={(e) => {
                      setMotherName(e.target.value);
                      setParentNames(`${fatherName} / ${e.target.value}`);
                    }}
                    placeholder="e.g. Sunita Devi"
                    className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold placeholder:text-[#9CA3AF] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all"
                  />
                </div>
              </div>

              {/* Previous School */}
              <div className="space-y-1.5">
                <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                  Previous School <span className="text-[#EA580C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={previousSchool}
                  onChange={(e) => setPreviousSchool(e.target.value)}
                  placeholder="e.g. DPS School / St. Joseph High School"
                  className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold placeholder:text-[#9CA3AF] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all"
                />
              </div>

              {/* Residential Address */}
              <div className="space-y-1.5">
                <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                  Residential Address (Area / Locality) <span className="text-[#EA580C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={residentialAddress}
                  onChange={(e) => setResidentialAddress(e.target.value)}
                  placeholder="e.g. Plot 45, Green Hills Colony, LB Nagar"
                  className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold placeholder:text-[#9CA3AF] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all"
                />
              </div>

              {/* How Heard About Birla Open Minds - Select Dropdown Picker (Starts Empty) */}
              <div className="space-y-1.5 pt-1">
                <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                  How did you hear about Birla Open Minds? <span className="text-[#EA580C]">*</span>
                </label>
                <select
                  required
                  value={heardAboutSchool[0] || ""}
                  onChange={(e) => setHeardAboutSchool(e.target.value ? [e.target.value] : [])}
                  className={`w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all cursor-pointer ${
                    heardAboutSchool[0] ? "text-[#111827] font-bold" : "text-[#6B7280] font-semibold"
                  }`}
                >
                  <option value="" disabled>-- Click to select an option --</option>
                  {SOURCES.map((src) => (
                    <option key={src} value={src} className="text-[#111827] font-bold">{src}</option>
                  ))}
                </select>
              </div>

              {/* Submit Button */}
              <div className="pt-4 border-t border-[#FED7AA]">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-2xl text-sm font-black shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 active:scale-95"
                >
                  <span>{isSubmitting ? "Submitting..." : "Submit Enquiry Registration"}</span>
                  <ArrowRight size={18} />
                </button>
              </div>

            </form>
          </div>
        )}
      </main>

      {/* Ultra-Clean Footer */}
      <footer className="p-4 text-center text-[11px] text-[#4B5563] font-semibold bg-[#FFFBF6] border-t border-[#FED7AA]">
        Birla Open Minds International School • Reception Desk
      </footer>
    </div>
  );
}
