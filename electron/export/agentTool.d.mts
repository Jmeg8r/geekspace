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
  run(args: object, onEvent: (frame: AgentFrame) => void): Promise<{ text: string; isError: boolean }>;
}
export function createExportTool(deps: { service: ReturnType<typeof createExportService>; folder: () => string; now: () => Date }): AgentTool;
