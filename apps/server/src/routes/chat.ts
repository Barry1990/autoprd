import type { FastifyInstance } from 'fastify';
import OpenAI from 'openai';
import type { ChatSseEvent, ChatStreamRequest } from '@autoprd/shared';
import { aiConfigRepo, messageRepo, moduleRepo, projectRepo } from '../db/repo.js';
import { buildModuleSystemPrompt, buildOutlineSystemPrompt } from '../ai/prompts.js';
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

    // 2. 构造历史上下文（保留最近 12 条，控制 token 消耗）
    const history = messageRepo.list(projectId, moduleId).slice(-12);
    const isDirectory = activeModule ? moduleRepo.hasChildren(activeModule.id) : false;
    const systemPrompt =
      activeModule && mode !== 'outline'
        ? buildModuleSystemPrompt(
            project,
            activeModule,
            mode === 'sync-prototype' ? 'sync-prototype' : 'module',
            isDirectory
          )
        : buildOutlineSystemPrompt(project, moduleRepo.listByProject(projectId));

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

      if (parsed.outline) {
        projectRepo.update(projectId, { outlineMd: parsed.outline.outlineMd || project.outlineMd });
        const syncedModules = moduleRepo.syncFromOutline(projectId, parsed.outline.modules);
        sendSse(reply.raw, {
          type: 'outline_updated',
          outlineMd: parsed.outline.outlineMd || project.outlineMd,
          modules: syncedModules,
        });
      }

      if (activeModule) {
        if (parsed.prdMarkdown !== null) {
          moduleRepo.update(activeModule.id, { prdMarkdown: parsed.prdMarkdown });
          sendSse(reply.raw, {
            type: 'prd_updated',
            moduleId: activeModule.id,
            prdMarkdown: parsed.prdMarkdown,
          });
        }

        if (!isDirectory && parsed.prototypeHtml !== null) {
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
      const errMsg = err instanceof Error ? err.message : String(err);
      sendSse(reply.raw, { type: 'error', error: errMsg });
    } finally {
      reply.raw.end();
    }
  });
}
