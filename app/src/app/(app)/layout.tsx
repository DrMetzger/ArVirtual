import { cookies, headers } from "next/headers";
import { AvisoConexoes } from "@/components/aviso-conexoes";
import { Direitos } from "@/components/direitos";
import { Sidebar } from "@/components/sidebar";
import { RegistrarAparelho } from "@/components/registrar-aparelho";
import { RenovadorMagalu } from "@/components/renovador-magalu";
import { TabelasResponsivas } from "@/components/tabelas-responsivas";
import { dentroDoApp, infoApp } from "@/lib/app-android";
import { ehDono, requireUser } from "@/lib/auth";
import { dadosMarca } from "@/lib/identidade";
import { COOKIE_MENU } from "@/lib/menu";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const iniciais = user.nome
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const recolhido = (await cookies()).get(COOKIE_MENU)?.value === "recolhido";
  // Atalho para baixar o app Android (some dentro do próprio app).
  const noApp = dentroDoApp((await headers()).get("user-agent"));
  const app = noApp ? null : await infoApp();

  return (
    <div className="min-h-dvh">
      <TabelasResponsivas />
      <RegistrarAparelho />
      {user.papel === "admin" ? <RenovadorMagalu /> : null}
      <Sidebar usuario={{ nome: user.nome, papel: user.papel, iniciais, dono: await ehDono() }} marca={await dadosMarca()} recolhidoInicial={recolhido} appAndroid={app?.versao}>
        <AvisoConexoes />
        {children}
        {noApp ? null : <Direitos className="mt-12 border-t border-border pt-6" />}
      </Sidebar>
    </div>
  );
}
