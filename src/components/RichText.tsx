// Convierte un texto sencillo de Admin → Textos en párrafos, listas y subtítulos:
//   - Línea que empieza por "•", "-" o "*"  → punto de una lista.
//   - Línea corta sin punto final (si `headings`) → subtítulo.
//   - El resto → párrafo.
import type { ReactNode } from "react";

type Block = { kind: "p" | "h"; text: string } | { kind: "ul"; items: string[] };

const BULLET = /^\s*[•\-*]\s+/;

export function parseRichText(text: string, headings = false): Block[] {
  const out: Block[] = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, "");
      const last = out[out.length - 1];
      if (last?.kind === "ul") last.items.push(item);
      else out.push({ kind: "ul", items: [item] });
    } else if (headings && line.length <= 60 && !/[.!?:…]$/.test(line)) {
      out.push({ kind: "h", text: line });
    } else {
      out.push({ kind: "p", text: line });
    }
  }
  return out;
}

export function RichText({
  text,
  headings = false,
  headingClass = "font-semibold text-foreground",
}: {
  text: string;
  headings?: boolean;
  headingClass?: string;
}): ReactNode {
  const blocks = parseRichText(text, headings);
  return (
    <div className="space-y-3">
      {blocks.map((b, i) =>
        b.kind === "ul" ? (
          <ul key={i} className="space-y-1.5">
            {b.items.map((it, j) => (
              <li key={j} className="flex gap-2">
                <span className="mt-[0.55em] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-gold" aria-hidden />
                <span>{it}</span>
              </li>
            ))}
          </ul>
        ) : b.kind === "h" ? (
          <h3 key={i} className={`${i > 0 ? "pt-3" : ""} ${headingClass}`}>
            {b.text}
          </h3>
        ) : (
          <p key={i}>{b.text}</p>
        ),
      )}
    </div>
  );
}

/** Preguntas frecuentes: cada línea terminada en "?" empieza una pregunta nueva. */
export function parseFaq(text: string): Array<{ q: string; a: string }> {
  const out: Array<{ q: string; a: string }> = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.endsWith("?")) out.push({ q: line, a: "" });
    else if (out.length) out[out.length - 1].a += (out[out.length - 1].a ? "\n" : "") + line;
  }
  return out.filter((f) => f.a);
}
