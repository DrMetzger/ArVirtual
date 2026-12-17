import { TriangleAlert } from "lucide-react";
import { and, ne } from "drizzle-orm";
import { db } from "@/db";
import { contasMarketplace } from "@/db/schema";
import { MARKETPLACE_INFO } from "@/lib/marketplaces";

/**
 * Aviso no topo de todas as telas quando a conexão com um marketplace precisa de atenção:
 * autorização vencida (botão para reconectar) ou conexão caída que o ERP está retomando sozinho.
 */
export async function AvisoConexoes() {
  const contas = await db
    .select({ id: contasMarketplace.id, marketplace: contasMarketplace.marketplace, nome: contasMarketplace.nome, situacao: contasMarketplace.situacao, expiraEm: contasMarketplace.expiraEm })
    .from(contasMarketplace)
    .where(and(ne(contasMarketplace.situacao, "")))
    .catch(() => []);
  const agora = Date.now();
  const avisos = contas.filter((c) => c.situacao === "reconectar" || (c.situacao === "instavel" && (c.expiraEm?.getTime() ?? 0) < agora));
  if (!avisos.length) return null;
  return (
    <div className="mb-6 grid gap-2">
      {avisos.map((c) => {
        const mp = MARKETPLACE_INFO[c.marketplace].nome;
        return c.situacao === "reconectar" ? (
          <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm">
            <TriangleAlert className="size-5 shrink-0 text-gold" />
            <p className="min-w-0 flex-1 basis-56">
              <span className="font-semibold">A conexão com o {mp} ({c.nome}) venceu.</span> Reconecte para voltar a receber pedidos e enviar notas.
              O que ficou pendente sincroniza sozinho.
            </p>
            <a href={`/api/marketplaces/${c.marketplace}/conectar`} className="w-full rounded-lg bg-gold px-4 py-2 text-center font-semibold text-[var(--texto-destaque)] hover:opacity-90 sm:w-auto">
              Reconectar {mp}
            </a>
          </div>
        ) : (
          <div key={c.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted">
            <TriangleAlert className="size-5 shrink-0 text-gold" />
            <p>
              A conexão com o {mp} ({c.nome}) está instável no momento. O ERP reconecta sozinho e retoma pedidos e notas pendentes.
            </p>
          </div>
        );
      })}
    </div>
  );
}
