import type { AssistantMessage, ImageContent, Message, TextContent, ToolResultMessage, UserMessage } from "@earendil-works/pi-ai";

type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
type Spoken = Exclude<Message, { role: "system" }>;

const text = (value: string): Block => ({ type: "text", text: value });

export const spoken = (messages: readonly Message[]) =>
  messages.filter((message): message is Spoken => message.role !== "system");

export function keyOf(message: Spoken) {
  if (message.role === "toolResult") return `result:${message.toolCallId}`;
  if (message.role === "assistant") return `bob:${message.responseId ?? message.timestamp}`;
  return `learner:${message.timestamp}`;
}

function blocksOf(content: string | (TextContent | ImageContent)[]): Block[] {
  if (typeof content === "string") return content ? [text(content)] : [];
  return content.flatMap((block) => {
    if (block.type === "image") {
      return [{ type: "image" as const, source: { type: "base64" as const, media_type: block.mimeType, data: block.data } }];
    }
    return block.text ? [text(block.text)] : [];
  });
}

function retell(message: Spoken): Block[] {
  if (message.role === "user") return [text("[Learner]"), ...blocksOf(message.content)];
  if (message.role === "toolResult") {
    return [text(`[Result of ${message.toolName}${message.isError ? ", which failed" : ""}]`), ...blocksOf(message.content)];
  }
  const said = (message as AssistantMessage).content.flatMap((block) => {
    if (block.type === "text") return block.text ? [block.text] : [];
    if (block.type === "toolCall") return [`(used ${block.name} with ${JSON.stringify(block.arguments)})`];
    return [];
  });
  return said.length ? [text(`[You]\n${said.join("\n\n")}`)] : [];
}

function merge(blocks: Block[]) {
  const merged: Block[] = [];
  for (const block of blocks) {
    const last = merged.at(-1);
    if (block.type === "text" && last?.type === "text") last.text += `\n\n${block.text}`;
    else merged.push({ ...block });
  }
  return merged;
}

export function opening(messages: Spoken[]) {
  let split = messages.length;
  while (split > 0 && messages[split - 1].role === "user") split--;
  const fresh = (messages.slice(split) as UserMessage[]).flatMap((message) => blocksOf(message.content));
  if (!split) return merge(fresh);
  return merge([
    text("<conversation_so_far>\nThis is the conversation you have been having with the learner, with the tools you used."),
    ...messages.slice(0, split).flatMap(retell),
    text("</conversation_so_far>"),
    ...(fresh.length ? [text("The learner now says:"), ...fresh] : [text("Carry on from exactly where you stopped, without repeating yourself.")]),
  ]);
}

export const newWords = (messages: UserMessage[]) => merge(messages.flatMap((message) => blocksOf(message.content)));

export function answerWith(result: ToolResultMessage) {
  const content = result.content.length ? result.content : [{ type: "text" as const, text: "(no output)" }];
  return { content, isError: result.isError };
}
