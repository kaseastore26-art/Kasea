// Ruleta de la portada: correo + casilla → gira → premio con su código.
// El premio lo decide el SERVIDOR (spinWheel) con probabilidades reales; aquí
// solo se anima la ruleta hasta el premio que ha tocado.
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Loader2, X } from "lucide-react";
import { spinWheel, WHEEL_CODE_MINUTES, WHEEL_PRIZES } from "@/lib/newsletter.functions";
import { currentSessionId, getVisitorId, setVisitorId } from "@/lib/site-tracking";

const SEG = 360 / WHEEL_PRIZES.length;
// Tonos suaves de la web: marfil, nude rosado y arena, con filos dorados finos.
const COLORS = ["#fbf7f1", "#efdcd3", "#ece1cf", "#fbf7f1", "#efdcd3", "#ece1cf"];
const INK = "#2a211c";
const BRASS = "#b8975a";

/** Divide una etiqueta en 1-2 líneas para que quepa en su porción. */
function lines(label: string): string[] {
  const words = label.split(" ");
  if (label.length <= 9 || words.length === 1) return [label];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
}

function Wheel({ rotation, spinning }: { rotation: number; spinning: boolean }) {
  const slices = useMemo(
    () =>
      WHEEL_PRIZES.map((p, i) => {
        const a0 = ((i * SEG - 90) * Math.PI) / 180;
        const a1 = (((i + 1) * SEG - 90) * Math.PI) / 180;
        const r = 92;
        const path = `M0,0 L${r * Math.cos(a0)},${r * Math.sin(a0)} A${r},${r} 0 0,1 ${r * Math.cos(a1)},${r * Math.sin(a1)} Z`;
        return { path, label: p.short, isPercent: p.percent > 0, mid: i * SEG + SEG / 2, i };
      }),
    [],
  );
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[16rem]">
      {/* Indicador arriba: una gota fina dorada */}
      <div className="absolute left-1/2 top-[-4px] z-10 -translate-x-1/2">
        <svg width="18" height="26" viewBox="0 0 18 26" aria-hidden>
          <path d="M9 25 C9 25 1 13 1 9 A8 8 0 1 1 17 9 C17 13 9 25 9 25 Z" fill="#fbf7f1" stroke={BRASS} strokeWidth="1.2" />
          <circle cx="9" cy="9" r="2.6" fill={BRASS} />
        </svg>
      </div>
      <svg
        viewBox="-104 -104 208 208"
        className="h-full w-full drop-shadow-[0_14px_30px_rgba(42,33,28,0.14)]"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? "transform 4.8s cubic-bezier(0.12, 0.8, 0.12, 1)" : "none",
        }}
        aria-hidden
      >
        {/* Marco: aro marfil entre dos filos dorados */}
        <circle r="102" fill="#fbf7f1" stroke={BRASS} strokeWidth="0.8" />
        <circle r="96" fill="none" stroke={BRASS} strokeWidth="0.4" />
        {slices.map((s) => (
          <g key={s.i}>
            <path d={s.path} fill={COLORS[s.i]} stroke={BRASS} strokeWidth="0.5" />
            {/* Puntito dorado en el borde de cada porción */}
            <circle cx={0} cy={-99} r="1.3" fill={BRASS} transform={`rotate(${s.i * SEG})`} />
            <g transform={`rotate(${s.mid}) translate(0,-58)`}>
              {s.isPercent ? (
                <>
                  <text
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={INK}
                    fontSize="17"
                    fontStyle="italic"
                    fontFamily="'Instrument Serif', Georgia, serif"
                  >
                    {s.label.replace(" ", "")}
                  </text>
                  <text
                    y="13"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={BRASS}
                    fontSize="4.6"
                    letterSpacing="1.4"
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    DESCUENTO
                  </text>
                </>
              ) : (
                lines(s.label).map((t, k, arr) => (
                  <text
                    key={k}
                    y={(k - (arr.length - 1) / 2) * 10}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={INK}
                    fontSize="9"
                    fontStyle="italic"
                    fontFamily="'Instrument Serif', Georgia, serif"
                  >
                    {t}
                  </text>
                ))
              )}
            </g>
          </g>
        ))}
        {/* Centro: monograma */}
        <circle r="17" fill="#fbf7f1" stroke={BRASS} strokeWidth="0.8" />
        <circle r="14" fill="none" stroke={BRASS} strokeWidth="0.3" />
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fill={INK}
          fontSize="15"
          fontStyle="italic"
          fontFamily="'Instrument Serif', Georgia, serif"
        >
          K
        </text>
      </svg>
    </div>
  );
}

function Countdown({ expiresAt }: { expiresAt: string }) {
  const [left, setLeft] = useState(() => new Date(expiresAt).getTime() - Date.now());
  useEffect(() => {
    const t = setInterval(() => setLeft(new Date(expiresAt).getTime() - Date.now()), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);
  if (left <= 0) return <p className="mt-3 text-sm text-red-700">Tu descuento ha caducado.</p>;
  const m = Math.floor(left / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return (
    <p className="mt-3 text-sm text-espresso/75">
      ⏳ Tu descuento caduca en{" "}
      <strong className="tabular-nums text-espresso">
        {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
      </strong>
    </p>
  );
}

type Result = { label: string; code: string; isDiscount: boolean; expiresAt: string };

export function SpinWheelCard({ onClose, onWon }: { onClose: () => void; onWon: () => void }) {
  const fn = useServerFn(spinWheel);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [copied, setCopied] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim())) return setError("Escribe un correo válido.");
    if (!consent) return setError("Marca la casilla para poder mandarte tu premio.");
    setBusy(true);
    try {
      const visitorId =
        getVisitorId() ??
        (typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`);
      const sessionId = currentSessionId();
      const res = await fn({
        data: { email: email.trim(), consent: true, website, visitorId, ...(sessionId ? { sessionId } : {}) },
      });
      if (!res.ok) {
        setBusy(false);
        return setError(
          res.reason === "already" ? "Este correo ya ha participado en la ruleta." : "No se pudo girar. Inténtalo de nuevo.",
        );
      }
      onWon();
      setVisitorId(visitorId);
      // Gira 6 vueltas y se para en el centro (más o menos) de la porción premiada.
      const jitter = (Math.random() - 0.5) * SEG * 0.6;
      const target = 360 * 6 + (360 - (res.index * SEG + SEG / 2)) + jitter;
      setSpinning(true);
      setRotation(target);
      setResult({ label: res.label, code: res.code, isDiscount: res.isDiscount, expiresAt: res.expiresAt });
      if (res.isDiscount) {
        try {
          localStorage.setItem("kasea_wheel_code", JSON.stringify({ code: res.code, expiresAt: res.expiresAt }));
        } catch {
          /* nada */
        }
      }
      setTimeout(() => setShowResult(true), 5000);
    } catch {
      setBusy(false);
      setError("No se pudo girar. Inténtalo de nuevo.");
    }
  }

  async function copy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* nada */
    }
  }

  return (
    <div className="relative w-full max-w-[24rem] overflow-hidden bg-[#fbf7f1] text-espresso shadow-2xl sm:max-w-3xl">
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="absolute right-4 top-4 z-20 rounded-full p-1.5 text-espresso/50 transition hover:rotate-90 hover:text-espresso"
      >
        <X className="h-5 w-5" strokeWidth={1.5} />
      </button>
      <div className="pointer-events-none absolute inset-3 border border-gold/40" />
      <div className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-[#efdcd3]/60 blur-3xl" />

      <div className="relative grid items-center gap-6 px-6 pb-8 pt-10 sm:grid-cols-2 sm:gap-8 sm:px-10 sm:py-12">
        <Wheel rotation={rotation} spinning={spinning} />

        <div className="text-center sm:text-left">
          {showResult && result ? (
            <>
              <p className="text-[0.65rem] uppercase tracking-[0.35em] text-gold">¡Enhorabuena!</p>
              <h2 id="kasea-promo-title" className="mt-3 font-display text-3xl leading-tight sm:text-4xl">
                Te ha tocado
                <span className="mt-1 block italic text-coffee">{result.label}</span>
              </h2>
              <button
                type="button"
                onClick={copy}
                className="mt-5 inline-flex items-center gap-2 border border-dashed border-gold bg-white/60 px-5 py-3 font-mono text-lg tracking-[0.15em]"
              >
                {result.code}
                {copied ? <Check className="h-4 w-4 text-coffee" /> : <Copy className="h-4 w-4 text-coffee" />}
              </button>
              {result.isDiscount ? (
                <>
                  <Countdown expiresAt={result.expiresAt} />
                  <p className="mt-1 text-xs text-espresso/55">Se aplica solo al pagar. También te lo hemos mandado al correo.</p>
                  <Link
                    to="/fundas-sublimacion"
                    onClick={onClose}
                    className="mt-6 inline-flex h-12 w-full items-center justify-center bg-espresso px-6 text-xs font-medium uppercase tracking-[0.22em] text-ivory transition hover:bg-coffee"
                  >
                    Usar mi descuento
                  </Link>
                </>
              ) : (
                <>
                  <p className="mt-3 text-sm text-espresso/70">
                    Haz tu pedido y escríbenos por WhatsApp con este código: te añadimos tu regalo en el mismo paquete.
                    También te lo hemos mandado al correo.
                  </p>
                  <Link
                    to="/fundas-sublimacion"
                    onClick={onClose}
                    className="mt-6 inline-flex h-12 w-full items-center justify-center bg-espresso px-6 text-xs font-medium uppercase tracking-[0.22em] text-ivory transition hover:bg-coffee"
                  >
                    Ver fundas
                  </Link>
                </>
              )}
            </>
          ) : (
            <form onSubmit={submit} noValidate>
              <p className="text-[0.65rem] uppercase tracking-[0.35em] text-gold">Kasea Store</p>
              <h2 id="kasea-promo-title" className="mt-3 font-display text-3xl leading-tight sm:text-4xl">
                Gira la ruleta y consigue un <span className="italic text-coffee">gran descuento</span>
              </h2>
              <p className="mt-3 text-sm text-espresso/65">Tienes la oportunidad de ganar un gran premio. ¿Te animas?</p>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                disabled={busy}
                placeholder="Tu correo electrónico"
                className="mt-5 h-12 w-full border border-espresso/20 bg-white px-4 text-[16px] text-espresso placeholder:text-espresso/40 focus:border-gold focus:outline-none sm:text-sm"
              />
              <input
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                aria-hidden
              />
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-left text-xs leading-snug text-espresso/65">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    setError("");
                  }}
                  disabled={busy}
                  className="mt-0.5 h-4 w-4 flex-shrink-0 accent-[#2a211c]"
                />
                <span>
                  Acepto recibir novedades y ofertas de Kasea por correo, elegidas según lo que mire en la web. Tranquilo/a, nada de spam.{" "}
                  <Link to="/privacidad" className="underline underline-offset-2" onClick={onClose}>
                    Privacidad
                  </Link>
                </span>
              </label>
              {error && <p className="mt-2 text-left text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 bg-espresso px-6 text-xs font-medium uppercase tracking-[0.22em] text-ivory transition hover:bg-coffee disabled:opacity-70"
              >
                {busy && !spinning && <Loader2 className="h-4 w-4 animate-spin" />}
                {spinning ? "Girando…" : "Girar la ruleta"}
              </button>
              <p className="mt-3 text-[11px] leading-snug text-espresso/45">
                Un premio por persona. Los descuentos caducan a los {WHEEL_CODE_MINUTES} minutos y sirven para un pedido.
              </p>
              {!busy && (
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-3 text-xs text-espresso/55 underline underline-offset-4 hover:text-espresso"
                >
                  No, gracias
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
