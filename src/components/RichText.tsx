// Convierte un texto sencillo de Admin → Textos en párrafos, listas y subtítulos:
//   - "# Título"            → título con la letra elegante de la marca.
//   - "> Frase"             → frase destacada, centrada.
//   - ">> LEMA"             → lema centrado en dorado.
//   - "_ Texto"             → letra pequeña (avisos legales).
//   - Línea que empieza por "•", "-" o "*"  → punto de una lista.
//     Si el punto empieza por "Algo:", ese "Algo:" sale en negrita.
//   - **texto** en cualquier línea → negrita.
//   - Línea corta sin punto final (si `headings`) → subtítulo.
//   - El resto → párrafo.
import type { ReactNode } from "react";

type Block =
  | { kind: "p" | "h" | "title" | "quote" | "motto" | "small"; text: string }
  | { kind: "ul"; items: string[] };

const BULLET = /^\s*[•\-*]\s+/;

export function parseRichText(text: string, headings = false): Block[] {
  const out: Block[] = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#+\s+/.test(line)) {
      out.push({ kind: "title", text: line.replace(/^#+\s+/, "") });
    } else if (/^>>\s*/.test(line)) {
      out.push({ kind: "motto", text: line.replace(/^>>\s*/, "") });
    } else if (/^>\s*/.test(line)) {
      out.push({ kind: "quote", text: line.replace(/^>\s*/, "") });
    } else if (/^_\s+/.test(line)) {
      out.push({ kind: "small", text: line.replace(/^_\s+/, "") });
    } else if (BULLET.test(line) && !line.startsWith("**")) {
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

/** **negrita** dentro de una línea. */
function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

/** Punto de lista: "Etiqueta: texto" → etiqueta en negrita. */
function listItem(text: string): ReactNode {
  const m = text.match(/^([^:*]{2,45}):\s+(.*)$/);
  if (!m) return inline(text);
  return (
    <>
      <strong className="font-semibold text-foreground">{m[1]}:</strong> {inline(m[2])}
    </>
  );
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
      {blocks.map((b, i) => {
        if (b.kind === "ul")
          return (
            <ul key={i} className="space-y-1.5">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2">
                  <span className="mt-[0.55em] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-gold" aria-hidden />
                  <span>{listItem(it)}</span>
                </li>
              ))}
            </ul>
          );
        if (b.kind === "title")
          return (
            <h3
              key={i}
              className={`font-display leading-snug text-foreground ${i === 0 ? "text-2xl" : "pt-4 text-xl"}`}
            >
              {inline(b.text)}
            </h3>
          );
        if (b.kind === "quote")
          return (
            <p key={i} className="pt-4 text-center font-display text-lg leading-snug text-foreground md:text-xl">
              {inline(b.text)}
            </p>
          );
        if (b.kind === "motto")
          return (
            <p key={i} className="text-center text-[11px] font-semibold uppercase tracking-[0.3em] text-gold">
              {b.text}
            </p>
          );
        if (b.kind === "small")
          return (
            <p key={i} className="border-t border-[#EBE3D6] pt-3 text-xs leading-relaxed text-muted-foreground/80">
              {inline(b.text)}
            </p>
          );
        if (b.kind === "h")
          return (
            <h3 key={i} className={`${i > 0 ? "pt-3" : ""} ${headingClass}`}>
              {inline(b.text)}
            </h3>
          );
        return <p key={i}>{inline(b.text)}</p>;
      })}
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
