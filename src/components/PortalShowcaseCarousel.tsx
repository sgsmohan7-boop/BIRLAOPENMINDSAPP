import React, { useState, useEffect } from "react";
import {
  FileText,
  Mic,
  Target,
  PhoneCall,
  MessageSquare,
  BarChart3,
  ShieldCheck,
  Building2,
  ClipboardCheck,
  Users,
  CheckCircle2,
  ArrowRight,
  CalendarClock,
  FileSpreadsheet,
  AudioLines,
  QrCode,
  Smartphone
} from "lucide-react";

interface PortalShowcaseCarouselProps {
  mode: "counsellor" | "management";
}

export default function PortalShowcaseCarousel({ mode }: PortalShowcaseCarouselProps) {
  const isCounsellor = mode === "counsellor";
  const slideCount = isCounsellor ? 4 : 3;

  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [qrAnimStep, setQrAnimStep] = useState<number>(0);
  const [scanLaserDown, setScanLaserDown] = useState<boolean>(true);

  useEffect(() => {
    setActiveSlide(0);
    setQrAnimStep(0);
  }, [mode]);

  useEffect(() => {
    if (isPaused) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const duration = isCounsellor && activeSlide === 0 ? 9200 : 5500;
    const timer = window.setTimeout(() => {
      setActiveSlide((prev) => (prev + 1) % slideCount);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [isPaused, mode, activeSlide, slideCount]);

  useEffect(() => {
    if (!isCounsellor || activeSlide !== 0) return;
    setQrAnimStep(0);
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const stepTimer = window.setInterval(() => {
      setQrAnimStep((prev) => (prev + 1) % 4);
    }, 2150);
    return () => window.clearInterval(stepTimer);
  }, [isCounsellor, activeSlide]);

  useEffect(() => {
    if (!isCounsellor || activeSlide !== 0 || qrAnimStep !== 0) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    setScanLaserDown(true);
    const laserTimer = window.setInterval(() => {
      setScanLaserDown((prev) => !prev);
    }, 850);
    return () => window.clearInterval(laserTimer);
  }, [isCounsellor, activeSlide, qrAnimStep]);

  const slide1Features = isCounsellor
    ? [
        {
          icon: FileText,
          title: "Smart Digital Enquiry Form",
          subtitle: "Walk-in & QR parent capture with instant token number"
        },
        {
          icon: Mic,
          title: "Live Meeting Voice Recording",
          subtitle: "Speaker diarization and structured parent discussion notes"
        },
        {
          icon: Target,
          title: "Grade-Wise Target Tracking",
          subtitle: "Real-time visibility of seats, leads, and confirmed admissions"
        },
        {
          icon: PhoneCall,
          title: "Entrance Test & Follow-Ups",
          subtitle: "Scheduled parent callbacks and admission readiness status"
        },
        {
          icon: MessageSquare,
          title: "Instant WhatsApp & Print Desk",
          subtitle: "Formatted parent acknowledgements and printable records"
        }
      ]
    : [
        {
          icon: Target,
          title: "Academic Year Target Control",
          subtitle: "Set grade-wise intake goals across current & upcoming years"
        },
        {
          icon: BarChart3,
          title: "Lead-to-Admission Conversion",
          subtitle: "Monitor total enquiries vs confirmed admissions per grade"
        },
        {
          icon: AudioLines,
          title: "Counselling Audio & Transcripts",
          subtitle: "Review verified meeting recordings and staff discussion summaries"
        },
        {
          icon: FileSpreadsheet,
          title: "One-Click Executive PDF Reports",
          subtitle: "Boardroom-ready grade tables and academic year analytics"
        },
        {
          icon: Building2,
          title: "Campus Operations & Audit",
          subtitle: "Unified oversight of admissions, IT infrastructure, and assets"
        }
      ];

  const slide2Icons = isCounsellor
    ? [
        { icon: FileText, label: "Enquiries" },
        { icon: Mic, label: "Voice Notes" },
        { icon: CalendarClock, label: "Follow-Ups" },
        { icon: Target, label: "Targets" },
        { icon: FileSpreadsheet, label: "PDF Reports" }
      ]
    : [
        { icon: Target, label: "Targets" },
        { icon: BarChart3, label: "Conversions" },
        { icon: AudioLines, label: "Audio Audit" },
        { icon: Users, label: "Counsellors" },
        { icon: FileSpreadsheet, label: "Board PDF" }
      ];

  const slide3Nodes = isCounsellor
    ? [
        {
          step: "01",
          icon: FileText,
          title: "Capture Enquiry",
          desc: "Walk-in or Parent QR form registers student lead instantly"
        },
        {
          step: "02",
          icon: Mic,
          title: "Record & Counsel",
          desc: "Guided campus tour, audio transcript & entrance scheduling"
        },
        {
          step: "03",
          icon: CheckCircle2,
          title: "Confirm Admission",
          desc: "Seat confirmed & synced live with Management targets"
        }
      ]
    : [
        {
          step: "01",
          icon: Target,
          title: "Set Grade Targets",
          desc: "Configure seat goals across every grade & academic year"
        },
        {
          step: "02",
          icon: ClipboardCheck,
          title: "Audit Funnel & Audio",
          desc: "Track enquiry volume, follow-up velocity & counsellor transcripts"
        },
        {
          step: "03",
          icon: FileSpreadsheet,
          title: "Review & Export PDF",
          desc: "Generate clean executive admission reports for board meetings"
        }
      ];

  const accentText = isCounsellor ? "text-orange-600" : "text-indigo-700";
  const accentSoftBg = isCounsellor ? "bg-orange-50" : "bg-indigo-50";
  const accentFillBg = isCounsellor ? "bg-orange-600" : "bg-indigo-700";
  const accentBorder = isCounsellor ? "border-orange-200" : "border-indigo-200";

  return (
    <div
      className="w-full flex flex-col justify-between select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Top Showcase Copy */}
      <div className="mb-4 lg:mb-5 max-w-xl">
        <p className="text-xs font-semibold tracking-wide text-white/90 mb-1.5">
          {isCounsellor
            ? "Admissions & Counselling Suite"
            : "Executive Leadership & Audit Suite"}
        </p>
        <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold text-white tracking-tight leading-[1.15] text-balance">
          {isCounsellor
            ? "Every parent enquiry, conversation, and admission in one desk."
            : "Real-time admissions clarity, targets, and campus governance."}
        </h1>
      </div>

      {/* Balanced single-screen slide stage */}
      <div className="relative min-h-[295px] sm:min-h-[318px] flex items-center">
        {/* SLIDE 2 (Counsellor): Counsellor Illustration Card (Left) + 4 Stacked Feature Cards (Right) */}
        {activeSlide === 1 && isCounsellor && (
          <div className="w-full grid grid-cols-1 sm:grid-cols-12 gap-4 items-center animate-fade-in">
            <div className="sm:col-span-7">
              <div className="bg-slate-900 rounded-2xl p-2.5 shadow-2xl border border-slate-700/80">
                <div className="bg-white rounded-xl p-2.5 sm:p-3 flex items-center justify-center overflow-hidden">
                  <img
                    src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_11.47.23_AM_12ed8f85.jpeg"
                    alt="Birla Open Minds Admissions Counsellor speaking with parents and student"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto max-h-[255px] object-contain"
                  />
                </div>
              </div>
            </div>

            <div className="sm:col-span-5 space-y-2.5">
              {slide1Features.slice(0, 4).map((feat, idx) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={idx}
                    className="bg-white/95 backdrop-blur-sm rounded-xl px-3.5 py-2.5 shadow-lg border border-white/70 flex items-center gap-3 transition-transform duration-200 hover:translate-x-1"
                  >
                    <div className={`w-8 h-8 rounded-lg ${accentSoftBg} ${accentText} flex items-center justify-center shrink-0`}>
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 leading-tight truncate">
                        {feat.title}
                      </div>
                      <div className="text-[10.5px] text-slate-500 leading-snug truncate mt-0.5">
                        {feat.subtitle}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeSlide === 0 && !isCounsellor && (
          <div className="w-full grid grid-cols-1 sm:grid-cols-12 gap-5 items-center animate-fade-in">
            {/* Realistic Phone Frame */}
            <div className="sm:col-span-5 flex justify-center">
              <div className="w-[228px] bg-slate-900 rounded-[28px] p-2.5 shadow-2xl border border-slate-700/80">
                <div className="bg-white rounded-[20px] overflow-hidden text-slate-900">
                  {/* Phone Status & Brand Header */}
                  <div className={`${accentFillBg} px-3.5 pt-3 pb-3.5 text-white`}>
                    <div className="flex items-center justify-between text-[10px] opacity-85 mb-2">
                      <span className="font-semibold">Executive Portal</span>
                      <span className="tabular-nums font-medium">2027-28</span>
                    </div>
                    <div className="text-xs font-bold leading-snug">
                      Board Overview
                    </div>
                    <div className="text-[10px] text-white/80 mt-0.5">
                      Admissions vs Intake Goals
                    </div>
                  </div>

                  {/* Mini KPI Row inside Phone */}
                  <div className="grid grid-cols-3 gap-1.5 px-3 py-2.5 bg-slate-50 border-b border-slate-100 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500">Leads</div>
                      <div className="text-xs font-extrabold tabular-nums text-slate-900">428</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Admitted</div>
                      <div className={`text-xs font-extrabold tabular-nums ${accentText}`}>196</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Target</div>
                      <div className="text-xs font-extrabold tabular-nums text-slate-900">250</div>
                    </div>
                  </div>

                  {/* Quick Module Grid inside Phone */}
                  <div className="p-3 grid grid-cols-2 gap-2">
                    {[
                      { icon: FileText, name: "Grade Grid" },
                      { icon: Mic, name: "Audio Log" },
                      { icon: Target, name: "Targets" },
                      { icon: FileSpreadsheet, name: "PDF Export" }
                    ].map((tile, i) => {
                      const TileIcon = tile.icon;
                      return (
                        <div
                          key={i}
                          className="p-2 rounded-lg border border-slate-200/80 bg-white flex flex-col items-center justify-center gap-1 text-center"
                        >
                          <div className={`w-7 h-7 rounded-lg ${accentSoftBg} ${accentText} flex items-center justify-center`}>
                            <TileIcon size={14} />
                          </div>
                          <span className="text-[10px] font-semibold text-slate-700 whitespace-nowrap">
                            {tile.name}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Bottom action strip */}
                  <div className="px-3 pb-3">
                    <div className={`w-full py-1.5 rounded-lg ${accentSoftBg} ${accentText} text-[10px] font-bold text-center`}>
                      Live Campus Sync
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 5 Clean Horizontal White Feature Cards */}
            <div className="sm:col-span-7 space-y-2.5">
              {slide1Features.map((feat, idx) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={idx}
                    className="bg-white/95 backdrop-blur-sm rounded-xl px-4 py-2.5 shadow-lg border border-white/60 flex items-center gap-3.5 transition-transform duration-200 hover:translate-x-1"
                  >
                    <div className={`w-9 h-9 rounded-lg ${accentSoftBg} ${accentText} flex items-center justify-center shrink-0`}>
                      <Icon size={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-slate-900 leading-tight truncate">
                        {feat.title}
                      </div>
                      <div className="text-[11px] text-slate-500 leading-snug truncate mt-0.5">
                        {feat.subtitle}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* COUNSELLOR SLIDE 1: Animated QR Poster Scan -> Mobile Form -> Auto-Fill -> Desk Sync + Curved Dashed Arc */}
        {activeSlide === 0 && isCounsellor && (
          <div className="w-full grid grid-cols-1 sm:grid-cols-12 gap-4 items-center animate-fade-in">
            {/* Animated Phone Stage */}
            <div className="sm:col-span-5 flex justify-center">
              <div className="w-[228px] bg-slate-900 rounded-[28px] p-2.5 shadow-2xl border border-slate-700/80">
                <div className="bg-white rounded-[20px] overflow-hidden text-slate-900 h-[300px] flex flex-col justify-between">
                  {/* Top Phone Header */}
                  <div className="bg-orange-600 px-3 py-2 text-white flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-1.5">
                      <QrCode size={13} />
                      <span className="text-[10.5px] font-bold">
                        {qrAnimStep === 0
                          ? "Camera Scanner"
                          : qrAnimStep === 3
                          ? "Registration Confirmed"
                          : "Parent Enquiry Form"}
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold tabular-nums opacity-90">
                      0{qrAnimStep + 1}/04
                    </span>
                  </div>

                  {/* Dynamic Animated Screen Body */}
                  <div className="flex-1 p-2.5 flex flex-col justify-center overflow-hidden bg-slate-50/70">
                    {qrAnimStep === 0 && (
                      <div className="flex flex-col items-center justify-center space-y-2 animate-fade-in">
                        <div className="relative w-[142px] h-[186px] rounded-xl overflow-hidden border-2 border-orange-500 bg-white shadow-sm">
                          <img
                            src="/assets/aistudio/WhatsApp_Image_2026-10-31_at_8.39.19_AM__1__8ed4f0d8.jpeg"
                            alt="Birla Open Minds Welcome Parents QR Registration Poster"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                          />
                          {/* Viewfinder corners */}
                          <span className="absolute top-1.5 left-1.5 w-3 h-3 border-t-2 border-l-2 border-orange-600" />
                          <span className="absolute top-1.5 right-1.5 w-3 h-3 border-t-2 border-r-2 border-orange-600" />
                          <span className="absolute bottom-1.5 left-1.5 w-3 h-3 border-b-2 border-l-2 border-orange-600" />
                          <span className="absolute bottom-1.5 right-1.5 w-3 h-3 border-b-2 border-r-2 border-orange-600" />
                          {/* GPU-compositor laser scan line */}
                          <div
                            className={`absolute left-2 right-2 top-3 h-0.5 bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.9)] transition-transform duration-700 ease-in-out ${
                              scanLaserDown ? "translate-y-[128px]" : "translate-y-0"
                            }`}
                          />
                        </div>
                        <p className="text-[10px] font-bold text-orange-700 text-center">
                          Scanning Birla Welcome QR...
                        </p>
                      </div>
                    )}

                    {(qrAnimStep === 1 || qrAnimStep === 2) && (
                      <div className="space-y-2 animate-fade-in">
                        <div className="flex items-center justify-between pb-1 border-b border-slate-200">
                          <span className="text-[10px] font-bold text-slate-800">Birla Open Minds</span>
                          <span className="text-[9.5px] font-semibold text-orange-600">2027-28</span>
                        </div>
                        {[
                          { label: "Student Name", val: "Aarav Sharma" },
                          { label: "Applying Grade", val: "Grade 1" },
                          { label: "Parent Mobile", val: "+91 9849• ••214" }
                        ].map((field, idx) => {
                          const isFilled = qrAnimStep === 2;
                          return (
                            <div key={idx} className="bg-white rounded-lg px-2.5 py-1.5 border border-slate-200">
                              <div className="text-[9px] text-slate-400 font-medium">{field.label}</div>
                              <div className="flex items-center justify-between mt-0.5">
                                <span
                                  className={`text-[11px] font-semibold transition-opacity duration-300 ${
                                    isFilled ? "text-slate-900 opacity-100" : "text-slate-300 opacity-70"
                                  }`}
                                >
                                  {isFilled ? field.val : "Typing..."}
                                </span>
                                {isFilled && <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />}
                              </div>
                            </div>
                          );
                        })}
                        <div
                          className={`w-full py-1.5 rounded-lg text-[10.5px] font-bold text-center transition-colors duration-300 ${
                            qrAnimStep === 2 ? "bg-orange-600 text-white shadow-sm" : "bg-orange-100 text-orange-700"
                          }`}
                        >
                          {qrAnimStep === 2 ? "Submitting Enquiry..." : "Form Ready"}
                        </div>
                      </div>
                    )}

                    {qrAnimStep === 3 && (
                      <div className="flex flex-col items-center justify-center text-center space-y-2.5 px-2 animate-fade-in">
                        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-xs">
                          <CheckCircle2 size={26} />
                        </div>
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">Enquiry Received</div>
                          <div className="text-[11px] font-bold text-orange-600 tabular-nums mt-0.5">
                            Token #BOM-104
                          </div>
                        </div>
                        <div className="w-full bg-white rounded-lg p-2 border border-slate-200 text-[10px] text-slate-600 leading-snug">
                          Aarav Sharma · Grade 1 synced to Counsellor Desk in real time.
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Step Progress Strip inside Phone */}
                  <div className="px-3 py-2 bg-white border-t border-slate-100 flex items-center justify-between text-[9.5px] text-slate-500">
                    <span className="flex items-center gap-1 font-medium">
                      <Smartphone size={11} className="text-orange-600" />
                      <span>Parent QR Flow</span>
                    </span>
                    <span className="font-bold text-orange-600 tabular-nums">
                      {qrAnimStep === 0
                        ? "Step 1: Scan"
                        : qrAnimStep === 1
                        ? "Step 2: Open"
                        : qrAnimStep === 2
                        ? "Step 3: Fill"
                        : "Step 4: Synced"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Curved Dashed Arc Connector + 4 Interactive Callout Cards */}
            <div className="sm:col-span-7 relative flex items-center">
              {/* Curved Dashed Arc SVG Connector (visible on tablet/desktop) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 90 300"
                fill="none"
                className="hidden sm:block w-14 lg:w-16 h-[275px] shrink-0 -ml-2 mr-1 pointer-events-none"
              >
                <path
                  d="M6,26 Q62,150 6,274"
                  stroke="rgba(255,255,255,0.85)"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                />
                {[
                  { cy: 48, cx: 22, y2: 38 },
                  { cy: 112, cx: 34, y2: 112 },
                  { cy: 186, cx: 34, y2: 186 },
                  { cy: 252, cx: 22, y2: 262 }
                ].map((pt, i) => {
                  const isActiveNode = qrAnimStep === i;
                  return (
                    <g key={i}>
                      <line
                        x1={pt.cx}
                        y1={pt.cy}
                        x2="88"
                        y2={pt.y2}
                        stroke="rgba(255,255,255,0.9)"
                        strokeWidth={isActiveNode ? "2.2" : "1.5"}
                      />
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        r={isActiveNode ? "6" : "4.5"}
                        fill="#FFFFFF"
                        stroke={isActiveNode ? "#EA580C" : "rgba(255,255,255,0.6)"}
                        strokeWidth="2"
                      />
                    </g>
                  );
                })}
              </svg>

              {/* 4 Callout Cards Synced to Animation */}
              <div className="flex-1 space-y-2.5">
                {[
                  {
                    step: "01",
                    title: "Scan Welcome QR Poster",
                    subtitle: "Parents scan campus QR code using mobile camera"
                  },
                  {
                    step: "02",
                    title: "Instant Mobile Form",
                    subtitle: "Digital admission enquiry opens immediately in browser"
                  },
                  {
                    step: "03",
                    title: "Fill Student Details",
                    subtitle: "Enter student name, grade & parent contact number"
                  },
                  {
                    step: "04",
                    title: "Live Counsellor Desk Sync",
                    subtitle: "Token # generated & synced to Admissions Desk instantly"
                  }
                ].map((card, idx) => {
                  const isActiveStep = qrAnimStep === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setQrAnimStep(idx)}
                      className={`w-full text-left rounded-xl px-3.5 py-2.5 transition-all duration-200 cursor-pointer flex items-center gap-3 ${
                        isActiveStep
                          ? "bg-white shadow-xl scale-[1.02] ring-2 ring-white/90"
                          : "bg-white/90 hover:bg-white shadow-md opacity-90 hover:opacity-100"
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0 transition-colors ${
                          isActiveStep ? "bg-orange-600 text-white" : "bg-orange-50 text-orange-600"
                        }`}
                      >
                        {card.step}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 leading-tight truncate">
                          {card.title}
                        </div>
                        <div className="text-[10.5px] text-slate-500 leading-snug truncate mt-0.5">
                          {card.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 2 (Management) OR SLIDE 3 (Counsellor): 5 Category Icon Strip + Dual Desktop & Mobile Live Preview */}
        {((isCounsellor && activeSlide === 2) || (!isCounsellor && activeSlide === 1)) && (
          <div className="w-full space-y-5 animate-fade-in">
            {/* 5 Floating Module Icons */}
            <div className="grid grid-cols-5 gap-2 sm:gap-3">
              {slide2Icons.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div key={idx} className="flex flex-col items-center gap-1.5 text-center">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white shadow-lg flex items-center justify-center text-slate-800">
                      <Icon size={20} className={accentText} />
                    </div>
                    <span className="text-[11px] font-semibold text-white/95 whitespace-nowrap">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Dual Desktop Monitor + Companion Mobile UI Preview */}
            <div className="relative pt-1 pb-2 pr-4 sm:pr-8">
              {/* Desktop Screen Frame */}
              <div className="bg-slate-900 rounded-2xl p-2.5 shadow-2xl border border-slate-700/80 max-w-[490px]">
                <div className="bg-white rounded-xl overflow-hidden text-slate-900">
                  {/* Mock Browser Top Bar */}
                  <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {isCounsellor ? "Counselling Hub · Grade Funnel" : "Management Desk · Admission Targets"}
                    </span>
                    <span className={`text-[10px] font-bold ${accentText}`}>2027-28</span>
                  </div>

                  {/* Authentic Mini Data Table */}
                  <div className="p-3.5 space-y-2.5">
                    <div className="grid grid-cols-4 text-[10px] font-bold text-slate-500 border-b border-slate-100 pb-1.5">
                      <span>Grade</span>
                      <span className="text-right">Leads</span>
                      <span className="text-right">Confirmed</span>
                      <span className="text-right">Target</span>
                    </div>
                    {[
                      { grade: "Nursery", leads: "64", admitted: "38", target: "45" },
                      { grade: "Grade 1", leads: "82", admitted: "54", target: "60" },
                      { grade: "Grade 5", leads: "58", admitted: "41", target: "50" },
                      { grade: "Grade 8", leads: "46", admitted: "32", target: "40" }
                    ].map((row, rIdx) => (
                      <div key={rIdx} className="grid grid-cols-4 items-center text-xs py-1 border-b border-slate-50 last:border-0">
                        <span className="font-semibold text-slate-800">{row.grade}</span>
                        <span className="text-right tabular-nums text-slate-600">{row.leads}</span>
                        <span className={`text-right tabular-nums font-bold ${accentText}`}>{row.admitted}</span>
                        <span className="text-right tabular-nums text-slate-700 font-medium">{row.target}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Overlapping Companion Phone Card */}
              <div className="hidden sm:block absolute right-0 bottom-0 w-[162px] bg-slate-900 rounded-2xl p-1.5 shadow-2xl border border-slate-700">
                <div className="bg-white rounded-xl p-2.5 text-slate-900 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-900">Mobile Sync</span>
                    <CheckCircle2 size={13} className="text-emerald-600" />
                  </div>
                  <div className={`p-2 rounded-lg ${accentSoftBg} border ${accentBorder}`}>
                    <div className="text-[10px] text-slate-500">Latest Update</div>
                    <div className="text-[11px] font-bold text-slate-900 mt-0.5 leading-snug">
                      {isCounsellor ? "Parent QR Form Ready" : "PDF Report Exportable"}
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-500 tabular-nums font-medium">
                    Grade 1 · 90% Target Met
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 3 (Management) OR SLIDE 4 (Counsellor): Connected 3-Stage Workflow Diagram */}
        {((isCounsellor && activeSlide === 3) || (!isCounsellor && activeSlide === 2)) && (
          <div className="w-full space-y-5 animate-fade-in">
            {/* 3 Connected Nodes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 relative">
              {slide3Nodes.map((node, idx) => {
                const Icon = node.icon;
                return (
                  <div key={idx} className="relative bg-white rounded-xl p-4 shadow-xl text-slate-900 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-2.5">
                        <div className={`w-9 h-9 rounded-lg ${accentSoftBg} ${accentText} flex items-center justify-center`}>
                          <Icon size={18} />
                        </div>
                        <span className="text-xs font-extrabold tabular-nums text-slate-400">
                          {node.step}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">
                        {node.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {node.desc}
                      </p>
                    </div>
                    {idx < 2 && (
                      <div className="hidden sm:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white shadow-md border border-slate-200 items-center justify-center text-slate-700">
                        <ArrowRight size={13} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Unified Real-Time Sync Summary Card */}
            <div className="bg-white/95 rounded-xl p-4 shadow-xl border border-white/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-slate-900">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl ${accentFillBg} text-white flex items-center justify-center shrink-0`}>
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {isCounsellor
                      ? "Direct Sync with Management & Parent Kiosk"
                      : "Unified Campus Control Across Every Academic Year"}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isCounsellor
                      ? "Every enquiry and confirmed seat automatically updates school-wide targets."
                      : "Freeze grade columns on scroll, compare years, and download executive PDFs."}
                  </div>
                </div>
              </div>
              <div className={`text-xs font-bold ${accentText} whitespace-nowrap shrink-0`}>
                {isCounsellor ? "Admissions Workflow" : "Leadership Desk"}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Clickable Progress Bar Indicators (MyClassboard Style) */}
      <div className="mt-6 flex items-center gap-2.5" role="tablist" aria-label="Portal feature showcase slides">
        {Array.from({ length: slideCount }).map((_, index) => {
          const isActive = activeSlide === index;
          return (
            <button
              key={index}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`Show slide ${index + 1}`}
              onClick={() => setActiveSlide(index)}
              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                isActive ? "w-10 bg-white shadow-sm" : "w-6 bg-white/40 hover:bg-white/70"
              }`}
            />
          );
        })}
        <span className="ml-2 text-xs font-medium text-white/80 tabular-nums">
          0{activeSlide + 1} / 0{slideCount}
        </span>
      </div>
    </div>
  );
}
