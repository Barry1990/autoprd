<template>
  <div class="pane-container">
    <div class="pane-header">
      <div class="pane-title">
        <span>{{ title }}</span>
        <el-tag v-if="dirty" type="warning" size="small">未保存</el-tag>
      </div>
      <div class="pane-actions">
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button value="wysiwyg">Word 编辑</el-radio-button>
          <el-radio-button value="preview">纯预览</el-radio-button>
          <el-radio-button value="source">MD 源码</el-radio-button>
        </el-radio-group>
        <el-button
          v-if="showSyncPrototype"
          size="small"
          type="success"
          plain
          :disabled="streaming"
          @click="handleSyncPrototype"
        >
          同步到原型
        </el-button>
        <el-button size="small" type="primary" :disabled="!dirty" :loading="saving" @click="handleSave">
          保存
        </el-button>
      </div>
    </div>

    <div class="pane-body">
      <!-- Vditor 所见即所得富文本编辑器（Word 体验，底层纯 Markdown） -->
      <div v-show="viewMode === 'wysiwyg'" class="vditor-wrap">
        <div ref="vditorRef" class="vditor-host" />
      </div>

      <!-- 纯阅读预览模式 -->
      <div
        v-if="viewMode === 'preview'"
        class="md-preview md-body"
        v-html="renderedHtml"
      />

      <!-- 纯 Markdown 源码模式 -->
      <textarea
        v-if="viewMode === 'source'"
        v-model="draft"
        class="md-editor"
        placeholder="在此编写或由 AI 生成 Markdown 格式 PRD..."
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { marked } from 'marked';
import Vditor from 'vditor';
import 'vditor/dist/index.css';

const props = defineProps<{
  title: string;
  content: string;
  saving?: boolean;
  streaming?: boolean;
  showSyncPrototype?: boolean;
}>();

const emit = defineEmits<{
  (e: 'save', value: string): void;
  (e: 'sync-prototype', latestContent?: string): void;
}>();

function normalizeNewlines(val: string): string {
  if (val && val.includes('\\n') && !val.includes('\n')) {
    return val.replace(/\\n/g, '\n');
  }
  return val || '';
}

const viewMode = ref<'wysiwyg' | 'preview' | 'source'>('wysiwyg');
const draft = ref(normalizeNewlines(props.content));
const vditorRef = ref<HTMLElement | null>(null);
let vditor: Vditor | null = null;
let vditorReady = false;
let suppressInput = false;

const dirty = computed(() => draft.value.trimEnd() !== normalizeNewlines(props.content).trimEnd());

const renderedHtml = computed(() => {
  if (!draft.value?.trim()) {
    return '<p style="color:#9ca3af;">暂无内容，请在左侧向 AI 描述需求，或切换为「Word 编辑 / MD 源码」直接编写。</p>';
  }
  return marked.parse(draft.value, { breaks: true }) as string;
});

function syncToVditor(val: string) {
  if (!vditor || !vditorReady) return;
  if (vditor.getValue() === val) return;
  suppressInput = true;
  vditor.setValue(val);
  suppressInput = false;
}

watch(
  () => props.content,
  (val) => {
    const normalized = normalizeNewlines(val);
    draft.value = normalized;
    syncToVditor(normalized);
  }
);

watch(viewMode, async (mode) => {
  if (mode === 'wysiwyg') {
    await nextTick();
    syncToVditor(draft.value);
  }
});

onMounted(() => {
  if (!vditorRef.value) return;
  vditor = new Vditor(vditorRef.value, {
    cdn: '/vditor',
    mode: 'wysiwyg',
    height: '100%',
    width: '100%',
    lang: 'zh_CN',
    placeholder: '像 Word 一样直接输入编写 PRD，支持顶部工具栏插入标题、表格、列表与代码块...',
    cache: { enable: false },
    toolbarConfig: { pin: true },
    toolbar: [
      'headings',
      'bold',
      'italic',
      'strike',
      '|',
      'list',
      'ordered-list',
      'check',
      '|',
      'quote',
      'code',
      'inline-code',
      'table',
      'link',
      '|',
      'undo',
      'redo',
      '|',
      'edit-mode',
    ],
    value: draft.value,
    after: () => {
      vditorReady = true;
      syncToVditor(draft.value);
    },
    input: (value: string) => {
      if (suppressInput) return;
      draft.value = value;
    },
  });
});

onBeforeUnmount(() => {
  if (vditor) {
    vditor.destroy();
    vditor = null;
    vditorReady = false;
  }
});

function handleSave() {
  const latest = viewMode.value === 'wysiwyg' && vditor && vditorReady ? vditor.getValue() : draft.value;
  draft.value = latest;
  emit('save', latest);
}

function handleSyncPrototype() {
  const latest = viewMode.value === 'wysiwyg' && vditor && vditorReady ? vditor.getValue() : draft.value;
  draft.value = latest;
  emit('sync-prototype', dirty.value ? latest : undefined);
}

function onKeyDown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (dirty.value) handleSave();
  }
}

onMounted(() => window.addEventListener('keydown', onKeyDown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown));
</script>

<style scoped>
.pane-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #fff;
  border-right: 1px solid #e5e7eb;
}

.pane-header {
  height: 46px;
  padding: 0 12px;
  border-bottom: 1px solid #e5e7eb;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
  background: #fafafa;
}

.pane-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pane-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.pane-body {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.vditor-wrap {
  flex: 1;
  height: 100%;
  width: 100%;
  overflow: hidden;
}

.vditor-wrap :deep(.vditor) {
  border: none;
  height: 100% !important;
}

.vditor-wrap :deep(.vditor-toolbar) {
  background-color: #f8fafc;
  border-bottom: 1px solid #e5e7eb;
  padding-left: 10px !important;
}

.vditor-wrap :deep(.vditor-reset) {
  padding: 16px 24px !important;
  font-size: 14px;
  line-height: 1.7;
}

.md-editor {
  flex: 1;
  height: 100%;
  border: none;
  outline: none;
  resize: none;
  padding: 16px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  line-height: 1.6;
  background: #fcfcfd;
  color: #1f2937;
}

.md-preview {
  flex: 1;
  height: 100%;
  overflow-y: auto;
  padding: 16px 24px;
}
</style>
