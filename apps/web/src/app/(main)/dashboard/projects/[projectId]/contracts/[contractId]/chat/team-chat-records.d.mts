export type TeamChatLinkKind = "site-drawing" | "site-inspection" | "site-rfi" | "payment-claim";
export type TeamChatSide = "owner" | "contractor" | "consultant";

export type TeamChatPerson = { accountId: string; label: string; companyLabel: string; side: TeamChatSide };
export type TeamChatMember = TeamChatPerson & { roles: string[] };
export type TeamChatLinkedRecord = { kind: TeamChatLinkKind; id: string };
export type TeamChatMessage = {
  id: string;
  body: string;
  postedAt: string;
  author: TeamChatPerson & { roleReference: string; currentMember: boolean };
  linkedRecord: TeamChatLinkedRecord | null;
};
export type TeamChat = {
  contractId: string;
  projectId: string;
  contractState: string;
  viewer: { accountId: string; canPost: boolean };
  members: TeamChatMember[];
  formerMembers: TeamChatPerson[];
  messages: TeamChatMessage[];
  hasMore: boolean;
};

export const TEAM_CHAT_LINK_KINDS: readonly TeamChatLinkKind[];
export function teamChatRecordHref(input: {
  kind: TeamChatLinkKind;
  id: string;
  projectId: string;
  contractId: string;
}): string | null;
export function parseRecordReference(text: unknown): { kind: TeamChatLinkKind | null; id: string } | null;
export function parseTeamChatMessage(value: unknown): TeamChatMessage | null;
export function parseTeamChat(value: unknown): TeamChat | null;
export function mergeTeamChatMessages(current: TeamChatMessage[], incoming: TeamChatMessage[]): TeamChatMessage[];
export function teamChatDayKey(postedAt: string, timeZone: string): string;
export function parseTeamChatTyping(value: unknown): TeamChatPerson[] | null;
export function teamChatTypingLine(people: TeamChatPerson[], locale: "en" | "ar"): string;
