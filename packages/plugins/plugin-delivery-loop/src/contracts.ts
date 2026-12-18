export const profiles = {
  effenco: { name: "Effenco", checks: ["YouTrack scope", "Focused checks", "Review handoff"] },
  sellhand: { name: "Sellhand", checks: ["Focused checks", "Tenant isolation", "Pushed", "Deployed", "Live checkout", "Merchant acceptance"] },
  saleshornets: { name: "Saleshornets", checks: ["Focused checks", "Pushed", "Deployed", "Signed-in CRM journey", "Sales outcome"] },
  outnow: { name: "OutNow.ca", checks: ["Focused checks", "Pushed", "Deployed", "Distinct verified outings", "Save to invitation"] },
} as const;

export type Profile = keyof typeof profiles;
export type Evidence = { check: string; result: "passed" | "failed" | "unknown"; reference: string };
export type RecordInput = {
  version: number;
  revision: string;
  target?: string;
  next: string;
  evidence?: Evidence;
  blocker?: { owner: string; condition: string };
  correction?: boolean;
  inScope?: boolean;
  reopened?: boolean;
};
export type Delivery = {
  companyId: string;
  projectId: string;
  issueId: string;
  identifier: string;
  title: string;
  status: string;
  profile: Profile;
  version: number;
  revision: string;
  target?: string;
  next: string;
  evidence: (Evidence & { source: "board" | "agent" })[];
  blocker: RecordInput["blocker"] | null;
  corrected: boolean;
  inScope: boolean;
  reopened: boolean;
  experiment?: { host: string; taskKind: string; skill: string; used: boolean };
  updatedAt: string | null;
  lastSignal: string | null;
  wake: "pending" | "queued" | "declined" | null;
  missing: string[];
  ready: boolean;
};
export type Brief = {
  projects: {
    projectId: string;
    profile: Profile;
    items: Delivery[];
    advice: string | null;
    truncated: boolean;
  }[];
};
