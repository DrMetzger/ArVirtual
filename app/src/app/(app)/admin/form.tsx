"use client";

import { Trash2 } from "lucide-react";
import { Alert, Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton, useFormAction } from "@/components/ui/client";
import type { ClientePlataforma } from "@/db/schema";
import { formatValor } from "@/lib/utils";
import { excluirClientePlataforma, salvarClientePlataforma } from "./actions";
import { SITUACOES } from "./plano";

export function ClientePlataformaForm({ cliente }: { cliente?: ClientePlataforma }) {
  const [state, onSubmit, pending] = useFormAction(salvarClientePlataforma, null);
  const c = cliente;
  return (
    <form onSubmit={onSubmit} className="grid gap-6">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <Card>
        <CardHeader title="Cliente" description="Quem assina a plataforma ArVirtual." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Nome / empresa" className="sm:col-span-2">
            <Input name="nome" defaultValue={c?.nome} required autoFocus={!c} />
          </Field>
          <Field label="CPF ou CNPJ">
            <Input name="documento" defaultValue={c?.documento} inputMode="numeric" />
          </Field>
          <Field label="Responsável">
            <Input name="responsavel" defaultValue={c?.responsavel} />
          </Field>
          <Field label="E-mail">
            <Input name="email" type="email" defaultValue={c?.email} />
          </Field>
          <Field label="Telefone / WhatsApp">
            <Input name="telefone" defaultValue={c?.telefone} inputMode="tel" />
          </Field>
          <Field label="Endereço do sistema" hint="Onde o sistema deste cliente roda, ex.: https://cliente.arvirtual.com.br" className="sm:col-span-2">
            <Input name="endereco" defaultValue={c?.endereco} placeholder="https://" />
          </Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Assinatura" description="Plano, mensalidade e situação." />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Plano">
            <Input name="plano" defaultValue={c?.plano ?? "Completo"} list="planos" />
            <datalist id="planos">
              <option value="Completo" />
              <option value="Básico" />
              <option value="Teste grátis" />
            </datalist>
          </Field>
          <Field label="Mensalidade (R$)">
            <Input name="valorMensal" defaultValue={c ? formatValor(c.valorMensal) : ""} inputMode="decimal" placeholder="0,00" />
          </Field>
          <Field label="Dia do vencimento">
            <Input name="diaVencimento" type="number" min={1} max={28} defaultValue={c?.diaVencimento ?? 10} />
          </Field>
          <Field label="Situação">
            <Select name="situacao" defaultValue={c?.situacao ?? "teste"}>
              {Object.entries(SITUACOES).map(([v, s]) => (
                <option key={v} value={v}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cliente desde">
            <Input name="inicio" type="date" defaultValue={c?.inicio} />
          </Field>
          <Field label="Pago até" hint="Atualizado sozinho ao registrar um pagamento.">
            <Input name="pagoAte" type="date" defaultValue={c?.pagoAte} />
          </Field>
          <Field label="Observações" className="sm:col-span-2 lg:col-span-3">
            <Textarea name="observacoes" defaultValue={c?.observacoes} rows={3} />
          </Field>
        </div>
      </Card>
      {state?.erro ? <Alert>{state.erro}</Alert> : null}
      <div className="flex justify-end">
        <SubmitButton pending={pending} pendingText="Salvando...">
          Salvar cliente
        </SubmitButton>
      </div>
    </form>
  );
}

export function ExcluirClientePlataforma({ id, nome }: { id: number; nome: string }) {
  return (
    <form action={excluirClientePlataforma} onSubmit={(e) => !confirm(`Excluir ${nome} da lista de clientes da plataforma?`) && e.preventDefault()}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline">
        <Trash2 /> Excluir
      </Button>
    </form>
  );
}
