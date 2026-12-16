/**
 * A short, quiet chime for a new team chat message from someone else (owner request 16 Dec 2026). Made by the browser
 * (Web Audio), so there is no sound file. Each person can switch it off; the choice is kept on this device.
 * Browsers only allow sound after the person has clicked or typed on the page; before that the chime is silently skipped.
 * Message text is never read here: only ids and counts.
 */

const STORAGE_KEY = "ba-chat-sound";
const CHANGE_EVENT = "ba-chat-sound-change";
/** Two chimes closer together than this play once (the bell and an open chat may notice the same message). */
const MIN_GAP_MS = 4_000;

let context: AudioContext | null = null;
let lastPlayed = 0;
let primed = false;
/** Messages already chimed for, so the bell and an open chat never chime twice for the same one. */
const chimed = new Set<string>();

function audioContext(): AudioContext | null {
  const Audio =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return null;
  context ??= new Audio();
  if (context.state === "suspended") void context.resume().catch(() => undefined);
  return context;
}

/** Gets sound ready on the person's first click or key press, as browsers require. Safe to call many times. */
export function primeChatChime(): void {
  if (primed) return;
  primed = true;
  const unlock = () => {
    try {
      audioContext();
    } catch {
      // No sound on this browser.
    }
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

/**
 * Chimes for a new message unless it was chimed for already. Returns whether it is new to this page.
 * `messageId` is the newest new message from someone else.
 */
export function chimeForMessage(messageId: string): boolean {
  if (chimed.has(messageId)) return false;
  chimed.add(messageId);
  playChatChime();
  return true;
}

export function chatSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setChatSoundEnabled(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, "off");
  } catch {
    // Private browsing without storage: the choice lasts for this page only.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Calls back when the switch changes in this tab or another tab. */
export function onChatSoundChange(callback: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) callback();
  };
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

/** Plays two soft rising notes (about a third of a second). `preview` plays even when switched off or just played. */
export function playChatChime(preview = false): void {
  if (!preview && !chatSoundEnabled()) return;
  const now = Date.now();
  if (!preview && now - lastPlayed < MIN_GAP_MS) return;
  try {
    const sound = audioContext();
    if (!sound) return;
    lastPlayed = now;
    const start = sound.currentTime + 0.02;
    for (const [offset, frequency] of [
      [0, 880],
      [0.14, 1318.5],
    ] as const) {
      const tone = sound.createOscillator();
      const volume = sound.createGain();
      tone.type = "sine";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, start + offset);
      volume.gain.exponentialRampToValueAtTime(0.12, start + offset + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.22);
      tone.connect(volume).connect(sound.destination);
      tone.start(start + offset);
      tone.stop(start + offset + 0.24);
    }
  } catch {
    // No sound is better than a broken page.
  }
}

/**
 * The chat items in a bell feed that are newer than last time: an unread chat whose newest message changed.
 * `previous` is null on the first load, which never chimes.
 */
export function newChatArrivals(
  previous: ReadonlyMap<string, string> | null,
  items: readonly { kind: string; id: string; targetPath: string; readAt: string | null; unreadMessages?: number }[],
): { latest: Map<string, string>; arrived: { path: string; messageId: string }[] } {
  const latest = new Map<string, string>();
  const arrived: { path: string; messageId: string }[] = [];
  for (const item of items) {
    if (item.kind !== "team-chat-message") continue;
    latest.set(item.targetPath, item.id);
    const unseen = item.readAt === null && (item.unreadMessages ?? 1) > 0;
    if (previous && unseen && previous.get(item.targetPath) !== item.id) {
      arrived.push({ path: item.targetPath, messageId: item.id });
    }
  }
  return { latest, arrived };
}
