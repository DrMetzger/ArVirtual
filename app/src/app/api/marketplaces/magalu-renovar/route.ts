import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { guardarRenovacao, pedidosRenovacao } from "@/lib/marketplaces/magalu-login";

// Renovação do acesso ao Magalu feita pelo navegador de um administrador com o ERP aberto
// (o login do Magalu recusa o servidor). Ver lib/marketplaces/magalu-login.ts.
async function admin() {
  const s = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  return s?.papel === "admin";
}

export async function GET() {
  if (!(await admin())) return Response.json({ contas: [] }, { status: 403 });
  return Response.json({ contas: await pedidosRenovacao("uma tela do ERP") }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  if (!(await admin())) return Response.json({ erro: "Não autorizado" }, { status: 403 });
  return Response.json(await guardarRenovacao(await req.json(), "uma tela do ERP"));
}
