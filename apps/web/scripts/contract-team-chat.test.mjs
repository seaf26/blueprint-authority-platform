import {
  mergeTeamChatMessages,
  parseRecordReference,
  parseTeamChat,
  TEAM_CHAT_LINK_KINDS,
  teamChatDayKey,
  teamChatRecordHref,
} from "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/chat/team-chat-records.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const CHAT = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/chat/", import.meta.url);
const read = (path, base = CHAT) => readFile(new URL(path, base), "utf8");
const P = "11111111-1111-4111-8111-111111111111";
const C = "22222222-2222-4222-8222-222222222222";
const R = "33333333-3333-4333-8333-333333333333";
const A = "44444444-4444-4444-8444-444444444444";

const apiMessage = (id, postedAt, extra = {}) => ({
  message_id: id,
  body: "Pour moved to Thursday",
  posted_at: postedAt,
  author: {
    account_id: A,
    label: "Site Manager",
    company_label: "Builder Co",
    side: "contractor",
    role_reference: "contractor-site-manager",
    current_member: true,
  },
  linked_record: null,
  ...extra,
});

test("record links open the same pages the notifications use", () => {
  assert.deepEqual([...TEAM_CHAT_LINK_KINDS], ["site-drawing", "site-inspection", "site-rfi", "payment-claim"]);
  assert.equal(
    teamChatRecordHref({ kind: "site-inspection", id: R, projectId: P, contractId: C }),
    `/dashboard/site/inspections/${R}?projectId=${P}&contractId=${C}`,
  );
  assert.equal(
    teamChatRecordHref({ kind: "site-rfi", id: R, projectId: P, contractId: C }),
    `/dashboard/site?projectId=${P}&contractId=${C}#site-rfi-${R}`,
  );
  assert.equal(
    teamChatRecordHref({ kind: "site-drawing", id: R, projectId: P, contractId: C }),
    `/dashboard/site?projectId=${P}&contractId=${C}#site-drawing-${R}`,
  );
  assert.equal(
    teamChatRecordHref({ kind: "payment-claim", id: R, projectId: P, contractId: C }),
    `/dashboard/projects/${P}/contracts/${C}/payments#ipc-claim-${R}`,
  );
  assert.equal(teamChatRecordHref({ kind: "site-ncr", id: R, projectId: P, contractId: C }), null);
});

test("a pasted record address names its kind; a bare ID needs the kind chosen", () => {
  const upper = R.toUpperCase();
  assert.deepEqual(
    parseRecordReference(`https://app.example.test/dashboard/site/inspections/${upper}?projectId=${P}`),
    { kind: "site-inspection", id: R },
  );
  assert.deepEqual(parseRecordReference(`/dashboard/projects/${P}/contracts/${C}/payments#ipc-claim-${R}`), {
    kind: "payment-claim",
    id: R,
  });
  assert.deepEqual(parseRecordReference(`/dashboard/site?projectId=${P}#site-rfi-${R}`), { kind: "site-rfi", id: R });
  assert.deepEqual(parseRecordReference(`  ${R}  `), { kind: null, id: R });
  assert.equal(parseRecordReference("SD-001 Rev 03"), null);
  assert.equal(parseRecordReference(""), null);
});

test("the channel read is used only when every part has the documented shape", () => {
  const good = {
    contract_id: C,
    project_id: P,
    contract_state: "Active",
    viewer: { account_id: A, can_post: true },
    members: [
      {
        account_id: A,
        label: "Site Manager",
        company_label: "Builder Co",
        side: "contractor",
        roles: ["contractor-site-manager"],
      },
    ],
    former_members: [],
    messages: [apiMessage(R, "2026-12-06T09:00:00.000001Z", { linked_record: { kind: "payment-claim", id: R } })],
    has_more: false,
    link_kinds: [...TEAM_CHAT_LINK_KINDS],
  };
  const chat = parseTeamChat(good);
  assert.equal(chat.messages[0].linkedRecord.kind, "payment-claim");
  assert.equal(chat.members[0].side, "contractor");
  assert.equal(
    parseTeamChat({
      ...good,
      messages: [apiMessage(R, "2026-12-06T09:00:00Z", { linked_record: { kind: "approval", id: R } })],
    }),
    null,
  );
  assert.equal(parseTeamChat({ ...good, members: [{ ...good.members[0], side: "platform" }] }), null);
  assert.equal(parseTeamChat({ ...good, viewer: { account_id: A } }), null);
});

test("new and older pages merge without duplicates, in posting order to the microsecond", () => {
  const parse = (items) =>
    parseTeamChat({
      contract_id: C,
      project_id: P,
      contract_state: "Active",
      viewer: { account_id: A, can_post: true },
      members: [],
      former_members: [],
      has_more: false,
      messages: items,
    }).messages;
  const ids = ["a", "b", "c"].map((letter) => `${letter.repeat(8)}-0000-4000-8000-000000000000`);
  const first = parse([
    apiMessage(ids[0], "2026-12-06T09:00:00.000002Z"),
    apiMessage(ids[1], "2026-12-06T09:00:00.000003Z"),
  ]);
  const next = parse([
    apiMessage(ids[1], "2026-12-06T09:00:00.000003Z"),
    apiMessage(ids[2], "2026-12-06T09:00:00.000001Z"),
  ]);
  assert.deepEqual(
    mergeTeamChatMessages(first, next).map((message) => message.id),
    [ids[2], ids[0], ids[1]],
  );
  assert.equal(
    teamChatDayKey("2026-12-06T22:30:00Z", "Africa/Cairo"),
    "2026-12-07",
    "days follow the project time zone",
  );
});

test("the page follows Stitch W-09 with real records only and no invented features", async () => {
  const [page, workspace] = await Promise.all([read("page.tsx"), read("team-chat-workspace.tsx")]);
  assert.match(
    page,
    /onboardingSessionRequest\(handle, "GET", `\/api\/v1\/contracts\/\$\{contractId\}\/team-chat\?seen=1`\)/,
  );
  assert.match(page, /copy\.noticeTitle[\s\S]*copy\.noticeBody/);
  assert.match(page, /chat\.contractId !== contractId \|\| chat\.projectId !== projectId/);
  for (const marker of [
    'role="log"',
    "copy.membersTitle",
    "copy.formerTitle",
    "copy.accessTitle",
    "copy.recordsTitle",
    "copy.keepingTitle",
    '"Idempotency-Key": draftKey.current.key',
    "copy.loadOlder",
  ]) {
    assert.ok(workspace.includes(marker), `${marker} is rendered`);
  }
  // Stitch shows an export button, several channels, online dots and unread counts; the app has none of them.
  assert.doesNotMatch(
    page + workspace,
    /Export Ledger|exportLedger|Audit Sync|isOnline|unreadCount|#mep-|#site-ir|dangerouslySetInnerHTML/,
  );
});

test("posting goes through the CSRF-checked BFF with one Idempotency-Key per message", async () => {
  const api = new URL("../src/app/api/contracts/[contractId]/team-chat/", import.meta.url);
  const [readRoute, postRoute, helpers] = await Promise.all([
    read("route.ts", api),
    read("messages/route.ts", api),
    readFile(new URL("../src/server/onboarding/route-helpers.ts", import.meta.url), "utf8"),
  ]);
  assert.match(readRoute, /sessionRead\(request, `\/api\/v1\/contracts\/\$\{contractId\}\/team-chat\$\{query\}`\)/);
  assert.match(
    postRoute,
    /sessionCommand\([\s\S]*`\/api\/v1\/contracts\/\$\{contractId\}\/team-chat\/messages`[\s\S]*\{ "Idempotency-Key": key \}/,
  );
  assert.match(
    helpers,
    /if \(!requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)\)[\s\S]*onboardingSessionRequest\(handle, method, path, body, headers\)/,
  );
});

test("the API keeps chat readable only to people who can open the contract and outside the subscription check", async () => {
  const [routes, service] = await Promise.all([
    readFile(new URL("../../api/routes/api.php", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Contracts/Services/ContractTeamChat.php", import.meta.url), "utf8"),
  ]);
  const chatRoutes = routes
    .split(/(?=Route::(?:get|post|put|patch|delete)\()/)
    .filter((statement) => statement.startsWith("Route::") && statement.includes("ContractTeamChatController"));
  assert.equal(chatRoutes.length, 4, "read, post, and the typing indicator (read and set; 16 Dec 2026)");
  // Owner decision 2026-12-06: chat stays open when a subscription lapses, and the Subscription page says so.
  for (const statement of chatRoutes) assert.doesNotMatch(statement, /RequireCompanyMutationEntitlement/);
  const copy = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  assert.ok(copy.includes("Each contract's team chat, which changes no contract record."));
  assert.ok(copy.includes("محادثة الفريق في كل عقد، فهي لا تغيّر أي سجل في العقد."));
  assert.match(service, /'contract\.read',[\s\S]*AppointmentRequirement::None : AppointmentRequirement::Execution/);
  assert.doesNotMatch(service, /->update\(|->delete\(/, "messages are never edited or removed");
});

test("Team chat has its own project menu line and appears only once a contract is open", async () => {
  // Owner pick 9 Dec 2026: Team chat belongs to one contract. Owner request 16 Dec 2026: its own line, not in Records.
  const route = await readFile(new URL("../src/navigation/sidebar/project-route.ts", import.meta.url), "utf8");
  assert.match(
    route,
    /if \(!contractId \|\| hideTeamChat \|\| !companyTypes\.some\(\(type\) => BUSINESS\.includes\(type\)\)\) return null;/,
  );
  assert.match(route, /return \{ id: "team-chat", title: dashboardMessages\[locale\]\.nav\.teamChat, url \};/);
  assert.doesNotMatch(route, /\[\{ id: "team-chat"/, "no longer one of the Records pages");
  assert.match(
    route,
    /\/contracts\\\/\[\^\/\]\+\\\/chat\(\\\/\|\$\)\/\.test\(pathname\)\) return \{\};/,
    "the chat page marks no stage",
  );
  const menu = await readFile(
    new URL("../src/app/(main)/dashboard/_components/sidebar/project-route-nav.tsx", import.meta.url),
    "utf8",
  );
  assert.match(menu, /teamChatPageFor\(locale, \{[\s\S]*hideTeamChat: canReadTeamChat === false,/);
  assert.match(menu, /data-testid="nav-team-chat"/);
  assert.match(
    menu,
    /stage\.id === "records" \? \{ \.\.\.stage, pages: \[\.\.\.stage\.pages, teamChat\] \}/,
    "still found by search",
  );
  const nav = await readFile(new URL("../src/navigation/sidebar/sidebar-items.ts", import.meta.url), "utf8");
  assert.doesNotMatch(nav, /id: "team-chat"/, "never listed outside a project");

  const copy = await readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");
  for (const text of [
    'noticeTitle: "Chat never decides anything."',
    'noticeTitle: "المحادثة لا تقرر أي شيء."',
    'teamChat: "Team chat"',
  ]) {
    assert.ok(copy.includes(text), text);
  }
});

test("the menu shows the person's unread Team chat count, and only the open chat clears it", async () => {
  // Owner request 16 Dec 2026: an unread count next to Team chat.
  const sidebar = "../src/app/(main)/dashboard/_components/sidebar/";
  const hook = await readFile(new URL(`${sidebar}use-team-chat-access.ts`, import.meta.url), "utf8");
  assert.match(
    hook,
    /fetch\(`\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/team-chat`, \{ cache: "no-store" \}\)/,
  );
  assert.doesNotMatch(hook, /seen=1/, "the menu check never marks anything read");
  assert.match(hook, /body\?\.data\?\.viewer\?\.unread_count/);
  assert.match(hook, /window\.setInterval\(load, POLL_MS\)/);
  assert.match(hook, /unread: onChatPage \? 0 :/, "no badge while the chat is open");

  const menu = await readFile(new URL(`${sidebar}project-route-nav.tsx`, import.meta.url), "utf8");
  assert.match(
    menu,
    /useTeamChatAccess\(context\.contractId, \/\\\/contracts\\\/\[\^\/\]\+\\\/chat\(\\\/\|\$\)\/\.test\(pathname\)\)/,
  );
  assert.match(menu, /teamChatState\.unread > 0 \?/);
  assert.match(menu, /teamChatState\.unread > 99 \? "99\+" : teamChatState\.unread/);

  const chat = new URL(
    "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/chat/",
    import.meta.url,
  );
  const [page, workspace] = await Promise.all([
    readFile(new URL("page.tsx", chat), "utf8"),
    readFile(new URL("team-chat-workspace.tsx", chat), "utf8"),
  ]);
  assert.match(page, /`\/api\/v1\/contracts\/\$\{contractId\}\/team-chat\?seen=1`/);
  assert.match(workspace, /const query = before \? `\?before=\$\{encodeURIComponent\(before\)\}` : "\?seen=1";/);

  const route = await readFile(
    new URL("../src/app/api/contracts/[contractId]/team-chat/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(route, /\(seen !== null && seen !== "1"\)/);
  assert.match(route, /else if \(seen\) query = "\?seen=1";/);
});

test("the bell names how many chat messages are new and keeps only a whole, non-negative count", async () => {
  // Owner request 16 Dec 2026: the unread chat count on the bell too.
  const { bellTitle, parseBellFeed } = await import("../src/lib/notifications/bell-copy.ts");
  const base = {
    id: "0a000000-0000-4000-8000-000000000001",
    kind: "team-chat-message",
    code: "team-chat-new",
    projectId: "1c9ada8a-f4f2-41ac-8493-3906c6f88e1c",
    projectLabel: "Nile Tower",
    targetPath:
      "/dashboard/projects/1c9ada8a-f4f2-41ac-8493-3906c6f88e1c/contracts/4d26dc2b-5b2f-45b7-b41f-f6f7f385ed89/chat",
    readAt: null,
    occurredAt: "2026-12-16T18:00:00Z",
  };
  assert.equal(bellTitle({ ...base, unreadMessages: 1 }, "en"), "New message in the team chat.");
  assert.equal(bellTitle({ ...base, unreadMessages: 3 }, "en"), "3 new messages in the team chat.");
  assert.equal(bellTitle({ ...base, unreadMessages: 3 }, "ar"), "3 رسائل جديدة في دردشة الفريق.");
  assert.equal(bellTitle({ ...base, unreadMessages: 250 }, "en"), "99+ new messages in the team chat.");
  assert.equal(bellTitle(base, "en"), "New message in the team chat.", "older answers without a count still read well");

  const feed = parseBellFeed({
    status: "ready",
    unreadCount: 4,
    items: [
      { ...base, unreadMessages: 4 },
      { ...base, id: "0a000000-0000-4000-8000-000000000002", unreadMessages: -2 },
      { ...base, id: "0a000000-0000-4000-8000-000000000003", unreadMessages: "4" },
    ],
  });
  assert.equal(feed?.unreadCount, 4);
  assert.deepEqual(
    feed?.items.map((item) => item.unreadMessages),
    [4, undefined, undefined],
  );
});

test("a new chat message from someone else chimes once; page load, own messages and repeats stay quiet", async () => {
  // Owner request 16 Dec 2026: play a sound when a new chat message arrives.
  const { chimeForMessage, newChatArrivals } = await import("../src/lib/notifications/chat-chime.ts");
  const chat = "/dashboard/projects/p/contracts/c/chat";
  const item = (id, extra = {}) => ({
    kind: "team-chat-message",
    id,
    targetPath: chat,
    readAt: null,
    unreadMessages: 1,
    ...extra,
  });

  const first = newChatArrivals(null, [item("m1")]);
  assert.deepEqual(first.arrived, [], "what is already there when the page opens never chimes");
  assert.deepEqual(newChatArrivals(first.latest, [item("m1")]).arrived, [], "the same message twice is not new");
  assert.deepEqual(newChatArrivals(first.latest, [item("m2")]).arrived, [{ path: chat, messageId: "m2" }]);
  assert.deepEqual(
    newChatArrivals(first.latest, [item("m2", { readAt: "2026-12-16T18:00:00Z", unreadMessages: 0 })]).arrived,
    [],
    "a message already seen (for example in the open chat) does not chime",
  );
  assert.deepEqual(newChatArrivals(first.latest, [{ ...item("n1"), kind: "notice" }]).arrived, [], "only chats chime");

  assert.equal(chimeForMessage("chime-test-1"), true);
  assert.equal(chimeForMessage("chime-test-1"), false, "the bell and an open chat never chime twice for one message");

  const workspace = await read("team-chat-workspace.tsx");
  assert.match(workspace, /message\.author\.accountId !== latest\.viewer\.accountId/, "your own messages never chime");
  assert.match(workspace, /chimeForMessage\(newestFromOthers\.id\)/);
  assert.match(workspace, /<ChatSoundToggle locale=\{locale\} showLabel \/>/, "the chat page has the sound switch");

  const header = new URL("../src/app/(main)/dashboard/_components/header/", import.meta.url);
  const bell = await read("notifications-bell.tsx", header);
  assert.match(bell, /newChatArrivals\(chatSeen\.current, feed\.items\)/);
  assert.match(bell, /<ChatSoundToggle locale=\{locale\} \/>/, "the bell has the sound switch");
  const toggle = await read("chat-sound-toggle.tsx", header);
  assert.match(toggle, /aria-pressed=\{enabled\}/);
  assert.match(toggle, /ar: \{/, "the switch speaks Arabic too");
  const chime = await readFile(new URL("../src/lib/notifications/chat-chime.ts", import.meta.url), "utf8");
  assert.doesNotMatch(chime, /\bbody\b|new Audio\(["'`]/, "no message text and no sound file");
});

test("the chat shows who is typing by name, and only typing true or false ever leaves the page", async () => {
  // Owner request 16 Dec 2026: a typing indicator in the team chat.
  const { parseTeamChatTyping, teamChatTypingLine } = await import(
    "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/chat/team-chat-records.mjs"
  );
  const person = (n, label) => ({
    account_id: `3${n}000000-0000-4000-8000-000000000000`,
    label,
    company_label: "Sanabel",
    side: "owner",
  });
  const people = parseTeamChatTyping({
    typing: [person(1, "Nour Hegazy"), person(2, "Ahmed Lotfy"), { account_id: "x", label: 3 }],
  });
  assert.equal(people.length, 2, "a malformed person is dropped");
  assert.equal(parseTeamChatTyping({}), null);
  assert.equal(teamChatTypingLine([], "en"), "");
  assert.equal(teamChatTypingLine(people.slice(0, 1), "en"), "Nour Hegazy is typing…");
  assert.equal(teamChatTypingLine(people, "en"), "Nour Hegazy and Ahmed Lotfy are typing…");
  assert.equal(teamChatTypingLine(people, "ar"), "Nour Hegazy وAhmed Lotfy يكتبان الآن…");
  assert.equal(teamChatTypingLine([...people, people[0]], "en"), "3 people are typing…");

  const workspace = await read("team-chat-workspace.tsx");
  assert.match(workspace, /body: JSON\.stringify\(\{ typing \}\)/, "only true or false is sent, never the draft");
  assert.match(workspace, /onBlur=\{stopTyping\}/);
  assert.match(workspace, /aria-live="polite"[\s\S]{0,200}data-testid="team-chat-typing"/);
  const route = await readFile(
    new URL("../src/app/api/contracts/[contractId]/team-chat/typing/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(route, /typing: \{ check: \(value\) => typeof value === "boolean" \}/);
});
