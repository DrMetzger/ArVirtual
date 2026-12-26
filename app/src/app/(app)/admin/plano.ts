import type { ClientePlataforma } from "@/db/schema";

export const SITUACOES = {
  teste: { label: "Em teste", tom: "blue" },
  ativo: { label: "Ativo", tom: "green" },
  suspenso: { label: "Suspenso", tom: "gold" },
  cancelado: { label: "Cancelado", tom: "neutral" },
} as const;

export const hojeISO = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** Ativo, pagante, com a mensalidade vencida (pago até uma data que já passou, ou nunca pago). */
export const emAtraso = (c: Pick<ClientePlataforma, "situacao" | "pagoAte" | "valorMensal">) =>
  c.situacao === "ativo" && c.valorMensal > 0 && (!c.pagoAte || c.pagoAte < hojeISO());

/** Dia `dia` do mês (a, m), limitado ao último dia do mês. m pode passar de 12. */
function vencimento(a: number, m: number, dia: number) {
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1, Math.min(dia, ultimo))).toISOString().slice(0, 10);
}

/**
 * Novo "pago até" ao registrar uma mensalidade: em dia, avança um mês a partir do atual;
 * em atraso (ou nunca pago), cobre até o próximo vencimento a partir de hoje.
 */
export function proximoPagoAte(pagoAte: string, dia: number) {
  const hoje = hojeISO();
  if (pagoAte && pagoAte >= hoje) {
    const [a, m] = pagoAte.split("-").map(Number) as [number, number];
    return vencimento(a, m + 1, dia);
  }
  const [a, m] = hoje.split("-").map(Number) as [number, number];
  const este = vencimento(a, m, dia);
  return este >= hoje ? este : vencimento(a, m + 1, dia);
}

export const dataBR = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");
