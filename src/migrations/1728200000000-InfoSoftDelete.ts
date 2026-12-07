import { MigrationInterface, QueryRunner } from 'typeorm';

export class InfoSoftDelete1728200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "infos"
        ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "infos"
        DROP COLUMN IF EXISTS "deleted_at";
    `);
  }
}
