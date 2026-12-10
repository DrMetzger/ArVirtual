import { cookies } from "next/headers";
import { aparelhoBloqueado } from "@/lib/aparelhos";
import { guardarRenovacao } from "@/lib/marketplaces/magalu-login";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/** Resposta do id.magalu.com à renovação feita pelo app Android (pedida em /api/aparelhos/novidades). */
export async function POST(req: Request) {
  const corpo = (await req.json().catch(() => null)) as { aparelho?: string; id: number; marca: string; status: number; resposta: string } | null;
  if (!corpo?.marca) return Response.json({ erro: "Dados inválidos." }, { status: 400 });
  if (corpo.aparelho && (await aparelhoBloqueado(corpo.aparelho))) return Response.json({ erro: "Aparelho bloqueado." }, { status: 403 });
  const sessao = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (sessao?.papel !== "admin") return Response.json({ erro: "Não autorizado" }, { status: 401 });
  return Response.json(await guardarRenovacao(corpo, "o app do celular"));
}
