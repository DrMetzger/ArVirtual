"use client";

import { Check, Moon, Palette, Sun } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Alert, Card, CardHeader, Field, Input } from "@/components/ui";
import { SubmitButton, useFormAction } from "@/components/ui/client";
import { contraste, PALETAS, temaDaMarca } from "@/lib/cores";
import { cn } from "@/lib/utils";
import { salvarCores } from "./actions";

const HEX = /^#[0-9a-fA-F]{6}$/;

function CampoCor({ label, hint, name, valor, onChange }: { label: string; hint: string; name: string; valor: string; onChange: (v: string) => void }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <input type="color" value={valor} onChange={(e) => onChange(e.target.value)} className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-1" aria-label={label} />
        <Input
          value={texto}
          maxLength={7}
          className="font-mono uppercase"
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            setTexto(v);
            if (HEX.test(v)) onChange(v.toLowerCase());
          }}
        />
        <input type="hidden" name={name} value={valor} />
      </div>
    </Field>
  );
}

/** Mini painel com as cores calculadas (as mesmas que vão para o sistema). */
function Previa({ escuro, v }: { escuro: boolean; v: Record<string, string> }) {
  const fundo = escuro ? "#0b1730" : "#f4f7fb";
  const cartao = escuro ? "#10203d" : "#ffffff";
  const texto = escuro ? "#eaf0f8" : "#10223a";
  return (
    <div className="overflow-hidden rounded-xl border border-border" style={{ background: fundo }}>
      <div className="flex min-w-0">
        <div className="grid w-24 shrink-0 content-start gap-1.5 p-2.5 sm:w-28" style={{ background: v["--sidebar"] }}>
          <span className="truncate text-[9px] font-semibold tracking-[0.15em] uppercase" style={{ color: v["--destaque-claro"] }}>
            Vendas
          </span>
          <span className="truncate rounded-md px-1.5 py-1 text-[11px] font-semibold" style={{ background: "rgb(255 255 255 / 0.08)", color: v["--sidebar-active"] }}>
            Pedidos
          </span>
          <span className="truncate px-1.5 text-[11px]" style={{ color: escuro ? "#9fb0c8" : "#c9d6e8" }}>
            Produtos
          </span>
          <span className="truncate px-1.5 text-[11px]" style={{ color: escuro ? "#9fb0c8" : "#c9d6e8" }}>
            Estoque
          </span>
        </div>
        <div className="grid min-w-0 flex-1 gap-2 p-3">
          <p className="flex items-center gap-1.5 text-xs font-bold" style={{ color: texto }}>
            {escuro ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />} Tema {escuro ? "escuro" : "claro"}
          </p>
          <div className="grid gap-2 rounded-lg p-2.5" style={{ background: cartao, color: texto }}>
            <p className="text-xs">
              Pedido <b style={{ color: v["--gold"] }}>#1024</b> pronto para envio
            </p>
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-md px-2.5 py-1 text-[11px] font-semibold" style={{ background: v["--primary"], color: v["--primary-fg"] }}>
                Salvar
              </span>
              <span className="rounded-md px-2.5 py-1 text-[11px] font-semibold" style={{ background: v["--gold"], color: v["--texto-destaque"] }}>
                Destaque
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const Nota = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
  <li className={cn("flex items-start gap-1.5", ok ? "text-green" : "text-gold")}>
    <Check className="mt-0.5 size-3.5 shrink-0" /> <span>{children}</span>
  </li>
);

export function Aparencia({ principal: p0, destaque: d0, admin }: { principal: string; destaque: string; admin: boolean }) {
  const [state, onSubmit, pending] = useFormAction(salvarCores, null);
  const [principal, setPrincipal] = useState(p0);
  const [destaque, setDestaque] = useState(d0);
  const tema = useMemo(() => temaDaMarca(principal, destaque), [principal, destaque]);
  const alterado = principal !== p0 || destaque !== d0;

  // Prévia no sistema inteiro enquanto escolhe; ao sair sem salvar, volta às cores salvas.
  useEffect(() => {
    const raiz = document.documentElement;
    const escuro = raiz.dataset.theme === "dark";
    const v = { ...tema.claro, ...(escuro ? tema.escuro : {}) };
    for (const [k, x] of Object.entries(v)) raiz.style.setProperty(k, x);
    return () => Object.keys(v).forEach((k) => raiz.style.removeProperty(k));
  }, [tema]);

  const escolhida = PALETAS.find((x) => x.principal === principal && x.destaque === destaque)?.id;
  return (
    <form onSubmit={onSubmit} className="grid gap-6">
      <Card>
        <CardHeader title="Paletas prontas" description="Escolha uma combinação. Todas já passam no teste de contraste nos temas claro e escuro." />
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-4">
          {PALETAS.map((x) => (
            <button
              key={x.id}
              type="button"
              disabled={!admin}
              onClick={() => {
                setPrincipal(x.principal);
                setDestaque(x.destaque);
              }}
              className={cn(
                "flex min-w-0 items-center gap-2.5 rounded-xl border p-2.5 text-left text-sm transition",
                escolhida === x.id ? "border-primary bg-primary/8 ring-2 ring-primary/30" : "border-border hover:border-primary/60",
              )}
            >
              <span className="flex shrink-0 overflow-hidden rounded-lg border border-black/10">
                <span className="size-7" style={{ background: x.principal }} />
                <span className="size-7" style={{ background: x.destaque }} />
              </span>
              <span className="min-w-0 leading-tight font-medium">{x.nome}</span>
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="Cores personalizadas" description="Use as cores da sua marca. Se alguma ficar sem leitura, o sistema ajusta o tom sozinho (nada de letra branca em fundo claro)." />
        <div className="grid gap-5 p-5 lg:grid-cols-2">
          <div className="grid content-start gap-4">
            <CampoCor label="Cor principal" hint="Botões no tema claro e o fundo do menu." name="corPrincipal" valor={principal} onChange={setPrincipal} />
            <CampoCor label="Cor de destaque" hint="Realces, item ativo do menu e botões no tema escuro." name="corDestaque" valor={destaque} onChange={setDestaque} />
            <ul className="grid gap-1 text-xs">
              <Nota ok>Botão: contraste {contraste(tema.claro["--primary"]!, tema.claro["--primary-fg"]!).toFixed(1)}:1 (mínimo 4,5)</Nota>
              <Nota ok>Texto de destaque no fundo branco: {contraste(tema.claro["--gold"]!, "#ffffff").toFixed(1)}:1</Nota>
              {tema.ajustes.map((a) => (
                <Nota key={a} ok={false}>
                  {a}
                </Nota>
              ))}
            </ul>
          </div>
          <div className="grid content-start gap-3">
            <Previa escuro={false} v={tema.claro} />
            <Previa escuro v={{ ...tema.claro, ...tema.escuro }} />
          </div>
        </div>
      </Card>

      {state?.erro ? <Alert>{state.erro}</Alert> : state?.ok && !alterado ? <Alert tone="green">{state.ok}</Alert> : null}
      {admin ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {alterado ? <span className="text-xs text-muted">Você está vendo uma prévia. Salve para manter.</span> : null}
          <SubmitButton pending={pending} pendingText="Salvando...">
            <Palette /> Salvar cores
          </SubmitButton>
        </div>
      ) : null}
    </form>
  );
}
