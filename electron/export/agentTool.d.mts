// WHAT: types for ARCHITECT's export tool.
import type { ZodString, ZodOptional } from "zod";
import type { createExportService } from "./service.mjs";
export const EXPORT_TOOL_NAME: "export_document";
export type AgentFrame = { type: "export"; exportId: string; fileName: string } | { type: "token" | "tool" | "error"; text: string };
export interface AgentTool {
  name: string;
  description: string;
  fields: { [field: string]: ZodString | ZodOptional<ZodString> } | {};
  parameters: object;
  limitedTo(kinds: ("page" | "row" | "meeting" | "doc")[]): AgentTool;
  run(args: object, onEvent: (frame: AgentFrame) => void): Promise<{ text: string; isError: boolean }>;
}
/** What a lane needs from a tool. */
export type LaneTool = Omit<AgentTool, "limitedTo">;
export function createExportTool(deps: {
  service: ReturnType<typeof createExportService>;
  folder: () => string;
  now: () => Date;
  settle: (source: { kind: string; id: string }) => Promise<string | null>;
}): AgentTool;
