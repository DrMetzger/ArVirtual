import { asc } from "drizzle-orm";
import { AlertTriangle, BadgeCheck, CalendarClock, ExternalLink, FlaskConical, Mail, Phone, Plus, ShieldCheck, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, buttonClass, Card, EmptyState, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clientesPlataforma } from "@/db/schema";
import { requireDono } from "@/lib/auth";
import { cn, formatBRL, formatTelefone } from "@/lib/utils";
import { registrarPagamento } from "./actions";
import { dataBR, emAtraso, SITUACOES } from "./plano";

export const metadata: Metadata = { title: "Administração da plataforma" };

const ORDEM = { ativo: 0, teste: 1, suspenso: 2, cancelado: 3 } as const;

export default async function AdminPage() {
  await requireDono();
  const lista = (await db.select().from(clientesPlataforma).orderBy(asc(clientesPlataforma.nome))).sort(
    (a, b) => Number(emAtraso(b)) - Number(emAtraso(a)) || ORDEM[a.situacao] - ORDEM[b.situacao],
  );
  const ativos = lista.filter((c) => c.situacao === "ativo");
  const atrasados = lista.filter(emAtraso);
  const resumo = [
    { label: "Clientes ativos", valor: String(ativos.length), icon: BadgeCheck, tom: "text-green" },
    { label: "Receita mensal", valor: formatBRL(ativos.reduce((s, c) => s + c.valorMensal, 0)), icon: Wallet, tom: "text-primary" },
    { label: "Em atraso", valor: String(atrasados.length), icon: AlertTriangle, tom: atrasados.length ? "text-red" : "text-muted" },
    { label: "Em teste", valor: String(lista.filter((c) => c.situacao === "teste").length), icon: FlaskConical, tom: "text-gold" },
  ];

  return (
    <>
      <PageHeader
        title="Administração da plataforma"
        description="Seus clientes ArVirtual: assinaturas, mensalidades e situação. Só você vê esta área."
        actions={
          <Link href="/admin/novo" className={buttonClass()}>
            <Plus /> Novo cliente
          </Link>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {resumo.map((r) => (
          <Card key={r.label} className="flex items-center gap-3 p-4">
            <r.icon className={cn("size-6 shrink-0", r.tom)} />
            <div className="min-w-0">
              <p className="text-[11px] leading-tight font-semibold uppercase tracking-wide text-muted">{r.label}</p>
              <p className="truncate text-lg font-bold">{r.valor}</p>
            </div>
          </Card>
        ))}
      </div>

      {lista.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ShieldCheck />}
            title="Nenhum cliente ainda"
            description="Cadastre quem assina a plataforma para acompanhar mensalidades e situação."
            action={
              <Link href="/admin/novo" className={buttonClass("gold")}>
                <Plus /> Cadastrar cliente
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => {
            const s = SITUACOES[c.situacao];
            const atraso = emAtraso(c);
            return (
              <Card key={c.id} className={cn("flex min-w-0 flex-col gap-3 p-4", atraso && "border-red/50")}>
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/admin/${c.id}`} className="min-w-0 font-semibold break-words hover:text-gold">
                    {c.nome}
                    {c.responsavel ? <span className="block text-xs font-normal text-muted">{c.responsavel}</span> : null}
                  </Link>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone={s.tom}>{s.label}</Badge>
                    {atraso ? <Badge tone="red">Em atraso</Badge> : null}
                  </div>
                </div>
                <div className="grid gap-1 text-sm text-muted">
                  <p className="flex items-center gap-2">
                    <Wallet className="size-4 shrink-0" /> {c.plano} · {formatBRL(c.valorMensal)}/mês · vence dia {c.diaVencimento}
                  </p>
                  <p className="flex items-center gap-2">
                    <CalendarClock className="size-4 shrink-0" /> Pago até {dataBR(c.pagoAte)}
                  </p>
                  {c.telefone ? (
                    <a href={`https://wa.me/55${c.telefone}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-foreground">
                      <Phone className="size-4 shrink-0" /> {formatTelefone(c.telefone)}
                    </a>
                  ) : null}
                  {c.email ? (
                    <a href={`mailto:${c.email}`} className="flex min-w-0 items-center gap-2 hover:text-foreground">
                      <Mail className="size-4 shrink-0" /> <span className="truncate">{c.email}</span>
                    </a>
                  ) : null}
                  {c.endereco ? (
                    <a href={c.endereco} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 hover:text-foreground">
                      <ExternalLink className="size-4 shrink-0" /> <span className="truncate">{c.endereco.replace(/^https?:\/\//, "")}</span>
                    </a>
                  ) : null}
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  {c.situacao !== "cancelado" ? (
                    <form action={registrarPagamento}>
                      <input type="hidden" name="id" value={c.id} />
                      <button type="submit" className={buttonClass(atraso ? "gold" : "outline", "sm")}>
                        <Wallet /> Registrar pagamento
                      </button>
                    </form>
                  ) : null}
                  <Link href={`/admin/${c.id}`} className={buttonClass("ghost", "sm")}>
                    Editar
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
