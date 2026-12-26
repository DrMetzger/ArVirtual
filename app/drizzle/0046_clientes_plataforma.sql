CREATE TABLE IF NOT EXISTS "clientes_plataforma" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"documento" text DEFAULT '' NOT NULL,
	"responsavel" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"telefone" text DEFAULT '' NOT NULL,
	"endereco" text DEFAULT '' NOT NULL,
	"plano" text DEFAULT 'Completo' NOT NULL,
	"valor_mensal" numeric(14, 2) DEFAULT 0 NOT NULL,
	"dia_vencimento" integer DEFAULT 10 NOT NULL,
	"pago_ate" text DEFAULT '' NOT NULL,
	"situacao" text DEFAULT 'teste' NOT NULL,
	"inicio" text DEFAULT '' NOT NULL,
	"observacoes" text DEFAULT '' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
-- A própria instalação atual (Sincrolab) já entra cadastrada como cliente ativo.
INSERT INTO "clientes_plataforma" ("nome", "endereco", "situacao", "plano")
SELECT COALESCE(NULLIF("nome_fantasia", ''), NULLIF("razao_social", ''), 'Sincrolab'), 'https://app.arvirtual.com.br', 'ativo', 'Completo'
FROM "empresa" WHERE "id" = 1 AND NOT EXISTS (SELECT 1 FROM "clientes_plataforma");
