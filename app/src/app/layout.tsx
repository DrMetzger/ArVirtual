import type { Metadata, Viewport } from "next";
import "./globals.css";

// Nome e ícone da empresa cliente (Configurações › Empresa). Sem banco (build), usa um nome neutro.
export async function generateMetadata(): Promise<Metadata> {
  const { identidade } = await import("@/lib/identidade");
  const nome = process.env.DATABASE_URL ? (await identidade()).nome : "Gestão";
  return {
    title: { default: nome, template: `%s · ${nome}` },
    description: `Gestão de produtos, clientes, fiscal e marketplaces da ${nome}.`,
    robots: { index: false, follow: false },
    icons: { icon: "/logo-empresa", apple: "/logo-empresa", shortcut: "/logo-empresa" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1a5f9e" },
    { media: "(prefers-color-scheme: dark)", color: "#06112a" },
  ],
};

// Aplica o tema salvo antes da pintura, evitando o "piscar" do tema errado.
const themeScript = `(function(){try{var t=localStorage.getItem("arv-theme");if(!t)t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Cores da marca do cliente (Configurações › Empresa) por cima das padrão do globals.css.
  let cores = "";
  if (process.env.DATABASE_URL) {
    const { identidade } = await import("@/lib/identidade");
    const id = await identidade();
    cores = `html:root{--marca:${id.corPrincipal};--destaque:${id.corDestaque}}`;
  }
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {cores ? <style dangerouslySetInnerHTML={{ __html: cores }} /> : null}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Montserrat:wght@600;700;800&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
