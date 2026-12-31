import { languages, digits } from "./languages";
import { z } from "zod";
export const language = z.enum(languages);
export type Language = z.infer<typeof language>;
const id = z.uuid(),
  email = z.email().max(254).toLowerCase(),
  text = z.string().trim().min(1).max(100);
const edits = z.record(
  z
    .string()
    .refine((k) => languages.some((l) => [1, 2, 3].some((n) => k === l + n))),
  z.string().max(30000),
);
const version = { id, revision: z.number().int().positive() };
export const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("session") }),
  z.object({
    action: z.literal("login"),
    email,
    language: language.default("English"),
  }),
  z.object({ action: z.literal("google") }),
  z.object({ action: z.literal("logout") }),
  z.object({ action: z.literal("enroll") }),
  z.object({
    action: z.literal("verify"),
    id,
    code: z
      .string()
      .transform(digits)
      .pipe(z.string().regex(/^\d{6}$/)),
  }),
  z.object({ action: z.literal("language"), language }),
  z.object({
    action: z.literal("create"),
    title: text,
    client_name: text,
    client_email: email,
    client_language: language,
    request: z
      .string()
      .max(8000)
      .refine((s) => !!s.trim()),
    edits,
  }),
  z.object({ action: z.literal("save"), ...version, edits }),
  z.object({ action: z.literal("close"), ...version }),
  z.object({ action: z.literal("delete"), ...version }),
  z.object({ action: z.literal("invite"), id, email }),
  z.object({ action: z.literal("accept"), id }),
  z.object({ action: z.literal("remove"), id }),
  z.object({
    action: z.literal("comment"),
    id,
    body: z.string().trim().min(1).max(1500),
  }),
  z.object({
    action: z.literal("tick"),
    id,
    category: z.number().int().min(0).max(14),
    checked: z.boolean(),
  }),
]);
export type Command = z.infer<typeof command>;
export type Member = {
  id: string;
  email: string;
  member_id: string | null;
  expires_at: string;
};
export type Project = Omit<Extract<Command, { action: "create" }>, "action"> & {
  id: string;
  owner_id: string;
  status: "Draft" | "Closed";
  stage?: import("./flow").Stage;
  open_topics?: number[] | null;
  accepted_replies?: {
    category: number;
    text: string;
    person: string;
    at: string;
    question: string;
    round: number;
    option: string;
    source: "client" | "pasted";
  }[];
  revision: number;
  updated_at: string;
  project_members: Member[];
  comments: { id: string; body: string; author: string; created_at: string }[];
  checks: { category: number }[];
};
export type Session = {
  email?: string;
  user?: string;
  language?: Language;
  projects?: Project[];
  pending?: Member[];
  google?: boolean;
  factor?: string;
  secured?: boolean;
  disabled?: boolean;
  secret?: string;
  redirect?: string;
  created?: string;
};
