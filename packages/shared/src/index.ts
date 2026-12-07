export interface AiConfig {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  isDefault: boolean;
  createdAt: number;
}

export interface CreateAiConfigDto {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  isDefault?: boolean;
}

export interface UpdateAiConfigDto {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  isDefault?: boolean;
}

export type PrototypeTechStack = 'vue3-element' | 'html-tailwind';

export interface Project {
  id: string;
  name: string;
  description: string;
  techStack: PrototypeTechStack;
  outlineMd: string;
  customPrompt: string;
  createdAt: number;
  updatedAt: number;
}

export interface CreateProjectDto {
  name: string;
  description?: string;
  techStack?: PrototypeTechStack;
  customPrompt?: string;
}

export interface UpdateProjectDto {
  name?: string;
  description?: string;
  techStack?: PrototypeTechStack;
  outlineMd?: string;
  customPrompt?: string;
}

export interface ProjectModule {
  id: string;
  projectId: string;
  parentId: string | null;
  title: string;
  summary: string;
  sortOrder: number;
  prdMarkdown: string;
  prototypeHtml: string;
  updatedAt: number;
}

export interface CreateModuleDto {
  projectId: string;
  parentId?: string | null;
  title: string;
  summary?: string;
  sortOrder?: number;
}

export interface UpdateModuleDto {
  title?: string;
  summary?: string;
  parentId?: string | null;
  sortOrder?: number;
  prdMarkdown?: string;
  prototypeHtml?: string;
}

export interface ChatMessage {
  id: string;
  projectId: string;
  moduleId: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: number;
}

export interface ChatStreamRequest {
  projectId: string;
  moduleId: string | null;
  aiConfigId?: string;
  prompt: string;
  /** 可选：指示 AI 当前意图（outline: 生成/更新大纲, submodules: 拆分/重生成子菜单, prd: 仅讨论或更新PRD, sync-prototype: 仅根据PRD生成/同步原型, prototype-chat: 仅微调原型, module: PRD+原型一体生成） */
  mode?: 'auto' | 'outline' | 'submodules' | 'prd' | 'sync-prototype' | 'prototype-chat' | 'module';
}

export interface OutlineModuleSeed {
  title: string;
  summary: string;
  children?: OutlineModuleSeed[];
}

export interface OutlinePayload {
  outlineMd: string;
  modules: OutlineModuleSeed[];
}

export interface QuestionPayload {
  question: string;
  options: string[];
}

/** 后端通过 SSE 推送给前端的事件类型 */
export type ChatSseEvent =
  | { type: 'text'; delta: string }
  | { type: 'question'; question: QuestionPayload }
  | { type: 'outline_updated'; outlineMd: string; modules: ProjectModule[] }
  | { type: 'modules_updated'; modules: ProjectModule[] }
  | { type: 'prd_updated'; moduleId: string; prdMarkdown: string }
  | { type: 'prototype_updated'; moduleId: string; prototypeHtml: string }
  | { type: 'done'; message: ChatMessage }
  | { type: 'error'; error: string };
