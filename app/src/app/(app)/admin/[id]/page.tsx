import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { clientesPlataforma } from "@/db/schema";
import { requireDono } from "@/lib/auth";
import { ClientePlataformaForm, ExcluirClientePlataforma } from "../form";

export const metadata: Metadata = { title: "Cliente da plataforma" };

export default async function ClientePlataformaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireDono();
  const id = Number((await params).id);
  const c = Number.isInteger(id) ? await db.query.clientesPlataforma.findFirst({ where: eq(clientesPlataforma.id, id) }) : null;
  if (!c) notFound();
  return (
    <>
      <PageHeader
        title={c.nome}
        description="Dados do cliente e da assinatura."
        actions={
          <ExcluirClientePlataforma id={c.id} nome={c.nome} />
        }
      />
      <ClientePlataformaForm cliente={c} />
    </>
  );
}
