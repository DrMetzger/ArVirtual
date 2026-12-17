import { NextResponse, type NextRequest } from "next/server";
import { precisaRenovar, SESSION_COOKIE, sessionCookieOptions, signSession, verifySession } from "@/lib/session";

// Checagem otimista: sem sessão válida, manda para o login.
// A autorização de verdade acontece em requireUser() nas páginas, ações e rotas.
export async function proxy(req: NextRequest) {
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  // /login e /login/verificar (código da verificação em duas etapas) são públicas.
  const isLogin = req.nextUrl.pathname === "/login" || req.nextUrl.pathname.startsWith("/login/");
  // Termos e privacidade são públicos (links mostrados pelos marketplaces no consentimento).
  if (["/termos", "/privacidade"].includes(req.nextUrl.pathname)) return NextResponse.next();
  // Download do app Android: oferecido na tela de login, antes de entrar.
  if (["/baixar/android", "/bloqueado", "/atualizar-app"].includes(req.nextUrl.pathname)) return NextResponse.next();

  if (!session && !isLogin) {
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ erro: "Não autenticado" }, { status: 401 });
    }
    const url = new URL("/login", req.url);
    url.searchParams.set("de", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  if (session && isLogin) return NextResponse.redirect(new URL("/", req.url));
  const res = NextResponse.next();
  if (session && precisaRenovar(session)) res.cookies.set(SESSION_COOKIE, await signSession(session), sessionCookieOptions);
  return res;
}

export const config = {
  // Fora: arquivos estáticos, imagens de produto (públicas p/ marketplaces), a checagem de saúde e as
  // rotas internas (chamadas pelo próprio servidor, com chave própria) e os avisos dos marketplaces.
  matcher: ["/((?!_next/|api/health|api/interno/|api/marketplaces/[^/]+/notificacoes|uploads/|marcas/|favicon.ico|icon.png|apple-icon.png|app-android.png|logo).*)"],
};
