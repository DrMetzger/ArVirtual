import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { cookies } from "next/headers";
import { NOME_VALIDO, PASTA_BACKUPS } from "@/lib/backups";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// Download de um backup (somente administradores), para guardar uma cópia fora do servidor.
export async function GET(_req: Request, { params }: { params: Promise<{ nome: string }> }) {
  const s = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (s?.papel !== "admin") return new Response("Somente administradores podem baixar backups.", { status: 403 });
  const { nome } = await params;
  if (!PASTA_BACKUPS || !NOME_VALIDO.test(nome)) return new Response("Backup não encontrado.", { status: 404 });
  const arquivo = path.join(PASTA_BACKUPS, nome);
  const info = await stat(arquivo).catch(() => null);
  if (!info) return new Response("Backup não encontrado.", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(arquivo)) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(info.size),
      "Content-Disposition": `attachment; filename="arvirtual_${nome}"`,
      "Cache-Control": "no-store",
    },
  });
}
