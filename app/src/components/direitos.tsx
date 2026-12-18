import { cn } from "@/lib/utils";

/** Rodapé do site: o sistema é da ArVirtual (no app Android não aparece). */
export function Direitos({ className }: { className?: string }) {
  return (
    <p className={cn("text-center text-xs text-muted", className)}>
      © {new Date().getFullYear()} ArVirtual Pesquisa &amp; Desenvolvimento. Todos os direitos reservados.
    </p>
  );
}
