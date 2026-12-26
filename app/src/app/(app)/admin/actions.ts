"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { clientesPlataforma } from "@/db/schema";
import { requireDono } from "@/lib/auth";
import { onlyDigits } from "@/lib/utils";
import { proximoPagoAte } from "./plano";

export type FormState = { erro?: string; ok?: string } | null;

const str = z.string().trim();
const data = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")]).default("");
const Schema = z.object({
  id: z.coerce.number().int().optional(),
  nome: str.min(2, "Informe o nome do cliente"),
  documento: str.default(""),
  responsavel: str.default(""),
  email: z.union([z.literal(""), z.email("E-mail inválido")]).default(""),
  telefone: str.default(""),
  endereco: str.default(""),
  plano: str.default("Completo"),
  valorMensal: z.preprocess((v) => String(v ?? "").replace(/\./g, "").replace(",", ".") || "0", z.coerce.number().min(0, "Valor inválido")),
  diaVencimento: z.coerce.number().int().min(1, "Dia de vencimento entre 1 e 28").max(28, "Dia de vencimento entre 1 e 28"),
  pagoAte: data,
  situacao: z.enum(["teste", "ativo", "suspenso", "cancelado"]),
  inicio: data,
  observacoes: str.default(""),
});

const entries = (form: FormData) => Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

export async function salvarClientePlataforma(_: FormState, form: FormData): Promise<FormState> {
  await requireDono();
  const raw = entries(form);
  const parsed = Schema.safeParse({ ...raw, id: raw.id || undefined });
  if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  const { id, ...d } = parsed.data;
  const endereco = d.endereco && !/^https?:\/\//i.test(d.endereco) ? `https://${d.endereco}` : d.endereco;
  const valores = { ...d, endereco, documento: onlyDigits(d.documento), telefone: onlyDigits(d.telefone) };
  if (id) await db.update(clientesPlataforma).set(valores).where(eq(clientesPlataforma.id, id));
  else await db.insert(clientesPlataforma).values(valores);
  revalidatePath("/admin");
  redirect("/admin");
}

export async function registrarPagamento(form: FormData) {
  await requireDono();
  const id = Number(form.get("id"));
  const c = await db.query.clientesPlataforma.findFirst({ where: eq(clientesPlataforma.id, id) });
  if (!c) return;
  await db
    .update(clientesPlataforma)
    .set({ pagoAte: proximoPagoAte(c.pagoAte, c.diaVencimento), situacao: c.situacao === "suspenso" || c.situacao === "teste" ? "ativo" : c.situacao })
    .where(eq(clientesPlataforma.id, id));
  revalidatePath("/admin");
}

export async function excluirClientePlataforma(form: FormData) {
  await requireDono();
  await db.delete(clientesPlataforma).where(eq(clientesPlataforma.id, Number(form.get("id"))));
  revalidatePath("/admin");
  redirect("/admin");
}
