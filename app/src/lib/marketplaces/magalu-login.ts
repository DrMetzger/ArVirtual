import "server-only";

// Código de autorização do Magalu que o servidor não conseguiu trocar (o id.magalu.com bloqueia a VM).
// Fica só na memória por 10 min, até o workflow "Login do Magalu" buscá-lo.
type Pendente = { code: string; redirectUri: string; em: number };
const g = globalThis as typeof globalThis & { __codigoMagalu?: Pendente | null };

export function guardarCodigoPendente(code: string, redirectUri: string) {
  g.__codigoMagalu = { code, redirectUri, em: Date.now() };
}

export function codigoPendente() {
  const p = g.__codigoMagalu;
  return p && Date.now() - p.em < 10 * 60_000 ? p : null;
}

export function limparCodigoPendente() {
  g.__codigoMagalu = null;
}
