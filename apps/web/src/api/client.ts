import type {
  AiConfig,
  ChatMessage,
  ChatSseEvent,
  ChatStreamRequest,
  CreateAiConfigDto,
  CreateModuleDto,
  CreateProjectDto,
  Project,
  ProjectModule,
  UpdateAiConfigDto,
  UpdateModuleDto,
  UpdateProjectDto,
} from '@autoprd/shared';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({})) as { error?: string; message?: string };
    throw new Error(errBody.message || errBody.error || `请求失败 (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // AI Configs
  listAiConfigs: () => request<AiConfig[]>('/api/ai-configs'),
  createAiConfig: (dto: CreateAiConfigDto) =>
    request<AiConfig>('/api/ai-configs', { method: 'POST', body: JSON.stringify(dto) }),
  updateAiConfig: (id: string, dto: UpdateAiConfigDto) =>
    request<AiConfig>(`/api/ai-configs/${id}`, { method: 'PUT', body: JSON.stringify(dto) }),
  deleteAiConfig: (id: string) => request<{ success: boolean }>(`/api/ai-configs/${id}`, { method: 'DELETE' }),
  testAiConfig: (id: string) => request<{ success: boolean; reply?: string; error?: string }>(`/api/ai-configs/${id}/test`, { method: 'POST' }),

  // Projects
  listProjects: () => request<Project[]>('/api/projects'),
  getProjectDetail: (id: string) => request<{ project: Project; modules: ProjectModule[] }>(`/api/projects/${id}`),
  createProject: (dto: CreateProjectDto) =>
    request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(dto) }),
  updateProject: (id: string, dto: UpdateProjectDto) =>
    request<Project>(`/api/projects/${id}`, { method: 'PUT', body: JSON.stringify(dto) }),
  deleteProject: (id: string) => request<{ success: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  // Modules
  createModule: (projectId: string, dto: Omit<CreateModuleDto, 'projectId'>) =>
    request<ProjectModule>(`/api/projects/${projectId}/modules`, { method: 'POST', body: JSON.stringify(dto) }),
  updateModule: (id: string, dto: UpdateModuleDto) =>
    request<ProjectModule>(`/api/modules/${id}`, { method: 'PUT', body: JSON.stringify(dto) }),
  deleteModule: (id: string) => request<{ success: boolean }>(`/api/modules/${id}`, { method: 'DELETE' }),

  // Messages
  listMessages: (projectId: string, moduleId: string | null) => {
    const qs = moduleId ? `?moduleId=${encodeURIComponent(moduleId)}` : '';
    return request<ChatMessage[]>(`/api/projects/${projectId}/messages${qs}`);
  },
  clearMessages: (projectId: string, moduleId: string | null) => {
    const qs = moduleId ? `?moduleId=${encodeURIComponent(moduleId)}` : '';
    return request<{ success: boolean }>(`/api/projects/${projectId}/messages${qs}`, { method: 'DELETE' });
  },

  // SSE Chat Stream
  async streamChat(payload: ChatStreamRequest, onEvent: (ev: ChatSseEvent) => void): Promise<void> {
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok || !res.body) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error((errBody as { error?: string }).error || `流式请求失败 (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const line = chunk
          .split('\n')
          .find((l) => l.startsWith('data: '));
        if (!line) continue;
        try {
          const event = JSON.parse(line.slice(6)) as ChatSseEvent;
          onEvent(event);
        } catch {
          // 忽略非完整 JSON 行
        }
      }
    }
  },
};
