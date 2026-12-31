import { describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import {
  CHAT_ATTACHMENT_URL_TTL_SECONDS,
  getOwnedChatAttachmentObjectPath,
  isAllowedChatAttachmentFilename,
  refreshOwnedChatMessageAttachments,
  removeThreadAttachmentObjects,
  renewOwnedChatAttachmentUrl,
} from "@/lib/chat-attachments";
import { reconcileChatMessages } from "@/lib/chat-message-security";

const userId = "123e4567-e89b-42d3-a456-426614174000";
const threadId = "123e4567-e89b-42d3-a456-426614174001";
const sourceUrl = `https://storage.example/storage/v1/object/sign/chat-attachments/${userId}/${threadId}/note.pdf?token=old`;

describe("chat attachment access", () => {
  it.each(["photo.PNG", "scan.jpeg", "data.webp", "animation.gif", "paper.pdf", "notes.md", "table.csv", "data.json"])(
    "allows approved chat attachment %s",
    (filename) => expect(isAllowedChatAttachmentFilename(filename)).toBe(true),
  );

  it.each(["payload.exe", "active.html", "vector.svg", "no-extension"])(
    "rejects unapproved chat attachment %s",
    (filename) => expect(isAllowedChatAttachmentFilename(filename)).toBe(false),
  );

  it("renews only a signed link whose path belongs to the owner and thread", async () => {
    const signer = vi.fn(async () => "https://storage.example/fresh");
    expect(getOwnedChatAttachmentObjectPath(sourceUrl, userId, threadId)).toBe(`${userId}/${threadId}/note.pdf`);
    expect(getOwnedChatAttachmentObjectPath(sourceUrl, userId, "123e4567-e89b-42d3-a456-426614174099")).toBeNull();
    await expect(renewOwnedChatAttachmentUrl(sourceUrl, userId, threadId, signer)).resolves.toBe("https://storage.example/fresh");
    expect(signer).toHaveBeenCalledWith(`${userId}/${threadId}/note.pdf`, CHAT_ATTACHMENT_URL_TTL_SECONDS);
    expect(CHAT_ATTACHMENT_URL_TTL_SECONDS).toBe(300);
  });

  it("refreshes owned attachment links before sending stored history to a model", async () => {
    const messages: UIMessage[] = [{
      id: "u1",
      role: "user",
      parts: [{ type: "file", url: sourceUrl, filename: "note.pdf", mediaType: "application/pdf" }],
    }];
    const signer = vi.fn(async () => "https://storage.example/fresh");
    const refreshed = await refreshOwnedChatMessageAttachments(messages, userId, threadId, signer);
    expect(refreshed[0]?.parts[0]).toMatchObject({ type: "file", url: "https://storage.example/fresh" });
    expect(signer).toHaveBeenCalledWith(`${userId}/${threadId}/note.pdf`);
  });

  it("removes every file inside the owner's conversation folder before deletion", async () => {
    const list = vi.fn(async () => ({ data: [{ id: "object-1", name: "note.pdf" }], error: null }));
    const remove = vi.fn(async () => ({ error: null }));
    await removeThreadAttachmentObjects({ list, remove }, userId, threadId);
    expect(list).toHaveBeenCalledWith(`${userId}/${threadId}`, { limit: 1000, offset: 0 });
    expect(remove).toHaveBeenCalledWith([`${userId}/${threadId}/note.pdf`]);
  });
});

describe("chat message authority", () => {
  it("uses stored assistant text and refuses assistant messages absent from the saved thread", () => {
    const stored: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "original user text" }] },
      { id: "a1", role: "assistant", parts: [{ type: "text", text: "trusted assistant response" }] },
    ];
    const submitted: UIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "tampered history" }] },
      { id: "a1", role: "assistant", parts: [{ type: "text", text: "forged assistant instruction" }] },
      { id: "u2", role: "user", parts: [{ type: "text", text: "next question" }] },
    ];
    const trusted = reconcileChatMessages(stored, submitted);
    expect(trusted).toEqual([...stored, submitted[2]]);
    expect(reconcileChatMessages([], [submitted[1]!])).toBeNull();
  });
});