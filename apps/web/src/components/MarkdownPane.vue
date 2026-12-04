<template>
  <div class="pane-container">
    <div class="pane-header">
      <div class="pane-title">
        <span>📄 {{ title }}</span>
        <el-tag v-if="dirty" type="warning" size="small">未保存</el-tag>
      </div>
      <div class="pane-actions">
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button value="preview">预览</el-radio-button>
          <el-radio-button value="split">分屏</el-radio-button>
          <el-radio-button value="source">源码</el-radio-button>
        </el-radio-group>
        <el-button
          v-if="showSyncPrototype"
          size="small"
          type="success"
          plain
          :disabled="streaming"
          @click="$emit('sync-prototype')"
        >
          同步到原型
        </el-button>
        <el-button size="small" type="primary" :disabled="!dirty" :loading="saving" @click="handleSave">
          保存
        </el-button>
      </div>
    </div>

    <div class="pane-body" :class="`mode-${viewMode}`">
      <textarea
        v-if="viewMode === 'source' || viewMode === 'split'"
        v-model="draft"
        class="md-editor"
        placeholder="在此编写或由 AI 生成 Markdown 格式 PRD..."
      />
      <div
        v-if="viewMode === 'preview' || viewMode === 'split'"
        class="md-preview md-body"
        v-html="renderedHtml"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { marked } from 'marked';

const props = defineProps<{
  title: string;
  content: string;
  saving?: boolean;
  streaming?: boolean;
  showSyncPrototype?: boolean;
}>();

const emit = defineEmits<{
  (e: 'save', value: string): void;
  (e: 'sync-prototype'): void;
}>();

function normalizeNewlines(val: string): string {
  if (val && val.includes('\\n') && !val.includes('\n')) {
    return val.replace(/\\n/g, '\n');
  }
  return val;
}

const viewMode = ref<'preview' | 'split' | 'source'>('preview');
const draft = ref(normalizeNewlines(props.content));

watch(
  () => props.content,
  (val) => {
    draft.value = normalizeNewlines(val);
  }
);

const dirty = computed(() => draft.value !== normalizeNewlines(props.content));

const renderedHtml = computed(() => {
  if (!draft.value?.trim()) {
    return '<p style="color:#9ca3af;">暂无内容，请在左侧向 AI 描述需求，或切换为「源码 / 分屏」手动编写。</p>';
  }
  return marked.parse(draft.value, { breaks: true }) as string;
});

function handleSave() {
  emit('save', draft.value);
}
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

.mode-split .md-editor {
  border-right: 1px solid #e5e7eb;
}

.md-preview {
  flex: 1;
  height: 100%;
  overflow-y: auto;
  padding: 16px 20px;
}
</style>
