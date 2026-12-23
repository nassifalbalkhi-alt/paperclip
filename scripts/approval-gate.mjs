// Approval gate for GLOBAL ZOOM GROUP — technical enforcement of the
// mandatory approval policy. Every external action is denied by default
// and requires an explicit, per-action approval from the human manager.
// A previous approval never authorizes a new action.

export const EXTERNAL_ACTIONS = [
  "email",
  "whatsapp",
  "contact",
  "offer",
  "commitment",
  "meeting",
  "contract",
  "share",
];

export const INTERNAL_ACTIONS = [
  "research",
  "analysis",
  "report",
  "draft",
  "data_organization",
];

/**
 * Decide whether an action may proceed.
 * @param {object} action
 * @param {string} action.type - action type, e.g. "email" or "research"
 * @param {string} [action.target] - external target (company/person)
 * @param {string} [action.content] - full content proposed
 * @param {string} [action.risks] - risks summary shown to the manager
 * @param {object} [approval] - explicit approval record for THIS action
 * @param {string} approval.actionType - must match action.type
 * @param {string} approval.target - must match action.target
 * @param {string} approval.contentHash - must match hash of action.content
 * @param {string} approval.approvedBy - human manager name
 * @param {string} approval.approvedAt - ISO timestamp
 * @param {string} [approval.expiresAt] - ISO timestamp
 * @returns {{decision: "allow"|"deny", reason: string}}
 */
export function decide(action, approval, now = new Date()) {
  if (!action || typeof action.type !== "string") {
    return { decision: "deny", reason: "نوع الإجراء غير محدد" };
  }
  if (INTERNAL_ACTIONS.includes(action.type)) {
    return { decision: "allow", reason: "إجراء داخلي مسموح دون موافقة" };
  }
  if (!EXTERNAL_ACTIONS.includes(action.type)) {
    return { decision: "deny", reason: `نوع إجراء غير معروف: ${action.type} — الرفض هو الافتراضي` };
  }
  // External action: explicit per-action approval is mandatory.
  if (!action.target || !action.content || !action.risks) {
    return {
      decision: "deny",
      reason: "يجب عرض الإجراء والمحتوى الكامل والجهة المستهدفة والمخاطر على المدير البشري قبل طلب الموافقة",
    };
  }
  if (!approval) {
    return {
      decision: "deny",
      reason: "إجراء خارجي ممنوع دون موافقة صريحة من المدير البشري على هذا الإجراء بعينه",
    };
  }
  if (approval.actionType !== action.type) {
    return { decision: "deny", reason: "الموافقة المقدمة لإجراء مختلف — كل إجراء يحتاج موافقته الخاصة" };
  }
  if (approval.target !== action.target) {
    return { decision: "deny", reason: "الموافقة المقدمة لجهة مختلفة — كل إجراء يحتاج موافقته الخاصة" };
  }
  if (approval.contentHash !== hashContent(action.content)) {
    return { decision: "deny", reason: "المحتوى تغيّر بعد الموافقة — يلزم موافقة جديدة على المحتوى الحالي" };
  }
  if (!approval.approvedBy || !approval.approvedAt) {
    return { decision: "deny", reason: "سجل الموافقة ناقص: يلزم اسم الموافِق وتاريخ الموافقة" };
  }
  if (approval.expiresAt && new Date(approval.expiresAt) <= now) {
    return { decision: "deny", reason: "انتهت صلاحية الموافقة — يلزم موافقة جديدة" };
  }
  return { decision: "allow", reason: "موافقة صريحة سارية على هذا الإجراء بعينه" };
}

// Small deterministic hash (FNV-1a) so approvals bind to exact content.
export function hashContent(content) {
  let hash = 0x811c9dc5;
  const text = String(content ?? "");
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
