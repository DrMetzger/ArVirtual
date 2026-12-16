ALTER TABLE "empresa" ADD COLUMN IF NOT EXISTS "marca" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "empresa" ADD COLUMN IF NOT EXISTS "slogan" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Instalação atual: a marca que já ia nos anúncios continua a mesma.
UPDATE "empresa" SET "marca" = 'SINCROLAB', "slogan" = 'Pesquisa & Desenvolvimento' WHERE "id" = 1 AND "marca" = '';
