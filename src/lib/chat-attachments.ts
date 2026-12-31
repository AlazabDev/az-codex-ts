import type { UIMessage } from "ai";

export const CHAT_ATTACHMENT_BUCKET = "chat-attachments";
export const CHAT_ATTACHMENT_URL_TTL_SECONDS = 5 * 60;

const ALLOWED_CHAT_ATTACHMENT_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".pdf", ".txt", ".md", ".csv", ".json",
]);
const STORAGE_LIST_PAGE_SIZE = 1000;
const STORAGE_REMOVE_BATCH_SIZE = 100;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isAllowedChatAttachmentFilename(filename: string): boolean {
  const extension = /\.([a-z0-9]+)$/i.exec(filename)?.[1];
  return extension ? ALLOWED_CHAT_ATTACHMENT_EXTENSIONS.has(`.${extension.toLowerCase()}`) : false;
}

export function getOwnedChatAttachmentObjectPath(
  url: string,
  userId: string,
  threadId: string,
): string | null {
  if (!UUID_PATTERN.test(userId) || !UUID_PATTERN.test(threadId)) return null;
  try {
    const parsed = new URL(url);
    const marker = `/storage/v1/object/sign/${CHAT_ATTACHMENT_BUCKET}/`;
    if (!parsed.pathname.startsWith(marker)) return null;
    const objectPath = decodeURIComponent(parsed.pathname.slice(marker.length));
    const segments = objectPath.split("/");
    if (
      !objectPath.startsWith(`${userId}/${threadId}/`) ||
      segments.some((segment) => !segment || segment === "." || segment === "..")
    ) return null;
    return objectPath;
  } catch {
    return null;
  }
}

export async function renewOwnedChatAttachmentUrl(
  currentUrl: string,
  userId: string,
  threadId: string,
  createSignedUrl: (path: string, expiresIn: number) => Promise<string | null>,
): Promise<string | null> {
  const path = getOwnedChatAttachmentObjectPath(currentUrl, userId, threadId);
  if (!path) return null;
  return createSignedUrl(path, CHAT_ATTACHMENT_URL_TTL_SECONDS);
}

export async function refreshOwnedChatMessageAttachments(
  messages: UIMessage[],
  userId: string,
  threadId: string,
  createSignedUrl: (path: string) => Promise<string | null>,
): Promise<UIMessage[]> {
  return Promise.all(messages.map(async (message) => {
    const parts = await Promise.all(message.parts.map(async (part) => {
      if (part.type !== "file") return part;
      const path = getOwnedChatAttachmentObjectPath(part.url, userId, threadId);
      if (!path) return part;
      const url = await createSignedUrl(path);
      if (!url) throw new Error("Could not renew an owned chat attachment link");
      return { ...part, url };
    }));
    return { ...message, parts };
  }));
}

type StorageEntry = { name: string; id: string | null };
export type ChatAttachmentStorage = {
  list: (path: string, options: { limit: number; offset: number }) => Promise<{
    data: StorageEntry[] | null;
    error: { message: string } | null;
  }>;
  remove: (paths: string[]) => Promise<{ error: { message: string } | null }>;
};

export async function removeThreadAttachmentObjects(
  storage: ChatAttachmentStorage,
  userId: string,
  threadId: string,
): Promise<void> {
  if (!UUID_PATTERN.test(userId) || !UUID_PATTERN.test(threadId)) {
    throw new Error("Invalid chat attachment owner or thread");
  }
  const root = `${userId}/${threadId}`;

  const collectFolder = async (folder: string): Promise<string[]> => {
    const paths: string[] = [];
    let offset = 0;
    while (true) {
      const { data, error } = await storage.list(folder, {
        limit: STORAGE_LIST_PAGE_SIZE,
        offset,
      });
      if (error) throw new Error("Could not list chat attachment objects");
      const page = data ?? [];
      for (const item of page) {
        if (!item.name || item.name.includes("/") || item.name === "." || item.name === "..") continue;
        const itemPath = `${folder}/${item.name}`;
        if (item.id === null) paths.push(...await collectFolder(itemPath));
        else paths.push(itemPath);
      }
      if (page.length < STORAGE_LIST_PAGE_SIZE) break;
      offset += page.length;
    }
    return paths;
  };

  const paths = await collectFolder(root);
  for (let start = 0; start < paths.length; start += STORAGE_REMOVE_BATCH_SIZE) {
    const { error } = await storage.remove(paths.slice(start, start + STORAGE_REMOVE_BATCH_SIZE));
    if (error) throw new Error("Could not remove chat attachment objects");
  }
}