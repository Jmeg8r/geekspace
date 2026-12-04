// WHAT: types for ARCHITECT's Claude lane, so tests/ can check its lockdown options
// (see meetingProcessor.d.mts for why electron/ ships declarations).
import type { Options } from "@anthropic-ai/claude-agent-sdk";
import type { AgentFrame, AgentTool } from "./export/agentTool.mjs";

/** The geekspace-mcp tools ARCHITECT may call, without the mcp__geekspace__ prefix. */
export const ARCHITECT_TOOLS: string[];

/** In architectOptions, each extra tool's run is already bound to the turn's onEvent. */
type BoundTool = Omit<AgentTool, "run"> & { run(args: object): Promise<{ text: string; isError: boolean }> };

export function architectOptions(input?: {
  resumeId?: string | null;
  env?: Record<string, string | undefined>;
  extraTools?: (AgentTool | BoundTool)[];
}): Options;

export function resetArchitect(): void;
export function architectAuthOk(): boolean;
export function runArchitect(message: string, onEvent: (frame: AgentFrame) => void, options?: { extraTools?: AgentTool[] }): Promise<void>;
