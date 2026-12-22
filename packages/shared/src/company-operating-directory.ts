export interface LocalizedCompanyText {
  en: string;
  fr: string;
}

export interface OperatingDirectorySeat {
  id: string;
  manager: string;
  department: string;
  team: string;
  title: string;
  responsibility: string;
  fr: {
    department: string;
    team: string;
    title: string;
    responsibility: string;
  };
}

export interface OperatingDirectoryDepartment {
  id: string;
  agent: string;
  mandate: LocalizedCompanyText;
  metrics: LocalizedCompanyText[];
}

export interface OperatingDirectoryRole {
  duty: LocalizedCompanyText;
  evidence: LocalizedCompanyText;
}

export interface OperatingDirectoryDecision {
  id: string;
  title: LocalizedCompanyText;
  owner: string;
  handoff: LocalizedCompanyText;
}

export interface OperatingDirectoryPolicy {
  id: string;
  title: LocalizedCompanyText;
  owner: string;
  departments: string[];
  rule: LocalizedCompanyText;
  escalation: LocalizedCompanyText;
}

export interface OperatingDirectoryProcess {
  id: string;
  owner: string;
  departments: string[];
  operators: string[];
  policies: string[];
  trigger: LocalizedCompanyText;
  evidence: LocalizedCompanyText;
}

export interface OperatingDirectoryRoutine {
  title: string;
  owner: string;
  processes: string[];
  trigger: LocalizedCompanyText;
  evidence: LocalizedCompanyText;
}

export interface OperatingDirectoryGuide {
  id: string;
  category: string;
  title: LocalizedCompanyText;
  summary: LocalizedCompanyText;
  info: LocalizedCompanyText[];
  steps: Array<{ who: string; text: LocalizedCompanyText; link?: string }>;
  blockers: LocalizedCompanyText[];
  failure: LocalizedCompanyText[];
}

export interface CompanyOperatingDirectory {
  plan: OperatingDirectorySeat[];
  catalog: {
    departments: OperatingDirectoryDepartment[];
    roles: Record<string, OperatingDirectoryRole>;
    decisions: OperatingDirectoryDecision[];
    policies: OperatingDirectoryPolicy[];
    processes: OperatingDirectoryProcess[];
    routines: OperatingDirectoryRoutine[];
  };
  guides: OperatingDirectoryGuide[];
  adminUrl?: string;
  summary?: {
    capturedAt: string;
    staffed: string[];
    approved: string[];
    runs: {
      active: number;
      blocked: number;
      overdue: number;
      pending: number;
      verified: number;
      founder: number;
    };
    activation: {
      live: number;
      first: number;
      waiting: number;
      truncated: boolean;
    } | null;
  };
}
