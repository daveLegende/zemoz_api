import { MigrationInterface, QueryRunner } from 'typeorm';

export class PreventDuplicateMatchResultBets1728400000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_duplicate_match_result_bet()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF NEW.category = 'MATCH_RESULT'
          AND NEW."matchId" IS NOT NULL
          AND NEW.deleted_at IS NULL
        THEN
          PERFORM pg_advisory_xact_lock(
            hashtextextended(NEW."matchId"::text, 9483721)
          );

          IF EXISTS (
            SELECT 1
            FROM "bets" existing
            WHERE existing.category = 'MATCH_RESULT'
              AND existing."matchId" = NEW."matchId"
              AND existing.deleted_at IS NULL
          ) THEN
            RAISE EXCEPTION
              'Le marché MATCH_RESULT existe déjà pour ce match'
              USING ERRCODE = '23505',
                    CONSTRAINT = 'UQ_bets_match_result_match_active';
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS prevent_duplicate_match_result_bet ON "bets";
      CREATE TRIGGER prevent_duplicate_match_result_bet
      BEFORE INSERT ON "bets"
      FOR EACH ROW
      EXECUTE FUNCTION prevent_duplicate_match_result_bet();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS prevent_duplicate_match_result_bet ON "bets";
      DROP FUNCTION IF EXISTS prevent_duplicate_match_result_bet();
    `);
  }
}
