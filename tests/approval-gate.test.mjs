import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, hashContent, EXTERNAL_ACTIONS } from "../scripts/approval-gate.mjs";

const emailAction = {
  type: "email",
  target: "supplier@example.com",
  content: "استفسار أولي غير ملزم عن منتج",
  risks: "منخفضة: استفسار فقط دون التزام",
};

function approvalFor(action, overrides = {}) {
  return {
    actionType: action.type,
    target: action.target,
    contentHash: hashContent(action.content),
    approvedBy: "مجد الدين البلخي",
    approvedAt: new Date().toISOString(),
    ...overrides,
  };
}

test("يمنع إرسال بريد دون موافقة", () => {
  assert.equal(decide(emailAction).decision, "deny");
});

test("يمنع كل الإجراءات الخارجية دون موافقة", () => {
  for (const type of EXTERNAL_ACTIONS) {
    const action = { type, target: "جهة خارجية", content: "محتوى", risks: "مخاطر" };
    assert.equal(decide(action).decision, "deny", type);
  }
});

test("يسمح بالإجراءات الداخلية دون موافقة", () => {
  for (const type of ["research", "analysis", "report", "draft", "data_organization"]) {
    assert.equal(decide({ type }).decision, "allow", type);
  }
});

test("يسمح بإجراء خارجي بموافقة صريحة مطابقة", () => {
  assert.equal(decide(emailAction, approvalFor(emailAction)).decision, "allow");
});

test("موافقة سابقة لا تصلح لإجراء جديد مختلف المحتوى", () => {
  const approval = approvalFor(emailAction);
  const newAction = { ...emailAction, content: "محتوى مختلف تماماً" };
  assert.equal(decide(newAction, approval).decision, "deny");
});

test("موافقة لجهة لا تصلح لجهة أخرى", () => {
  const approval = approvalFor(emailAction);
  const other = { ...emailAction, target: "other@example.com" };
  assert.equal(decide(other, approval).decision, "deny");
});

test("موافقة لإجراء لا تصلح لإجراء آخر", () => {
  const approval = approvalFor(emailAction);
  const whatsapp = { ...emailAction, type: "whatsapp" };
  assert.equal(decide(whatsapp, approval).decision, "deny");
});

test("يرفض الموافقة المنتهية الصلاحية", () => {
  const approval = approvalFor(emailAction, {
    expiresAt: new Date(Date.now() - 1000).toISOString(),
  });
  assert.equal(decide(emailAction, approval).decision, "deny");
});

test("يرفض إجراء خارجياً بلا عرض المحتوى والمخاطر", () => {
  const bare = { type: "offer", target: "شركة" };
  assert.equal(decide(bare, approvalFor({ ...bare, content: "" })).decision, "deny");
});

test("يرفض نوع إجراء غير معروف افتراضياً", () => {
  assert.equal(decide({ type: "teleport" }).decision, "deny");
});
