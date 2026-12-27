/** Forge sunucu istemcisi. Bütün yollar /api altında ve giriş ister. */
import { t } from "@/src/i18n";
import { SERVER, session } from "@/src/session";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const { token } = session.get();
  const abort = new AbortController();
  // Ücretsiz sunucu uykudan yaklaşık bir dakikada uyanır.
  const timer = setTimeout(() => abort.abort(), 90_000);
  let res: Response;
  try {
    res = await fetch(`${SERVER}/api${path}`, {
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
  push?: boolean;
  auto_memory?: boolean;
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
  kind?: 'site' | 'mobile' | 'code' | 'chat';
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

/** Projedeki resim. `url` sunucu köküne göredir ve oturum istemez. */
export interface Asset {
  id: string;
  path: string;
  url: string;
}

export const assetUrl = (a: Asset) => SERVER + a.url;
export const siteImages = (list: Asset[]) => list.map((a) => ({ path: a.path, url: assetUrl(a) }));

export interface Message {
  id: string;
  project_id: string;
  role: 'user' | 'assistant';
  content: string;
  file_ids: string[];
  image_base64?: string | null;
  images?: Asset[];
  memories?: { id: string; content: string }[];
  queued?: boolean;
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
  phase: 'generating' | 'validating' | 'drawing' | 'done' | 'error';
  partial: string;
  writing: string[];
  result: SendMessageResult | null;
  error: string | null;
  next?: string | null;
}

export const api = {
  login: (email: string, password: string) =>
    req<{ token: string }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => req<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  me: () => req<Me>('/me'),

  setAutoMemory: (on: boolean) => req<{ auto_memory: boolean }>('/me', { method: 'PATCH', body: JSON.stringify({ auto_memory: on }) }),
  addPush: (token: string) => req<{ ok: boolean }>('/push', { method: 'POST', body: JSON.stringify({ token }) }),
  removePush: (token: string) => req<{ ok: boolean }>('/push/remove', { method: 'POST', body: JSON.stringify({ token }) }),
  testPush: () => req<{ ok: boolean }>('/push/test', { method: 'POST' }),

  listProjects: (opts?: { q?: string; archived?: boolean }) => {
    const params = new URLSearchParams();
    if (opts?.q) params.set('q', opts.q);
    if (opts?.archived !== undefined) params.set('archived', String(opts.archived));
    const qs = params.toString();
    return req<Project[]>(`/projects${qs ? `?${qs}` : ''}`);
  },
  getProject: (id: string) => req<Project>(`/projects/${id}`),
  createProject: (title?: string, model?: string | null) =>
    req<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify({ title, model: model || null }),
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
    imageIds?: string[],
    attachments?: TextAttachment[],
  ) =>
    req<JobStartResponse>(`/projects/${projectId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        image_ids: imageIds ?? [],
        attachments: attachments ?? [],
      }),
    }),
  cancelMessage: (messageId: string) => req<{ deleted: string }>(`/messages/${messageId}`, { method: 'DELETE' }),
  addAsset: (projectId: string, name: string, data: string) =>
    req<Asset>(`/projects/${projectId}/assets`, { method: 'POST', body: JSON.stringify({ name, data }) }),
  listAssets: (projectId: string) => req<Asset[]>(`/projects/${projectId}/assets`),
  deleteAsset: (projectId: string, assetId: string) =>
    req<{ deleted: string }>(`/projects/${projectId}/assets/${assetId}`, { method: 'DELETE' }),
  activeJob: (projectId: string) => req<{ job_id: string | null }>(`/projects/${projectId}/job`),
  getJob: (jobId: string) => req<JobStatus>(`/jobs/${jobId}`),

  listFiles: (projectId: string) =>
    req<FileEntry[]>(`/projects/${projectId}/files`),
  zipLink: (projectId: string) =>
    req<{ path: string; name: string }>(`/projects/${projectId}/zip`, { method: 'POST' }),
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
