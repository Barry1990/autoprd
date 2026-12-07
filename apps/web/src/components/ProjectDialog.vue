<template>
  <el-dialog v-model="visible" title="新建产品项目" width="480px" destroy-on-close>
    <el-form :model="form" label-width="95px">
      <el-form-item label="项目名称" required>
        <el-input v-model="form.name" placeholder="例如：跨境电商订单管理系统" />
      </el-form-item>
      <el-form-item label="一句话描述">
        <el-input
          v-model="form.description"
          type="textarea"
          :rows="3"
          placeholder="简单描述你的系统定位与核心目标，AI 会据此协助生成大纲..."
        />
      </el-form-item>
      <el-form-item label="原型规范">
        <el-tag type="info" effect="plain">Vue 3 + Element Plus（本地内置组件库）</el-tag>
      </el-form-item>
      <el-form-item label="全局提示词">
        <el-input
          v-model="form.customPrompt"
          type="textarea"
          :rows="3"
          placeholder="可选：填写全项目通用的业务术语、权限原则、字段规范或原型风格要求..."
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="handleSubmit">创建项目</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import type { Project, PrototypeTechStack } from '@autoprd/shared';
import { api } from '../api/client';

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (e: 'created', project: Project): void;
}>();

const visible = ref(props.modelValue);
watch(() => props.modelValue, (v) => (visible.value = v));
watch(visible, (v) => emit('update:modelValue', v));

const submitting = ref(false);
const form = reactive<{ name: string; description: string; techStack: PrototypeTechStack; customPrompt: string }>({
  name: '',
  description: '',
  techStack: 'vue3-element',
  customPrompt: '',
});

async function handleSubmit() {
  if (!form.name.trim()) {
    ElMessage.warning('请输入项目名称');
    return;
  }
  submitting.value = true;
  try {
    const project = await api.createProject({ ...form });
    ElMessage.success('项目创建成功');
    form.name = '';
    form.description = '';
    form.customPrompt = '';
    visible.value = false;
    emit('created', project);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '创建失败');
  } finally {
    submitting.value = false;
  }
}
</script>
