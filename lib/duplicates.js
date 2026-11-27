// Chave normalizada de um link, para detectar o mesmo ticket escrito de formas diferentes.
//   Zendesk:  .../agent/tickets/5402, .../tickets/5402/, .../hc/pt-br/requests/5402?x=1  -> zd:<host>#5402
//   YouTrack: .../issue/PGM-842, .../issue/pgm-842/titulo-da-issue                      -> yt:<host>#PGM-842
//   Outros:   host + caminho, sem barra final, query ou âncora, em minúsculas
export function linkKey(raw) {
  if (typeof raw !== "string" || !raw.trim()) return "";
  let u;
  try { u = new URL(raw.trim()); } catch { return raw.trim().toLowerCase(); }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  let path = u.pathname;
  try { path = decodeURIComponent(path); } catch {}
  const zd = /\/(?:tickets|requests)\/(\d+)(?:\/|$)/i.exec(path);
  if (zd) return "zd:" + host + "#" + zd[1];
  const yt = /\/issues?\/([a-z][a-z0-9_]*-\d+)(?:\/|$)/i.exec(path);
  if (yt) return "yt:" + host + "#" + yt[1].toUpperCase();
  return host + path.replace(/\/+$/, "").toLowerCase();
}

// Procura outro atendimento com o mesmo link do Zendesk ou do YouTrack.
// Devolve { field: "link" | "youtrack", item } ou null.
export function findDuplicate(items, { link, youtrack }, excludeId) {
  const lk = linkKey(link);
  const yk = linkKey(youtrack);
  for (const it of items) {
    if (!it || it.id === excludeId) continue;
    if (lk && (linkKey(it.link) === lk || linkKey(it.youtrack) === lk)) return { field: "link", item: it };
    if (yk && (linkKey(it.youtrack) === yk || linkKey(it.link) === yk)) return { field: "youtrack", item: it };
  }
  return null;
}

export function duplicateMessage(dup) {
  const it = dup.item;
  const what = dup.field === "youtrack" ? "Este link do YouTrack" : "Este link do Zendesk";
  const status = it.status === "resolvido" ? "resolvido" : "em aberto";
  const team = it.team ? ", equipe " + it.team : "";
  const extra = it.status === "resolvido" ? " Se o problema voltou, reabra o atendimento existente." : "";
  return what + " já está cadastrado em outro atendimento (" + status + team + ")." + extra;
}
