import type { FastifyInstance } from 'fastify';
import OpenAI from 'openai';
import type { CreateAiConfigDto, UpdateAiConfigDto } from '@autoprd/shared';
import { aiConfigRepo } from '../db/repo.js';

export async function aiConfigRoutes(app: FastifyInstance) {
  app.get('/api/ai-configs', async () => {
    return aiConfigRepo.list();
  });

  app.post<{ Body: CreateAiConfigDto }>('/api/ai-configs', async (req, reply) => {
    const { name, baseUrl, apiKey, model } = req.body;
    if (!name || !baseUrl || !apiKey || !model) {
      return reply.status(400).send({ error: 'name, baseUrl, apiKey, model 均为必填项' });
    }
    return aiConfigRepo.create(req.body);
  });

  app.put<{ Params: { id: string }; Body: UpdateAiConfigDto }>('/api/ai-configs/:id', async (req, reply) => {
    const updated = aiConfigRepo.update(req.params.id, req.body);
    if (!updated) return reply.status(404).send({ error: '模型配置不存在' });
    return updated;
  });

  app.delete<{ Params: { id: string } }>('/api/ai-configs/:id', async (req, reply) => {
    const ok = aiConfigRepo.remove(req.params.id);
    if (!ok) return reply.status(404).send({ error: '模型配置不存在' });
    return { success: true };
  });

  app.post<{ Params: { id: string } }>('/api/ai-configs/:id/test', async (req, reply) => {
    const config = aiConfigRepo.getById(req.params.id);
    if (!config) return reply.status(404).send({ error: '模型配置不存在' });

    try {
      const client = new OpenAI({
        baseURL: config.baseUrl,
        apiKey: config.apiKey,
      });
      const res = await client.chat.completions.create({
        model: config.model,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 10,
      });
      return {
        success: true,
        reply: res.choices[0]?.message?.content ?? 'OK',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({ success: false, error: msg });
    }
  });
}
