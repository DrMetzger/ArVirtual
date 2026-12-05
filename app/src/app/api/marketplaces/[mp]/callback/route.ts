import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { type Marketplace } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { adapter, callbackUrl, guardarContaConectada } from "@/lib/marketplaces";
import { guardarCodigoPendente } from "@/lib/marketplaces/magalu-login";
import { MarketplaceError } from "@/lib/marketplaces/types";

export async function GET(req: NextRequest, { params }: { params: Promise<{ mp: string }> }) {
  await requireUser();
  const { mp } = await params;
  const base = process.env.APP_URL ?? req.nextUrl.origin;
  const jar = await cookies();
  const esperado = jar.get("arv_oauth")?.value;
  jar.delete("arv_oauth");

  const voltar = (q: string) => NextResponse.redirect(`${base}/marketplaces?${q}`);
  const state = req.nextUrl.searchParams.get("state");
  if (!state || esperado !== `${mp}:${state}`) {
    return voltar(`erro=${encodeURIComponent("Autorização expirada ou inválida. Tente conectar novamente.")}`);
  }

  try {
    const a = adapter(mp);
    const redirectUri = callbackUrl(req.nextUrl.origin, mp as Marketplace);
    try {
      const conta = await a.conectar(req.nextUrl.searchParams, redirectUri);
      await guardarContaConectada(a.id, conta);
      return voltar(`ok=${encodeURIComponent(`${a.nome} conectado: ${conta.nome}. Importando o histórico de pedidos em segundo plano.`)}`);
    } catch (e) {
      // O login do Magalu bloqueia o endereço da VM: a troca do código é concluída pelo GitHub Actions.
      const code = req.nextUrl.searchParams.get("code");
      if (mp === "magalu" && code && e instanceof MarketplaceError && e.bloqueioDeRede) {
        guardarCodigoPendente(code, redirectUri);
        return voltar(`ok=${encodeURIComponent("Autorização do Magalu recebida. O login do Magalu bloqueia o servidor, então a conexão é concluída por outro caminho em instantes; recarregue a página em 1 minuto.")}`);
      }
      throw e;
    }
  } catch (e) {
    return voltar(`erro=${encodeURIComponent((e as Error).message)}`);
  }
}
