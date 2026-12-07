import { MigrationInterface, QueryRunner } from 'typeorm';

export class CascadeTournoiMembers1728500000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        fk RECORD;
      BEGIN
        FOR fk IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'tournoi_member'::regclass
            AND confrelid = 'tournois'::regclass
            AND contype = 'f'
        LOOP
          EXECUTE format(
            'ALTER TABLE "tournoi_member" DROP CONSTRAINT %I',
            fk.conname
          );
        END LOOP;

        ALTER TABLE "tournoi_member"
          ADD CONSTRAINT "FK_tournoi_member_tournoi"
          FOREIGN KEY ("tournoi_id")
          REFERENCES "tournois"("id")
          ON DELETE CASCADE;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE
        fk RECORD;
      BEGIN
        FOR fk IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'tournoi_member'::regclass
            AND confrelid = 'tournois'::regclass
            AND contype = 'f'
        LOOP
          EXECUTE format(
            'ALTER TABLE "tournoi_member" DROP CONSTRAINT %I',
            fk.conname
          );
        END LOOP;

        ALTER TABLE "tournoi_member"
          ADD CONSTRAINT "FK_tournoi_member_tournoi"
          FOREIGN KEY ("tournoi_id")
          REFERENCES "tournois"("id")
          ON DELETE NO ACTION;
      END
      $$;
    `);
  }
}
