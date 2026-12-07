<template>
  <div class="proto-container">
    <div class="proto-header">
      <div class="proto-title">
        <span>🖥️ 原型预览</span>
        <el-tag v-if="dirty" type="warning" size="small">源码未保存</el-tag>
      </div>
      <div class="proto-actions">
        <el-radio-group v-model="viewport" size="small">
          <el-radio-button value="desktop">桌面端</el-radio-button>
          <el-radio-button value="mobile">移动端</el-radio-button>
        </el-radio-group>
        <el-button size="small" @click="showCode = !showCode">
          {{ showCode ? '返回预览' : '查看源码' }}
        </el-button>
        <el-button v-if="showCode && dirty" size="small" type="primary" @click="$emit('save', draft)">
          应用源码
        </el-button>
        <el-button size="small" :disabled="!html" @click="openInNewTab">新窗口</el-button>
      </div>
    </div>

    <div v-if="runtimeError && !showCode" class="error-banner">
      <span>⚠️ 原型运行异常：{{ runtimeError }}</span>
      <el-button link type="danger" size="small" @click="runtimeError = ''">关闭</el-button>
    </div>

    <div class="proto-body">
      <template v-if="showCode">
        <textarea v-model="draft" class="code-editor" placeholder="原型 HTML 代码..." />
      </template>
      <template v-else>
        <div v-if="!html" class="empty-proto">
          <div style="font-size: 32px; margin-bottom: 10px;">🎨</div>
          <div style="font-weight: 500; color: #374151; margin-bottom: 6px;">当前模块暂无原型画面</div>
          <div style="font-size: 12px; color: #9ca3af;">
            在左侧选中该页面并向 AI 发送需求（如“生成 PRD 和独立原型”），即可实时预览。
          </div>
        </div>
        <div v-else class="iframe-stage" :class="`viewport-${viewport}`">
          <iframe
            class="proto-iframe"
            sandbox="allow-scripts allow-forms allow-modals allow-same-origin"
            :srcdoc="wrappedHtml"
          />
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{
  html: string;
}>();

defineEmits<{
  (e: 'save', value: string): void;
}>();

const viewport = ref<'desktop' | 'mobile'>('desktop');
const showCode = ref(false);
const draft = ref(props.html);
const runtimeError = ref('');

watch(
  () => props.html,
  (val) => {
    draft.value = val;
    runtimeError.value = '';
  }
);

const dirty = computed(() => draft.value !== props.html);

const errorHookScript = `<script>
(function() {
  function report(msg) {
    window.parent.postMessage({ type: 'autoprd-proto-error', message: msg }, '*');
  }
  window.addEventListener('error', function(e) {
    var detail = e.error && (e.error.stack || e.error.message);
    var msg = detail || e.message || (e.target && e.target.src ? '资源加载失败: ' + e.target.src : '未知脚本错误');
    report(msg);
  }, true);
  window.addEventListener('unhandledrejection', function(e) {
    var msg = e.reason && e.reason.message ? e.reason.message : String(e.reason || 'Promise 异常');
    report(msg);
  });
  var origErr = console.error;
  console.error = function() {
    origErr.apply(console, arguments);
    var msg = Array.prototype.slice.call(arguments).map(function(a) {
      return a instanceof Error ? (a.message || String(a)) : (typeof a === 'object' ? JSON.stringify(a) : String(a));
    }).join(' ');
    if (msg && msg.indexOf('[Vue warn]') === -1) report(msg);
  };
})();
<\/script>`;

function normalizePrototypeAssets(rawHtml: string): string {
  const baseTag = `<base href="${window.location.origin}/" />`;
  const normalized = rawHtml
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/element-plus(?:@[^/]+)?\/dist\/index\.css/gi, '/vendor/element-plus/index.css')
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/vue(?:@[^/]+)?\/dist\/vue\.global(?:\.prod)?\.js/gi, '/vendor/vue/vue.global.prod.js')
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/element-plus(?:@[^/]+)?\/dist\/index\.full(?:\.min)?\.js/gi, '/vendor/element-plus/index.full.min.js')
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/@element-plus\/icons-vue(?:@[^/]+)?\/dist\/index\.iife(?:\.min)?\.js/gi, '/vendor/element-plus/icons-vue.iife.min.js');

  if (/<base\b/i.test(normalized)) return normalized;
  if (/<head[^>]*>/i.test(normalized)) {
    return normalized.replace(/<head([^>]*)>/i, `<head$1>\n  ${baseTag}`);
  }
  return `${baseTag}\n${normalized}`;
}

const wrappedHtml = computed(() => {
  if (!props.html) return '';
  const withBase = normalizePrototypeAssets(props.html);
  if (/<head[^>]*>/i.test(withBase)) {
    return withBase.replace(/<head([^>]*)>/i, `<head$1>\n${errorHookScript}`);
  }
  return `${errorHookScript}\n${withBase}`;
});

function handleWindowMessage(ev: MessageEvent) {
  if (ev.data && ev.data.type === 'autoprd-proto-error') {
    runtimeError.value = ev.data.message;
  }
}

onMounted(() => window.addEventListener('message', handleWindowMessage));
onBeforeUnmount(() => window.removeEventListener('message', handleWindowMessage));

function openInNewTab() {
  if (!props.html) return;
  const blob = new Blob([normalizePrototypeAssets(props.html)], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
}
</script>

<style scoped>
.proto-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #f1f5f9;
}

.proto-header {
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

.proto-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 13px;
}

.proto-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.error-banner {
  background: #fef2f2;
  color: #b91c1c;
  border-bottom: 1px solid #fecaca;
  padding: 6px 12px;
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.proto-body {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.empty-proto {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  text-align: center;
}

.iframe-stage {
  flex: 1;
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: stretch;
  overflow: auto;
  padding: 0;
}

.iframe-stage.viewport-mobile {
  padding: 16px;
}

.proto-iframe {
  width: 100%;
  height: 100%;
  border: none;
  background: #fff;
}

.viewport-mobile .proto-iframe {
  width: 390px;
  height: 100%;
  border-radius: 16px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.12);
  border: 6px solid #1e293b;
}

.code-editor {
  flex: 1;
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  resize: none;
  padding: 16px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.6;
  background: #1e293b;
  color: #e2e8f0;
}
</style>
