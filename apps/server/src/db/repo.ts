import crypto from 'node:crypto';
import type {
  AiConfig,
  ChatMessage,
  CreateAiConfigDto,
  CreateModuleDto,
  CreateProjectDto,
  OutlineModuleSeed,
  Project,
  ProjectModule,
  UpdateAiConfigDto,
  UpdateModuleDto,
  UpdateProjectDto,
} from '@autoprd/shared';
import { db } from './index.js';

interface AiConfigRow {
  id: string;
  name: string;
  base_url: string;
  api_key: string;
  model: string;
  is_default: number;
  created_at: number;
}

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  tech_stack: string;
  outline_md: string;
  custom_prompt: string;
  created_at: number;
  updated_at: number;
}

interface ModuleRow {
  id: string;
  project_id: string;
  parent_id: string | null;
  title: string;
  summary: string;
  sort_order: number;
  prd_markdown: string;
  prototype_html: string;
  updated_at: number;
}

interface MessageRow {
  id: string;
  project_id: string;
  module_id: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: number;
}

function mapAiConfig(row: AiConfigRow): AiConfig {
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.base_url,
    apiKey: row.api_key,
    model: row.model,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
  };
}

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    techStack: row.tech_stack as Project['techStack'],
    outlineMd: row.outline_md,
    customPrompt: row.custom_prompt ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapModule(row: ModuleRow): ProjectModule {
  return {
    id: row.id,
    projectId: row.project_id,
    parentId: row.parent_id,
    title: row.title,
    summary: row.summary,
    sortOrder: row.sort_order,
    prdMarkdown: row.prd_markdown,
    prototypeHtml: row.prototype_html,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    projectId: row.project_id,
    moduleId: row.module_id,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  };
}

export const aiConfigRepo = {
  list(): AiConfig[] {
    const rows = db.prepare('SELECT * FROM ai_configs ORDER BY is_default DESC, created_at DESC').all() as unknown as AiConfigRow[];
    return rows.map(mapAiConfig);
  },

  getById(id: string): AiConfig | null {
    const row = db.prepare('SELECT * FROM ai_configs WHERE id = ?').get(id) as unknown as AiConfigRow | undefined;
    return row ? mapAiConfig(row) : null;
  },

  getDefault(): AiConfig | null {
    const row = (db.prepare('SELECT * FROM ai_configs WHERE is_default = 1 LIMIT 1').get() ??
      db.prepare('SELECT * FROM ai_configs ORDER BY created_at DESC LIMIT 1').get()) as unknown as AiConfigRow | undefined;
    return row ? mapAiConfig(row) : null;
  },

  create(dto: CreateAiConfigDto): AiConfig {
    const id = crypto.randomUUID();
    const now = Date.now();
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM ai_configs').get() as unknown as { cnt: number };
    const isDefault = dto.isDefault || countRow.cnt === 0 ? 1 : 0;

    if (isDefault) {
      db.prepare('UPDATE ai_configs SET is_default = 0').run();
    }

    db.prepare(
      'INSERT INTO ai_configs (id, name, base_url, api_key, model, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, dto.name, dto.baseUrl.trim(), dto.apiKey.trim(), dto.model.trim(), isDefault, now);

    return this.getById(id)!;
  },

  update(id: string, dto: UpdateAiConfigDto): AiConfig | null {
    const existing = this.getById(id);
    if (!existing) return null;

    if (dto.isDefault) {
      db.prepare('UPDATE ai_configs SET is_default = 0').run();
    }

    db.prepare(
      `UPDATE ai_configs
       SET name = ?, base_url = ?, api_key = ?, model = ?, is_default = ?
       WHERE id = ?`
    ).run(
      dto.name ?? existing.name,
      (dto.baseUrl ?? existing.baseUrl).trim(),
      (dto.apiKey ?? existing.apiKey).trim(),
      (dto.model ?? existing.model).trim(),
      dto.isDefault !== undefined ? (dto.isDefault ? 1 : 0) : existing.isDefault ? 1 : 0,
      id
    );

    return this.getById(id);
  },

  remove(id: string): boolean {
    const result = db.prepare('DELETE FROM ai_configs WHERE id = ?').run(id);
    return result.changes > 0;
  },
};

export const projectRepo = {
  list(): Project[] {
    const rows = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all() as unknown as ProjectRow[];
    return rows.map(mapProject);
  },

  getById(id: string): Project | null {
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as unknown as ProjectRow | undefined;
    return row ? mapProject(row) : null;
  },

  create(dto: CreateProjectDto): Project {
    const id = crypto.randomUUID();
    const now = Date.now();
    db.prepare(
      'INSERT INTO projects (id, name, description, tech_stack, outline_md, custom_prompt, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, dto.name, dto.description ?? '', dto.techStack ?? 'vue3-element', '', dto.customPrompt ?? '', now, now);
    return this.getById(id)!;
  },

  update(id: string, dto: UpdateProjectDto): Project | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = Date.now();

    db.prepare(
      `UPDATE projects
       SET name = ?, description = ?, tech_stack = ?, outline_md = ?, custom_prompt = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      dto.name ?? existing.name,
      dto.description ?? existing.description,
      dto.techStack ?? existing.techStack,
      dto.outlineMd ?? existing.outlineMd,
      dto.customPrompt ?? existing.customPrompt,
      now,
      id
    );
    return this.getById(id);
  },

  remove(id: string): boolean {
    const result = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    return result.changes > 0;
  },
};

export const moduleRepo = {
  listByProject(projectId: string): ProjectModule[] {
    const rows = db
      .prepare('SELECT * FROM modules WHERE project_id = ? ORDER BY sort_order ASC, updated_at ASC')
      .all(projectId) as unknown as ModuleRow[];
    return rows.map(mapModule);
  },

  getById(id: string): ProjectModule | null {
    const row = db.prepare('SELECT * FROM modules WHERE id = ?').get(id) as unknown as ModuleRow | undefined;
    return row ? mapModule(row) : null;
  },

  create(dto: CreateModuleDto): ProjectModule {
    const id = crypto.randomUUID();
    const now = Date.now();
    const maxOrder = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) as max_order FROM modules WHERE project_id = ?')
      .get(dto.projectId) as unknown as { max_order: number };
    const sortOrder = dto.sortOrder ?? maxOrder.max_order + 1;

    db.prepare(
      `INSERT INTO modules (id, project_id, parent_id, title, summary, sort_order, prd_markdown, prototype_html, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, dto.projectId, dto.parentId ?? null, dto.title, dto.summary ?? '', sortOrder, '', '', now);

    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, dto.projectId);
    return this.getById(id)!;
  },

  update(id: string, dto: UpdateModuleDto): ProjectModule | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = Date.now();

    db.prepare(
      `UPDATE modules
       SET title = ?, summary = ?, parent_id = ?, sort_order = ?, prd_markdown = ?, prototype_html = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      dto.title ?? existing.title,
      dto.summary ?? existing.summary,
      dto.parentId !== undefined ? dto.parentId : existing.parentId,
      dto.sortOrder ?? existing.sortOrder,
      dto.prdMarkdown ?? existing.prdMarkdown,
      dto.prototypeHtml ?? existing.prototypeHtml,
      now,
      id
    );

    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, existing.projectId);
    return this.getById(id);
  },

  hasChildren(id: string): boolean {
    const row = db.prepare('SELECT 1 as ok FROM modules WHERE parent_id = ? LIMIT 1').get(id) as
      | { ok: number }
      | undefined;
    return Boolean(row);
  },

  remove(id: string): boolean {
    const existing = this.getById(id);
    if (!existing) return false;
    const all = this.listByProject(existing.projectId);
    const toDelete = new Set<string>([id]);
    let added = true;
    while (added) {
      added = false;
      for (const m of all) {
        if (m.parentId && toDelete.has(m.parentId) && !toDelete.has(m.id)) {
          toDelete.add(m.id);
          added = true;
        }
      }
    }
    const delStmt = db.prepare('DELETE FROM modules WHERE id = ?');
    for (const delId of toDelete) {
      delStmt.run(delId);
    }
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(Date.now(), existing.projectId);
    return true;
  },

  /** 用大纲树增量或重置替换项目模块（保留已有相同标题模块的 PRD 与原型，避免误覆盖） */
  syncFromOutline(projectId: string, seeds: OutlineModuleSeed[]): ProjectModule[] {
    const existingModules = this.listByProject(projectId);
    const byTitle = new Map(existingModules.map((m) => [m.title, m]));
    const now = Date.now();
    let order = 0;

    const insertOrReuse = (seed: OutlineModuleSeed, parentId: string | null) => {
      if (!seed || typeof seed !== 'object') return;
      const rawTitle = seed.title ?? (seed as unknown as { name?: unknown }).name;
      const title = typeof rawTitle === 'string' ? rawTitle.trim() : String(rawTitle ?? '').trim();
      if (!title) return;

      const summary = typeof seed.summary === 'string' ? seed.summary : '';
      const existing = byTitle.get(title);
      let currentId: string;
      if (existing) {
        currentId = existing.id;
        db.prepare('UPDATE modules SET parent_id = ?, summary = ?, sort_order = ?, updated_at = ? WHERE id = ?').run(
          parentId,
          summary || existing.summary,
          order++,
          now,
          currentId
        );
      } else {
        currentId = crypto.randomUUID();
        const initialPrd = `# ${title}\n\n> ${summary || '待补充模块需求描述'}\n`;
        db.prepare(
          `INSERT INTO modules (id, project_id, parent_id, title, summary, sort_order, prd_markdown, prototype_html, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(currentId, projectId, parentId, title, summary, order++, initialPrd, '', now);
      }

      if (Array.isArray(seed.children) && seed.children.length) {
        for (const child of seed.children) {
          insertOrReuse(child, currentId);
        }
      }
    };

    db.exec('BEGIN');
    try {
      for (const seed of seeds) {
        insertOrReuse(seed, null);
      }
      db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, projectId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return this.listByProject(projectId);
  },

  /** 针对指定目录重新生成/同步子树结构（保留同名子节点的 PRD 与原型，移除不在新结构中的旧子节点） */
  syncChildren(projectId: string, parentModuleId: string, seeds: OutlineModuleSeed[]): ProjectModule[] {
    const allModules = this.listByProject(projectId);
    const byParent = new Map<string, ProjectModule[]>();
    for (const m of allModules) {
      if (m.parentId) {
        const list = byParent.get(m.parentId) ?? [];
        list.push(m);
        byParent.set(m.parentId, list);
      }
    }

    const oldDescendants: ProjectModule[] = [];
    const queue = [parentModuleId];
    const visited = new Set<string>([parentModuleId]);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const child of byParent.get(cur) ?? []) {
        if (!visited.has(child.id)) {
          visited.add(child.id);
          oldDescendants.push(child);
          queue.push(child.id);
        }
      }
    }

    const byTitle = new Map(oldDescendants.map((m) => [m.title, m]));
    const keptIds = new Set<string>();
    const now = Date.now();
    let order = 0;

    const upsertChild = (seed: OutlineModuleSeed, parentId: string) => {
      if (!seed || typeof seed !== 'object') return;
      const rawTitle = seed.title ?? (seed as unknown as { name?: unknown }).name;
      const title = typeof rawTitle === 'string' ? rawTitle.trim() : String(rawTitle ?? '').trim();
      if (!title) return;

      const summary = typeof seed.summary === 'string' ? seed.summary : '';
      const existing = byTitle.get(title);
      let currentId: string;
      if (existing && !keptIds.has(existing.id)) {
        currentId = existing.id;
        keptIds.add(currentId);
        db.prepare('UPDATE modules SET parent_id = ?, summary = ?, sort_order = ?, updated_at = ? WHERE id = ?').run(
          parentId,
          summary || existing.summary,
          order++,
          now,
          currentId
        );
      } else {
        currentId = crypto.randomUUID();
        keptIds.add(currentId);
        const initialPrd = `# ${title}\n\n> ${summary || '待补充模块需求描述'}\n`;
        db.prepare(
          `INSERT INTO modules (id, project_id, parent_id, title, summary, sort_order, prd_markdown, prototype_html, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(currentId, projectId, parentId, title, summary, order++, initialPrd, '', now);
      }

      if (Array.isArray(seed.children) && seed.children.length) {
        for (const child of seed.children) {
          upsertChild(child, currentId);
        }
      }
    };

    db.exec('BEGIN');
    try {
      for (const seed of seeds) {
        upsertChild(seed, parentModuleId);
      }
      const delStmt = db.prepare('DELETE FROM modules WHERE id = ?');
      for (const old of oldDescendants) {
        if (!keptIds.has(old.id)) {
          delStmt.run(old.id);
        }
      }
      db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now, projectId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return this.listByProject(projectId);
  },
};

export const messageRepo = {
  list(projectId: string, moduleId: string | null): ChatMessage[] {
    const rows =
      moduleId === null
        ? (db
            .prepare('SELECT * FROM messages WHERE project_id = ? AND module_id IS NULL ORDER BY created_at ASC')
            .all(projectId) as unknown as MessageRow[])
        : (db
            .prepare('SELECT * FROM messages WHERE project_id = ? AND module_id = ? ORDER BY created_at ASC')
            .all(projectId, moduleId) as unknown as MessageRow[]);
    return rows.map(mapMessage);
  },

  add(projectId: string, moduleId: string | null, role: ChatMessage['role'], content: string): ChatMessage {
    const id = crypto.randomUUID();
    const now = Date.now();
    db.prepare('INSERT INTO messages (id, project_id, module_id, role, content, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      projectId,
      moduleId,
      role,
      content,
      now
    );
    return { id, projectId, moduleId, role, content, createdAt: now };
  },

  clear(projectId: string, moduleId: string | null): void {
    if (moduleId === null) {
      db.prepare('DELETE FROM messages WHERE project_id = ? AND module_id IS NULL').run(projectId);
    } else {
      db.prepare('DELETE FROM messages WHERE project_id = ? AND module_id = ?').run(projectId, moduleId);
    }
  },
};
