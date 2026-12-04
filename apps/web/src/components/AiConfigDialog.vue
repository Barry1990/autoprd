<template>
  <el-dialog v-model="visible" title="大模型服务配置（OpenAI 兼容协议）" width="720px" destroy-on-close>
    <div style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
      <span style="font-size: 13px; color: #6b7280;">
        支持 OpenAI、DeepSeek、通义千问、Claude 中转及本地 Ollama 等任何 OpenAI 兼容接口
      </span>
      <el-button type="primary" size="small" @click="startAdd">+ 新增模型</el-button>
    </div>

    <el-table :data="configs" border size="small" style="width: 100%; margin-bottom: 16px;">
      <el-table-column prop="name" label="名称" width="130" />
      <el-table-column prop="model" label="模型 ID" width="150" show-overflow-tooltip />
      <el-table-column prop="baseUrl" label="Base URL" show-overflow-tooltip />
      <el-table-column label="状态" width="75" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.isDefault" type="success" size="small">默认</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="210" align="center">
        <template #default="{ row }">
          <el-button link type="primary" size="small" :loading="testingId === row.id" @click="handleTest(row)">
            测试
          </el-button>
          <el-button v-if="!row.isDefault" link type="success" size="small" @click="handleSetDefault(row)">
            设为默认
          </el-button>
          <el-button link type="primary" size="small" @click="startEdit(row)">编辑</el-button>
          <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-card v-if="editing" shadow="never" style="background: #f9fafb;">
      <template #header>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-weight: 600; font-size: 14px;">{{ editingId ? '编辑模型配置' : '新增模型配置' }}</span>
          <div style="display: flex; gap: 6px;">
            <el-button size="small" @click="fillPreset('deepseek')">DeepSeek 预设</el-button>
            <el-button size="small" @click="fillPreset('ollama')">Ollama 本地预设</el-button>
          </div>
        </div>
      </template>

      <el-form :model="form" label-width="95px" size="small">
        <el-form-item label="配置名称" required>
          <el-input v-model="form.name" placeholder="例如：DeepSeek-V3" />
        </el-form-item>
        <el-form-item label="Base URL" required>
          <el-input v-model="form.baseUrl" placeholder="例如：https://api.deepseek.com/v1" />
        </el-form-item>
        <el-form-item label="API Key" required>
          <el-input v-model="form.apiKey" type="password" show-password placeholder="sk-..." />
        </el-form-item>
        <el-form-item label="模型名称" required>
          <el-input v-model="form.model" placeholder="例如：deepseek-chat / gpt-4o" />
        </el-form-item>
        <el-form-item label="设为默认">
          <el-switch v-model="form.isDefault" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="saving" @click="handleSave">保存</el-button>
          <el-button @click="editing = false">取消</el-button>
        </el-form-item>
      </el-form>
    </el-card>
  </el-dialog>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import type { AiConfig } from '@autoprd/shared';
import { api } from '../api/client';

const props = defineProps<{ modelValue: boolean; configs: AiConfig[] }>();
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (e: 'refresh'): void;
}>();

const visible = ref(props.modelValue);
watch(() => props.modelValue, (v) => (visible.value = v));
watch(visible, (v) => emit('update:modelValue', v));

const editing = ref(false);
const editingId = ref<string | null>(null);
const saving = ref(false);
const testingId = ref<string | null>(null);

const form = reactive({
  name: '',
  baseUrl: '',
  apiKey: '',
  model: '',
  isDefault: true,
});

function startAdd() {
  editingId.value = null;
  form.name = '';
  form.baseUrl = 'https://api.openai.com/v1';
  form.apiKey = '';
  form.model = 'gpt-4o';
  form.isDefault = props.configs.length === 0;
  editing.value = true;
}

function startEdit(row: AiConfig) {
  editingId.value = row.id;
  form.name = row.name;
  form.baseUrl = row.baseUrl;
  form.apiKey = row.apiKey;
  form.model = row.model;
  form.isDefault = row.isDefault;
  editing.value = true;
}

function fillPreset(type: 'deepseek' | 'ollama') {
  if (type === 'deepseek') {
    form.name = 'DeepSeek-V3';
    form.baseUrl = 'https://api.deepseek.com/v1';
    form.model = 'deepseek-chat';
  } else {
    form.name = 'Ollama 本地';
    form.baseUrl = 'http://localhost:11434/v1';
    form.apiKey = 'ollama';
    form.model = 'qwen2.5-coder:14b';
  }
}

async function handleSave() {
  if (!form.name || !form.baseUrl || !form.apiKey || !form.model) {
    ElMessage.warning('请填写完整配置信息');
    return;
  }
  saving.value = true;
  try {
    if (editingId.value) {
      await api.updateAiConfig(editingId.value, { ...form });
    } else {
      await api.createAiConfig({ ...form });
    }
    ElMessage.success('保存成功');
    editing.value = false;
    emit('refresh');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '保存失败');
  } finally {
    saving.value = false;
  }
}

async function handleSetDefault(row: AiConfig) {
  await api.updateAiConfig(row.id, { isDefault: true });
  ElMessage.success(`已将 ${row.name} 设为默认模型`);
  emit('refresh');
}

async function handleTest(row: AiConfig) {
  testingId.value = row.id;
  try {
    const res = await api.testAiConfig(row.id);
    ElMessage.success(`连接成功！模型回复：${res.reply}`);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '连接失败');
  } finally {
    testingId.value = null;
  }
}

async function handleDelete(row: AiConfig) {
  await ElMessageBox.confirm(`确认删除模型配置「${row.name}」吗？`, '提示', { type: 'warning' });
  await api.deleteAiConfig(row.id);
  ElMessage.success('已删除');
  emit('refresh');
}
</script>
