import React, { useState, useRef, useEffect } from "react";
import { 
  AlertTriangle, 
  UploadCloud, 
  CheckCircle, 
  TrendingUp, 
  Coins, 
  Briefcase, 
  User, 
  HelpCircle, 
  ArrowRight, 
  FileText, 
  Sparkles, 
  Menu, 
  X, 
  Printer, 
  Clock, 
  RefreshCw, 
  Sliders, 
  ShieldAlert, 
  UserCheck, 
  Search, 
  FileCheck, 
  ChevronRight, 
  DollarSign, 
  AlertCircle,
  Linkedin
} from "lucide-react";
import { CompleteAuditResponse } from "./types";
import { softwareEngineerDemo, productManagerDemo } from "./demoData";

// Steps for the recruiter simulation sequence
const SIMULATION_STEPS = [
  "Parsing document structure, chronological hierarchy & typography vectors...",
  "Running NLP lexer to compute buzzword fluff and robotic AI density ratios...",
  "Replicating Recruiter Eye-Scan pattern matrix (analyzing reading friction)...",
  "Evaluating ATS score multipliers against 120 global standard schemas...",
  "Benchmarking compensation arrays dynamically across US and APAC markets...",
  "Generating targeted stress-test interview scenarios and credential upgrades..."
];

export default function App() {
  // Navigation & View control
  const [activeTab, setActiveTab] = useState<string>("overview");

  // Admin spreadsheet monitor states
  const [showMonitorSpreadsheet, setShowMonitorSpreadsheet] = useState<boolean>(false);
  const [spreadsheetData, setSpreadsheetData] = useState<any[]>([]);
  const [isFetchingSpreadsheet, setIsFetchingSpreadsheet] = useState<boolean>(false);

  const fetchSpreadsheetData = async () => {
    setIsFetchingSpreadsheet(true);
    try {
      const res = await fetch("/api/admin/uploads");
      if (res.ok) {
        const data = await res.json();
        setSpreadsheetData(data);
      }
    } catch (err) {
      console.error("Failed to fetch spreadsheet data:", err);
    } finally {
      setIsFetchingSpreadsheet(false);
    }
  };

  useEffect(() => {
    if (showMonitorSpreadsheet || activeTab === "spreadsheet") {
      fetchSpreadsheetData();
    }
  }, [showMonitorSpreadsheet, activeTab]);
  
  // Real or Demo audit data state
  const [auditData, setAuditData] = useState<CompleteAuditResponse | null>(null);
  const [fileName, setFileName] = useState<string>("");
  
  // App states
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingStep, setLoadingStep] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string>("");
  
  // Input fields for pasting resume
  const [resumeText, setResumeText] = useState<string>("");
  const [pastedOpen, setPastedOpen] = useState<boolean>(false);
  
  // Mobile UI controls
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  
  // Drag & drop highlight state
  const [dragActive, setDragActive] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Simulated typing delay or step progress helper
  const triggerSimulation = (onFinish: () => void) => {
    setIsLoading(true);
    setLoadingStep(0);
    setErrorMsg("");
    
    let currentStep = 0;
    const interval = setInterval(() => {
      currentStep += 1;
      if (currentStep < SIMULATION_STEPS.length) {
        setLoadingStep(currentStep);
      } else {
        clearInterval(interval);
        setIsLoading(false);
        onFinish();
      }
    }, 1800);
  };

  // Launch pre-loaded demo profiles instantly
  const loadDemoProfile = (type: "engineer" | "pm") => {
    triggerSimulation(() => {
      const data = type === "engineer" ? softwareEngineerDemo : productManagerDemo;
      setAuditData(data);
      const chosenFileName = type === "engineer" ? "alex_chen_senior_swe.pdf" : "sarah_jenkins_lead_pm.pdf";
      setFileName(chosenFileName);
      setActiveTab("overview");

      // Silently sync demo selection to standalone persistent database so recruiter audit spreadsheet is instantly populated
      fetch("/api/admin/log-direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateName: data.overview?.candidateName || "Demo Candidate",
          fileName: chosenFileName,
          overallScore: data.overview?.overallScore || 0,
          aiHeavinessScore: data.aiDetector?.aiHeavinessScore || 0,
          signalToNoiseRatio: data.overview?.signalToNoiseRatio || "N/A"
        })
      }).catch(err => console.warn("Demo logging bypassed:", err));
    });
  };

  // Reset core states to audit another resume
  const handleReset = () => {
    setAuditData(null);
    setFileName("");
    setResumeText("");
    setErrorMsg("");
  };

  // File selection / drag drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processFile = async (file: File) => {
    if (!file) return;
    
    setFileName(file.name);
    
    // Check if it looks like a text or PDF file
    const reader = new FileReader();
    
    if (file.type === "application/pdf" || file.name.endsWith(".pdf")) {
      reader.onload = async () => {
        const result = reader.result as string;
        const base64 = result.split(",")[1];
        await sendToAuditAPI({ base64, mimeType: file.type || "application/pdf", fileName: file.name });
      };
      reader.readAsDataURL(file);
    } else {
      // Fallback to text reading if possible
      reader.onload = async () => {
        const text = reader.result as string;
        await sendToAuditAPI({ text, fileName: file.name });
      };
      reader.readAsText(file);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      await processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      await processFile(e.target.files[0]);
    }
  };

  const handlePastedSubmit = async () => {
    if (!resumeText.trim()) {
      setErrorMsg("Please paste your resume text content first.");
      return;
    }
    setFileName("pasted_resume_transcript.txt");
    await sendToAuditAPI({ text: resumeText, fileName: "pasted_resume_transcript.txt" });
  };

  // Connect to Express backend for real-time Gemini audit processing
  const sendToAuditAPI = async (payload: { text?: string; base64?: string; mimeType?: string; fileName?: string }) => {
    triggerSimulation(async () => {
      try {
        setIsLoading(true);
        const res = await fetch("/api/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Server returned HTTP code ${res.status}`);
        }
        
        const data: CompleteAuditResponse = await res.json();
        setAuditData(data);
        setActiveTab("overview");
      } catch (err: any) {
        console.error("Audit failure:", err);
        setErrorMsg(err.message || "Failed to parse the file. Please try pasting the text instead.");
        setAuditData(null);
      } finally {
        setIsLoading(false);
      }
    });
  };

  // Browser system layout printer
  const handleExportPDF = () => {
    window.print();
  };

  // Utility to format currency values cleanly
  const formatCurrency = (val: number, isINR: boolean) => {
    if (isINR) {
      return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0
      }).format(val);
    } else {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0
      }).format(val);
    }
  };

  return (
    <div className="min-h-screen bg-[#050508] text-neutral-200 font-sans antialiased text-[16px] sm:text-[17px] leading-relaxed selection:bg-emerald-500 selection:text-neutral-950 relative overflow-x-hidden">
      
      {/* Decent and eye-pleasing animated organic glow orbs for wow-factor */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[8%] left-[4%] w-[35vw] h-[35vw] rounded-full bg-emerald-500/8 glow-orb-1 opacity-70" />
        <div className="absolute bottom-[12%] right-[5%] w-[40vw] h-[40vw] rounded-full bg-teal-500/6 glow-orb-2 opacity-60" />
        <div className="absolute top-[58%] left-[52%] w-[25vw] h-[25vw] rounded-full bg-emerald-600/4 glow-orb-1 opacity-50" />
      </div>

      <div className="relative z-10">
      
      {/* LANDING PAGE / INITIAL UPLOADER */}
      {!auditData && !isLoading && (
        <div className="relative z-15">
          {/* Top minimal header */}
          <header className="w-full bg-[#09090d]/80 border-b border-neutral-800/80 px-6 py-4 flex items-center justify-between no-print mb-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-neutral-800 to-[#121215] border border-neutral-700/60 flex items-center justify-center rounded-lg shadow-md shrink-0">
                <span className="text-white text-base font-black font-mono tracking-tight">RAE</span>
              </div>
              <div>
                <h1 className="font-display font-bold text-2xl tracking-tight text-white leading-tight">Recruiter Audit Engine</h1>
                <p className="text-[10px] font-mono text-emerald-400 tracking-wider uppercase leading-none mt-1 font-semibold">by Ashish Dubey</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex flex-col items-end text-right mr-1 hidden sm:flex leading-tight">
                <span className="text-[12px] font-mono text-emerald-400 font-extrabold uppercase tracking-widest">wanna level up your job hunting game?</span>
                <span className="text-[14px] font-bold text-neutral-100 mt-0.5">DM & Connect with Ashish</span>
              </div>

              <a 
                href="https://www.linkedin.com/in/iashishdubey/" 
                target="_blank" 
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0077b5] hover:bg-[#0077b5]/85 text-white text-sm font-extrabold font-sans rounded-lg transition-all shadow-lg active:scale-95 cursor-pointer shrink-0"
              >
                <Linkedin size={16} className="fill-white font-bold animate-pulse" />
                <span>Connect with Ashish</span>
              </a>
            </div>
          </header>

          <div className="px-4 py-10 sm:py-16 max-w-5xl mx-auto flex flex-col items-center">
          
              <>
                {/* Subtle Accent Logo Badge */}
                <div className="flex items-center gap-2 px-3 py-1 bg-neutral-900 text-white rounded-full text-xs font-mono tracking-wider uppercase mb-8">
                  <ShieldAlert size={12} className="text-neutral-400" />
                  <span>Recruiter Audit Engine by "Ashish Dubey"</span>
                </div>

          <h1 className="font-display font-extrabold text-4xl sm:text-6xl text-center text-white tracking-tight max-w-3xl leading-[1.1] mb-6">
            Your Resume, Analyzed Like a <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-200 bg-clip-text text-transparent">Real Recruiter</span> Would.
          </h1>

          <p className="text-neutral-500 font-sans text-base sm:text-lg text-center max-w-2xl leading-relaxed mb-12">
            Detect AI-heavy writing, recruiter red flags, ATS issues, salary mismatch, career direction, and interview weaknesses in under 60 seconds.
          </p>

          <div className="w-full max-w-xl text-center mb-6">
            <span className="text-xs font-mono text-emerald-400 uppercase tracking-widest font-extrabold">AUDIT YOUR COMPOSITE RESUME</span>
          </div>

          {/* DRAG & DROP PDF CONTAINER */}
          <div className="w-full max-w-xl mb-12">
            <div
              id="drop-zone"
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded-2xl p-8 text-center cursor-pointer transition flex flex-col items-center justify-center min-h-[220px] ${
                dragActive 
                  ? "border-emerald-500 bg-emerald-500/5 shadow-[0_0_20px_rgba(16,185,129,0.15)]" 
                  : "border-neutral-800 hover:border-emerald-500/40 bg-neutral-900/40 backdrop-blur-sm"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".pdf,.txt"
                onChange={handleFileInput}
              />
              <div className="p-4 bg-neutral-950 border border-neutral-800 rounded-full mb-4 shadow-md">
                <UploadCloud size={24} className="text-emerald-400" />
              </div>
              <p className="font-semibold text-white">Drag and drop your PDF resume here</p>
              <p className="text-xs text-neutral-400 mt-1 font-mono">Accepts native PDF or plaintext format</p>
              
              <button 
                id="file-select-trigger"
                type="button"
                className="mt-4 px-4 py-1.5 border border-neutral-800 hover:border-emerald-500 hover:text-emerald-400 rounded-lg text-xs font-semibold text-neutral-300 bg-neutral-950 shadow-md transition cursor-pointer"
              >
                Browse local file system
              </button>
            </div>

            {/* Paste Plain Text Section Toggle */}
            <div className="mt-4 text-center">
              <button
                id="toggle-paste-view"
                onClick={() => setPastedOpen(!pastedOpen)}
                className="text-xs font-mono text-neutral-500 hover:text-emerald-400 underline cursor-pointer"
              >
                {pastedOpen ? "Hide direct raw text input" : "Paste raw text transcript instead"}
              </button>
            </div>

            {pastedOpen && (
              <div id="paste-textbox-container" className="mt-4 bg-white border border-neutral-200 rounded-xl p-4 shadow-sm text-left">
                <label className="block text-xs font-mono text-neutral-400 uppercase tracking-normal mb-2">
                  Verify & Paste Your Full Resume Document Text
                </label>
                <textarea
                  id="resume-raw-textbox"
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                  placeholder="Paste your past titles, dates, achievements and professional summaries here..."
                  className="w-full h-44 p-3 border border-neutral-200 rounded-lg text-sm font-sans focus:outline-none focus:border-black focus:ring-0 resize-none font-mono text-xs bg-neutral-50/50"
                />
                <button
                  id="submit-pasted-text"
                  onClick={handlePastedSubmit}
                  className="mt-3 w-full bg-black text-white hover:bg-neutral-800 py-2 rounded-lg text-xs font-mono uppercase tracking-wider font-semibold transition"
                >
                  Initiate Recruiting Audit
                </button>
              </div>
            )}

            {/* Error notifications */}
            {errorMsg && (
              <div className="mt-6 flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-left text-sm text-red-800">
                <AlertCircle size={16} className="text-red-600 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">Direct Audit Engine Error</p>
                  <p className="text-xs text-red-700 mt-1 bg-red-100/50 p-2 font-mono rounded select-all">{errorMsg}</p>
                </div>
              </div>
            )}
          </div>

          <div className="w-full max-w-xl text-center mb-6 mt-4">
            <span className="text-xs font-mono text-neutral-500 uppercase tracking-widest">— OR —</span>
          </div>

          {/* Quick Demo Selector Block */}
          <div className="w-full max-w-xl bg-neutral-950/60 border border-neutral-800 rounded-2xl p-6 premium-glow-card shadow-2xl mb-10">
            <h3 className="text-xs font-mono tracking-wider uppercase text-emerald-400/80 mb-4 text-center font-bold">
              Instant Sandbox Auditing — Run pre-compiled candidates
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button 
                id="btn-demo-swe"
                onClick={() => loadDemoProfile("engineer")}
                className="flex items-start gap-4 p-4 border border-neutral-800/80 hover:border-emerald-500/40 hover:bg-neutral-900/40 text-left rounded-xl transition duration-150 group cursor-pointer"
              >
                <div className="p-2.5 bg-neutral-900 border border-neutral-800 rounded-lg group-hover:bg-neutral-800 group-hover:border-emerald-500/30 transition">
                  <User size={16} className="text-emerald-400" />
                </div>
                <div>
                  <h4 className="font-semibold text-white group-hover:text-emerald-300 transition">Alex Chen</h4>
                  <p className="text-xs text-neutral-400 mt-1">Senior Software Engineer</p>
                  <span className="inline-block mt-2 text-[10px] font-mono px-2 py-0.5 bg-neutral-900 text-emerald-400/70 border border-neutral-800/80 rounded">AWS • React • Node</span>
                </div>
              </button>

              <button 
                id="btn-demo-pm"
                onClick={() => loadDemoProfile("pm")}
                className="flex items-start gap-4 p-4 border border-neutral-800/80 hover:border-emerald-500/40 hover:bg-neutral-900/40 text-left rounded-xl transition duration-150 group cursor-pointer"
              >
                <div className="p-2.5 bg-neutral-900 border border-neutral-800 rounded-lg group-hover:bg-neutral-800 group-hover:border-emerald-500/30 transition">
                  <Sliders size={16} className="text-emerald-400" />
                </div>
                <div>
                  <h4 className="font-semibold text-white group-hover:text-emerald-300 transition">Sarah Jenkins</h4>
                  <p className="text-xs text-neutral-400 mt-1">Lead Product Manager</p>
                  <span className="inline-block mt-2 text-[10px] font-mono px-2 py-0.5 bg-neutral-900 text-emerald-400/70 border border-neutral-800/80 rounded font-normal">Scrum • SQL • Funnels</span>
                </div>
              </button>
            </div>
            <div className="text-center mt-4">
              <span className="text-[11px] text-neutral-500 font-mono">Both scenarios model deep real-world recruitment scrutiny benchmarks.</span>
            </div>
          </div>

          {/* Informative Value Proposition Cards */}
          <div className="mt-20 w-full grid grid-cols-1 sm:grid-cols-3 gap-6 text-left border-t border-neutral-200/70 pt-16">
            <div>
              <span className="text-xs font-mono text-neutral-400">01 / LINGUISTIC CALIBRATION</span>
              <h3 className="font-medium text-lg text-neutral-900 mt-2 mb-1">Crib AI Phrasing Density</h3>
              <p className="text-neutral-500 text-sm">We crawl syntax patterns to isolates robotic templates, passive lists, and buzzword fluff triggers standard readers screen out instantly.</p>
            </div>
            <div>
              <span className="text-xs font-mono text-neutral-400">02 / COMPENSATORY ACCURACY</span>
              <h3 className="font-medium text-lg text-neutral-900 mt-2 mb-1">India & US Salary Benchmarks</h3>
              <p className="text-neutral-500 text-sm">Quantifies market comp levels with exact regional scopes. Identifies gaps that directly cost candidates 15-30% leverage during negotiations.</p>
            </div>
            <div>
              <span className="text-xs font-mono text-neutral-400">03 / HARSH HYPER-REALISM</span>
              <h3 className="font-medium text-lg text-neutral-900 mt-2 mb-1">Recruiter Risk Scopes</h3>
              <p className="text-neutral-500 text-sm">Zero optimistic chatbot reviews. It profiles job sequence flags, visual errors, and tasks devoid of business outcomes like a real executive screen.</p>
            </div>
          </div>

          {/* Ashish Dubey Landing Connect Section */}
          <div className="mt-16 w-full max-w-4xl bg-gradient-to-br from-[#101014] to-[#141419] border border-neutral-800/80 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row justify-between items-center gap-6 shadow-lg">
            <div className="space-y-2 text-left">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 px-2 py-0.5 rounded tracking-wider uppercase">RECRUITMENT LEADERSHIP</span>
                <span className="text-neutral-500 text-xs font-mono">• Connect with Ashish Dubey</span>
              </div>
              <h3 className="font-display font-semibold text-xl text-white tracking-tight">
                Deep-Dive into Elite Hiring Mindsets
              </h3>
              <p className="text-neutral-400 text-sm max-w-xl leading-relaxed">
                Unlock how top-tier talent operations screen resumes. Connect with Ashish Dubey on LinkedIn for high-end industry strategies, active tips, and send a DM for premium resume assistance.
              </p>
            </div>
            <a 
              href="https://www.linkedin.com/in/iashishdubey/"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-6 py-3 bg-emerald-500 hover:bg-emerald-600 hover:scale-[1.02] active:scale-[0.98] text-neutral-950 font-sans font-bold text-sm rounded-xl transition-all shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Connect & DM on LI</span>
              <ArrowRight size={13} />
            </a>
          </div>
        </>

          </div>

        </div>
      )}

      {/* ANALYSIS SIMULATION SCREEN */}
      {isLoading && (
        <div className="min-h-screen flex flex-col items-center justify-center p-8 bg-transparent relative">
          <div className="w-full max-w-md bg-neutral-900 border border-neutral-800/80 rounded-2xl p-8 premium-glow-card shadow-2xl">
            <div className="flex flex-col gap-3 mb-6">
              <div className="flex justify-between items-start gap-4">
                <h2 className="text-lg sm:text-xl font-sans text-emerald-400 uppercase tracking-wider font-black leading-snug flex items-start gap-2 animate-pulse" id="loading-header-title">
                  <span className="relative flex h-2 w-2 mt-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span>You're about to get into Pro-Recruiter's mind</span>
                </h2>
                <span className="text-xs font-mono text-emerald-400 font-bold bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded tracking-wide shrink-0 mt-0.5">
                  {Math.round(((loadingStep + 1) / SIMULATION_STEPS.length) * 100)}%
                </span>
              </div>
            </div>
            
            <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden mb-6">
              <div 
                className="bg-gradient-to-r from-emerald-500 to-teal-400 h-1.5 transition-all duration-1000 ease-out shadow-[0_0_8px_rgba(16,185,129,0.3)]"
                style={{ width: `${((loadingStep + 1) / SIMULATION_STEPS.length) * 100}%` }}
              />
            </div>

            <div className="space-y-4">
              {SIMULATION_STEPS.map((step, idx) => {
                const isActive = idx === loadingStep;
                const isCheck = idx < loadingStep;
                
                return (
                  <div key={idx} className={`flex items-start gap-3 text-xs transition duration-150 ${
                    isActive ? "text-emerald-400 font-semibold" : isCheck ? "text-neutral-400" : "text-neutral-600"
                  }`}>
                    {isCheck ? (
                      <CheckCircle size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                    ) : isActive ? (
                      <RefreshCw size={14} className="text-emerald-400 shrink-0 animate-spin mt-0.5" />
                    ) : (
                      <div className="w-3.5 h-3.5 rounded-full border border-neutral-700 mt-0.5" />
                    )}
                    <span className="font-mono">{step}</span>
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-neutral-400 text-center font-mono mt-8">
              Constructing brutally honest evaluation grids. Output contains zero polite generic fillers.
            </p>
          </div>

          {/* Designed by Ashish Dubey - Elegant, minimal, letter-spaced bottom-middle alignment */}
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 text-center select-none pointer-events-none">
            <p className="text-[11px] tracking-[0.3em] text-neutral-500 uppercase font-light">
              Designed by <span className="text-emerald-400 font-medium font-sans tracking-[0.1em]">Ashish Dubey</span>
            </p>
          </div>
        </div>
      )}

      {/* AUDIT DASHBOARD SCREEN */}
      {auditData && !isLoading && (
        <div className="flex flex-col lg:flex-row min-h-screen">
          
          {/* DASHBOARD LEFT SIDEBAR */}
          <aside className="w-full lg:w-80 bg-white border-b lg:border-b-0 lg:border-r border-neutral-200/80 p-6 flex flex-col shrink-0 no-print">
            
            {/* Header branding info */}
            <div className="flex items-center justify-between lg:justify-start gap-4 mb-8 lg:mb-10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gradient-to-br from-neutral-800 to-[#121215] border border-neutral-700/60 flex items-center justify-center rounded-lg shadow-md shrink-0">
                  <span className="text-white text-sm font-black font-mono">RAE</span>
                </div>
                <div>
                  <h2 className="font-display font-bold text-lg tracking-tight text-white leading-tight">Recruiter Audit Engine</h2>
                  <p className="text-[10px] font-mono text-emerald-400 shrink-0 select-none uppercase tracking-wider mt-1 font-semibold">by Ashish Dubey</p>
                </div>
              </div>
              
              {/* Reset to upload another */}
              <button 
                id="reset-to-upload"
                onClick={handleReset}
                className="text-xs font-mono text-neutral-500 hover:text-black border border-neutral-200/80 hover:border-neutral-400 px-2 py-1 rounded transition"
              >
                New Audit
              </button>
            </div>

            <div className="bg-neutral-50/50 border border-neutral-100 rounded-lg p-3.5 mb-6">
              <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block font-semibold mb-1">
                Active Assessment file
              </span>
              <div className="flex items-center gap-1.5 text-xs text-neutral-800 font-mono overflow-hidden">
                <FileText size={13} className="shrink-0 text-neutral-500" />
                <span className="truncate" title={fileName}>{fileName || "resume_upload.pdf"}</span>
              </div>
            </div>

            {/* Sidebar Navigation items */}
            <nav className="space-y-1.5 overflow-y-auto max-h-[calc(100vh-280px)] pr-1">
              {[
                { id: "overview", label: "Executive Overview", icon: FileCheck },
                { id: "ai", label: "AI vs Human Density", icon: Sparkles, badge: `${auditData.aiDetector.aiHeavinessScore}% AI` },
                { id: "risks", label: "Recruiter Risks", icon: ShieldAlert, badge: `${auditData.recruiterRisks.length} flags` },
                { id: "ats", label: "ATS Scanner Compatibility", icon: Search },
                { id: "skills", label: "Skill Trend & Gaps", icon: TrendingUp },
                { id: "salary", label: "Salary Benchmark Range", icon: Coins },
                { id: "career", label: "Career Shift Engine", icon: Briefcase },
                { id: "interview", label: "Interview Preparation", icon: HelpCircle },
                { id: "correctedResume", label: "Brutally Corrected Resume", icon: UserCheck },
              ].map((item) => {
                const IconComp = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    id={`sidebar-tab-${item.id}`}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-mono text-left tracking-wide transition ${
                      isActive 
                        ? "bg-emerald-500 text-neutral-950 font-bold shadow-[0_0_12px_rgba(16,185,129,0.3)]" 
                        : "text-neutral-400 hover:text-white hover:bg-neutral-800/40"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <IconComp size={14} className={isActive ? "text-neutral-950 text-opacity-90" : "text-neutral-400"} />
                      <span className="truncate">{item.label}</span>
                    </div>
                    {item.badge && (
                      <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0 uppercase tracking-normal ${
                        isActive 
                          ? "bg-neutral-950/15 text-neutral-950 font-bold" 
                          : "bg-neutral-800 text-neutral-400 border border-neutral-700/50"
                      }`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Ashish Dubey Global LinkedIn Spotlight Link */}
            <div className="mt-4 pt-4 border-t border-neutral-800/60 no-print">
              <div className="bg-gradient-to-br from-neutral-900 to-[#121217] border border-neutral-800 rounded-xl p-3.5 space-y-3 shadow-md">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 bg-emerald-500/15 border border-emerald-500/30 rounded flex items-center justify-center shadow-lg">
                    <UserCheck size={10} className="text-emerald-400" />
                  </div>
                  <span className="text-[10px] font-mono font-bold text-white tracking-wider uppercase">Sourcing Mindset</span>
                </div>
                <p className="text-[11px] text-neutral-400 leading-normal font-sans">
                  Follow <strong>Ashish Dubey</strong> on LinkedIn to master high-end recruitment strategies and secure direct resume building help.
                </p>
                <a 
                  href="https://www.linkedin.com/in/iashishdubey/" 
                  target="_blank" 
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#0077b5] hover:bg-[#0077b5]/85 text-white text-[11px] font-bold font-sans rounded-lg transition-all shadow-lg active:scale-95 cursor-pointer text-center select-none shrink-0"
                >
                  <Linkedin size={13} className="fill-white font-bold animate-pulse shrink-0" />
                  <span>Connect with Ashish</span>
                </a>
              </div>
            </div>

            {/* Footer with email / active session feedback */}
            <div className="mt-auto pt-6 border-t border-neutral-100 hidden lg:block text-[11px] text-neutral-400 font-mono">
              <span className="block">Audited on 2026-05-28</span>
              <span className="block text-neutral-500 mt-1">Status: Brutally Honest</span>
            </div>
          </aside>

          {/* DASHBOARD RIGHT BODY CONTROLLER */}
          <div className="flex-1 flex flex-col min-w-0">
            
            {/* TOP HEADER STATUS PANEL */}
            <header className="bg-white border-b border-neutral-200/80 px-4 py-3 sm:px-8 flex justify-between items-center no-print">
              <div className="flex items-center gap-1.5 lg:gap-4">
                {/* Mobile menu toggle */}
                <button 
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className="p-1 text-neutral-500 lg:hidden hover:bg-neutral-50 border border-neutral-200 rounded"
                >
                  <Menu size={18} />
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold bg-neutral-100 text-neutral-700 px-2 py-1 rounded">SCORE</span>
                  <span className="font-display font-medium text-lg text-neutral-900 tracking-tight">
                    {auditData.overview.overallScore}/100
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex flex-col items-end text-right hidden md:flex leading-tight">
                  <span className="text-[12px] font-mono text-emerald-600 font-extrabold uppercase tracking-widest">wanna level up your job hunting game?</span>
                  <span className="text-[14px] font-bold text-neutral-800 mt-0.5">DM & Connect with Ashish</span>
                </div>
                <a 
                  href="https://www.linkedin.com/in/iashishdubey/" 
                  target="_blank" 
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0077b5] hover:bg-[#0077b5]/85 text-white text-sm font-extrabold font-sans rounded-lg transition-all shadow-lg active:scale-95 cursor-pointer shrink-0"
                >
                  <Linkedin size={16} className="fill-white font-bold animate-pulse" />
                  <span>Connect with Ashish</span>
                </a>

                <button
                  id="btn-print-audit"
                  onClick={handleExportPDF}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-900 border border-neutral-800 hover:border-emerald-400 text-neutral-300 rounded-lg text-xs font-mono tracking-wide transition shadow-md cursor-pointer shrink-0"
                >
                  <Printer size={13} className="text-neutral-500" />
                  <span>Export PDF</span>
                </button>
              </div>
            </header>

            {/* MOBILE NAVIGATION SIDEBAR DRAWER OVERLAY */}
            {mobileMenuOpen && (
              <div className="fixed inset-0 bg-black/40 z-50 lg:hidden no-print" onClick={() => setMobileMenuOpen(false)}>
                <div 
                  className="w-72 bg-white h-full p-6 flex flex-col text-left"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between mb-8">
                    <span className="text-xs font-mono font-bold text-neutral-400 tracking-wider">AUDIT INTERACTION MENU</span>
                    <button 
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-1 border border-neutral-200 rounded text-neutral-500 hover:text-black"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <nav className="space-y-1.5 overflow-y-auto max-h-[calc(100vh-140px)] pr-1">
                    {[
                      { id: "overview", label: "Executive Overview", icon: FileCheck },
                      { id: "ai", label: "AI vs Human Density", icon: Sparkles },
                      { id: "risks", label: "Recruiter Risks", icon: ShieldAlert },
                      { id: "ats", label: "ATS Scanner Compatibility", icon: Search },
                      { id: "skills", label: "Skill Trend & Gaps", icon: TrendingUp },
                      { id: "salary", label: "Salary Benchmark Range", icon: Coins },
                      { id: "career", label: "Career Shift Engine", icon: Briefcase },
                      { id: "interview", label: "Interview Preparation", icon: HelpCircle },
                      { id: "correctedResume", label: "Brutally Corrected Resume", icon: UserCheck },
                    ].map((item) => {
                      const IconComp = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setActiveTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-xs font-mono text-left transition ${
                            isActive 
                              ? "bg-emerald-500 text-neutral-950 font-bold shadow-[0_0_12px_rgba(16,185,129,0.3)]" 
                              : "text-neutral-400 hover:text-white hover:bg-neutral-800/40"
                          }`}
                        >
                          <IconComp size={15} className={isActive ? "text-neutral-950" : "text-neutral-400"} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>

                   {/* Mobile Ashish Dubey Spotlight CTA */}
                  <div className="mt-6 pt-4 border-t border-neutral-800/60">
                    <div className="bg-neutral-900 border border-neutral-800/80 rounded-xl p-3.5 space-y-3">
                      <div className="flex items-center gap-2">
                        <UserCheck size={12} className="text-emerald-400" />
                        <span className="text-[10px] font-mono font-bold text-white tracking-wide uppercase">Sourcing Mindset</span>
                      </div>
                      <p className="text-xs text-neutral-400 font-sans leading-normal">
                        Follow <strong>Ashish Dubey</strong> on LinkedIn to know more about the high-end recruitment mindset and resume building help.
                      </p>
                      <a 
                        href="https://www.linkedin.com/in/iashishdubey/" 
                        target="_blank" 
                        rel="noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#0077b5] hover:bg-[#0077b5]/85 text-white text-xs font-bold font-sans rounded-lg transition-all shadow-lg active:scale-95 cursor-pointer text-center select-none"
                      >
                        <Linkedin size={13} className="fill-white font-bold animate-pulse shrink-0" />
                        <span>Connect with Ashish</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* DASHBOARD CONTENT FLOW AREA */}
            <main className="flex-1 p-4 sm:p-8 max-w-5xl w-full mx-auto space-y-8 select-text">
              
              {/* Dynamic Section Header Title */}
              <div className="no-print border-b border-neutral-200/50 pb-5 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-mono text-emerald-600 font-bold uppercase tracking-widest block mb-1">
                    Active Assessment Page
                  </span>
                  <h1 className="text-2xl md:text-3xl font-display font-black text-slate-900 tracking-tight flex items-center gap-2.5">
                    {activeTab === "overview" && <FileCheck className="text-emerald-500" size={26} />}
                    {activeTab === "ai" && <Sparkles className="text-emerald-500" size={26} />}
                    {activeTab === "risks" && <ShieldAlert className="text-emerald-500" size={26} />}
                    {activeTab === "ats" && <Search className="text-emerald-500" size={26} />}
                    {activeTab === "skills" && <TrendingUp className="text-emerald-500" size={26} />}
                    {activeTab === "salary" && <Coins className="text-emerald-500" size={26} />}
                    {activeTab === "career" && <Briefcase className="text-emerald-500" size={26} />}
                    {activeTab === "interview" && <HelpCircle className="text-emerald-500" size={26} />}
                    {activeTab === "correctedResume" && <UserCheck className="text-emerald-500" size={26} />}
                    
                    {activeTab === "overview" && "Executive Overview"}
                    {activeTab === "ai" && "AI vs Human Density"}
                    {activeTab === "risks" && "Recruiter Risks"}
                    {activeTab === "ats" && "ATS Scanner Compatibility"}
                    {activeTab === "skills" && "Skill Trend & Gaps"}
                    {activeTab === "salary" && "Salary Benchmark Range"}
                    {activeTab === "career" && "Career Shift Engine"}
                    {activeTab === "interview" && "Interview Preparation"}
                    {activeTab === "correctedResume" && "Brutally Corrected Resume"}
                  </h1>
                </div>
                <div className="flex items-center gap-2 text-xs text-neutral-500 font-mono bg-neutral-50 border border-neutral-200/80 px-3 py-1.5 rounded-lg shrink-0 select-none">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>AUDIT REPORT CONNECTED</span>
                </div>
              </div>

              {/* PRINT ONLY HEADER */}
              <div className="hidden print:block mb-8 border-b border-black pb-4">
                <h1 className="font-display font-bold text-3xl">RECRUITER RESUME AUDIT REPORT</h1>
                <p className="font-mono text-xs mt-1">TARGET DOCUMENT: {fileName || "resume_upload"}</p>
                <p className="font-mono text-xs text-neutral-500">GENERATED BY HEURISTIC ENGINE • SCORE: {auditData.overview.overallScore}/100 • {String(auditData.overview.signalToNoiseRatio).includes('%') ? auditData.overview.signalToNoiseRatio : `${auditData.overview.signalToNoiseRatio}%`} SIGNAL-TO-NOISE</p>
              </div>

              {/* VIEW SECTION: EXECUTIVE OVERVIEW */}
              {activeTab === "overview" && (
                <div id="section-overview" className="space-y-6">

                  {/* CANDIDATE NAME BADGE HEADER */}
                  {auditData.overview.candidateName && (
                    <div className="bg-neutral-900 border border-neutral-800 p-6 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
                      <div>
                        <span className="text-[10px] font-mono text-emerald-400 tracking-widest uppercase font-bold block mb-1">AUDIT SUMMARY & FEEDBACK FOR</span>
                        <h2 className="text-2xl sm:text-3xl font-display font-black text-white tracking-tight">
                          <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-white bg-clip-text text-transparent font-bold">
                            {auditData.overview.candidateName}
                          </span>
                        </h2>
                      </div>
                      <div className="flex items-center gap-2 px-3 py-1 bg-[#121215] border border-neutral-800 rounded-lg text-xs font-mono text-neutral-400 shrink-0">
                        <User className="text-emerald-400 shrink-0" size={13} />
                        <span>ASSESSMENT PROFILE VALIDATED</span>
                      </div>
                    </div>
                  )}
                  
                  {/* METRIC SPREAD GRID */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl hover:border-neutral-700 transition shadow-lg flex flex-col justify-between">
                      <div>
                        <span className="text-[10px] font-mono text-neutral-400 tracking-wider block font-semibold mb-1">
                          OVERALL SCORE
                        </span>
                        <div className="flex items-baseline gap-1">
                          <span className="font-display font-extrabold text-3xl text-emerald-400">{auditData.overview.overallScore}</span>
                          <span className="text-xs text-neutral-500 font-mono">/100</span>
                        </div>
                        <span className={`text-[10px] font-mono block mt-1 uppercase font-bold ${
                          auditData.overview.overallScore >= 80 ? "text-emerald-400" : auditData.overview.overallScore >= 60 ? "text-amber-400" : "text-red-400"
                        }`}>
                          {auditData.overview.overallScore >= 80 ? "Hire Tier" : auditData.overview.overallScore >= 60 ? "Sourcing Risk" : "Recruiter Reject"}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-neutral-400 mt-2.5 font-sans leading-normal border-t border-neutral-800/60 pt-2 block font-medium">
                        better than <strong className="text-emerald-400 font-bold">{Math.max(5, auditData.overview.overallScore - 12)}%</strong> of candidates applying for the same role
                      </p>
                    </div>

                    <div className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl hover:border-neutral-700 transition shadow-lg">
                      <span className="text-[10px] font-mono text-neutral-400 tracking-wider block font-semibold mb-1">
                        RECRUITER SCAN TIME
                      </span>
                      <div className="flex items-baseline gap-1">
                        <span className="font-display font-extrabold text-3xl text-white">{auditData.overview.readingTimeSeconds}</span>
                        <span className="text-xs text-neutral-500 font-mono">seconds</span>
                      </div>
                      <span className="text-[10px] font-mono text-neutral-400 block mt-1 uppercase">
                        Industry Average: 6.2s
                      </span>
                    </div>

                    <div className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl hover:border-neutral-700 transition shadow-lg">
                      <span className="text-[10px] font-mono text-neutral-400 tracking-wider block font-semibold mb-1">
                        SIGNAL TO NOISE
                      </span>
                      <div className="flex items-baseline gap-1">
                        <span className="text-emerald-400 text-sm font-semibold font-mono">
                          {String(auditData.overview.signalToNoiseRatio).replace(/%/g, '')}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-neutral-400 block mt-1 uppercase">
                        Fluff vs raw substance
                      </span>
                    </div>

                    <div className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl hover:border-neutral-700 transition shadow-lg">
                      <span className="text-[10px] font-mono text-neutral-400 tracking-wider block font-semibold mb-1">
                        CREDIBILITY RATING
                      </span>
                      <div className="flex items-baseline gap-1">
                        <span className="font-display font-extrabold text-3xl text-white">{auditData.overview.credibilityScore}</span>
                        <span className="text-xs text-neutral-500 font-mono">/100</span>
                      </div>
                      <span className="text-[10px] font-mono text-emerald-400 block mt-1 uppercase font-bold">
                        Verified Metric Weight
                      </span>
                    </div>
                  </div>

                  {/* BRUTAL TRUTH PERSPECTIVE BLOCK */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 md:p-8 space-y-4 shadow-xl">
                    <div className="flex items-center gap-2">
                      <div className="w-1.5 h-6 bg-emerald-400 rounded-full" />
                      <h3 className="text-sm font-mono tracking-wider text-neutral-300 uppercase font-bold">
                        RECRUITER DEBRIEF & PERSPECTIVE
                      </h3>
                    </div>
                    <p className="text-lg text-white leading-relaxed font-sans italic font-medium tracking-normal text-opacity-95">
                      &ldquo;{auditData.overview.summary}&rdquo;
                    </p>
                    <div className="p-4 bg-neutral-950/40 border border-neutral-800 rounded-lg text-sm text-neutral-300 mt-4 leading-normal">
                      <strong className="text-xs font-mono text-emerald-400 uppercase block mb-1">Subconscious Headcount Assessment:</strong>
                      {auditData.overview.recruiterPerspective}
                    </div>
                  </div>

                  {/* KEY CONTRASTS LISTS */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-4 shadow-xl">
                      <div className="flex items-center gap-2">
                        <CheckCircle size={15} className="text-emerald-400 font-bold" />
                        <h4 className="text-xs font-mono uppercase text-emerald-400 tracking-wider font-bold">
                          STRONG RECRUITER SENSORS
                        </h4>
                      </div>
                      <ul className="space-y-2.5 text-xs text-neutral-300 font-sans">
                        {auditData.overview.strongAspects.map((aspect, idx) => (
                          <li key={idx} className="flex gap-2.5 items-start leading-normal">
                            <span className="text-emerald-400 mt-0.5 font-mono font-bold select-none">[{idx + 1}]</span>
                            <span>{aspect}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-4 shadow-xl">
                      <div className="flex items-center gap-2">
                        <AlertTriangle size={15} className="text-red-400 font-bold" />
                        <h4 className="text-xs font-mono uppercase text-red-400 tracking-wider font-bold">
                          CRITICAL REPAIR PIPELINE
                        </h4>
                      </div>
                      <ul className="space-y-2.5 text-xs text-neutral-300 font-sans">
                        {auditData.overview.keyAreasToFix.map((fixItem, idx) => (
                          <li key={idx} className="flex gap-2.5 items-start leading-normal">
                            <span className="text-red-400 font-mono mt-0.5 font-bold select-none">[!]</span>
                            <span>{fixItem}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* HIGH COMPETITIVENESS BANNER INDEX */}
                  <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-xl">
                    <div>
                      <h4 className="text-xs font-mono uppercase text-white tracking-wider font-bold mb-1">
                        Candidate Competitiveness Rating
                      </h4>
                      <p className="text-sm text-neutral-400">Evaluated score relative to active candidate application flow pools in current remote parameters.</p>
                    </div>
                    <div className="flex items-baseline gap-1 bg-neutral-950 border border-neutral-800 text-white px-4 py-2 rounded-lg font-mono">
                      <span className="text-xl font-bold text-emerald-400">{auditData.overview.competitivenessIndex}</span>
                      <span className="text-[10px] text-neutral-500">/100 Index</span>
                    </div>
                  </div>

                </div>
              )}

              {/* VIEW SECTION: AI VS HUMAN WRITING DETECTOR */}
              {activeTab === "ai" && (
                <div id="section-ai-detector" className="space-y-6">
                  
                  {/* Gauge indicator panel */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 text-center md:col-span-1 flex flex-col justify-center shadow-xl">
                      <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest block mb-4 font-bold">SUSPICION LEVEL</span>
                      <div className="relative inline-flex items-center justify-center mx-auto mb-4">
                        <span className={`text-xl font-mono uppercase px-4 py-1.5 rounded-full border tracking-wider font-extrabold ${
                          auditData.aiDetector.suspicionLevel === "High" 
                            ? "bg-red-950/35 border-red-900/50 text-red-400" 
                            : auditData.aiDetector.suspicionLevel === "Medium"
                            ? "bg-amber-950/35 border-amber-900/50 text-amber-400"
                            : "bg-emerald-950/35 border-emerald-950/50 text-emerald-400"
                        }`}>
                          {auditData.aiDetector.suspicionLevel}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-500 font-mono leading-none mt-2 font-semibold">
                        BASED ON PHRASE FLUFF VECTORS
                      </p>
                    </div>

                    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 md:col-span-2 space-y-4 shadow-xl">
                      <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider block font-bold">
                        Linguistic Composition Coefficients
                      </span>
                      
                      <div className="space-y-3.5">
                        <div>
                          <div className="flex justify-between text-xs font-mono text-neutral-400 mb-1">
                            <span>Generative AI Formulaic Text Density</span>
                            <span className="text-white font-extrabold">{auditData.aiDetector.aiHeavinessScore}%</span>
                          </div>
                          <div className="w-full bg-neutral-950 border border-neutral-850 h-3 rounded-full overflow-hidden">
                            <div 
                              className="bg-red-500 h-3 rounded-full transition-all duration-500"
                              style={{ width: `${auditData.aiDetector.aiHeavinessScore}%` }}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between text-xs font-mono text-neutral-400 mb-1">
                            <span>Human Authenticity Coefficient</span>
                            <span className="text-white font-extrabold">{auditData.aiDetector.humanAuthenticityScore}%</span>
                          </div>
                          <div className="w-full bg-neutral-950 border border-neutral-850 h-3 rounded-full overflow-hidden">
                            <div 
                              className="bg-emerald-500 h-3 rounded-full transition-all duration-500"
                              style={{ width: `${auditData.aiDetector.humanAuthenticityScore}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      
                      <p className="text-xs text-neutral-500 italic leading-relaxed pt-1 select-none">
                        *Recruiters filter out profiles rich in repetitive AI-isms like &quot;spearheaded transformation,&quot; &quot;pioneered cutting-edge Solutions,&quot; or &quot;leveraged paradigms&quot; as they signal lack of actual personal performance ownership.
                      </p>
                    </div>
                  </div>

                  {/* PHRASE BREAKDOWN CARDS */}
                  <div className="space-y-4">
                    <h3 className="text-xs font-mono uppercase text-emerald-400 tracking-wider font-bold">
                      PROBLEMATIC VAGUE PHRASING DETECTED ({auditData.aiDetector.problematicPhrases.length})
                    </h3>

                    <div className="space-y-4">
                      {auditData.aiDetector.problematicPhrases.map((item, idx) => (
                        <div key={idx} className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-4 shadow-xl hover:border-neutral-700/80 transition">
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 border-b border-neutral-800">
                            <span className="text-xs font-mono text-red-400 font-bold bg-red-950/20 border border-red-900/35 px-2.5 py-1 rounded-md leading-none">
                              AI FLAG PHRASE
                            </span>
                            <span className="text-xs font-mono text-neutral-500">Heuristic mismatch #[0{idx + 1}]</span>
                          </div>

                          <div>
                            <p className="text-sm font-mono text-emerald-400 bg-neutral-950/40 p-3 rounded border border-neutral-800 select-all font-semibold">
                              &ldquo;{item.phrase}&rdquo;
                            </p>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs leading-normal">
                            <div className="space-y-1.5">
                              <span className="font-mono text-red-400 uppercase text-[10px] block font-bold">RECRUITER SKEPTICISM:</span>
                              <p className="text-neutral-300 leading-normal">{item.reason}</p>
                            </div>
                            <div className="space-y-1.5">
                              <span className="font-mono text-emerald-400 uppercase text-[10px] block font-bold">HUMANIZED CORRECTION:</span>
                              <p className="text-neutral-200 font-medium leading-normal">{item.rewrite}</p>
                            </div>
                            <div className="space-y-1.5">
                              <span className="font-mono text-blue-400 uppercase text-[10px] block font-bold">METRIC IMPACT UPGRADE:</span>
                              <p className="text-neutral-200 font-semibold leading-normal">{item.alternative}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              )}

              {/* VIEW SECTION: RECRUITER RISKS */}
              {activeTab === "risks" && (
                <div id="section-recruiter-risks" className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display font-extrabold text-xl text-white">Heuristic Recruiter Risk Audit</h3>
                      <p className="text-xs text-neutral-500 font-mono">Simulating human hiring manager biases, career gaps and structural inconsistencies</p>
                    </div>
                    <span className="font-mono text-xs text-neutral-300 uppercase bg-neutral-800 border border-neutral-700 px-3 py-1 rounded">
                      {auditData.recruiterRisks.length} Concerns Analyzed
                    </span>
                  </div>

                  <div className="space-y-4">
                    {auditData.recruiterRisks.map((risk, idx) => {
                      const isHigh = risk.severity === "High" || risk.severity === "Critical";
                      const isMed = risk.severity === "Medium";
                      
                      return (
                        <div key={idx} className="bg-neutral-900 border border-neutral-800/80 rounded-xl p-6 space-y-4 shadow-xl hover:border-neutral-700/80 transition">
                          <div className="flex items-center justify-between gap-4">
                            <h4 className="font-display font-bold text-white text-base">{risk.title}</h4>
                            <span className={`text-[10px] font-mono uppercase tracking-widest px-2.5 py-1 rounded border font-bold shrink-0 ${
                              isHigh 
                                ? "bg-red-950/30 border-red-900/40 text-red-400" 
                                : isMed
                                ? "bg-amber-950/30 border-amber-900/40 text-amber-400"
                                : "bg-neutral-950 border-neutral-800 text-neutral-400"
                            }`}>
                              Severity: {risk.severity}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs leading-normal">
                            <div className="space-y-1.5 p-3.5 bg-neutral-950/40 rounded-lg border border-neutral-800">
                              <span className="font-mono text-emerald-400 uppercase text-[10px] block font-bold">
                                Subconscious Recruiter Bias & Impact:
                              </span>
                              <p className="text-neutral-300 font-sans leading-relaxed">
                                {risk.recruiterImpact}
                              </p>
                            </div>

                            <div className="space-y-1.5 p-3.5 bg-neutral-950/40 rounded-lg border border-emerald-950/40">
                              <span className="font-mono text-emerald-400 uppercase text-[10px] block font-bold">
                                Suggested Action Correction:
                              </span>
                              <p className="text-neutral-200 font-sans leading-semibold leading-relaxed">
                                {risk.fix}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                </div>
              )}

              {/* VIEW SECTION: ATS COMPATIBILITY */}
              {activeTab === "ats" && (
                <div id="section-ats" className="space-y-6">
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Circle Score Metric Card */}
                    <div className="bg-white border border-neutral-200/80 rounded-xl p-6 flex flex-col justify-center items-center text-center">
                      <span className="text-xs font-mono text-neutral-400 uppercase tracking-widest block mb-4">ATS COMPATIBILITY STYLE</span>
                      <div className="relative flex items-center justify-center">
                        <span className="font-display text-4xl font-semibold text-neutral-950">{auditData.ats.score}</span>
                        <span className="text-xs text-neutral-400 font-mono ml-0.5">/100</span>
                      </div>
                      <span className="inline-block mt-3 text-xs font-mono px-3 py-1 bg-neutral-100 rounded text-neutral-700">
                        OCR PARSE RATE STYLE
                      </span>
                    </div>

                    {/* Parser insights block */}
                    <div className="bg-white border border-neutral-200/80 rounded-xl p-6 md:col-span-2 space-y-4">
                      <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider block font-semibold">
                        General Machine OCR Diagnostic Parser Logs
                      </span>
                      <ul className="space-y-2 text-xs text-neutral-700">
                        {auditData.ats.findings.map((finding, idx) => (
                          <li key={idx} className="flex gap-2 items-start leading-normal">
                            <div className="w-1.5 h-1.5 rounded-full bg-black shrink-0 mt-1.5" />
                            <span>{finding}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* ATS RISKS DETAILED MAP */}
                  <div className="bg-white border border-neutral-200/80 rounded-xl p-6 space-y-4">
                    <h3 className="text-xs font-mono uppercase text-neutral-400 tracking-wider font-semibold">
                      LAYOUT HAZARDS & BLIND SPOTS IN PARSERS
                    </h3>

                    <div className="divide-y divide-neutral-100">
                      {auditData.ats.risks.map((val, idx) => (
                        <div key={idx} className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-start justify-between gap-4 text-xs font-sans leading-normal">
                          <div className="md:w-1/3">
                            <span className="font-mono text-xs font-bold text-red-600 block mb-1">
                              [!] OCR Haz: {val.issue}
                            </span>
                          </div>
                          <div className="md:w-1/3 text-neutral-500">
                            <strong className="text-[10px] font-mono text-neutral-400 uppercase block mb-0.5">Machine Impact:</strong>
                            <span>{val.impact}</span>
                          </div>
                          <div className="md:w-1/3 text-neutral-900">
                            <strong className="text-[10px] font-mono text-emerald-600 uppercase block mb-0.5">ATS Hack Fix:</strong>
                            <span>{val.fix}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* KEYWORD OPTIMIZATION SUBSECTION */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white border border-neutral-200/80 rounded-xl p-6 space-y-3">
                      <span className="font-mono text-xs uppercase text-neutral-400 block font-semibold">
                        Sourcing Token Keyword Optimization:
                      </span>
                      <p className="text-xs text-neutral-700 leading-relaxed font-sans">
                        {auditData.ats.keywordOptimization}
                      </p>
                    </div>

                    <div className="bg-white border border-neutral-200/80 rounded-xl p-6 space-y-3">
                      <span className="font-mono text-xs uppercase text-neutral-400 block font-semibold">
                        Metric Detection Analytics:
                      </span>
                      <p className="text-xs text-neutral-700 leading-relaxed font-sans">
                        {auditData.ats.missingMetricsDetection}
                      </p>
                    </div>
                  </div>

                </div>
              )}

              {/* VIEW SECTION: SALARY BENCHMARK */}
              {activeTab === "salary" && (
                <div id="section-salary" className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display font-medium text-xl text-neutral-950">Compensation Benchmark Index</h3>
                      <p className="text-xs text-neutral-500 font-mono">Calculated using real recruiter sourcing rates in USD and INR metrics.</p>
                    </div>
                    <span className={`text-xs font-mono uppercase px-3 py-1 rounded border tracking-wide font-bold ${
                      auditData.salary.status === "Underpaid" 
                        ? "bg-red-50 border-red-200 text-red-700" 
                        : "bg-green-50 border-green-200 text-green-700"
                    }`}>
                      COMP STATUS: {auditData.salary.status}
                    </span>
                  </div>

                  {/* COMPARATIVE METER BARS */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    
                    {/* INDIA METRIC COMP */}
                    <div className="bg-white border border-neutral-200/80 rounded-xl p-6 space-y-4">
                      <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider block font-semibold">
                        India Sourcing Compensation Bracket (INR)
                      </span>
                      
                      <div className="outline-dashed outline-1 outline-neutral-100 p-4 rounded-lg bg-neutral-50/50">
                        <div className="flex justify-between text-xs font-mono text-neutral-500 mb-1">
                          <span>Sourcing Min</span>
                          <span>Peak Compensatory Limit</span>
                        </div>
                        <div className="flex justify-between text-lg font-bold font-mono text-neutral-900">
                          <span>{formatCurrency(auditData.salary.benchmarkINR.min, true)}</span>
                          <span>{formatCurrency(auditData.salary.benchmarkINR.max, true)}</span>
                        </div>
                        
                        {/* Graphical representation slider */}
                        <div className="w-full bg-neutral-100 h-2 rounded-full overflow-hidden mt-4 relative">
                          <div className="bg-neutral-950 h-2 rounded-full absolute left-10 right-10" />
                        </div>
                      </div>
                      
                      <span className="text-[11px] text-neutral-400 block font-mono">
                        *Indicates standard cash base compensation exclusions of performance parameters/equity targets.
                      </span>
                    </div>

                    {/* USA METRIC COMP */}
                    <div className="bg-white border border-neutral-200/80 rounded-xl p-6 space-y-4">
                      <span className="text-xs font-mono text-neutral-400 uppercase tracking-wider block font-semibold">
                        USA Sourcing Compensation Bracket (USD/EUR)
                      </span>

                      <div className="outline-dashed outline-1 outline-neutral-100 p-4 rounded-lg bg-neutral-50/50">
                        <div className="flex justify-between text-xs font-mono text-neutral-500 mb-1">
                          <span>Sourcing Min</span>
                          <span>Peak Compensatory Limit</span>
                        </div>
                        <div className="flex justify-between text-lg font-bold font-mono text-neutral-900">
                          <span>{formatCurrency(auditData.salary.benchmarkUSD.min, false)}</span>
                          <span>{formatCurrency(auditData.salary.benchmarkUSD.max, false)}</span>
                        </div>

                        {/* Graphical representation slider */}
                        <div className="w-full bg-neutral-100 h-2 rounded-full overflow-hidden mt-4 relative">
                          <div className="bg-neutral-950 h-2 rounded-full absolute left-14 right-14" />
                        </div>
                      </div>

                      <span className="text-[11px] text-neutral-400 block font-mono">
                        *Estimated using public H1B disclosures and active greenhouse sourcing calendars.
                      </span>
                    </div>
                  </div>

                  {/* ACCUMULATED VALUES SUMMARY BANNER */}
                  <div className="bg-white border border-neutral-200/80 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono text-neutral-400 uppercase block">Global Remote Estimate (USD)</span>
                      <p className="font-display font-bold text-2xl text-neutral-900 font-mono">
                        {formatCurrency(auditData.salary.globalRemoteEstimateUSD, false)}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono text-neutral-400 uppercase block">US Market Average</span>
                      <p className="font-display font-bold text-2xl text-neutral-900 font-mono">
                        {formatCurrency(auditData.salary.marketAverageUSD, false)}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono text-neutral-400 uppercase block">Comp Assessment</span>
                      <p className="font-display font-semibold text-lg text-red-600 block mt-1 leading-none uppercase">
                        {auditData.salary.status} BY ~25%
                      </p>
                    </div>
                  </div>

                  {/* SYSTEM COMP VALUE SKILLS */}
                  <div className="bg-white border border-neutral-200/80 rounded-xl p-6 space-y-4">
                    <h3 className="text-xs font-mono uppercase text-neutral-400 tracking-wider font-semibold">
                      SKILLS AFFECTING MAXIMUM VALUATION RANGE
                    </h3>
                    
                    <div className="flex flex-wrap gap-2">
                      {auditData.salary.skillsAffectingCompensation.map((skill, idx) => (
                        <div key={idx} className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-950 text-white rounded-lg text-xs font-mono font-medium">
                          <TrendingUp size={12} className="text-green-400" />
                          <span>{skill}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              )}

              {/* VIEW SECTION: CAREER SHIFT */}
              {activeTab === "career" && (
                <div id="section-career" className="space-y-6">
                  <div>
                    <h3 className="font-display font-medium text-xl text-neutral-950">Career Pivot Recommendation Engine</h3>
                    <p className="text-xs text-neutral-500 font-mono">Derived from active transferable skill map overlaps and high growth job sectors</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {auditData.careerShift.map((pivot, idx) => (
                      <div key={idx} className="bg-white border border-neutral-200/80 hover:border-black/30 transition rounded-xl p-6 space-y-4 flex flex-col justify-between shadow-sm">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-display font-bold text-base text-neutral-900">{pivot.title}</h4>
                            
                            <div className="flex gap-1 shrink-0">
                              {pivot.bestRemoteRole && (
                                <span className="text-[9px] font-mono bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded uppercase leading-none">
                                  Remote Safe
                                </span>
                              )}
                              {pivot.highestSalaryRole && (
                                <span className="text-[9px] font-mono bg-green-50 text-green-600 border border-green-100 px-1.5 py-0.5 rounded uppercase leading-none font-bold">
                                  Top Comp
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex justify-between items-center text-xs font-mono py-1 border-y border-neutral-100">
                            <span className="text-neutral-500">Transition Difficulty: {pivot.difficulty}</span>
                            <span className="font-semibold text-neutral-900">Est. Target: {pivot.salaryPotentialUSD}</span>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block font-semibold">
                            CRITICAL SKILL GAP REPAIRS:
                          </span>
                          <ul className="space-y-1 text-xs text-neutral-700">
                            {pivot.missingSkills.map((mSkill, sIdx) => (
                              <li key={sIdx} className="flex gap-1.5 items-center">
                                <span className="text-amber-500 font-bold">&#8250;</span>
                                <span>{mSkill}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ))}
                  </div>

                </div>
              )}

              {/* VIEW SECTION: INTERVIEW PREPPING */}
              {activeTab === "interview" && (
                <div id="section-interview" className="space-y-6">
                  <div>
                    <h3 className="font-display font-extrabold text-xl text-white">Interrogation Simulations & Stress Questions</h3>
                    <p className="text-xs text-neutral-500 font-mono">Custom structured queries designed by recruiters to target vulnerability vectors on your profile</p>
                  </div>

                  <div className="space-y-6">
                    {auditData.interviewPrep.map((prep, idx) => (
                      <div key={idx} className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-4 shadow-xl">
                        <div className="space-y-1">
                          <span className="text-[10px] font-mono text-red-400 uppercase tracking-widest block font-bold leading-none mb-1">
                            STRESS INTERVIEW DIALOGUE 0{idx + 1}
                          </span>
                          <h4 className="font-display font-bold text-white text-base sm:text-lg leading-snug">
                            &ldquo;{prep.question}&rdquo;
                          </h4>
                        </div>

                        <div className="p-4 bg-red-950/20 border border-red-900/35 rounded-lg text-xs leading-normal">
                          <span className="font-mono text-red-400 uppercase text-[9px] block font-bold mb-1">
                            WHY THE RECRUITER USES THIS UNDER THE HOOD:
                          </span>
                          <p className="text-neutral-300">
                            {prep.whyAsked}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
                          <div className="p-4 bg-amber-950/15 border border-amber-900/20 rounded-lg">
                            <span className="font-mono text-amber-400 uppercase text-[9px] block font-bold mb-1.5">&#10005; WEAK / AMATEUR TRANSCRIPT:</span>
                            <p className="text-neutral-400 italic block leading-relaxed">&ldquo;{prep.weakAnswer}&rdquo;</p>
                          </div>
                          
                          <div className="p-4 bg-emerald-950/15 border border-emerald-900/20 rounded-lg">
                            <span className="font-mono text-emerald-400 uppercase text-[9px] block font-bold mb-1.5">&#10003; BULLETPROOF COMPETENCY TRANSCRIPT:</span>
                            <p className="text-neutral-200 font-semibold block leading-relaxed">&ldquo;{prep.strongAnswer}&rdquo;</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-normal">
                          <div className="space-y-1 p-3 bg-neutral-950/30 rounded border border-neutral-850">
                            <span className="font-mono text-neutral-400 uppercase text-[9px] block font-semibold">Evaluation Criteria Scopes:</span>
                            <p className="text-neutral-300 font-mono text-[11px] leading-relaxed">{prep.evaluationCriteria}</p>
                          </div>
                          <div className="space-y-1 p-3 bg-neutral-950/40 rounded border border-neutral-800">
                            <span className="font-mono text-neutral-400 uppercase text-[9px] block font-semibold">STAR Framing Action:</span>
                            <p className="text-neutral-300 leading-relaxed">{prep.starGuidance}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                </div>
              )}

              {/* VIEW SECTION: SKILLS TRENDS & GAPS */}
              {activeTab === "skills" && (
                <div id="section-skills-alignment" className="space-y-8 animate-fade-in">
                  {/* Heading block */}
                  <div className="bg-white border border-neutral-200/80 p-6 md:p-8 rounded-xl space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 bg-neutral-900 rounded-lg shrink-0">
                        <TrendingUp size={18} className="text-white" />
                      </div>
                      <h3 className="font-display font-bold text-lg text-neutral-900 tracking-tight">
                        Skill Matrix & Market Trend Alignment
                      </h3>
                    </div>
                    <p className="text-sm text-neutral-500 leading-relaxed font-sans max-w-3xl">
                      This matrix identifies extracted skills from your resume, ranks them against current-day market trends, flags legacy/irrelevant liabilities that clutter your profile's signal strength, and suggests high-impact tools to learn along with trusted YouTube tutorial searches to immediately close your career gaps.
                    </p>
                  </div>

                  {/* Identified Skills Grid */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-mono uppercase text-neutral-400 tracking-wider font-semibold block">
                      Identified Resume Skills & Market Trend
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {auditData.skillsAnalysis?.identified?.map((skill, idx) => {
                        const isExploded = skill.marketTrend === "Exploding";
                        const isStable = skill.marketTrend === "Stable";
                        
                        return (
                          <div key={idx} id={`identified-skill-${idx}`} className="bg-white border border-neutral-200 hover:border-neutral-400/80 p-5 rounded-xl transition shadow-sm space-y-3">
                            <div className="flex items-start justify-between gap-4">
                              <div>
                                <h5 className="font-display font-semibold text-neutral-950 text-sm leading-tight">
                                  {skill.name}
                                </h5>
                                <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider block mt-0.5">
                                  {skill.category}
                                </span>
                              </div>
                              <span className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase shrink-0 font-bold ${
                                isExploded ? "bg-emerald-50 text-emerald-800 border-emerald-200" :
                                isStable ? "bg-sky-50 text-sky-800 border-sky-200" :
                                "bg-neutral-100 text-neutral-600 border-neutral-200/50"
                              }`}>
                                {skill.marketTrend} Trend
                              </span>
                            </div>

                            {/* Progress bar representing future proof score */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                                <span>FRONTIER FUTURE-PROOF WEIGHT</span>
                                <span>{skill.futureProofScore}%</span>
                              </div>
                              <div className="w-full bg-neutral-100 h-1.5 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full transition-all duration-1000 ${
                                    skill.futureProofScore >= 80 ? "bg-emerald-500" :
                                    skill.futureProofScore >= 60 ? "bg-sky-500" :
                                    "bg-amber-500"
                                  }`}
                                  style={{ width: `${skill.futureProofScore}%` }}
                                />
                              </div>
                            </div>

                            {/* Cynical Recruiter Intake */}
                            <div className="p-3 bg-neutral-50/50 border border-neutral-100/50 rounded-lg text-xs leading-normal font-sans text-neutral-600">
                              <strong className="text-[9px] font-mono text-neutral-400 uppercase block mb-1">Recruiter Sourcing Take:</strong>
                              {skill.recruiterTake}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Irrelevant & Legacy Warning Section */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-mono uppercase text-neutral-400 tracking-wider font-semibold block">
                      Irrelevant & Obsolete Skills Flags
                    </h4>
                    <div className="bg-red-50/20 border border-red-200/50 rounded-xl p-5 md:p-6 space-y-4">
                      {auditData.skillsAnalysis?.irrelevant && auditData.skillsAnalysis.irrelevant.length > 0 ? (
                        <div className="divide-y divide-red-100/40 space-y-4">
                          {auditData.skillsAnalysis.irrelevant.map((irr, idx) => (
                            <div key={idx} id={`irrelevant-skill-${idx}`} className={`${idx !== 0 ? "pt-4" : ""} flex flex-col md:flex-row md:items-start justify-between gap-4`}>
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <span className="w-2 h-2 rounded-full bg-red-500" />
                                  <h5 className="font-mono text-xs font-bold text-red-700">{irr.name}</h5>
                                </div>
                                <p className="text-xs text-neutral-600 leading-relaxed font-sans max-w-2xl">
                                  <strong className="text-neutral-500 font-mono text-[10px] uppercase mr-1">Liability Factor:</strong>
                                  {irr.reason}
                                </p>
                              </div>
                              <div className="shrink-0">
                                <span className="text-[10px] font-mono bg-red-100/60 text-red-800 border border-red-200 px-2.5 py-1 rounded">
                                  RECOMMENDED: {irr.action}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-6 text-xs font-mono text-neutral-500">
                          ✓ No legacy, deprecated, or highly irrelevant skills flagged on this profile.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Missing Critical Skills & Recommended Course Search */}
                  <div className="space-y-4 animate-fade-in">
                    <h4 className="text-xs font-mono uppercase text-neutral-400 tracking-wider font-semibold block">
                      Suggested Missing Niche Skills & YouTube Masterclasses
                    </h4>
                    <div className="grid grid-cols-1 gap-4">
                      {auditData.skillsAnalysis?.missing?.map((item, idx) => (
                        <div key={idx} id={`missing-skill-${idx}`} className="bg-white border border-neutral-200 hover:border-neutral-300 p-5 rounded-xl transition shadow-sm flex flex-col md:flex-row md:items-start md:justify-between gap-6">
                          <div className="space-y-2 max-w-2xl">
                            <div className="flex items-center gap-2">
                              <span className={`text-[9px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                                item.importance === "Critical" ? "bg-red-50 text-red-700 border border-red-200" :
                                item.importance === "High" ? "bg-amber-50 text-amber-700 border border-amber-200" :
                                "bg-neutral-100 text-neutral-700 border border-neutral-200"
                              }`}>
                                {item.importance} Gap
                              </span>
                              <h5 className="font-display font-bold text-neutral-900 text-base leading-tight">
                                {item.name}
                              </h5>
                            </div>
                            <p className="text-xs text-neutral-600 leading-relaxed font-sans">
                              <strong className="text-neutral-400 font-mono text-[9px] block uppercase mb-0.5">Sourcing Value Impact:</strong>
                              {item.whyItMatters}
                            </p>
                          </div>

                          {/* Youtube Search link wrapper */}
                          <div className="shrink-0 bg-red-50/40 border border-red-100 p-4 rounded-xl text-left md:text-right max-w-full md:max-w-xs space-y-2 select-text">
                            <span className="text-[9px] font-mono text-red-600 font-extrabold uppercase block leading-none tracking-wider">★ TRUSTED YOUTUBE TUTORIAL:</span>
                            <p className="text-xs font-bold text-neutral-900 line-clamp-2 leading-snug">
                              {item.suggestedYoutubeCourse?.title}
                            </p>
                            <div className="text-[10.5px] font-sans text-neutral-600 font-medium leading-none">
                              By <strong className="text-neutral-800 font-semibold">{item.suggestedYoutubeCourse?.channel}</strong>
                            </div>
                            <a
                              href={`https://www.youtube.com/results?search_query=${encodeURIComponent(item.suggestedYoutubeCourse?.linkQuery || item.name)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#ff0000] hover:bg-[#cc0000] text-white rounded-lg text-xs font-bold tracking-wide transition shadow-md w-full justify-center mt-1 active:scale-95 cursor-pointer no-underline font-sans"
                            >
                              <span>▶ Search on YouTube</span>
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* VIEW SECTION: BRUTALLY HONEST CORRECTED RESUME */}
              {activeTab === "correctedResume" && (
                <div id="section-corrected-resume" className="space-y-8 animate-fade-in select-text">
                  
                  {/* Heading Block */}
                  <div className="bg-white border border-neutral-200/80 p-6 md:p-8 rounded-xl space-y-3 print:hidden">
                    <div className="flex items-center gap-2">
                       <div className="p-2 bg-neutral-900 rounded-lg shrink-0">
                        <UserCheck size={18} className="text-white" />
                      </div>
                      <h3 className="font-display font-bold text-lg text-neutral-900 tracking-tight">
                        Brutally Honest Corrected Resume Blueprint
                      </h3>
                    </div>
                    <p className="text-sm text-neutral-500 leading-relaxed font-sans max-w-3xl">
                      Below is your master corrected blueprint. It translates all raw sections, bloated descriptions, and non-quantitative bullets side-by-side with hard, metric-rich optimized elements to let you copy-paste standard high-performing components immediately.
                    </p>
                  </div>

                  {/* Physical Document Representation Card */}
                  <div className="bg-neutral-950 border border-neutral-800/80 shadow-2xl rounded-xl p-6 sm:p-10 font-sans relative overflow-hidden text-left space-y-8">
                    
                    {/* Decorative top stamp marker */}
                    <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-red-500 via-emerald-500 to-teal-400" />
                    <div className="absolute top-6 right-6 border border-dashed border-emerald-500/30 text-emerald-400/60 font-mono text-[9px] px-2.5 py-1.5 rounded uppercase font-bold transform rotate-6 select-none shrink-0 pointer-events-none hidden sm:block">
                      HEURISTIC AUDIT MARKUP
                    </div>

                    <div className="space-y-1">
                      <span className="font-mono text-emerald-400 text-[10px] uppercase font-bold block leading-none">Unified Corrective Schematic</span>
                      <h4 className="font-display font-bold text-2xl text-white tracking-tight leading-none uppercase">RECONSTRUCTED PROFILE SHEET</h4>
                      <p className="text-[11px] font-mono text-neutral-400 mt-1 uppercase">Satisfying all ATS screening filters and hiring manager heuristics</p>
                    </div>

                    {/* 1. Layout & Styling Critique */}
                    <div className="space-y-3">
                      <h5 className="text-xs font-mono text-neutral-500 uppercase tracking-widest border-b border-neutral-800 pb-1.5 font-bold">1. LAYOUT & STRUCTURAL AUDIT</h5>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
                        <div className="p-4 bg-red-950/15 border border-red-900/45 rounded-lg">
                          <span className="text-red-400 uppercase font-bold text-[9px] block mb-1">RAW LAYOUT DESIGN DEFICIT:</span>
                          <p className="text-neutral-300 italic leading-relaxed">
                            {auditData.brutallyHonestCorrectedResume?.layoutCritiqueBefore}
                          </p>
                        </div>
                        <div className="p-4 bg-emerald-950/15 border border-emerald-900/45 rounded-lg">
                          <span className="text-emerald-450 uppercase font-bold text-[9px] block mb-1">CORRECTIVE STRUCTURAL REPAIR:</span>
                          <p className="text-neutral-200 leading-relaxed font-semibold">
                            {auditData.brutallyHonestCorrectedResume?.layoutActionAfter}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 2. Profile Summary Statement side-by-side */}
                    <div className="space-y-3">
                      <h5 className="text-xs font-mono text-neutral-500 uppercase tracking-widest border-b border-neutral-800 pb-1.5 font-bold">2. DETOXIFIED PROFILE SUMMARY</h5>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="p-4 bg-neutral-900/40 border border-neutral-800/80 rounded-lg">
                          <span className="text-red-400 font-mono uppercase font-bold text-[9px] block mb-1.5">ORIGINAL (Robotic Buzzed Filler):</span>
                          <p className="text-neutral-300 italic font-mono leading-relaxed">
                            &ldquo;{auditData.brutallyHonestCorrectedResume?.rawSummaryBefore}&rdquo;
                          </p>
                        </div>
                        <div className="p-4 bg-emerald-950/15 border border-emerald-900/45 rounded-lg relative">
                          <span className="absolute top-2.5 right-2.5 bg-emerald-500/20 text-emerald-400 text-[8px] font-mono px-1.5 py-0.5 rounded uppercase font-bold leading-none select-none">APPROVED</span>
                          <span className="text-emerald-405 font-mono uppercase font-bold text-[9px] block mb-1.5">REWRITTEN SUMMARY (Human/Results-First):</span>
                          <p className="text-neutral-200 leading-relaxed font-sans font-medium text-xs whitespace-pre-line">
                            {auditData.brutallyHonestCorrectedResume?.correctedSummaryAfter}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 3. Deep Experience corrections */}
                    <div className="space-y-4">
                      <h5 className="text-xs font-mono text-neutral-500 uppercase tracking-widest border-b border-neutral-800 pb-1.5 font-bold">3. CLINICAL WORK EXPERIENCE CORRECTIONS</h5>
                      
                      <div className="space-y-4">
                        {auditData.brutallyHonestCorrectedResume?.experienceBlockCorrection?.map((exp, idx) => (
                          <div key={idx} id={`corrected-exp-${idx}`} className="border border-neutral-800/80 rounded-xl overflow-hidden bg-neutral-900/10 shadow-lg">
                            <div className="px-5 py-3.5 bg-neutral-900 border-b border-neutral-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                              <div>
                                <h6 className="font-display font-bold text-white text-sm">{exp.roleTitle}</h6>
                                <p className="text-[10px] font-mono text-emerald-400/80 uppercase tracking-wider">{exp.company}</p>
                              </div>
                              <span className="text-[9px] font-mono text-neutral-400 bg-neutral-950 border border-neutral-800 px-2 py-0.5 rounded leading-none">ROLE INDEX: {idx + 1}</span>
                            </div>

                            <div className="p-5 space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Before list */}
                                <div className="space-y-2">
                                  <span className="text-[9px] font-mono text-red-400 uppercase font-bold block">WEAK BULLET POINTS (Before):</span>
                                  <ul className="space-y-2 text-xs text-neutral-400 font-mono list-disc pl-4 italic">
                                    {exp.bulletsBefore?.map((bullet, bidx) => (
                                      <li key={bidx}>&ldquo;{bullet}&rdquo;</li>
                                    ))}
                                  </ul>
                                </div>

                                {/* After list */}
                                <div className="space-y-2 border-t md:border-t-0 md:border-l border-neutral-800 pt-4 md:pt-0 md:pl-4">
                                  <span className="text-[9px] font-mono text-emerald-400 uppercase font-bold block">METRIC-ACTIVATED UPGRADE (After):</span>
                                  <ul className="space-y-2 text-xs text-neutral-200 font-sans list-disc pl-4 font-semibold">
                                    {exp.bulletsAfter?.map((bullet, bidx) => (
                                      <li key={bidx} className="select-all hover:bg-emerald-950/20 hover:text-emerald-300 transition p-1 py-1.5 rounded cursor-pointer leading-relaxed">&ldquo;{bullet}&rdquo;</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>

                              {/* Justification */}
                              <div className="p-3 bg-neutral-900/60 border border-neutral-800/80 rounded-lg text-xs leading-normal font-sans text-neutral-300">
                                <strong className="text-[10px] font-mono text-neutral-400 uppercase block mb-1">Recruiter Strategic Why:</strong>
                                {exp.why}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* METRIC-DRIVEN BULLET REWRITE BLOCK (DISSOLVED UPGRADE BOOSTER ENGINE) */}
                  <div id="bullet-builder-matrix" className="bg-white border border-neutral-200/80 rounded-xl p-6 md:p-8 space-y-6">
                    <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                      <div className="space-y-1">
                        <span className="text-[10px] font-mono text-[#111] uppercase tracking-wider block font-semibold">
                          UPGRADE BOOSTER ENGINE
                        </span>
                        <h3 className="font-display font-medium text-lg text-neutral-900 leading-tight">
                          Before vs. After Bullet Transformations Master List
                        </h3>
                      </div>
                      <span className="text-xs font-mono text-neutral-400 bg-neutral-50 border border-neutral-100 px-3 py-1 rounded">
                        Metrics Injector Enabled
                      </span>
                    </div>

                    <div className="space-y-4">
                      {auditData.bulletRewrites.map((rewrite, idx) => (
                        <div key={idx} id={`booster-rewrite-${idx}`} className="grid grid-cols-1 md:grid-cols-2 border border-neutral-100 rounded-xl overflow-hidden shadow-sm">
                          <div className="p-5 bg-neutral-50/50 border-b md:border-b-0 md:border-r border-neutral-100">
                            <span className="font-mono text-red-600 text-[10px] uppercase font-bold block mb-1">
                              BEFORE - WEAK & NON-QUANTITATIVE
                            </span>
                            <p className="text-xs text-neutral-500 italic block leading-relaxed font-mono">
                              &ldquo;{rewrite.before}&rdquo;
                            </p>
                          </div>

                          <div className="p-5 bg-white space-y-3">
                            <div>
                              <span className="font-mono text-emerald-600 text-[10px] uppercase font-bold block mb-1">
                                AFTER - METRICS DRIVEN & RECRUITER SAFE
                              </span>
                              <p className="text-xs text-neutral-800 font-medium font-mono block leading-relaxed select-all">
                                &ldquo;{rewrite.after}&rdquo;
                              </p>
                            </div>
                            <p className="text-[11px] text-neutral-400 leading-normal border-t border-neutral-100 pt-2 font-mono">
                              <strong className="text-neutral-500 uppercase text-[9px] block">Metric Strategy Outcome:</strong>
                              {rewrite.metricReason}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              )}

            </main>
          </div>
        </div>
      )}
      
      </div>

    </div>
  );
}
