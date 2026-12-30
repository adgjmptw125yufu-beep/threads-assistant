import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * プロンプトは prompts/ フォルダのテキストで管理する（仕様 第8章）。
 * {{name}} を変数で置き換える。値がオブジェクトなら JSON にする。
 */
const cache = new Map<string, string>();

export async function loadPrompt(name: string): Promise<string> {
  if (process.env.NODE_ENV === "production" && cache.has(name)) return cache.get(name)!;
  const file = path.join(process.cwd(), "prompts", `${name}.md`);
  const text = await readFile(file, "utf8");
  cache.set(name, text);
  return text;
}

export function renderTemplate(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => {
    const value = key.split(".").reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined), vars);
    if (value === undefined || value === null || value === "") return "なし";
    if (Array.isArray(value)) return value.length ? value.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join("\n") : "なし";
    if (typeof value === "object") return JSON.stringify(value, null, 2);
    return String(value);
  });
}

export async function renderPrompt(name: string, vars: Record<string, unknown>): Promise<string> {
  const template = await loadPrompt(name);
  // 自然な文章のルールは、投稿を書くプロンプトすべてで同じものを使う
  const shared = template.includes("{{natural_rules}}") ? { natural_rules: (await loadPrompt("natural-writing")).trim() } : {};
  return renderTemplate(template, { ...vars, ...shared });
}
