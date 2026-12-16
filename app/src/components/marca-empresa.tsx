import { cn } from "@/lib/utils";

export type DadosMarca = { nome: string; slogan: string; logo: string | null; iniciais: string };

/**
 * Logo e nome da empresa cliente (Configurações › Empresa). Sem logo, mostra as iniciais num selo.
 * O logo fica numa plaquinha branca: funciona em qualquer fundo (menu escuro, tema claro ou escuro).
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
  const caixa = tamanho === "lg" ? "h-12 min-w-12 max-w-32" : "h-10 min-w-10 max-w-20";
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      {marca.logo ? (
        <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1 shadow-sm", caixa)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={marca.logo} alt={marca.nome} className="max-h-full max-w-full object-contain" />
        </span>
      ) : (
        <span
          className={cn(
            "grid shrink-0 place-items-center rounded-xl bg-primary font-display font-extrabold text-white",
            tamanho === "lg" ? "size-12 text-lg" : "size-10 text-base",
          )}
          aria-hidden
        >
          {marca.iniciais}
        </span>
      )}
      {soLogo ? null : (
        <div className="min-w-0 leading-none">
          <p
            className={cn(
              "truncate font-display font-extrabold tracking-wide uppercase",
              tamanho === "lg" ? "text-xl" : "text-base",
              escuro ? "text-white" : "text-foreground",
            )}
          >
            {marca.nome}
          </p>
          {marca.slogan ? (
            <p className={cn("mt-1 truncate font-semibold uppercase tracking-[0.2em] text-[#e6c158]", tamanho === "lg" ? "text-[11px]" : "text-[9px]")}>
              {marca.slogan}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
