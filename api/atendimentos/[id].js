import crypto from "node:crypto";
import { getOne, save, remove, listAll } from "../../lib/store.js";
import { findDuplicate, duplicateMessage } from "../../lib/duplicates.js";
import { listUsers } from "../../lib/auth.js";
import { deliver } from "../../lib/inbox.js";
import { parseFields, cleanText, LIMITS } from "../../lib/validate.js";
import { send, body, protectedRoute } from "../../lib/http.js";

// PATCH aceita:
//   { action: "edit", link?, youtrack?, desc?, team?, createdAt? }
//   { action: "resolve", note?, author? }
//   { action: "reopen" }
//   { action: "notify", message?, recipients: [usuários] }   avisa os usuários escolhidos
const newNotifId = () => crypto.randomUUID();

export default protectedRoute(async (req, res) => {
  const id = String(req.query.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return send(res, 400, { error: "Identificador inválido." });

  if (req.method === "DELETE") {
    await remove(id);
    return send(res, 200, { ok: true });
  }

  if (req.method === "PATCH") {
    const item = await getOne(id);
    if (!item) return send(res, 404, { error: "Atendimento não encontrado. Ele pode ter sido excluído." });
    const b = body(req);
    const now = Date.now();

    if (b.action === "edit") {
      const { value, error } = parseFields(b, { partial: true });
      if (error) return send(res, 400, { error });
      if (value.link !== undefined || value.youtrack !== undefined) {
        const dup = findDuplicate((await listAll()).items, { link: value.link, youtrack: value.youtrack }, item.id);
        if (dup) return send(res, 409, { error: duplicateMessage(dup), duplicateId: dup.item.id, field: dup.field });
      }
      Object.assign(item, value, { updatedAt: now });
    } else if (b.action === "resolve") {
      Object.assign(item, {
        status: "resolvido",
        resolvedAt: now,
        resolvedBy: req.user.name,
        resolvedByUser: req.user.username,
        note: cleanText(b.note, LIMITS.note),
        updatedAt: now,
      });
    } else if (b.action === "notify") {
      const wanted = new Set(Array.isArray(b.recipients) ? b.recipients.filter((x) => typeof x === "string") : []);
      const users = await listUsers();
      const recipients = users.filter((u) => wanted.has(u.username) && u.active !== false && u.username !== req.user.username);
      if (!recipients.length) return send(res, 400, { error: "Escolha pelo menos uma pessoa para receber a notificação." });
      const message = cleanText(b.message, LIMITS.notify);
      const notifId = newNotifId();
      await deliver(recipients.map((u) => u.username), {
        notifId, itemId: item.id, at: now, by: req.user.name, byUser: req.user.username, message,
        link: item.link, team: item.team || "", priority: item.priority || "",
      });
      const list = Array.isArray(item.notifications) ? item.notifications : [];
      list.push({ id: notifId, at: now, by: req.user.name, byUser: req.user.username, message, to: recipients.map((u) => u.name) });
      Object.assign(item, { notifications: list.slice(-20), lastNotifiedAt: now, updatedAt: now });
    } else if (b.action === "reopen") {
      Object.assign(item, { status: "aberto", resolvedAt: 0, resolvedBy: "", note: "", updatedAt: now });
    } else {
      return send(res, 400, { error: "Ação inválida." });
    }
    await save(item);
    return send(res, 200, item);
  }

  res.setHeader("Allow", "PATCH, DELETE");
  return send(res, 405, { error: "Método não permitido." });
});
