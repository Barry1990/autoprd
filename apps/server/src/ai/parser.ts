import type { OutlinePayload } from '@autoprd/shared';

export interface ParsedAiBlocks {
  cleanText: string;
  outline: OutlinePayload | null;
  prdMarkdown: string | null;
  prototypeHtml: string | null;
}

function stripCodeFence(raw: string): string {
  let trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n```$/);
  if (fenceMatch) {
    trimmed = fenceMatch[1].trim();
  }
  return trimmed;
}

function extractBlock(text: string, startTag: string, endTag: string): string | null {
  const startIdx = text.indexOf(startTag);
  if (startIdx === -1) return null;
  const contentStart = startIdx + startTag.length;
  const endIdx = text.indexOf(endTag, contentStart);
  if (endIdx === -1) {
    return text.slice(contentStart).trim();
  }
  return text.slice(contentStart, endIdx).trim();
}

function replaceBlock(text: string, startTag: string, endTag: string, replacement: string): string {
  const startIdx = text.indexOf(startTag);
  if (startIdx === -1) return text;
  const endIdx = text.indexOf(endTag, startIdx + startTag.length);
  if (endIdx === -1) {
    return text.slice(0, startIdx) + replacement;
  }
  return text.slice(0, startIdx) + replacement + text.slice(endIdx + endTag.length);
}

export function parseAiResponseBlocks(fullText: string): ParsedAiBlocks {
  let cleanText = fullText;
  let outline: OutlinePayload | null = null;
  let prdMarkdown: string | null = null;
  let prototypeHtml: string | null = null;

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

  const rawPrd = extractBlock(fullText, '<<<PRD_MD>>>', '<<<END_PRD_MD>>>');
  if (rawPrd) {
    prdMarkdown = stripCodeFence(rawPrd);
    cleanText = replaceBlock(cleanText, '<<<PRD_MD>>>', '<<<END_PRD_MD>>>', '\n> ✅ 已同步更新模块 PRD 文档\n');
  }

  const rawProto = extractBlock(fullText, '<<<PROTOTYPE_HTML>>>', '<<<END_PROTOTYPE_HTML>>>');
  if (rawProto) {
    prototypeHtml = stripCodeFence(rawProto);
    cleanText = replaceBlock(cleanText, '<<<PROTOTYPE_HTML>>>', '<<<END_PROTOTYPE_HTML>>>', '\n> ✅ 已同步生成/更新模块原型页面\n');
  }

  return {
    cleanText: cleanText.trim(),
    outline,
    prdMarkdown,
    prototypeHtml,
  };
}
