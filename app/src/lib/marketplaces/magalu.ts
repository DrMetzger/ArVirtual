import "server-only";
import { identidade } from "@/lib/identidade";
import { atributosDaCategoria, categoriaMagaluPara, fichaObrigatoria, fichaRegulatoria, REGULATORIO, regulatoriosPadrao } from "./magalu-categoria";
import { getSetting, getSettings } from "@/lib/settings";
import { aplicarCampos, erroPassageiro, USER_AGENT, fotoJpeg, lerResposta, MarketplaceError, PublicacaoPendente, type SituacaoAnuncio, type AnuncioExterno, type MarketplaceAdapter, type Tokens, type DadosRaioX, type ContaComToken } from "./types";

// API aberta do Magalu (https://developers.magalu.com). Login via ID Magalu (OAuth2).
// Escopos e endpoints de seller conforme a documentação pública; confira no portal ao
// criar o app, pois o Magalu libera escopos por conta.
const ID = process.env.MAGALU_ID_URL || "https://id.magalu.com";
const API = process.env.MAGALU_API_URL || "https://api.magalu.com";
// Escopos (developers.magalu.com › APIs › Pedidos / Produtos › overview).
export const MAGALU_SCOPES = [
  "open:order-order-seller:read",
  "open:order-delivery-seller:read",
  "open:order-delivery-seller:write",
  "open:order-invoice-seller:read",
  "open:portfolio-skus-seller:read",
  "open:portfolio-skus-seller:write",
  "open:portfolio-prices-seller:read",
  "open:portfolio-prices-seller:write",
  "open:portfolio-stocks-seller:read",
  "open:portfolio-stocks-seller:write",
].join(" ");
/** Permissão de logística (gerar etiquetas). O client precisa dela antes (idm client add-scope), senão o login recusa. */
export const MAGALU_SCOPES_ETIQUETA = ["open:order-logistics-seller:read", "open:order-logistics-seller:write"].join(" ");

/** Permissão de ler categorias: o ERP escolhe a categoria (fora das reguladas: Anatel, Inmetro...). Também precisa do add-scope. */
export const MAGALU_SCOPES_CATEGORIAS = "open:portfolio-categories-seller:read";

/** Escopos pedidos ao conectar: os de sempre e, se ligados em Configurações, os de etiqueta e de categorias. */
export async function escoposMagalu() {
  const etiquetas = await getSetting("magalu.etiquetas");
  return [MAGALU_SCOPES, etiquetas === "ligado" && MAGALU_SCOPES_ETIQUETA].filter(Boolean).join(" ");
}

async function credenciais() {
  const s = await getSettings(["magalu.clientId", "magalu.clientSecret"]);
  return { clientId: s["magalu.clientId"], clientSecret: s["magalu.clientSecret"] };
}

type TokenResp = { access_token: string; refresh_token: string; expires_in: number; scope?: string };
const toTokens = (t: TokenResp): Tokens => ({
  accessToken: t.access_token,
  refreshToken: t.refresh_token ?? "",
  expiraEm: new Date(Date.now() + (t.expires_in ?? 3600) * 1000),
});

/**
 * Renovação feita fora da VM (o id.magalu.com bloqueia o endereço dela): o GitHub Actions pede o corpo pronto,
 * envia ao id.magalu.com e devolve a resposta, que vira tokens aqui.
 */
export async function corpoRenovacao(refreshToken: string) {
  const { clientId, clientSecret } = await credenciais();
  return new URLSearchParams({ grant_type: "refresh_token", client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken }).toString();
}
export const tokensDaRenovacao = (t: TokenResp) => toTokens(t);

/** Corpo (JSON) da troca do código de autorização, para o caminho por fora (GitHub Actions). */
export async function corpoAutorizacao(code: string, redirectUri: string) {
  const { clientId, clientSecret } = await credenciais();
  return JSON.stringify({ grant_type: "authorization_code", client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code });
}

/** Conta conectada a partir da resposta do token da autorização. */
export function contaDaAutorizacao(t: TokenResp) {
  const d = dadosDoToken(t.access_token);
  const tenant = d.tenant || `magalu-${Date.now()}`;
  return {
    ...toTokens(t),
    idExterno: tenant,
    nome: d.nome || "Loja Magalu",
    // Guarda o que veio no token (sem assinatura) para conferir tenant e escopos concedidos.
    dados: { escopos: t.scope ?? "", token: d.payload },
  };
}

// Troca do código: JSON. Renovação: x-www-form-urlencoded (como na documentação do ID Magalu).
async function token(body: Record<string, string>) {
  const form = body.grant_type === "refresh_token";
  const res = await fetch(`${ID}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json", Accept: "application/json", "User-Agent": USER_AGENT },
    body: form ? new URLSearchParams(body) : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  return lerResposta<TokenResp>(res, "O login do Magalu (id.magalu.com)");
}

async function api<T>(path: string, accessToken: string, init: RequestInit = {}) {
  const consulta = !init.method || init.method === "GET";
  // A proteção de rede do Magalu às vezes barra uma consulta por alguns segundos: em leitura, tenta de novo
  // (até 3 vezes, com espera crescente) antes de desistir. Envio (POST/PUT) não repete, para não duplicar nada.
  for (let tentativa = 0; ; tentativa++) {
    try {
      const res = await fetch(`${API}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": USER_AGENT, ...init.headers },
        signal: AbortSignal.timeout(30_000),
      });
      return await lerResposta<T>(res, "Magalu");
    } catch (e) {
      if (!consulta || tentativa >= 2 || !erroPassageiro(e)) throw e;
      await new Promise((r) => setTimeout(r, [2_000, 6_000][tentativa]));
    }
  }
}

/** Dados do JWT do ID Magalu: tenant (loja escolhida no consentimento) e nome, quando vierem. */
function dadosDoToken(accessToken: string): { tenant: string; nome: string; payload: Record<string, unknown> } {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString()) as Record<string, unknown>;
    const t = payload.tenant as unknown;
    const tenant =
      typeof t === "object" && t !== null
        ? String((t as Record<string, unknown>).uuid ?? (t as Record<string, unknown>).id ?? "")
        : String(t ?? payload.tenant_id ?? payload.org ?? payload.sub ?? "");
    const nome = String(
      (typeof t === "object" && t !== null ? (t as Record<string, unknown>).legal_name ?? (t as Record<string, unknown>).name : "") ??
        payload.tenant_name ??
        payload.name ??
        "",
    );
    return { tenant, nome, payload };
  } catch {
    return { tenant: "", nome: "", payload: {} };
  }
}

const MARCADOR = /^\s*(?:[-*•·▪►➤➜→✓✔✅☑️]|\d+[.)])\s*/u;

/**
 * O Magalu mostra a descrição como HTML (o editor do Portal tem negrito e listas): texto puro vira um bloco só.
 * Converte: linha em branco separa parágrafos, linhas com marcador ("-", "•", "✅", "1.") viram lista,
 * "Rótulo:" no começo da linha fica em negrito e as demais quebras de linha são mantidas.
 */
export function descricaoHtml(texto: string) {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const negrito = (t: string) => {
    const m = t.match(/^([^:.!?]{2,40}):(\s+|$)(.*)$/u);
    return m ? `<strong>${esc(m[1]!)}:</strong>${m[3] ? ` ${esc(m[3])}` : ""}` : esc(t);
  };
  const blocos = texto.replace(/\r/g, "").trim().split(/\n\s*\n+/);
  const html = blocos
    .map((bloco) => {
      const linhas = bloco.split("\n").map((l) => l.trim()).filter(Boolean);
      const partes: string[] = [];
      let lista: string[] = [];
      let paragrafo: string[] = [];
      const fecharLista = () => lista.length && (partes.push(`<ul>${lista.map((i) => `<li>${i}</li>`).join("")}</ul>`), (lista = []));
      const fecharParagrafo = () => paragrafo.length && (partes.push(`<p>${paragrafo.join("<br>")}</p>`), (paragrafo = []));
      for (const l of linhas) {
        if (MARCADOR.test(l)) {
          fecharParagrafo();
          lista.push(negrito(l.replace(MARCADOR, "")));
        } else {
          fecharLista();
          paragrafo.push(negrito(l));
        }
      }
      fecharLista();
      fecharParagrafo();
      return partes.join("");
    })
    .join("");
  return html.slice(0, 7000);
}

// Campos aceitos pela atualização completa do SKU (SkuUpdateRequest; o Magalu recusa campos a mais).
const CAMPOS_PUT = [
  "active", "attributes", "brand", "category", "channels", "condition", "datasheet", "description", "dimensions", "extra_data",
  "fulfillment", "group", "has_ean", "identifiers", "images", "metadata", "origin", "ncm", "tax_replacement", "perishable",
  "podcasts", "title", "type", "videos",
];

/** Cadastro do SKU como o GET devolve, só com os campos que o PUT aceita (sem vazios que ele recusa). */
function cadastroCompleto(atual: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of CAMPOS_PUT) if (atual[k] !== undefined && atual[k] !== null) out[k] = atual[k];
  if (out.category && typeof out.category === "object" && !Object.keys(out.category).length) delete out.category;
  if (Array.isArray(out.identifiers)) out.identifiers = (out.identifiers as { value?: unknown }[]).filter((i) => i.value);
  for (const k of ["attributes", "datasheet", "dimensions", "images", "videos", "podcasts", "extra_data", "identifiers"]) out[k] ??= [];
  return out;
}

/** Preço e estoque do SKU no canal da loja: cria (POST) ou, se já existirem, altera (PATCH). */
async function precoEEstoque(token: string, canal: string, sku: string, preco: number, estoque: number) {
  const caminho = (recurso: string) => `/seller/v1/portfolios/${recurso}/${encodeURIComponent(sku)}`;
  const enviar = (recurso: string, body: object) =>
    api(caminho(recurso), token, { method: "POST", body: JSON.stringify(body) }).catch((e: Error) =>
      api(caminho(recurso), token, { method: "PATCH", body: JSON.stringify(body) }).catch((e2: Error) => {
        throw new MarketplaceError(`${e.message} / ${e2.message}`);
      }),
    );
  const centavos = Math.round(preco * 100);
  await enviar("prices", { channel: { id: canal }, currency: "BRL", normalizer: 100, list_price: centavos, price: centavos });
  await enviar("stocks", { channel: { id: canal }, type: "AVAILABLE", quantity: Math.max(0, estoque) });
}

export const magalu: MarketplaceAdapter = {
  id: "magalu",
  nome: "Magalu",

  async configurado() {
    const c = await credenciais();
    return Boolean(c.clientId && c.clientSecret);
  },

  async urlAutorizacao(redirectUri, state) {
    const { clientId } = await credenciais();
    const q = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: await escoposMagalu(),
      response_type: "code",
      choose_tenants: "true",
      state,
    });
    return `${ID}/login?${q}`;
  },

  async conectar(params, redirectUri) {
    const code = params.get("code");
    if (!code) throw new MarketplaceError("Magalu não enviou o código de autorização.");
    const { clientId, clientSecret } = await credenciais();
    const t = await token({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      code,
    });
    return contaDaAutorizacao(t);
  },

  async renovar(refreshToken) {
    const { clientId, clientSecret } = await credenciais();
    return toTokens(
      await token({ grant_type: "refresh_token", client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken }),
    );
  },

  async publicar(conta, produto, anuncio) {
    // Docs: developers.magalu.com › APIs › Produtos (portfolios). O SKU é criado sem preço/estoque;
    // preço e estoque vão em chamadas próprias, no canal da loja (de /portfolios/me).
    const faltam = [
      !produto.imagens.length && "ao menos uma foto",
      !(produto.pesoG > 0) && "peso com embalagem",
      !(produto.alturaCm > 0 && produto.larguraCm > 0 && produto.comprimentoCm > 0) && "altura, largura e comprimento",
    ].filter(Boolean);
    if (faltam.length) throw new MarketplaceError(`Magalu exige ${faltam.join(", ")} no cadastro do produto.`);
    if (produto.sku.length > 32) throw new MarketplaceError("Magalu aceita SKU com até 32 caracteres.");

    const me = await api<{ channel?: { id?: string } }>("/seller/v1/portfolios/me", conta.accessToken);
    const canal = me.channel?.id;
    if (!canal) throw new MarketplaceError("Magalu não informou o canal da loja (portfolios/me).");

    const medida = (v: number) => ({ value: Math.max(0.1, Math.round(v * 10) / 10), unit: "cm" });
    const dim = (name: "product" | "package") => ({
      name,
      height: medida(produto.alturaCm),
      width: medida(produto.larguraCm),
      length: medida(produto.comprimentoCm),
      weight: { value: Math.max(1, Math.round(produto.pesoG)), unit: "g" },
    });
    const ficha = [
      produto.material && { name: "Material", value: produto.material },
      produto.cor && { name: "Cor", value: produto.cor },
      { name: "Fabricação", value: "Impressão 3D" },
    ].filter(Boolean) as { name: string; value: string }[];
    // Categoria escolhida pelo ERP (fora dos departamentos que pedem Anatel/Inmetro) e a ficha obrigatória dela.
    let categoria = anuncio.categoria;
    let avisoCategoria = "";
    // Sempre tenta (sem nada a configurar); se o Magalu não deixar consultar categorias, segue como antes.
    if (!categoria) {
      const chamar = <T,>(path: string) => api<T>(path, conta.accessToken);
      try {
        const c = await categoriaMagaluPara(chamar, produto);
        if (c) {
          categoria = c.id;
          avisoCategoria = ` Categoria: ${c.path}.`;
          ficha.push(...(await fichaObrigatoria(chamar, c.id, produto, ficha).catch(() => [])));
          ficha.push(...(await fichaRegulatoria(chamar, c.id, ficha).catch(() => [])));
        }
      } catch (e) {
        void e;
        avisoCategoria = "";
      }
    }
    ficha.push(...regulatoriosPadrao(ficha));
    const atributos = Object.entries(produto.atributos ?? {})
      .filter(([k, v]) => k && v)
      .slice(0, 3)
      .map(([name, value]) => ({ name: name.slice(0, 20), value: value.slice(0, 50) }));

    const caminhoSku = (recurso: string) => `/seller/v1/portfolios/${recurso}/${encodeURIComponent(produto.sku)}`;
    // O cadastro pode já existir sem preço/estoque (rascunho): acontece quando o Magalu demorou a criar numa tentativa
    // anterior. Aí não cria de novo (ele recusa "Produto já cadastrado com este SKU"): só completa preço e estoque.
    const jaExistia = await api<{ status?: string }>(caminhoSku("skus"), conta.accessToken).catch(() => null);
    if (!jaExistia) {
      await api("/seller/v1/portfolios/skus", conta.accessToken, {
        method: "POST",
        body: JSON.stringify({
          sku: produto.sku,
          title: anuncio.titulo.slice(0, 150),
          description: descricaoHtml(anuncio.descricao || produto.descricao || anuncio.titulo),
          brand: (await identidade()).marca,
          // Variações do mesmo produto ficam no mesmo grupo (SKU base); produto simples é o próprio grupo.
          group: { id: (anuncio.grupo ?? produto.sku).slice(0, 50), main_variation: anuncio.principal ?? true },
          channels: [{ id: canal }],
          condition: "NEW",
          active: true,
          type: "product",
          has_ean: Boolean(produto.gtin),
          identifiers: produto.gtin ? [{ type: "ean", value: produto.gtin }] : [],
          datasheet: ficha,
          attributes: atributos,
          dimensions: [dim("product"), dim("package")],
          // Magalu só aceita JPEG: PNG/WEBP vão pela rota que converte (/uploads/jpg/...).
          images: produto.imagens.slice(0, 30).map((url) => ({ reference: /\.jpe?g$/i.test(url) ? url : url.replace("/uploads/", "/uploads/jpg/"), type: "image/jpeg" })),
          videos: [],
          podcasts: [],
          extra_data: [],
          ncm: /^\d{8}$/.test(produto.ncm) ? produto.ncm : undefined,
          origin: [1, 2, 3, 6, 7, 8].includes(produto.origem) ? "imported" : "national",
          ...(categoria ? { category: { id: categoria } } : {}),
        }),
      }).catch((e: Error) => {
        // Criado entre a conferência e o envio: segue para preço e estoque.
        if (!/já cadastrado|already exists/i.test(e.message)) throw e;
      });

      // O Magalu responde "recebido" (202) e cria o cadastro depois (às vezes leva mais de 1 minuto). Confere antes de
      // mandar preço e estoque (que exigem o SKU criado).
      let criado = false;
      for (let i = 0; i < 15 && !criado; i++) {
        await new Promise((ok) => setTimeout(ok, 6000));
        criado = await api(caminhoSku("skus"), conta.accessToken).then(() => true, () => false);
      }
      if (!criado) {
        // O Magalu ainda está criando: o ERP termina sozinho (preço e estoque) assim que o cadastro existir.
        throw new PublicacaoPendente(produto.sku, "O Magalu está criando o cadastro: o ERP manda o preço e o estoque sozinho assim que terminar (sem duplicar).");
      }
    }

    await precoEEstoque(conta.accessToken, canal, produto.sku, anuncio.preco, anuncio.estoque);
    // O Magalu analisa antes de publicar: o anúncio fica "processando" e o ERP acompanha até sair o link real
    // (e corrige sozinho se o Magalu deixar em rascunho ou bloquear).
    throw new PublicacaoPendente(
      produto.sku,
      `${jaExistia ? "O cadastro já existia no Magalu: completei preço e estoque. " : "Enviado ao Magalu. "}Em análise: o ERP acompanha e marca como publicado quando o Magalu aprovar.${avisoCategoria}`,
    );
  },

  async concluir(conta, sku, preco, estoque, produto) {
    // Acompanha o SKU até o Magalu publicar: PUBLISHED → pronto (com o link real); em análise → espera;
    // rascunho/bloqueado → lê o motivo (validation-info) e corrige sozinho o que dá (preço/estoque, categoria e ficha).
    const caminho = `/seller/v1/portfolios/skus/${encodeURIComponent(sku)}`;
    const atual = await api<{ status?: string; url_marketplace?: { url?: string }[] }>(caminho, conta.accessToken).catch(() => null);
    if (!atual) return { pronto: false, mensagem: "O Magalu ainda está criando o cadastro: o ERP confere de novo daqui a pouco." };
    const st = String(atual.status ?? "").toUpperCase();
    if (st === "PUBLISHED") return { pronto: true, link: atual.url_marketplace?.find((u) => u.url)?.url };
    const me = await api<{ channel?: { id?: string } }>("/seller/v1/portfolios/me", conta.accessToken);
    // Preço e estoque no canal (idempotente): sem eles o SKU fica em rascunho.
    if (me.channel?.id) await precoEEstoque(conta.accessToken, me.channel.id, sku, preco, estoque).catch(() => undefined);
    if (st === "UNDER_REVIEW") return { pronto: false, mensagem: "Em análise no Magalu: o ERP marca como publicado assim que for aprovado." };
    // Motivo do Magalu (política de publicação).
    const info = await api<unknown>(`${caminho}/validation-info`, conta.accessToken, { headers: { "X-Tenant-Id": conta.idExterno } }).catch(() => null);
    const eventos = (Array.isArray(info) ? info : info ? [info] : []) as { errors?: { message?: string; approved?: boolean; rules?: { field?: string; approved?: boolean }[] }[] }[];
    const erros = eventos.flatMap((e) => e.errors ?? []).filter((e) => !e.approved);
    const motivos = [...new Set(erros.map((e) => e.message).filter(Boolean))] as string[];
    const campos = erros.flatMap((e) => (e.rules ?? []).filter((r) => !r.approved).map((r) => String(r.field ?? "").toLowerCase()));
    let corrigido = "";
    // Categoria/ficha/certificação: troca para uma categoria fora das reguladas e preenche a ficha obrigatória.
    const deCategoria = campos.some((c) => /categor|datasheet|attribute|ficha/.test(c)) || motivos.some((m) => /categor|ficha|certif|anatel|inmetro|homolog|atribut/i.test(m)) || !motivos.length;
    if (produto && deCategoria) {
      const chamar = <T,>(path: string) => api<T>(path, conta.accessToken);
      const c = await categoriaMagaluPara(chamar, produto).catch(() => null);
      if (c) {
        const ficha = [
          produto.material && { name: "Material", value: produto.material },
          produto.cor && { name: "Cor", value: produto.cor },
          { name: "Fabricação", value: "Impressão 3D" },
        ].filter(Boolean) as { name: string; value: string }[];
        ficha.push(...(await fichaObrigatoria(chamar, c.id, produto, ficha).catch(() => [])));
        ficha.push(...(await fichaRegulatoria(chamar, c.id, ficha).catch(() => [])));
        ficha.push(...regulatoriosPadrao(ficha));
        const ok = await api(caminho, conta.accessToken, { method: "PATCH", body: JSON.stringify({ category: { id: c.id }, datasheet: ficha }) }).then(
          () => true,
          () => false,
        );
        if (ok) corrigido = ` O ERP trocou a categoria para ${c.path}, preencheu a ficha técnica e reenviou.`;
      }
    }
    const situacao = st === "DRAFT" ? "Rascunho no Magalu (não aparece no portal)" : st === "BLOCKED" ? "Bloqueado pelo Magalu" : st === "UNPUBLISHED" ? "Despublicado no Magalu" : `Magalu: ${st || "sem situação"}`;
    return {
      pronto: false,
      mensagem: `${situacao}${motivos.length ? `: ${motivos.join("; ")}` : ""}.${corrigido} O ERP confere de novo sozinho.`,
    };
  },

  async atualizar(conta, sku, m) {
    const caminho = (recurso: string) => `/seller/v1/portfolios/${recurso}/${encodeURIComponent(sku)}`;
    const patch = (recurso: string, body: object) => api(caminho(recurso), conta.accessToken, { method: "PATCH", body: JSON.stringify(body) });
    let canal: string | undefined;
    const canalDaLoja = async () =>
      (canal ??= (await api<{ channel?: { id?: string } }>("/seller/v1/portfolios/me", conta.accessToken)).channel?.id) ??
      Promise.reject(new MarketplaceError("Magalu não informou o canal da loja."));
    // Título, descrição e fotos vão juntos numa alteração só: duas alterações seguidas no mesmo SKU fazem o Magalu
    // recusar a segunda ("Product cannot be saved because sku already exists"). Nesse erro, tenta de novo uma vez.
    const cadastro = {
      ...(m.titulo !== undefined ? { title: m.titulo.slice(0, 150) } : {}),
      ...(m.descricao !== undefined ? { description: descricaoHtml(m.descricao) } : {}),
      // O Magalu só aceita JPEG.
      ...(m.fotos?.length ? { images: m.fotos.slice(0, 30).map((u) => ({ reference: fotoJpeg(u), type: "image/jpeg" })) } : {}),
    };
    const camposCadastro = (["titulo", "descricao", "fotos"] as const).filter((c) => (c === "fotos" ? m.fotos?.length : m[c] !== undefined));
    const r = await aplicarCampos([]);
    if (camposCadastro.length) {
      try {
        // Algumas alterações (ex.: descrição) o PATCH recusa com "sku already exists": aí regrava o cadastro
        // completo (PUT), partindo do que está no Magalu e trocando só o que foi marcado.
        await patch("skus", cadastro).catch(async (e: Error) => {
          if (!/already exists/i.test(e.message)) throw e;
          const atual = await api<Record<string, unknown>>(caminho("skus"), conta.accessToken);
          await api(caminho("skus"), conta.accessToken, { method: "PUT", body: JSON.stringify({ ...cadastroCompleto(atual), ...cadastro }) }).catch((e2: Error) => {
            throw new MarketplaceError(`${e.message} / atualização completa: ${e2.message}`);
          });
        });
        r.feitos.push(...camposCadastro);
      } catch (e) {
        const motivo = (e as Error).message.replace(/^[\w ]+ \(\d+\):\s*/, "");
        r.falhas.push(...camposCadastro.map((campo) => ({ campo, motivo })));
      }
    }
    const resto = await aplicarCampos([
      [
        "preco",
        m.preco !== undefined &&
          (async () => {
            const centavos = Math.round(m.preco! * 100);
            await patch("prices", { channel: { id: await canalDaLoja() }, currency: "BRL", normalizer: 100, list_price: centavos, price: centavos });
          }),
      ],
      ["estoque", m.estoque !== undefined && (async () => patch("stocks", { channel: { id: await canalDaLoja() }, type: "AVAILABLE", quantity: Math.max(0, m.estoque!) }))],
    ]);
    r.feitos.push(...resto.feitos);
    r.falhas.push(...resto.falhas);
    if (r.feitos.some((c) => c === "titulo" || c === "descricao" || c === "fotos")) r.avisos.push("O Magalu analisa a alteração do cadastro antes de mostrar no site.");
    return r;
  },

  async anuncios(conta) {
    // No Magalu o anúncio é o SKU do portfólio (o mesmo que vem nos itens dos pedidos).
    type Sku = {
      sku: string;
      title: string;
      status: string;
      url_marketplace?: { url?: string }[];
      images?: { reference?: string }[];
    };
    const lista: AnuncioExterno[] = [];
    for (let offset = 0; offset < 10_000; offset += 100) {
      const r = await api<{ results: Sku[] }>(`/seller/v1/portfolios/skus?_limit=100&_offset=${offset}`, conta.accessToken);
      for (const s of r.results) {
        if (["DELETED", "DELETING"].includes(s.status)) continue;
        lista.push({
          idExterno: s.sku,
          titulo: s.title,
          sku: s.sku,
          preco: null,
          link: s.url_marketplace?.find((u) => u.url)?.url ?? "https://seller.magalu.com",
          imagem: s.images?.find((i) => i.reference)?.reference ?? "",
          status: { PUBLISHED: "ativo", UNPUBLISHED: "pausado", UNDER_REVIEW: "em revisão", BLOCKED: "bloqueado" }[s.status] ?? s.status,
        });
      }
      if (r.results.length < 100) break;
    }
    return lista;
  },

  async pedidos(conta, { desde, ate, porAtualizacao }) {
    // Valores vêm em inteiros com "normalizer" (100 = centavos): { total | value, normalizer }.
    type Valor = { value?: number; total?: number; normalizer?: number } | number | undefined;
    const valor = (v: Valor, normalizer = 100) =>
      typeof v === "number" ? v / normalizer : (v?.total ?? v?.value ?? 0) / (v?.normalizer ?? normalizer);
    type Endereco = { street?: string; number?: string; complement?: string; district?: string; city?: string; state?: string; zipcode?: string };
    type Entrega = {
      status?: string;
      seller?: { id?: string; name?: string };
      shipping?: {
        recipient?: { name?: string; document_number?: string; address?: Endereco; phones?: { area_code?: string; number?: string }[] };
      };
      items?: { info?: { sku?: string; id?: string; name?: string }; quantity?: number; unit_price?: Valor }[];
    };
    type Pedido = {
      id?: string;
      code?: string;
      status?: string;
      created_at?: string;
      purchased_at?: string;
      customer?: { name?: string; document_number?: string; phones?: { area_code?: string; number?: string }[] };
      amounts?: { total?: number; normalizer?: number; freight?: Valor };
      deliveries?: Entrega[];
    };
    // O status do pedido fica "approved" mesmo depois de enviado; o andamento real está em cada entrega.
    const ORDEM = ["cancelled", "new", "approved", "frozen", "invoiced", "shipped", "delivered"];
    const statusReal = (o: Pedido) => {
      const ents = (o.deliveries ?? []).map((d) => d.status ?? "").filter(Boolean);
      if (!ents.length) return o.status ?? "";
      const ativas = ents.filter((e) => e !== "cancelled");
      if (!ativas.length) return "cancelled";
      return ativas.reduce((m, e) => (ORDEM.indexOf(e) < ORDEM.indexOf(m) ? e : m)); // a entrega mais atrasada manda
    };
    const telefone = (ps?: { area_code?: string; number?: string }[]) => (ps?.[0] ? `${ps[0].area_code ?? ""}${ps[0].number ?? ""}` : undefined);

    const out = [];
    // Pagina até acabar. Na sincronização automática busca por data de atualização (pega envios e entregas de pedidos antigos).
    for (let offset = 0; ; offset += 50) {
      const q = new URLSearchParams({ _limit: "50", _offset: String(offset), _sort: "purchased_at:desc" });
      q.set(porAtualizacao ? "updated_at__gte" : "purchased_at__gte", desde.toISOString());
      if (ate) q.set(porAtualizacao ? "updated_at__lte" : "purchased_at__lte", ate.toISOString());
      const r = await api<{ results?: Pedido[] }>(`/seller/v1/orders?${q}`, conta.accessToken);
      const lista = r.results ?? [];
      out.push(
        ...lista.map((o) => {
          const norm = o.amounts?.normalizer ?? 100;
          const rec = o.deliveries?.find((d) => d.shipping?.recipient)?.shipping?.recipient;
          const end = rec?.address;
          return {
            idExterno: String(o.code ?? o.id),
            status: statusReal(o),
            total: (o.amounts?.total ?? 0) / norm,
            frete: valor(o.amounts?.freight, norm),
            comprador: o.customer?.name ?? rec?.name ?? "",
            data: new Date(o.purchased_at ?? o.created_at ?? Date.now()),
            loja: o.deliveries?.find((d) => d.seller?.name)?.seller?.name,
            itens: (o.deliveries ?? []).flatMap((d) =>
              (d.items ?? []).map((i) => ({
                idAnuncio: i.info?.sku ?? i.info?.id ?? "",
                sku: i.info?.sku ?? "",
                titulo: i.info?.name ?? "",
                quantidade: i.quantity ?? 1,
                valorUnitario: valor(i.unit_price, norm),
              })),
            ),
            entrega: end
              ? {
                  nome: rec?.name ?? o.customer?.name ?? "",
                  documento: rec?.document_number ?? o.customer?.document_number,
                  telefone: telefone(rec?.phones) ?? telefone(o.customer?.phones),
                  endereco: [end.street, end.number, end.complement, end.district].filter(Boolean).join(", "),
                  logradouro: end.street,
                  numero: end.number,
                  complemento: end.complement,
                  bairro: end.district,
                  cidade: end.city ?? "",
                  uf: end.state ?? "",
                  cep: end.zipcode ?? "",
                }
              : null,
            dados: o,
          };
        }),
      );
      if (lista.length < 50 || offset >= 5000) break;
    }
    return out;
  },

  async importar(conta, link) {
    // O link do Magalu tem o código do produto (/p/jd8e66daa9/): acha o SKU da conta que tem esse link.
    const codigo = link.match(/\/p\/([a-z0-9]{6,})/i)?.[1]?.toLowerCase();
    let sku = codigo ? undefined : link.trim();
    if (codigo) sku = (await this.anuncios!(conta).catch(() => [])).find((a) => a.link.toLowerCase().includes(`/p/${codigo}`))?.sku;
    if (!sku) return null;
    type Dim = { name?: string; height?: { value?: number }; width?: { value?: number }; length?: { value?: number }; weight?: { value?: number; unit?: string } };
    type Sku = {
      sku: string;
      title: string;
      description?: string;
      images?: { reference?: string }[];
      videos?: { reference?: string; url?: string }[];
      dimensions?: Dim[];
      identifiers?: { type?: string; value?: string | null }[];
      ncm?: string;
      url_marketplace?: { url?: string }[];
    };
    const s = await api<Sku>(`/seller/v1/portfolios/skus/${encodeURIComponent(sku)}`, conta.accessToken).catch(() => null);
    if (!s) return null;
    const preco = await api<{ price?: number; list_price?: number; normalizer?: number; results?: { price?: number; list_price?: number; normalizer?: number }[] }>(
      `/seller/v1/portfolios/prices/${encodeURIComponent(sku)}`,
      conta.accessToken,
    ).catch(() => null);
    const p = preco?.results?.[0] ?? preco;
    const pacote = s.dimensions?.find((d) => d.name === "package") ?? s.dimensions?.[0];
    // Descrição em HTML → texto com quebras de linha e tópicos.
    const texto = (s.description ?? "")
      .replace(/<li[^>]*>/gi, "- ")
      .replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return {
      titulo: s.title,
      descricao: texto,
      fotos: (s.images ?? []).map((i) => i.reference ?? "").filter(Boolean),
      videos: (s.videos ?? []).map((v) => v.reference || v.url || "").filter((v) => /\.mp4/i.test(v)),
      // price = preço de venda; list_price é o "de" (riscado).
      preco: p?.price || p?.list_price ? (p.price || p.list_price)! / (p.normalizer || 100) : undefined,
      sku: s.sku,
      gtin: s.identifiers?.find((i) => i.type === "ean" && i.value)?.value ?? undefined,
      ncm: /^\d{8}$/.test(s.ncm ?? "") ? s.ncm : undefined,
      pesoG: pacote?.weight?.value ? (pacote.weight.unit === "kg" ? pacote.weight.value * 1000 : pacote.weight.value) : undefined,
      alturaCm: pacote?.height?.value,
      larguraCm: pacote?.width?.value,
      comprimentoCm: pacote?.length?.value,
      idExterno: s.sku,
      link: s.url_marketplace?.find((u) => u.url)?.url ?? link,
    };
  },

  async situacao(conta, ids) {
    const out: Record<string, SituacaoAnuncio> = {};
    for (const id of ids) {
      const res = await fetch(`${API}/seller/v1/portfolios/skus/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${conta.accessToken}`, Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(30_000),
      }).catch(() => null);
      if (!res) continue;
      if (res.status === 404) out[id] = "encerrado";
      else if (res.ok) {
        const st = String(((await res.json().catch(() => ({}))) as { status?: string }).status ?? "").toUpperCase();
        out[id] = ["DELETED", "DELETING"].includes(st)
          ? "encerrado"
          : st === "PUBLISHED"
            ? "publicado"
            : ["DRAFT", "UNDER_REVIEW", "BLOCKED"].includes(st)
              ? "processando"
              : ["UNPUBLISHED", "INACTIVE"].includes(st)
                ? "pausado"
                : "publicado";
      }
    }
    return out;
  },

  async raiox(conta, ids) {
    // Relevância do conteúdo (a nota do painel do Magalu) e o que melhorar: API de Score. Visitas e conversão
    // orgânicas não existem na API pública do Magalu (só nas métricas de anúncios patrocinados).
    type Score = {
      sku: string;
      score?: { experience?: number };
      relevance?: Record<string, number | string | undefined>;
      price?: { recommendation?: string };
      delivery?: { recommendation?: string };
    };
    const out: Record<string, DadosRaioX> = {};
    const canal = await api<{ channel?: { id?: string } }>("/seller/v1/portfolios/me", conta.accessToken).then((m) => m.channel?.id).catch(() => undefined);
    if (!canal) return out;
    const quero = new Set(ids);
    for (let offset = 0; offset < 5000 && quero.size; offset += 100) {
      const r = await api<{ results?: Score[] }>(`/seller/v1/portfolios/products/scores?limit=100&offset=${offset}`, conta.accessToken, {
        headers: { "X-Tenant-Id": conta.idExterno, "X-Channel-Id": canal },
      }).catch(() => null);
      const lista = r?.results ?? [];
      for (const x of lista) {
        if (!quero.has(x.sku)) continue;
        const rel = x.relevance ?? {};
        const nota = Number(rel.relevance_total_score ?? x.score?.experience);
        const acoes = [
          ...["title", "description", "datasheet", "images", "ean"].map((k) => (Number(rel[`${k}_score`] ?? 100) < 100 ? rel[`${k}_recommendation`] : "")),
          x.price?.recommendation,
          x.delivery?.recommendation,
        ].filter((t): t is string => typeof t === "string" && t.trim().length > 0);
        out[x.sku] = {
          fotos: typeof rel.images_quantity === "number" ? rel.images_quantity : undefined,
          qualidade: Number.isFinite(nota) ? { nota: Math.round(nota), nivel: nota >= 80 ? "alta" : nota >= 50 ? "média" : "baixa", acoes: [...new Set(acoes)] } : undefined,
        };
      }
      if (lista.length < 100) break;
    }
    return out;
  },

  async taxas(_conta, _id, dados) {
    // A comissão do Magalu vem no próprio pedido (amounts.commission, em centavos com normalizer).
    const a = (dados as { amounts?: { commission?: { total?: number; normalizer?: number } }; status?: string } | null) ?? {};
    const c = a.amounts?.commission;
    const taxas = c?.total ? c.total / (c.normalizer || 100) : 0;
    return { taxas: Math.round(taxas * 100) / 100, freteVendedor: 0, final: Boolean(c) };
  },

  async notasDoPedido(conta, dados) {
    type Ped = { id?: string; deliveries?: { id?: string }[] };
    let entregas = ((dados as Ped)?.deliveries ?? []).filter((d) => d.id);
    // Pedido salvo sem o id da entrega: busca o pedido de novo.
    if (!entregas.length && (dados as Ped)?.id) {
      const o = await api<Ped>(`/seller/v1/orders/${encodeURIComponent((dados as Ped).id!)}`, conta.accessToken);
      entregas = (o.deliveries ?? []).filter((d) => d.id);
    }
    const out = [];
    for (const d of entregas) {
      type Nota = { key?: string; status?: string | { id?: string }; issued_at?: string; xml?: string };
      const r = await api<{ results?: Nota[] }>(`/seller/v1/deliveries/${encodeURIComponent(d.id!)}/invoices?_limit=20`, conta.accessToken);
      for (const n of r.results ?? []) {
        if (!n.key) continue;
        out.push({
          chave: n.key.replace(/\D/g, ""),
          status: typeof n.status === "string" ? n.status : (n.status?.id ?? ""),
          emitidaEm: n.issued_at ? new Date(n.issued_at) : null,
          xml: n.xml ?? "",
        });
      }
    }
    return out;
  },

  async enviarNota(conta, dados, nota) {
    type Ped = {
      id?: string;
      channel?: { id?: string; extras?: Record<string, unknown> };
      deliveries?: { id?: string; status?: string; shipping?: { provider?: { extras?: { is_fulfillment?: boolean } } } }[];
    };
    const p = (dados ?? {}) as Ped;
    // Fulfillment: o próprio Magalu emite a nota; entrega cancelada não recebe nota.
    const entregas = (p.deliveries ?? []).filter((d) => d.id && d.status !== "cancelled" && !d.shipping?.provider?.extras?.is_fulfillment);
    if (!entregas.length) throw new MarketplaceError("O pedido não tem entrega que aceite nota (cancelado ou Fulfillment, em que o Magalu emite a nota).");
    type Canal = { id?: string; extras?: Record<string, unknown> };
    // A listagem de pedidos vem sem o id do canal; a entrega traz o pedido com o canal completo.
    let c: Canal | undefined = p.channel?.id ? p.channel : undefined;
    if (!c) c = (await api<{ order?: { channel?: Canal } }>(`/seller/v1/deliveries/${encodeURIComponent(entregas[0]!.id!)}`, conta.accessToken)).order?.channel;
    if (!c?.id) throw new MarketplaceError("O Magalu não informou o canal de venda do pedido.");
    // Extras do canal só aceitam texto.
    const canal = { id: c.id, extras: Object.fromEntries(Object.entries(c.extras ?? {}).filter(([, v]) => typeof v === "string")) };
    for (const d of entregas) {
      // Já informada (envio anterior ou feito no portal): não manda de novo.
      const ja = await api<{ results?: { key?: string; status?: string | { id?: string } }[] }>(`/seller/v1/deliveries/${encodeURIComponent(d.id!)}/invoices?_limit=50`, conta.accessToken).catch(() => null);
      const existente = ja?.results?.find((n) => n.key?.replace(/\D/g, "") === nota.chave);
      const st = (n?: { status?: string | { id?: string } }) => String(typeof n?.status === "string" ? n.status : (n?.status?.id ?? "")).toLowerCase();
      const corpo = {
        key: nota.chave,
        xml: nota.xml,
        amount: Math.round(nota.valor * 100) / 100,
        issued_at: nota.emitidaEm.toISOString(),
        issuer: nota.cnpjEmitente.replace(/\D/g, ""),
        channel: canal,
      };
      if (existente && st(existente) !== "invalid") continue;
      await api(`/seller/v1/deliveries/${encodeURIComponent(d.id!)}/invoices${existente ? `/${nota.chave}` : ""}`, conta.accessToken, {
        method: existente ? "PUT" : "POST",
        body: JSON.stringify(corpo),
      });
    }
  },

  async etiqueta(conta, dados) {
    type Canal = { id?: string; extras?: Record<string, unknown> };
    type Entrega = { id?: string; status?: string; branch?: { external_id?: string; name?: string }; order?: { channel?: Canal }; shipping?: { provider?: { extras?: { is_fulfillment?: boolean } } } };
    const ids = (((dados ?? {}) as { deliveries?: Entrega[] }).deliveries ?? []).filter((d) => d.id && d.status !== "cancelled").map((d) => d.id!);
    if (!ids.length) throw new MarketplaceError("O pedido não tem entrega ativa para etiquetar.");
    // A entrega (consultada agora) traz a filial e o canal do pedido, que a etiqueta exige.
    const entregas = await Promise.all(ids.map((id) => api<Entrega>(`/seller/v1/deliveries/${encodeURIComponent(id)}`, conta.accessToken)));
    if (entregas.every((e) => e.shipping?.provider?.extras?.is_fulfillment)) throw new MarketplaceError("Pedido Fulfillment: a etiqueta é do Magalu, não sua.");
    const canal = entregas.find((e) => e.order?.channel?.id)?.order?.channel;
    if (!canal?.id) throw new MarketplaceError("O Magalu não informou o canal de venda do pedido.");
    const corpo = {
      channel: { id: canal.id, extras: Object.fromEntries(Object.entries(canal.extras ?? {}).filter(([, v]) => typeof v === "string")) },
      deliveries: entregas.map((e) => ({ id: e.id!, ...(e.branch?.external_id ? { branch: { external_id: e.branch.external_id, ...(e.branch.name ? { name: e.branch.name } : {}) } } : {}) })),
      label: { format: "pdf", type: "full" },
    };
    const res = await fetch(`${API}/seller/v1/logistics/shipping-labels`, {
      method: "POST",
      headers: { Authorization: `Bearer ${conta.accessToken}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(60_000),
    });
    const texto = await res.text();
    let r: { label?: { signed_url?: string } } | null = null;
    try {
      r = JSON.parse(texto);
    } catch {
      // resposta não-JSON (o gateway devolve HTML/XML quando falta permissão)
    }
    if (!res.ok || !r?.label?.signed_url) {
      if (res.status === 422 || (r && !texto.startsWith("<"))) return lerResposta(new Response(texto, { status: res.ok ? 500 : res.status }), "Magalu");
      throw new MarketplaceError(
        `O Magalu recusou gerar a etiqueta (${res.status}). Falta a permissão de logística no app: em Configurações › Magalu, rode o comando "add-scope", ligue "Etiquetas pela API" e reconecte a conta do Magalu.`,
      );
    }
    const pdf = await fetch(r.label.signed_url, { signal: AbortSignal.timeout(60_000) });
    if (!pdf.ok) throw new MarketplaceError(`Não consegui baixar a etiqueta do Magalu (${pdf.status}).`);
    return Buffer.from(await pdf.arrayBuffer());
  },
};

type SkuFicha = { status?: string; category?: { id?: string }; datasheet?: { name: string; value: string }[] };

/**
 * Anúncios já publicados: preenche os campos regulatórios da categoria (Anvisa, MAPA, Anatel...) com "Não se aplica",
 * mantendo a ficha que já existe. Só altera o SKU quando falta algum. Devolve o que fez em cada SKU.
 */
export async function corrigirRegulatorio(conta: ContaComToken, skus: string[], soVer = false) {
  const chamar = <T,>(path: string) => api<T>(path, conta.accessToken);
  const relatorio: Record<string, unknown> = {};
  for (const sku of skus) {
    const caminho = `/seller/v1/portfolios/skus/${encodeURIComponent(sku)}`;
    try {
      const atual = await chamar<SkuFicha>(caminho);
      const cat = atual.category?.id;
      const ficha = (atual.datasheet ?? []).filter((d) => d?.name);
      const attrs = cat ? await atributosDaCategoria(chamar, cat) : [];
      const faltam = cat ? await fichaRegulatoria(chamar, cat, ficha).catch(() => []) : [];
      faltam.push(...regulatoriosPadrao([...ficha, ...faltam]));
      const info: Record<string, unknown> = {
        status: atual.status,
        categoria: cat ?? "",
        atributos: attrs.length,
        regulatoriosNaFicha: ficha.filter((d) => REGULATORIO.test(d.name)).map((d) => `${d.name}=${d.value}`),
        faltam: faltam.map((f) => `${f.name}=${f.value}`),
      };
      if (!soVer && faltam.length) {
        info.alterado = await api(caminho, conta.accessToken, { method: "PATCH", body: JSON.stringify({ datasheet: [...ficha, ...faltam] }) }).then(
          () => true,
          (e: Error) => e.message.slice(0, 200),
        );
      }
      relatorio[sku] = info;
    } catch (e) {
      relatorio[sku] = { erro: (e as Error).message.slice(0, 200) };
    }
  }
  return relatorio;
}

/** Conferência: a API de Score responde para esta conta? (só a situação, sem dados) */
export async function sondarScores(conta: ContaComToken) {
  const canal = await api<{ channel?: { id?: string } }>("/seller/v1/portfolios/me", conta.accessToken).then((m) => m.channel?.id).catch((e: Error) => `me: ${e.message.slice(0, 120)}`);
  if (!canal || canal.startsWith("me:")) return canal ?? "sem canal";
  return api<{ count?: number; results?: { sku: string }[] }>(`/seller/v1/portfolios/products/scores?limit=5`, conta.accessToken, {
    headers: { "X-Tenant-Id": conta.idExterno, "X-Channel-Id": canal },
  }).then(
    (r) => `ok: ${r.count ?? r.results?.length ?? 0} SKUs, ex.: ${(r.results ?? []).map((x) => x.sku).slice(0, 3).join(",")}`,
    (e: Error) => `erro: ${e.message.slice(0, 200)}`,
  );
}
