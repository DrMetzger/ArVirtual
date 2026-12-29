import "server-only";
import { identidade } from "@/lib/identidade";
import { getSettings } from "@/lib/settings";
import type { Produto } from "@/db/schema";
import { aplicarCampos, fotoJpeg, lerResposta, MarketplaceError, type AnuncioExterno, type ContaComToken, type DadosRaioX, type MarketplaceAdapter, type PedidoExterno, type Tokens } from "./types";

// Documentação: https://developers.mercadolivre.com.br/
// ML_API_URL só para testes locais (servidor falso).
const API = process.env.ML_API_URL || "https://api.mercadolibre.com";

async function credenciais() {
  const s = await getSettings(["mercadolivre.clientId", "mercadolivre.clientSecret"]);
  return { clientId: s["mercadolivre.clientId"], clientSecret: s["mercadolivre.clientSecret"] };
}

type TokenResp = { access_token: string; refresh_token: string; expires_in: number; user_id: number };

const toTokens = (t: TokenResp): Tokens => ({
  accessToken: t.access_token,
  refreshToken: t.refresh_token,
  expiraEm: new Date(Date.now() + t.expires_in * 1000),
});

async function token(body: Record<string, string>) {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(30_000),
  });
  return lerResposta<TokenResp>(res, "Mercado Livre");
}

async function api<T>(path: string, accessToken: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(30_000),
  });
  return lerResposta<T>(res, "Mercado Livre");
}

/**
 * ML recusou o recurso para este app (403 "ResourceDeprecated" / "not allowed") ou desligou o caminho
 * (410 Gone, às vezes como página HTML): tenta o próximo jeito.
 */
const recusado = (e: unknown) =>
  /deprecat|not allowed|no longer allowed|forbidden|\((403|410)\)|gone/i.test((e as Error)?.message ?? "") || [403, 410].includes((e as { status?: number })?.status ?? 0);

/**
 * Ids de todos os anúncios da conta. O ML desligou o search_type=scan para alguns apps (403 ResourceDeprecated):
 * nesse caso usa a paginação normal (limite de 1.000 por consulta, por isso separa por situação).
 */
async function idsDoVendedor(conta: ContaComToken) {
  const base = `/users/${conta.idExterno}/items/search`;
  try {
    const ids: string[] = [];
    let scroll = "";
    for (let i = 0; i < 100; i++) {
      const q = new URLSearchParams({ search_type: "scan", limit: "100", ...(scroll ? { scroll_id: scroll } : {}) });
      const r = await api<{ results: string[]; scroll_id?: string }>(`${base}?${q}`, conta.accessToken);
      if (!r.results?.length) break;
      ids.push(...r.results);
      scroll = r.scroll_id ?? "";
      if (!scroll) break;
    }
    return ids;
  } catch (e) {
    if (!recusado(e)) throw e;
  }
  const ids = new Set<string>();
  const paginar = async (extra: Record<string, string>) => {
    let total = 0;
    for (let offset = 0; offset < 1000; offset += 50) {
      const r = await api<{ results: string[]; paging?: { total?: number } }>(`${base}?${new URLSearchParams({ ...extra, limit: "50", offset: String(offset) })}`, conta.accessToken);
      total = r.paging?.total ?? 0;
      for (const id of r.results ?? []) ids.add(id);
      if (!r.results?.length || offset + 50 >= total) break;
    }
    return total;
  };
  if ((await paginar({})) > 1000) for (const status of ["active", "paused", "under_review", "inactive"]) await paginar({ status }).catch(() => 0);
  return [...ids];
}

/** Detalhes dos anúncios (de 20 em 20), sem os encerrados. */
async function detalhesItens(conta: ContaComToken, ids: string[]) {
  type Item = {
    id: string;
    title: string;
    price: number;
    permalink: string;
    status: string;
    thumbnail: string;
    seller_custom_field: string | null;
    attributes?: { id: string; value_name: string | null }[];
  };
  const lista: AnuncioExterno[] = [];
  for (let i = 0; i < ids.length; i += 20) {
    const lote = ids.slice(i, i + 20).join(",");
    const q = new URLSearchParams({ ids: lote, attributes: "id,title,price,permalink,status,thumbnail,seller_custom_field,attributes" });
    // O ML às vezes recusa a consulta em lote (403 ResourceDeprecated, com ou sem "attributes"):
    // tenta sem o filtro e, se recusar de novo, busca anúncio por anúncio (/items/{id} segue liberado).
    const r = await api<{ code: number; body: Item }[]>(`/items?${q}`, conta.accessToken)
      .catch((e) => {
        if (!recusado(e)) throw e;
        return api<{ code: number; body: Item }[]>(`/items?${new URLSearchParams({ ids: lote })}`, conta.accessToken);
      })
      .catch(async (e) => {
        if (!recusado(e)) throw e;
        const um = [];
        for (const id of ids.slice(i, i + 20)) {
          const body = await api<Item>(`/items/${id}`, conta.accessToken).catch((x: Error) => (recusado(x) ? null : Promise.reject(x)));
          if (body) um.push({ code: 200, body });
        }
        return um;
      });
    for (const { code, body: it } of r) {
      if (code !== 200 || it.status === "closed") continue;
      lista.push({
        idExterno: it.id,
        titulo: it.title,
        sku: it.seller_custom_field || it.attributes?.find((a) => a.id === "SELLER_SKU")?.value_name || "",
        preco: it.price,
        link: it.permalink,
        imagem: it.thumbnail?.replace(/^http:/, "https:") ?? "",
        status: { active: "ativo", paused: "pausado", under_review: "em revisão" }[it.status] ?? it.status,
      });
    }
  }
  return lista;
}

/**
 * O ML só aceita descrição em texto puro: sem emoji, sem HTML e sem caracteres de controle
 * ("The description must be in plain text"). Mantém acentos, quebras de linha e marcadores simples.
 */
export function textoPuroML(s: string) {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/[\u2013\u2014\u2022\u00B7\u25CF\u25AA\u2023\u2043]/g, "-")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/\u2026/g, "...")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{FE0E}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/gu, "")
    .replace(/[^\S\n]+\n/g, "\n")
    .replace(/^[^\S\n]+/gm, "")
    .replace(/[^\S\n]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const mercadoLivre: MarketplaceAdapter = {
  id: "mercadolivre",
  nome: "Mercado Livre",

  async configurado() {
    const c = await credenciais();
    return Boolean(c.clientId && c.clientSecret);
  },

  async urlAutorizacao(redirectUri, state) {
    const { clientId } = await credenciais();
    const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, state });
    return `https://auth.mercadolivre.com.br/authorization?${q}`;
  },

  async conectar(params, redirectUri) {
    const code = params.get("code");
    if (!code) throw new MarketplaceError("Mercado Livre não enviou o código de autorização.");
    const { clientId, clientSecret } = await credenciais();
    const t = await token({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    });
    const me = await api<{ id: number; nickname: string }>("/users/me", t.access_token);
    return { ...toTokens(t), idExterno: String(me.id), nome: me.nickname };
  },

  async renovar(refreshToken) {
    const { clientId, clientSecret } = await credenciais();
    return toTokens(
      await token({ grant_type: "refresh_token", client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken }),
    );
  },

  async tarifa(conta, termo) {
    const [sug] = await api<{ category_id: string; category_name?: string }[]>(
      `/sites/MLB/domain_discovery/search?limit=1&q=${encodeURIComponent(termo)}`,
      conta.accessToken,
    );
    if (!sug?.category_id) return null;
    // Preço de R$ 100: acima da faixa de custo fixo, sobra só a porcentagem da categoria.
    const precos = await api<{ listing_type_id: string; sale_fee_details?: { percentage_fee?: number } }[]>(
      `/sites/MLB/listing_prices?price=100&category_id=${sug.category_id}`,
      conta.accessToken,
    );
    const pct = (tipo: string) => Number(precos.find((p) => p.listing_type_id === tipo)?.sale_fee_details?.percentage_fee ?? 0);
    const cat = await api<{ name?: string; path_from_root?: { name: string }[] }>(`/categories/${sug.category_id}`, conta.accessToken).catch(() => null);
    const caminho = cat?.path_from_root?.map((c) => c.name).slice(-2).join(" > ") || cat?.name || sug.category_name || sug.category_id;
    if (!pct("gold_special") && !pct("gold_pro")) return null;
    return { categoriaId: sug.category_id, categoria: caminho, classico: pct("gold_special"), premium: pct("gold_pro") };
  },

  async publicar(conta, produto, anuncio) {
    let categoria = anuncio.categoria;
    if (!categoria) {
      const sugestoes = await api<{ category_id: string }[]>(
        `/sites/MLB/domain_discovery/search?limit=1&q=${encodeURIComponent(anuncio.titulo)}`,
        conta.accessToken,
      );
      categoria = sugestoes[0]?.category_id;
      if (!categoria) throw new MarketplaceError("Mercado Livre não sugeriu categoria; informe o ID da categoria (ex.: MLB1234).");
    }

    const corpo: Record<string, unknown> = {
      title: anuncio.titulo.slice(0, 60),
      category_id: categoria,
      price: anuncio.preco,
      currency_id: "BRL",
      available_quantity: Math.max(1, anuncio.estoque),
      buying_mode: "buy_it_now",
      condition: "new",
      // Clássico = gold_special; Premium = gold_pro (parcelado sem juros, comissão maior).
      listing_type_id: anuncio.tipoAnuncio === "premium" ? "gold_pro" : "gold_special",
      // Automático: o ML aplica a regra dele (grátis obrigatório a partir de R$ 79). Sempre/nunca: força.
      // Sempre Mercado Envios (me2): sem dizer o modo, o ML tenta o me1 e recusa ("User has not mode me1").
      shipping: {
        mode: "me2",
        local_pick_up: false,
        ...(anuncio.freteGratis === "sempre" || anuncio.freteGratis === "nunca" ? { free_shipping: anuncio.freteGratis === "sempre" } : {}),
      },
      pictures: produto.imagens.map((source) => ({ source })),
      attributes: [
        { id: "SELLER_SKU", value_name: produto.sku },
        { id: "BRAND", value_name: (await identidade()).marca },
        { id: "MANUFACTURER", value_name: (await identidade()).marca },
        { id: "MODEL", value_name: produto.sku },
        ...(produto.gtin ? [{ id: "GTIN", value_name: produto.gtin }] : []),
        // Variação: a cor diferencia os itens da mesma família.
        ...(produto.atributos?.Cor ? [{ id: "COLOR", value_name: produto.atributos.Cor }] : []),
      ],
    };
    // Atributos obrigatórios da categoria que ainda faltam (Fabricante, Marca...): preenchidos antes de enviar.
    (corpo.attributes as { id: string; value_name: string }[]).push(...(await atributosObrigatorios(conta.accessToken, categoria, produto, corpo.attributes as { id: string }[])));
    const publicar = (body: Record<string, unknown>) =>
      api<{ id: string; permalink: string }>("/items", conta.accessToken, { method: "POST", body: JSON.stringify(body) });
    let item: { id: string; permalink: string };
    try {
      item = await publicar(corpo);
    } catch (e) {
      // Contas no modelo "User Products": o anúncio pede family_name (nome da família, que agrupa as variações)
      // e o ML monta o título sozinho.
      if (!/family_name/i.test((e as Error).message)) throw e;
      const { title: _t, ...semTitulo } = corpo;
      const familia = (anuncio.familia ?? anuncio.titulo).slice(0, 60);
      try {
        item = await publicar({ ...semTitulo, family_name: familia });
      } catch (e2) {
        if (!/title/i.test((e2 as Error).message)) throw e2;
        item = await publicar({ ...corpo, family_name: familia });
      }
    }

    if (anuncio.descricao) {
      await api(`/items/${item.id}/description`, conta.accessToken, {
        method: "POST",
        body: JSON.stringify({ plain_text: textoPuroML(anuncio.descricao) }),
      }).catch(() => undefined); // o anúncio já existe; a descrição pode ser ajustada depois
    }
    return { idExterno: item.id, link: item.permalink };
  },

  async atualizar(conta, id, m) {
    const put = (body: object) => api(`/items/${id}`, conta.accessToken, { method: "PUT", body: JSON.stringify(body) });
    const descricao = JSON.stringify({ plain_text: textoPuroML(m.descricao ?? "") });
    return aplicarCampos([
      // O ML não deixa trocar o título depois da primeira venda, nem em anúncios "User Products" (ele monta o título).
      [
        "titulo",
        m.titulo !== undefined &&
          (() =>
            put({ title: m.titulo!.slice(0, 60) }).catch(async (e: Error) => {
              if (!/family_name/i.test(e.message)) throw e;
              // Anúncio do modelo novo (User Products): o ML monta o título a partir do nome da família.
              await put({ family_name: m.titulo!.slice(0, 60) }).catch(() => {
                throw new Error(
                  "anúncio do modelo novo do Mercado Livre: o título é montado pelo próprio ML e não pode ser trocado pela API (só editando o anúncio no site do ML)",
                );
              });
            })),
      ],
      // PUT troca a descrição; anúncio que nunca teve descrição precisa de POST.
      [
        "descricao",
        m.descricao !== undefined &&
          (() =>
            api(`/items/${id}/description`, conta.accessToken, { method: "PUT", body: descricao }).catch(() =>
              api(`/items/${id}/description`, conta.accessToken, { method: "POST", body: descricao }),
            )),
      ],
      ["fotos", m.fotos?.length && (() => put({ pictures: m.fotos!.slice(0, 10).map((u) => ({ source: fotoJpeg(u) })) }))],
      ["preco", m.preco !== undefined && (() => put({ price: m.preco }))],
      ["estoque", m.estoque !== undefined && (() => put({ available_quantity: Math.max(0, m.estoque!) }))],
    ]);
  },

  async anuncios(conta) {
    return detalhesItens(conta, await idsDoVendedor(conta));
  },

  async porSku(conta, skus) {
    // Busca direta pelo SKU (não depende de listar a conta inteira): é o que confere antes de publicar.
    // O SKU pode estar só na variação do anúncio: o achado leva o SKU procurado, para casar com o cadastro.
    const skuDoId = new Map<string, string>();
    for (const sku of [...new Set(skus.map((x) => x.trim()).filter(Boolean))]) {
      const r = await api<{ results: string[] }>(`/users/${conta.idExterno}/items/search?${new URLSearchParams({ seller_sku: sku })}`, conta.accessToken);
      for (const id of r.results ?? []) skuDoId.set(id, sku);
    }
    return (await detalhesItens(conta, [...skuDoId.keys()])).map((x) => ({ ...x, sku: skuDoId.get(x.idExterno) ?? x.sku }));
  },

  async importar(conta, link) {
    // Medida do ML ("10 cm", "300 g", "0,5 kg") em número na unidade pedida.
    const medida = (v: string | null | undefined, unidade: "cm" | "g") => {
      const m = String(v ?? "").replace(",", ".").match(/([\d.]+)\s*(mm|cm|m|kg|g)?/i);
      if (!m) return undefined;
      const n = Number(m[1]);
      const u = (m[2] ?? unidade).toLowerCase();
      if (unidade === "cm") return u === "mm" ? n / 10 : u === "m" ? n * 100 : n;
      return u === "kg" ? n * 1000 : n;
    };
    const atributo = (lista: { id: string; value_name: string | null }[] | undefined, ...ids: string[]) =>
      lista?.find((a) => ids.includes(a.id) && a.value_name)?.value_name ?? undefined;

    // Produto de catálogo (/p/MLB...): liberado para qualquer conta.
    const catalogo = link.match(/\/p\/(MLB\d+)/i)?.[1]?.toUpperCase();
    if (catalogo) {
      const p = await api<{ name: string; pictures?: { url: string }[]; attributes?: { id: string; value_name: string | null }[]; short_description?: { content?: string } }>(
        `/products/${catalogo}`,
        conta.accessToken,
      ).catch(() => null);
      if (!p) return null;
      return {
        titulo: p.name,
        descricao: p.short_description?.content ?? "",
        fotos: (p.pictures ?? []).map((f) => f.url.replace(/^http:/, "https:")),
        videos: [],
        gtin: atributo(p.attributes, "GTIN"),
      };
    }
    // Link novo da página do produto do vendedor (/up/MLBU123...): acha o anúncio desta conta com esse produto.
    const mlbu = link.match(/MLBU\d{6,}/i)?.[0]?.toUpperCase();
    let id = link.match(/item_id[:=](MLB\d{6,})/i)?.[1]?.toUpperCase();
    if (!id && mlbu) {
      const r = await api<{ results?: string[] }>(`/users/${conta.idExterno}/items/search?user_product_id=${mlbu}`, conta.accessToken).catch(() => null);
      id = r?.results?.[0];
      if (!id) return null;
    }
    // Anúncio (MLB-123...): o ML só libera os anúncios da própria conta.
    if (!id) {
      const num = link.match(/MLB-?(\d{6,})/i)?.[1];
      if (!num) return null;
      id = `MLB${num}`;
    }
    type Item = {
      title: string;
      price: number;
      permalink: string;
      seller_custom_field: string | null;
      pictures?: { secure_url?: string; url?: string }[];
      attributes?: { id: string; value_name: string | null }[];
    };
    const it = await api<Item>(`/items/${id}`, conta.accessToken).catch(() => null);
    if (!it) return null;
    const desc = await api<{ plain_text?: string }>(`/items/${id}/description`, conta.accessToken).catch(() => null);
    return {
      titulo: it.title,
      descricao: desc?.plain_text ?? "",
      fotos: (it.pictures ?? []).map((f) => (f.secure_url || f.url || "").replace(/^http:/, "https:")).filter(Boolean),
      videos: [],
      preco: it.price,
      sku: it.seller_custom_field || atributo(it.attributes, "SELLER_SKU"),
      gtin: atributo(it.attributes, "GTIN"),
      // Embalagem informada pelo vendedor (SELLER_PACKAGE_*) primeiro; depois a do produto.
      pesoG: medida(atributo(it.attributes, "SELLER_PACKAGE_WEIGHT", "PACKAGE_WEIGHT", "WEIGHT"), "g"),
      alturaCm: medida(atributo(it.attributes, "SELLER_PACKAGE_HEIGHT", "PACKAGE_HEIGHT", "HEIGHT"), "cm"),
      larguraCm: medida(atributo(it.attributes, "SELLER_PACKAGE_WIDTH", "PACKAGE_WIDTH", "WIDTH"), "cm"),
      comprimentoCm: medida(atributo(it.attributes, "SELLER_PACKAGE_LENGTH", "PACKAGE_LENGTH", "LENGTH", "DEPTH"), "cm"),
      idExterno: id,
      link: it.permalink,
    };
  },

  async situacao(conta, ids) {
    const out: Record<string, "publicado" | "pausado" | "encerrado"> = {};
    for (let i = 0; i < ids.length; i += 20) {
      const lote = ids.slice(i, i + 20);
      const r = await api<{ code: number; body: { id?: string; status?: string } }[]>(`/items?ids=${lote.join(",")}&attributes=id,status`, conta.accessToken).catch(() => null);
      if (!r) continue;
      r.forEach(({ code, body }, j) => {
        const id = body?.id ?? lote[j]!;
        // 404 = excluído; closed/inactive = encerrado; paused = pausado; o resto (active, under_review) segue no ar.
        if (code === 404 || body?.status === "closed" || body?.status === "inactive") out[id] = "encerrado";
        else if (code === 200) out[id] = body.status === "paused" ? "pausado" : "publicado";
      });
    }
    return out;
  },

  async raiox(conta, ids) {
    type Item = { id: string; pictures?: unknown[]; listing_type_id?: string; shipping?: { free_shipping?: boolean }; sold_quantity?: number };
    type Regra = { status?: string; wordings?: { title?: string } };
    type Perf = { score?: number; level?: string; buckets?: { variables?: { status?: string; rules?: Regra[] }[] }[] };
    const NIVEL: Record<string, string> = { good: "bom", professional: "profissional", standard: "padrão", basic: "básico", bad: "ruim" };
    const out: Record<string, DadosRaioX> = {};
    for (const id of ids) {
      const [item, visitas, perf] = await Promise.all([
        api<Item>(`/items/${encodeURIComponent(id)}`, conta.accessToken).catch(() => null),
        api<{ total_visits?: number }>(`/items/${encodeURIComponent(id)}/visits/time_window?last=30&unit=day`, conta.accessToken).catch(() => null),
        api<Perf>(`/item/${encodeURIComponent(id)}/performance`, conta.accessToken).catch(() => null),
      ]);
      // Ações que o próprio ML pede para o anúncio subir de nível (as que ainda não foram cumpridas).
      const acoes = [
        ...new Set(
          (perf?.buckets ?? [])
            .flatMap((b) => b.variables ?? [])
            .flatMap((v) => v.rules ?? [])
            .filter((r) => r.status && r.status !== "COMPLETED" && r.wordings?.title)
            .map((r) => r.wordings!.title!),
        ),
      ];
      out[id] = {
        visitas: visitas?.total_visits,
        periodo: "30d",
        vendasTotal: item?.sold_quantity,
        fotos: item?.pictures?.length,
        premium: item?.listing_type_id ? item.listing_type_id === "gold_pro" : undefined,
        freteGratis: item?.shipping ? Boolean(item.shipping.free_shipping) : undefined,
        qualidade: perf && typeof perf.score === "number" ? { nota: Math.round(perf.score), nivel: NIVEL[perf.level ?? ""] ?? perf.level ?? "", acoes } : undefined,
      };
    }
    return out;
  },

  async metricas(conta, ids) {
    // A API de visitas aceita um anúncio por vez: visitas totais desde a publicação.
    const out: Record<string, { visitas: number; curtidas: number }> = {};
    for (const id of ids) {
      const r = await api<Record<string, number>>(`/visits/items?ids=${encodeURIComponent(id)}`, conta.accessToken).catch(() => null);
      if (r && typeof r[id] === "number") out[id] = { visitas: r[id], curtidas: 0 };
    }
    return out;
  },

  async taxas(conta, _id, dados) {
    // Tarifa de venda (comissão + tarifa fixa) vem em cada item; o frete que o vendedor paga, no custo do envio.
    const d = dados as { pedido?: { status?: string; order_items?: { sale_fee?: number; quantity?: number }[]; shipping?: { id?: number } } } | null;
    const pedido = d?.pedido;
    if (!pedido) return { taxas: 0, freteVendedor: 0, final: true };
    if (pedido.status === "cancelled") return { taxas: 0, freteVendedor: 0, final: true };
    const taxas = (pedido.order_items ?? []).reduce((s, i) => s + (Number(i.sale_fee) || 0) * (Number(i.quantity) || 1), 0);
    let freteVendedor = 0;
    let freteOk = !pedido.shipping?.id;
    if (pedido.shipping?.id) {
      const c = await api<{ senders?: { cost?: number }[] }>(`/shipments/${pedido.shipping.id}/costs`, conta.accessToken).catch(() => null);
      if (c) {
        freteVendedor = (c.senders ?? []).reduce((s, x) => s + (Number(x.cost) || 0), 0);
        freteOk = true;
      }
    }
    return { taxas: Math.round(taxas * 100) / 100, freteVendedor: Math.round(freteVendedor * 100) / 100, final: freteOk && pedido.status === "paid" };
  },

  async pedidos(conta, { desde, ate, porAtualizacao, reconferir = [] }) {
    type Pedido = {
      id: number;
      status: string;
      total_amount: number;
      paid_amount?: number;
      date_created: string;
      buyer?: { nickname?: string; first_name?: string; last_name?: string };
      shipping?: { id?: number };
      pack_id?: number | null;
      tags?: string[];
      order_items?: { item: { id: string; title: string; seller_sku?: string | null }; quantity: number; unit_price: number }[];
    };
    type Envio = {
      receiver_address?: {
        receiver_name?: string;
        receiver_phone?: string;
        address_line?: string;
        street_name?: string;
        street_number?: string;
        comment?: string;
        neighborhood?: { name?: string };
        zip_code?: string;
        city?: { name?: string };
        state?: { id?: string };
      };
      lead_time?: { cost?: number };
      status?: string;
    };
    // O pedido fica "paid" mesmo depois de enviado/entregue: o andamento real está no envio.
    const statusReal = (o: Pedido, envio: Envio | null) => {
      if (o.status !== "paid" && o.status !== "partially_refunded") return o.status;
      const e = envio?.status ?? "";
      if (e === "delivered" || o.tags?.includes("delivered")) return "delivered";
      if (e === "shipped" || e === "not_delivered") return "shipped";
      return o.status;
    };
    const montar = async (o: Pedido): Promise<PedidoExterno> => {
      // Endereço e frete ficam no envio; sem ele o pedido entra do mesmo jeito.
      const envio = o.shipping?.id ? await api<Envio>(`/shipments/${o.shipping.id}`, conta.accessToken).catch(() => null) : null;
      const end = envio?.receiver_address;
      const fiscal = await api<{ buyer?: { billing_info?: { identification?: { number?: string } } } }>(
        `/orders/${o.id}/billing_info`,
        conta.accessToken,
        { headers: { "x-version": "2" } },
      ).catch(() => null);
      const documento = fiscal?.buyer?.billing_info?.identification?.number;
      return {
        idExterno: String(o.id),
        status: statusReal(o, envio),
        total: o.paid_amount ?? o.total_amount,
        frete: envio?.lead_time?.cost ?? 0,
        comprador: [o.buyer?.first_name, o.buyer?.last_name].filter(Boolean).join(" ") || o.buyer?.nickname || "",
        data: new Date(o.date_created),
        itens: (o.order_items ?? []).map((i) => ({
          idAnuncio: i.item.id,
          sku: i.item.seller_sku ?? "",
          titulo: i.item.title,
          quantidade: i.quantity,
          valorUnitario: i.unit_price,
        })),
        entrega: end
          ? {
              nome: end.receiver_name ?? "",
              documento,
              telefone: end.receiver_phone,
              endereco: end.address_line ?? "",
              logradouro: end.street_name,
              numero: end.street_number,
              complemento: end.comment,
              bairro: end.neighborhood?.name,
              cidade: end.city?.name ?? "",
              uf: (end.state?.id ?? "").replace(/^BR-/, ""),
              cep: end.zip_code ?? "",
            }
          : null,
        dados: { pedido: o, envio, fiscal },
      };
    };
    const out: PedidoExterno[] = [];
    for (let offset = 0; offset < 5000; offset += 50) {
      const q = new URLSearchParams({
        seller: conta.idExterno,
        [porAtualizacao ? "order.date_last_updated.from" : "order.date_created.from"]: desde.toISOString().replace("Z", "-00:00"),
        ...(ate ? { [porAtualizacao ? "order.date_last_updated.to" : "order.date_created.to"]: ate.toISOString().replace("Z", "-00:00") } : {}),
        sort: "date_desc",
        limit: "50",
        offset: String(offset),
      });
      const r = await api<{ results: Pedido[]; paging?: { total?: number } }>(`/orders/search?${q}`, conta.accessToken);
      for (const o of r.results) out.push(await montar(o));
      if (r.results.length < 50) break;
    }
    // Pedidos ainda em aberto que a busca por atualização não trouxe: o ML nem sempre marca o pedido
    // como alterado quando só o envio muda (enviado/entregue). Confere um a um.
    for (const id of reconferir.filter((id) => !out.some((p) => p.idExterno === id))) {
      const o = await api<Pedido>(`/orders/${id}`, conta.accessToken).catch(() => null);
      if (o) out.push(await montar(o));
    }
    return out;
  },
};

type AtributoML = { id: string; name?: string; value_type?: string; tags?: Record<string, unknown>; values?: { id: string; name: string }[] };

/** Obrigatórios da categoria que faltam: marca/fabricante (marca própria da empresa), material e cor do produto, e "não se aplica" no resto. */
async function atributosObrigatorios(token: string, categoria: string, produto: Produto, jaTem: { id: string }[]) {
  const attrs = await api<AtributoML[]>(`/categories/${encodeURIComponent(categoria)}/attributes`, token).catch(() => [] as AtributoML[]);
  const tem = new Set(jaTem.map((a) => a.id));
  const { marca } = await identidade();
  const out: { id: string; value_name: string }[] = [];
  for (const a of Array.isArray(attrs) ? attrs : []) {
    const t = a.tags ?? {};
    if (!(t.required || t.catalog_required || t.conditional_required) || t.read_only || t.fixed || tem.has(a.id)) continue;
    const nome = `${a.id} ${a.name ?? ""}`;
    const opcoes = a.values ?? [];
    let v = "";
    if (/BRAND|MANUFACTURER|fabricante|marca/i.test(nome)) v = marca;
    else if (/MODEL|modelo/i.test(nome)) v = produto.sku;
    else if (/MATERIAL/i.test(nome)) v = produto.material || "PLA";
    else if (/COLOR|cor\b/i.test(nome)) v = produto.cor || "Variada";
    else if (opcoes.length) v = (opcoes.find((o) => /n[aã]o se aplica|outro|gen[eé]ric|sem\b/i.test(o.name)) ?? opcoes[0]!).name;
    else if (a.value_type === "string" || !a.value_type) v = "Não se aplica";
    if (!v) continue;
    // Com lista fechada, usa o nome exato da opção quando existir (ex.: a marca já cadastrada no ML).
    const igual = opcoes.find((o) => o.name.toLowerCase() === v.toLowerCase());
    out.push({ id: a.id, value_name: (igual?.name ?? v).slice(0, 255) });
  }
  return out;
}
