import React, { useState, useEffect } from "react";
import { 
  QrCode, 
  Smartphone, 
  User, 
  GraduationCap, 
  Phone, 
  Building2, 
  CheckCircle2, 
  Printer, 
  Sparkles,
  School,
  ArrowRight,
  HeartHandshake,
  Copy,
  Check,
  Globe,
  ExternalLink,
  ArrowLeft,
  Calendar,
  Clock,
  Camera
} from "lucide-react";
import { ParentSelfEntry } from "../types";
import { isFirebaseConfigured, saveDocument, getNextDailyTokenNo, syncDailyTokenFloorToFirestore } from "../utils/firebase";
import ParentFormMobileOnly from "./ParentFormMobileOnly";

interface ParentKioskViewProps {
  isStandalone?: boolean;
  onClose?: () => void;
  onSubmitSuccess?: (entry: ParentSelfEntry) => void;
  onNavigateToLogin?: () => void;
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

interface ParentKioskViewProps {
  isStandalone?: boolean;
  onClose?: () => void;
  onSubmitSuccess?: (entry: ParentSelfEntry) => void;
  onNavigateToLogin?: () => void;
  defaultMode?: "register" | "print_qr";
}

// Fallback guaranteed public Shared App URL for mobile phone scanners (never aistudio.google.com)
const SHARED_PUBLIC_APP_URL = "https://ais-pre-hdxvdxvb3o37jyrarxjlig-623128014596.asia-southeast1.run.app";

export default function ParentKioskView({
  isStandalone = true,
  onClose,
  onSubmitSuccess,
  onNavigateToLogin,
  defaultMode = "register"
}: ParentKioskViewProps) {
  const [activeTab, setActiveTab] = useState<"register" | "print_qr">(defaultMode);
  const [showMobileTestPreview, setShowMobileTestPreview] = useState(false);
  const [isSubmittedSuccess, setIsSubmittedSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cloudSyncSuccess, setCloudSyncSuccess] = useState(true);
  const [serverSyncSuccess, setServerSyncSuccess] = useState(true);
  const [assignedToken, setAssignedToken] = useState<number>(1);
  const [submissionTimestamp, setSubmissionTimestamp] = useState<{ date: string; time: string }>({
    date: "",
    time: ""
  });
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [liveServerUrl, setLiveServerUrl] = useState<string>("");

  // Real-time server URL sync on mount
  useEffect(() => {
    fetch("/api/app-url")
      .then(r => r.json())
      .then(d => {
        if (d?.appUrl) {
          const raw = String(d.appUrl).trim();
          if (!raw.includes("localhost") && !raw.includes("127.0.0.1") && !raw.includes("aistudio.google.com") && !raw.includes("google.com")) {
            const clean = raw.replace("-dev-", "-pre-");
            setLiveServerUrl(clean);
          }
        }
      })
      .catch(() => {});
  }, []);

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

  // Custom QR Code Target URL
  const [customQrDomain, setCustomQrDomain] = useState("");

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

  // Compute best public URL for QR scanning (Guaranteed public accessible on mobile phones)
  const computeQrUrl = () => {
    if (customQrDomain.trim()) {
      const clean = customQrDomain.trim().replace(/\/$/, "");
      return clean.includes("?") ? `${clean}&mode=parent_kiosk` : `${clean}?mode=parent_kiosk`;
    }

    if (liveServerUrl) {
      return `${liveServerUrl}?mode=parent_kiosk`;
    }

    if (typeof window !== "undefined") {
      const origin = window.location.origin || "";
      // NEVER allow aistudio.google.com, google.com or localhost into QR codes
      const isInternalDevHost = 
        origin.includes("aistudio.google.com") || 
        origin.includes("google.com") ||
        origin.includes("localhost") || 
        origin.includes("127.0.0.1") ||
        origin.includes("0.0.0.0") ||
        origin.includes("webcontainer") ||
        !origin.startsWith("http");

      if (!isInternalDevHost && origin.includes(".run.app")) {
        return `${origin.replace("-dev-", "-pre-")}?mode=parent_kiosk`;
      } else if (!isInternalDevHost && origin.length > 5 && !origin.includes("google")) {
        return `${origin}?mode=parent_kiosk`;
      }
    }

    return `${SHARED_PUBLIC_APP_URL}?mode=parent_kiosk`;
  };

  const targetQrUrl = computeQrUrl();
  const qrImageApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=350x350&data=${encodeURIComponent(targetQrUrl)}&color=0f172a&bgcolor=ffffff`;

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

    const combinedParentInput = (parentNames || `${fatherName} / ${motherName}`).trim();
    if (!combinedParentInput) {
      alert("Please enter the Father's / Mother's full name.");
      return;
    }

    let finalFather = fatherName.trim();
    let finalMother = motherName.trim();
    if (parentNames.trim()) {
      if (parentNames.includes("/")) {
        const parts = parentNames.split("/");
        finalFather = parts[0].trim();
        finalMother = parts.slice(1).join("/").trim();
      } else {
        finalFather = parentNames.trim();
        finalMother = "";
      }
    }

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

    // Calculate daily token S.No (1, 2, 3...) resetting daily each morning across all devices/networks
    let dailyTokenNo1 = 1;
    try {
      dailyTokenNo1 = await getNextDailyTokenNo(dmy, dateKey);
    } catch {
      dailyTokenNo1 = 1;
    }

    let finalEntry1: ParentSelfEntry = {
      id: id1,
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
      reasonForChoosing: reasonForChoosing.trim(),
      submittedAt: now.toISOString(),
      formattedDate: `${dmy} ${timeStr}`,
      status: "pending",
      dailyTokenNo: dailyTokenNo1,
      entryDate: dmy,
      dateKey,
      hasSibling: hasSibling && Boolean(siblingName.trim()),
      siblingDetails: hasSibling && siblingName.trim() ? {
        studentName: siblingName.trim(),
        dateOfBirth: siblingDob.trim() || dateOfBirth.trim(),
        applyingForClass: siblingClass,
        previousSchool: siblingPrevSchool.trim() || previousSchool.trim(),
        gender: siblingGender
      } : undefined
    };

    // 1. Direct real-time Firebase Firestore save (multi-retry + offline queue) + bounded server API sync in parallel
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
          const ok = await saveDocument("parent_self_entries", id1, finalEntry1);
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
        const serverRes = await Promise.race([
          fetch("/api/parent-self-entry", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(finalEntry1)
          }),
          new Promise<null>((r) => setTimeout(() => r(null), 2500))
        ]);
        if (serverRes && "ok" in serverRes && serverRes.ok) {
          const ct = serverRes.headers.get("content-type") || "";
          if (ct.includes("application/json")) {
            const resData = await serverRes.json();
            if (resData && resData.success) {
              srvOk = true;
              if (resData.entry && resData.entry.dailyTokenNo && Number(resData.entry.dailyTokenNo) > Number(finalEntry1.dailyTokenNo || 0)) {
                finalEntry1.dailyTokenNo = resData.entry.dailyTokenNo;
                dailyTokenNo1 = resData.entry.dailyTokenNo;
                syncDailyTokenFloorToFirestore(dmy, dateKey, Number(finalEntry1.dailyTokenNo)).catch(() => {});
                if (isFirebaseConfigured()) {
                  const updatedOk = await saveDocument("parent_self_entries", id1, finalEntry1).catch(() => false);
                  if (!updatedOk) enqueuePendingCloudRetry(finalEntry1);
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn("Server parent-self-entry post warning:", err);
      }
    };

    const [fsOk] = await Promise.all([saveToCloud(), syncToServer()]);
    setServerSyncSuccess(srvOk);
    setCloudSyncSuccess(!isFirebaseConfigured() || fsOk);

    setAssignedToken(dailyTokenNo1);
    setSiblingAssignedToken(hasSibling && siblingName.trim() ? dailyTokenNo1 : null);

    setSubmissionTimestamp({
      date: dmy,
      time: timeStr
    });

    // 3. Save locally in BOTH keys for instantaneous offline reactivity across portals
    try {
      const existingRaw = localStorage.getItem("sgs_parent_self_entries") || localStorage.getItem("parent_self_entries");
      const existing: ParentSelfEntry[] = existingRaw ? JSON.parse(existingRaw) : [];
      let updated = [finalEntry1, ...existing.filter(e => e.id !== id1)];
      localStorage.removeItem("parent_self_entries");
      localStorage.setItem("sgs_parent_self_entries", JSON.stringify(updated));

      // Dispatch event & broadcast to notify open Counsellor tabs
      window.dispatchEvent(new CustomEvent("parent_self_entry_added", { detail: finalEntry1 }));
      if (typeof BroadcastChannel !== "undefined") {
        const bc = new BroadcastChannel("bomis_parent_queue_channel");
        bc.postMessage({ type: "parent_self_entry_added", entry: finalEntry1 });
        bc.close();
      }
    } catch (err) {
      console.warn("Local storage parent entry save warning:", err);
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
    setSubmissionTimestamp({ date: "", time: "" });
    setIsSubmittedSuccess(false);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(targetQrUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handlePrintPoster = () => {
    const posterHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>BIRLA OPEN MINDS - Reception QR Standee Poster</title>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>
          @page {
            size: A4 portrait;
            margin: 12mm;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            margin: 0;
            padding: 24px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background: #ffffff;
            color: #0f172a;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 95vh;
          }
          .poster-container {
            width: 100%;
            max-width: 480px;
            background: #ffffff;
            border: 6px solid #ea580c;
            border-radius: 32px;
            padding: 40px 32px;
            text-align: center;
            box-shadow: 0 10px 30px rgba(0,0,0,0.06);
            margin: 0 auto;
          }
          .welcome-badge {
            display: inline-block;
            background: #ffedd5;
            color: #c2410c;
            padding: 6px 20px;
            border-radius: 999px;
            font-size: 13px;
            font-weight: 900;
            letter-spacing: 2px;
            text-transform: uppercase;
            margin-bottom: 14px;
            border: 1px solid #fed7aa;
          }
          .school-name {
            font-size: 30px;
            font-weight: 900;
            color: #0f172a;
            margin: 0;
            letter-spacing: -0.5px;
            text-transform: uppercase;
          }
          .school-tagline {
            font-size: 14px;
            font-weight: 800;
            color: #ea580c;
            text-transform: uppercase;
            letter-spacing: 3px;
            margin: 4px 0 24px 0;
          }
          .qr-box {
            display: inline-block;
            padding: 18px;
            background: #f8fafc;
            border: 3px dashed #fdba74;
            border-radius: 24px;
            margin-bottom: 24px;
          }
          .qr-img {
            width: 290px;
            height: 290px;
            display: block;
            margin: 0 auto;
            border-radius: 14px;
          }
          .action-header {
            font-size: 19px;
            font-weight: 900;
            color: #0f172a;
            margin: 0 0 8px 0;
          }
          .action-desc {
            font-size: 13px;
            color: #475569;
            font-weight: 600;
            line-height: 1.5;
            max-width: 380px;
            margin: 0 auto 24px auto;
          }
          .footer-note {
            display: flex;
            justify-content: space-between;
            padding-top: 16px;
            border-top: 2px solid #f1f5f9;
            font-size: 11px;
            color: #94a3b8;
            font-family: monospace;
            font-weight: bold;
          }
        </style>
      </head>
      <body>
        <div class="poster-container">
          <div class="welcome-badge">Welcome Parents!</div>
          <h1 class="school-name">BIRLA OPEN MINDS</h1>
          <div class="school-tagline">International School</div>

          <div class="qr-box">
            <img class="qr-img" id="qr-poster-img" src="${qrImageApiUrl}" alt="Scan QR Code to Register" />
          </div>

          <h2 class="action-header">📱 Scan QR Code on Phone to Register</h2>
          <p class="action-desc">
            Open your mobile camera to scan this QR code and fill in your student's admission enquiry details. 
            Your response goes directly to our Counsellor's Desk in real time!
          </p>

          <div class="footer-note">
            <span>Admissions Front Desk</span>
            <span>Birla Open Minds Reception Standee</span>
          </div>
        </div>
        <script>
          const img = document.getElementById('qr-poster-img');
          const doPrint = function() {
            window.focus();
            window.print();
          };
          if (img.complete) {
            setTimeout(doPrint, 350);
          } else {
            img.onload = function() {
              setTimeout(doPrint, 350);
            };
            img.onerror = doPrint;
          }
        </script>
      </body>
      </html>
    `;

    try {
      const printWindow = window.open("", "_blank", "width=850,height=950");
      if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(posterHtml);
        printWindow.document.close();
        return;
      }
    } catch {}

    // Fallback if popup blocked: use hidden iframe
    try {
      let iframe = document.getElementById("qr-standee-print-frame") as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = "qr-standee-print-frame";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "none";
        document.body.appendChild(iframe);
      }
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(posterHtml);
        doc.close();
      }
    } catch {
      window.print();
    }
  };

  if (showMobileTestPreview) {
    return (
      <div className="min-h-screen w-full bg-[#FFFBF6] flex flex-col">
        <div className="bg-[#FFF5EB] border-b border-[#FED7AA] px-4 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-50 shrink-0">
          <button
            type="button"
            onClick={() => setShowMobileTestPreview(false)}
            className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FFEDD5] text-[#C2410C] text-xs font-black border border-[#FDBA74] shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <ArrowLeft size={14} />
            <span>Back to Reception QR Poster</span>
          </button>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-extrabold text-[#9A3412] uppercase tracking-wider hidden sm:inline">
              Live Local Mobile Form Preview
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-white hover:bg-[#FFE4E6] text-[#4B5563] hover:text-[#BE123C] border border-[#FED7AA] flex items-center justify-center transition-all cursor-pointer text-xs"
              >
                ✕
              </button>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          <ParentFormMobileOnly onSubmitSuccess={onSubmitSuccess} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#FFF5EB] via-[#FFFBF6] to-[#FFFFFF] text-[#111827] flex flex-col font-sans selection:bg-[#EA580C] selection:text-white">
      {/* Top Header - Light Orange & White Corporate */}
      <header className="bg-gradient-to-r from-[#FFF5EB] via-[#FFFBF6] to-[#FFFFFF] text-[#111827] p-4 sm:p-5 shadow-xs shrink-0 sticky top-0 z-40 border-b border-[#FED7AA]">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-16 h-16 rounded-2xl bg-white p-1 shadow-xs flex items-center justify-center shrink-0 border border-[#FED7AA]">
              <img
                src="/birla_open_minds_logo.png"
                alt="Birla Open Minds International School"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div>
                <h1 className="text-base sm:text-lg font-black tracking-tight leading-tight text-[#C2410C]">
                  BIRLA OPEN MINDS
                </h1>
              </div>
              <p className="text-[10px] text-[#EA580C] font-extrabold tracking-widest uppercase">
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

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === "register" ? "print_qr" : "register")}
              className="px-3 py-1.5 rounded-xl bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] text-xs font-bold transition-all border border-[#FDBA74] shadow-2xs flex items-center gap-1.5 cursor-pointer"
            >
              {activeTab === "register" ? (
                <>
                  <Printer size={14} className="text-[#C2410C]" />
                  <span className="hidden sm:inline">Reception QR Poster</span>
                </>
              ) : (
                <>
                  <Smartphone size={14} className="text-[#C2410C]" />
                  <span>Parent Form</span>
                </>
              )}
            </button>

            {onNavigateToLogin && (
              <button
                type="button"
                onClick={onNavigateToLogin}
                className="px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                title="Staff Login Desk"
              >
                <span>Staff Desk</span>
                <ExternalLink size={12} />
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-[#FFF7ED] hover:bg-[#FFE4E6] text-[#4B5563] hover:text-[#BE123C] border border-[#FED7AA] flex items-center justify-center transition-all cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-3xl w-full mx-auto p-4 sm:p-6 space-y-6 overflow-y-auto">
        {activeTab === "register" ? (
          isSubmittedSuccess ? (
            <div className="relative bg-gradient-to-b from-[#FFFBF6] via-white to-[#FFF5EB] text-slate-800 rounded-3xl shadow-2xl overflow-hidden border border-[#FED7AA] p-5 sm:p-8 space-y-5 animate-in zoom-in-95 duration-200 my-2 max-w-xl mx-auto">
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
                              : "has been generated on this device."}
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
            <div className="bg-white border border-[#FED7AA] rounded-3xl p-5 sm:p-8 shadow-xl space-y-6">
              <div className="p-4 bg-gradient-to-r from-[#FFF5EB] via-[#FFF7ED] to-[#FFFFFF] border border-[#FED7AA] border-l-4 border-l-[#EA580C] rounded-2xl text-xs flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#FFEDD5] border border-[#FDBA74] flex items-center justify-center shrink-0 text-[#C2410C]">
                  <HeartHandshake size={20} />
                </div>
                <div className="space-y-1">
                  <p className="font-black text-sm text-[#111827]">
                    Welcome Parents! Self-Service Registration
                  </p>
                  <p className="text-[#374151] leading-relaxed font-semibold">
                    Please fill in your basic details below. Your response will instantly alert our Admissions Counsellors in real-time.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Student Name */}
                  <div className="sm:col-span-2 space-y-1.5">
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
                  <div className="sm:col-span-2 space-y-1.5">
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
                    <div className="flex items-center gap-6 pt-2">
                      <label className="flex items-center gap-2 cursor-pointer text-xs sm:text-[13px] font-bold text-[#111827]">
                        <input
                          type="radio"
                          name="kioskGender"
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
                          name="kioskGender"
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
                  <div className="sm:col-span-2 p-3.5 sm:p-4 bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl space-y-3">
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

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                                <option key={`kiosk-sib-${c}`} value={c}>{c}</option>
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
                              name="kioskSiblingGender"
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
                              name="kioskSiblingGender"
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

                  {/* 2. Parent Contact - Strictly 10 Digits */}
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

                  {/* Combined Father / Mother Name */}
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs sm:text-[13px] font-black text-[#111827] tracking-wide">
                      Father's / Mother's Name <span className="text-[#EA580C]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={parentNames || (fatherName && motherName ? `${fatherName} / ${motherName}` : fatherName || motherName)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setParentNames(val);
                        if (val.includes("/")) {
                          const parts = val.split("/");
                          setFatherName(parts[0].trim());
                          setMotherName(parts.slice(1).join("/").trim());
                        } else {
                          setFatherName(val.trim());
                          setMotherName("");
                        }
                      }}
                      placeholder="e.g. Ramesh Kumar / Sunita Devi"
                      className="w-full px-4 py-3 bg-white border border-[#D1D5DB] hover:border-[#FDBA74] rounded-xl text-sm text-[#111827] font-bold placeholder:text-[#9CA3AF] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-all"
                    />
                  </div>

                  {/* Previous School */}
                  <div className="sm:col-span-2 space-y-1.5">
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
                  <div className="sm:col-span-2 space-y-1.5">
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
                  <div className="sm:col-span-2 space-y-1.5 pt-1">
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
                </div>

                <div className="pt-4 border-t border-[#FED7AA] flex items-center justify-between gap-3">
                  <span className="text-[11px] text-[#4B5563] font-semibold hidden sm:inline">
                    🔒 Direct submission to Admissions Counter
                  </span>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full sm:w-auto px-8 py-3.5 bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-2xl text-sm font-black shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 active:scale-95"
                  >
                    <span>{isSubmitting ? "Submitting..." : "Submit Enquiry Registration"}</span>
                    <ArrowRight size={18} />
                  </button>
                </div>
              </form>
            </div>
          )
        ) : (
          /* RECEPTION POSTER PRINT VIEW */
          <div className="space-y-6">
            <div className="bg-white border border-[#FED7AA] p-5 rounded-3xl shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-[#111827] flex items-center gap-2">
                    <QrCode size={20} className="text-[#EA580C]" />
                    <span>Reception Desk Standee / Poster QR Generator</span>
                  </h3>
                  <p className="text-xs text-[#4B5563] font-medium mt-0.5">
                    Print this poster to place at front office desk or reception waiting area.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowMobileTestPreview(true)}
                    className="px-3.5 py-2 bg-[#0F6E6A] hover:bg-[#0D5D5A] text-white rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                    title="Test the live local mobile parent enquiry form right here"
                  >
                    <Smartphone size={14} />
                    <span>Test Form</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="px-4 py-2 bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#9A3412] rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-[#FDBA74]"
                  >
                    {copiedUrl ? <Check size={14} className="text-[#0F6E6A]" /> : <Copy size={14} />}
                    <span>{copiedUrl ? "Copied!" : "Copy URL"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintPoster}
                    className="px-5 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                    title="Generate and print full-size A4 reception standee poster"
                  >
                    <Printer size={16} />
                    <span>Print A4 Poster</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Printable Poster Container */}
            <div id="printable-reception-qr-poster" className="bg-white text-slate-900 p-8 sm:p-10 rounded-3xl border-4 border-orange-500 shadow-2xl max-w-md mx-auto text-center space-y-6">
              <div className="space-y-1">
                <div className="inline-block px-3 py-1 bg-orange-100 text-orange-900 rounded-full text-[10px] font-black uppercase tracking-widest">
                  Welcome Parents!
                </div>
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                  BIRLA OPEN MINDS
                </h2>
                <p className="text-xs font-extrabold text-orange-600 uppercase tracking-widest">
                  International School
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border-2 border-dashed border-orange-300 inline-block shadow-inner">
                <img
                  src={qrImageApiUrl}
                  alt="Scan QR Code to Register Admission Enquiry"
                  className="w-60 h-60 mx-auto rounded-xl shadow-md"
                />
              </div>

              <div className="space-y-2">
                <h3 className="text-base font-black text-slate-900 flex items-center justify-center gap-1.5">
                  <Smartphone size={18} className="text-orange-600" />
                  <span>Scan QR Code on Phone to Register</span>
                </h3>
                <p className="text-xs text-slate-600 font-semibold max-w-xs mx-auto leading-relaxed">
                  Open your mobile camera to fill in your student's details. Your response goes directly to our Counsellor's Desk in real time!
                </p>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                <span>Admissions Desk</span>
                <span>Birla Open Minds Kiosk</span>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="p-4 text-center text-xs text-[#4B5563] font-semibold bg-[#FFFBF6] border-t border-[#FED7AA] shrink-0">
        Birla Open Minds International School • Parent Self-Service Kiosk v2.4.0
      </footer>
    </div>
  );
}
