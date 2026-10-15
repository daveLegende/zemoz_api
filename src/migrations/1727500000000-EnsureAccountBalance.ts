import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnsureAccountBalance1727500000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "accounts"
      SET "solde" = 0
      WHERE "solde" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "accounts"
      ALTER COLUMN "solde" SET DEFAULT 0,
      ALTER COLUMN "solde" SET NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "accounts"
      ALTER COLUMN "solde" DROP NOT NULL,
      ALTER COLUMN "solde" DROP DEFAULT
    `);
  }
}