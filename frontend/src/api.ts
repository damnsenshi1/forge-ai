/**
 * Cofounder OS API client.
 * BASE = EXPO_PUBLIC_BACKEND_URL from .env, all routes are /api-prefixed.
 */
import { getLocale } from "@/src/i18n";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API ${path} → ${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

export type Stage = 'ideation' | 'prototype' | 'beta' | 'launched';

export interface Project {
  id: string;
  name: string;
  idea: string;
  stage: Stage;
  created_at: string;
  updated_at: string;
}

export interface Artifact {
  id: string;
  project_id: string;
  kind: 'plan' | 'pmf' | 'moat' | 'premortem' | 'growth';
  content: any;
  created_at: string;
}

export interface Decision {
  id: string;
  project_id?: string | null;
  title: string;
  context: string;
  decision_type: 'type1' | 'type2';
  outcome?: string | null;
  ai_critique?: string | null;
  created_at: string;
}

export interface Insights {
  projects: number;
  decisions: number;
  artifacts: number;
  type1_decisions: number;
  type2_decisions: number;
  avg_pmf_score: number;
}

export const api = {
  listProjects: () => req<Project[]>('/projects'),
  getProject: (id: string) => req<Project>(`/projects/${id}`),
  createProject: (p: { name: string; idea: string; stage?: Stage }) =>
    req<Project>('/projects', { method: 'POST', body: JSON.stringify(p) }),
  deleteProject: (id: string) =>
    req<{ deleted: string }>(`/projects/${id}`, { method: 'DELETE' }),

  listArtifacts: (projectId: string) =>
    req<Artifact[]>(`/projects/${projectId}/artifacts`),
  generateArtifact: (projectId: string, kind: Artifact['kind']) =>
    req<Artifact>(
      `/projects/${projectId}/artifacts/${kind}?locale=${getLocale()}`,
      { method: 'POST' },
    ),

  listDecisions: () => req<Decision[]>('/decisions'),
  logDecision: (d: {
    title: string;
    context: string;
    decision_type: 'type1' | 'type2';
    project_id?: string;
  }) =>
    req<Decision>(`/decisions?locale=${getLocale()}`, {
      method: 'POST',
      body: JSON.stringify(d),
    }),
  deleteDecision: (id: string) =>
    req<{ deleted: string }>(`/decisions/${id}`, { method: 'DELETE' }),

  insights: () => req<Insights>('/insights'),
};
