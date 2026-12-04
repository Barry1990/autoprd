import type { FastifyInstance } from 'fastify';
import type { CreateModuleDto, CreateProjectDto, UpdateModuleDto, UpdateProjectDto } from '@autoprd/shared';
import { messageRepo, moduleRepo, projectRepo } from '../db/repo.js';

export async function projectRoutes(app: FastifyInstance) {
  // ---- Projects ----
  app.get('/api/projects', async () => {
    return projectRepo.list();
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const project = projectRepo.getById(req.params.id);
    if (!project) return reply.status(404).send({ error: '项目不存在' });
    const modules = moduleRepo.listByProject(project.id);
    return { project, modules };
  });

  app.post<{ Body: CreateProjectDto }>('/api/projects', async (req, reply) => {
    if (!req.body?.name?.trim()) {
      return reply.status(400).send({ error: '项目名称不能为空' });
    }
    return projectRepo.create({
      ...req.body,
      name: req.body.name.trim(),
    });
  });

  app.put<{ Params: { id: string }; Body: UpdateProjectDto }>('/api/projects/:id', async (req, reply) => {
    const updated = projectRepo.update(req.params.id, req.body);
    if (!updated) return reply.status(404).send({ error: '项目不存在' });
    return updated;
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const ok = projectRepo.remove(req.params.id);
    if (!ok) return reply.status(404).send({ error: '项目不存在' });
    return { success: true };
  });

  // ---- Modules ----
  app.get<{ Params: { projectId: string } }>('/api/projects/:projectId/modules', async (req) => {
    return moduleRepo.listByProject(req.params.projectId);
  });

  app.post<{ Params: { projectId: string }; Body: Omit<CreateModuleDto, 'projectId'> }>(
    '/api/projects/:projectId/modules',
    async (req, reply) => {
      const project = projectRepo.getById(req.params.projectId);
      if (!project) return reply.status(404).send({ error: '项目不存在' });
      if (!req.body?.title?.trim()) return reply.status(400).send({ error: '模块标题不能为空' });

      return moduleRepo.create({
        ...req.body,
        projectId: req.params.projectId,
        title: req.body.title.trim(),
      });
    }
  );

  app.put<{ Params: { id: string }; Body: UpdateModuleDto }>('/api/modules/:id', async (req, reply) => {
    const updated = moduleRepo.update(req.params.id, req.body);
    if (!updated) return reply.status(404).send({ error: '模块不存在' });
    return updated;
  });

  app.delete<{ Params: { id: string } }>('/api/modules/:id', async (req, reply) => {
    const ok = moduleRepo.remove(req.params.id);
    if (!ok) return reply.status(404).send({ error: '模块不存在' });
    return { success: true };
  });

  // ---- Messages ----
  app.get<{ Params: { projectId: string }; Querystring: { moduleId?: string } }>(
    '/api/projects/:projectId/messages',
    async (req) => {
      const moduleId = req.query.moduleId || null;
      return messageRepo.list(req.params.projectId, moduleId);
    }
  );

  app.delete<{ Params: { projectId: string }; Querystring: { moduleId?: string } }>(
    '/api/projects/:projectId/messages',
    async (req) => {
      const moduleId = req.query.moduleId || null;
      messageRepo.clear(req.params.projectId, moduleId);
      return { success: true };
    }
  );
}
