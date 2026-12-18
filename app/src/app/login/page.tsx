import type { Metadata } from "next";
import { Direitos } from "@/components/direitos";
import { MarcaEmpresa } from "@/components/marca-empresa";
import { dadosMarca, identidade } from "@/lib/identidade";
import { Alert } from "@/components/ui";
import { ThemeToggle } from "@/components/ui/client";
import { headers } from "next/headers";
import { BaixarApp } from "@/components/baixar-app";
import { appDesatualizado, dentroDoApp, infoApp } from "@/lib/app-android";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ de?: string; expirou?: string; senha?: string }> }) {
  const { de, expirou, senha } = await searchParams;
  const ua = (await headers()).get("user-agent");
  // App antigo nem chega a entrar: vai direto para a tela de atualização.
  if (await appDesatualizado(ua)) redirect("/atualizar-app");
  const app = dentroDoApp(ua) ? null : await infoApp();
  const [marca, id] = await Promise.all([dadosMarca(), identidade()]);
  return (
    <main className="relative grid min-h-dvh lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-sidebar p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="bg-grid absolute inset-0 opacity-[0.07]" aria-hidden />
        <div
          className="absolute -right-32 -top-32 size-[28rem] rounded-full bg-[var(--destaque)]/20 blur-3xl"
          aria-hidden
        />
        <div className="absolute -bottom-40 -left-20 size-[26rem] rounded-full bg-[var(--marca)]/40 blur-3xl" aria-hidden />
        <MarcaEmpresa marca={marca} tamanho="lg" escuro className="relative" />
        <div className="relative max-w-md">
          <h1 className="font-display text-4xl font-extrabold leading-tight">
            Do <span className="text-[var(--destaque-claro)]">filamento</span> à <span className="text-[var(--destaque-claro)]">nota fiscal</span>.
          </h1>
          <p className="mt-4 text-[#c9d6e8]">
            Catálogo, clientes, matriz fiscal, NF-e e anúncios em Mercado Livre, Shopee e Magalu num só lugar, com IA para ajudar no
            dia a dia.
          </p>
          <div className="mt-8 flex gap-2">
            {["#ffe600", "#ee4d2d", "#0086ff"].map((c) => (
              <span key={c} className="h-1.5 w-10 rounded-full" style={{ background: c }} />
            ))}
            <span className="h-1.5 w-10 rounded-full bg-[#ef4b51]" />
          </div>
        </div>
        <p className="relative text-xs text-[#9fb0c8]">{id.cidade ? `${id.cidade} · ${id.uf}` : marca.nome}</p>
      </section>

      <section className="relative flex items-center justify-center p-6 pb-16">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-sm">
          <MarcaEmpresa marca={marca} className="mb-8 lg:hidden" />
          <h2 className="text-2xl font-extrabold">Entrar</h2>
          <p className="mb-6 mt-1 text-sm text-muted">Use o e-mail e a senha cadastrados.</p>
          {senha === "ok" ? (
            <div className="mb-4">
              <Alert tone="green">Senha nova salva. Entre com ela.</Alert>
            </div>
          ) : null}
          {expirou ? (
            <div className="mb-4">
              <Alert tone="gold">A verificação expirou. Entre de novo para receber outro código.</Alert>
            </div>
          ) : null}
          <LoginForm redirectTo={de && de.startsWith("/") && !de.startsWith("//") ? de : "/"} />
          {app ? <BaixarApp info={app} className="mt-8" /> : null}
        </div>
        {dentroDoApp(ua) ? null : <Direitos className="absolute inset-x-0 bottom-4 px-6" />}
      </section>
    </main>
  );
}
