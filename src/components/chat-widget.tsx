"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const KEY = "pullosophy-chat";

type Labels = {
  open: string;
  title: string;
  subtitle: string;
  greeting: string;
  placeholder: string;
  send: string;
  close: string;
  thinking: string;
  error: string;
  paused: string;
  human: string;
  disclaimer: string;
};
type Msg = { role: "user" | "assistant"; text: string };

// Testo delle risposte: link [testo](url), indirizzi https://, **grassetto** e a capo. Niente HTML.
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)]+|\*\*[^*]+\*\*|\n)/g);
  return (
    <>
      {parts.map((p, i) => {
        const md = p.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        if (md) return <a key={i} href={md[2]} className="font-semibold text-brand underline underline-offset-2">{md[1]}</a>;
        if (/^https?:\/\//.test(p)) {
          const url = p.replace(/[.,;:!?]+$/, "");
          return (
            <Fragment key={i}>
              <a href={url} className="break-all font-semibold text-brand underline underline-offset-2">{url.replace(/^https?:\/\/(www\.)?/, "")}</a>
              {p.slice(url.length)}
            </Fragment>
          );
        }
        if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (p === "\n") return <br key={i} />;
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

// Chat con l'assistente IA: pulsante in basso a destra, conversazione ricordata sul dispositivo.
export function ChatWidget({ labels, contactUrl }: { labels: Labels; contactUrl: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (!open || loaded.current) return;
    loaded.current = true;
    const saved = localStorage.getItem(KEY);
    if (!saved) return;
    setId(saved);
    fetch(`/api/assistente?id=${saved}`)
      .then((r) => r.json())
      .then((d: { messages?: Msg[] }) => setMessages(d.messages ?? []))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, pending, open]);

  if (pathname.startsWith("/admin")) return null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || pending) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", text }]);
    setPending(true);
    try {
      const res = await fetch("/api/assistente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: id ?? undefined, message: text }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data: { conversationId: string | null; reply: string | null } = await res.json();
      if (data.conversationId) {
        setId(data.conversationId);
        localStorage.setItem(KEY, data.conversationId);
      }
      setMessages((m) => [...m, { role: "assistant", text: data.reply ?? labels.paused }]);
    } catch {
      setMessages((m) => [...m, { role: "assistant", text: labels.error }]);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 print:hidden">
      {open && (
        <section
          aria-label={labels.title}
          className="flex h-[min(34rem,calc(100dvh-6rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
        >
          <header className="flex items-center gap-3 bg-foreground px-4 py-3 text-white">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand font-display text-lg">P</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">{labels.title}</p>
              <p className="text-xs text-white/60">{labels.subtitle}</p>
            </div>
            <button onClick={() => setOpen(false)} aria-label={labels.close} className="rounded-full p-1 text-white/70 hover:text-white">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-muted px-3 py-4 text-sm" aria-live="polite">
            <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 shadow-sm">{labels.greeting}</p>
            {messages.map((m, i) =>
              m.role === "user" ? (
                <p key={i} className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-brand px-3 py-2 text-white">
                  {m.text}
                </p>
              ) : (
                <p key={i} className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 shadow-sm">
                  <RichText text={m.text} />
                </p>
              ),
            )}
            {pending && <p className="max-w-[85%] animate-pulse rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-black/50 shadow-sm">{labels.thinking}</p>}
          </div>

          <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              rows={1}
              maxLength={1500}
              placeholder={labels.placeholder}
              aria-label={labels.placeholder}
              className="max-h-28 flex-1 resize-none rounded-2xl border border-line bg-muted px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-brand/40 sm:text-sm"
            />
            <button
              disabled={pending || !input.trim()}
              className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-40"
            >
              {labels.send}
            </button>
          </form>
          <p className="px-3 pb-2 text-[11px] leading-snug text-black/45">
            {labels.disclaimer}
            {contactUrl && (
              <>
                {" "}
                <a href={contactUrl} target="_blank" rel="noopener noreferrer" className="underline">
                  {labels.human}
                </a>
              </>
            )}
          </p>
        </section>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? labels.close : labels.open}
        className="flex items-center gap-2 rounded-full bg-brand px-4 py-3 font-semibold text-white shadow-lg hover:bg-brand-dark"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
        </svg>
        <span className={open ? "sr-only" : "hidden sm:inline"}>{labels.open}</span>
      </button>
    </div>
  );
}
