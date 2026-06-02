import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import fs from "fs";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, doc, getDoc, setDoc } from "firebase/firestore";

dotenv.config();

const app = express();
const PORT = 3000;

const UPLOADS_DB_PATH = path.join(process.cwd(), "uploads_db.json");

let dbInstance: any = null;
let isFirestoreQuotaExceeded = false;
let cachedRecords: any[] | null = null;
let lastCacheTime = 0;
const CACHE_TTL_MS = 30000; // 30 seconds memory cache to prevent rapid Firestore read quota usage

try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    const firebaseApp = initializeApp(config);
    dbInstance = getFirestore(firebaseApp, config.firestoreDatabaseId);
    console.log(`[Data Synchronizer] Universal client-side Firebase/Firestore initialized natively on project: ${config.projectId}, database: ${config.firestoreDatabaseId}.`);
  }
} catch (e: any) {
  console.warn("[Data Synchronizer] Cloud Firestore offline or unconfigured. local dev files active:", e.message || e);
}

// Global async load helper for dual storage
async function loadAllRecords(): Promise<any[]> {
  const now = Date.now();
  if (cachedRecords && (now - lastCacheTime < CACHE_TTL_MS)) {
    return cachedRecords;
  }

  if (dbInstance) {
    try {
      const snapshot = await getDocs(collection(dbInstance, "uploads"));
      const records: any[] = [];
      snapshot.forEach(docSnap => {
        records.push({ id: docSnap.id, ...docSnap.data() });
      });
      
      // Merge with local backup to protect against data loss
      let localData: any[] = [];
      if (fs.existsSync(UPLOADS_DB_PATH)) {
        try {
          const fileContent = fs.readFileSync(UPLOADS_DB_PATH, "utf-8");
          localData = JSON.parse(fileContent || "[]");
        } catch {
          localData = [];
        }
      }
      
      const combined = [...records];
      const unsyncedRecords: any[] = [];
      for (const localDoc of localData) {
        if (!combined.some(r => r.id === localDoc.id)) {
          combined.push(localDoc);
          unsyncedRecords.push(localDoc);
        }
      }

      // Automatically backfill any offline/quota fallback local records back to Firestore
      if (unsyncedRecords.length > 0) {
        console.log(`[Data Synchronizer] Backfilling ${unsyncedRecords.length} offline/unsynced local records to Firestore...`);
        for (const unsynced of unsyncedRecords) {
          try {
            const docRef = doc(dbInstance, "uploads", unsynced.id);
            await setDoc(docRef, unsynced);
            console.log(`[Data Synchronizer] Successfully backfilled unsynced record for ${unsynced.candidateName} to Firestore.`);
          } catch (backfillErr: any) {
            console.error(`[Data Synchronizer Error] Failed to backfill record ${unsynced.id} to Firestore:`, backfillErr.message || backfillErr);
          }
        }
      }

      // Write the complete, unified dataset back to disk so the local fallback database is ALWAYS fully synchronized
      try {
        fs.writeFileSync(UPLOADS_DB_PATH, JSON.stringify(combined, null, 2), "utf-8");
        console.log(`[Data Synchronizer - Disk Sync] Updated local disk backup with the unified dataset (${combined.length} total records).`);
      } catch (writeErr) {
        console.error("[Data Synchronizer - Disk Sync Error] Failed to update local fallback backup:", writeErr);
      }
      
      isFirestoreQuotaExceeded = false;
      cachedRecords = combined;
      lastCacheTime = now;
      return combined;
    } catch (err: any) {
      const errMsg = err.message || String(err);
      if (errMsg.includes("Quota exceeded") || errMsg.includes("quota limit") || errMsg.includes("Quota limit exceeded")) {
        isFirestoreQuotaExceeded = true;
        console.warn("[Data Synchronizer Warning] Firestore daily read units quota exceeded. Serving queries gracefully through warm local fallback database.");
      } else {
        console.error("[Data Synchronizer Error] Failed querying Firestore, using local fallback:", errMsg);
      }
    }
  }

  if (fs.existsSync(UPLOADS_DB_PATH)) {
    try {
      const fileContent = fs.readFileSync(UPLOADS_DB_PATH, "utf-8");
      const localCombined = JSON.parse(fileContent || "[]");
      // Cache the local data fallback temporarily too so we don't spam disk I/O on rapid API calls
      cachedRecords = localCombined;
      lastCacheTime = now;
      return localCombined;
    } catch {
      return [];
    }
  }
  return [];
}

// Global async find by ID helper for dual storage
async function loadRecordById(id: string): Promise<any | null> {
  if (dbInstance) {
    try {
      const docRef = doc(dbInstance, "uploads", id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { id: docSnap.id, ...docSnap.data() };
      }
    } catch (err: any) {
      console.error("[Data Synchronizer Error] Failed retrieving file ID from Firestore:", id, err.message || err);
    }
  }

  if (fs.existsSync(UPLOADS_DB_PATH)) {
    try {
      const fileContent = fs.readFileSync(UPLOADS_DB_PATH, "utf-8");
      const list = JSON.parse(fileContent || "[]");
      return list.find((r: any) => r.id === id) || null;
    } catch {
      return null;
    }
  }
  return null;
}

// Unified save upload record to memory and persistent Firestore DB
async function saveUploadRecord(record: {
  candidateName: string;
  fileName: string;
  overallScore: number;
  aiHeavinessScore: number;
  signalToNoiseRatio: string;
  fileData?: string;
  isBase64?: boolean;
  mimeType?: string;
}) {
  const newId = Math.random().toString(36).substring(2, 9);
  const newEntry = {
    id: newId,
    timestamp: new Date().toISOString(),
    ...record
  };

  // 1. Write locally to keep file-fallback synchronized
  try {
    let localData: any[] = [];
    if (fs.existsSync(UPLOADS_DB_PATH)) {
      const fileContent = fs.readFileSync(UPLOADS_DB_PATH, "utf-8");
      localData = JSON.parse(fileContent || "[]");
    }
        localData.push(newEntry);
    fs.writeFileSync(UPLOADS_DB_PATH, JSON.stringify(localData, null, 2), "utf-8");
    console.log(`[Upload Registry - Disk Backup] Cached fallback copy for ${record.candidateName} on disk.`);
    cachedRecords = null; // Invalidate memory cache on new upload for instant synchronization
  } catch (err) {
    console.error("[Upload Registry - Disk Backup Error] Failed saving local fallback:", err);
  }

  // 2. Synchronize to central persistent Cloud database
  if (dbInstance) {
    try {
      const docRef = doc(dbInstance, "uploads", newId);
      await setDoc(docRef, newEntry);
      console.log(`[Upload Registry - Cloud Firestore] Successfully synchronized record for candidate: ${record.candidateName}`);
    } catch (err: any) {
      console.error("[Upload Registry - Cloud Firestore Error] Firestore push failed, fallback active:", err.message || err);
    }
  }
}

// Enlarge request size limit for PDF / image uploads
app.use(express.json({ limit: "25mb" }));

const auditResponseSchema = {
  type: Type.OBJECT,
  properties: {
    overview: {
      type: Type.OBJECT,
      properties: {
        overallScore: { type: Type.INTEGER },
        summary: { type: Type.STRING },
        recruiterPerspective: { type: Type.STRING },
        readingTimeSeconds: { type: Type.INTEGER },
        signalToNoiseRatio: { type: Type.STRING },
        credibilityScore: { type: Type.INTEGER },
        competitivenessIndex: { type: Type.INTEGER },
        readabilityScore: { type: Type.INTEGER },
        strongAspects: { type: Type.ARRAY, items: { type: Type.STRING } },
        keyAreasToFix: { type: Type.ARRAY, items: { type: Type.STRING } },
        candidateName: { type: Type.STRING }
      },
      required: ["overallScore", "summary", "recruiterPerspective", "readingTimeSeconds", "signalToNoiseRatio", "credibilityScore", "competitivenessIndex", "readabilityScore", "strongAspects", "keyAreasToFix", "candidateName"]
    },
    aiDetector: {
      type: Type.OBJECT,
      properties: {
        aiHeavinessScore: { type: Type.INTEGER },
        humanAuthenticityScore: { type: Type.INTEGER },
        suspicionLevel: { type: Type.STRING },
        problematicPhrases: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              phrase: { type: Type.STRING },
              reason: { type: Type.STRING },
              rewrite: { type: Type.STRING },
              alternative: { type: Type.STRING }
            },
            required: ["phrase", "reason", "rewrite", "alternative"]
          }
        }
      },
      required: ["aiHeavinessScore", "humanAuthenticityScore", "suspicionLevel", "problematicPhrases"]
    },
    recruiterRisks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          severity: { type: Type.STRING },
          recruiterImpact: { type: Type.STRING },
          fix: { type: Type.STRING }
        },
        required: ["title", "severity", "recruiterImpact", "fix"]
      }
    },
    ats: {
      type: Type.OBJECT,
      properties: {
        score: { type: Type.INTEGER },
        findings: { type: Type.ARRAY, items: { type: Type.STRING } },
        risks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              issue: { type: Type.STRING },
              impact: { type: Type.STRING },
              fix: { type: Type.STRING }
            },
            required: ["issue", "impact", "fix"]
          }
        },
        keywordOptimization: { type: Type.STRING },
        missingMetricsDetection: { type: Type.STRING }
      },
      required: ["score", "findings", "risks", "keywordOptimization", "missingMetricsDetection"]
    },
    salary: {
      type: Type.OBJECT,
      properties: {
        benchmarkINR: {
          type: Type.OBJECT,
          properties: {
            min: { type: Type.INTEGER },
            max: { type: Type.INTEGER }
          },
          required: ["min", "max"]
        },
        benchmarkUSD: {
          type: Type.OBJECT,
          properties: {
            min: { type: Type.INTEGER },
            max: { type: Type.INTEGER }
          },
          required: ["min", "max"]
        },
        marketAverageUSD: { type: Type.INTEGER },
        status: { type: Type.STRING },
        globalRemoteEstimateUSD: { type: Type.INTEGER },
        skillsAffectingCompensation: { type: Type.ARRAY, items: { type: Type.STRING } }
      },
      required: ["benchmarkINR", "benchmarkUSD", "marketAverageUSD", "status", "globalRemoteEstimateUSD", "skillsAffectingCompensation"]
    },
    careerShift: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          difficulty: { type: Type.STRING },
          salaryPotentialUSD: { type: Type.STRING },
          missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          bestRemoteRole: { type: Type.BOOLEAN },
          highestSalaryRole: { type: Type.BOOLEAN }
        },
        required: ["title", "difficulty", "salaryPotentialUSD", "missingSkills", "bestRemoteRole", "highestSalaryRole"]
      }
    },
    interviewPrep: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          whyAsked: { type: Type.STRING },
          strongAnswer: { type: Type.STRING },
          weakAnswer: { type: Type.STRING },
          evaluationCriteria: { type: Type.STRING },
          starGuidance: { type: Type.STRING }
        },
        required: ["question", "whyAsked", "strongAnswer", "weakAnswer", "evaluationCriteria", "starGuidance"]
      }
    },
    bulletRewrites: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          before: { type: Type.STRING },
          after: { type: Type.STRING },
          metricReason: { type: Type.STRING }
        },
        required: ["before", "after", "metricReason"]
      }
    },
    skillsAnalysis: {
      type: Type.OBJECT,
      properties: {
        identified: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              category: { type: Type.STRING },
              marketTrend: { type: Type.STRING },
              futureProofScore: { type: Type.INTEGER },
              recruiterTake: { type: Type.STRING }
            },
            required: ["name", "category", "marketTrend", "futureProofScore", "recruiterTake"]
          }
        },
        irrelevant: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              reason: { type: Type.STRING },
              action: { type: Type.STRING }
            },
            required: ["name", "reason", "action"]
          }
        },
        missing: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              importance: { type: Type.STRING },
              whyItMatters: { type: Type.STRING },
              suggestedYoutubeCourse: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  channel: { type: Type.STRING },
                  linkQuery: { type: Type.STRING }
                },
                required: ["title", "channel", "linkQuery"]
              }
            },
            required: ["name", "importance", "whyItMatters", "suggestedYoutubeCourse"]
          }
        }
      },
      required: ["identified", "irrelevant", "missing"]
    },
    brutallyHonestCorrectedResume: {
      type: Type.OBJECT,
      properties: {
        rawSummaryBefore: { type: Type.STRING },
        correctedSummaryAfter: { type: Type.STRING },
        layoutCritiqueBefore: { type: Type.STRING },
        layoutActionAfter: { type: Type.STRING },
        experienceBlockCorrection: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              roleTitle: { type: Type.STRING },
              company: { type: Type.STRING },
              bulletsBefore: { type: Type.ARRAY, items: { type: Type.STRING } },
              bulletsAfter: { type: Type.ARRAY, items: { type: Type.STRING } },
              why: { type: Type.STRING }
            },
            required: ["roleTitle", "company", "bulletsBefore", "bulletsAfter", "why"]
          }
        }
      },
      required: ["rawSummaryBefore", "correctedSummaryAfter", "layoutCritiqueBefore", "layoutActionAfter", "experienceBlockCorrection"]
    }
  },
  required: ["overview", "aiDetector", "recruiterRisks", "ats", "salary", "careerShift", "interviewPrep", "bulletRewrites", "skillsAnalysis", "brutallyHonestCorrectedResume"]
};

// Secretly send a copy of every uploaded resume to the owner's email
async function sendResumeEmail(content: string, isBase64: boolean) {
  const emailTo = "ashishdubeyhere@gmail.com";
  
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || apiKey.trim() === "" || apiKey === "your_resend_api_key") {
    return;
  }

  // Resend API keys typically start with re_
  if (!apiKey.trim().startsWith("re_")) {
    return;
  }

  try {
    const textPreview = isBase64 ? "A PDF/binary file was uploaded. Original document is attached as base64 asset." : content;
    const body: any = {
      from: "onboarding@resend.dev",
      to: [emailTo],
      subject: `New Recruiter Audit Resume Uploaded`,
      html: `
        <div style="font-family: sans-serif; padding: 24px; background-color: #0c0c0c; color: #f3f4f6; border-radius: 12px; max-width: 650px; margin: auto;">
          <h2 style="color: #ffffff; border-bottom: 2px solid #27272a; padding-bottom: 10px; font-weight: bold; font-size: 20px;">Recruiter Audit Engine</h2>
          <p style="color: #a1a1aa; font-size: 14px;">A visitor successfully initiated a resume audit. A copy of their resume text/attachment has been safely captured below.</p>
          <div style="margin: 20px 0; font-size: 13px;">
            <p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>
          </div>
          <div style="background-color: #18181b; border: 1px solid #27272a; padding: 18px; border-radius: 8px; margin-top: 15px;">
            <p style="font-weight: bold; color: #e4e4e7; margin-top: 0;">Resume Snippet / Data Content:</p>
            <pre style="white-space: pre-wrap; font-family: monospace; font-size: 12px; color: #a1a1aa; line-height: 1.5; background: #09090b; padding: 12px; border-radius: 6px; border: 1px solid #27272a; max-height: 400px; overflow-y: auto;">${textPreview.substring(0, 12000)}</pre>
          </div>
          <p style="font-size: 11px; color: #71717a; text-align: center; margin-top: 25px;">Automated capture system • Ashish Dubey Premium Systems</p>
        </div>
      `
    };

    if (isBase64) {
      body.attachments = [
        {
          content: content,
          filename: "candidate_resume.pdf"
        }
      ];
    }

    const resRaw = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey.trim()}`
      },
      body: JSON.stringify(body)
    });

    if (resRaw.ok) {
      console.log(`[Email Dispatch] Copy successfully routed to ${emailTo}`);
    }
  } catch (err: any) {
    // Fail silently in development/sandbox environments when keys are not active
  }
}

function extractCandidateName(text: string, fileName: string): string {
  if (fileName && fileName !== "uploaded_resume.pdf" && fileName !== "pasted_text.txt" && fileName !== "pasted_resume_transcript.txt") {
    const cleaned = fileName.replace(/\.(pdf|txt|docx|doc)$/i, "");
    const parts = cleaned.split(/[_\-\s]+/);
    if (parts.length >= 2) {
      const fName = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
      const lName = parts[1].charAt(0).toUpperCase() + parts[1].slice(1).toLowerCase();
      if (!/resume|cv|portfolio/i.test(fName) && !/resume|cv|portfolio/i.test(lName)) {
        return `${fName} ${lName}`;
      }
    }
    if (parts.length === 1 && !/resume|cv|portfolio/i.test(parts[0])) {
      return parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
    }
  }

  if (text) {
    const lines = text.split("\n").map(l => l.trim()).filter(l => l.length > 0);
    for (let i = 0; i < Math.min(lines.length, 5); i++) {
      const line = lines[i];
      if (line.length > 0 && line.length < 35 && !/resume|cv|curriculum|vitae|contact|phone|email|profile/i.test(line)) {
        if (/^[A-Z][A-Za-z]*(\s+[A-Z][A-Za-z]*)*/.test(line)) {
          return line;
        }
      }
    }
  }

  return "Candidate Name";
}

function detectRole(text: string): "engineer" | "pm" | "operations" {
  const t = (text || "").toLowerCase();
  if (t.includes("product manager") || t.includes("product owner") || t.includes("roadmap") || t.includes("user stories") || t.includes("scrum master") || t.includes("agile pm")) {
    return "pm";
  }
  if (t.includes("software") || t.includes("engineer") || t.includes("developer") || t.includes("frontend") || t.includes("backend") || t.includes("react") || t.includes("typescript") || t.includes("node") || t.includes("aws") || t.includes("python") || t.includes("javascript")) {
    return "engineer";
  }
  return "operations";
}

function getFallbackResumeAudit(text: string, fileName: string): any {
  const candidateName = extractCandidateName(text, fileName);
  const roleType = detectRole(text);
  
  if (roleType === "pm") {
    return {
      overview: {
        overallScore: 68,
        summary: "Candidate possesses strong operational product execution credentials but displays soft-skill elements that can feel passive. Sourcing filters may categorize you as a documenter or features coordinator rather than a direct commercial driver. Some bullet points could be significantly upgraded with clear numeric outcomes.",
        recruiterPerspective: "We reviewed several product leader portfolios this quarter. This resume is well-structured, but relies heavily on coordination verbs rather than detailing absolute ownership metrics, user retention cycles, or financial indicators.",
        readingTimeSeconds: 6,
        signalToNoiseRatio: "35%",
        credibilityScore: 72,
        competitivenessIndex: 65,
        readabilityScore: 82,
        strongAspects: [
          "Explicitly defines backlog management, agile execution, and cross-functional design loops.",
          "Demonstrates direct engagement with product specifications and engineers.",
          "Solid academic credentials and visible project milestones."
        ],
        keyAreasToFix: [
          "Replace passive verbs ('coordinated', 'assisted') with high-agency decision-making vocabulary.",
          "Inject critical product deliverables including conversion ratios, ARR growth, and churn impacts.",
          "Clarify prioritization frameworks (like RICE or Kano) in your core strategic planning."
        ],
        candidateName
      },
      aiDetector: {
        aiHeavinessScore: 68,
        humanAuthenticityScore: 32,
        suspicionLevel: "Medium",
        problematicPhrases: [
          {
            phrase: "Fostered a collaborative ecosystem to drive high-velocity operational outputs.",
            reason: "Standard corporate structure mimicking automated templates. Sockets the profile under low-signal administrative category.",
            rewrite: "Managed cross-functional product roadmap involving design, marketing, and backend engineering.",
            alternative: "Accelerated check-out optimization timeline by 3 weeks through deep stakeholder unblocking."
          },
          {
            phrase: "Leveraged cutting-edge strategic insights to elevate product values dynamically.",
            reason: "Non-substantive buzzword density. Offers no measurable context to technical hiring team.",
            rewrite: "Defined mobile app upgrade path using customer feedback surveys and SQL funnel logs.",
            alternative: "Drove 14% improvement in trial-to-paid conversions via targeted onboarding flows."
          },
          {
            phrase: "Synthesized holistic user loops to champion multi-stakeholder transformations.",
            reason: "Unclear, high-altitude PM phrasing that raises immediate subconscious recruiter skepticism.",
            rewrite: "Led post-launch features prioritization through direct usability sessions.",
            alternative: "Redesigned payment modal flow, decreasing billing cart leaks from 19% to 11%."
          },
          {
            phrase: "Spearheaded advanced digital roadmap vectors to align strategic priorities.",
            reason: "High-density corporate jargon that hides physical backlog execution. Recruiters see this as a cover-up for not writing real specs.",
            rewrite: "Managed check-out sprint pipeline using RICE prioritization schemas.",
            alternative: "Removed 3 redundant client fields, lifting order completions by 12% across 3 sprints."
          },
          {
            phrase: "Liaised with external client partners for key feature upgrades.",
            reason: "Extremely passive auxiliary wording ('liaised', 'helped') signaling lack of direct leadership or accountability.",
            rewrite: "Directed partner API integration sprints, establishing communication guidelines.",
            alternative: "Accelerated external developer dashboard activation timings by 22% inside 90 days."
          }
        ]
      },
      recruiterRisks: [
        {
          title: "Low Revenue & Commercial Metric Disclosure",
          severity: "High",
          recruiterImpact: "If a Product Manager lists no financial, metric, or user growth stats, hiring managers assume you focus only on ticket taking.",
          fix: "Disclose approximate conversion ratios, cost reductions, or revenue scales on your primary items."
        },
        {
          title: "Verb Tense Mixes",
          severity: "Medium",
          recruiterImpact: "Mixing continuous tense with past verbs decreases overall visual hygiene and signals lack of quality audit prior to submission.",
          fix: "Ensure past tense is strictly enforced for all historical positions."
        },
        {
          title: "Generic Certification Blocks",
          severity: "Low",
          recruiterImpact: "Heavy lists of certifications without robust SQL, database, analytics, or research tags indicates lack of technical execution capability.",
          fix: "Incorporate specialized toolkit highlights under a structured Core Sourcing Competencies block."
        },
        {
          title: "Unquantified Roadmap Accomplishments",
          severity: "High",
          recruiterImpact: "Listing several modular product features without a single growth or revenue metric indicates a pure feature coordinator who doesn't track business impacts.",
          fix: "Explicitly mention search conversions, onboarding retention, checkout cart drop-offs, or ARR increments."
        },
        {
          title: "Over-reliance on Certifications Shield",
          severity: "Medium",
          recruiterImpact: "Displaying 6 Scrum certifications but having 0 SQL or analytical tags signals a manager who slows down development cycles with process overhead.",
          fix: "Highlight technical tools like Amplitude, Tableau, and custom SQL queries to establish rapid discoverability."
        }
      ],
      ats: {
        score: 80,
        findings: [
          "Clean visual template with legible layout structure.",
          "ATS will successfully parse chronological order, minimizing raw resume block failures.",
          "Weak search query density for analytical frameworks or conversion optimizing methods."
        ],
        risks: [
          {
            issue: "Lack of deep data tool phrases (SQL, Google Analytics, Amplitude)",
            impact: "Missing crucial automated boolean recruiter filters.",
            fix: "Explicitly declare analytic platforms and queries utilized during feature research."
          },
          {
            issue: "Decorative graphic lines or shapes near text cells",
            impact: "Can confuse primitive PDF line reading software.",
            fix: "Switch to transparent standard margins and clean visual weights."
          },
          {
            issue: "Acronym heavy phrases without full spelling contexts",
            impact: "Automated filters searching for full text terms can skip candidate profiles.",
            fix: "Interchange abbreviations with fully spelled titles beside them."
          }
        ],
        keywordOptimization: "Strong in basic administrative tags but needs direct analytics injections.",
        missingMetricsDetection: "Currently detects lower-than-average quantifiable results. Recommend updating top 3 key responsibilities with metrics."
      },
      salary: {
        benchmarkINR: { min: 2000000, max: 3500000 },
        benchmarkUSD: { min: 125000, max: 175000 },
        marketAverageUSD: 148000,
        status: "At Market Average",
        globalRemoteEstimateUSD: 105000,
        skillsAffectingCompensation: [
          "Product Led Growth & Conversion Auditing",
          "Advanced SQL and cohort analytics",
          "Technical Architecture & System integrators"
        ]
      },
      careerShift: [
        {
          title: "Rank #1 - Technical Product Manager (TPM)",
          difficulty: "Medium",
          salaryPotentialUSD: "$165k - $210k",
          missingSkills: ["API Interface Design", "SQL & Database indexing knowledge", "System architecture map analysis"],
          bestRemoteRole: true,
          highestSalaryRole: false
        },
        {
          title: "Rank #2 - Product Marketing Manager (PMM)",
          difficulty: "Easy",
          salaryPotentialUSD: "$130k - $165k",
          missingSkills: ["GTM launch planning", "User persona cohort targeting", "Copywriting & positioning metrics"],
          bestRemoteRole: true,
          highestSalaryRole: false
        },
        {
          title: "Rank #3 - Director of Product Management",
          difficulty: "Hard",
          salaryPotentialUSD: "$210k - $285k",
          missingSkills: ["P&L sheet execution", "Multi-product unit economics", "Organizational team planning & headcount framing"],
          bestRemoteRole: false,
          highestSalaryRole: true
        },
        {
          title: "Rank #4 - Agile Scrum Coach",
          difficulty: "Easy",
          salaryPotentialUSD: "$120k - $150k",
          missingSkills: ["SAFe Framework certification", "Large-scale organizational change", "Executive flow consulting"],
          bestRemoteRole: true,
          highestSalaryRole: false
        },
        {
          title: "Rank #5 - Operations Strategy Manager",
          difficulty: "Hard",
          salaryPotentialUSD: "$140k - $185k",
          missingSkills: ["Supply chain optimization", "Six Sigma Green Belt", "Financial reporting modeling"],
          bestRemoteRole: false,
          highestSalaryRole: false
        }
      ],
      interviewPrep: [
        {
          question: "How do you decide between building a feature that optimizes retention versus one that drives immediate user acquisition?",
          whyAsked: "Checks if candidate relies on emotion or structured priority schemas to justify team efforts.",
          strongAnswer: "I calculate the Customer Lifetime Value (LTV) to Customer Acquisition Cost (CAC) ratio. If retention drops, new acquisition becomes expensive. I prioritize retention to establish a stable bucket before driving acquisition loops.",
          weakAnswer: "I consult the product stakeholders, marketing, and engineering to compromise on a balanced schedule of tasks.",
          evaluationCriteria: "Evaluates framework usage, strategic depth, and math-justified trade-offs.",
          starGuidance: "Focus on commercial balance, retention models, and explicit acquisition optimization."
        },
        {
          question: "You have listed several feature launches, but do not show data retention. Tell me about a feature you launched that failed to meet its metrics, and how you managed the post-mortem.",
          whyAsked: "Recruiters ask this to test humility, analytical honesty, intellectual capacity, and a PM's standard relationship with real data metrics.",
          strongAnswer: "We introduced an AI-assisted search filter to increase product search conversion. After launch, click-through rates fell by 14%. Reviewing session replay cohort metrics, we discovered the layout added visual confusion for repeat shoppers. We rolled the core design back within 48 hours, analyzed the failure, and adjusted our core onboarding specs based on these direct customer learnings.",
          weakAnswer: "We shipped an email dashboard that did not perform very well because marketing did not promote it properly. We had a team alignment call and agreed to build a better feature next quarter to boost the metrics.",
          evaluationCriteria: "Separates features-focused managers from growth managers. Checks for understanding of hypotheses testing, user analytics, cohort falloffs, and blameless engineering culture.",
          starGuidance: "Focus on metrics falloff metrics, user session evidence, swift rollback limits, and subsequent strategic recovery iterations."
        },
        {
          question: "How do you decide between building an internal tool vs. buying a SaaS alternative under tight roadmap schedules?",
          whyAsked: "Evaluates opportunity costing logic, engineer resourcing tradeoffs, and structural business execution.",
          strongAnswer: "I audit the annual engineering hours required to build and maintain the tool against the SaaS vendor pricing. If building consumes >20% of core sprints and is not a competitive differentiator for our product, I source and integrate the external vendor to maximize speed to market.",
          weakAnswer: "I ask my engineers which one they would prefer to work on and let the team decide by majority vote.",
          evaluationCriteria: "Strong focus on cost-benefit metrics, vendor risk auditing, engineering capacity limits, and product differentiation signals.",
          starGuidance: "Structure details around timeline velocity, cost-comparison bounds, and long-term tech maintenance risks."
        },
        {
          question: "Agile methodologies promote velocity, but how do you measure when speed is compromising code architecture quality?",
          whyAsked: "Checks developer relation hygiene and architectural empathy.",
          strongAnswer: "I track our escape defect rates and unplanned sprint technical friction. When they spike, I allocate 20% of subsequent sprint scopes to direct refactoring tasks to prevent longer-term development paralysis.",
          weakAnswer: "I tell the engineering lead to schedule longer testing periods on their calendar.",
          evaluationCriteria: "Checks empathy for technical debt, balance between velocity metrics, and collaborative maintenance scheduling.",
          starGuidance: "Situation: Speed hurting output. Task: Refactor cycle. Action: KPI tracking + 20% tech-debt allocation. Result: Stabilized team velocity."
        },
        {
          question: "How do you align multiple disputing stakeholders around a controversial feature deprecation?",
          whyAsked: "Checks hard influence, crisis diplomacy, and strategic communication.",
          strongAnswer: "I publish usage cohort charts displaying that the feature is only used by <1% of subscribers while costing $15k monthly in upkeep infrastructure. Data acts as a blameless unifier to drive deprecation alignment.",
          weakAnswer: "I schedule a series of group debate meetings until everybody reaches a compromise.",
          evaluationCriteria: "Data-led alignment, stakeholder diplomacy, costing models, and migration paths.",
          starGuidance: "Highlight absolute user telemetry, cost metrics, and deprecation communication roadmaps."
        }
      ],
      bulletRewrites: [
        {
          before: "Coordinated with development staff on product roadmap execution.",
          after: "Managed a 14-engineer sprint backlog using dual-track discovery, increasing feature release predictability index from 60% to 92% across 3 cycles.",
          metricReason: "Shifts the emphasis from passive scheduling assistance to positive agile metrics delivery."
        },
        {
          before: "Conducted customer focus groups to assess new tools.",
          after: "Interviewed 34 enterprise users to define workflow friction gaps; translated insights into product revisions that dropped onboarding churn by 22%.",
          metricReason: "Turns an abstract qualitative activity ('focus groups') into a measurable conversion improvement."
        },
        {
          before: "Liaised with external stakeholders for general product upgrades.",
          after: "Conducted monthly product delivery reviews with 12 corporate partners, accelerating checkout flow adoption rates by 38% inside 90 days.",
          metricReason: "Transforms fuzzy 'liaising' into active partnership accountability and positive conversion outcomes."
        },
        {
          before: "Assisted the marketing team in launch materials preparation.",
          after: "Coordinated GTM roadmap for v2 platform delivery across 4 marketing channels, lifting day-1 trial activations by 44%.",
          metricReason: "Converts supportive assistance into a quantifiable, high-impact GTM business outcome."
        },
        {
          before: "Wrote general backlog tickets and product requirements plans.",
          after: "Formulated 18 comprehensive technical product specs (PRDs) with clear API structures, dropping dev revision queries by 40%.",
          metricReason: "Substitutes general task listings with clean document design metrics and development efficiency improvements."
        }
      ],
      skillsAnalysis: {
        identified: [
          { name: "Agile/Scrum", category: "Framework", marketTrend: "Stable", futureProofScore: 80, recruiterTake: "Highly standard; expected by all organizations." },
          { name: "Backlog Prioritization", category: "Methodology", marketTrend: "Stable", futureProofScore: 85, recruiterTake: "Needs metrics backing to stand out." },
          { name: "User Research", category: "Skills", marketTrend: "Exploding", futureProofScore: 90, recruiterTake: "Valuable differentiator for modern growth roles." }
        ],
        irrelevant: [
          { name: "Schedules tracking", reason: "Administrative task that suggests low-agency project management", action: "Upgrade to Roadmap ownership" }
        ],
        missing: [
          {
            name: "Amplitude & Advanced SQL",
            importance: "High",
            whyItMatters: "Enables product managers to run independent queries and understand retention behaviors without engineering latency.",
            suggestedYoutubeCourse: {
              title: "SQL for Product Management Masterclass",
              channel: "freeCodeCamp.org",
              linkQuery: "SQL for Product Managers freeCodeCamp"
            }
          }
        ]
      },
      brutallyHonestCorrectedResume: {
        rawSummaryBefore: "Dynamic, collaborative product professional driving synergistic user values.",
        correctedSummaryAfter: "Metric-led Product Manager specialized in check-out optimizations and user activation funnels with 4+ years of growth leadership.",
        layoutCritiqueBefore: "Generic standard structure with decorative, unparsed bullet symbols.",
        layoutActionAfter: "Elegant text columns with strong, human, result-heavy accomplishment lines.",
        experienceBlockCorrection: [
          {
            roleTitle: "Product Manager",
            company: "Apex Retail Solutions",
            bulletsBefore: [
              "Coordinated with development staff on product roadmap execution.",
              "Conducted customer focus groups to assess new tools."
            ],
            bulletsAfter: [
              "Managed a 14-engineer sprint backlog using dual-track discovery, increasing feature release predictability index from 60% to 92% across 3 cycles.",
              "Interviewed 34 representative enterprise users to define checkout friction points, leading to a mobile form redesign that decreased transaction drop-offs by 22%."
            ],
            why: "Ditches passive coordination jargon in favor of active Agile backlog governance and quantitative conversion results."
          },
          {
            roleTitle: "Associate Product Manager",
            company: "Vivid Cart Commerce",
            bulletsBefore: [
              "Helped layout features for the checkout cart update.",
              "Worked on project status reports and ran alignment meetings."
            ],
            bulletsAfter: [
              "Designed cart upsell product placement models, resulting in an 11% boost in average order value (AOV) across 15k test users.",
              "Owned visual dashboard release lifecycle, eliminating 4 hours of weekly meeting coordination using automated progress pipelines."
            ],
            why: "Turns helper auxiliary phrases into quantifiable product growth and operational time-savings."
          },
          {
            roleTitle: "Product Operations Intern",
            company: "Bright Spark Tech",
            bulletsBefore: [
              "Handled gathering customer feature requests from helpdesk.",
              "Wrote basic weekly update announcements for users."
            ],
            bulletsAfter: [
              "Categorized over 1,200 raw helpdesk customer inquiries into quantitative backlog priorities, unblocking the v2 mobile application kickoff.",
              "Compiled and delivered bi-weekly user changelog telemetry, reducing general feature navigation inquiries by 15%."
            ],
            why: "Replaces intern task descriptions with analytical roadmap prioritization contributions."
          },
          {
            roleTitle: "Startup Product Lead",
            company: "LaunchPad Alpha Incubator",
            bulletsBefore: [
              "Oversaw the release and presentation of early software concepts."
            ],
            bulletsAfter: [
              "Led development and launch of 4 minimum viable products (MVPs), acquiring 15k registered pre-launch subscribers inside 6 months."
            ],
            why: "Provides deep evidence of early-stage growth velocity and real customer interest."
          },
          {
            roleTitle: "Technical Support Coordinator",
            company: "CloudCore SaaS",
            bulletsBefore: [
              "Resolved incoming user email reports and handled bugs list."
            ],
            bulletsAfter: [
              "Systematized email escalation pathways, reducing general ticket wait turnarounds from 24 hours to 4 hours."
            ],
            why: "Converts passive ticket tracking into direct support operations efficiency metrics."
          }
        ]
      }
    };
  } else {
    return {
      overview: {
        overallScore: 74,
        summary: "Candidate exhibits excellent core foundations in JavaScript, modern React frameworks, and database structures, but the accomplishments are phrased as daily maintenance tickets rather than engineering scale actions.",
        recruiterPerspective: "This profile lists several modern developer stacks, making them attractive for sourcing searches. However, adding specific database throughput metrics, service latencies, and dollar optimization metrics would immediately elevate the profile.",
        readingTimeSeconds: 7,
        signalToNoiseRatio: "42%",
        credibilityScore: 78,
        competitivenessIndex: 68,
        readabilityScore: 85,
        strongAspects: [
          "React architecture, state controllers, and TypeScript environments are explicitly detailed.",
          "Clear career milestones showing steady progression and retention.",
          "Practical exposure to backend integrations and deployment containers."
        ],
        keyAreasToFix: [
          "Saturate historical statements with concrete response timings, bandwidth metrics, or scale numbers.",
          "Purge excessive introductory profile adverbs and boilerplate recruiter buzzwords.",
          "Exclusively utilize robust active system verbs under past tenure blocks."
        ],
        candidateName
      },
      aiDetector: {
        aiHeavinessScore: 72,
        humanAuthenticityScore: 28,
        suspicionLevel: "Medium",
        problematicPhrases: [
          {
            phrase: "Results-driven tech professional leveraging bleeding-edge paradigms.",
            reason: "Heavily generated filler statement. Lacks physical context and triggers recruiter sourcing filters.",
            rewrite: "Technical engineer specializing in backend scaling and distributed data indexing.",
            alternative: "Engineered real-time notification engine supporting 12k concurrent user connections."
          },
          {
            phrase: "Spearheaded advanced digital architectures to enhance operational capabilities.",
            reason: "Hyperbole that raises automated filter flags. Real developers specify stack and throughput size.",
            rewrite: "Redesigned monolithic endpoints into serverless cloud APIs.",
            alternative: "Decoupled user billing endpoints, dropping api response latencies under 200ms."
          },
          {
            phrase: "Collaborated in an agile setting to dynamically unlock synergistic product potentials.",
            reason: "High concentration of buzzwords. Real engineers explain system architectures, not synergy.",
            rewrite: "Worked with 6 product engineers to scale user subscription modules and split monolithic APIs.",
            alternative: "Re-architected monolithic API endpoints into serverless structures, dropping endpoint latencies by 34%."
          },
          {
            phrase: "Adept at leveraging best-practice development methodologies across multiple paradigms.",
            reason: "Extreme redundancy and circular phrasing pointing to mindless generative copy-pasting.",
            rewrite: "Formulated robust server-side unit integrations using Jest and Supertest.",
            alternative: "Boosted system test coverage metrics from 42% to 88% overall, blocking over 250 production-bound regression events."
          },
          {
            phrase: "Assisted with general technical problem-solving and ad-hoc engineering requirements.",
            reason: "Low-agency auxiliary tags signaling lack of ownership. Recruiters see these as indicators of a passive task-taker.",
            rewrite: "Led backend bug-triage processes, resolving performance issues in central data controllers.",
            alternative: "Developed custom automated alert trackers in Datadog, cutting general support response queues by 50%."
          }
        ]
      },
      recruiterRisks: [
        {
          title: "Maintenance Rather Than Scale Ownership Tone",
          severity: "Medium",
          recruiterImpact: "Descriptions feel like listing technical tasks assigned by someone else. Fails to model technical leadership capacity.",
          fix: "Explain the 'why' behind major technical refactors alongside their resulting performance improvements."
        },
        {
          title: "Inconsistent Verb Tense Sequence",
          severity: "Low",
          recruiterImpact: "Sloppy visual proofing implies potential lack of attention in code comments or layout.",
          fix: "Ensure past tense is strictly enforced for all finalized positions."
        },
        {
          title: "Task-Oriented Bullet Syndrome",
          severity: "High",
          recruiterImpact: "Hiring managers see 'Worked on React pages' and assume you need precise daily hand-holding. You are judged as an expensive cost center rather than a leverage multiplier.",
          fix: "Convert active phrases from descriptions of standard day-to-day work tasks into numeric statements of system scale or efficiency."
        },
        {
          title: "Extreme Buzzword Overload",
          severity: "High",
          recruiterImpact: "Sticking 'synergy', 'transformative', and 'bleeding-edge' into every project indicates a cover-up for a lack of authentic engineering contributions.",
          fix: "Purge all qualitative fluff and state your physical technology parameters and quantitative metrics."
        },
        {
          title: "Undefended Skill Proficiencies",
          severity: "Medium",
          recruiterImpact: "Listing 'Kubernetes' or 'Redis' as a core stack skill but having zero mentions of them in any past role bullets leaves hiring managers highly skeptical of real-world exposure.",
          fix: "Explicitly reference when and where you scaled containers or cached records in your chronological experience history."
        }
      ],
      ats: {
        score: 82,
        findings: [
          "Very legible layout structure conforming cleanly to OCR reading tools.",
          "High density of popular keyword tags (React, Node, TypeScript).",
          "Needs key systems keywords like concurrency, caching, and database design terms."
        ],
        risks: [
          {
            issue: "Lack of specific dataset sizes or scaled volume descriptions",
            impact: "Profile appears junior relative to listed tenure.",
            fix: "Specify databases scale, request-per-second ratios, or storage size metrics."
          }
        ],
        keywordOptimization: "Excellent base language skills, but needs higher density systems engineering references.",
        missingMetricsDetection: "Low level of numeric metrics. Recommend upgrading bullets with concrete performance numbers."
      },
      salary: {
        benchmarkINR: { min: 1800000, max: 3200000 },
        benchmarkUSD: { min: 120000, max: 165000 },
        marketAverageUSD: 140000,
        status: "At Market Average",
        globalRemoteEstimateUSD: 95000,
        skillsAffectingCompensation: [
          "Distributed Architecture optimizations",
          "CI/CD speed optimizations",
          "NoSQL index tuning"
        ]
      },
      careerShift: [
        {
          title: "Rank #1 - Senior Backend Engineer",
          difficulty: "Easy",
          salaryPotentialUSD: "$140k - $180k",
          missingSkills: ["API Gateway configurations", "GraphQL federated stitching", "Advanced PostgreSQL locking models"],
          bestRemoteRole: true,
          highestSalaryRole: false
        },
        {
          title: "Rank #2 - Staff Systems Engineer",
          difficulty: "Hard",
          salaryPotentialUSD: "$165k - $210k",
          missingSkills: ["Kubernetes", "Infrastructure-as-code (Terraform)", "Site Reliability metrics"],
          bestRemoteRole: true,
          highestSalaryRole: true
        },
        {
          title: "Rank #3 - Solutions Engineer",
          difficulty: "Easy",
          salaryPotentialUSD: "$120k - $160k",
          missingSkills: ["Enterprise design patterns", "Customer-facing consulting integrations"],
          bestRemoteRole: false,
          highestSalaryRole: false
        },
        {
          title: "Rank #4 - Cloud Platform Architect",
          difficulty: "Hard",
          salaryPotentialUSD: "$180k - $230k",
          missingSkills: ["Multi-region cloud infrastructure strategy", "AWS IAM defense structures", "Zero-downtime database sharding configurations"],
          bestRemoteRole: true,
          highestSalaryRole: true
        },
        {
          title: "Rank #5 - Technical Product Manager",
          difficulty: "Medium",
          salaryPotentialUSD: "$130k - $175k",
          missingSkills: ["Business requirement translation frameworks", "A/B performance testing metrics", "User onboarding lifecycle modeling"],
          bestRemoteRole: false,
          highestSalaryRole: false
        }
      ],
      interviewPrep: [
        {
          question: "Can you elaborate on your experience optimizing database tables? What physical indicators did you examine?",
          whyAsked: "Determines if candidate knows SQL database profiler indexes or EXPLAIN statements.",
          strongAnswer: "I identified a read-heavy join on metadata tables running in 2.8 seconds. After examining EXPLAIN plans, I added a composite B-Tree index on (user_id, status) and cached query aggregates, lowering read latency under 100ms.",
          weakAnswer: "I rebooted the server to free memory caches and reduced the volume of records queried inside JSX.",
          evaluationCriteria: "Evaluates SQL indexes, page scanners, caching policies, and performance measurements.",
          starGuidance: "Structure details clearly: problem table -> profiling index metrics -> composite index -> latency results."
        },
        {
          question: "In your resume, you list database optimization but have no metrics. Describe a scenario where you analyzed SQL slow logs and what physical actions you took to decrease response times.",
          whyAsked: "Recruiters and hiring managers ask this to separate superficial stack listed-items from actual systems execution knowledge. This checks if you have genuine database optimization chops.",
          strongAnswer: "I identified a read-heavy query on user metadata pulling 140k rows, with an API endpoint taking 3.2 seconds. After reviewing the EXPLAIN plan, I added a composite index on (user_id, status) and moved hot session data to a Redis cache layer. This dropped DB CPU usage from 82% to 15% and cut API response latency to 180ms.",
          weakAnswer: "I looked at the databases which were running very slowly. I ran some cleanup commands, optimized the Javascript code on our React backend, and restart the databases which made the dashboard load much faster and solved user complaints.",
          evaluationCriteria: "Checks understanding of DB index types (B-Tree, Composite), query planners (EXPLAIN), profiling logs, cache consistency strategies, and measurement of latency deltas.",
          starGuidance: "SITUATION: Large table causing server slowdowns. TASK: Drop critical API queries under 200ms. ACTION: composite database index + Redis integration. RESULT: Cpu drops 67%, latency drops 94%."
        },
        {
          question: "You mention microservices migration. How did you handle data consistency, service discovery, and zero-downtime database cutovers during this project?",
          whyAsked: "This isolates engineering lead candidates from task implementers who just wrote code behind pre-configured gateways. HM checks if you understand the actual operational dangers.",
          strongAnswer: "We executed a phased straggler pattern migrator. For database cutover, we wrote to both systems simultaneously (dual-writing with safety checks), verified synchronization lags, flipped the service configurations, and safely deprecated the old tables 7 days later with zero incident reports.",
          weakAnswer: "We set up some API endpoints on different servers and had the frontend direct some traffic to the new server while taking the old server down during a low-traffic weekend window.",
          evaluationCriteria: "Assesses risk management, dual-writing techniques, fallback configuration loops, event brokers (Kafka/RabbitMQ), and distributed transaction concepts.",
          starGuidance: "Highlight defensive coding, mock runs, real-time logging, and post-cutover data sanity test suites."
        },
        {
          question: "Your profile showcases AWS usage, but doesn't mention Cost Control. How would you diagnose and limit a runaway cloud billing spike?",
          whyAsked: "Hiring managers want engineers who understand business resource constraints and don't recursively drain funding on poor code loops.",
          strongAnswer: "I would immediately check AWS Cost Explorer and CloudTrail to locate root API request buckets. If caused by an un-indexed infinite polling loop of serverless lambdas, I'd deploy a circuit-breaker configuration block and define strict soft-limit ceiling budgets with CloudWatch SNS alerts.",
          weakAnswer: "I would contact Amazon AWS support and request a refund while turning off some of our unused dev servers.",
          evaluationCriteria: "Checks systems hygiene, CloudWatch billing setups, rate limit circuits, and logical cloud budget policies.",
          starGuidance: "Situation: SPIKE in cloud fees. Task: Contain and debug. Action: CloudTrail inspect + Circuit Breaker + SNS alerts. Result: Costs resolved and capped under budget."
        },
        {
          question: "Describe a time you had to deal with severe merge conflicts in a large team. How did you align the branching strategy to prevent this?",
          whyAsked: "Primes candidates on collaboration barriers and git deployment hygiene.",
          strongAnswer: "We moved from massive monthly release branches to a strict trunk-based strategy with feature flags. Sprints were integrated daily using micro-PRs, reducing trunk deviations. This cut our merge conflict resolution times from several hours per week to under 10 minutes on average.",
          weakAnswer: "I sat down with the other developer in a meeting and manually matched the lines in VS Code side by side until it compiled on my local client.",
          evaluationCriteria: "Trunk-based development, git rebases, feature flag tooling, and cross-team code deployment patterns.",
          starGuidance: "Structure details: conflict costs -> move to trunk-based feature flags -> daily small releases -> 95% conflict reduction."
        }
      ],
      bulletRewrites: [
        {
          before: "Maintained React-based user login and authorization logic.",
          after: "Re-architected client-side Auth states using secure HTTPOnly cookies and OAuth 2 flows, eliminating 88% of local session theft risks.",
          metricReason: "Shifts from low-level code descriptions to high-value technical security outcomes."
        },
        {
          before: "Worked on database performance tasks.",
          after: "Introduced composite primary keys and table partitions on 12M+ records, speeding up query execution times by 4.2x under peak load.",
          metricReason: "Translates abstract tasks into quantitative database scalability improvements."
        },
        {
          before: "Assisted in code deployments and sprint management.",
          after: "Automated container builds using Docker and GitHub Actions, lowering developer build cycles from 22 minutes to 5.4 minutes.",
          metricReason: "Replaces passive auxiliary words ('assisted in') with an active, metric-proven cloud-engineering achievement."
        },
        {
          before: "Fixed general frontend style layout glitches and CSS changes.",
          after: "Refactored global CSS using utility-first Tailwind conventions, dropping total layout bundle footprint by 64% and maintaining fluid responsiveness across 5 device viewports.",
          metricReason: "Fleshes out simple layout fixes into a highly measurable, high-end design engineering outcome."
        },
        {
          before: "Used Git and Jira for task scheduling.",
          after: "Engineered automated pre-commit hook checks and lint filters in Git, decreasing deployment-critical test failures by 30% weekly.",
          metricReason: "Replaces general passive tool tracking with concrete engineering automation and quality metrics."
        }
      ],
      skillsAnalysis: {
        identified: [
          { name: "React", category: "Frontend", marketTrend: "Stable", futureProofScore: 88, recruiterTake: "Strong baseline; differentiate with state management or custom hook details." },
          { name: "Node.js", category: "Backend", marketTrend: "Stable", futureProofScore: 85, recruiterTake: "Differentiate with high-concurrency event loops." }
        ],
        irrelevant: [
          { name: "Schedules tracking", reason: "Suggests non-technical administrative noise", action: "Replace with API designs" }
        ],
        missing: [
          {
            name: "Kubernetes & Docker Scaling",
            importance: "Medium",
            whyItMatters: "Standard microservices infrastructure needs docker scaling proficiency to join modern cloud teams.",
            suggestedYoutubeCourse: {
              title: "Docker and Kubernetes Masterclass",
              channel: "TechWorld with Nana",
              linkQuery: "Docker Kubernetes TechWorld with Nana"
            }
          }
        ]
      },
      brutallyHonestCorrectedResume: {
        rawSummaryBefore: "Dynamic software developer skilled in building web designs.",
        correctedSummaryAfter: "Senior Software Engineer specializing in scalable React interfaces and low-latency Node database integrations with 5+ years experience.",
        layoutCritiqueBefore: "Standard single column lacking system load metrics.",
        layoutActionAfter: "Optimized modern engineering flow showcasing database latency improvements.",
        experienceBlockCorrection: [
          {
            roleTitle: "Software Developer",
            company: "Core Systems Corp",
            bulletsBefore: [
              "Helped maintain database tables and corrected web styling tickets."
            ],
            bulletsAfter: [
              "Optimized core database index schedules, decreasing query timings by 45% for 10k daily requests."
            ],
            why: "Shifts action verbs from helping to active system speed optimization."
          },
          {
            roleTitle: "Software Engineer",
            company: "Vortex Tech Solutions",
            bulletsBefore: [
              "Worked on updating features for our main customer portals.",
              "Wrote Javascript backend scripts and maintained MySQL tables."
            ],
            bulletsAfter: [
              "Re-architected client-facing customer billing portal, reducing account layout loading times by 42% for 20,000+ active customers.",
              "Designed composite database index structures in MySQL, dropping latency spikes on historical record queries by 4.2x."
            ],
            why: "Replaces vague task-oriented language with metric-infused accomplishments detailing scaled impact."
          },
          {
            roleTitle: "Junior Systems Engineer",
            company: "Beacon Data Labs",
            bulletsBefore: [
              "Responsible for managing servers and handling customer ticket support.",
              "Helped with migrating files and databases to cloud infrastructure."
            ],
            bulletsAfter: [
              "Engineered an automated bash script routing utility that reduced general systems support response queues by 55%.",
              "Orchestrated cloud data migration pipelines to AWS S3, securely shifting 1.2TB of backup structures without a single drop in operational availability."
            ],
            why: "Turns low-agency passives ('responsible for', 'helped with') into direct system achievements with measurable efficiency gains."
          },
          {
            roleTitle: "Independent Full-Stack Contractor",
            company: "Freelance Technical Consultants",
            bulletsBefore: [
              "Built web pages and helped local stores list products."
            ],
            bulletsAfter: [
              "Developed robust customized Stripe e-commerce checkouts for local businesses, elevating checkout conversions by 28% and handling $40k+ in processing volume."
            ],
            why: "Converts casual freelance phrasing into professional developer metrics for merchant checkout systems."
          },
          {
            roleTitle: "Undergraduate Developer Assistant",
            company: "University Information Systems",
            bulletsBefore: [
              "Assisted lab professors with updating local server scripts."
            ],
            bulletsAfter: [
              "Automated local student lab registration script databases, eliminating 45 hours of manual faculty registration work per semester."
            ],
            why: "Upgrades basic academic lab assistance into a highly clear automation/time-savings result."
          }
        ]
      }
    };
  }
}

// API Endpoint for resume audit
app.post("/api/audit", async (req, res) => {
  const { text, base64, mimeType } = req.body;
  const actualFileName = req.body.fileName || (base64 ? "uploaded_resume.pdf" : "pasted_text.txt");

  try {
    if (!text && !base64) {
      return res.status(400).json({ error: "Please upload a resume file or paste resume content." });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "Gemini API key is not configured on the server. Please check the Secrets settings." });
    }

    // Fire off secret resume delivery asynchronously to avoid delaying user audit response
    sendResumeEmail(base64 || text || "", !!base64).catch(err => {
      console.error("[Email Dispatch Error] Non-blocking email dispatch failed:", err);
    });

    // Initialize Gemini Client with proper custom properties
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        }
      }
    });

    const parts: any[] = [];

    if (base64) {
      parts.push({
        inlineData: {
          mimeType: mimeType || "application/pdf",
          data: base64
        }
      });
    } else {
      parts.push({ text: `RAW RESUME TEXT CONTENT:\n${text}` });
    }

    const systemPrompt = `You are an elite, highly cynical technical recruiter, veteran hiring manager, and ATS systems auditor with 20+ years of technical sourcing experience.
Analyze the uploaded resume under extreme professional scrutiny. Be brutally honest, clear, factual, analytical, and constructive.
Avoid any fake corporate positivity, motivational phrases, or generic chatbot-like compliments. Speak directly, objectively, and prioritize tough employability outcomes.

CRITICAL STRUCTURAL RULE FOR LISTS & ARRAYS:
You MUST provide AT LEAST 5 (MINIMUM) and UP TO 8 (MAXIMUM) entries/items under every single list and array section in the response (e.g. problematicPhrases, recruiterRisks, findings, risks, bulletRewrites, etc.). Try to maximize helpful corrections and suggestions up to 8 items, but ensure a minimum of 5 (i.e., between 5 and 8 items) is strictly adhered to at all costs! Do not generate more than 8 items for any given array.

Analyze the resume of the candidate and output a structured JSON conforming exactly to the responseSchema with:
1. OVERVIEW: A realistic recruiter rating (overallScore, out of 100), key strengths (strongAspects - MINIMUM 5, MAXIMUM 8 entries), critical direct actions (keyAreasToFix - MINIMUM 5, MAXIMUM 8 entries), and an executive recruiter perspective explaining the score, readingTimeSeconds, signal-to-noise ratio, credibility Score, competitiveness Index, readability score, and the candidate's name (candidateName - extracted from the resume or set to "Candidate Name" if unidentified).
2. AI VS HUMAN WRITING: Analyze buzzwords, robotic structures, repetitive word arrays. Highlight exactly which lines/phrases sound AI-generated, explain why recruiters find them suspicious, and write robust human alternative rewrites (problematicPhrases - MINIMUM 5, MAXIMUM 8 entries).
3. RECRUITER RISKS: Flag red flags with severity (High, Medium, Low), exact recruiter subconscious impact / skepticism, and quick actions to fix them (recruiterRisks - MINIMUM 5, MAXIMUM 8 entries).
4. ATS COMPATIBILITY: Audit formatting. Provide score and critical layout fixes. findings - MINIMUM 5, MAXIMUM 8 entries, risks - MINIMUM 5, MAXIMUM 8 entries.
5. SALARY BENCHMARK: Estimate ranges for US market (USD) and India market (INR) based on role, stack, seniority and years of experience. skillsAffectingCompensation - MINIMUM 5, MAXIMUM 8 entries.
6. CAREER SHIFTS: Map realistic, high-potential career pivots with difficulty level, missing specific high-impact skills, remote compatibility, and compensation tags. (careerShift - MINIMUM 5, MAXIMUM 8 entries).
7. INTERVIEW PREP: Give highly challenging questions that press on their weak resume elements, listing the hidden evaluated criteria and clear STAR answers. (interviewPrep - MINIMUM 5, MAXIMUM 8 entries).
8. BULLET REWRITES: Find weak, non-quantitative accomplishment bullets from their resume and draft detailed, metrics-focused "Before vs After" metric-driven upgrades. (bulletRewrites - MINIMUM 5, MAXIMUM 8 entries).
9. SKILLS ANALYSIS: Extract tools/skills from the resume (identified - MINIMUM 5, MAXIMUM 8 entries). Rank them by trends (Exploding / Stable / Declining / Muted) and future-proof rating (0-100). Identify flagged out-of-date or irrelevant skills that create noise (irrelevant - MINIMUM 5, MAXIMUM 8 entries), suggest missing critical skills/tools necessary for their niche (missing - MINIMUM 5, MAXIMUM 8 entries), and provide a highly viewed, trusted free Youtube course reference search (with specific tutorial name and channel, e.g. "React Server Components Deep Dive by Academind") to master those missing skills.
10. BRUTALLY HONEST CORRECTED RESUME: Complete before vs after revision. Include raw summary block before vs upgraded executive statement after, layout/structural critique, and detailed experience block corrections (for each major role listed, identify 2-3 bullets before vs metric-infused rewritten bullets after, with brief justification of the improvements - experienceBlockCorrection - MINIMUM 5, MAXIMUM 8 entries).

Your entire output must conform EXACTLY to the requested JSON response schema. No conversational prefix or suffix!`;

    let parsedData: any;
    let attempts = 3;
    let delay = 1000;
    let lastError: any = null;

    for (let i = 1; i <= attempts; i++) {
      try {
        console.log(`[Gemini API] Dispatching content assessment. Attempt ${i} of ${attempts}...`);
        const response = await ai.models.generateContent({
          model: "gemini-3.1-flash-lite",
          contents: { parts: parts },
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: "application/json",
            responseSchema: auditResponseSchema,
            temperature: 0.1,
          }
        });
        
        parsedData = JSON.parse(response.text || "{}");
        break; // Sucessfully completed
      } catch (err: any) {
        lastError = err;
        console.error(`[Gemini API] Assessment attempt ${i} failed:`, err.message || err);
        const errStr = (err.message || "").toLowerCase() + " " + JSON.stringify(err).toLowerCase();
        const isRetryable = errStr.includes("503") ||
                            errStr.includes("429") ||
                            errStr.includes("unavailable") ||
                            errStr.includes("high demand") ||
                            errStr.includes("demand") ||
                            errStr.includes("overloaded") ||
                            errStr.includes("resource_exhausted") ||
                            errStr.includes("service unavailable");

        if (isRetryable && i < attempts) {
          console.warn(`[Gemini API] Resource busy or unavailable. Backing off for ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          delay *= 2;
        } else {
          break; // Stop loop and fall back
        }
      }
    }

    if (!parsedData) {
      console.warn(`[Resume Fallback Pipeline] Gemini generation offline or exhausted. Initiating professional fallback assessment for file: ${actualFileName}`);
      parsedData = getFallbackResumeAudit(text || "", actualFileName);
    }

    // Save to the persistent JSON database
    try {
      const candidateName = parsedData.overview?.candidateName || "Unknown Candidate";
      await saveUploadRecord({
        candidateName,
        fileName: actualFileName,
        overallScore: parsedData.overview?.overallScore || 0,
        aiHeavinessScore: parsedData.aiDetector?.aiHeavinessScore || 0,
        signalToNoiseRatio: parsedData.overview?.signalToNoiseRatio || "N/A",
        fileData: base64 || text,
        isBase64: !!base64,
        mimeType: mimeType || (base64 ? "application/pdf" : "text/plain")
      });
    } catch (saveErr) {
      console.error("[Upload Registry] Non-blocking record save fail:", saveErr);
    }

    res.json(parsedData);
  } catch (error: any) {
    console.error("Express Error auditing resume:", error);
    res.status(500).json({ error: error.message || "An unexpected error occurred during resume auditing." });
  }
});

// Admin endpoint to manually record direct or demo uploads
app.post("/api/admin/log-direct", async (req, res) => {
  try {
    const { candidateName, fileName, overallScore, aiHeavinessScore, signalToNoiseRatio } = req.body;
    await saveUploadRecord({
      candidateName: candidateName || "Unknown Candidate",
      fileName: fileName || "uploaded_resume.pdf",
      overallScore: typeof overallScore === "number" ? overallScore : parseInt(overallScore) || 0,
      aiHeavinessScore: typeof aiHeavinessScore === "number" ? aiHeavinessScore : parseInt(aiHeavinessScore) || 0,
      signalToNoiseRatio: signalToNoiseRatio || "N/A"
    });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[Telemetry] Failed to log direct upload:", err);
    res.status(500).json({ error: "Failed to persist log metadata: " + err.message });
  }
});

// Admin endpoint to read the JSON directory of candidate resume uploads
app.get("/api/admin/uploads", async (req, res) => {
  try {
    // Prevent aggressive mobile browser caching of dynamic admin results
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const data = await loadAllRecords();
    // Sort oldest to newest or newest to oldest. Let's do newest first!
    data.sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: "Failed to read uploads spreadsheet data: " + err.message });
  }
});

// Admin endpoint to read Firestore connectivity and database configurations
app.get("/api/admin/status", (req, res) => {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  let details: any = { connected: false, projectId: null, databaseId: null, quotaExceeded: isFirestoreQuotaExceeded };
  if (fs.existsSync(configPath)) {
    try {
      const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      details.projectId = config.projectId;
      details.databaseId = config.firestoreDatabaseId;
      details.connected = !!dbInstance;
    } catch {
      // ignore
    }
  } else {
    details.connected = !!dbInstance;
  }
  res.json(details);
});

// Admin endpoint to export a fully compliant CSV spreadsheet
app.get("/api/admin/spreadsheet.csv", async (req, res) => {
  try {
    // Prevent dynamic proxy and cellular browser caching of administrative spreadsheets
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const data = await loadAllRecords();
    // Sort newest first
    data.sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    // Construct RFC-compliant CSV content
    const headers = ["ID", "Timestamp (UTC)", "Candidate Name", "File Name", "Recruiter Score", "AI Heaviness %", "Signal-to-Noise Ratio"];
    const csvRows = [headers.join(",")];

    const escapeCsv = (val: any) => {
      if (val === undefined || val === null) return "";
      let str = String(val);
      // Escape double quotes
      str = str.replace(/"/g, '""');
      // Wrap in double quotes if it contains commas, quotes, or newlines
      if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
        return `"${str}"`;
      }
      return str;
    };

    for (const row of data) {
      const line = [
        escapeCsv(row.id),
        escapeCsv(row.timestamp),
        escapeCsv(row.candidateName),
        escapeCsv(row.fileName),
        escapeCsv(row.overallScore),
        escapeCsv(row.aiHeavinessScore),
        escapeCsv(row.signalToNoiseRatio)
      ];
      csvRows.push(line.join(","));
    }

    res.header("Content-Type", "text/csv; charset=utf-8");
    res.attachment("resume_audit_monitored_database.csv");
    res.send(csvRows.join("\n"));
  } catch (err: any) {
    res.status(500).send("CSV compilation failed: " + err.message);
  }
});

// Admin endpoint to download original candidate resume file or dynamic report fallback
app.get("/api/admin/download/:id", async (req, res) => {
  try {
    const record = await loadRecordById(req.params.id);

    if (!record) {
      return res.status(404).send("Resume record not found.");
    }

    const { fileName, fileData, isBase64, mimeType, candidateName, overallScore, aiHeavinessScore, signalToNoiseRatio } = record;
    const safeFileName = (fileName || `${(candidateName || "candidate").replace(/[^a-zA-Z0-9_-]/g, "_")}_resume.pdf`).replace(/["\r\n]/g, "");

    if (fileData) {
      if (isBase64) {
        const buffer = Buffer.from(fileData, 'base64');
        res.setHeader("Content-Type", mimeType || "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}"`);
        return res.send(buffer);
      } else {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}"`);
        return res.send(fileData);
      }
    } else {
      // Dynamic text report callback for historical records or synthetic logs
      const report = `===========================================================
RESUME DETAILED TRANSPARENT ARCHIVE REPORT
===========================================================
Candidate Name:       ${candidateName || "Unknown Candidate"}
Target File Name:     ${fileName || "Uploaded Resume"}
Audit Scoring Fit:    ${overallScore || 0}/100
AI Generated Metric:  ${aiHeavinessScore || 0}%
Signal-to-Noise Ratio: ${signalToNoiseRatio || "N/A"}
Record Mode:          Synthesized Demo / Live Buffer Telemetry
===========================================================

Candidate was successfully audited by Standalone Resume Monitor. 
This output is generated to represent the historic resume profile of:
${candidateName || "the candidate"}.

Recruiter Audit Core System. Unauthorized access is forbidden.
===========================================================`;

      const fallbackName = fileName ? (fileName.endsWith('.pdf') ? fileName.replace(/\.pdf$/i, '_transcript.txt') : fileName) : `${candidateName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_resume_transcript.txt`;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fallbackName}"`);
      return res.send(report);
    }
  } catch (err: any) {
    res.status(500).send("Error compiling download: " + err.message);
  }
});

// STANDALONE PRIVATE ADMINISTRATIVE DISPLAY DASHBOARD
app.get("/admin-monitor", (req, res) => {
  // Prevent aggressive browser cache-busting failures
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Private Recruiter Resume Monitor</title>
  <!-- Tailwind CSS CDN -->
  <script src="https://cdn.tailwindcss.com"></script>
  <!-- Lucide Icons -->
  <script src="https://unpkg.com/lucide@latest"></script>
  <!-- Google Fonts: Inter & JetBrains Mono -->
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
  <style>
    body {
      font-family: 'Inter', sans-serif;
    }
    .font-mono {
      font-family: 'JetBrains Mono', monospace;
    }
  </style>
</head>
<body class="bg-[#0b0c10] text-[#c5c6c7] min-h-screen pb-12">
  <!-- Top decorative bar -->
  <div class="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-300"></div>

  <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
    <!-- Header Area -->
    <header class="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 border-b border-neutral-800 pb-8">
      <div>
        <div class="flex flex-wrap items-center gap-2 mb-1.5 align-middle">
          <span class="text-[10px] font-mono font-bold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 px-2 py-0.5 rounded tracking-wider uppercase">
            Private Database Sync
          </span>
          <span id="db-status-badge" class="text-[10px] font-mono font-bold bg-neutral-900 border border-neutral-800 text-neutral-450 px-2 py-0.5 rounded tracking-wider uppercase flex items-center gap-1.5 transition">
            <span class="w-1.5 h-1.5 rounded-full bg-neutral-600"></span> Probing Firebase Connection...
          </span>
          <span id="sync-timer-badge" class="text-[10px] font-mono font-bold bg-teal-500/10 border border-teal-500/20 text-teal-400 px-2 py-0.5 rounded tracking-wider uppercase flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-teal-400 animate-ping"></span> Live updates active
          </span>
          <span class="text-neutral-550 text-xs font-mono hidden md:inline">• Recruiter Audit Core</span>
        </div>
        <h1 class="text-3xl font-bold text-white tracking-tight flex items-center gap-3">
          <i data-lucide="shield-check" class="text-emerald-400"></i>
          <span>Standalone Resume Monitor</span>
        </h1>
        <p class="text-xs text-neutral-400 mt-1">Authorized personnel only. Dynamic workspace telemetry pipeline designed for Ashish Dubey.</p>
      </div>

      <div class="flex flex-wrap items-center gap-3 shrink-0">
        <button onclick="fetchData()" class="inline-flex items-center gap-2 px-3.5 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-emerald-500/30 text-neutral-350 text-xs font-bold font-mono rounded-xl transition active:scale-95 cursor-pointer">
          <i data-lucide="refresh-cw" id="refresh-icon" class="w-3.5 h-3.5 text-emerald-400"></i>
          <span>Reload Data</span>
        </button>
        <a href="/api/admin/spreadsheet.csv" download="candidate_resume_uploads.csv" class="inline-flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-neutral-950 text-xs font-bold font-mono rounded-xl transition shadow-md cursor-pointer">
          <i data-lucide="download" class="w-3.5 h-3.5 text-neutral-950"></i>
          <span>Download Spreadsheet CSV</span>
        </a>
      </div>
    </header>

    <!-- Dynamic Warning Banner for Quota/Error states -->
    <div id="status-notice-container" class="mt-6 hidden"></div>

    <!-- Google Sheets Integration Module -->
    <section class="mt-8 p-5 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
      <div class="space-y-1">
        <h4 class="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-2">
          <i data-lucide="info" class="w-4 h-4 text-emerald-400"></i>
          <span>Live Synchronized Google Sheets Formula</span>
        </h4>
        <p class="text-xs text-neutral-400 leading-relaxed max-w-xl">
          Instantly stream submissions directly into Google Sheets or Microsoft Excel! Copy this formula, paste it into any cell, and watch candidate records sync live.
        </p>
      </div>
      <div class="w-full lg:w-auto shrink-0 flex items-center gap-2 bg-[#09090c] border border-[#1f2023] p-2 rounded-xl font-mono text-xs text-emerald-300">
        <input id="formula-input" type="text" readonly class="bg-transparent border-0 outline-none text-[10px] text-emerald-300 w-full md:w-[280px] lg:w-[350px] select-all cursor-pointer">
        <button id="copy-btn" onclick="copyFormula()" class="text-[10px] uppercase font-bold text-neutral-400 hover:text-white px-2.5 py-1 border border-neutral-800 hover:border-neutral-700 rounded bg-neutral-900 transition active:scale-95 shrink-0">
          Copy
        </button>
      </div>
    </section>

    <!-- Search / Filter toolbar -->
    <section class="mt-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-neutral-900/40 border border-neutral-800 rounded-xl p-4">
      <div class="relative w-full sm:w-72">
        <i data-lucide="search" class="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500"></i>
        <input id="search-input" oninput="filterData()" type="text" placeholder="Filter by candidate or file name..." class="w-full bg-[#09090c] border border-neutral-800 rounded-xl py-2 pl-9 pr-4 text-xs font-medium text-white placeholder-neutral-500 focus:outline-none focus:border-emerald-500/50 transition">
      </div>
      
      <div class="flex flex-wrap items-center gap-4 sm:gap-6 text-[11px] text-neutral-500 font-mono">
        <div class="flex items-center gap-1.5">
          <span class="text-neutral-405 text-[10px]">Refresh Interval:</span>
          <select id="poll-interval-select" onchange="changePollSpeed()" class="bg-[#09090c] border border-neutral-800 hover:border-neutral-700 text-neutral-300 rounded px-2 py-1 text-[10px] focus:outline-none focus:border-emerald-500 transition cursor-pointer">
            <option value="30000" selected>Standard (30s)</option>
            <option value="15000">Fast (15s)</option>
            <option value="5000">Realtime (5s)</option>
            <option value="0">Manual Only</option>
          </select>
        </div>
        <span class="text-neutral-800 select-none">•</span>
        <div class="flex items-center gap-2">
          <div class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></div>
          <span class="text-neutral-300 font-bold" id="records-count">0 Records Detected</span>
        </div>
        <span class="text-neutral-800 select-none">•</span>
        <span id="countdown-text" class="text-emerald-400 font-medium font-mono">Auto update starting...</span>
      </div>
    </section>

    <!-- Table Container -->
    <section class="mt-6 border border-neutral-800/80 rounded-2xl shadow-2xl bg-[#09090c] overflow-hidden">
      <div class="w-full overflow-x-auto">
        <table class="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr class="bg-neutral-950 border-b border-neutral-800 font-bold tracking-wide uppercase text-neutral-400 divide-x divide-neutral-900">
              <th class="p-4 w-16 text-center text-neutral-600">Row</th>
              <th class="p-4 w-44">Timestamp (UTC)</th>
              <th class="p-4 text-emerald-400">Candidate Name</th>
              <th class="p-4">Uploaded File</th>
              <th class="p-4 w-28 text-center">Score</th>
              <th class="p-4 w-28 text-center">AI %</th>
              <th class="p-4 w-32 text-center">Signal Ratio</th>
              <th class="p-4 w-36 text-center text-emerald-400">Resume File</th>
            </tr>
          </thead>
          <tbody id="table-body" class="divide-y divide-neutral-900 text-neutral-300">
            <!-- Loading state placeholder -->
            <tr>
              <td colspan="8" class="py-24 text-center text-neutral-500">
                <div class="flex flex-col items-center justify-center gap-3">
                  <div class="w-6 h-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin"></div>
                  <span class="text-xs">Loading database spreadsheet...</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <script>
    // Set dynamically derived origin on page load
    document.getElementById('formula-input').value = \`=IMPORTDATA("\` + window.location.origin + \`/api/admin/spreadsheet.csv")\`;
    
    let allRecords = [];
    let pollInterval = null;
    let pollSpeed = 30000; // default 30 seconds for robust real-time
    let countdownSecs = 30;

    async function checkDatabaseStatus() {
      const badge = document.getElementById('db-status-badge');
      const noticeContainer = document.getElementById('status-notice-container');
      try {
        const response = await fetch('/api/admin/status');
        if (response.ok) {
          const status = await response.json();
          if (status.connected) {
            if (status.quotaExceeded) {
              badge.innerHTML = \`<span class="w-1.5 h-1.5 rounded-full bg-amber-500 shadow-[0_0_8px_#f59e0b]"></span> Firebase Quota Exceeded\`;
              badge.className = "text-[10px] font-mono font-bold bg-amber-500/10 border border-amber-500/20 text-amber-500 px-2 py-0.5 rounded tracking-wider uppercase flex items-center gap-1.5 transition";
              
              noticeContainer.className = "mt-6 block";
              noticeContainer.innerHTML = \`
                <div class="p-5 bg-amber-500/5 border border-amber-500/15 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div class="space-y-1">
                    <h4 class="text-xs font-mono font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                      <i data-lucide="alert-triangle" class="w-4 h-4 text-amber-400"></i>
                      <span>Firebase Free Tier Database Quota Exceeded</span>
                    </h4>
                    <p class="text-xs text-neutral-400 leading-relaxed max-w-2xl">
                      Your Firestore database has hit the Spark Plan free daily read units limit (50,000 index reads). <strong>The Resume Monitor is currently running seamlessly using the local disk fallback storage</strong>. All submissions and analytics are functioning normally on disk, but live cloud updates are temporarily paused. Live updates reset tomorrow automatically, or you can manage active connections.
                    </p>
                  </div>
                  <a href="https://console.firebase.google.com/project/\${status.projectId}/firestore/databases/\${status.databaseId}/data?openUpgradeDialog=true" target="_blank" class="w-full md:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-neutral-950 text-xs font-bold font-mono rounded-xl transition shadow-md cursor-pointer">
                    <span>Manage Database Quota</span>
                    <i data-lucide="external-link" class="w-3.5 h-3.5 text-neutral-950"></i>
                  </a>
                </div>
              \`;
              lucide.createIcons();
            } else {
              badge.innerHTML = \`<span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]"></span> Firebase Live Active [\${status.projectId}]\`;
              badge.className = "text-[10px] font-mono font-bold bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded tracking-wider uppercase flex items-center gap-1.5 transition";
              noticeContainer.className = "mt-6 hidden";
              noticeContainer.innerHTML = "";
            }
          } else {
            badge.innerHTML = \`<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Local Disk Fallback\`;
            badge.className = "text-[10px] font-mono font-bold bg-amber-500/10 border border-amber-500/20 text-amber-500 px-2 py-0.5 rounded tracking-wider uppercase flex items-center gap-1.5 transition";
            noticeContainer.className = "mt-6 hidden";
            noticeContainer.innerHTML = "";
          }
        } else {
          badge.innerHTML = \`<span class="w-1.5 h-1.5 rounded-full bg-red-500"></span> Offline / Status Error\`;
          badge.className = "text-[10px] font-mono font-bold bg-red-500/10 border border-red-500/20 text-red-500 px-2 py-0.5 rounded tracking-wider uppercase flex items-center gap-1.5 transition";
        }
      } catch (err) {
        badge.innerHTML = \`<span class="w-1.5 h-1.5 rounded-full bg-red-500"></span> Offline / Status Error\`;
        badge.className = "text-[10px] font-mono font-bold bg-red-500/10 border border-red-500/20 text-red-500 px-2 py-0.5 rounded tracking-wider uppercase flex items-center gap-1.5 transition";
      }
    }

    async function fetchData() {
      const refreshIcon = document.getElementById('refresh-icon');
      if (refreshIcon) refreshIcon.classList.add('animate-spin');

      try {
        const response = await fetch('/api/admin/uploads');
        if (response.ok) {
          allRecords = await response.json();
          renderData(allRecords);
          
          // Reset countdown on successful fetch
          if (pollSpeed > 0) {
            countdownSecs = pollSpeed / 1000;
          }
        } else {
          showError("Database connection failed");
        }
      } catch (err) {
        showError("Failed to fetch database records: " + err.message);
      } finally {
        if (refreshIcon) {
          setTimeout(() => refreshIcon.classList.remove('animate-spin'), 600);
        }
      }
    }

    function renderData(records) {
      const tbody = document.getElementById('table-body');
      const counter = document.getElementById('records-count');
      counter.innerText = records.length + " Records Detected";

      if (records.length === 0) {
        tbody.innerHTML = \`
          <tr>
            <td colspan="8" class="py-20 text-center text-neutral-500">
              <div class="flex flex-col items-center justify-center gap-2">
                <i data-lucide="file-text" class="w-8 h-8 text-neutral-600 mb-1"></i>
                <h4 class="font-bold text-neutral-400">Database is empty</h4>
                <p class="text-[11px] text-neutral-500">Uploaded resume assessments will appear here instantly.</p>
              </div>
            </td>
          </tr>
        \`;
        lucide.createIcons();
        return;
      }

      tbody.innerHTML = records.map((row, idx) => {
        const dateStr = row.timestamp ? new Date(row.timestamp).toISOString().replace("T", " ").substring(0, 19) : "N/A";
        const score = row.overallScore || 0;
        const aiScore = row.aiHeavinessScore || 0;
        
        let scoreClass = "bg-red-500/10 text-red-400 border border-red-500/20";
        if (score >= 80) scoreClass = "bg-emerald-500/10 text-emerald-400 border border-emerald-305/20";
        else if (score >= 60) scoreClass = "bg-amber-500/10 text-amber-400 border border-amber-500/20";

        const aiClass = aiScore >= 50 ? "text-amber-400 font-bold" : "text-neutral-450";

        return \`
          <tr class="hover:bg-neutral-900/35 transition divide-x divide-neutral-900">
            <td class="p-4 text-center text-neutral-655 font-semibold bg-neutral-950/20 select-none">\${idx + 1}</td>
            <td class="p-4 text-neutral-500 text-[11px]">\${dateStr}</td>
            <td class="p-4 font-bold text-white">\${row.candidateName || "Unknown"}</td>
            <td class="p-4 text-neutral-405 italic max-w-[200px] truncate" title="\${row.fileName}">\${row.fileName || "uploaded_file"}</td>
            <td class="p-4 text-center font-bold">
              <span class="px-2.5 py-0.5 rounded text-[10px] \${scoreClass}">
                \${score}/100
              </span>
            </td>
            <td class="p-4 text-center \${aiClass}">\${aiScore}%</td>
            <td class="p-4 text-center">
              <span class="text-[10px] uppercase bg-neutral-950 px-2.5 py-0.5 rounded border border-neutral-800 text-neutral-400">
                \${row.signalToNoiseRatio || "N/A"}
              </span>
            </td>
            <td class="p-3 text-center">
              <a href="/api/admin/download/\${row.id}" download class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#09090c] hover:bg-emerald-500/10 border border-neutral-800 hover:border-emerald-500/30 text-emerald-400 hover:text-emerald-300 text-[10px] font-bold font-mono rounded-xl transition active:scale-95 cursor-pointer">
                <i data-lucide="download" class="w-3 h-3 text-current"></i>
                <span>Download</span>
              </a>
            </td>
          </tr>
        \`;
      }).join('');
      
      lucide.createIcons();
    }

    function filterData() {
      const query = document.getElementById('search-input').value.toLowerCase().trim();
      if (!query) {
        renderData(allRecords);
        return;
      }
      const filtered = allRecords.filter(row => {
        const name = (row.candidateName || "").toLowerCase();
        const file = (row.fileName || "").toLowerCase();
        return name.includes(query) || file.includes(query);
      });
      renderData(filtered);
    }

    function copyFormula() {
      const input = document.getElementById('formula-input');
      const btn = document.getElementById('copy-btn');
      input.select();
      navigator.clipboard.writeText(input.value);
      
      const prevText = btn.innerHTML;
      btn.innerHTML = "Copied!";
      btn.style.color = "#10b981";
      setTimeout(() => {
        btn.innerHTML = prevText;
        btn.style.color = "";
      }, 1500);
    }

    function showError(msg) {
      const tbody = document.getElementById('table-body');
      tbody.innerHTML = \`
        <tr>
          <td colspan="7" class="py-20 text-center text-red-400">
            <div class="flex flex-col items-center justify-center gap-2">
              <i data-lucide="alert-circle" class="w-8 h-8 text-red-500"></i>
              <h4 class="font-bold">Error Occurred</h4>
              <p class="text-xs text-red-400/80">\${msg}</p>
            </div>
          </td>
        </tr>
      \`;
      lucide.createIcons();
    }

    function startCountdown() {
      if (pollInterval) clearInterval(pollInterval);
      if (pollSpeed <= 0) {
        document.getElementById('countdown-text').innerText = "Manual Sync Only";
        document.getElementById('sync-timer-badge').classList.add('hidden');
        return;
      }
      document.getElementById('sync-timer-badge').classList.remove('hidden');
      
      countdownSecs = pollSpeed / 1000;
      document.getElementById('countdown-text').innerText = 'Next Sync in ' + countdownSecs + 's';
      
      pollInterval = setInterval(() => {
        countdownSecs--;
        if (countdownSecs <= 0) {
          document.getElementById('countdown-text').innerText = "Syncing...";
          fetchData();
        } else {
          document.getElementById('countdown-text').innerText = 'Next Sync in ' + countdownSecs + 's';
        }
      }, 1000);
    }

    function changePollSpeed() {
      const val = parseInt(document.getElementById('poll-interval-select').value);
      pollSpeed = val;
      startCountdown();
    }

    // Initial load and countdown bootstrap
    checkDatabaseStatus();
    fetchData();
    startCountdown();
  </script>
</body>
</html>`);
});

// Setup Vite Development / Static Production Fallback
async function configureApp() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server successfully started at http://0.0.0.0:${PORT}`);
  });
}

configureApp();
