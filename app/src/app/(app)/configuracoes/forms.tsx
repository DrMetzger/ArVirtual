"use client";

import { ImageIcon, Loader2, Mail, Pencil, Plus, Search, Send, ShieldCheck, Sparkles, Trash2, UserPlus } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { AddressFields, emptyAddress, type AddressValues } from "@/components/address-fields";
import { Alert, Badge, Button, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { InputSenha, SubmitButton, useFormAction } from "@/components/ui/client";
import type { Empresa } from "@/db/schema";
import { formatCep, formatDocumento, formatTelefone, onlyDigits } from "@/lib/utils";
import {
  alterarSenha,
  confirmarAtivacao2fa,
  criarUsuario,
  editarUsuario,
  desativar2fa,
  excluirContaEmail,
  excluirUsuario,
  iniciarAtivacao2fa,
  removerCertificado,
  salvarCertificado,
  salvarContaEmail,
  salvarEmissao,
  salvarEmpresa,
  salvarIntegracoes,
  type FormState,
} from "./actions";

function Feedback({ state }: { state: FormState }) {
  if (state?.erro) return <Alert>{state.erro}</Alert>;
  if (state?.ok) return <Alert tone="green">{state.ok}</Alert>;
  return null;
}

// Testes de integração via rota (as server actions rodam em fila e travariam os outros botões).
// Sem useTransition de propósito: o React agrupa transições assíncronas simultâneas e o resultado do
// "Salvar" de outro cartão só apareceria quando o teste terminasse.
function useTeste(): [boolean, (alvo: string, mostrar: (r: FormState) => void) => Promise<void>] {
  const [testando, setTestando] = useState(false);
  const rodar = async (alvo: string, mostrar: (r: FormState) => void) => {
    setTestando(true);
    try {
      mostrar(await testar(alvo));
    } finally {
      setTestando(false);
    }
  };
  return [testando, rodar];
}

async function testar(alvo: string): Promise<FormState> {
  try {
    const r = await fetch(`/api/testes/${alvo}`, { method: "POST" });
    return (await r.json()) as FormState;
  } catch {
    return { erro: "Falha de conexão com o servidor." };
  }
}

// Rótulos das opções dos campos de configuração.
const ROTULOS: Record<string, string> = {
  producao: "Produção",
  homologacao: "Homologação (testes)",
  sandbox: "Sandbox (testes)",
  sim: "Sim",
  nao: "Não",
  classico: "Clássico",
  premium: "Premium (parcelado sem juros)",
  automatico: "Automático (grátis a partir do limite)",
  sempre: "Sempre grátis",
  nunca: "Nunca (comprador paga)",
  cpf: "Pessoa física (CPF)",
  cnpj: "Empresa (CNPJ)",
};

// ---------- Empresa ----------
export function EmpresaForm({ empresa }: { empresa: Empresa | null }) {
  const [state, onSubmit, pending] = useFormAction(salvarEmpresa, null);
  const [cnpj, setCnpj] = useState(formatDocumento(empresa?.cnpj ?? ""));
  const [dados, setDados] = useState({
    razaoSocial: empresa?.razaoSocial ?? "",
    nomeFantasia: empresa?.nomeFantasia ?? "",
    inscricaoEstadual: empresa?.inscricaoEstadual ?? "",
    email: empresa?.email ?? "",
    telefone: formatTelefone(empresa?.telefone ?? ""),
  });
  const [endereco, setEndereco] = useState<AddressValues>(
    empresa?.cep ? { ...empresa, cep: formatCep(empresa.cep) } : emptyAddress,
  );
  const [busca, startBusca] = useTransition();
  const [erroBusca, setErroBusca] = useState("");
  const [previewLogo, setPreviewLogo] = useState<string | null>(null);

  return (
    <form onSubmit={onSubmit} className="grid gap-6">
      <Card>
        <CardHeader title="Emitente" description="Dados que saem na NF-e. O CNPJ precisa ser o mesmo do certificado A1." />
        <div className="grid gap-4 p-5 sm:grid-cols-6">
          <Field label="CNPJ" className="sm:col-span-2" error={erroBusca}>
            <div className="flex gap-2">
              <Input name="cnpj" value={cnpj} onChange={(e) => setCnpj(formatDocumento(onlyDigits(e.target.value).slice(0, 14)))} required />
              <Button
                type="button"
                variant="gold"
                size="icon"
                title="Buscar na Receita"
                disabled={busca || onlyDigits(cnpj).length !== 14}
                onClick={() =>
                  startBusca(async () => {
                    setErroBusca("");
                    const res = await fetch(`/api/documento/${onlyDigits(cnpj)}`);
                    const r = await res.json();
                    if (!res.ok) return setErroBusca(r.erro);
                    setDados({
                      razaoSocial: r.nome,
                      nomeFantasia: r.nomeFantasia,
                      inscricaoEstadual: r.inscricaoEstadual || dados.inscricaoEstadual,
                      email: r.email || dados.email,
                      telefone: formatTelefone(r.telefone) || dados.telefone,
                    });
                    if (r.endereco) setEndereco({ ...r.endereco, cep: formatCep(r.endereco.cep) });
                  })
                }
              >
                {busca ? <Loader2 className="animate-spin" /> : <Search />}
              </Button>
            </div>
          </Field>
          <Field label="Razão social" className="sm:col-span-4">
            <Input name="razaoSocial" value={dados.razaoSocial} onChange={(e) => setDados({ ...dados, razaoSocial: e.target.value })} required />
          </Field>
          <Field label="Nome fantasia" className="sm:col-span-2">
            <Input name="nomeFantasia" value={dados.nomeFantasia} onChange={(e) => setDados({ ...dados, nomeFantasia: e.target.value })} />
          </Field>
          <Field label="Marca própria (anúncios)" hint="Vai em Marca e Fabricante dos anúncios. Vazio = nome fantasia." className="sm:col-span-2">
            <Input name="marca" defaultValue={empresa?.marca} placeholder={dados.nomeFantasia.toUpperCase() || "SUA MARCA"} className="uppercase" />
          </Field>
          <Field label="Slogan (opcional)" hint="Aparece sob o nome no menu, no login e nos e-mails." className="sm:col-span-2">
            <Input name="slogan" defaultValue={empresa?.slogan} maxLength={40} />
          </Field>
          <Field label="Cor principal da marca" hint="Botões e links (tema claro) e o fundo do menu." className="sm:col-span-2">
            <Input name="corPrincipal" type="color" defaultValue={empresa?.corPrincipal || "#1a5f9e"} className="h-10 cursor-pointer p-1" />
          </Field>
          <Field label="Cor de destaque" hint="Realces, ícone ativo do menu e botões no tema escuro." className="sm:col-span-2">
            <Input name="corDestaque" type="color" defaultValue={empresa?.corDestaque || "#d4af37"} className="h-10 cursor-pointer p-1" />
          </Field>
          <Field label="Inscrição estadual" className="sm:col-span-2">
            <Input
              name="inscricaoEstadual"
              value={dados.inscricaoEstadual}
              onChange={(e) => setDados({ ...dados, inscricaoEstadual: e.target.value })}
            />
          </Field>
          <Field label="Inscrição municipal" className="sm:col-span-2">
            <Input name="inscricaoMunicipal" defaultValue={empresa?.inscricaoMunicipal} />
          </Field>
          <Field label="Regime tributário (CRT)" className="sm:col-span-2">
            <Select name="regime" defaultValue={empresa?.regime ?? 1}>
              <option value={1}>1 · Simples Nacional</option>
              <option value={4}>4 · MEI</option>
              <option value={2}>2 · Simples (excesso de sublimite)</option>
              <option value={3}>3 · Regime Normal</option>
            </Select>
          </Field>
          <Field label="Telefone" className="sm:col-span-2">
            <Input name="telefone" value={dados.telefone} onChange={(e) => setDados({ ...dados, telefone: formatTelefone(onlyDigits(e.target.value).slice(0, 11)) })} />
          </Field>
          <Field label="E-mail" className="sm:col-span-2">
            <Input name="email" type="email" value={dados.email} onChange={(e) => setDados({ ...dados, email: e.target.value })} />
          </Field>
        </div>
      </Card>
      <Card>
        <CardHeader
          title="Logo da empresa"
          description="Aparece no menu, na tela de login, nos e-mails, no ícone do navegador, na loja própria e no DANFE. PNG ou JPG até 1 MB; prefira fundo branco ou transparente. Sem logo, o sistema mostra as iniciais do nome."
        />
        <div className="flex flex-wrap items-center gap-5 p-5">
          <div className="grid h-24 w-40 place-items-center overflow-hidden rounded-xl border border-dashed border-border bg-white">
            {previewLogo || empresa?.logoArquivo ? (
              <img src={previewLogo ?? `/uploads/${empresa!.logoArquivo}`} alt="Logo da empresa" className="max-h-20 max-w-36 object-contain" />
            ) : (
              <span className="text-xs text-muted">Sem logo</span>
            )}
          </div>
          <div className="grid gap-2">
            <Input
              name="logo"
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setPreviewLogo(f ? URL.createObjectURL(f) : null);
              }}
              className="py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-1 file:text-sm"
            />
            {empresa?.logoArquivo ? (
              <label className="flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" name="removerLogo" className="accent-[var(--red)]" /> Remover o logo atual
              </label>
            ) : null}
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Endereço do emitente" />
        <div className="p-5">
          <AddressFields value={endereco} onChange={setEndereco} showApelido={false} />
        </div>
      </Card>
      <Feedback state={state} />
      <div className="flex justify-end">
        <SubmitButton pending={pending} pendingText="Salvando...">Salvar empresa</SubmitButton>
      </div>
    </form>
  );
}

// ---------- Integrações ----------
type SettingItem = {
  key: string;
  label: string;
  secret: boolean;
  placeholder?: string;
  options?: string[];
  multiline?: boolean;
  value: string;
  isSet: boolean;
};

export function IntegracaoForm({ grupo, itens, ajuda }: { grupo: string; itens: SettingItem[]; ajuda?: React.ReactNode }) {
  const [state, onSubmit, pending] = useFormAction(salvarIntegracoes, null);
  const [teste, setTeste] = useState<FormState>(null);
  const [testando, rodarTeste] = useTeste();
  const temSegredo = itens.some((i) => i.secret);
  const configurado = itens.filter((i) => i.secret).every((i) => i.isSet) && itens.some((i) => i.isSet);
  const badge = configurado ? "Configurado" : temSegredo ? "Pendente" : "Usando padrões";

  return (
    <Card>
      <CardHeader
        title={grupo}
        description={ajuda}
        action={<Badge tone={configurado ? "green" : "neutral"}>{badge}</Badge>}
      />
      <form onSubmit={onSubmit} className="grid gap-4 p-5 sm:grid-cols-2">
        <input type="hidden" name="grupo" value={grupo} />
        {itens.map((i) => (
          <Field
            key={i.key}
            label={i.label}
            className={i.multiline ? "sm:col-span-2" : undefined}
            hint={
              i.secret && i.isSet ? (
                <span className="flex items-center gap-3">
                  Salvo ({i.value}). Deixe vazio para manter.
                  <label className="flex items-center gap-1 text-red">
                    <input type="checkbox" name={`${i.key}__limpar`} className="accent-[var(--red)]" /> remover
                  </label>
                </span>
              ) : undefined
            }
          >
            {i.options ? (
              <Select name={i.key} defaultValue={i.value || i.options[0]}>
                {i.options.map((o) => (
                  <option key={o} value={o}>
                    {ROTULOS[o] ?? o}
                  </option>
                ))}
              </Select>
            ) : i.multiline ? (
              // Segredo em várias linhas (ex.: cookies): nunca mostra o valor salvo; vazio mantém.
              <Textarea name={i.key} rows={3} defaultValue={i.secret ? "" : i.value} placeholder={i.secret && i.isSet ? "••••••••" : i.placeholder} />
            ) : (
              i.secret ? (
                <InputSenha name={i.key} autoComplete="off" placeholder={i.isSet ? "••••••••" : i.placeholder} />
              ) : (
                <Input name={i.key} autoComplete="off" defaultValue={i.value} placeholder={i.placeholder} />
              )
            )}
          </Field>
        ))}
        <div className="grid gap-3 sm:col-span-2">
          <Feedback state={state} />
          <Feedback state={teste} />
          <div className="flex justify-end gap-2">
            {grupo.startsWith("IA") ? (
              <>
                <Button type="button" variant="outline" disabled={testando} onClick={() => rodarTeste("gemini-imagem", setTeste)}>
                  {testando ? <Loader2 className="animate-spin" /> : <ImageIcon />} Testar imagem
                </Button>
                <Button type="button" variant="outline" disabled={testando} onClick={() => rodarTeste("gemini", setTeste)}>
                  {testando ? <Loader2 className="animate-spin" /> : <Sparkles />} Testar
                </Button>
              </>
            ) : null}
            <SubmitButton pending={pending} pendingText="Salvando...">Salvar</SubmitButton>
          </div>
        </div>
      </form>
    </Card>
  );
}

// ---------- E-mails ----------
type Conta = {
  id: number;
  nome: string;
  host: string;
  porta: number;
  seguro: boolean;
  usuario: string;
  remetenteNome: string;
  remetenteEmail: string;
  padrao: boolean;
};

function ContaEmailForm({ conta, onDone }: { conta?: Conta; onDone: () => void }) {
  const [state, onSubmit, pending] = useFormAction(async (p: FormState, f: FormData) => {
    const r = await salvarContaEmail(p, f);
    if (r?.ok) onDone();
    return r;
  }, null);
  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-xl border border-gold/40 bg-surface-2 p-4 sm:grid-cols-6">
      {conta ? <input type="hidden" name="id" value={conta.id} /> : null}
      <Field label="Nome da conta" className="sm:col-span-2">
        <Input name="nome" defaultValue={conta?.nome} placeholder="Comercial" required />
      </Field>
      <Field label="Servidor SMTP" className="sm:col-span-3">
        <Input name="host" defaultValue={conta?.host} placeholder="smtp.suaempresa.com.br" required />
      </Field>
      <Field label="Porta" className="sm:col-span-1">
        <Input name="porta" type="number" defaultValue={conta?.porta ?? 587} required />
      </Field>
      <Field label="Usuário" className="sm:col-span-3">
        <Input name="usuario" defaultValue={conta?.usuario} autoComplete="off" required />
      </Field>
      <Field label="Senha" className="sm:col-span-3" hint={conta ? "Deixe vazio para manter a atual" : undefined}>
        <InputSenha name="senha" autoComplete="new-password" required={!conta} />
      </Field>
      <Field label="Nome do remetente" className="sm:col-span-3">
        <Input name="remetenteNome" defaultValue={conta?.remetenteNome ?? ""} placeholder="Nome da empresa" required />
      </Field>
      <Field label="E-mail do remetente" className="sm:col-span-3">
        <Input name="remetenteEmail" type="email" defaultValue={conta?.remetenteEmail} required />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="seguro" defaultChecked={conta?.seguro ?? false} className="accent-[var(--gold)]" />
        SSL direto (porta 465). Desmarcado usa STARTTLS (587).
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="padrao" defaultChecked={conta?.padrao ?? false} className="accent-[var(--gold)]" />
        Conta padrão para envio de notas
      </label>
      <div className="grid gap-3 sm:col-span-6">
        <Feedback state={state} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancelar
          </Button>
          <SubmitButton pending={pending} pendingText="Salvando...">Salvar conta</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function ContasEmail({ contas }: { contas: Conta[] }) {
  const [editando, setEditando] = useState<number | "nova" | null>(null);
  const [msg, setMsg] = useState<FormState>(null);
  const [pending, start] = useTransition();
  const [testando, rodarTeste] = useTeste();
  return (
    <Card>
      <CardHeader
        title="Contas de e-mail (SMTP)"
        description="Usadas para enviar notas fiscais e avisos aos clientes."
        action={
          <Button variant="outline" size="sm" onClick={() => setEditando("nova")}>
            <Plus /> Nova conta
          </Button>
        }
      />
      <div className="grid gap-3 p-5">
        {editando === "nova" ? <ContaEmailForm onDone={() => setEditando(null)} /> : null}
        {contas.length === 0 && editando !== "nova" ? <p className="text-sm text-muted">Nenhuma conta cadastrada.</p> : null}
        {contas.map((c) =>
          editando === c.id ? (
            <ContaEmailForm key={c.id} conta={c} onDone={() => setEditando(null)} />
          ) : (
            <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
              <div className="grid size-10 place-items-center rounded-xl bg-surface-2 text-gold">
                <Mail className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {c.nome} {c.padrao ? <Badge tone="gold">Padrão</Badge> : null}
                </p>
                <p className="text-xs text-muted">
                  {c.remetenteNome} &lt;{c.remetenteEmail}&gt; · {c.host}:{c.porta}
                </p>
              </div>
              <Button variant="outline" size="sm" disabled={pending || testando} onClick={() => rodarTeste(`email?conta=${c.id}`, setMsg)}>
                <Send /> Testar
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setEditando(c.id)} title="Editar">
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="hover:text-red"
                title="Excluir"
                onClick={() => confirm(`Excluir a conta "${c.nome}"?`) && start(async () => setMsg(await excluirContaEmail(c.id)))}
              >
                <Trash2 />
              </Button>
            </div>
          ),
        )}
        <Feedback state={msg} />
      </div>
    </Card>
  );
}

// ---------- Usuários ----------
function DoisFatores({ ativo, exigido }: { ativo: boolean; exigido: boolean }) {
  const [inicio, setInicio] = useState<FormState>(null);
  const [enviando, start] = useTransition();
  const [confState, confirmar, confirmando] = useFormAction(confirmarAtivacao2fa, null);
  const [desState, desativar, desativando] = useFormAction(desativar2fa, null);
  const protegido = ativo || exigido;

  return (
    <Card>
      <CardHeader
        title="Verificação em duas etapas"
        description="Depois da senha, o login pede um código enviado para o seu e-mail."
        action={<Badge tone={protegido ? "green" : "neutral"}>{protegido ? "Ativa" : "Desativada"}</Badge>}
      />
      <div className="grid gap-3 p-5 text-sm">
        {exigido && !ativo ? <Alert tone="blue">O administrador exige a verificação em duas etapas de todos os usuários.</Alert> : null}
        {ativo ? (
          <form onSubmit={desativar} className="grid gap-3">
            <Field label="Senha atual (para desativar)">
              <InputSenha name="senha" autoComplete="current-password" required />
            </Field>
            <Feedback state={desState} />
            <SubmitButton pending={desativando} variant="outline" pendingText="Desativando...">
              Desativar verificação
            </SubmitButton>
          </form>
        ) : inicio?.ok ? (
          <form onSubmit={confirmar} className="grid gap-3">
            <Alert tone="green">{inicio.ok}</Alert>
            <Field label="Código recebido">
              <Input name="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required placeholder="000000" className="font-mono tracking-[0.4em]" />
            </Field>
            <Feedback state={confState} />
            <SubmitButton pending={confirmando} pendingText="Conferindo...">
              <ShieldCheck /> Confirmar e ativar
            </SubmitButton>
          </form>
        ) : (
          <>
            <p className="text-muted">Recomendado para todos, principalmente administradores.</p>
            <Feedback state={inicio} />
            <Button disabled={enviando} onClick={() => start(async () => setInicio(await iniciarAtivacao2fa()))}>
              {enviando ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Ativar com código por e-mail
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

export function Usuarios({
  usuarios,
  meuId,
  admin,
  meu2fa,
  exigido2fa,
}: {
  usuarios: { id: string; nome: string; email: string; papel: "admin" | "usuario"; doisFatores: boolean }[];
  meuId: string;
  admin: boolean;
  meu2fa: boolean;
  exigido2fa: boolean;
}) {
  const [state, action] = useActionState(criarUsuario, null);
  const [senhaState, senhaAction] = useActionState(alterarSenha, null);
  const [pending, start] = useTransition();
  const [editando, setEditando] = useState<string | null>(null);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Usuários" description="Quem pode acessar o sistema." />
        <div className="grid divide-y divide-border">
          {usuarios.map((u) =>
            editando === u.id ? (
              <EditarUsuario key={u.id} u={u} eu={u.id === meuId} onFechar={() => setEditando(null)} />
            ) : (
              <div key={u.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {u.nome} {u.id === meuId ? <span className="text-xs text-muted">(você)</span> : null}
                  </p>
                  <p className="text-xs text-muted">{u.email}</p>
                </div>
                {u.doisFatores || exigido2fa ? <Badge tone="green">2FA</Badge> : null}
                <Badge tone={u.papel === "admin" ? "gold" : "neutral"}>{u.papel === "admin" ? "Administrador" : "Usuário"}</Badge>
                {admin ? (
                  <Button variant="ghost" size="icon" title="Editar e redefinir senha" onClick={() => setEditando(u.id)}>
                    <Pencil />
                  </Button>
                ) : null}
                {admin && u.id !== meuId ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Remover acesso"
                    className="hover:text-red"
                    disabled={pending}
                    onClick={() => confirm(`Remover o acesso de ${u.nome}?`) && start(() => excluirUsuario(u.id))}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
            ),
          )}
        </div>
        {admin ? (
          <form action={action} className="grid gap-3 border-t border-border p-5 sm:grid-cols-2">
            <Field label="Nome">
              <Input name="nome" required />
            </Field>
            <Field label="E-mail">
              <Input name="email" type="email" required />
            </Field>
            <Field label="Senha inicial">
              <InputSenha name="senha" gerar minLength={10} autoComplete="new-password" required />
            </Field>
            <Field label="Perfil">
              <Select name="papel" defaultValue="usuario">
                <option value="usuario">Usuário</option>
                <option value="admin">Administrador</option>
              </Select>
            </Field>
            <div className="grid gap-3 sm:col-span-2">
              <Feedback state={state} />
              <SubmitButton variant="outline" pendingText="Criando...">
                <UserPlus /> Adicionar usuário
              </SubmitButton>
            </div>
          </form>
        ) : null}
      </Card>
      <div className="grid content-start gap-6">
      <DoisFatores ativo={meu2fa} exigido={exigido2fa} />
      <Card>
        <CardHeader title="Minha senha" />
        <form action={senhaAction} className="grid gap-3 p-5">
          <Field label="Senha atual">
            <InputSenha name="atual" autoComplete="current-password" required />
          </Field>
          <Field label="Nova senha" hint="Mínimo de 10 caracteres">
            <InputSenha name="nova" gerar minLength={10} autoComplete="new-password" required />
          </Field>
          <Feedback state={senhaState} />
          <SubmitButton pendingText="Alterando...">Alterar senha</SubmitButton>
        </form>
      </Card>
      </div>
    </div>
  );
}

type UsuarioLinha = { id: string; nome: string; email: string; papel: "admin" | "usuario"; doisFatores: boolean };

/** Edição pelo administrador: nome, e-mail, perfil, nova senha (esqueceu a senha) e desligar 2FA. */
function EditarUsuario({ u, eu, onFechar }: { u: UsuarioLinha; eu: boolean; onFechar: () => void }) {
  const [state, onSubmit, pending] = useFormAction(editarUsuario, null);
  return (
    <form onSubmit={onSubmit} className="grid gap-3 bg-surface-2 px-5 py-4 sm:grid-cols-2">
      <input type="hidden" name="id" value={u.id} />
      <Field label="Nome">
        <Input name="nome" defaultValue={u.nome} required />
      </Field>
      <Field label="E-mail (login)">
        <Input name="email" type="email" defaultValue={u.email} required />
      </Field>
      <Field label="Perfil">
        <Select name="papel" defaultValue={u.papel} disabled={eu}>
          <option value="usuario">Usuário</option>
          <option value="admin">Administrador</option>
        </Select>
        {eu ? <input type="hidden" name="papel" value={u.papel} /> : null}
      </Field>
      <Field label="Nova senha" hint="Deixe vazio para manter a atual. Mínimo de 10 caracteres.">
        <InputSenha name="novaSenha" gerar minLength={10} autoComplete="new-password" placeholder="Redefinir senha" />
      </Field>
      {u.doisFatores ? (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="desligar2fa" className="accent-[var(--gold)]" /> Desligar a verificação em duas etapas (perdeu acesso ao e-mail)
        </label>
      ) : null}
      <div className="grid gap-3 sm:col-span-2">
        <Feedback state={state} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onFechar}>
            Fechar
          </Button>
          <SubmitButton pending={pending} pendingText="Salvando...">
            Salvar
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

// ---------- Certificado digital A1 e emissão ----------
type CertInfo = { titular: string; cnpj: string; nomeArquivo: string; validoDe: string; validoAte: string; dias: number };
type Emissao = { ambienteNfe: "homologacao" | "producao"; serieNfe: number; proximoNumeroNfe: number; aliquotaCreditoSn: number | null; regime: number };

function EmissaoNfe({ emissao }: { emissao: Emissao }) {
  const [state, onSubmit, pending] = useFormAction(salvarEmissao, null);
  const [teste, setTeste] = useState<FormState>(null);
  const [testando, rodarTeste] = useTeste();
  const [ambiente, setAmbiente] = useState(emissao.ambienteNfe);
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="Emissão da NF-e"
        description="Direto na SEFAZ, assinada com o certificado A1 (sem intermediário e sem mensalidade)."
        action={<Badge tone={ambiente === "producao" ? "green" : "gold"}>{ambiente === "producao" ? "Produção" : "Homologação"}</Badge>}
      />
      <form onSubmit={onSubmit} className="grid gap-4 p-5 sm:grid-cols-4">
        <Field label="Ambiente" hint="Comece em homologação (notas de teste, sem valor fiscal)">
          <Select name="ambienteNfe" value={ambiente} onChange={(e) => setAmbiente(e.target.value as Emissao["ambienteNfe"])}>
            <option value="homologacao">Homologação (testes)</option>
            <option value="producao">Produção (valor fiscal)</option>
          </Select>
        </Field>
        <Field label="Série">
          <Input name="serieNfe" type="number" min={0} max={999} defaultValue={emissao.serieNfe} />
        </Field>
        <Field label="Próximo número" hint="Só avança; números pulados devem ser inutilizados">
          <Input name="proximoNumeroNfe" type="number" min={1} defaultValue={emissao.proximoNumeroNfe} />
        </Field>
        <Field label="Crédito ICMS Simples (%)" hint="Só para CSOSN 101/201">
          <Input name="aliquotaCreditoSn" inputMode="decimal" defaultValue={emissao.aliquotaCreditoSn ?? ""} disabled={emissao.regime === 3} />
        </Field>
        <div className="grid gap-3 sm:col-span-4">
          {ambiente === "producao" ? <Alert tone="gold">Em produção as notas têm valor fiscal e são enviadas de verdade para a SEFAZ.</Alert> : null}
          <Feedback state={state} />
          <Feedback state={teste} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={testando} onClick={() => rodarTeste("sefaz", setTeste)}>
              {testando ? <Loader2 className="animate-spin" /> : <Send />} Testar comunicação com a SEFAZ
            </Button>
            <SubmitButton pending={pending} pendingText="Salvando...">
              Salvar emissão
            </SubmitButton>
          </div>
        </div>
      </form>
    </Card>
  );
}

export function CertificadoA1({ cert, cnpjEmpresa, emissao }: { cert: CertInfo | null; cnpjEmpresa: string; emissao: Emissao }) {
  const [state, onSubmit, pending] = useFormAction(salvarCertificado, null);
  const [ocupado, start] = useTransition();
  const tom = !cert ? "neutral" : cert.dias < 0 ? "red" : cert.dias <= 30 ? "gold" : "green";

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader
          title="Certificado digital A1"
          description="Assina as NF-e. Arquivo e senha ficam criptografados e nunca voltam para a tela."
          action={
            <Badge tone={tom}>
              {!cert ? "Não cadastrado" : cert.dias < 0 ? "Vencido" : cert.dias <= 30 ? `Vence em ${cert.dias} dias` : "Válido"}
            </Badge>
          }
        />
        {cert ? (
          <div className="grid gap-4 p-5 text-sm">
            <div className="flex items-start gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-gold">
                <ShieldCheck className="size-6" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold">{cert.titular || "Titular não identificado"}</p>
                <p className="text-muted">CNPJ {cert.cnpj ? formatDocumento(cert.cnpj) : "—"}</p>
                <p className="text-xs text-muted">{cert.nomeArquivo}</p>
              </div>
            </div>
            {cnpjEmpresa && cert.cnpj && cnpjEmpresa.slice(0, 8) !== cert.cnpj.slice(0, 8) ? (
              <Alert>O CNPJ do certificado não é o da empresa ({formatDocumento(cnpjEmpresa)}). A SEFAZ vai rejeitar as notas (213).</Alert>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-xs uppercase tracking-wide text-muted">Válido desde</p>
                <p className="font-semibold">{cert.validoDe}</p>
              </div>
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-xs uppercase tracking-wide text-muted">Válido até</p>
                <p className={`font-semibold ${cert.dias <= 30 ? "text-red" : ""}`}>{cert.validoAte}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                variant="ghost"
                className="hover:text-red"
                disabled={ocupado}
                onClick={() => confirm("Remover o certificado do sistema?") && start(() => removerCertificado())}
              >
                <Trash2 /> Remover
              </Button>
            </div>
          </div>
        ) : (
          <p className="p-5 text-sm text-muted">Nenhum certificado cadastrado. Envie o arquivo .pfx ao lado.</p>
        )}
      </Card>

      <Card>
        <CardHeader title={cert ? "Trocar certificado" : "Enviar certificado"} description="Arquivo .pfx ou .p12 (modelo A1) e a senha dele." />
        <form onSubmit={onSubmit} className="grid gap-4 p-5">
          <Field label="Arquivo do certificado">
            <Input
              name="arquivo"
              type="file"
              accept=".pfx,.p12,application/x-pkcs12"
              required
              className="py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-1 file:text-sm"
            />
          </Field>
          <Field label="Senha do certificado">
            <InputSenha name="senha" autoComplete="off" required />
          </Field>
          <Feedback state={state} />
          <SubmitButton pending={pending} pendingText="Validando...">
            <ShieldCheck /> Salvar certificado
          </SubmitButton>
        </form>
      </Card>

      <EmissaoNfe emissao={emissao} />
    </div>
  );
}
