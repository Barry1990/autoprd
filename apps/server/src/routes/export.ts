import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import archiver from 'archiver';
import type { ProjectModule } from '@autoprd/shared';
import { moduleRepo, projectRepo } from '../db/repo.js';

const VENDOR_DIR = fileURLToPath(new URL('../../../web/public/vendor', import.meta.url));

function rewritePrototypeAssetsForExport(html: string): string {
  return html
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/element-plus(?:@[^/]+)?\/dist\/index\.css/gi, '../vendor/element-plus/index.css')
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/vue(?:@[^/]+)?\/dist\/vue\.global(?:\.prod)?\.js/gi, '../vendor/vue/vue.global.prod.js')
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/element-plus(?:@[^/]+)?\/dist\/index\.full(?:\.min)?\.js/gi, '../vendor/element-plus/index.full.min.js')
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/@element-plus\/icons-vue(?:@[^/]+)?\/dist\/index\.iife(?:\.min)?\.js/gi, '../vendor/element-plus/icons-vue.iife.min.js')
    .replace(/(["'])\/vendor\//g, '$1../vendor/');
}

interface TreeNode {
  module: ProjectModule;
  children: TreeNode[];
}

function buildModuleTree(modules: ProjectModule[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  const roots: TreeNode[] = [];

  for (const mod of modules) {
    map.set(mod.id, { module: mod, children: [] });
  }
  for (const mod of modules) {
    const node = map.get(mod.id)!;
    if (mod.parentId && map.has(mod.parentId)) {
      map.get(mod.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function collectLeafNodes(nodes: TreeNode[], trail: string[] = []): Array<{ node: TreeNode; breadcrumb: string[] }> {
  const result: Array<{ node: TreeNode; breadcrumb: string[] }> = [];
  for (const n of nodes) {
    const nextTrail = [...trail, n.module.title];
    if (n.children.length === 0) {
      result.push({ node: n, breadcrumb: nextTrail });
    } else {
      result.push(...collectLeafNodes(n.children, nextTrail));
    }
  }
  return result;
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildPlaceholderHtml(mod: ProjectModule): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(mod.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #f5f7fa; color: #606266; }
    .card { background: #fff; padding: 32px 40px; border-radius: 8px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); text-align: center; max-width: 480px; }
    h2 { margin: 0 0 12px; color: #303133; }
    p { margin: 0; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h2>${escapeHtml(mod.title)}</h2>
    <p>${escapeHtml(mod.summary || '该页面尚未生成原型，请在 AutoPRD 工作台中通过 AI 对话生成。')}</p>
  </div>
</body>
</html>`;
}

function buildPrototypeShellHtml(projectName: string, tree: TreeNode[]): string {
  const leaves = collectLeafNodes(tree);
  const firstLeafId = leaves[0]?.node.module.id ?? '';

  // 序列化树与 PRD 数据供离线单页壳直接交互（避免 file:// 协议下 fetch JSON 跨域失败）
  const serializeNode = (n: TreeNode): unknown => ({
    id: n.module.id,
    title: n.module.title,
    summary: n.module.summary,
    prdMarkdown: n.module.prdMarkdown || '',
    children: n.children.map(serializeNode),
  });

  const treeJson = JSON.stringify(tree.map(serializeNode)).replace(/<\/script/gi, '<\\/script');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(projectName)} - 交互原型</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif; display: flex; height: 100vh; overflow: hidden; background: #f1f5f9; color: #1e293b; }
    aside { width: 260px; background: #0f172a; color: #e2e8f0; display: flex; flex-direction: column; flex-shrink: 0; border-right: 1px solid #1e293b; }
    .brand { padding: 16px; font-size: 15px; font-weight: 600; border-bottom: 1px solid #1e293b; color: #fff; display: flex; align-items: center; gap: 8px; }
    .search-box { padding: 10px 12px; border-bottom: 1px solid #1e293b; }
    .search-box input { width: 100%; padding: 7px 10px; border-radius: 6px; border: 1px solid #334155; background: #1e293b; color: #f8fafc; font-size: 12.5px; outline: none; }
    .search-box input:focus { border-color: #3b82f6; }
    nav { flex: 1; overflow-y: auto; padding: 8px; }
    .menu-group-header { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 500; color: #94a3b8; user-select: none; }
    .menu-group-header:hover { background: #1e293b; color: #f1f5f9; }
    .menu-arrow { font-size: 10px; transition: transform 0.15s; display: inline-block; margin-right: 6px; }
    .menu-group.open > .menu-group-header .menu-arrow { transform: rotate(90deg); }
    .menu-children { display: none; }
    .menu-group.open > .menu-children { display: block; }
    .menu-leaf { display: flex; align-items: center; width: 100%; text-align: left; border: none; background: transparent; color: #cbd5e1; padding: 8px 10px; border-radius: 6px; cursor: pointer; font-size: 13px; margin: 1px 0; transition: all 0.12s; }
    .menu-leaf:hover { background: #1e293b; color: #fff; }
    .menu-leaf.active { background: #2563eb; color: #fff; font-weight: 500; }
    .main-wrap { flex: 1; display: flex; flex-direction: column; min-width: 0; position: relative; }
    header.topbar { height: 48px; background: #fff; border-bottom: 1px solid #e2e8f0; padding: 0 16px; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
    .breadcrumb { font-size: 13px; color: #64748b; display: flex; align-items: center; gap: 6px; }
    .breadcrumb strong { color: #0f172a; }
    .prd-btn { border: 1px solid #cbd5e1; background: #fff; color: #334155; padding: 6px 12px; border-radius: 6px; font-size: 12.5px; cursor: pointer; font-weight: 500; }
    .prd-btn:hover { border-color: #3b82f6; color: #2563eb; background: #eff6ff; }
    .content-area { flex: 1; position: relative; overflow: hidden; }
    iframe { width: 100%; height: 100%; border: none; background: #fff; }
    .prd-drawer { position: absolute; top: 0; right: 0; bottom: 0; width: 460px; max-width: 90%; background: #fff; border-left: 1px solid #e2e8f0; box-shadow: -8px 0 24px rgba(15,23,42,0.12); display: none; flex-direction: column; z-index: 20; }
    .prd-drawer.open { display: flex; }
    .drawer-head { height: 48px; padding: 0 16px; border-bottom: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; font-weight: 600; font-size: 14px; }
    .drawer-close { border: none; background: transparent; font-size: 18px; cursor: pointer; color: #64748b; }
    .drawer-body { flex: 1; overflow-y: auto; padding: 16px 20px; font-size: 13.5px; line-height: 1.7; white-space: pre-wrap; color: #334155; }
  </style>
</head>
<body>
  <aside>
    <div class="brand">⚡ ${escapeHtml(projectName)}</div>
    <div class="search-box">
      <input id="menuSearch" type="text" placeholder="搜索菜单页面..." oninput="renderMenu(this.value)" />
    </div>
    <nav id="menuTree"></nav>
  </aside>
  <div class="main-wrap">
    <header class="topbar">
      <div class="breadcrumb" id="breadcrumb">请选择左侧页面</div>
      <button class="prd-btn" onclick="toggleDrawer()">📄 查看本页 PRD</button>
    </header>
    <div class="content-area">
      <iframe id="viewer" src="${firstLeafId ? `pages/${firstLeafId}.html` : ''}"></iframe>
      <div class="prd-drawer" id="prdDrawer">
        <div class="drawer-head">
          <span id="drawerTitle">PRD 说明</span>
          <button class="drawer-close" onclick="toggleDrawer(false)">×</button>
        </div>
        <div class="drawer-body" id="drawerBody"></div>
      </div>
    </div>
  </div>

  <script>
    const TREE = ${treeJson};
    let activeId = ${JSON.stringify(firstLeafId)};
    const leafMap = new Map();

    function indexLeaves(nodes, trail = []) {
      for (const n of nodes) {
        const nextTrail = [...trail, n.title];
        if (!n.children || n.children.length === 0) {
          leafMap.set(n.id, { node: n, trail: nextTrail });
        } else {
          indexLeaves(n.children, nextTrail);
        }
      }
    }
    indexLeaves(TREE);

    function nodeMatches(node, kw) {
      if (!kw) return true;
      if (node.title.toLowerCase().includes(kw)) return true;
      return (node.children || []).some(c => nodeMatches(c, kw));
    }

    function createMenuEl(node, depth, kw) {
      if (!nodeMatches(node, kw)) return null;
      const pad = 10 + depth * 14;
      if (node.children && node.children.length > 0) {
        const group = document.createElement('div');
        group.className = 'menu-group open';
        const header = document.createElement('div');
        header.className = 'menu-group-header';
        header.style.paddingLeft = pad + 'px';
        header.innerHTML = '<span><span class="menu-arrow">▶</span>' + escapeStr(node.title) + '</span>';
        header.onclick = () => group.classList.toggle('open');
        const childrenWrap = document.createElement('div');
        childrenWrap.className = 'menu-children';
        for (const child of node.children) {
          const childEl = createMenuEl(child, depth + 1, kw);
          if (childEl) childrenWrap.appendChild(childEl);
        }
        group.appendChild(header);
        group.appendChild(childrenWrap);
        return group;
      } else {
        const btn = document.createElement('button');
        btn.className = 'menu-leaf' + (node.id === activeId ? ' active' : '');
        btn.style.paddingLeft = (pad + 12) + 'px';
        btn.textContent = node.title;
        btn.onclick = () => selectLeaf(node.id);
        return btn;
      }
    }

    function escapeStr(s) {
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }

    function renderMenu(keyword = '') {
      const kw = keyword.trim().toLowerCase();
      const container = document.getElementById('menuTree');
      container.innerHTML = '';
      for (const root of TREE) {
        const el = createMenuEl(root, 0, kw);
        if (el) container.appendChild(el);
      }
    }

    function selectLeaf(id) {
      activeId = id;
      const info = leafMap.get(id);
      if (info) {
        document.getElementById('viewer').src = 'pages/' + id + '.html';
        const bc = info.trail.map((t, idx) => idx === info.trail.length - 1 ? '<strong>' + escapeStr(t) + '</strong>' : escapeStr(t)).join(' / ');
        document.getElementById('breadcrumb').innerHTML = bc;
        document.getElementById('drawerTitle').textContent = 'PRD：' + info.node.title;
        document.getElementById('drawerBody').textContent = info.node.prdMarkdown || '该页面暂无 PRD 说明。';
      }
      renderMenu(document.getElementById('menuSearch').value);
    }

    function toggleDrawer(force) {
      const el = document.getElementById('prdDrawer');
      if (typeof force === 'boolean') {
        el.classList.toggle('open', force);
      } else {
        el.classList.toggle('open');
      }
    }

    renderMenu();
    if (activeId) selectLeaf(activeId);
  </script>
</body>
</html>`;
}

export async function exportRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>('/api/projects/:id/export/prd', async (req, reply) => {
    const project = projectRepo.getById(req.params.id);
    if (!project) return reply.status(404).send({ error: '项目不存在' });

    const modules = moduleRepo.listByProject(project.id);
    const tree = buildModuleTree(modules);
    const parts: string[] = [];
    parts.push(`# ${project.name} — 产品需求文档 (PRD)\n`);
    if (project.description) {
      parts.push(`> ${project.description}\n`);
    }
    if (project.outlineMd) {
      parts.push(`## 产品大纲\n\n${project.outlineMd}\n`);
    }
    parts.push(`---\n`);

    const appendNodeMd = (node: TreeNode, level: number) => {
      const heading = '#'.repeat(Math.min(level, 6));
      const isDir = node.children.length > 0;
      parts.push(`\n${heading} ${isDir ? '📁 ' : ''}${node.module.title}\n`);
      if (node.module.summary) parts.push(`*简介：${node.module.summary}*\n`);
      if (node.module.prdMarkdown) {
        parts.push(node.module.prdMarkdown);
      } else if (!isDir) {
        parts.push('（待补充 PRD 内容）');
      }
      parts.push(`\n---\n`);
      for (const child of node.children) {
        appendNodeMd(child, level + 1);
      }
    };

    for (const root of tree) {
      appendNodeMd(root, 2);
    }

    const content = parts.join('\n');
    const filename = encodeURIComponent(`${project.name}-PRD.md`);
    reply.header('Content-Type', 'text/markdown; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    return content;
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id/export/prototype', async (req, reply) => {
    const project = projectRepo.getById(req.params.id);
    if (!project) return reply.status(404).send({ error: '项目不存在' });

    const modules = moduleRepo.listByProject(project.id);
    const tree = buildModuleTree(modules);
    const leaves = collectLeafNodes(tree);
    const filename = encodeURIComponent(`${project.name}-prototype.zip`);

    reply.raw.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
    });

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(reply.raw);

    if (fs.existsSync(VENDOR_DIR)) {
      archive.directory(VENDOR_DIR, 'vendor');
    }

    archive.append(buildPrototypeShellHtml(project.name, tree), { name: 'index.html' });
    for (const { node } of leaves) {
      const mod = node.module;
      const html = mod.prototypeHtml?.trim()
        ? rewritePrototypeAssetsForExport(mod.prototypeHtml)
        : buildPlaceholderHtml(mod);
      archive.append(html, { name: `pages/${mod.id}.html` });
    }

    await archive.finalize();
    return reply;
  });
}
