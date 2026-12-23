// Seed GLOBAL ZOOM GROUP into a running Paperclip instance.
// - Uses the Paperclip CLI via child_process (no API keys in this script).
// - Idempotent as far as possible: checks existing companies/agents by
//   name before creating, and skips anything that already exists.
// - Stops safely with a clear message if the server is not running.
// Run `npm run onboard` (or `npm start`) first, then `npm run seed`.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const execFileAsync = promisify(execFile);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const API_BASE = process.env.PAPERCLIP_API_BASE ?? "http://localhost:3100";

async function readJson(rel) {
  return JSON.parse(await readFile(path.join(root, rel), "utf8"));
}

async function serverIsUp() {
  try {
    const res = await fetch(`${API_BASE}/api/health`, {
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function cli(args) {
  const { stdout } = await execFileAsync("npx", ["paperclipai", ...args], {
    cwd: root,
    timeout: 120_000,
    env: { ...process.env, PAPERCLIP_NO_BROWSER: "1" },
  });
  return stdout.trim();
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function listCompanies() {
  const out = await cli(["company", "list", "--json"]).catch(() => "");
  const parsed = tryParseJson(out);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.companies)) return parsed.companies;
  return [];
}

async function main() {
  if (!(await serverIsUp())) {
    console.error(
      `خادم Paperclip لا يعمل على ${API_BASE}. شغّل أولاً: npm run onboard ثم أعد npm run seed. لم يتم إنشاء أي شيء.`,
    );
    process.exitCode = 1;
    return;
  }

  const company = await readJson("global-zoom/company.json");
  const { agents } = await readJson("global-zoom/agents.json");

  // 1) Company (skip if it already exists by name).
  const existing = await listCompanies();
  let companyId = existing.find((c) => c.name === company.name)?.id;
  if (companyId) {
    console.log(`الشركة موجودة مسبقاً: ${company.name} (${companyId}) — تخطي الإنشاء.`);
  } else {
    const out = await cli([
      "company", "create",
      "--payload-json", JSON.stringify({ name: company.name, description: company.description, budgetMonthlyCents: 20000 }),
      "--json",
    ]);
    companyId = tryParseJson(out)?.id ?? tryParseJson(out)?.company?.id;
    console.log(`أُنشئت الشركة: ${company.name}${companyId ? ` (${companyId})` : ""}`);
  }
  if (!companyId) {
    console.error("تعذر تحديد معرف الشركة من مخرجات CLI. أوقف الزرع دون إنشاء وكلاء.");
    process.exitCode = 1;
    return;
  }

  // 2) Company goal (best effort; skip quietly if unsupported).
  try {
    await cli([
      "goal", "create",
      "--company-id", companyId,
      "--title", company.goal.title,
      "--description", company.goal.description,
      "--json",
    ]);
    console.log(`أُنشئ الهدف: ${company.goal.title}`);
  } catch {
    console.log("تعذر إنشاء الهدف عبر CLI (قد يكون موجوداً أو غير مدعوم بهذه الصيغة) — متابعة.");
  }

  // 3) Agents, in file order so reportsTo managers exist first.
  const existingAgentsOut = await cli([
    "agent", "list", "--company-id", companyId, "--json",
  ]).catch(() => "");
  const parsedAgents = tryParseJson(existingAgentsOut);
  const existingAgents = Array.isArray(parsedAgents)
    ? parsedAgents
    : (parsedAgents?.agents ?? []);
  const byName = new Map(existingAgents.map((a) => [a.name, a]));

  for (const agent of agents) {
    if (byName.has(agent.name)) {
      console.log(`الوكيل موجود مسبقاً: ${agent.name} — تخطي.`);
      continue;
    }
    const manager = agent.reportsTo ? byName.get(agent.reportsTo) : null;
    const payload = {
      name: agent.name,
      role: agent.role,
      title: agent.title ?? agent.name,
      capabilities: agent.instructions,
      adapterType: agent.adapterType,
      adapterConfig: { cwd: root },
      budgetMonthlyCents: agent.budgetMonthlyCents,
      ...(manager?.id ? { reportsTo: manager.id } : {}),
    };
    const args = [
      "agent", "create",
      "--company-id", companyId,
      "--payload-json", JSON.stringify(payload),
      "--json",
    ];
    try {
      const out = await cli(args);
      const created = tryParseJson(out);
      const id = created?.id ?? created?.agent?.id;
      byName.set(agent.name, { name: agent.name, id });
      console.log(`أُنشئ الوكيل: ${agent.name} (${agent.role}، ${agent.adapterType})`);
    } catch (err) {
      console.error(`فشل إنشاء الوكيل ${agent.name}: ${err.message?.split("\n")[0] ?? err}`);
    }
  }

  console.log("اكتمل الزرع. تذكير: الوكلاء يحتاجون مفاتيح Gemini/Claude API عبر إدارة أسرار Paperclip ليعملوا فعلياً، ولا تُحفظ المفاتيح في Git أبداً.");
}

main().catch((err) => {
  console.error(`توقف الزرع بأمان: ${err.message ?? err}`);
  process.exitCode = 1;
});
