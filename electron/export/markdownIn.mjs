// WHAT: reads Markdown text into the same blocks the editor saves (spec R2, R4).
// WHY the limits: some text takes the parser time that grows with the square of its length, and a
// small table can grow to millions of cells. This runs in Electron main, so either would stop the app.
import { Lexer, Tokenizer, getDefaults } from "marked";

const MAX_CHARS = 1_000_000;
const MAX_BLOCKS = 10_000;
const MAX_CELLS = 10_000;
const MAX_INLINE = 20_000;
const MAX_MS = 5_000;
const LONG = "A very long stretch of text was exported without its formatting.";
const TOO_LONG = "This text is too long to convert. Save the original instead.";
const BIG_TABLE = "This file has too large a table to convert. Save the original instead.";
const TOO_SLOW = "This file took too long to read. Save the original instead.";
const TOO_DEEP = "This file is nested too deeply to export. Save the original instead.";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" };
const MAX_CODE_POINT = 0x10ffff;

function decode(text) {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,6}));/gi, (whole, decimal, hex, name) => {
    if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : whole;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= MAX_CODE_POINT ? String.fromCodePoint(code).toWellFormed() : whole;
  });
}

function createLexer(now) {
  const deadline = now() + MAX_MS;
  let cells = 0;
  let nested = 0;
  // Short rows are padded to the header's width, so cells are counted before they are made.
  const tokenizer = new (class extends Tokenizer {
    table(source) {
      const found = this.rules.block.table.exec(source);
      if (found) {
        const columns = found[1].trim().replace(/^\||\|$/g, "").split("|").length;
        const rows = 1 + (found[3] ?? "").split("\n").filter(Boolean).length;
        cells += columns * rows;
        if (cells > MAX_CELLS) throw new Error(BIG_TABLE);
      }
      return super.table(source);
    }
  })();
  return new (class extends Lexer {
    // Called once for each list item and quote, and once for the whole text.
    blockTokens(source, tokens, last) {
      nested += 1;
      if (nested > MAX_BLOCKS) throw new Error(TOO_LONG);
      return super.blockTokens(source, tokens, last);
    }

    inlineTokens(source, tokens = []) {
      if (now() > deadline) throw new Error(TOO_SLOW);
      if (source.length <= MAX_INLINE) return super.inlineTokens(source, tokens);
      tokens.push({ type: "long", raw: source, text: source });
      return tokens;
    }
  })({ ...getDefaults(), tokenizer });
}

const plain = (text, styles = {}) => ({ type: "text", text, styles });
const isBreak = (token) => /^<br\s*\/?>$/i.test(token.raw.trim());

function inline(tokens, styles, warn) {
  const inside = (token, extra) => inline(token.tokens, { ...styles, ...extra }, warn);
  return tokens.flatMap((token) => {
    switch (token.type) {
      case "strong": return inside(token, { bold: true });
      case "em": return inside(token, { italic: true });
      case "del": return inside(token, { strike: true });
      case "codespan": return [plain(token.text, { ...styles, code: true })];
      case "br": return [plain("\n", styles)];
      case "escape": return [plain(token.text, styles)];
      case "html": return [plain(isBreak(token) ? "\n" : token.raw, styles)];
      case "checkbox": return [];
      case "link": return [{ type: "link", href: decode(token.href), content: inside(token, {}) }];
      case "image": return [{ type: "link", href: decode(token.href), content: [plain(decode(token.text) || token.href, styles)] }];
      case "text": return token.tokens ? inside(token, {}) : [plain(decode(token.text), styles)];
      case "long": warn(LONG); return [plain(token.text, styles)];
      default: return [plain(token.raw, styles)];
    }
  });
}

/** Markdown as blocks. `now` is passed in by tests. */
export function markdownBlocks(source, { now = () => performance.now() } = {}) {
  if (source.length > MAX_CHARS) throw new Error(TOO_LONG);
  let warning;
  const warn = (text) => { warning = text; };
  const words = (token) => inline(token.tokens ?? [plain(token.text ?? token.raw)], {}, warn);

  const wrap = (type, tokens, props) => {
    const rest = tokens.filter((t) => t.type !== "space" && t.type !== "checkbox");
    const leads = rest[0]?.type === "paragraph" || rest[0]?.type === "text";
    const children = blocks(leads ? rest.slice(1) : rest);
    return { type, ...(props && { props }), content: leads ? words(rest[0]) : [], ...(children.length > 0 && { children }) };
  };

  function list(token) {
    return token.items.map((item, i) => {
      if (item.task) return wrap("checkListItem", item.tokens, { checked: item.checked === true });
      if (!token.ordered) return wrap("bulletListItem", item.tokens);
      return wrap("numberedListItem", item.tokens, i === 0 ? { start: Number(token.start) } : {});
    });
  }

  function block(token) {
    switch (token.type) {
      case "space":
      case "def": return [];
      case "heading": return [{ type: "heading", props: { level: token.depth }, content: words(token) }];
      case "hr": return [{ type: "divider" }];
      case "code": return [{ type: "codeBlock", props: { language: token.lang ?? "" }, content: token.text }];
      case "blockquote": return [wrap("quote", token.tokens)];
      case "list": return list(token);
      case "table": {
        const row = (cells) => ({ cells: cells.map((cell) => words(cell)) });
        return [{ type: "table", content: { type: "tableContent", headerRows: 1, rows: [row(token.header), ...token.rows.map(row)] } }];
      }
      case "paragraph": {
        const only = token.tokens.length === 1 ? token.tokens[0] : undefined;
        if (only?.type === "image") return [{ type: "image", props: { url: decode(only.href), name: decode(only.text) } }];
        return [{ type: "paragraph", content: words(token) }];
      }
      case "html": return token.raw.trim() ? [{ type: "paragraph", content: token.raw.trim() }] : [];
      default: return [{ type: "paragraph", content: words(token) }];
    }
  }
  const blocks = (tokens) => tokens.flatMap(block);

  try {
    const out = blocks(createLexer(now).lex(source));
    return { blocks: out, warnings: warning ? [warning] : [] };
  } catch (err) {
    if (err instanceof RangeError) throw new Error(TOO_DEEP, { cause: err });
    throw err;
  }
}
