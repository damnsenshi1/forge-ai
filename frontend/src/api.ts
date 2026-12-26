/** Forge sunucu istemcisi. Bütün yollar /api altında ve giriş ister. */
import { t } from "@/src/i18n";
import { session } from "@/src/session";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const { server, token } = session.get();
  if (!server) throw new ApiError(t("errors.noServer"), 0);
  const abort = new AbortController();
  // Ücretsiz sunucu uykudan yaklaşık bir dakikada uyanır.
  const timer = setTimeout(() => abort.abort(), 90_000);
  let res: Response;
  try {
    res = await fetch(`${server}/api${path}`, {
      ...init,
      signal: abort.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    throw new ApiError(t("errors.network"), 0);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {}
    // Oturum düştüyse giriş ekranına dönülür.
    if (res.status === 401 && token && session.get().token === token) await session.clear();
    throw new ApiError(detail || t("errors.generic"), res.status);
  }
  return res.json() as Promise<T>;
}

export interface Me {
  email: string;
  used_today: number;
  daily_limit: number;
  version: string;
}

export interface Project {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  file_count: number;
  archived: boolean;
  model: string;
}

export interface ModelInfo {
  key: string;
  provider: string;
  label: string;
  free: boolean;
}

export interface MemoryEntry {
  id: string;
  content: string;
  enabled: boolean;
  created_at: string;
}

export interface TextAttachment {
  name: string;
  content: string;
}

export interface Message {
  id: string;
  project_id: string;
  role: 'user' | 'assistant';
  content: string;
  file_ids: string[];
  image_base64?: string | null;
  model?: string | null;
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
  phase: 'generating' | 'validating' | 'done' | 'error';
  partial: string;
  writing: string[];
  result: SendMessageResult | null;
  error: string | null;
}

export const api = {
  login: (email: string, password: string) =>
    req<{ token: string }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (email: string, password: string, code: string) =>
    req<{ token: string }>('/auth/register', { method: 'POST', body: JSON.stringify({ email, password, code }) }),
  logout: () => req<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  me: () => req<Me>('/me'),

  listProjects: (opts?: { q?: string; archived?: boolean }) => {
    const params = new URLSearchParams();
    if (opts?.q) params.set('q', opts.q);
    if (opts?.archived !== undefined) params.set('archived', String(opts.archived));
    const qs = params.toString();
    return req<Project[]>(`/projects${qs ? `?${qs}` : ''}`);
  },
  getProject: (id: string) => req<Project>(`/projects/${id}`),
  createProject: (title?: string) =>
    req<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  updateProject: (id: string, patch: { title?: string; archived?: boolean; model?: string }) =>
    req<Project>(`/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteProject: (id: string) =>
    req<{ deleted: string }>(`/projects/${id}`, { method: 'DELETE' }),

  listModels: () => req<{ default: string; models: ModelInfo[] }>('/models'),

  listMessages: (projectId: string) =>
    req<Message[]>(`/projects/${projectId}/messages`),
  sendMessage: (
    projectId: string,
    content: string,
    imageBase64?: string | null,
    attachments?: TextAttachment[],
  ) =>
    req<JobStartResponse>(`/projects/${projectId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        image_base64: imageBase64 ?? null,
        attachments: attachments ?? [],
      }),
    }),
  activeJob: (projectId: string) => req<{ job_id: string | null }>(`/projects/${projectId}/job`),
  getJob: (jobId: string) => req<JobStatus>(`/jobs/${jobId}`),

  listFiles: (projectId: string) =>
    req<FileEntry[]>(`/projects/${projectId}/files`),
  getFile: (fileId: string) => req<FileEntry>(`/files/${fileId}`),
  updateFile: (fileId: string, content: string) =>
    req<FileEntry>(`/files/${fileId}`, {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),

  listMemory: () => req<MemoryEntry[]>('/memory'),
  addMemory: (content: string) =>
    req<MemoryEntry>('/memory', {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  updateMemory: (id: string, patch: { content?: string; enabled?: boolean }) =>
    req<MemoryEntry>(`/memory/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteMemory: (id: string) =>
    req<{ deleted: string }>(`/memory/${id}`, { method: 'DELETE' }),
};
