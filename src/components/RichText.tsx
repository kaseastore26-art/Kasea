// Convierte un texto sencillo de Admin → Textos en párrafos, listas y subtítulos:
//   - "# Título"            → título con la letra elegante de la marca.
//   - "> Frase"             → frase destacada, centrada.
//   - ">> LEMA"             → lema centrado en dorado.
//   - "_ Texto"             → letra pequeña (avisos legales).
//   - Línea que empieza por "•", "-" o "*"  → punto de una lista.
//     Si el punto empieza por "Algo:", ese "Algo:" sale en negrita.
//   - "✔ Texto" / "✓ Texto"  → punto con check dorado (lista de ventajas).
//   - "~ Frase"             → frase en cursiva elegante (consejo).
//   - **texto** en cualquier línea → negrita.
// Con tone="brand" (ficha de las fundas) títulos, negritas y etiquetas salen en
// burdeos, y la frase ">" sale dentro de una caja rosada.
//   - Línea corta sin punto final (si `headings`) → subtítulo.
//   - El resto → párrafo.
import type { ReactNode } from "react";

type Block =
  | { kind: "p" | "h" | "title" | "quote" | "motto" | "small" | "tip"; text: string }
  | { kind: "ul" | "checks"; items: string[] };

const CHECK = /^\s*(?:✔|✓|✅|☑)\uFE0F?\s*/;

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
    } else if (/^~\s*/.test(line)) {
      out.push({ kind: "tip", text: line.replace(/^~\s*/, "") });
    } else if (CHECK.test(line)) {
      const item = line.replace(CHECK, "");
      const last = out[out.length - 1];
      if (last?.kind === "checks") last.items.push(item);
      else out.push({ kind: "checks", items: [item] });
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
const BRAND = "text-[#6b1424]";

function inline(text: string, brand = false): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className={`font-semibold ${brand ? BRAND : "text-foreground"}`}>
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

/** Punto de lista: "Etiqueta: texto" → etiqueta en negrita. */
function listItem(text: string, brand = false): ReactNode {
  const m = text.match(/^([^:*]{2,45}):\s+(.*)$/);
  if (!m) {
    // "Diseñada y hecha en España." sin dos puntos: en la lista de checks va entera en color.
    return inline(text, brand);
  }
  return (
    <>
      <strong className={`font-semibold ${brand ? BRAND : "text-foreground"}`}>{m[1]}:</strong> {inline(m[2], brand)}
    </>
  );
}

export function RichText({
  text,
  headings = false,
  headingClass = "font-semibold text-foreground",
  tone = "plain",
}: {
  text: string;
  headings?: boolean;
  headingClass?: string;
  tone?: "plain" | "brand";
}): ReactNode {
  const blocks = parseRichText(text, headings);
  const brand = tone === "brand";
  if (brand) return <BrandBlocks blocks={blocks} />;
  return (
    <div className="space-y-3">
      {blocks.map((b, i) => {
        if (b.kind === "checks")
          return (
            <ul key={i} className="space-y-1.5">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2">
                  <span className="text-gold" aria-hidden>✓</span>
                  <span>{listItem(it)}</span>
                </li>
              ))}
            </ul>
          );
        if (b.kind === "tip") return <p key={i} className="italic">{inline(b.text)}</p>;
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

/** Versión "de marca" (ficha de las fundas): burdeos, dorado y caja rosada. */
function BrandBlocks({ blocks }: { blocks: Block[] }): ReactNode {
  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-foreground/80">
      {blocks.map((b, i) => {
        const first = i === 0;
        switch (b.kind) {
          case "title":
            return (
              <div key={i} className={first ? "" : "pt-5"}>
                <h3 className={`font-display leading-tight ${BRAND} ${first ? "text-3xl md:text-4xl" : "text-2xl md:text-3xl"}`}>
                  {b.text.replace(/\*\*/g, "")}
                </h3>
                {first && <span aria-hidden className="mt-3 block h-0.5 w-14 bg-gold" />}
              </div>
            );
          case "h":
            return (
              <h3 key={i} className={`font-display text-xl leading-tight md:text-2xl ${BRAND} ${first ? "" : "pt-3"}`}>
                {b.text}
              </h3>
            );
          case "quote":
            return (
              <div key={i} className="my-2 rounded-xl bg-[#f3e6e6] px-5 py-6 text-center md:py-7">
                <p className={`font-display text-2xl leading-snug md:text-3xl ${BRAND}`}>{b.text.replace(/\*\*/g, "")}</p>
              </div>
            );
          case "motto":
            return (
              <p key={i} className="text-center text-[11px] font-semibold uppercase tracking-[0.3em] text-gold">
                {b.text}
              </p>
            );
          case "tip":
            return (
              <p key={i} className="font-display text-lg italic leading-snug text-foreground/75 md:text-xl">
                {inline(b.text, true)}
              </p>
            );
          case "checks":
            return (
              <ul key={i} className="divide-y divide-transparent border-y border-[#EBE3D6] py-3">
                {b.items.map((it, j) => (
                  <li key={j} className="flex gap-3 py-1.5">
                    <span className="text-gold" aria-hidden>✓</span>
                    <span>
                      {/^[^:*]{2,45}:\s+/.test(it) ? (
                        listItem(it, true)
                      ) : (
                        <strong className={`font-semibold ${BRAND}`}>{it.replace(/\*\*/g, "")}</strong>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            );
          case "ul":
            return (
              <ul key={i} className="space-y-2">
                {b.items.map((it, j) => (
                  <li key={j} className="flex gap-3">
                    <span className="mt-[0.6em] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-gold" aria-hidden />
                    <span>{listItem(it, true)}</span>
                  </li>
                ))}
              </ul>
            );
          case "small":
            return (
              <p key={i} className="border-t border-[#EBE3D6] pt-3 text-xs leading-relaxed text-muted-foreground/80">
                {inline(b.text)}
              </p>
            );
          default:
            return <p key={i}>{inline(b.text, true)}</p>;
        }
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
