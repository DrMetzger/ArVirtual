import "server-only";
import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { appDesatualizado } from "./app-android";
import { aparelhoBloqueado, idDoAparelho } from "./aparelhos";
import { db } from "@/db";
import { usuarios } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "./session";

/** Sessão atual; redireciona para o login se não houver. Use em toda página/ação protegida. */
export const requireUser = cache(async () => {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect("/login");
  // Celular bloqueado em Configurações › Aparelhos perde o acesso na hora (até com a sessão aberta).
  const ua = (await headers()).get("user-agent");
  if (await aparelhoBloqueado(idDoAparelho(ua))) redirect("/bloqueado");
  // App do celular numa versão antiga: não usa o sistema até atualizar.
  if (await appDesatualizado(ua)) redirect("/atualizar-app");
  return session;
});

export async function requireAdmin() {
  const user = await requireUser();
  if (user.papel !== "admin") throw new Error("Apenas administradores podem fazer isso.");
  return user;
}

/** E-mail do dono da plataforma ArVirtual (o único que vê a área /admin). */
const emailDono = () => (process.env.ADMIN_EMAIL?.trim() || "kleber@arvirtual.com.br").toLowerCase();

/** O usuário logado é o dono da plataforma? (administrador com o e-mail do dono) */
export const ehDono = cache(async () => {
  const user = await requireUser();
  if (user.papel !== "admin") return false;
  const u = await db.query.usuarios.findFirst({ where: eq(usuarios.id, user.sub), columns: { email: true } });
  return u?.email.toLowerCase() === emailDono();
});

/** Área administrativa da plataforma: para qualquer outra pessoa, a página simplesmente não existe. */
export async function requireDono() {
  const user = await requireUser();
  if (!(await ehDono())) notFound();
  return user;
}
