// WHAT: a Knowledge answer and its results as a document (spec R1). They are not stored anywhere,
// so the page sends what it shows, and everything it sends is checked here.
import { z } from "zod";
import { readMarkdown } from "./readMarkdown.mjs";

const question = z.string().min(1).max(10_000);
const line = z.string().max(2000);
const SENT = z.strictObject({
  answer: z.strictObject({ question, text: z.string().min(1).max(1_000_000) }).nullable(),
  found: z
    .strictObject({
      question,
      results: z.array(z.strictObject({ title: line, section: line.optional(), url: line.optional(), score: z.number(), snippet: z.string().max(10_000) })).max(100),
    })
    .nullable(),
}).refine((sent) => sent.answer !== null || (sent.found?.results.length ?? 0) > 0);

const heading = (level, content) => ({ type: "heading", props: { level }, content });

function resultBlocks({ title, section, url, score, snippet }) {
  const name = [{ type: "text", text: title, styles: {} }];
  const lines = [section, snippet, `${Math.round(score * 100)}% match`];
  return [heading(3, url ? [{ type: "link", href: url, content: name }] : name), ...lines.filter(Boolean).map((content) => ({ type: "paragraph", content }))];
}

export async function knowledgeDocument(value) {
  const { success, data } = SENT.safeParse(value);
  if (!success) throw new Error("Invalid export request");
  const { answer } = data;
  const found = data.found?.results.length ? data.found : null;
  const title = answer?.question ?? found.question;
  const read = answer ? await readMarkdown(answer.text) : { blocks: [], warnings: [] };
  const results = found ? [heading(2, found.question === title ? "Results" : `Results for “${found.question}”`), ...found.results.flatMap(resultBlocks)] : [];
  return { title, content: JSON.stringify([...(answer ? [heading(2, "Answer"), ...read.blocks] : []), ...results]), warnings: read.warnings };
}
