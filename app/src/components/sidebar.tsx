"use client";

import {
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  Landmark,
  Wallet,
  FileInput,
  Printer,
  Spool,
  Truck,
  ChevronDown,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  Users,
  X,
  type LucideIcon,
  TrendingUp,
  Clapperboard,
  Link2,
  BarChart3,
  Wrench,
  Smartphone, Film, Radar, ScanSearch, Tags, Percent, Box } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/app/login/actions";
import { MarcaEmpresa, type DadosMarca } from "@/components/marca-empresa";
import { ThemeToggle } from "@/components/ui/client";
import { COOKIE_MENU } from "@/lib/menu";
import { cn } from "@/lib/utils";

/** `imagem`: ícone da marca (marketplaces) no lugar do ícone de linha; `selo`: etiqueta ao lado (ex.: "em breve"). */
type Item = { href: string; label: string; icon: LucideIcon; imagem?: string; selo?: string };
type Grupo = { label: string; icon: LucideIcon; itens: Item[] };

// Módulos do backoffice, cada um no seu grupo.
const NAV: (Item | Grupo)[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/modelos3d", label: "Modelos 3D", icon: Box },
  {
    label: "Cadastros",
    icon: FolderOpen,
    itens: [
      { href: "/produtos", label: "Produtos", icon: Package },
      { href: "/categorias", label: "Categorias", icon: Tags },
      { href: "/clientes", label: "Clientes", icon: Users },
      { href: "/compras/fornecedores", label: "Fornecedores", icon: Truck },
      { href: "/fiscal", label: "Matriz fiscal", icon: Scale },
    ],
  },
  {
    label: "Vendas",
    icon: ShoppingCart,
    itens: [
      { href: "/pedidos", label: "Pedidos", icon: ShoppingCart },
      { href: "/notas", label: "Notas fiscais", icon: FileText },
    ],
  },
  {
    // Cada marketplace no seu lugar, com tudo o que a API dele oferece.
    label: "Marketplaces",
    icon: Store,
    itens: [
      { href: "/marketplaces/raio-x", label: "Raio-X dos anúncios", icon: ScanSearch },
      { href: "/marketplaces/taxas", label: "Taxas e contratos", icon: Percent },
      { href: "/marketplaces", label: "Visão geral", icon: Store },
      { href: "/marketplaces/mercadolivre", label: "Mercado Livre", icon: Store, imagem: "/marcas/mercadolivre-icone.png" },
      { href: "/marketplaces/shopee", label: "Shopee", icon: Store, imagem: "/marcas/shopee-icone.png" },
      { href: "/marketplaces/magalu", label: "Magalu", icon: Store, imagem: "/marcas/magalu-icone.png" },
      { href: "/marketplaces/tiktok", label: "TikTok Shop", icon: Store, imagem: "/marcas/tiktok-icone.png" },
      { href: "/marketplaces/anuncios", label: "Vincular anúncios", icon: Link2 },
    ],
  },
  {
    label: "Compras",
    icon: Truck,
    itens: [{ href: "/compras/notas", label: "Notas de entrada", icon: FileInput }],
  },
  {
    label: "Estoque",
    icon: Boxes,
    itens: [
      { href: "/estoque", label: "Produtos acabados", icon: Package },
      { href: "/estoque/filamentos", label: "Filamentos", icon: Spool },
      { href: "/estoque/producao", label: "Produção", icon: Printer },
    ],
  },
  {
    label: "Financeiro",
    icon: Wallet,
    itens: [
      { href: "/financeiro", label: "Visão geral", icon: Wallet },
      { href: "/financeiro/receber", label: "Contas a receber", icon: ArrowDownCircle },
      { href: "/financeiro/pagar", label: "Contas a pagar", icon: ArrowUpCircle },
      { href: "/financeiro/contas", label: "Contas bancárias", icon: Landmark },
    ],
  },
  {
    label: "Análises",
    icon: BarChart3,
    itens: [
      { href: "/analises", label: "Análise de vendas", icon: BarChart3 },
      { href: "/sentinela", label: "Sentinela de mercado", icon: Radar },
      { href: "/sentinela/concorrencia", label: "Concorrência por produto", icon: Users },
      { href: "/pesquisa", label: "Pesquisa manual", icon: TrendingUp },
    ],
  },
  {
    label: "Ferramentas",
    icon: Wrench,
    itens: [
      { href: "/assistente", label: "Assistente IA", icon: Sparkles },
      { href: "/videos", label: "Conversor de vídeo", icon: Clapperboard },
      { href: "/videos/galeria", label: "Galeria de vídeos", icon: Film },
    ],
  },
];
const CONFIGURACOES: Item = { href: "/configuracoes", label: "Configurações", icon: Settings };

export type Usuario = { nome: string; papel: string; iniciais: string; dono?: boolean };
const ADMIN: Item = { href: "/admin", label: "Admin da plataforma", icon: ShieldCheck };

const TODOS = NAV.flatMap((n) => ("itens" in n ? n.itens : [n])).map((i) => i.href);
const casa = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
// O item mais específico vence: em /estoque/filamentos, "Filamentos" fica ativo e "Produtos acabados" não.
const ativo = (pathname: string, href: string) => casa(pathname, href) && !TODOS.some((h) => h.length > href.length && h.startsWith(href) && casa(pathname, h));

function Brand({ marca, recolhido }: { marca: DadosMarca; recolhido?: boolean }) {
  return (
    <Link href="/" className={cn("flex min-w-0 items-center", recolhido ? "justify-center" : "pr-5 pl-2")} title={marca.nome}>
      <MarcaEmpresa marca={marca} escuro soLogo={recolhido} />
    </Link>
  );
}

function Link_({ item, recolhido, sub, onNavigate }: { item: Item; recolhido?: boolean; sub?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const on = ativo(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      title={recolhido ? item.label : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-xl py-2.5 text-sm font-medium transition-colors",
        recolhido ? "justify-center px-0" : sub ? "pr-3 pl-10" : "px-3",
        on ? "bg-white/8 text-sidebar-active" : "text-sidebar-fg hover:bg-white/5 hover:text-white",
      )}
    >
      {on && !sub ? <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-[#ef4b51]" /> : null}
      {item.imagem ? (
        <img src={item.imagem} alt="" className={cn("shrink-0 rounded bg-white object-contain p-px", sub ? "size-4" : "size-[18px]", !on && "opacity-80 group-hover:opacity-100")} />
      ) : (
        <Icon className={cn(sub ? "size-4" : "size-[18px]", on ? "text-[var(--destaque-claro)]" : "opacity-70 group-hover:opacity-100")} />
      )}
      {recolhido ? null : item.label}
      {!recolhido && item.selo ? <span className="ml-auto rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-sidebar-fg">{item.selo}</span> : null}
    </Link>
  );
}

function GrupoNav({ grupo, recolhido, onNavigate }: { grupo: Grupo; recolhido?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const dentro = grupo.itens.some((i) => ativo(pathname, i.href));
  const [aberto, setAberto] = useState(dentro);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (dentro) setAberto(true);
  }, [dentro]);
  // Recolhido, o grupo abre como menu flutuante: fecha ao navegar ou clicar fora.
  useEffect(() => {
    if (recolhido) setAberto(false);
  }, [recolhido, pathname]);
  useEffect(() => {
    if (!recolhido || !aberto) return;
    const fora = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [recolhido, aberto]);

  const Icon = grupo.icon;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        title={recolhido ? grupo.label : undefined}
        aria-expanded={aberto}
        className={cn(
          "group relative flex w-full items-center gap-3 rounded-xl py-2.5 text-sm font-medium transition-colors",
          recolhido ? "justify-center px-0" : "px-3",
          dentro ? "text-sidebar-active" : "text-sidebar-fg hover:bg-white/5 hover:text-white",
          dentro && recolhido && "bg-white/8",
        )}
      >
        {dentro ? <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-[#ef4b51]" /> : null}
        <Icon className={cn("size-[18px]", dentro ? "text-[var(--destaque-claro)]" : "opacity-70 group-hover:opacity-100")} />
        {recolhido ? null : (
          <>
            <span className="flex-1 text-left">{grupo.label}</span>
            <ChevronDown className={cn("size-4 opacity-60 transition-transform", aberto && "rotate-180")} />
          </>
        )}
      </button>

      {recolhido ? (
        aberto ? (
          <div className="absolute top-0 left-full z-50 ml-3 w-52 rounded-xl border border-white/10 bg-sidebar p-2 shadow-2xl">
            <p className="px-3 pt-1 pb-2 text-[10px] font-semibold tracking-[0.2em] text-[var(--destaque-claro)] uppercase">{grupo.label}</p>
            {grupo.itens.map((i) => (
              <Link_ key={i.href} item={i} onNavigate={onNavigate} />
            ))}
          </div>
        ) : null
      ) : (
        <div className={cn("grid overflow-hidden transition-all duration-200", aberto ? "mt-1 grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className="grid min-h-0 gap-1">
            {grupo.itens.map((i) => (
              <Link_ key={i.href} item={i} sub onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function NavLinks({ recolhido, onNavigate }: { recolhido?: boolean; onNavigate?: () => void }) {
  return (
    <nav className="mt-8 grid gap-1">
      {NAV.map((n) =>
        "itens" in n ? (
          <GrupoNav key={n.label} grupo={n} recolhido={recolhido} onNavigate={onNavigate} />
        ) : (
          <Link_ key={n.href} item={n} recolhido={recolhido} onNavigate={onNavigate} />
        ),
      )}
    </nav>
  );
}

function Rodape({ usuario, recolhido, onNavigate, appAndroid, className }: { usuario: Usuario; recolhido?: boolean; onNavigate?: () => void; appAndroid?: string; className?: string }) {
  return (
    <div className={cn("mt-auto grid gap-2", className)}>
      {appAndroid ? (
        // Download do APK (link comum: é um arquivo, não uma página).
        <a
          href="/baixar/android"
          title={`Baixar o app Android (versão ${appAndroid})`}
          className={cn(
            "group flex items-center gap-3 rounded-xl py-2.5 text-sm font-medium text-sidebar-fg transition-colors hover:bg-white/5 hover:text-white",
            recolhido ? "justify-center px-0" : "px-3",
          )}
        >
          <Smartphone className="size-[18px] text-[var(--destaque-claro)] opacity-90 group-hover:opacity-100" />
          {recolhido ? null : (
            <span className="flex-1">
              App Android <span className="text-xs text-sidebar-fg/70">v{appAndroid}</span>
            </span>
          )}
        </a>
      ) : null}
      {usuario.dono ? <Link_ item={ADMIN} recolhido={recolhido} onNavigate={onNavigate} /> : null}
      <Link_ item={CONFIGURACOES} recolhido={recolhido} onNavigate={onNavigate} />
      <div className={cn("flex items-center gap-3 rounded-xl bg-white/5", recolhido ? "flex-col p-2" : "p-3")}>
        <div
          className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--destaque)] text-sm font-bold text-[var(--texto-destaque)]"
          title={recolhido ? `${usuario.nome} (${usuario.papel})` : undefined}
        >
          {usuario.iniciais}
        </div>
        {recolhido ? null : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white" title={usuario.nome}>
              {usuario.nome.split(" ")[0]}
            </p>
            <p className="text-xs capitalize text-sidebar-fg">{usuario.papel}</p>
          </div>
        )}
        <ThemeToggle className="border-white/10 bg-transparent text-white hover:text-[var(--destaque-claro)]" />
        <form action={logout}>
          <button type="submit" className="grid size-9 place-items-center rounded-lg text-sidebar-fg hover:text-[#ef4b51]" title="Sair">
            <LogOut className="size-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

export function Sidebar({
  usuario,
  marca,
  recolhidoInicial,
  appAndroid,
  children,
}: {
  usuario: Usuario;
  /** Logo e nome da empresa cliente (Configurações › Empresa). */
  marca: DadosMarca;
  recolhidoInicial: boolean;
  /** Versão do APK disponível para baixar (vazio dentro do próprio app ou sem APK). */
  appAndroid?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [recolhido, setRecolhido] = useState(recolhidoInicial);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  function alternar() {
    const novo = !recolhido;
    setRecolhido(novo);
    document.cookie = `${COOKIE_MENU}=${novo ? "recolhido" : "aberto"}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <>
      {/* Desktop */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col bg-sidebar transition-[width] duration-200 lg:flex",
          recolhido ? "w-[76px] px-3 py-4" : "w-64 p-4",
        )}
      >
        <Brand marca={marca} recolhido={recolhido} />
        <button
          type="button"
          onClick={alternar}
          className="absolute top-6 -right-3 grid size-6 place-items-center rounded-full border border-white/15 bg-sidebar text-sidebar-fg shadow-md hover:text-[var(--destaque-claro)]"
          title={recolhido ? "Expandir menu" : "Recolher menu"}
          aria-label={recolhido ? "Expandir menu" : "Recolher menu"}
        >
          {recolhido ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
        </button>
        <NavLinks recolhido={recolhido} />
        <Rodape usuario={usuario} recolhido={recolhido} appAndroid={appAndroid} />
      </aside>

      {/* Mobile */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-sidebar px-4 lg:hidden">
        <Brand marca={marca} />
        <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-lg text-white" aria-label="Abrir menu">
          <Menu className="size-5" />
        </button>
      </header>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute top-0 left-0 flex h-dvh w-72 flex-col overflow-y-auto bg-sidebar p-4 pb-[max(5rem,calc(env(safe-area-inset-bottom)+1rem))]">
            <div className="flex items-center justify-between">
              <Brand marca={marca} />
              <button type="button" onClick={() => setOpen(false)} className="text-white" aria-label="Fechar menu">
                <X className="size-5" />
              </button>
            </div>
            <NavLinks onNavigate={() => setOpen(false)} />
            {/* No celular o rodapé (Configurações, sair) vem logo após o menu: no fim da tela ele ficava atrás da barra do Android. */}
            <Rodape usuario={usuario} onNavigate={() => setOpen(false)} appAndroid={appAndroid} className="mt-6" />
          </aside>
        </div>
      ) : null}

      <main className={cn("px-4 py-6 transition-[margin] duration-200 sm:px-8 sm:py-8", recolhido ? "lg:ml-[76px]" : "lg:ml-64")}>
        <div className="mx-auto max-w-[1600px]">{children}</div>
      </main>
    </>
  );
}
