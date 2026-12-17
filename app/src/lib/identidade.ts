import "server-only";
import { cache } from "react";
import { db } from "@/db";

/**
 * Identidade da empresa que usa o sistema (Configurações › Empresa): nome, marca, logo e contato.
 * Tudo que aparece com o nome do cliente (menu, login, e-mails, termos, anúncios, IA) vem daqui;
 * nada de nome de empresa fixo no código.
 */
export type Identidade = {
  /** Nome curto exibido (nome fantasia, senão razão social). */
  nome: string;
  razaoSocial: string;
  cnpj: string;
  /** Marca própria dos produtos (Marca/Fabricante nos anúncios), em maiúsculas. */
  marca: string;
  slogan: string;
  /** Cores da marca (#rrggbb). */
  corPrincipal: string;
  corDestaque: string;
  /** Endereço público do logo, ou null (aí mostra as iniciais). */
  logo: string | null;
  logoArquivo: string;
  cidade: string;
  uf: string;
  email: string;
  telefone: string;
};

const PADRAO = "Minha empresa";
const COR = /^#[0-9a-fA-F]{6}$/;
export const COR_PRINCIPAL = "#1a5f9e";
export const COR_DESTAQUE = "#d4af37";

export const identidade = cache(async (): Promise<Identidade> => {
  const e = await db.query.empresa.findFirst().catch(() => undefined);
  const nome = (e?.nomeFantasia || e?.razaoSocial || "").trim() || PADRAO;
  return {
    nome,
    razaoSocial: e?.razaoSocial || nome,
    cnpj: e?.cnpj ?? "",
    marca: (e?.marca || e?.nomeFantasia || e?.razaoSocial || "").trim().toUpperCase() || "GENÉRICA",
    slogan: e?.slogan ?? "",
    corPrincipal: COR.test(e?.corPrincipal ?? "") ? e!.corPrincipal : COR_PRINCIPAL,
    corDestaque: COR.test(e?.corDestaque ?? "") ? e!.corDestaque : COR_DESTAQUE,
    logo: e?.logoArquivo ? `/logo-empresa?v=${encodeURIComponent(e.logoArquivo)}` : null,
    logoArquivo: e?.logoArquivo ?? "",
    cidade: e?.cidade ?? "",
    uf: e?.uf ?? "",
    email: e?.email ?? "",
    telefone: e?.telefone ?? "",
  };
});

/** Até duas iniciais do nome, para o selo quando não há logo. */
export function iniciaisDe(nome: string) {
  const p = nome.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((x) => x.length > 1 || /\d/.test(x));
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? p[0]?.[1] ?? "")).toUpperCase() || "E";
}

/** Dados para o componente MarcaEmpresa (pode ir para componentes do navegador). */
export async function dadosMarca() {
  const id = await identidade();
  return { nome: id.nome, slogan: id.slogan, logo: id.logo, iniciais: iniciaisDe(id.nome) };
}
