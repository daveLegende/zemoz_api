import { MigrationInterface, QueryRunner } from 'typeorm';

export class TournamentInvites1728000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS tournament_invites (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_id uuid NOT NULL UNIQUE REFERENCES tournois(id) ON DELETE CASCADE,
        organization_id uuid NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
        token varchar(128) NOT NULL UNIQUE,
        is_active boolean NOT NULL DEFAULT true,
        expires_at timestamptz,
        max_requests integer CHECK (max_requests IS NULL OR max_requests > 0),
        created_by uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      ALTER TABLE registration_requests
        ADD COLUMN IF NOT EXISTS invite_id uuid;
      ALTER TABLE registration_requests
        DROP CONSTRAINT IF EXISTS registration_requests_invite_id_fkey;
      ALTER TABLE registration_requests
        ADD CONSTRAINT registration_requests_invite_id_fkey
          FOREIGN KEY (invite_id) REFERENCES tournament_invites(id) ON DELETE SET NULL;

      CREATE INDEX IF NOT EXISTS IDX_tournament_invites_org_tournament
        ON tournament_invites (organization_id, tournament_id);
      CREATE INDEX IF NOT EXISTS IDX_registration_requests_invite
        ON registration_requests (invite_id) WHERE invite_id IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS IDX_registration_requests_invite;
      ALTER TABLE registration_requests DROP CONSTRAINT IF EXISTS registration_requests_invite_id_fkey;
      ALTER TABLE registration_requests DROP COLUMN IF EXISTS invite_id;
      DROP INDEX IF EXISTS IDX_tournament_invites_org_tournament;
      DROP TABLE IF EXISTS tournament_invites;
    `);
  }
}
