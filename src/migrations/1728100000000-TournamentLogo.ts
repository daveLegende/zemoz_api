import { MigrationInterface, QueryRunner } from 'typeorm';

export class TournamentLogo1728100000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "tournois"
        ADD COLUMN IF NOT EXISTS "logo" character varying;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "tournois"
        DROP COLUMN IF EXISTS "logo";
    `);
  }
}
