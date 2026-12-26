import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { configuracoes, pedidosMarketplace } from "@/db/schema";
import { decrypt, encrypt, mask } from "./crypto";
import { PARAMETROS_PADRAO, type ParametrosImpressao } from "./impressao";
import { FAIXAS_PADRAO, FAIXAS_PREMIUM_ML, lerFaixas, type ParametrosPreco } from "./precificacao";

/** Todas as chaves configuráveis pela tela de Configurações › Integrações. */
export const SETTINGS = {
  "gemini.apiKey": { label: "Chave da API Gemini", secret: true, group: "IA (Google Gemini)" },
  "gemini.model": { label: "Modelo Gemini", secret: false, group: "IA (Google Gemini)", placeholder: "gemini-3.6-flash" },
  "gemini.modeloImagem": { label: "Modelo para gerar imagens", secret: false, group: "IA (Google Gemini)", placeholder: "gemini-3.1-flash-image" },
  "ia.aprender": { label: "Aprender com as conversas (guardar fatos e preferências na memória)", secret: false, group: "IA (Google Gemini)", options: ["sim", "nao"] },
  "ia.instrucoes": { label: "Instruções fixas para o assistente (tom, regras, o que evitar)", secret: false, group: "IA (Google Gemini)", multiline: true, placeholder: "Ex.: responda curto; sempre calcule o preço para os 3 marketplaces; evite PETG para peças de cozinha." },

  "impressora.mesa": {
    label: "Mesa (placa)",
    secret: false,
    group: "Impressora 3D",
    options: ["Textured PEI", "Smooth PEI", "Cool Plate SuperTack", "Engineering Plate", "High Temp Plate"],
  },
  "impressora.fatiador": { label: "Fatiador", secret: false, group: "Impressora 3D", options: ["Bambu Studio", "OrcaSlicer", "Bambu Handy (celular)"] },
  "impressora.materiais": { label: "Materiais que usamos", secret: false, group: "Impressora 3D", placeholder: "PLA Basic, PLA Matte, PLA Silk, PETG HF, TPU 95A" },
  "impressora.ambiente": { label: "Ambiente da impressora", secret: false, group: "Impressora 3D", placeholder: "Ex.: sala sem ar-condicionado, 28 °C, umidade alta" },
  "impressora.observacoes": {
    label: "Observações (upgrades, problemas conhecidos, perfis que funcionam)",
    secret: false,
    group: "Impressora 3D",
    multiline: true,
    placeholder: "Ex.: secadora de filamento; PETG sai melhor a 250 °C; altura de camada padrão 0,20 mm.",
  },

  "seguranca.exigir2fa": { label: "Exigir verificação em duas etapas (código por e-mail) de todos os usuários", secret: false, group: "Segurança", options: ["nao", "sim"] },

  "fiscal.difalSimples": { label: "Calcular DIFAL no Simples (venda interestadual a consumidor)", secret: false, group: "Fiscal", options: ["nao", "sim"] },
  "fiscal.aproximadoPadrao": { label: "% aproximado de tributos (Lei 12.741) quando o NCM não tiver", secret: false, group: "Fiscal", placeholder: "0" },

  "apicpf.chave": { label: "Chave da API (X-API-KEY)", secret: true, group: "Consulta de CPF (APICPF)" },
  "apicpf.limiteDia": { label: "Limite de consultas por dia", secret: false, group: "Consulta de CPF (APICPF)", placeholder: "100" },
  "apicpf.limiteMinuto": { label: "Limite de consultas por minuto", secret: false, group: "Consulta de CPF (APICPF)", placeholder: "6" },

  "mercadolivre.clientId": { label: "App ID (client_id)", secret: false, group: "Mercado Livre" },
  "mercadolivre.clientSecret": { label: "Secret Key", secret: true, group: "Mercado Livre" },

  "shopee.partnerId": { label: "Partner ID", secret: false, group: "Shopee" },
  "shopee.partnerKey": { label: "Partner Key", secret: true, group: "Shopee" },
  "shopee.ambiente": { label: "Ambiente", secret: false, group: "Shopee", options: ["producao", "sandbox"] },

  "afiliados.appId": { label: "App ID", secret: false, group: "Shopee · preços da concorrência" },
  "afiliados.secret": { label: "Senha (Secret)", secret: true, group: "Shopee · preços da concorrência" },

  "push.googleServices": {
    label: "Arquivo google-services.json do app Android (cole o conteúdo)",
    secret: false,
    group: "Notificações no celular (Firebase)",
    multiline: true,
    placeholder: '{ "project_info": { "project_number": "...", "project_id": "..." }, "client": [ ... ] }',
  },
  "push.contaServico": {
    label: "Chave da conta de serviço do Firebase (arquivo .json gerado em Contas de serviço)",
    secret: true,
    group: "Notificações no celular (Firebase)",
    multiline: true,
    placeholder: '{ "type": "service_account", "project_id": "...", "private_key": "-----BEGIN PRIVATE KEY-----..." }',
  },
  "videos.cookies": {
    label: "Cookies das redes (arquivo cookies.txt, formato Netscape) — para Instagram, Facebook e Threads, que pedem login",
    secret: true,
    group: "Conversor de vídeo",
    multiline: true,
    placeholder: "# Netscape HTTP Cookie File\n.instagram.com\tTRUE\t/\tTRUE\t0\tsessionid\t...",
  },

  "meta.anuncios.magalu": { label: "Magalu: anúncios ativos para a loja ganhar tração (o Magalu indicou 30)", secret: false, group: "Metas da loja", placeholder: "30" },
  "meta.anuncios.mercadolivre": { label: "Mercado Livre: anúncios ativos (sem número oficial; referência 30)", secret: false, group: "Metas da loja", placeholder: "30" },
  "meta.anuncios.tiktok": { label: "TikTok Shop: anúncios ativos (referência 30)", secret: false, group: "Metas da loja", placeholder: "30" },
  "meta.anuncios.shopee": { label: "Shopee: anúncios ativos (lojas que mais vendem: 40 a 50)", secret: false, group: "Metas da loja", placeholder: "40" },
  "modelos3d.cadastrarSozinho": {
    label: "Cadastrar sozinho, como produto, os modelos 3D do Plano da IA que a licença deixa vender (anunciar continua com você)",
    secret: false,
    group: "Impressora 3D",
    options: ["sim", "nao"],
  },
  "makerworld.email": { label: "E-mail da conta Bambu Lab (MakerWorld)", secret: false, group: "Conta Bambu Lab (MakerWorld)" },
  "makerworld.token": { label: "Chave de acesso (preenchida pelo login abaixo)", secret: true, group: "Conta Bambu Lab (MakerWorld)" },
  "makerworld.validade": { label: "Validade da chave", secret: false, group: "Conta Bambu Lab (MakerWorld)" },
  "myminifactory.chave": { label: "API Key / Client Key do app criado em myminifactory.com › Settings › Developer", secret: true, group: "MyMiniFactory" },
  "cults.usuario": { label: "API user (o seu apelido, o 2º campo com COPY na tela API Keys do Cults)", secret: false, group: "Cults" },
  "cults.chave": { label: "API key code (o 1º campo com COPY, que o Cults mostra uma vez só)", secret: true, group: "Cults" },
  "tiktok.appKey": { label: "App Key", secret: false, group: "TikTok Shop" },
  "tiktok.appSecret": { label: "App Secret", secret: true, group: "TikTok Shop" },
  "tiktok.serviceId": { label: "Service ID (página do app no Partner Center)", secret: false, group: "TikTok Shop" },
  "magalu.clientId": { label: "Client ID (do idm client create)", secret: false, group: "Magalu" },
  "magalu.clientSecret": { label: "Client Secret (do idm client create)", secret: true, group: "Magalu" },
  "magalu.etiquetas": {
    label: "Etiquetas pela API (liga a permissão de logística: rode antes o comando add-scope abaixo e reconecte a conta)",
    secret: false,
    group: "Magalu",
    options: ["desligado", "ligado"],
  },

  "impressao.custoFilamentoKg": { label: "Custo do filamento padrão (R$ por rolo de 1.000 g)", secret: false, group: "Impressão 3D: custos", placeholder: "120" },
  "impressao.potenciaW": { label: "Consumo médio da impressora (W)", secret: false, group: "Impressão 3D: custos", placeholder: "95" },
  "impressao.custoKwh": { label: "Tarifa de energia (R$/kWh)", secret: false, group: "Impressão 3D: custos", placeholder: "0.95" },
  "impressao.tamanhoMaxCm": { label: "Maior peça para a pesquisa de mercado (cm) — vazio = maior impressora menos 1 cm", secret: false, group: "Impressão 3D: custos", placeholder: "17" },
  "impressao.margem": { label: "Lucro desejado sobre o custo (%)", secret: false, group: "Precificação: geral", placeholder: "60" },
  "precificacao.imposto": { label: "Imposto sobre a venda (%) — Simples", secret: false, group: "Precificação: geral", placeholder: "6" },
  "precificacao.lucroMinimo": { label: "Lucro mínimo por peça (R$) — o sugerido nunca deixa menos que isso", secret: false, group: "Precificação: geral", placeholder: "10" },
  "precificacao.precoMinimo": { label: "Preço mínimo de venda (R$) — nenhuma plataforma abaixo disso", secret: false, group: "Precificação: geral", placeholder: "19,90" },
  "produtos.estoqueInicial": { label: "Estoque inicial de todo produto novo (unidades)", secret: false, group: "Produtos", placeholder: "100" },
  "precificacao.embalagem": { label: "Embalagem por pedido (R$)", secret: false, group: "Precificação: geral", placeholder: "0" },

  "mercadolivre.tipoAnuncio": { label: "Tipo de anúncio", secret: false, group: "Precificação: Mercado Livre", options: ["classico", "premium"] },
  "mercadolivre.faixas": { label: "Clássico: comissão e taxa fixa por faixa", secret: false, group: "Precificação: Mercado Livre", placeholder: "78.99:14%+6.5; *:14%" },
  "mercadolivre.faixasPremium": { label: "Premium: comissão e taxa fixa por faixa", secret: false, group: "Precificação: Mercado Livre", placeholder: "78.99:19%+6.5; *:19%" },
  "mercadolivre.freteGratis": { label: "Frete grátis nos anúncios", secret: false, group: "Precificação: Mercado Livre", options: ["automatico", "sempre", "nunca"] },
  "mercadolivre.freteAcima": { label: "Frete grátis obrigatório a partir de (R$)", secret: false, group: "Precificação: Mercado Livre", placeholder: "79" },
  "mercadolivre.campanha": { label: "Desconto de campanha (%)", secret: false, group: "Precificação: Mercado Livre", placeholder: "10" },
  "mercadolivre.frete": { label: "Sua parte do frete grátis (R$ por venda)", secret: false, group: "Precificação: Mercado Livre", placeholder: "0" },
  "mercadolivre.prazo": { label: "Prazo para receber (dias após a venda)", secret: false, group: "Precificação: Mercado Livre", placeholder: "30" },
  "shopee.faixas": { label: "Comissão e taxa fixa por faixa de preço (vazio = tabela oficial)", secret: false, group: "Precificação: Shopee", placeholder: "79.99:20%+4.5; 99.99:14%+16; 199.99:14%+20; *:14%+26" },
  "shopee.tipoVendedor": { label: "Sua loja na Shopee é", secret: false, group: "Precificação: Shopee", options: ["cpf", "cnpj"] },
  "shopee.adicionalCpf": { label: "Adicional por item do CPF acima de 450 pedidos em 90 dias (R$)", secret: false, group: "Precificação: Shopee", placeholder: "3" },
  "shopee.campanha": { label: "Desconto de campanha (%)", secret: false, group: "Precificação: Shopee", placeholder: "10" },
  "shopee.frete": { label: "Frete pago pelo vendedor (R$)", secret: false, group: "Precificação: Shopee", placeholder: "0" },
  "shopee.prazo": { label: "Prazo para receber (dias após a venda)", secret: false, group: "Precificação: Shopee", placeholder: "15" },
  "magalu.faixas": { label: "Comissão e taxa fixa por faixa de preço (vazio = contrato)", secret: false, group: "Precificação: Magalu", placeholder: "9.99:18%; *:18%+5" },
  "magalu.campanha": { label: "Desconto de campanha (%)", secret: false, group: "Precificação: Magalu", placeholder: "10" },
  "magalu.frete": { label: "Frete pago pelo vendedor (R$)", secret: false, group: "Precificação: Magalu", placeholder: "0" },
  "magalu.prazo": { label: "Prazo para receber (dias após a venda)", secret: false, group: "Precificação: Magalu", placeholder: "30" },
  "tiktok.faixas": { label: "Comissão e taxa fixa por faixa de preço (vazio = tabela oficial)", secret: false, group: "Precificação: TikTok Shop", placeholder: "49.99:10%+4; *:6%+6" },
  "tiktok.campanha": { label: "Desconto de campanha (%)", secret: false, group: "Precificação: TikTok Shop", placeholder: "0" },
  "tiktok.frete": { label: "Frete pago pelo vendedor (R$) — programa de frete grátis: 6% do preço, até R$ 50", secret: false, group: "Precificação: TikTok Shop", placeholder: "0" },
  "tiktok.prazo": { label: "Prazo para receber (dias após a venda)", secret: false, group: "Precificação: TikTok Shop", placeholder: "15" },
  "loja.faixas": { label: "Taxas da loja própria (cartão/gateway) por faixa", secret: false, group: "Precificação: loja própria", placeholder: "*:0%" },
  "loja.frete": { label: "Frete pago pela loja (R$)", secret: false, group: "Precificação: loja própria", placeholder: "0" },
} as const satisfies Record<
  string,
  { label: string; secret: boolean; group: string; placeholder?: string; options?: readonly string[]; multiline?: boolean }
>;

export type SettingKey = keyof typeof SETTINGS;

/** Grupos que ficam na aba Impressora 3D de Configurações. */
export const GRUPOS_IMPRESSORA = ["Impressora 3D", "Impressão 3D: custos"];
export function abaDoGrupo(grupo: string) {
  if (grupo.startsWith("Precificação") || grupo === "Metas da loja" || grupo === "Produtos") return "precificacao";
  if (GRUPOS_IMPRESSORA.includes(grupo)) return "impressora";
  return "integracoes";
}

export async function getSettings<K extends SettingKey>(keys: K[]): Promise<Record<K, string>> {
  const rows = await db.select().from(configuracoes).where(inArray(configuracoes.chave, keys));
  const out = Object.fromEntries(keys.map((k) => [k, ""])) as Record<K, string>;
  for (const r of rows) out[r.chave as K] = r.secreto ? decrypt(r.valor) : r.valor;
  return out;
}

export async function getSetting(key: SettingKey): Promise<string> {
  return (await getSettings([key]))[key];
}

/** Para exibir na tela: segredos mascarados, nunca o valor real. */
export async function getSettingsForDisplay() {
  const rows = await db.select().from(configuracoes);
  const map = new Map(rows.map((r) => [r.chave, r]));
  // Modelo de imagem fica de fora: o plano comercializado usa só o Gemini gratuito (sem geração de imagens).
  return (Object.keys(SETTINGS) as SettingKey[]).filter((k) => k !== "gemini.modeloImagem").map((k) => {
    const def = SETTINGS[k];
    const row = map.get(k);
    const value = row ? (row.secreto ? mask(decrypt(row.valor)) : row.valor) : "";
    return {
      key: k,
      label: def.label,
      secret: def.secret,
      group: def.group,
      placeholder: "placeholder" in def ? def.placeholder : undefined,
      options: "options" in def ? [...def.options] : undefined,
      multiline: "multiline" in def ? def.multiline : false,
      value,
      isSet: Boolean(row?.valor),
    };
  });
}

export async function setSetting(key: SettingKey, value: string) {
  const secret = SETTINGS[key].secret;
  const stored = secret ? encrypt(value) : value;
  await db
    .insert(configuracoes)
    .values({ chave: key, valor: stored, secreto: secret })
    .onConflictDoUpdate({ target: configuracoes.chave, set: { valor: stored, secreto: secret, atualizadoEm: new Date() } });
}

/** Pedidos da Shopee nos últimos 90 dias (regra do adicional do vendedor CPF). */
export async function pedidosShopee90d() {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(pedidosMarketplace)
    .where(and(eq(pedidosMarketplace.marketplace, "shopee"), gte(pedidosMarketplace.data, new Date(Date.now() - 90 * 86400_000))));
  return r?.n ?? 0;
}

/** Parâmetros de preço por canal (Configurações › Precificação); campos vazios usam os padrões. */
export async function getParametrosPreco(): Promise<ParametrosPreco> {
  const chaves = [
    "impressao.margem", "precificacao.imposto", "precificacao.embalagem", "precificacao.lucroMinimo", "precificacao.precoMinimo",
    "mercadolivre.faixas", "mercadolivre.faixasPremium", "mercadolivre.tipoAnuncio", "mercadolivre.freteGratis", "mercadolivre.freteAcima",
    "mercadolivre.campanha", "mercadolivre.frete",
    "shopee.faixas", "shopee.campanha", "shopee.frete", "shopee.tipoVendedor", "shopee.adicionalCpf",
    "magalu.faixas", "magalu.campanha", "magalu.frete",
    "tiktok.faixas", "tiktok.campanha", "tiktok.frete",
    "loja.faixas", "loja.frete",
  ] as const satisfies readonly SettingKey[];
  const s = await getSettings([...chaves]);
  const num = (v: string, d: number) => {
    const n = Number(v.replace(",", "."));
    return v && Number.isFinite(n) ? n : d;
  };
  const faixas = (v: string, padrao: string) => {
    try {
      return lerFaixas(v || padrao);
    } catch {
      return lerFaixas(padrao);
    }
  };
  return {
    margem: num(s["impressao.margem"], PARAMETROS_PADRAO.margem),
    imposto: num(s["precificacao.imposto"], 6),
    embalagem: num(s["precificacao.embalagem"], 0),
    lucroMinimo: num(s["precificacao.lucroMinimo"], 10),
    precoMinimo: num(s["precificacao.precoMinimo"], 19.9),
    canais: {
      mercadolivre: {
        faixas:
          s["mercadolivre.tipoAnuncio"] === "premium"
            ? faixas(s["mercadolivre.faixasPremium"], FAIXAS_PREMIUM_ML)
            : faixas(s["mercadolivre.faixas"], FAIXAS_PADRAO.mercadolivre),
        campanha: num(s["mercadolivre.campanha"], 10),
        // Frete grátis: "sempre" = a sua parte entra em toda venda; "nunca" = não entra; automático = a partir do limite.
        frete: s["mercadolivre.freteGratis"] === "nunca" ? 0 : num(s["mercadolivre.frete"], 0),
        freteAcima: s["mercadolivre.freteGratis"] === "sempre" ? 0 : num(s["mercadolivre.freteAcima"], 79),
      },
      shopee: {
        faixas: faixas(s["shopee.faixas"], FAIXAS_PADRAO.shopee),
        campanha: num(s["shopee.campanha"], 10),
        frete: num(s["shopee.frete"], 0),
        // Abaixo de R$ 9 (CNPJ) a taxa fixa é metade do preço; no CPF, abaixo de R$ 12 é regressiva (mesma aproximação).
        fixaMaxPct: 50,
        // CPF com mais de 450 pedidos em 90 dias: adicional por item (contado sozinho pelos pedidos da Shopee).
        adicional: s["shopee.tipoVendedor"] !== "cnpj" && (await pedidosShopee90d()) > 450 ? num(s["shopee.adicionalCpf"], 3) : 0,
      },
      magalu: { faixas: faixas(s["magalu.faixas"], FAIXAS_PADRAO.magalu), campanha: num(s["magalu.campanha"], 10), frete: num(s["magalu.frete"], 0) },
      tiktok: { faixas: faixas(s["tiktok.faixas"], FAIXAS_PADRAO.tiktok), campanha: num(s["tiktok.campanha"], 0), frete: num(s["tiktok.frete"], 0) },
      loja: { faixas: faixas(s["loja.faixas"], "*:0%"), campanha: 0, frete: num(s["loja.frete"], 0) },
    },
  };
}

export async function getParametrosImpressao(): Promise<ParametrosImpressao> {
  const s = await getSettings(["impressao.custoFilamentoKg", "impressao.potenciaW", "impressao.custoKwh", "impressao.margem"]);
  const num = (v: string, d: number) => {
    const n = Number(v.replace(",", "."));
    return v && Number.isFinite(n) ? n : d;
  };
  return {
    custoFilamentoKg: num(s["impressao.custoFilamentoKg"], PARAMETROS_PADRAO.custoFilamentoKg),
    potenciaW: num(s["impressao.potenciaW"], PARAMETROS_PADRAO.potenciaW),
    custoKwh: num(s["impressao.custoKwh"], PARAMETROS_PADRAO.custoKwh),
    margem: num(s["impressao.margem"], PARAMETROS_PADRAO.margem),
  };
}

/** Estoque com que todo produto novo nasce (Configurações › Precificação › Produtos; padrão 100). */
export async function estoqueInicialPadrao() {
  const t = (await getSetting("produtos.estoqueInicial")).trim();
  const v = Number(t.replace(",", "."));
  return t && Number.isFinite(v) && v >= 0 ? Math.round(v) : 100;
}
