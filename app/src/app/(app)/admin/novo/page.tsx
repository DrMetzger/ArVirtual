import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireDono } from "@/lib/auth";
import { ClientePlataformaForm } from "../form";

export const metadata: Metadata = { title: "Novo cliente da plataforma" };

export default async function NovoClientePlataformaPage() {
  await requireDono();
  return (
    <>
      <PageHeader title="Novo cliente da plataforma" description="Cadastre quem vai assinar o sistema ArVirtual." />
      <ClientePlataformaForm />
    </>
  );
}
