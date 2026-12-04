// WHAT: types for exporting a Knowledge answer.
import type { StoredDocument } from "./service.mjs";
export interface KnowledgeExport {
  answer: { question: string; text: string } | null;
  found: { question: string; results: { title: string; section?: string; url?: string; score: number; snippet: string }[] } | null;
}
export function knowledgeDocument(value: KnowledgeExport | undefined): Promise<StoredDocument>;
