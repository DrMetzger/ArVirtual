// Mensagens de "conexão pendente" com um marketplace: não são erro do cadastro nem da nota, e as telas mostram
// como aviso (âmbar), não como falha. O ERP retoma sozinho quando a conexão volta.
export const PREFIXO_CONEXAO = "Aguardando a conexão com o ";

export const aguardandoConexao = (msg?: string | null) => Boolean(msg?.startsWith(PREFIXO_CONEXAO));

/** Situação da conta: "" (ok), "instavel" (o login do marketplace recusa o servidor; volta sozinho) ou "reconectar". */
export type SituacaoConta = "" | "instavel" | "reconectar";
