import "server-only";
import { createHash } from "node:crypto";
import { guardarContaConectada } from "./index";
import { contaDaAutorizacao, corpoAutorizacao } from "./magalu";

// Código de autorização do Magalu que o servidor não conseguiu trocar (o id.magalu.com recusa o endereço da VM).
// Fica só na memória por 10 min. Quem conclui: o navegador de quem acabou de autorizar (na hora) ou,
// se ele fechar a página, o workflow "Login do Magalu" (GitHub Actions).
type Pendente = { code: string; redirectUri: string; em: number; usuario: string };
const g = globalThis as typeof globalThis & { __codigoMagalu?: Pendente | null };

export const marcaDe = (texto: string) => createHash("sha256").update(texto).digest("hex").slice(0, 16);

export function guardarCodigoPendente(code: string, redirectUri: string, usuario: string) {
  g.__codigoMagalu = { code, redirectUri, em: Date.now(), usuario };
}

export function codigoPendente() {
  const p = g.__codigoMagalu;
  return p && Date.now() - p.em < 10 * 60_000 ? p : null;
}

/** Corpo pronto da troca do código (vai direto ao id.magalu.com, sem passar pelo servidor). */
export async function pedidoDoCodigo() {
  const p = codigoPendente();
  return p ? { marca: marcaDe(p.code), corpo: await corpoAutorizacao(p.code, p.redirectUri), usuario: p.usuario } : null;
}

/** Recebe a resposta do id.magalu.com à troca do código e grava a conta. */
export async function concluirCodigo(b: { marca: string; status: number; resposta: string }): Promise<{ ok: true; nome: string; id: number } | { erro: string }> {
  const p = codigoPendente();
  if (!p || marcaDe(p.code) !== b.marca) return { erro: "Autorização não encontrada (já concluída ou vencida). Clique em Conectar de novo." };
  g.__codigoMagalu = null;
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(b.resposta);
  } catch {
    // página HTML
  }
  if (b.status !== 200 || typeof j.access_token !== "string") {
    const motivo = [j.error, j.error_description].filter(Boolean).join(": ") || "resposta inesperada";
    return { erro: `O Magalu não concluiu a conexão (${b.status}: ${String(motivo).slice(0, 200)}). Clique em Conectar de novo.` };
  }
  const conta = contaDaAutorizacao(j as Parameters<typeof contaDaAutorizacao>[0]);
  const id = await guardarContaConectada("magalu", conta);
  return { ok: true, nome: conta.nome, id };
}

// ── Renovação do acesso por fora da VM ─────────────────────────────────────────────────────────────────────
// Quem renova: o app Android (a cada 15 min, pela internet do celular), qualquer tela do ERP aberta por um
// administrador e o workflow "Login do Magalu". O ERP entrega o corpo pronto, quem renova envia ao id.magalu.com
// e devolve a resposta. Uma renovação por vez (reserva de 15 min, o tempo de um celular em economia de energia
// terminar): o mesmo refresh token usado duas vezes derruba a conexão (o Magalu cancela a autorização).
const ANTECEDENCIA = 100 * 60_000;
const h = globalThis as typeof globalThis & { __reservaMagalu?: Map<number, number> };
const reservas = (h.__reservaMagalu ??= new Map());

export type PedidoRenovacao = { id: number; marca: string; corpo: string };

export async function pedidosRenovacao(fonte: string, forcar = false): Promise<PedidoRenovacao[]> {
  const { db } = await import("@/db");
  const { contasMarketplace } = await import("@/db/schema");
  const { decrypt } = await import("@/lib/crypto");
  const { eq } = await import("drizzle-orm");
  const { corpoRenovacao } = await import("./magalu");
  const contas = await db.query.contasMarketplace.findMany({ where: eq(contasMarketplace.marketplace, "magalu") });
  const pedidos: PedidoRenovacao[] = [];
  for (const c of contas) {
    if (!c.refreshTokenEnc || c.situacao === "reconectar") continue;
    if (!forcar && (c.expiraEm?.getTime() ?? 0) - Date.now() > ANTECEDENCIA) continue;
    if ((reservas.get(c.id) ?? 0) > Date.now()) continue;
    reservas.set(c.id, Date.now() + 15 * 60_000);
    console.info(`[conexão] ${c.nome}: renovação do Magalu entregue para ${fonte}`);
    pedidos.push({ id: c.id, marca: marcaDe(c.refreshTokenEnc), corpo: await corpoRenovacao(decrypt(c.refreshTokenEnc)) });
  }
  return pedidos;
}

/** Resposta do id.magalu.com a uma renovação: grava os tokens novos (ou marca para reconectar). */
export async function guardarRenovacao(b: { id: number; marca: string; status: number; resposta: string }, fonte: string) {
  const r = await guardar(b);
  console.info(`[conexão] renovação do Magalu por ${fonte}: ${"ok" in r ? "ok" : r.erro}`);
  return r;
}

async function guardar(b: { id: number; marca: string; status: number; resposta: string }): Promise<{ conta: number; ok: true; expiraEm?: string } | { conta: number; erro: string }> {
  const { db } = await import("@/db");
  const { contasMarketplace } = await import("@/db/schema");
  const { encrypt } = await import("@/lib/crypto");
  const { and, eq } = await import("drizzle-orm");
  const { tokensDaRenovacao } = await import("./magalu");
  const { liberarRenovacao, marcarSituacao } = await import("./index");
  const c = await db.query.contasMarketplace.findFirst({ where: eq(contasMarketplace.id, Number(b.id)) });
  if (!c) return { conta: b.id, erro: "conta não encontrada" };
  if (marcaDe(c.refreshTokenEnc) !== b.marca) return { conta: c.id, erro: "o acesso já foi renovado por outro caminho" };
  reservas.delete(c.id);
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(b.resposta);
  } catch {
    // página HTML
  }
  if (b.status !== 200 || typeof j.access_token !== "string") {
    const motivo = [j.error, j.error_description].filter(Boolean).join(": ") || (/<html/i.test(b.resposta) ? "página de bloqueio" : "resposta inesperada");
    // Autorização vencida/revogada: aviso no ERP para reconectar (e o ERP para de tentar até lá).
    if (j.error === "invalid_grant") await marcarSituacao(c.id, "reconectar");
    return { conta: c.id, erro: `id.magalu.com respondeu ${b.status}: ${String(motivo).slice(0, 200)}` };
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
  await marcarSituacao(c.id, "");
  return { conta: c.id, ok: true as const, expiraEm: t.expiraEm?.toISOString() };
}
