// WHAT: types for a meeting's header and blocks.
import type { SavedBlock } from "./markdownIn.mjs";
interface MeetingFacts { startedAt: number; durationSec?: number; modelUsed?: string }
export function meetingHeader(facts: MeetingFacts, timeZone?: string): string[];
export function withoutRecordedLine(content: string | undefined, line: string): string | undefined;
export function meetingBlocks(meeting: { summary?: string; keyPoints?: string[]; decisions?: string[]; actionItems?: string[]; transcript?: string }): SavedBlock[];
