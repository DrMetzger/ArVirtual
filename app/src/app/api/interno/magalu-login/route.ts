import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { contasMarketplace } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { chamadaInterna } from "@/lib/interno";
import { guardarContaConectada, liberarRenovacao } from "@/lib/marketplaces";
import { contaDaAutorizacao, corpoAutorizacao, corpoRenovacao, tokensDaRenovacao } from "@/lib/marketplaces/magalu";
import { codigoPendente, limparCodigoPendente } from "@/lib/marketplaces/magalu-login";

// O login do Magalu (id.magalu.com) bloqueia o endereço da VM. O workflow "Login do Magalu" (GitHub Actions)
// renova o acesso por fora: pede aqui o corpo da renovação (etapa=pedir), envia ao id.magalu.com e devolve
// a resposta (etapa=guardar). A "marca" confere que o refresh token não mudou no meio do caminho.
const marca = (enc: string) => createHash("sha256").update(enc).digest("hex").slice(0, 16);
// Renova quando faltar menos que isso para vencer (o workflow roda de hora em hora).
const ANTECEDENCIA = 100 * 60_000;

export async function POST(req: Request) {
  if (!chamadaInterna(req)) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  const u = new URL(req.url);
  const contas = await db.query.contasMarketplace.findMany({ where: eq(contasMarketplace.marketplace, "magalu") });

  if (u.searchParams.get("etapa") === "pedir") {
    const forcar = u.searchParams.get("forcar") === "1";
    const pedidos = [];
    for (const c of contas) {
      if (!c.refreshTokenEnc) continue;
      if (!forcar && (c.expiraEm?.getTime() ?? 0) - Date.now() > ANTECEDENCIA) continue;
      pedidos.push({ id: c.id, marca: marca(c.refreshTokenEnc), corpo: await corpoRenovacao(decrypt(c.refreshTokenEnc)) });
    }
    // Reconexão pendente (o usuário autorizou no Magalu e a troca do código foi bloqueada aqui).
    const p = codigoPendente();
    const codigo = p ? { marca: marca(p.code), corpo: await corpoAutorizacao(p.code, p.redirectUri) } : null;
    return Response.json({ contas: pedidos, codigo });
  }

  if (u.searchParams.get("etapa") === "guardar-codigo") {
    const b = (await req.json()) as { marca: string; status: number; resposta: string };
    const p = codigoPendente();
    if (!p || marca(p.code) !== b.marca) return Response.json({ erro: "autorização pendente não encontrada (já usada ou vencida)" });
    limparCodigoPendente();
    let j: Record<string, unknown> = {};
    try {
      j = JSON.parse(b.resposta);
    } catch {
      // página HTML
    }
    if (b.status !== 200 || typeof j.access_token !== "string") {
      const motivo = [j.error, j.error_description].filter(Boolean).join(": ") || "resposta inesperada";
      return Response.json({ erro: `id.magalu.com respondeu ${b.status}: ${String(motivo).slice(0, 200)}` });
    }
    const conta = contaDaAutorizacao(j as Parameters<typeof contaDaAutorizacao>[0]);
    const id = await guardarContaConectada("magalu", conta);
    return Response.json({ conta: id, ok: true, conectada: conta.nome, expiraEm: conta.expiraEm?.toISOString() });
  }

  if (u.searchParams.get("etapa") === "guardar") {
    const b = (await req.json()) as { id: number; marca: string; status: number; resposta: string };
    const c = contas.find((x) => x.id === b.id);
    if (!c) return Response.json({ conta: b.id, erro: "conta não encontrada" });
    if (marca(c.refreshTokenEnc) !== b.marca) return Response.json({ conta: c.id, erro: "o acesso mudou no meio do caminho; fica para a próxima rodada" });
    let j: Record<string, unknown> = {};
    try {
      j = JSON.parse(b.resposta);
    } catch {
      // página HTML
    }
    if (b.status !== 200 || typeof j.access_token !== "string") {
      const motivo = [j.error, j.error_description].filter(Boolean).join(": ") || (/<html/i.test(b.resposta) ? "página de bloqueio" : "resposta inesperada");
      return Response.json({ conta: c.id, erro: `id.magalu.com respondeu ${b.status}: ${String(motivo).slice(0, 200)}` });
    }
    const t = tokensDaRenovacao(j as Parameters<typeof tokensDaRenovacao>[0]);
    await db
      .update(contasMarketplace)
      .set({
        accessTokenEnc: encrypt(t.accessToken),
        refreshTokenEnc: t.refreshToken ? encrypt(t.refreshToken) : c.refreshTokenEnc,
        expiraEm: t.expiraEm,
      })
      .where(and(eq(contasMarketplace.id, c.id), eq(contasMarketplace.refreshTokenEnc, c.refreshTokenEnc)));
    liberarRenovacao(c.id);
    return Response.json({ conta: c.id, ok: true, expiraEm: t.expiraEm?.toISOString() });
  }
  return Response.json({ erro: "etapa inválida" }, { status: 400 });
}
