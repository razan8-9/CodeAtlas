/**
 * parser.js — lightweight static extraction for JS/TS/C# source files.
 *
 * This is intentionally a dependency-free, regex-based parser. It does not
 * build a full AST; it extracts the facts CodeAtlas needs (imports/usings,
 * type declarations, functions, size) and is honest about that scope.
 */

const LANGUAGE_BY_EXTENSION = {
  js: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  jsx: "JavaScript",
  ts: "TypeScript",
  tsx: "TypeScript",
  cs: "C#",
};

const KEYWORDS = new Set([
  "if", "for", "while", "switch", "catch", "return", "new", "typeof",
  "else", "do", "using", "lock", "foreach", "sizeof", "nameof",
]);

export function detectLanguage(path) {
  const ext = String(path).split(".").pop()?.toLowerCase();
  return LANGUAGE_BY_EXTENSION[ext] ?? "Other";
}

export function normalizePath(path) {
  return String(path).replace(/\\/g, "/").replace(/^\.\//, "");
}

/** Blank out comments and string literals, preserving line numbers. */
function stripCommentsAndStrings(source) {
  let out = "";
  let i = 0;
  let state = "code"; // code | line-comment | block-comment | string
  let quote = "";
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1] ?? "";
    if (state === "code") {
      if (ch === "/" && next === "/") { state = "line-comment"; out += "  "; i += 2; }
      else if (ch === "/" && next === "*") { state = "block-comment"; out += "  "; i += 2; }
      else if (ch === '"' || ch === "'" || ch === "`") { state = "string"; quote = ch; out += " "; i += 1; }
      else { out += ch; i += 1; }
    } else if (state === "line-comment") {
      if (ch === "\n") { state = "code"; out += "\n"; } else { out += " "; }
      i += 1;
    } else if (state === "block-comment") {
      if (ch === "*" && next === "/") { state = "code"; out += "  "; i += 2; }
      else { out += ch === "\n" ? "\n" : " "; i += 1; }
    } else { // string
      if (ch === "\\") { out += "  "; i += 2; }
      else if (ch === quote) { state = "code"; out += " "; i += 1; }
      else { out += ch === "\n" ? "\n" : " "; i += 1; }
    }
  }
  return out;
}

function lineOf(source, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (source[i] === "\n") line += 1;
  return line;
}

function extractImports(source, language) {
  const imports = [];
  const seen = new Set();
  const add = (raw, specifier, index, kind) => {
    const key = `${kind}:${specifier}`;
    if (seen.has(key)) return;
    seen.add(key);
    imports.push({ raw: raw.trim(), source: specifier, line: lineOf(source, index), kind });
  };

  if (language === "C#") {
    // using System.Text;  /  using static System.Math;  /  using IO = System.IO;
    const re = /^[ \t]*using[ \t]+(?:static[ \t]+)?(?:[A-Za-z_]\w*[ \t]*=[ \t]*)?([A-Za-z_][\w.]*)\s*;/gm;
    for (const m of source.matchAll(re)) add(m[0], m[1], m.index, "using");
    return imports;
  }

  const patterns = [
    { kind: "import", re: /\bimport\s+(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g },
    { kind: "re-export", re: /\bexport\s+[^'";]*?\sfrom\s*['"]([^'"]+)['"]/g },
    { kind: "require", re: /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g },
    { kind: "dynamic-import", re: /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g },
  ];
  for (const { kind, re } of patterns) {
    for (const m of source.matchAll(re)) add(m[0], m[1], m.index, kind);
  }
  return imports.sort((a, b) => a.line - b.line);
}

function extractTypes(clean, language) {
  const types = [];
  const kinds = language === "C#"
    ? ["class", "interface", "struct", "enum", "record"]
    : ["class", "interface", "enum"];
  const re = new RegExp(
    `\\b(${kinds.join("|")})\\s+([A-Za-z_$][\\w$]*)`, "g",
  );
  for (const m of clean.matchAll(re)) {
    types.push({ kind: m[1], name: m[2], line: lineOf(clean, m.index) });
  }
  if (language === "TypeScript") {
    for (const m of clean.matchAll(/\btype\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*=/g)) {
      types.push({ kind: "type", name: m[1], line: lineOf(clean, m.index) });
    }
  }
  return types.sort((a, b) => a.line - b.line);
}

function extractFunctions(clean, language) {
  const found = new Map(); // `${name}@${line}` -> entry
  const add = (name, index, kind) => {
    if (!name || KEYWORDS.has(name)) return;
    const line = lineOf(clean, index);
    const key = `${name}@${line}`;
    if (!found.has(key)) found.set(key, { name, line, kind });
  };

  // function foo(...) / async function foo(...)
  for (const m of clean.matchAll(/\b(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g)) {
    add(m[1], m.index, "function");
  }
  // const foo = (...) => / const foo = async (...) => / const foo = function
  for (const m of clean.matchAll(
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g,
  )) add(m[1], m.index, "arrow");
  for (const m of clean.matchAll(
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\b/g,
  )) add(m[1], m.index, "function");

  if (language === "C#") {
    // public async Task<int> LoadAsync(string id) {  /  private void Save();
    const re = /^[ \t]*(?:public|private|protected|internal)\s+(?:static\s+|async\s+|virtual\s+|override\s+|abstract\s+|sealed\s+|partial\s+)*[\w<>\[\],.?]+\s+([A-Za-z_]\w*)\s*\([^;{]*\)\s*(?:\{|;|=>)/gm;
    for (const m of clean.matchAll(re)) add(m[1], m.index, "method");
    // Constructors: public PlayerController(...) {
    const ctor = /^[ \t]*(?:public|private|protected|internal)\s+([A-Z][\w]*)\s*\([^;{]*\)\s*(?::[^{]+)?\{/gm;
    for (const m of clean.matchAll(ctor)) add(m[1], m.index, "constructor");
  } else {
    // Class/object methods:  async load(id) {   render() {
    const re = /^[ \t]*(?:async\s+|static\s+|get\s+|set\s+)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm;
    for (const m of clean.matchAll(re)) add(m[1], m.index, "method");
  }
  return [...found.values()].sort((a, b) => a.line - b.line);
}

function extractNamespaces(clean, language) {
  if (language !== "C#") return [];
  const names = [];
  for (const m of clean.matchAll(/\bnamespace\s+([A-Za-z_][\w.]*)/g)) names.push(m[1]);
  return names;
}

/**
 * Parse one file.
 * @param {{path: string, content: string}} file
 * @returns parsed file record used by graph.js / analysis.js
 */
export function parseFile(file) {
  const path = normalizePath(file.path);
  const content = String(file.content ?? "");
  const language = detectLanguage(path);
  const lines = content.length === 0 ? [] : content.split("\n");
  const clean = stripCommentsAndStrings(content);
  const codeLines = clean.split("\n").filter((l) => l.trim().length > 0).length;

  return {
    id: path,
    path,
    name: path.split("/").pop(),
    language,
    content,
    lines: lines.length,
    codeLines,
    blankLines: lines.length - codeLines,
    imports: extractImports(content, language),
    types: extractTypes(clean, language),
    functions: extractFunctions(clean, language),
    namespaces: extractNamespaces(clean, language),
  };
}

export function parseFiles(files) {
  return files.map(parseFile);
}
