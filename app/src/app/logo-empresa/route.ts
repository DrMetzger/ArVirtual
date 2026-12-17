import { readFile } from "node:fs/promises";
import { identidade, iniciaisDe } from "@/lib/identidade";
import { UPLOAD_DIR } from "@/lib/uploads";

// Ícone do navegador e logo da loja própria: o logo da empresa (Configurações › Empresa),
// ou as iniciais dela num quadrado quando ainda não há logo. Público (aparece antes do login).
export const dynamic = "force-dynamic";

export async function GET() {
  const id = await identidade();
  if (id.logoArquivo && /^[\w.-]+$/.test(id.logoArquivo)) {
    const dados = await readFile(`${UPLOAD_DIR}/${id.logoArquivo}`).catch(() => null);
    if (dados) {
      return new Response(new Uint8Array(dados), {
        headers: { "Content-Type": id.logoArquivo.endsWith(".png") ? "image/png" : "image/jpeg", "Cache-Control": "public, max-age=300" },
      });
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${id.corPrincipal}"/><text x="32" y="42" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${iniciaisDe(id.nome).replace(/[<&>]/g, "")}</text></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=300" } });
}
