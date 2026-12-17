ALTER TABLE "empresa" ADD COLUMN IF NOT EXISTS "cor_principal" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "empresa" ADD COLUMN IF NOT EXISTS "cor_destaque" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- O slogan "Pesquisa & Desenvolvimento" era da ArVirtual, não do cliente.
UPDATE "empresa" SET "slogan" = '' WHERE "slogan" = 'Pesquisa & Desenvolvimento';--> statement-breakpoint
-- Instalação atual: cores do logo da Sincrolab (azul-petróleo e laranja) no lugar do azul/dourado da ArVirtual.
UPDATE "empresa" SET "cor_principal" = '#1b78a8', "cor_destaque" = '#f08c1c' WHERE "id" = 1 AND "nome_fantasia" ILIKE 'sincrolab%' AND "cor_principal" = '';
