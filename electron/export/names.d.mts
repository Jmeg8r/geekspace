// WHAT: types for export file names, so tests/ can import them.
export type ExportFormat = "docx" | "pdf" | "md" | "html" | "txt";
export const EXPORT_FORMATS: ExportFormat[];
export function exportFileName(title: string, format: ExportFormat): string;
export function agentFileName(title: string, format: ExportFormat, when: Date, n: number): string;
export function originalFileName(name: string): string;
