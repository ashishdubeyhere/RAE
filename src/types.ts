export interface AuditOverview {
  overallScore: number;
  summary: string;
  recruiterPerspective: string;
  readingTimeSeconds: number;
  signalToNoiseRatio: string;
  credibilityScore: number;
  competitivenessIndex: number;
  readabilityScore: number;
  strongAspects: string[];
  keyAreasToFix: string[];
  candidateName?: string;
}

export interface ProblematicPhrase {
  phrase: string;
  reason: string;
  rewrite: string;
  alternative: string;
}

export interface AIDetector {
  aiHeavinessScore: number;
  humanAuthenticityScore: number;
  suspicionLevel: string; // 'Low' | 'Medium' | 'High'
  problematicPhrases: ProblematicPhrase[];
}

export interface RecruiterRisk {
  title: string;
  severity: string; // 'High' | 'Medium' | 'Low'
  recruiterImpact: string;
  fix: string;
}

export interface ATSValidationError {
  issue: string;
  impact: string;
  fix: string;
}

export interface ATSCompatibility {
  score: number;
  findings: string[];
  risks: ATSValidationError[];
  keywordOptimization: string;
  missingMetricsDetection: string;
}

export interface SalaryLimit {
  min: number;
  max: number;
}

export interface SalaryBenchmark {
  benchmarkINR: SalaryLimit;
  benchmarkUSD: SalaryLimit;
  marketAverageUSD: number;
  status: string; // 'Underpaid' | 'Overpaid' | 'At Market Rate'
  globalRemoteEstimateUSD: number;
  skillsAffectingCompensation: string[];
}

export interface CareerShiftPivot {
  title: string;
  difficulty: string; // 'Easy' | 'Medium' | 'Hard'
  salaryPotentialUSD: string;
  missingSkills: string[];
  bestRemoteRole: boolean;
  highestSalaryRole: boolean;
}

export interface InterviewPrepQuestion {
  question: string;
  whyAsked: string;
  strongAnswer: string;
  weakAnswer: string;
  evaluationCriteria: string;
  starGuidance: string;
}

export interface BulletRewrite {
  before: string;
  after: string;
  metricReason: string;
}

export interface IdentifiedSkill {
  name: string;
  category: string;
  marketTrend: string; // 'Exploding' | 'Stable' | 'Declining' | 'Muted'
  futureProofScore: number; // 0 to 100
  recruiterTake: string;
}

export interface IrrelevantSkill {
  name: string;
  reason: string;
  action: string;
}

export interface MissingSkillRecommendation {
  name: string;
  importance: string; // 'Critical' | 'High' | 'Medium'
  whyItMatters: string;
  suggestedYoutubeCourse: {
    title: string;
    channel: string;
    linkQuery: string;
  };
}

export interface SkillsAnalysis {
  identified: IdentifiedSkill[];
  irrelevant: IrrelevantSkill[];
  missing: MissingSkillRecommendation[];
}

export interface ExperienceBlockCorrection {
  roleTitle: string;
  company: string;
  bulletsBefore: string[];
  bulletsAfter: string[];
  why: string;
}

export interface BrutallyHonestCorrectedResume {
  rawSummaryBefore: string;
  correctedSummaryAfter: string;
  layoutCritiqueBefore: string;
  layoutActionAfter: string;
  experienceBlockCorrection: ExperienceBlockCorrection[];
}

export interface CompleteAuditResponse {
  overview: AuditOverview;
  aiDetector: AIDetector;
  recruiterRisks: RecruiterRisk[];
  ats: ATSCompatibility;
  salary: SalaryBenchmark;
  careerShift: CareerShiftPivot[];
  interviewPrep: InterviewPrepQuestion[];
  bulletRewrites: BulletRewrite[];
  skillsAnalysis: SkillsAnalysis;
  brutallyHonestCorrectedResume: BrutallyHonestCorrectedResume;
}
