import { cn } from "@/lib/utils";

export type DadosMarca = { nome: string; slogan: string; logo: string | null; iniciais: string };

/**
 * Logo e nome da empresa cliente (Configurações › Empresa). Sem logo, mostra as iniciais num selo.
 * O logo fica inteiro num quadrado branco (funciona em qualquer fundo); o nome quebra em duas linhas
 * em vez de ser cortado.
 */
export function MarcaEmpresa({
  marca,
  tamanho = "md",
  escuro = false,
  soLogo = false,
  className,
}: {
  marca: DadosMarca;
  tamanho?: "md" | "lg";
  /** Fundo escuro (menu, painel do login): texto branco. */
  escuro?: boolean;
  soLogo?: boolean;
  className?: string;
}) {
  const quadrado = tamanho === "lg" ? "size-14" : "size-11";
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      {marca.logo ? (
        <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1 shadow-sm", quadrado)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={marca.logo} alt={marca.nome} className="size-full object-contain" />
        </span>
      ) : (
        <span
          className={cn("grid shrink-0 place-items-center rounded-xl bg-primary font-display font-extrabold text-primary-fg", quadrado, tamanho === "lg" ? "text-lg" : "text-base")}
          aria-hidden
        >
          {marca.iniciais}
        </span>
      )}
      {soLogo ? null : (
        <div className="min-w-0">
          <p
            className={cn(
              "line-clamp-2 font-display leading-tight font-extrabold tracking-wide break-words uppercase",
              tamanho === "lg" ? "text-xl" : marca.nome.length > 14 ? "text-sm" : "text-base",
              escuro ? "text-white" : "text-foreground",
            )}
          >
            {marca.nome}
          </p>
          {marca.slogan ? (
            <p className={cn("mt-0.5 line-clamp-2 leading-tight font-semibold tracking-wide text-[var(--destaque-claro)] uppercase", tamanho === "lg" ? "text-[11px]" : "text-[9px]")}>
              {marca.slogan}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
