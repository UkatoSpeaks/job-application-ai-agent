export interface ContactInfo {
  name?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
  github?: string;
  portfolio?: string;
  location?: string;
}

export interface WorkExperience {
  job_title: string;
  company: string;
  location?: string;
  start_date?: string;
  end_date?: string;
  responsibilities: string[];
}

export interface Education {
  degree: string;
  field_of_study?: string;
  institution: string;
  location?: string;
  graduation_year?: string;
}

export interface Project {
  title: string;
  description: string;
  technologies?: string[];
  links?: string[];
}

export interface ParsedResume {
  contact_info: ContactInfo;
  summary: string;
  skills: string[];
  work_experience: WorkExperience[];
  education: Education[];
  projects: Project[];
  certifications: string[];
}

export interface ResumeValidation {
  is_valid: boolean;
  score: number;
  issues: string[];
  suggestions: string[];
}

export interface ResumeScore {
  total_score: number;
  breakdown: Record<string, number>;
}

export interface ResumeAnalysis {
  strengths: string[];
  weaknesses: string[];
  actionable_recommendations: string[];
}

export interface ResumeUploadResponse {
  filename: string;
  extracted_text: string;
  parsed_resume: ParsedResume;
  validation: ResumeValidation;
  score: ResumeScore;
  analysis: ResumeAnalysis;
}

export interface ParsedJobDescription {
  title: string;
  company: string;
  location?: string;
  summary: string;
  responsibilities: string[];
  required_skills: string[];
  preferred_skills?: string[];
  qualifications?: string[];
}

export interface MatchDetails {
  score?: number;
  similarity?: number;
  matched_skills: string[];
  missing_skills: string[];
  matched_keywords: string[];
  missing_keywords: string[];
  recommendations: string[];
}

export type EvidenceVerdict = 'met' | 'partial' | 'missing';

export interface EvidenceItem {
  requirement: string;
  priority: 'required' | 'preferred';
  verdict: EvidenceVerdict;
  /** Lines copied from the user's resume (1-based line numbers). */
  evidence: { line: number; text: string }[];
  reason: string;
  verified: boolean;
}

export interface EvidenceMapData {
  items: EvidenceItem[];
  score: number;
  counts: Record<EvidenceVerdict, number>;
  source: 'llm' | 'fallback';
}

export interface JobMatchResponse {
  resume: ParsedResume;
  job_description: ParsedJobDescription;
  match: MatchDetails;
  similarity: number;
}

export interface ResumeTailorResponse {
  original_resume: ParsedResume;
  tailored_resume: ParsedResume;
  summary_of_changes: string[];
  targeted_keywords_added: string[];
}

export interface JobAgentResponse {
  success: boolean;
  job: ParsedJobDescription;
  match: MatchDetails;
  /** Missing on older saved analyses and when the evidence check fell back. */
  evidence_map?: EvidenceMapData | null;
  original_resume?: ParsedResume | null;
  tailored_resume?: ParsedResume | null;
  cover_letter?: string | CoverLetterDetails;
  validation?: {
    tailored_resume?: ResumeValidationIssue;
    cover_letter?: ResumeValidationIssue;
  };
  /** How the agent ran, one event per finished node. Missing on older saved analyses. */
  trace?: TraceEvent[];
}

/**
 * One agent progress event. "started" is only streamed live; saved traces
 * hold the finished events (done / retry / error).
 */
export interface TraceEvent {
  node: string;
  status: 'started' | 'done' | 'retry' | 'error';
  message: string;
  duration_ms: number;
  data: Record<string, unknown> | null;
}

export interface CoverLetterDetails {
  cover_letter?: string;
  email_subject?: string;
  email_body?: string;
  recipient?: string;
  company?: string;
  role?: string;
  content?: string;
}

export interface ResumeValidationIssue {
  is_valid?: boolean;
  score?: number;
  issues?: string[];
  suggestions?: string[];
}

/** Row shape returned by GET /job-agent/history (distinct from JobAgentResponse). */
export interface HistoryItem {
  id: string;
  jobTitle: string;
  company: string;
  location: string;
  matchScore: number;
  dateAnalyzed: string;
  status: string;
  missingSkillsCount: number;
  matchedSkillsCount: number;
  result_data?: JobAgentResponse;
}

export type ActiveTab = 'job-agent' | 'resume-analyzer' | 'job-matcher' | 'resume-tailor' | 'cover-letter';

export interface User {
  id: number;
  name: string;
  email: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}
