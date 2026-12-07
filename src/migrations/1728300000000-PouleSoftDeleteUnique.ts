import { MigrationInterface, QueryRunner } from 'typeorm';

export class PouleSoftDeleteUnique1728300000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE constraint_row record;
      BEGIN
        FOR constraint_row IN
          SELECT constraint_info.conname, constraint_info.conrelid,
                 relation.relname
          FROM pg_constraint constraint_info
          JOIN pg_class relation
            ON relation.oid = constraint_info.conrelid
          JOIN pg_namespace schema_info
            ON schema_info.oid = relation.relnamespace
          WHERE schema_info.nspname = current_schema()
            AND relation.relname = 'poules'
            AND constraint_info.contype = 'u'
            AND (
              SELECT array_agg(attribute.attname::text ORDER BY attribute.attname)
              FROM unnest(constraint_info.conkey) AS key(column_number)
              JOIN pg_attribute attribute
                ON attribute.attrelid = constraint_info.conrelid
               AND attribute.attnum = key.column_number
            ) = ARRAY['name', 'tournoi_id']::text[]
        LOOP
          EXECUTE format(
            'ALTER TABLE %I.%I DROP CONSTRAINT %I',
            current_schema(),
            constraint_row.relname,
            constraint_row.conname
          );
        END LOOP;
      END $$;

      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_poules_name_tournoi_active"
        ON "poules" ("name", "tournoi_id")
        WHERE "deleted_at" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_poules_name_tournoi_active";

      ALTER TABLE "poules"
        ADD CONSTRAINT "UQ_poules_name_tournoi"
        UNIQUE ("name", "tournoi_id");
    `);
  }
}
