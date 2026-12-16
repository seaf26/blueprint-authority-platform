// Contract team chat helpers shared by the page, the browser workspace and the BFF route.

/** Formal records a chat message may point at. The API checks that the record belongs to the same contract. */
export const TEAM_CHAT_LINK_KINDS = Object.freeze(["site-drawing", "site-inspection", "site-rfi", "payment-claim"]);

const UUID_BODY = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_BODY}$`, "i");
const SIDES = new Set(["owner", "contractor", "consultant"]);

/** Where each record opens. These are the same addresses the notifications use, so each page applies its own access rules. */
export function teamChatRecordHref({ kind, id, projectId, contractId }) {
  const project = encodeURIComponent(projectId);
  const contract = encodeURIComponent(contractId);
  const record = encodeURIComponent(id);
  switch (kind) {
    case "site-inspection":
      return `/dashboard/site/inspections/${record}?projectId=${project}&contractId=${contract}`;
    case "site-rfi":
      return `/dashboard/site?projectId=${project}&contractId=${contract}#site-rfi-${record}`;
    case "site-drawing":
      return `/dashboard/site?projectId=${project}&contractId=${contract}#site-drawing-${record}`;
    case "payment-claim":
      return `/dashboard/projects/${project}/contracts/${contract}/payments#ipc-claim-${record}`;
    default:
      return null;
  }
}

/**
 * Reads a pasted record address or a bare record ID. The kind is recognised from the address when it is one of the
 * record pages above; for a bare ID the person picks the kind.
 */
export function parseRecordReference(text) {
  const value = String(text ?? "").trim();
  if (value === "") return null;
  const patterns = [
    ["site-inspection", new RegExp(`/dashboard/site/inspections/(${UUID_BODY})`, "i")],
    ["site-rfi", new RegExp(`#site-rfi-(${UUID_BODY})$`, "i")],
    ["site-drawing", new RegExp(`#site-drawing-(${UUID_BODY})$`, "i")],
    ["payment-claim", new RegExp(`#ipc-claim-(${UUID_BODY})$`, "i")],
  ];
  for (const [kind, pattern] of patterns) {
    const match = pattern.exec(value);
    if (match) return { kind, id: match[1].toLowerCase() };
  }
  return UUID.test(value) ? { kind: null, id: value.toLowerCase() } : null;
}

function person(value) {
  if (!value || typeof value !== "object") return null;
  const { account_id: accountId, label, company_label: companyLabel, side } = value;
  if (
    typeof accountId !== "string" ||
    !UUID.test(accountId) ||
    typeof label !== "string" ||
    typeof companyLabel !== "string" ||
    !SIDES.has(side)
  ) {
    return null;
  }
  return { accountId, label, companyLabel, side };
}

function linkedRecord(value) {
  if (value === null) return null;
  if (
    !value ||
    typeof value !== "object" ||
    !TEAM_CHAT_LINK_KINDS.includes(value.kind) ||
    typeof value.id !== "string" ||
    !UUID.test(value.id)
  ) {
    return undefined;
  }
  return { kind: value.kind, id: value.id };
}

/** Checks one message from the API; returns null when it does not have the documented shape. */
export function parseTeamChatMessage(value) {
  if (!value || typeof value !== "object") return null;
  const author = person(value.author);
  const record = linkedRecord(value.linked_record);
  if (
    typeof value.message_id !== "string" ||
    !UUID.test(value.message_id) ||
    typeof value.body !== "string" ||
    typeof value.posted_at !== "string" ||
    !Number.isFinite(Date.parse(value.posted_at)) ||
    author === null ||
    record === undefined ||
    typeof value.author.role_reference !== "string" ||
    typeof value.author.current_member !== "boolean"
  ) {
    return null;
  }
  return {
    id: value.message_id,
    body: value.body,
    postedAt: value.posted_at,
    author: { ...author, roleReference: value.author.role_reference, currentMember: value.author.current_member },
    linkedRecord: record,
  };
}

/** Checks the whole channel read; returns null when anything is missing, so the page never shows a half-understood answer. */
export function parseTeamChat(value) {
  if (
    !value ||
    typeof value !== "object" ||
    !value.viewer ||
    !Array.isArray(value.members) ||
    !Array.isArray(value.former_members) ||
    !Array.isArray(value.messages)
  ) {
    return null;
  }
  const members = value.members.map((item) => {
    const base = person(item);
    return base && Array.isArray(item.roles) && item.roles.every((role) => typeof role === "string")
      ? { ...base, roles: item.roles }
      : null;
  });
  const formerMembers = value.former_members.map(person);
  const messages = value.messages.map(parseTeamChatMessage);
  if (
    typeof value.contract_id !== "string" ||
    typeof value.project_id !== "string" ||
    typeof value.contract_state !== "string" ||
    typeof value.viewer.account_id !== "string" ||
    typeof value.viewer.can_post !== "boolean" ||
    typeof value.has_more !== "boolean" ||
    members.includes(null) ||
    formerMembers.includes(null) ||
    messages.includes(null)
  ) {
    return null;
  }
  return {
    contractId: value.contract_id,
    projectId: value.project_id,
    contractState: value.contract_state,
    viewer: { accountId: value.viewer.account_id, canPost: value.viewer.can_post },
    members,
    formerMembers,
    messages,
    hasMore: value.has_more,
  };
}

/** Adds newly loaded messages to the ones on screen: no duplicates, oldest first. */
export function mergeTeamChatMessages(current, incoming) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  // The API sends UTC times with microseconds in one fixed format, so text order is time order (Date would drop microseconds).
  const order = (a, b) => {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  };
  return [...byId.values()].sort((a, b) => order(a.postedAt, b.postedAt) || order(a.id, b.id));
}

/** The calendar day of a message in the project's time zone, for the day dividers. */
export function teamChatDayKey(postedAt, timeZone) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(postedAt),
  );
}

/** Who else is typing, from /team-chat/typing; anything malformed is dropped (owner request 16 Dec 2026). */
export function parseTeamChatTyping(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.typing)) return null;
  return value.typing.slice(0, 50).map(person).filter(Boolean);
}

const TYPING_COPY = {
  en: { one: "{a} is typing…", two: "{a} and {b} are typing…", many: "{count} people are typing…" },
  ar: { one: "{a} يكتب الآن…", two: "{a} و{b} يكتبان الآن…", many: "{count} أشخاص يكتبون الآن…" },
};

/** The line under the messages: one or two names, or how many people. Empty when nobody is typing. */
export function teamChatTypingLine(people, locale) {
  const copy = TYPING_COPY[locale === "ar" ? "ar" : "en"];
  if (people.length === 0) return "";
  if (people.length === 1) return copy.one.replace("{a}", people[0].label);
  if (people.length === 2) return copy.two.replace("{a}", people[0].label).replace("{b}", people[1].label);
  return copy.many.replace("{count}", new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US").format(people.length));
}
