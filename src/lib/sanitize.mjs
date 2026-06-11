import sanitizeHtml from "sanitize-html";
import { marked } from "marked";

// Configure marked for the ad body. We don't need syntax highlighting or
// complex tables; just clean Markdown -> HTML.
marked.setOptions({
  gfm: true,
  breaks: false,
});

// Convert ad Markdown to safe HTML. The widget renders this HTML inside
// a Shadow DOM, so it can't leak back to the page — but we still strip
// anything dangerous at build time so the served JSON is intrinsically
// safe to render in non-shadow contexts (e.g., the admin UI preview).
export function renderAdBody(markdown, { openLinksNewTab = true } = {}) {
  const raw = marked.parse(markdown || "");
  const cleaned = sanitizeHtml(raw, {
    allowedTags: [
      "h1", "h2", "h3", "h4", "h5", "h6",
      "p", "br", "hr",
      "strong", "em", "s", "code", "pre", "blockquote",
      "ul", "ol", "li",
      "a", "span",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      span: ["style"],
      code: ["class"],
      pre: ["class"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { a: ["http", "https", "mailto"] },
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => {
        const out = { ...attribs };
        if (openLinksNewTab) {
          out.target = "_blank";
          out.rel = "noopener noreferrer sponsored";
        }
        return { tagName, attribs: out };
      },
    },
  });
  return cleaned;
}
