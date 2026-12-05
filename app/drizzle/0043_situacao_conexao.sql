ALTER TABLE "contas_marketplace" ADD COLUMN IF NOT EXISTS "situacao" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contas_marketplace" ADD COLUMN IF NOT EXISTS "situacao_em" timestamp with time zone;--> statement-breakpoint
-- A reconexão de 05/12 trocou o nome da conta pelo padrão "Loja Magalu" (o Magalu não manda o nome da loja); volta o nome de antes.
UPDATE "contas_marketplace" SET "nome" = 'sincrolab2' WHERE "id" = 2 AND "marketplace" = 'magalu' AND "nome" = 'Loja Magalu';
