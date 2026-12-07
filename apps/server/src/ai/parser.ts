import type { OutlineModuleSeed, OutlinePayload, QuestionPayload } from '@autoprd/shared';

export interface ParsedAiBlocks {
  cleanText: string;
  question: QuestionPayload | null;
  outline: OutlinePayload | null;
  submodules: OutlineModuleSeed[] | null;
  prdMarkdown: string | null;
  prototypeHtml: string | null;
}

const ALL_START_TAGS = [
  '<<<QUESTION_JSON>>>',
  '<<<OUTLINE_JSON>>>',
  '<<<SUBMODULES_JSON>>>',
  '<<<PRD_MD>>>',
  '<<<PROTOTYPE_HTML>>>',
];

function stripCodeFence(raw: string): string {
  let trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n```$/);
  if (fenceMatch) {
    trimmed = fenceMatch[1].trim();
  }
  return trimmed;
}

function findBlockEnd(text: string, contentStart: number, endTag: string): { contentEnd: number; fullEnd: number } {
  const exactEnd = text.indexOf(endTag, contentStart);
  // 防止模型漏写或写错闭合标签时吞掉后续协议块（如 <<<>> 后紧跟 <<<PROTOTYPE_HTML>>>）
  let nextStart = -1;
  for (const tag of ALL_START_TAGS) {
    const idx = text.indexOf(tag, contentStart);
    if (idx !== -1 && (nextStart === -1 || idx < nextStart)) {
      nextStart = idx;
    }
  }

  if (exactEnd !== -1 && (nextStart === -1 || exactEnd < nextStart)) {
    return { contentEnd: exactEnd, fullEnd: exactEnd + endTag.length };
  }

  if (nextStart !== -1) {
    return { contentEnd: nextStart, fullEnd: nextStart };
  }

  return { contentEnd: text.length, fullEnd: text.length };
}

function extractBlock(text: string, startTag: string, endTag: string): string | null {
  const startIdx = text.indexOf(startTag);
  if (startIdx === -1) return null;
  const contentStart = startIdx + startTag.length;
  const { contentEnd } = findBlockEnd(text, contentStart, endTag);
  // 清理末尾可能误输出的 <<<>> 残余标记
  return text.slice(contentStart, contentEnd).replace(/\n?<<<>>\s*$/g, '').trim();
}

function replaceBlock(text: string, startTag: string, endTag: string, replacement: string): string {
  const startIdx = text.indexOf(startTag);
  if (startIdx === -1) return text;
  const contentStart = startIdx + startTag.length;
  const { fullEnd } = findBlockEnd(text, contentStart, endTag);
  return text.slice(0, startIdx) + replacement + text.slice(fullEnd);
}

export function parseAiResponseBlocks(fullText: string): ParsedAiBlocks {
  let cleanText = fullText;
  let question: QuestionPayload | null = null;
  let outline: OutlinePayload | null = null;
  let submodules: OutlineModuleSeed[] | null = null;
  let prdMarkdown: string | null = null;
  let prototypeHtml: string | null = null;

  const rawQuestion = extractBlock(fullText, '<<<QUESTION_JSON>>>', '<<<END_QUESTION_JSON>>>');
  if (rawQuestion) {
    let qReplacement = '';
    try {
      const parsed = JSON.parse(stripCodeFence(rawQuestion)) as Partial<QuestionPayload>;
      if (parsed && typeof parsed.question === 'string' && parsed.question.trim()) {
        const options = Array.isArray(parsed.options)
          ? parsed.options.map((o) => String(o).trim()).filter(Boolean)
          : [];
        question = {
          question: parsed.question.trim(),
          options,
        };
        qReplacement = `\n**❓ ${question.question}**\n`;
      }
    } catch {
      // JSON 解析失败时保留 null
    }
    cleanText = replaceBlock(cleanText, '<<<QUESTION_JSON>>>', '<<<END_QUESTION_JSON>>>', qReplacement);
  }

  const rawOutline = extractBlock(fullText, '<<<OUTLINE_JSON>>>', '<<<END_OUTLINE_JSON>>>');
  if (rawOutline) {
    try {
      const parsed = JSON.parse(stripCodeFence(rawOutline)) as OutlinePayload;
      if (parsed && Array.isArray(parsed.modules)) {
        let outlineMd = typeof parsed.outlineMd === 'string' ? parsed.outlineMd : '';
        if (outlineMd.includes('\\n') && !outlineMd.includes('\n')) {
          outlineMd = outlineMd.replace(/\\n/g, '\n');
        }
        outline = {
          outlineMd,
          modules: parsed.modules,
        };
      }
    } catch {
      // JSON 解析失败时保留 null，避免崩溃
    }
    cleanText = replaceBlock(cleanText, '<<<OUTLINE_JSON>>>', '<<<END_OUTLINE_JSON>>>', '\n> ✅ 已更新系统大纲与模块结构\n');
  }

  const rawSubmodules = extractBlock(fullText, '<<<SUBMODULES_JSON>>>', '<<<END_SUBMODULES_JSON>>>');
  if (rawSubmodules) {
    try {
      const parsed = JSON.parse(stripCodeFence(rawSubmodules)) as { modules?: OutlineModuleSeed[] } | OutlineModuleSeed[];
      const list = Array.isArray(parsed) ? parsed : parsed?.modules;
      if (Array.isArray(list)) {
        submodules = list;
      }
    } catch {
      // JSON 解析失败时保留 null
    }
    cleanText = replaceBlock(cleanText, '<<<SUBMODULES_JSON>>>', '<<<END_SUBMODULES_JSON>>>', '\n> ✅ 已重新生成当前目录的子菜单结构\n');
  }

  const rawPrd = extractBlock(fullText, '<<<PRD_MD>>>', '<<<END_PRD_MD>>>');
  if (rawPrd) {
    let cleanedPrd = stripCodeFence(rawPrd);
    // 兜底：若模型把整段 <!DOCTYPE html> 代码块写进了 PRD 末尾，剥离掉
    cleanedPrd = cleanedPrd.replace(/\n*(?:<<<>>\s*\n*)?```html\s*\n<!DOCTYPE html[\s\S]*$/i, '').trim();
    prdMarkdown = cleanedPrd;
    cleanText = replaceBlock(cleanText, '<<<PRD_MD>>>', '<<<END_PRD_MD>>>', '\n> ✅ 已同步更新模块 PRD 文档\n');
  }

  const rawProto = extractBlock(fullText, '<<<PROTOTYPE_HTML>>>', '<<<END_PROTOTYPE_HTML>>>');
  if (rawProto) {
    prototypeHtml = stripCodeFence(rawProto);
    cleanText = replaceBlock(cleanText, '<<<PROTOTYPE_HTML>>>', '<<<END_PROTOTYPE_HTML>>>', '\n> ✅ 已同步生成/更新模块原型页面\n');
  }

  return {
    cleanText: cleanText.trim(),
    question,
    outline,
    submodules,
    prdMarkdown,
    prototypeHtml,
  };
}
