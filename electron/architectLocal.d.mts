// WHAT: types for ARCHITECT's local lane, so tests/ can check how it lists and runs tools.
import type { AgentFrame, AgentTool } from "./export/agentTool.mjs";

interface McpToolDefinition { name: string; description?: string; inputSchema?: object }
type OllamaTool = { type: "function"; function: { name: string; description: string; parameters: object } };
interface McpCaller { callTool(call: { name: string; arguments: object }): Promise<{ content?: { type: string; text?: string }[]; isError?: boolean }> }

export function localToolDefinitions(mcpTools: McpToolDefinition[], extraTools: AgentTool[]): OllamaTool[];
export function runLocalTool(name: string, args: object, deps: { mcp: McpCaller; extraTools: AgentTool[]; onEvent: (frame: AgentFrame) => void }): Promise<string>;
export function resetLocalArchitect(): void;
export function localArchitectStatus(): Promise<{ available: true; model: string } | { available: false; error: string }>;
export function runArchitectLocal(message: string, onEvent: (frame: AgentFrame) => void, options?: { extraTools?: AgentTool[] }): Promise<void>;
