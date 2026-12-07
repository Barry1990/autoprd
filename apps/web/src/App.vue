<template>
  <div class="workbench">
    <!-- 顶部工具栏 -->
    <header class="topbar">
      <div class="topbar-left">
        <div class="brand">
          <span class="brand-logo">⚡</span>
          <span class="brand-name">AutoPRD</span>
        </div>

        <el-select
          v-model="activeProjectId"
          placeholder="选择项目"
          size="small"
          style="width: 220px;"
          @change="handleProjectChange"
        >
          <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id" />
        </el-select>
        <el-button size="small" type="primary" plain @click="projectDialogVisible = true">+ 新建项目</el-button>
        <el-button
          v-if="activeProject"
          size="small"
          :type="activeProject.customPrompt?.trim() ? 'primary' : 'default'"
          plain
          @click="openProjectPromptDialog"
        >
          📝 项目提示词
        </el-button>
        <el-button
          v-if="activeProject"
          size="small"
          type="danger"
          plain
          @click="handleDeleteProject"
        >
          删除
        </el-button>
      </div>

      <div class="topbar-right">
        <el-select
          v-model="activeAiConfigId"
          placeholder="未配置大模型"
          size="small"
          style="width: 180px;"
        >
          <el-option v-for="c in aiConfigs" :key="c.id" :label="`${c.name} (${c.model})`" :value="c.id" />
        </el-select>
        <el-button size="small" @click="aiDialogVisible = true">⚙️ 模型配置</el-button>

        <el-divider direction="vertical" />

        <el-button size="small" :disabled="!activeProject" @click="handleExportPrd">导出 PRD (.md)</el-button>
        <el-button size="small" type="success" :disabled="!activeProject" @click="handleExportPrototype">
          导出原型 (.zip)
        </el-button>
      </div>
    </header>

    <!-- 主体三栏 -->
    <main v-if="activeProject" class="main-grid">
      <!-- 左栏：模块树 + AI 对话 -->
      <section class="left-panel">
        <!-- 模块树 -->
        <div class="module-section">
          <div class="section-header">
            <span>🗂️ 产品模块树（无限层级）</span>
            <el-button link type="primary" size="small" @click="handleAddModule(null)">+ 根模块</el-button>
          </div>
          <div class="module-list">
            <div
              class="module-item"
              :class="{ active: activeModuleId === null }"
              @click="selectModule(null)"
            >
              <span class="module-title">📋 全局大纲与架构</span>
            </div>

            <el-tree
              :data="moduleTree"
              node-key="id"
              default-expand-all
              :expand-on-click-node="false"
              :highlight-current="false"
              class="custom-module-tree"
              @node-click="(data: ModuleTreeNode) => selectModule(data.id)"
            >
              <template #default="{ data }">
                <div class="tree-node-row" :class="{ active: activeModuleId === data.id }">
                  <div class="module-info">
                    <span class="node-icon">{{ data.children.length > 0 ? '📁' : '📄' }}</span>
                    <span class="module-title" :title="data.title">{{ data.title }}</span>
                    <span class="module-badges">
                      <span v-if="data.children.length > 0" class="badge badge-dir">目录</span>
                      <span v-if="data.prdMarkdown" class="badge badge-prd">PRD</span>
                      <span v-if="data.children.length === 0 && data.prototypeHtml" class="badge badge-proto">原型</span>
                    </span>
                  </div>
                  <div class="tree-node-actions">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      title="在此节点下新增子模块"
                      @click.stop="handleAddModule(data.id, data.title)"
                    >
                      +
                    </el-button>
                    <el-button
                      link
                      type="danger"
                      size="small"
                      title="删除节点"
                      @click.stop="handleDeleteModule(data)"
                    >
                      ×
                    </el-button>
                  </div>
                </div>
              </template>
            </el-tree>
          </div>
        </div>

        <!-- AI 对话 -->
        <div class="chat-section">
          <div class="section-header">
            <span>💬 AI 助手 · {{ activeModule ? activeModule.title : '全局大纲' }}</span>
            <el-button link type="info" size="small" @click="handleClearChat">清空对话</el-button>
          </div>

          <div ref="chatScrollRef" class="chat-messages">
            <div v-if="messages.length === 0 && !streamingText" class="chat-empty">
              <div v-if="!activeModule">
                描述你想做的系统（如“我想做一个SaaS工单系统，包含工单提交、派单、SLA统计”），AI 会帮你生成产品大纲与模块列表。
              </div>
              <div v-else>
                当前正在编写「<b>{{ activeModule.title }}</b>」。你可以让 AI 生成本模块的 PRD 和原型页面，或提出修改要求。
              </div>
            </div>

            <div
              v-for="msg in messages"
              :key="msg.id"
              class="chat-bubble"
              :class="`role-${msg.role}`"
            >
              <div class="bubble-role">{{ msg.role === 'user' ? '产品经理' : 'AI 助手' }}</div>
              <div class="bubble-content md-body" v-html="renderMsg(msg.content)" />
            </div>

            <div v-if="streaming" class="chat-bubble role-assistant">
              <div class="bubble-role">AI 助手（生成中...）</div>
              <div class="bubble-content md-body" v-html="renderMsg(formatStreamingDisplay(streamingText))" />
            </div>

            <div v-if="pendingQuestion && !streaming" class="question-card">
              <div class="question-title">❓ {{ pendingQuestion.question }}</div>
              <div v-if="pendingQuestion.options.length" class="question-options">
                <el-button
                  v-for="(opt, idx) in pendingQuestion.options"
                  :key="idx"
                  size="small"
                  plain
                  type="primary"
                  class="question-opt-btn"
                  @click="answerPendingQuestion(opt)"
                >
                  {{ opt }}
                </el-button>
              </div>
              <div class="question-footer">
                <el-button
                  size="small"
                  link
                  type="info"
                  @click="answerPendingQuestion('不再追问，请直接按行业标准逻辑生成完整结果。')"
                >
                  ⚡ 跳过追问，按行业标准直接生成
                </el-button>
              </div>
            </div>
          </div>

          <div class="chat-input-area">
            <div class="quick-actions">
              <el-button
                v-if="!activeModule"
                size="small"
                plain
                :disabled="streaming"
                @click="sendQuickPrompt('请根据项目描述，为我生成完整的产品大纲和核心功能模块列表。')"
              >
                ✨ 生成大纲与模块
              </el-button>
              <template v-else-if="isActiveDirectory">
                <el-button
                  size="small"
                  plain
                  :disabled="streaming"
                  @click="sendQuickPrompt(`请为「${activeModule.title}」目录分组编写模块概述与业务边界 PRD。`, 'prd')"
                >
                  ✨ 生成目录概述 PRD
                </el-button>
                <el-button
                  size="small"
                  type="primary"
                  plain
                  :disabled="streaming"
                  @click="sendQuickPrompt(`请结合业务实际，为「${activeModule.title}」重新拆分并生成完整的子菜单页面结构（不要只用一个笼统的管理页面）。`, 'submodules')"
                >
                  🌳 拆分/重生成子菜单
                </el-button>
              </template>
              <template v-else>
                <el-button
                  size="small"
                  plain
                  :disabled="streaming"
                  @click="sendQuickPrompt(`请为「${activeModule.title}」页面编写或完善详细的 PRD 文档（包含功能概述、页面布局、字段规则、交互与状态流转）。`, 'prd')"
                >
                  📝 生成/完善 PRD
                </el-button>
                <el-button
                  size="small"
                  type="success"
                  plain
                  :disabled="streaming || !activeModule.prdMarkdown?.trim()"
                  :title="activeModule.prdMarkdown?.trim() ? '严格依据当前 PRD 生成右侧独立原型' : '请先生成或编写 PRD 文档'"
                  @click="handleSyncPrototypeFromPrd()"
                >
                  🎨 按 PRD 生成原型
                </el-button>
                <el-button
                  size="small"
                  plain
                  :disabled="streaming"
                  title="适合商用大模型：一次性生成 PRD 与原型"
                  @click="sendQuickPrompt(`请为「${activeModule.title}」页面编写详细的 PRD 文档，并同步生成独立运行的单页交互原型（不要包含全局侧边栏和顶栏）。`, 'module')"
                >
                  ⚡ 一条龙
                </el-button>
              </template>
            </div>
            <div v-if="activeModule && isActiveDirectory" class="mode-switch-row">
              <span class="mode-label">对话模式：</span>
              <el-radio-group v-model="dirChatMode" size="small" :disabled="streaming">
                <el-radio-button value="prd">目录 PRD</el-radio-button>
                <el-radio-button value="submodules">改子菜单</el-radio-button>
              </el-radio-group>
            </div>
            <div v-if="activeModule && !isActiveDirectory" class="mode-switch-row">
              <span class="mode-label">对话模式：</span>
              <el-radio-group v-model="leafChatMode" size="small" :disabled="streaming">
                <el-radio-button value="prd">聊 PRD</el-radio-button>
                <el-radio-button value="prototype-chat">调原型</el-radio-button>
                <el-radio-button value="module">PRD+原型</el-radio-button>
              </el-radio-group>
            </div>
            <div class="input-row">
              <el-input
                v-model="chatInput"
                type="textarea"
                :autosize="{ minRows: 2, maxRows: 5 }"
                resize="none"
                :placeholder="chatPlaceholder"
              />
              <el-button type="primary" :loading="streaming" style="height: 52px;" @click="handleSendChat()">
                发送
              </el-button>
            </div>
          </div>
        </div>
      </section>

      <!-- 中栏：PRD 文档编辑与预览 -->
      <section class="middle-panel">
        <MarkdownPane
          :title="
            activeModule
              ? isActiveDirectory
                ? `📁 目录概述 PRD：${activeModule.title}`
                : `📄 页面 PRD：${activeModule.title}`
              : `📋 全局产品大纲：${activeProject.name}`
          "
          :content="activeModule ? activeModule.prdMarkdown : activeProject.outlineMd"
          :saving="savingPrd"
          :streaming="streaming"
          :show-sync-prototype="Boolean(activeModule && !isActiveDirectory)"
          @save="handleSaveMarkdown"
          @sync-prototype="handleSyncPrototypeFromPrd"
        />
      </section>

      <!-- 右栏：一对一原型预览 -->
      <section class="right-panel">
        <PrototypePane
          v-if="activeModule && !isActiveDirectory"
          :html="activeModule.prototypeHtml"
          @save="handleSavePrototypeHtml"
        />
        <div v-else-if="activeModule && isActiveDirectory" class="outline-proto-placeholder">
          <div style="font-size: 36px; margin-bottom: 12px;">📁</div>
          <h3>「{{ activeModule.title }}」是上级菜单目录</h3>
          <p>
            目录仅用于菜单归类，不直接生成原型画面。你可以点击左侧树上的 <b>+</b> 继续往下细分页面，或点选下级<b>叶子页面</b>查看与生成独立原型。
          </p>
        </div>
        <div v-else class="outline-proto-placeholder">
          <div style="font-size: 36px; margin-bottom: 12px;">🧩</div>
          <h3>PRD 与原型一对一工作区</h3>
          <p>
            当前处于「<b>全局大纲</b>」视图。请在左侧模块树中点击任意叶子页面（或先让 AI 生成大纲），即可在此处实时预览并与 PRD 一一对应编辑。
          </p>
        </div>
      </section>
    </main>

    <!-- 空状态 -->
    <main v-else class="empty-workbench">
      <el-empty description="还没有产品项目，点击下方按钮开始你的第一个产品设计">
        <el-button type="primary" @click="projectDialogVisible = true">+ 创建第一个项目</el-button>
      </el-empty>
    </main>

    <!-- 弹窗 -->
    <AiConfigDialog v-model="aiDialogVisible" :configs="aiConfigs" @refresh="loadAiConfigs" />
    <ProjectDialog v-model="projectDialogVisible" @created="handleProjectCreated" />
    <el-dialog v-model="projectPromptDialogVisible" title="项目全局提示词与规范" width="580px" destroy-on-close>
      <div style="font-size: 12.5px; color: #6b7280; margin-bottom: 10px; line-height: 1.5;">
        此处配置的内容会自动注入到当前项目的<b>大纲梳理、目录 PRD、页面 PRD、原型生成与微调</b>全流程中，适合填写行业术语、计量/金额规则、权限口径或交互风格偏好。
      </div>
      <el-input
        v-model="projectPromptDraft"
        type="textarea"
        :rows="7"
        placeholder="例如：
1. 所有重量单位统一为「吨（t）」，保留两位小数；金额单位为「元」。
2. 涉及磅单/结算单据必须支持「草稿 / 已审核 / 已作废」状态。
3. 表格默认提供导出按钮，删除操作需二次确认。"
      />
      <template #footer>
        <el-button @click="projectPromptDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingProjectPrompt" @click="handleSaveProjectPrompt">保存配置</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { marked } from 'marked';
import type { AiConfig, ChatMessage, ChatStreamRequest, Project, ProjectModule, QuestionPayload } from '@autoprd/shared';
import { api } from './api/client';
import AiConfigDialog from './components/AiConfigDialog.vue';
import ProjectDialog from './components/ProjectDialog.vue';
import MarkdownPane from './components/MarkdownPane.vue';
import PrototypePane from './components/PrototypePane.vue';

const aiConfigs = ref<AiConfig[]>([]);
const activeAiConfigId = ref<string>('');
const aiDialogVisible = ref(false);

const projects = ref<Project[]>([]);
const activeProjectId = ref<string>('');
const activeProject = ref<Project | null>(null);
const projectDialogVisible = ref(false);
const projectPromptDialogVisible = ref(false);
const projectPromptDraft = ref('');
const savingProjectPrompt = ref(false);

interface ModuleTreeNode extends ProjectModule {
  children: ModuleTreeNode[];
}

const modules = ref<ProjectModule[]>([]);
const activeModuleId = ref<string | null>(null);
const activeModule = computed(() => modules.value.find((m) => m.id === activeModuleId.value) ?? null);
const isActiveDirectory = computed(() =>
  activeModuleId.value ? modules.value.some((m) => m.parentId === activeModuleId.value) : false
);

const moduleTree = computed<ModuleTreeNode[]>(() => {
  const map = new Map<string, ModuleTreeNode>();
  const roots: ModuleTreeNode[] = [];
  for (const mod of modules.value) {
    map.set(mod.id, { ...mod, children: [] });
  }
  for (const mod of modules.value) {
    const node = map.get(mod.id)!;
    if (mod.parentId && map.has(mod.parentId)) {
      map.get(mod.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
});

const messages = ref<ChatMessage[]>([]);
const chatInput = ref('');
const dirChatMode = ref<'prd' | 'submodules'>('prd');
const leafChatMode = ref<'prd' | 'prototype-chat' | 'module'>('prd');
const pendingQuestion = ref<QuestionPayload | null>(null);
const streaming = ref(false);
const streamingText = ref('');
const savingPrd = ref(false);
const chatScrollRef = ref<HTMLElement | null>(null);

const chatPlaceholder = computed(() => {
  if (!activeModule.value) return '描述产品目标、核心流程或模块调整想法（点击右侧「发送」提交）';
  if (isActiveDirectory.value) {
    return dirChatMode.value === 'submodules'
      ? '【改子菜单】输入拆分要求（如：拆成物料、计量单位、客户、供应商等 6 个子菜单）'
      : '【目录 PRD】描述该目录分组的业务边界或共性规则（点击右侧「发送」提交）';
  }
  if (leafChatMode.value === 'prd') return '【聊 PRD】输入需求细节或 PRD 修改意见（不会改动右侧原型）';
  if (leafChatMode.value === 'prototype-chat') return '【调原型】输入 UI/交互微调指令（仅修改右侧原型，不动 PRD）';
  return '【PRD+原型】输入需求，同步更新 PRD 与原型（推荐商用大模型）';
});

async function loadAiConfigs() {
  aiConfigs.value = await api.listAiConfigs();
  const def = aiConfigs.value.find((c) => c.isDefault) ?? aiConfigs.value[0];
  if (def && !aiConfigs.value.some((c) => c.id === activeAiConfigId.value)) {
    activeAiConfigId.value = def.id;
  }
}

async function loadProjects() {
  projects.value = await api.listProjects();
  if (projects.value.length > 0 && !activeProjectId.value) {
    activeProjectId.value = projects.value[0].id;
    await loadProjectDetail(activeProjectId.value);
  }
}

async function loadProjectDetail(projectId: string) {
  const detail = await api.getProjectDetail(projectId);
  activeProject.value = detail.project;
  modules.value = detail.modules;
  activeModuleId.value = null;
  await loadMessages();
}

async function loadMessages() {
  if (!activeProject.value) return;
  messages.value = await api.listMessages(activeProject.value.id, activeModuleId.value);
  scrollToBottom();
}

function scrollToBottom() {
  nextTick(() => {
    if (chatScrollRef.value) {
      chatScrollRef.value.scrollTop = chatScrollRef.value.scrollHeight;
    }
  });
}

async function handleProjectChange(id: string) {
  await loadProjectDetail(id);
}

async function handleProjectCreated(project: Project) {
  projects.value.unshift(project);
  activeProjectId.value = project.id;
  await loadProjectDetail(project.id);
}

async function handleDeleteProject() {
  if (!activeProject.value) return;
  await ElMessageBox.confirm(`确认删除项目「${activeProject.value.name}」吗？相关模块与对话将一并删除。`, '警告', {
    type: 'warning',
  });
  await api.deleteProject(activeProject.value.id);
  ElMessage.success('项目已删除');
  activeProject.value = null;
  activeProjectId.value = '';
  modules.value = [];
  await loadProjects();
}

async function selectModule(moduleId: string | null) {
  activeModuleId.value = moduleId;
  pendingQuestion.value = null;
  await loadMessages();
}

async function handleAddModule(parentId: string | null = null, parentTitle?: string) {
  if (!activeProject.value) return;
  const promptTitle = parentId ? `在「${parentTitle}」下新增子模块` : '新增根模块';
  const { value } = await ElMessageBox.prompt('请输入模块/页面名称（例如：客户管理）', promptTitle, {
    confirmButtonText: '创建',
    cancelButtonText: '取消',
  });
  if (!value?.trim()) return;
  const mod = await api.createModule(activeProject.value.id, {
    parentId,
    title: value.trim(),
  });
  modules.value.push(mod);
  await selectModule(mod.id);
}

async function handleDeleteModule(mod: ProjectModule) {
  const hasChild = modules.value.some((m) => m.parentId === mod.id);
  const tip = hasChild
    ? `确认删除目录「${mod.title}」及其下所有子模块吗？`
    : `确认删除模块「${mod.title}」吗？`;
  await ElMessageBox.confirm(tip, '提示', { type: 'warning' });
  await api.deleteModule(mod.id);
  if (activeProject.value) {
    const detail = await api.getProjectDetail(activeProject.value.id);
    modules.value = detail.modules;
  }
  if (activeModuleId.value && !modules.value.some((m) => m.id === activeModuleId.value)) {
    await selectModule(null);
  }
}

function openProjectPromptDialog() {
  if (!activeProject.value) return;
  projectPromptDraft.value = activeProject.value.customPrompt || '';
  projectPromptDialogVisible.value = true;
}

async function handleSaveProjectPrompt() {
  if (!activeProject.value) return;
  savingProjectPrompt.value = true;
  try {
    const updated = await api.updateProject(activeProject.value.id, {
      customPrompt: projectPromptDraft.value.trim(),
    });
    activeProject.value = updated;
    const idx = projects.value.findIndex((p) => p.id === updated.id);
    if (idx !== -1) projects.value[idx] = updated;
    projectPromptDialogVisible.value = false;
    ElMessage.success('项目全局提示词已保存');
  } finally {
    savingProjectPrompt.value = false;
  }
}

async function handleSaveMarkdown(val: string) {
  if (!activeProject.value) return;
  savingPrd.value = true;
  try {
    if (activeModule.value) {
      const updated = await api.updateModule(activeModule.value.id, { prdMarkdown: val });
      const idx = modules.value.findIndex((m) => m.id === updated.id);
      if (idx !== -1) modules.value[idx] = updated;
    } else {
      activeProject.value = await api.updateProject(activeProject.value.id, { outlineMd: val });
    }
    ElMessage.success('已保存');
  } finally {
    savingPrd.value = false;
  }
}

async function handleSavePrototypeHtml(html: string) {
  if (!activeModule.value) return;
  const updated = await api.updateModule(activeModule.value.id, { prototypeHtml: html });
  const idx = modules.value.findIndex((m) => m.id === updated.id);
  if (idx !== -1) modules.value[idx] = updated;
  ElMessage.success('原型源码已保存');
}

async function handleClearChat() {
  if (!activeProject.value) return;
  await api.clearMessages(activeProject.value.id, activeModuleId.value);
  messages.value = [];
}

function sendQuickPrompt(text: string, mode?: ChatStreamRequest['mode']) {
  chatInput.value = text;
  handleSendChat(undefined, mode);
}

function answerPendingQuestion(answer: string) {
  pendingQuestion.value = null;
  handleSendChat(answer);
}

async function handleSyncPrototypeFromPrd(latestContent?: string) {
  if (!activeModule.value) return;
  if (latestContent !== undefined) {
    await handleSaveMarkdown(latestContent);
  }
  handleSendChat('请严格根据最新的 PRD 文档内容，同步更新右侧原型页面代码。', 'sync-prototype');
}

async function handleSendChat(
  overridePrompt?: string,
  mode?: ChatStreamRequest['mode']
) {
  const effectiveMode: ChatStreamRequest['mode'] =
    mode ??
    (activeModule.value
      ? isActiveDirectory.value
        ? dirChatMode.value
        : leafChatMode.value
      : 'auto');
  const prompt = (overridePrompt ?? chatInput.value).trim();
  if (!prompt || !activeProject.value || streaming.value) return;

  if (!activeAiConfigId.value) {
    ElMessage.warning('请先配置大模型服务');
    aiDialogVisible.value = true;
    return;
  }

  if (!overridePrompt) chatInput.value = '';
  pendingQuestion.value = null;

  const tempUserMsg: ChatMessage = {
    id: `temp-${Date.now()}`,
    projectId: activeProject.value.id,
    moduleId: activeModuleId.value,
    role: 'user',
    content: prompt,
    createdAt: Date.now(),
  };
  messages.value.push(tempUserMsg);
  streaming.value = true;
  streamingText.value = '';
  scrollToBottom();

  try {
    await api.streamChat(
      {
        projectId: activeProject.value.id,
        moduleId: activeModuleId.value,
        aiConfigId: activeAiConfigId.value,
        prompt,
        mode: effectiveMode,
      },
      (ev) => {
        if (ev.type === 'text') {
          streamingText.value += ev.delta;
          scrollToBottom();
        } else if (ev.type === 'question') {
          pendingQuestion.value = ev.question;
          scrollToBottom();
        } else if (ev.type === 'outline_updated') {
          if (activeProject.value) activeProject.value.outlineMd = ev.outlineMd;
          modules.value = ev.modules;
          ElMessage.success('系统大纲与模块树已更新');
        } else if (ev.type === 'modules_updated') {
          modules.value = ev.modules;
          ElMessage.success('当前目录的子菜单结构已更新');
        } else if (ev.type === 'prd_updated') {
          const mod = modules.value.find((m) => m.id === ev.moduleId);
          if (mod) mod.prdMarkdown = ev.prdMarkdown;
          ElMessage.success('模块 PRD 已同步更新');
        } else if (ev.type === 'prototype_updated') {
          const mod = modules.value.find((m) => m.id === ev.moduleId);
          if (mod) mod.prototypeHtml = ev.prototypeHtml;
          ElMessage.success('模块原型页面已同步更新');
        } else if (ev.type === 'done') {
          messages.value.push(ev.message);
        } else if (ev.type === 'error') {
          ElMessage.error(`AI 生成出错：${ev.error}`);
          messages.value.push({
            id: `err-${Date.now()}`,
            projectId: activeProject.value!.id,
            moduleId: activeModuleId.value,
            role: 'assistant',
            content: `⚠️ 生成过程中出现异常：${ev.error}`,
            createdAt: Date.now(),
          });
        }
      }
    );
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '对话请求失败');
  } finally {
    streaming.value = false;
    streamingText.value = '';
    scrollToBottom();
  }
}

function formatStreamingDisplay(raw: string): string {
  return raw
    .replace(/<<<QUESTION_JSON>>>[\s\S]*?(<<<END_QUESTION_JSON>>>|$)/g, '\n> ⏳ 正在整理关键确认问题...\n')
    .replace(/<<<OUTLINE_JSON>>>[\s\S]*?(<<<END_OUTLINE_JSON>>>|$)/g, '\n> ⏳ 正在生成系统大纲与模块结构...\n')
    .replace(/<<<SUBMODULES_JSON>>>[\s\S]*?(<<<END_SUBMODULES_JSON>>>|$)/g, '\n> ⏳ 正在重新拆分当前目录的子菜单结构...\n')
    .replace(/<<<PRD_MD>>>[\s\S]*?(<<<END_PRD_MD>>>|$)/g, '\n> ⏳ 正在编写 PRD 文档...\n')
    .replace(/<<<PROTOTYPE_HTML>>>[\s\S]*?(<<<END_PROTOTYPE_HTML>>>|$)/g, '\n> ⏳ 正在构建原型页面代码...\n');
}

function renderMsg(content: string): string {
  return marked.parse(content || '', { breaks: true }) as string;
}

function handleExportPrd() {
  if (!activeProject.value) return;
  window.open(`/api/projects/${activeProject.value.id}/export/prd`, '_blank');
}

function handleExportPrototype() {
  if (!activeProject.value) return;
  window.open(`/api/projects/${activeProject.value.id}/export/prototype`, '_blank');
}

onMounted(async () => {
  await Promise.all([loadAiConfigs(), loadProjects()]);
});
</script>

<style scoped>
.workbench {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}

.topbar {
  height: 52px;
  padding: 0 16px;
  background: #ffffff;
  border-bottom: 1px solid #e5e7eb;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  font-size: 16px;
  color: #111827;
  margin-right: 8px;
}

.main-grid {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.left-panel {
  width: 360px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid #e5e7eb;
  background: #fff;
  overflow: hidden;
}

.module-section {
  height: 36%;
  display: flex;
  flex-direction: column;
  border-bottom: 1px solid #e5e7eb;
  overflow: hidden;
}

.chat-section {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.section-header {
  height: 40px;
  padding: 0 12px;
  background: #fafafa;
  border-bottom: 1px solid #f0f0f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  font-weight: 600;
  color: #374151;
  flex-shrink: 0;
}

.module-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.module-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  color: #374151;
  margin-bottom: 2px;
  transition: background 0.15s;
}

.module-item:hover {
  background: #f3f4f6;
}

.module-item.active {
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}

.custom-module-tree {
  background: transparent;
}

.custom-module-tree :deep(.el-tree-node__content) {
  height: auto;
  padding: 2px 4px;
  border-radius: 6px;
}

.tree-node-row {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 6px;
  border-radius: 6px;
  font-size: 13px;
  color: #374151;
  min-width: 0;
}

.tree-node-row.active {
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}

.node-icon {
  font-size: 13px;
  flex-shrink: 0;
}

.tree-node-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  flex-shrink: 0;
}

.tree-node-row:hover .tree-node-actions {
  opacity: 1;
}

.module-info {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
}

.module-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-badges {
  display: flex;
  gap: 3px;
  flex-shrink: 0;
}

.badge {
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  font-weight: 500;
}

.badge-dir {
  background: #f3f4f6;
  color: #6b7280;
}

.badge-prd {
  background: #dcfce7;
  color: #15803d;
}

.badge-proto {
  background: #dbeafe;
  color: #1d4ed8;
}

.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: #f9fafb;
}

.chat-empty {
  font-size: 12.5px;
  color: #6b7280;
  line-height: 1.6;
  padding: 12px;
  background: #fff;
  border: 1px dashed #d1d5db;
  border-radius: 8px;
}

.chat-bubble {
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 13px;
  max-width: 100%;
}

.role-user {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  align-self: flex-end;
}

.role-assistant {
  background: #ffffff;
  border: 1px solid #e5e7eb;
  align-self: flex-start;
  width: 100%;
}

.bubble-role {
  font-size: 11px;
  color: #6b7280;
  margin-bottom: 4px;
  font-weight: 600;
}

.question-card {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.question-title {
  font-size: 12.5px;
  font-weight: 600;
  color: #1e40af;
  line-height: 1.4;
}

.question-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.question-opt-btn {
  margin-left: 0 !important;
  justify-content: flex-start;
  text-align: left;
  white-space: normal;
  height: auto;
  padding: 6px 10px;
  line-height: 1.4;
}

.question-footer {
  display: flex;
  justify-content: flex-end;
}

.chat-input-area {
  padding: 8px 10px 10px;
  border-top: 1px solid #e5e7eb;
  background: #fff;
  flex-shrink: 0;
}

.quick-actions {
  margin-bottom: 6px;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.mode-switch-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.mode-label {
  font-size: 12px;
  color: #6b7280;
  white-space: nowrap;
}

.input-row {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}

.middle-panel {
  flex: 1;
  min-width: 0;
  height: 100%;
  overflow: hidden;
}

.right-panel {
  flex: 1.15;
  min-width: 0;
  height: 100%;
  overflow: hidden;
}

.outline-proto-placeholder {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  text-align: center;
  background: #f8fafc;
  color: #475569;
}

.outline-proto-placeholder h3 {
  margin: 0 0 8px;
  color: #1e293b;
}

.outline-proto-placeholder p {
  max-width: 380px;
  font-size: 13px;
  line-height: 1.6;
}

.empty-workbench {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
