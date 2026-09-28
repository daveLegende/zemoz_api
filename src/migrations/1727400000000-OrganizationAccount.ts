import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Compte de trésorerie par organisation (double écriture mises / paiements).
 */
export class OrganizationAccount1727400000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        CREATE TABLE IF NOT EXISTS "organization_account" (
          "id" uuid NOT NULL DEFAULT gen_random_uuid(),
          "tresorerie" numeric(14,2) NOT NULL DEFAULT 0,
          "exposition_ouverte" numeric(14,2) NOT NULL DEFAULT 0,
          "organization_id" uuid NOT NULL,
          "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
          "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
          "deleted_at" TIMESTAMP,
          CONSTRAINT "PK_organization_account_id" PRIMARY KEY ("id"),
          CONSTRAINT "UQ_organization_account_organization" UNIQUE ("organization_id")
        );

        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_organization_account_organization'
        ) THEN
          ALTER TABLE "organization_account"
          ADD CONSTRAINT "FK_organization_account_organization"
          FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;
        END IF;

        INSERT INTO "organization_account" ("organization_id", "tresorerie", "exposition_ouverte")
        SELECT o."id", 0, 0
        FROM "organization" o
        WHERE NOT EXISTS (
          SELECT 1 FROM "organization_account" oa WHERE oa."organization_id" = o."id"
        );
      END;
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "organization_account"`);
  }
}
