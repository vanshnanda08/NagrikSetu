/**
 * Tells the other tabs of this browser who is signed in now. The cookie is
 * shared; the token in memory is not.
 *
 * A message also reaches the listener of the tab that sent it. That tab must
 * ignore it: right after signing in it may not know its own session yet, and
 * would sign itself out and open the sign-in window again.
 */
const CHANNEL = "ct-auth";
const TAB = `${Date.now()}-${Math.random()}`;
interface Message { userId: string | null; from: string }

export function announce(userId: string | null) {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({ userId, from: TAB } satisfies Message);
  channel.close();
}

/** Calls back when another tab signs in or out. Returns the way to stop. */
export function onOtherTab(changed: (userId: string | null) => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<Message>) => {
    if (event.data.from !== TAB) changed(event.data.userId);
  };
  return () => channel.close();
}
