import type { Chat } from "@google/genai";

export enum MessageRole {
  USER = "user",
  MODEL = "model",
  ERROR = "error"
}

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: Date;
}

export enum ModelProvider {
  GEMINI = "Gemini",
  CHATGPT = "ChatGPT",
}

export interface AIModel {
  id: string;
  name: string;
  provider: ModelProvider;
  isPlaceholder?: boolean;
}


// -----------------------------------------------
// CLEAN CORE ANALYZER TYPE MODELS
// -----------------------------------------------

export interface CleanCoreSummary {
  language: string;
  linesOfCode: number;
  overallScore: number; // 0–100
  riskLevel: "High" | "Medium" | "Low";
  totalViolations: number;
}

export interface CleanCoreViolation {
  id: string;              // e.g., EXT001, SEC003
  description: string;
  line: number | null;     // null if unknown
  snippet: string;
  severity: "High" | "Medium" | "Low";
  sapGuideline: string;    // reference text
  fixRecommendation: string;
}

export interface CleanCoreViolationsByCategory {
  extensibility: CleanCoreViolation[];
  upgradeSafety: CleanCoreViolation[];
  cloudReadiness: CleanCoreViolation[];
  security: CleanCoreViolation[];
  quality: CleanCoreViolation[];
}

export interface SeverityBreakdown {
  high: number;
  medium: number;
  low: number;
}

export interface GuidelineMapping {
  violationId: string;
  sapPrinciple: string;
  reference: string;     // URL or SAP guideline reference
  explanation: string;
}

export interface AutoFix {
  violationId: string;
  fixedSnippet: string;
  explanation: string;
}

export interface CleanCoreReport {
  summary: CleanCoreSummary;
  violations: CleanCoreViolationsByCategory;
  severityBreakdown: SeverityBreakdown;
  guidelineMapping: GuidelineMapping[];
  autoFixes: AutoFix[];
  cleanedCode: string;      // Full cleaned code
  recommendations: string[]; // Best practices
}
