import { requireUser } from "@/lib/auth";
import { concluirCodigo, pedidoDoCodigo } from "@/lib/marketplaces/magalu-login";

// Reconexão do Magalu concluída pelo navegador de quem acabou de autorizar: o login do Magalu recusa o
// servidor, então o navegador envia a troca do código ao id.magalu.com e devolve a resposta aqui.
// Só para o mesmo usuário que autorizou, e só nos 10 min do código.
export async function GET() {
  const u = await requireUser();
  const p = await pedidoDoCodigo();
  if (!p || p.usuario !== u.sub) return Response.json({ erro: "Nenhuma autorização do Magalu aguardando. Clique em Conectar de novo." });
  return Response.json({ marca: p.marca, corpo: p.corpo }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const u = await requireUser();
  const p = await pedidoDoCodigo();
  if (!p || p.usuario !== u.sub) return Response.json({ erro: "Nenhuma autorização do Magalu aguardando. Clique em Conectar de novo." });
  const b = (await req.json()) as { marca: string; status: number; resposta: string };
  return Response.json(await concluirCodigo(b));
}
