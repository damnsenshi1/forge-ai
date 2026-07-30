/**
 * Forge API client.
 * BASE = EXPO_PUBLIC_BACKEND_URL from .env, all routes are /api-prefixed.
 */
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

export interface Project {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  file_count: number;
}

export interface Message {
  id: string;
  project_id: string;
  role: 'user' | 'assistant';
  content: string;
  file_ids: string[];
  image_base64?: string | null;
  created_at: string;
}

export interface FileEntry {
  id: string;
  project_id: string;
  message_id: string;
  path: string;
  language: string;
  content: string;
  created_at: string;
}

export interface SendMessageResult {
  user_message: Message;
  assistant_message: Message;
  files: FileEntry[];
}

export interface JobStartResponse {
  job_id: string;
  user_message: Message;
}

export interface JobStatus {
  id: string;
  project_id: string;
  status: 'pending' | 'done' | 'error';
  phase?: 'generating' | 'validating' | 'done' | 'error';
  result: SendMessageResult | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
}

export const api = {
  listProjects: () => req<Project[]>('/projects'),
  getProject: (id: string) => req<Project>(`/projects/${id}`),
  createProject: (title?: string) =>
    req<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  deleteProject: (id: string) =>
    req<{ deleted: string }>(`/projects/${id}`, { method: 'DELETE' }),

  listMessages: (projectId: string) =>
    req<Message[]>(`/projects/${projectId}/messages`),
  sendMessage: (projectId: string, content: string, imageBase64?: string | null) =>
    req<JobStartResponse>(`/projects/${projectId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, image_base64: imageBase64 ?? null }),
    }),
  getJob: (jobId: string) => req<JobStatus>(`/jobs/${jobId}`),

  listFiles: (projectId: string) =>
    req<FileEntry[]>(`/projects/${projectId}/files`),
  getFile: (fileId: string) => req<FileEntry>(`/files/${fileId}`),
};
