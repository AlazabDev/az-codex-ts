import type { UIMessage } from "ai";

/** Use stored conversation history as authority; accept only new user turns from the browser. */
export function reconcileChatMessages(
  storedMessages: UIMessage[],
  submittedMessages: UIMessage[],
): UIMessage[] | null {
  const storedById = new Map(storedMessages.map((message) => [message.id, message]));
  const newUserMessages: UIMessage[] = [];
  const seenNewIds = new Set<string>();

  for (const submitted of submittedMessages) {
    const stored = storedById.get(submitted.id);
    if (stored) {
      if (stored.role !== submitted.role) return null;
      continue;
    }
    if (submitted.role !== "user" || seenNewIds.has(submitted.id)) return null;
    seenNewIds.add(submitted.id);
    newUserMessages.push(submitted);
  }

  return [...storedMessages, ...newUserMessages];
}