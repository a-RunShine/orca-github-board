#!/usr/bin/env node
//
// 校验 PR 正文是否符合三段模板：## Summary、## Evidence、## Merge Danger
// 按顺序出现，每段有实质内容，且 Merge Danger 写明 **Door:** 与 **Blast Radius:**。
// 不合规退出 1；输入读取失败或用法错误退出 2。
//
// 用法：node scripts/check-pr-body.mjs [正文文件]
//   不带参数时从 stdin 读取；--help 打印帮助并退出 0。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REQUIRED_SECTIONS = ['Summary', 'Evidence', 'Merge Danger'];

const TEMPLATE =
  '## Summary / ## Evidence / ## Merge Danger（Merge Danger 内需有 **Door:** 与 **Blast Radius:**）';

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const H2 = /^##\s+(.*?)\s*$/;
const MERGE_DANGER_FIELDS = [
  { label: '**Door:**', pattern: /^\s*\*\*Door(?::\*\*|\*\*:|：\*\*)\s*(.*)$/ },
  { label: '**Blast Radius:**', pattern: /^\s*\*\*Blast Radius(?::\*\*|\*\*:|：\*\*)\s*(.*)$/ },
];

function stripHtmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '');
}

function hasSubstantiveContent(lines) {
  return stripHtmlComments(lines.join('\n')).trim().length > 0;
}

// 返回不在代码围栏内的行，保持原顺序；代码围栏里的 ## 不算标题。
function unfencedLines(lines) {
  const out = [];
  let fence = null;
  for (const line of lines) {
    const f = line.match(FENCE);
    if (f) {
      if (!fence) fence = f[1];
      else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    out.push(line);
  }
  return out;
}

function collectHeadings(lines) {
  const headings = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = line.match(FENCE);
    if (f) {
      if (!fence) fence = f[1];
      else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;

    const m = line.match(H2);
    if (m) {
      headings.push({ text: m[1].replace(/\s+#+\s*$/, '').trim(), line: i + 1, index: i });
    }
  }
  return headings;
}

function hasMergeDangerField(sectionLines, pattern) {
  const clean = stripHtmlComments(sectionLines.join('\n')).split('\n');
  const uncommented = [];
  let inComment = false;
  // 逐行去掉 HTML 注释，避免注释里的字段蒙混过关。
  for (const line of clean) {
    let text = line;
    if (inComment) {
      const end = text.indexOf('-->');
      if (end === -1) continue;
      text = text.slice(end + 3);
      inComment = false;
    }
    text = text.replace(/<!--[\s\S]*?-->/g, '');
    const start = text.indexOf('<!--');
    if (start !== -1) {
      text = text.slice(0, start);
      inComment = true;
    }
    uncommented.push(text);
  }

  const lines = unfencedLines(uncommented);
  return lines.some((line) => {
    const m = line.match(pattern);
    return m !== null && m[1].trim().length > 0;
  });
}

export function checkPrBody(body) {
  const text = String(body ?? '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const headings = collectHeadings(lines);
  const issues = [];

  const byName = new Map();
  for (const name of REQUIRED_SECTIONS) {
    const found = headings.filter((h) => h.text === name);
    if (found.length === 0) {
      const other = headings
        .filter((h) => !REQUIRED_SECTIONS.includes(h.text))
        .map((h) => `## ${h.text}`);
      const hint = other.length ? `（发现非模板标题：${other.join('、')}）` : '';
      issues.push({
        code: 'missing-heading',
        section: name,
        message: `缺少标题 ## ${name}${hint}`,
      });
    } else {
      byName.set(name, found[0]);
    }
  }

  const present = REQUIRED_SECTIONS.filter((name) => byName.has(name));
  const presentOrder = present
    .map((name) => byName.get(name))
    .sort((a, b) => a.index - b.index)
    .map((h) => h.text);
  if (presentOrder.join('|') !== present.join('|')) {
    issues.push({
      code: 'heading-order',
      message: `标题顺序错误：应为 ${REQUIRED_SECTIONS.map((n) => `## ${n}`).join(' → ')}，实际为 ${presentOrder
        .map((n) => `## ${n}`)
        .join(' → ')}`,
    });
  }

  for (const name of present) {
    const heading = byName.get(name);
    const next = headings.find((h) => h.index > heading.index);
    const end = next ? next.index : lines.length;
    const sectionLines = lines.slice(heading.index + 1, end);
    if (!hasSubstantiveContent(sectionLines)) {
      issues.push({
        code: 'empty-section',
        section: name,
        message: `段落 ## ${name} 为空，需写实质内容`,
      });
    }
    if (name === 'Merge Danger') {
      for (const field of MERGE_DANGER_FIELDS) {
        if (!hasMergeDangerField(sectionLines, field.pattern)) {
          issues.push({
            code: 'missing-field',
            section: name,
            message: `## Merge Danger 缺少 ${field.label}（或其内容为空）`,
          });
        }
      }
    }
  }

  return { ok: issues.length === 0, issues, headings };
}

function usage() {
  return `用法: node scripts/check-pr-body.mjs [正文文件]

校验 PR 正文模板：## Summary、## Evidence、## Merge Danger 按顺序出现且每段非空；
## Merge Danger 内要写明 **Door:** 与 **Blast Radius:**。
不带正文文件时从 stdin 读取；--help 打印本帮助并退出 0。

退出码:
  0  符合模板
  1  缺少标题、顺序错误、段落为空或缺少 Merge Danger 字段
  2  用法错误或读取输入失败
`;
}

function main(argv) {
  if (argv[0] === '--help' || argv[0] === '-h') {
    process.stdout.write(usage());
    return 0;
  }

  let body;
  if (argv.length > 1) {
    process.stderr.write('错误：只接受一个正文文件参数。\n' + usage());
    return 2;
  }
  try {
    body = argv.length === 1 ? readFileSync(argv[0], 'utf8') : readFileSync(0, 'utf8');
  } catch (err) {
    process.stderr.write(`错误：读取 PR 正文失败：${err.message}\n`);
    return 2;
  }

  const result = checkPrBody(body);
  if (!result.ok) {
    for (const issue of result.issues) {
      process.stderr.write(`错误：${issue.message}\n`);
    }
    process.stderr.write(
      `PR 正文模板检查未通过（共 ${result.issues.length} 项）。模板：${TEMPLATE}。\n`
    );
    return 1;
  }

  process.stdout.write(`PR 正文模板检查通过：${TEMPLATE}。\n`);
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  process.exit(main(process.argv.slice(2)));
}
