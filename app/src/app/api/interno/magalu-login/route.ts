import { chamadaInterna } from "@/lib/interno";
import { concluirCodigo, guardarRenovacao, pedidoDoCodigo, pedidosRenovacao } from "@/lib/marketplaces/magalu-login";

// O login do Magalu (id.magalu.com) bloqueia o endereço da VM. O workflow "Login do Magalu" (GitHub Actions)
// renova o acesso por fora: pede aqui o corpo da renovação (etapa=pedir), envia ao id.magalu.com e devolve
// a resposta (etapa=guardar). Também conclui uma reconexão pendente (etapa=guardar-codigo).
export async function POST(req: Request) {
  if (!chamadaInterna(req)) return Response.json({ erro: "Não autorizado" }, { status: 401 });
  const u = new URL(req.url);
  const etapa = u.searchParams.get("etapa");
  if (etapa === "pedir") {
    const p = await pedidoDoCodigo();
    return Response.json({ contas: await pedidosRenovacao("o GitHub", u.searchParams.get("forcar") === "1"), codigo: p ? { marca: p.marca, corpo: p.corpo } : null });
  }
  if (etapa === "guardar-codigo") return Response.json(await concluirCodigo(await req.json()));
  if (etapa === "guardar") return Response.json(await guardarRenovacao(await req.json(), "o GitHub"));
  return Response.json({ erro: "etapa inválida" }, { status: 400 });
}
