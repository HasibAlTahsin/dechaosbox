// apps/web/src/lib/api.ts
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api/v1';

async function apiFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token =
    typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export const api = {
  health: () => apiFetch<{ status: string }>('/health'),

  auth: {
    login: (email: string, password: string) =>
      apiFetch<{ access_token: string; refresh_token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    me: () =>
      apiFetch<{ id: string; email: string; name: string }>('/auth/me'),
  },

  projects: {
    list: () =>
      apiFetch<{ id: string; name: string; status: string }[]>('/projects'),
    create: (data: { name: string; framework: string }) =>
      apiFetch('/projects', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  deployments: {
    trigger: (projectId: string, branch = 'main') =>
      apiFetch<{ id: string }>('/deploy', {
        method: 'POST',
        body: JSON.stringify({ projectId, branch }),
      }),
    rollback: (id: string) =>
      apiFetch(`/deploy/${id}/rollback`, { method: 'POST' }),
    status: (id: string) =>
      apiFetch<{ status: string; buildLog: string }>(`/deploy/${id}/status`),
  },
};
