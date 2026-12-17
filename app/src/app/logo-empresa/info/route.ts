import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { identidade } from "@/lib/identidade";
import { UPLOAD_DIR } from "@/lib/uploads";

// Nome da empresa e "assinatura" da marca (nome + logo) para o build do app Android (workflow app-android.yml):
// quando o cliente troca o nome ou o logo, o app é gerado de novo com o nome e o ícone novos. Público.
export const dynamic = "force-dynamic";

export async function GET() {
  const id = await identidade();
  const logo = id.logoArquivo ? await readFile(`${UPLOAD_DIR}/${id.logoArquivo}`).catch(() => null) : null;
  const assinatura = createHash("sha256").update(id.nome).update(logo ?? "").digest("hex").slice(0, 16);
  return Response.json({ nome: id.nome, assinatura }, { headers: { "Cache-Control": "no-store" } });
}
