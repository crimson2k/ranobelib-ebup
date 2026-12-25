import { type HTMLElement, type Node, NodeType, parse } from "node-html-parser";
import type { Attachment } from "./api";

export type Block =
  | { type: "p" | "h"; html: string }
  | { type: "sep" }
  | { type: "img"; src: string; file?: string };

type PmNode = {
  type: string;
  text?: string;
  content?: PmNode[];
  marks?: { type: string }[];
  attrs?: { src?: string; images?: { image: string | number }[] };
};

const BLOCK_TAGS = new Set([
  "p",
  "div",
  "blockquote",
  "center",
  "li",
  "ul",
  "ol",
  "section",
  "article",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);

const INLINE_TAGS: Record<string, string> = {
  b: "b",
  strong: "b",
  i: "i",
  em: "i",
  u: "u",
  s: "s",
  strike: "s",
  del: "s",
  sup: "sup",
  sub: "sub",
};

const MARKS: Record<string, string> = {
  bold: "b",
  italic: "i",
  underline: "u",
  strike: "s",
  superscript: "sup",
  subscript: "sub",
};

export function escapeXml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const plain = (html: string) => html.replace(/<[^>]+>/g, "");

function createBuilder() {
  const blocks: Block[] = [];
  const open: string[] = [];
  let current = "";

  return {
    blocks,
    text(value: string) {
      const text = value.replace(/\s+/g, " ");
      current += escapeXml(plain(current) ? text : text.trimStart());
    },
    openTag(tag: string) {
      open.push(tag);
      current += `<${tag}>`;
    },
    closeTag() {
      current += `</${open.pop()}>`;
    },
    push(block: Block) {
      blocks.push(block);
    },
    flush(type: "p" | "h" = "p") {
      const closing = open.toReversed().map((t) => `</${t}>`);
      const html = (current + closing.join("")).trim();
      const text = plain(html)
        .replace(/[\s ]+/g, " ")
        .trim();
      current = open.map((t) => `<${t}>`).join("");
      if (!text) return;
      if (/^[*\-—–_~•·=#\s]+$/.test(text)) blocks.push({ type: "sep" });
      else blocks.push({ type, html: html.replace(/^[\s ]+/, "") });
    },
  };
}

type Builder = ReturnType<typeof createBuilder>;

function walkHtml(node: Node, b: Builder) {
  if (node.nodeType === NodeType.TEXT_NODE) {
    b.text(node.text);
    return;
  }
  if (node.nodeType !== NodeType.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName?.toLowerCase() ?? "";

  if (tag === "img") {
    b.flush();
    const src = el.getAttribute("src");
    if (src) b.push({ type: "img", src });
  } else if (tag === "br") {
    b.flush();
  } else if (tag === "hr") {
    b.flush();
    b.push({ type: "sep" });
  } else if (BLOCK_TAGS.has(tag)) {
    b.flush();
    for (const child of el.childNodes) walkHtml(child, b);
    b.flush(/^h\d$/.test(tag) ? "h" : "p");
  } else {
    const inline = INLINE_TAGS[tag];
    if (inline) b.openTag(inline);
    for (const child of el.childNodes) walkHtml(child, b);
    if (inline) b.closeTag();
  }
}

function walkPm(node: PmNode, b: Builder, attachments: Attachment[]) {
  switch (node.type) {
    case "text": {
      const tags = (node.marks ?? []).flatMap((m) => MARKS[m.type] ?? []);
      for (const tag of tags) b.openTag(tag);
      b.text(node.text ?? "");
      for (const _ of tags) b.closeTag();
      break;
    }
    case "hardBreak":
      b.flush();
      break;
    case "horizontalRule":
      b.flush();
      b.push({ type: "sep" });
      break;
    case "image": {
      b.flush();
      for (const { image } of node.attrs?.images ?? []) {
        const found = attachments.find(
          (a) =>
            a.name === image ||
            a.filename === image ||
            String(a.id) === String(image),
        );
        if (found) b.push({ type: "img", src: found.url });
      }
      if (node.attrs?.src) b.push({ type: "img", src: node.attrs.src });
      break;
    }
    default:
      b.flush();
      for (const child of node.content ?? []) walkPm(child, b, attachments);
      b.flush(node.type === "heading" ? "h" : "p");
  }
}

export function parseContent(
  content: unknown,
  attachments: Attachment[] = [],
): Block[] {
  const b = createBuilder();
  if (typeof content === "string") {
    walkHtml(parse(content), b);
  } else if (content && typeof content === "object") {
    walkPm(content as PmNode, b, attachments);
  }
  b.flush();
  return b.blocks;
}

function renderBlock(block: Block) {
  switch (block.type) {
    case "p":
      return `<p>${block.html}</p>`;
    case "h":
      return `<h3>${block.html}</h3>`;
    case "sep":
      return '<p class="sep">* * *</p>';
    case "img":
      return block.file
        ? `<figure><img src="${block.file}" alt=""/></figure>`
        : "";
  }
}

export function renderBlocks(blocks: Block[]) {
  return blocks.map(renderBlock).filter(Boolean).join("\n");
}
