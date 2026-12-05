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
