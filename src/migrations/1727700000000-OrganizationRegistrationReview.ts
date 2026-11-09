import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrganizationRegistrationReview1727700000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE teams
        ADD COLUMN IF NOT EXISTS created_by_organization_id uuid
          REFERENCES organization(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS created_by_user_id uuid
          REFERENCES accounts(id) ON DELETE SET NULL;
      ALTER TABLE players
        ADD COLUMN IF NOT EXISTS created_by_organization_id uuid
          REFERENCES organization(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS created_by_user_id uuid
          REFERENCES accounts(id) ON DELETE SET NULL;

      CREATE TABLE IF NOT EXISTS organization_limits (
        organization_id uuid PRIMARY KEY
          REFERENCES organization(id) ON DELETE CASCADE,
        max_teams_created integer,
        max_players_created integer,
        is_verified boolean NOT NULL DEFAULT false,
        updated_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        updated_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT CK_organization_limits_teams
          CHECK (max_teams_created IS NULL OR max_teams_created >= 0),
        CONSTRAINT CK_organization_limits_players
          CHECK (max_players_created IS NULL OR max_players_created >= 0)
      );

      CREATE TABLE IF NOT EXISTS team_claim_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        registration_request_id uuid NOT NULL
          REFERENCES registration_requests(id) ON DELETE CASCADE,
        team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        organization_id uuid NOT NULL
          REFERENCES organization(id) ON DELETE CASCADE,
        status character varying NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'approved', 'rejected')),
        decided_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        decided_at timestamp,
        review_note text,
        created_at timestamp NOT NULL DEFAULT now(),
        UNIQUE (registration_request_id)
      );
      CREATE INDEX IF NOT EXISTS IDX_team_claim_requests_team_status
        ON team_claim_requests (team_id, status, created_at DESC);

      CREATE TABLE IF NOT EXISTS audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        actor_user_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
        organization_id uuid REFERENCES organization(id) ON DELETE SET NULL,
        action character varying NOT NULL,
        entity_type character varying NOT NULL,
        entity_id uuid NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS IDX_audit_log_entity
        ON audit_log (entity_type, entity_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS IDX_audit_log_actor
        ON audit_log (actor_user_id, created_at DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS audit_log;
      DROP TABLE IF EXISTS team_claim_requests;
      DROP TABLE IF EXISTS organization_limits;
      ALTER TABLE players
        DROP COLUMN IF EXISTS created_by_organization_id,
        DROP COLUMN IF EXISTS created_by_user_id;
      ALTER TABLE teams
        DROP COLUMN IF EXISTS created_by_organization_id,
        DROP COLUMN IF EXISTS created_by_user_id;
    `);
  }
}
