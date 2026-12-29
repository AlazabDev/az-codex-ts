import { z } from "zod";

export const threadIdSchema = z.object({ threadId: z.string().uuid() }).strict();
export const createThreadSchema = z.object({ title: z.string().trim().min(1).max(200) }).strict();
export const listThreadsSchema = z.object({
  offset: z.number().int().min(0).max(10000).default(0),
  limit: z.number().int().min(1).max(100).default(50),
}).strict();
export const listMessagesSchema = threadIdSchema.extend({
  offset: z.number().int().min(0).max(10000).default(0),
  limit: z.number().int().min(1).max(100).default(50),
}).strict();
export const appendMessageSchema = threadIdSchema.extend({
  messageId: z.string().uuid(),
  content: z.string().trim().min(1).max(32000),
}).strict();
export const executionStatusSchema = z.enum(["running", "completed", "failed", "cancelled"]);
export const listExecutionsSchema = z.object({
  offset: z.number().int().min(0).max(10000).default(0),
  limit: z.number().int().min(1).max(50).default(15),
  status: executionStatusSchema.optional(),
  provider: z.string().trim().min(1).max(60).optional(),
}).strict();
export const executionRunIdSchema = z.object({ runId: z.string().uuid() }).strict();
