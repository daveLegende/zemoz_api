import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrganizationOffer1728600000000 implements MigrationInterface {
  name = 'OrganizationOffer1728600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "organization_offer_enum" AS ENUM ('FREE', 'STANDARD', 'VIP');
    `);
    await queryRunner.query(`
      ALTER TABLE "organization"
      ADD COLUMN "offer" "organization_offer_enum" NOT NULL DEFAULT 'FREE';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "organization" DROP COLUMN "offer";`);
    await queryRunner.query(`DROP TYPE "organization_offer_enum";`);
  }
}
