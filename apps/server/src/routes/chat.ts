import type { FastifyInstance } from 'fastify';
import OpenAI from 'openai';
import type { ChatSseEvent, ChatStreamRequest } from '@autoprd/shared';
import { aiConfigRepo, messageRepo, moduleRepo, projectRepo } from '../db/repo.js';
import {
  buildModuleSystemPrompt,
  buildOutlineSystemPrompt,
  buildPrdSystemPrompt,
  buildPrototypeSystemPrompt,
  buildSubmodulesSystemPrompt,
} from '../ai/prompts.js';
import { parseAiResponseBlocks } from '../ai/parser.js';

function sendSse(raw: NodeJS.WritableStream, event: ChatSseEvent) {
  raw.write(`data: ${JSON.stringify(event)}\n\n`);
}

export async function chatRoutes(app: FastifyInstance) {
  app.post<{ Body: ChatStreamRequest }>('/api/chat/stream', async (req, reply) => {
    const { projectId, moduleId = null, aiConfigId, prompt, mode = 'auto' } = req.body;

    const project = projectRepo.getById(projectId);
    if (!project) return reply.status(404).send({ error: '项目不存在' });

    const aiConfig = aiConfigId ? aiConfigRepo.getById(aiConfigId) : aiConfigRepo.getDefault();
    if (!aiConfig) {
      return reply.status(400).send({ error: '请先在右上角配置至少一个可用的大模型服务' });
    }

    const activeModule = moduleId ? moduleRepo.getById(moduleId) : null;
    if (moduleId && !activeModule) {
      return reply.status(404).send({ error: '选中的模块不存在' });
    }

    // 1. 记录用户消息
    messageRepo.add(projectId, moduleId, 'user', prompt);

    // 2. 确定当前有效意图并按模式精准裁剪上下文
    const allHistory = messageRepo.list(projectId, moduleId);
    const projectModules = moduleRepo.listByProject(projectId);
    const isDirectory = activeModule ? moduleRepo.hasChildren(activeModule.id) : false;

    // 向上追溯祖先目录链（从顶层父目录到直接父目录）
    const ancestors: typeof projectModules = [];
    if (activeModule) {
      const moduleById = new Map(projectModules.map((m) => [m.id, m]));
      const visited = new Set<string>([activeModule.id]);
      let curParentId = activeModule.parentId;
      while (curParentId && !visited.has(curParentId)) {
        visited.add(curParentId);
        const parentMod = moduleById.get(curParentId);
        if (!parentMod) break;
        ancestors.unshift(parentMod);
        curParentId = parentMod.parentId;
      }
    }

    const effectiveMode: 'outline' | 'submodules' | 'prd' | 'sync-prototype' | 'prototype-chat' | 'module' =
      !activeModule || mode === 'outline'
        ? 'outline'
        : mode === 'submodules'
          ? 'submodules'
          : isDirectory
            ? 'prd'
            : mode === 'auto'
              ? 'prd'
              : mode;

    let systemPrompt = '';
    let historyLimit = 8;

    if (effectiveMode === 'outline') {
      systemPrompt = buildOutlineSystemPrompt(project, projectModules);
      historyLimit = 10;
    } else if (effectiveMode === 'submodules') {
      const currentChildren = projectModules.filter((m) => m.parentId === activeModule!.id);
      systemPrompt = buildSubmodulesSystemPrompt(project, activeModule!, currentChildren, ancestors);
      historyLimit = 6;
    } else if (effectiveMode === 'prd') {
      systemPrompt = buildPrdSystemPrompt(project, activeModule!, isDirectory, ancestors);
      historyLimit = 8;
    } else if (effectiveMode === 'sync-prototype') {
      systemPrompt = buildPrototypeSystemPrompt(project, activeModule!, false, ancestors);
      // 仅保留当前触发指令，避免聊 PRD 的历史对话干扰原型生成
      historyLimit = 1;
    } else if (effectiveMode === 'prototype-chat') {
      systemPrompt = buildPrototypeSystemPrompt(project, activeModule!, true, ancestors);
      historyLimit = 4;
    } else {
      systemPrompt = buildModuleSystemPrompt(project, activeModule!, 'module', false, ancestors);
      historyLimit = 8;
    }

    const history = allHistory.slice(-historyLimit);

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ];

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    try {
      const client = new OpenAI({
        baseURL: aiConfig.baseUrl,
        apiKey: aiConfig.apiKey,
      });

      const stream = await client.chat.completions.create({
        model: aiConfig.model,
        messages,
        stream: true,
      });

      let fullContent = '';
      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content ?? '';
        if (delta) {
          fullContent += delta;
          sendSse(reply.raw, { type: 'text', delta });
        }
      }

      const parsed = parseAiResponseBlocks(fullContent);

      if (parsed.question) {
        sendSse(reply.raw, {
          type: 'question',
          question: parsed.question,
        });
      }

      if (parsed.outline) {
        projectRepo.update(projectId, { outlineMd: parsed.outline.outlineMd || project.outlineMd });
        const syncedModules = moduleRepo.syncFromOutline(projectId, parsed.outline.modules);
        sendSse(reply.raw, {
          type: 'outline_updated',
          outlineMd: parsed.outline.outlineMd || project.outlineMd,
          modules: syncedModules,
        });
      }

      if (activeModule && parsed.submodules && effectiveMode === 'submodules') {
        const syncedModules = moduleRepo.syncChildren(projectId, activeModule.id, parsed.submodules);
        sendSse(reply.raw, {
          type: 'modules_updated',
          modules: syncedModules,
        });
      }

      if (activeModule) {
        if (parsed.prdMarkdown !== null && (effectiveMode === 'prd' || effectiveMode === 'module')) {
          moduleRepo.update(activeModule.id, { prdMarkdown: parsed.prdMarkdown });
          sendSse(reply.raw, {
            type: 'prd_updated',
            moduleId: activeModule.id,
            prdMarkdown: parsed.prdMarkdown,
          });
        }

        if (
          !isDirectory &&
          parsed.prototypeHtml !== null &&
          (effectiveMode === 'sync-prototype' || effectiveMode === 'prototype-chat' || effectiveMode === 'module')
        ) {
          moduleRepo.update(activeModule.id, { prototypeHtml: parsed.prototypeHtml });
          sendSse(reply.raw, {
            type: 'prototype_updated',
            moduleId: activeModule.id,
            prototypeHtml: parsed.prototypeHtml,
          });
        }
      }

      const assistantMsg = messageRepo.add(projectId, moduleId, 'assistant', parsed.cleanText || '已完成处理。');
      sendSse(reply.raw, { type: 'done', message: assistantMsg });
    } catch (err) {
      app.log.error(err, 'chat stream error');
      const errMsg = err instanceof Error ? err.message : String(err);
      sendSse(reply.raw, { type: 'error', error: errMsg });
    } finally {
      reply.raw.end();
    }
  });
}
