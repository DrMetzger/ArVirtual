/**
 * Cores do painel com contraste garantido (WCAG): o cliente escolhe a cor principal e a de destaque,
 * e o sistema deriva o resto. Cor clara demais vira texto escuro por cima (e vice-versa); onde a cor é
 * usada como texto/realce, ela é escurecida ou clareada até ficar legível sobre o fundo.
 * Sem "server-only": roda também na prévia ao vivo de Configurações › Aparência.
 */

export type Paleta = { id: string; nome: string; principal: string; destaque: string };

export const PALETAS: Paleta[] = [
  { id: "arvirtual", nome: "ArVirtual (azul e dourado)", principal: "#1a5f9e", destaque: "#d4af37" },
  { id: "petroleo", nome: "Petróleo e laranja", principal: "#1b78a8", destaque: "#f08c1c" },
  { id: "oceano", nome: "Oceano", principal: "#0b5cad", destaque: "#22c3e6" },
  { id: "esmeralda", nome: "Esmeralda", principal: "#0f7a55", destaque: "#9be15d" },
  { id: "floresta", nome: "Floresta e mostarda", principal: "#2f5d34", destaque: "#e0b12b" },
  { id: "vinho", nome: "Vinho e rosé", principal: "#8a1c3b", destaque: "#f2a7b8" },
  { id: "rubi", nome: "Vermelho rubi", principal: "#c0262d", destaque: "#ffc145" },
  { id: "coral", nome: "Coral", principal: "#e4572e", destaque: "#ffd166" },
  { id: "roxo", nome: "Roxo e lilás", principal: "#5b2a9e", destaque: "#c9a7ff" },
  { id: "rosa", nome: "Rosa pink", principal: "#c2186b", destaque: "#ffb3d1" },
  { id: "grafite", nome: "Grafite e amarelo", principal: "#2e3440", destaque: "#f5c400" },
  { id: "chocolate", nome: "Café e caramelo", principal: "#6b4226", destaque: "#e6a85c" },
];

const HEX = /^#[0-9a-fA-F]{6}$/;
type RGB = [number, number, number];

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
const mistura = (a: string, b: string, t: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return hex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as RGB);
};

function luminancia(cor: string) {
  const [r, g, b] = rgb(cor).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste entre duas cores (1 a 21). Texto normal pede 4,5; botões, ícones e texto grande, 3. */
export function contraste(a: string, b: string) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

const BRANCO = "#ffffff";
const ESCURO = "#0b1526";

/** Texto que fica legível por cima da cor: branco ou quase preto, o que contrastar mais. */
export const textoSobre = (cor: string) => (contraste(cor, BRANCO) >= contraste(cor, ESCURO) ? BRANCO : ESCURO);

/** Escurece (fundo claro) ou clareia (fundo escuro) a cor só o necessário para chegar ao contraste mínimo. */
export function legivel(cor: string, fundo: string, minimo: number) {
  if (contraste(cor, fundo) >= minimo) return cor;
  const alvo = luminancia(fundo) > 0.4 ? "#000000" : BRANCO;
  for (let t = 0.05; t <= 1; t += 0.05) {
    const c = mistura(cor, alvo, t);
    if (contraste(c, fundo) >= minimo) return c;
  }
  return alvo;
}

/**
 * Fundo de botão/selo com texto por cima: escolhe branco ou escuro e, se a cor for "meio-termo"
 * (nenhum dos dois chega a 4,5:1), afasta o tom do texto até chegar.
 */
export function botao(cor: string): { fundo: string; texto: string } {
  const texto = textoSobre(cor);
  return { fundo: legivel(cor, texto, 4.5), texto };
}

export const corValida = (c: string | null | undefined, padrao: string) => (c && HEX.test(c) ? c.toLowerCase() : padrao);

/** Fundos fixos dos temas (os mesmos do globals.css), usados para medir o contraste. */
const FUNDO_CLARO = "#ffffff";
const FUNDO_ESCURO = "#0b1730";
const MENU_BASE = "#050d1c";

export type Tema = {
  claro: Record<string, string>;
  escuro: Record<string, string>;
  /** Avisos do que foi ajustado, para mostrar na prévia. */
  ajustes: string[];
};

/** Variáveis de cor de cada tema a partir das duas cores da marca, sempre com contraste suficiente. */
export function temaDaMarca(principal: string, destaque: string): Tema {
  const ajustes: string[] = [];
  // Tema claro: botões na cor principal; realces (texto "dourado") na cor de destaque.
  const bc = botao(legivel(principal, FUNDO_CLARO, 3));
  const botaoClaro = bc.fundo;
  if (contraste(principal, FUNDO_CLARO) < 3) ajustes.push("A cor principal é clara demais para botões em fundo branco: usamos um tom mais escuro dela.");
  // Texto "de destaque" no fundo branco: escurecido só o necessário (silencioso, é o normal para dourado/amarelo).
  const realceClaro = legivel(destaque, FUNDO_CLARO, 4.5);
  const gc = botao(realceClaro);
  // Menu: sempre escuro (mistura da principal com azul-noite), com letras claras.
  const menu = mistura(principal, MENU_BASE, 0.68);
  const menuAtivo = legivel(mistura(destaque, BRANCO, 0.18), menu, 4.5);
  // Tema escuro: botões e realces na cor de destaque, clareada se for escura demais para o fundo escuro.
  const be = botao(legivel(destaque, FUNDO_ESCURO, 3));
  const botaoEscuro = be.fundo;
  if (contraste(destaque, FUNDO_ESCURO) < 3) ajustes.push("A cor de destaque é escura demais para o tema escuro: usamos um tom mais claro dela.");
  const realceEscuro = legivel(mistura(destaque, BRANCO, 0.18), FUNDO_ESCURO, 4.5);
  const ge = botao(realceEscuro);
  return {
    claro: {
      "--marca": principal,
      "--destaque": destaque,
      "--primary": botaoClaro,
      "--primary-strong": mistura(botaoClaro, "#000000", 0.3),
      "--primary-fg": bc.texto,
      "--ring": botaoClaro,
      "--gold": gc.fundo,
      "--destaque-claro": menuAtivo,
      // Texto por cima de bg-gold (botões e selos de destaque).
      "--texto-destaque": gc.texto,
      "--sidebar": menu,
      "--sidebar-active": "#ffffff",
    },
    escuro: {
      "--primary": botaoEscuro,
      "--primary-strong": realceEscuro,
      "--primary-fg": be.texto,
      "--ring": botaoEscuro,
      "--gold": ge.fundo,
      "--destaque-claro": realceEscuro,
      "--texto-destaque": ge.texto,
      "--sidebar": mistura(principal, "#02060f", 0.9),
      "--sidebar-active": legivel(realceEscuro, mistura(principal, "#02060f", 0.9), 4.5),
    },
    ajustes,
  };
}

/** CSS injetado no layout raiz, por cima das cores padrão do globals.css. */
export function cssDoTema(principal: string, destaque: string) {
  const t = temaDaMarca(principal, destaque);
  const bloco = (v: Record<string, string>) => Object.entries(v).map(([k, x]) => `${k}:${x}`).join(";");
  return `html:root{${bloco(t.claro)}}html[data-theme="dark"]{${bloco(t.escuro)}}`;
}
