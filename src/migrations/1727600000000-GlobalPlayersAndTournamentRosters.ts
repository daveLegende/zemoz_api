import { MigrationInterface, QueryRunner } from 'typeorm';

export class GlobalPlayersAndTournamentRosters1727600000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      CREATE EXTENSION IF NOT EXISTS unaccent;
      CREATE SEQUENCE IF NOT EXISTS player_licence_seq START WITH 100000;
      CREATE SEQUENCE IF NOT EXISTS team_licence_seq START WITH 1000;

      CREATE OR REPLACE FUNCTION format_licence(prefix text, licence_number bigint)
      RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
      DECLARE
        base text := licence_number::text;
        total integer := 0;
        digit integer;
        double_digit boolean := true;
        i integer;
      BEGIN
        FOR i IN REVERSE length(base)..1 LOOP
          digit := substr(base, i, 1)::integer;
          IF double_digit THEN
            digit := digit * 2;
            IF digit > 9 THEN digit := digit - 9; END IF;
          END IF;
          total := total + digit;
          double_digit := NOT double_digit;
        END LOOP;
        RETURN prefix || '-' || licence_number::text || ((10 - total % 10) % 10)::text;
      END;
      $$;

      ALTER TABLE teams
        ADD COLUMN IF NOT EXISTS licence_no character varying,
        ADD COLUMN IF NOT EXISTS name_normalized character varying,
        ADD COLUMN IF NOT EXISTS city character varying,
        ADD COLUMN IF NOT EXISTS city_normalized character varying,
        ADD COLUMN IF NOT EXISTS logo_url character varying,
        ADD COLUMN IF NOT EXISTS captain_player_id uuid,
        ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
      ALTER TABLE players
        ADD COLUMN IF NOT EXISTS licence_no character varying,
        ADD COLUMN IF NOT EXISTS user_id uuid,
        ADD COLUMN IF NOT EXISTS first_name character varying,
        ADD COLUMN IF NOT EXISTS last_name character varying,
        ADD COLUMN IF NOT EXISTS birth_date date,
        ADD COLUMN IF NOT EXISTS photo_url character varying,
        ADD COLUMN IF NOT EXISTS position character varying,
        ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS merged_into uuid,
        ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false;
      ALTER TABLE tournois
        ADD COLUMN IF NOT EXISTS min_players integer NOT NULL DEFAULT 7,
        ADD COLUMN IF NOT EXISTS max_players integer NOT NULL DEFAULT 20,
        ADD COLUMN IF NOT EXISTS allow_transfers boolean NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS transfer_window_start timestamp,
        ADD COLUMN IF NOT EXISTS transfer_window_end timestamp,
        ADD COLUMN IF NOT EXISTS registrations_open boolean NOT NULL DEFAULT true;
      ALTER TABLE team_players
        ADD COLUMN IF NOT EXISTS joined_at timestamp NOT NULL DEFAULT now(),
        ADD COLUMN IF NOT EXISTS left_at timestamp,
        ADD COLUMN IF NOT EXISTS deleted_at timestamp;
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'team_players' AND column_name = 'deletedAt'
        ) THEN
          EXECUTE 'UPDATE team_players
                   SET deleted_at = COALESCE(deleted_at, "deletedAt")';
        END IF;
      END $$;
      UPDATE team_players
      SET joined_at = COALESCE("createdAt", joined_at, now());
      ALTER TABLE team_players
        ALTER COLUMN joined_at SET DEFAULT now(),
        ALTER COLUMN joined_at SET NOT NULL;
      ALTER TABLE match_events
        ADD COLUMN IF NOT EXISTS tournament_team_id uuid;

      UPDATE teams
      SET city = COALESCE(city, commune),
          logo_url = COALESCE(logo_url, logo),
          name_normalized = lower(regexp_replace(trim(unaccent(name)), '\\s+', ' ', 'g')),
          city_normalized = lower(regexp_replace(trim(unaccent(COALESCE(city, commune, ''))), '\\s+', ' ', 'g'))
      WHERE name_normalized IS NULL OR city_normalized IS NULL OR city IS NULL OR logo_url IS NULL;
      UPDATE players
      SET first_name = COALESCE(first_name, split_part(trim(name), ' ', 1)),
          last_name = COALESCE(last_name, NULLIF(trim(regexp_replace(trim(name), '^\\S+\\s*', '')), '')),
          photo_url = COALESCE(photo_url, avatar)
      WHERE first_name IS NULL OR last_name IS NULL OR photo_url IS NULL;

      UPDATE players
      SET licence_no = format_licence('PP', nextval('player_licence_seq'))
      WHERE licence_no IS NULL;
      UPDATE teams
      SET licence_no = format_licence('EQ', nextval('team_licence_seq'))
      WHERE licence_no IS NULL;
    `);

    // Move sequence counters beyond the numbers already assigned to legacy rows.
    await queryRunner.query(`
      SELECT setval(
        'player_licence_seq',
        GREATEST(99999, COALESCE((SELECT max(substring(licence_no from '^[A-Z]+-([0-9]+)[0-9]$')::bigint) FROM players), 99999)),
        true
      );
      SELECT setval(
        'team_licence_seq',
        GREATEST(999, COALESCE((SELECT max(substring(licence_no from '^[A-Z]+-([0-9]+)[0-9]$')::bigint) FROM teams), 999)),
        true
      );
      ALTER TABLE players
        ALTER COLUMN licence_no SET DEFAULT format_licence('PP', nextval('player_licence_seq')),
        ALTER COLUMN licence_no SET NOT NULL;
      ALTER TABLE teams
        ALTER COLUMN licence_no SET DEFAULT format_licence('EQ', nextval('team_licence_seq')),
        ALTER COLUMN licence_no SET NOT NULL;
      CREATE OR REPLACE FUNCTION prevent_licence_change()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.licence_no IS DISTINCT FROM OLD.licence_no THEN
          RAISE EXCEPTION 'Le numéro de licence est immuable';
        END IF;
        RETURN NEW;
      END;
      $$;
      DROP TRIGGER IF EXISTS TR_players_licence_immutable ON players;
      CREATE TRIGGER TR_players_licence_immutable
        BEFORE UPDATE OF licence_no ON players
        FOR EACH ROW EXECUTE FUNCTION prevent_licence_change();
      DROP TRIGGER IF EXISTS TR_teams_licence_immutable ON teams;
      CREATE TRIGGER TR_teams_licence_immutable
        BEFORE UPDATE OF licence_no ON teams
        FOR EACH ROW EXECUTE FUNCTION prevent_licence_change();

      CREATE UNIQUE INDEX IF NOT EXISTS UQ_players_licence_no ON players (licence_no);
      CREATE UNIQUE INDEX IF NOT EXISTS UQ_players_user_id ON players (user_id) WHERE user_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS IDX_players_identity ON players (lower(last_name), lower(first_name), birth_date);
      CREATE INDEX IF NOT EXISTS IDX_players_phone ON players (phone);
      CREATE UNIQUE INDEX IF NOT EXISTS UQ_teams_licence_no ON teams (licence_no);
      CREATE INDEX IF NOT EXISTS IDX_teams_normalized_name_city
        ON teams (name_normalized, city_normalized);
      CREATE INDEX IF NOT EXISTS IDX_teams_name_trgm
        ON teams USING gin (name_normalized gin_trgm_ops);

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_players_user') THEN
          ALTER TABLE players ADD CONSTRAINT FK_players_user
            FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE SET NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_players_merged_into') THEN
          ALTER TABLE players ADD CONSTRAINT FK_players_merged_into
            FOREIGN KEY (merged_into) REFERENCES players(id) ON DELETE SET NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_teams_captain_player') THEN
          ALTER TABLE teams ADD CONSTRAINT FK_teams_captain_player
            FOREIGN KEY (captain_player_id) REFERENCES players(id) ON DELETE SET NULL;
        END IF;
      END $$;

      CREATE TABLE IF NOT EXISTS team_staff (
        team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        role character varying NOT NULL CHECK (role IN ('manager', 'coach')),
        created_at timestamp NOT NULL DEFAULT now(),
        PRIMARY KEY (team_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS registration_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_id uuid NOT NULL REFERENCES tournois(id) ON DELETE CASCADE,
        payload jsonb NOT NULL,
        contact_phone character varying NOT NULL,
        status character varying NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'approved', 'rejected', 'needs_info')),
        review_note text,
        reviewed_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        reviewed_at timestamp,
        created_team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
        created_at timestamp NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS IDX_registration_requests_status_tournament
        ON registration_requests (status, tournament_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS tournament_teams (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_id uuid NOT NULL REFERENCES tournois(id) ON DELETE CASCADE,
        team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        status character varying NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
        decided_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        decided_at timestamp,
        created_at timestamp NOT NULL DEFAULT now(),
        UNIQUE (tournament_id, team_id),
        UNIQUE (id, tournament_id)
      );
      CREATE INDEX IF NOT EXISTS IDX_tournament_teams_team ON tournament_teams (team_id);

      INSERT INTO tournament_teams (tournament_id, team_id, status, created_at)
      SELECT t.tournoi_id, t.id, 'approved', COALESCE(t."createdAt", now())
      FROM teams t
      WHERE t.tournoi_id IS NOT NULL
      ON CONFLICT (tournament_id, team_id) DO NOTHING;

      CREATE TABLE IF NOT EXISTS tournament_rosters (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_team_id uuid NOT NULL,
        tournament_id uuid NOT NULL,
        player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        jersey_number integer,
        kind character varying NOT NULL DEFAULT 'regular'
          CHECK (kind IN ('regular', 'transfer', 'loan')),
        loan_until timestamp,
        joined_at timestamp NOT NULL DEFAULT now(),
        left_at timestamp,
        CONSTRAINT FK_tournament_rosters_team_tournament
          FOREIGN KEY (tournament_team_id, tournament_id)
          REFERENCES tournament_teams(id, tournament_id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS UQ_tournament_rosters_active_player
        ON tournament_rosters (tournament_id, player_id) WHERE left_at IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS UQ_tournament_rosters_active_jersey
        ON tournament_rosters (tournament_team_id, jersey_number)
        WHERE left_at IS NULL AND jersey_number IS NOT NULL;
      CREATE INDEX IF NOT EXISTS IDX_tournament_rosters_player
        ON tournament_rosters (player_id, tournament_id);

      WITH legacy_rosters AS (
        SELECT tt.id AS tournament_team_id, tt.tournament_id, tp.player_id,
               tp."numeroMaillot" AS jersey_number, tp.joined_at,
               tp.left_at,
               row_number() OVER (
                 PARTITION BY tt.tournament_id, tp.player_id
                 ORDER BY (tp.left_at IS NOT NULL), tp.joined_at, tp.id
               ) AS player_order,
               row_number() OVER (
                 PARTITION BY tt.id, tp."numeroMaillot"
                 ORDER BY (tp.left_at IS NOT NULL), tp.joined_at, tp.id
               ) AS jersey_order
        FROM team_players tp
        JOIN tournament_teams tt ON tt.team_id = tp.team_id
        WHERE tp.deleted_at IS NULL
      )
      INSERT INTO tournament_rosters
        (tournament_team_id, tournament_id, player_id, jersey_number, joined_at, left_at)
      SELECT tournament_team_id, tournament_id, player_id,
             CASE WHEN jersey_number IS NOT NULL AND jersey_order > 1
                  THEN NULL ELSE jersey_number END,
             COALESCE(joined_at, now()),
             CASE WHEN left_at IS NOT NULL THEN left_at
                  WHEN player_order > 1 THEN now()
                  ELSE NULL END
      FROM legacy_rosters;

      CREATE TABLE IF NOT EXISTS player_transfers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tournament_id uuid NOT NULL REFERENCES tournois(id) ON DELETE CASCADE,
        player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        from_tournament_team_id uuid NOT NULL,
        to_tournament_team_id uuid NOT NULL,
        type character varying NOT NULL CHECK (type IN ('transfer', 'loan')),
        loan_until timestamp,
        status character varying NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'approved', 'rejected', 'completed')),
        requested_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        approved_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        created_at timestamp NOT NULL DEFAULT now(),
        CHECK (from_tournament_team_id <> to_tournament_team_id),
        CHECK (type <> 'loan' OR loan_until IS NOT NULL),
        FOREIGN KEY (from_tournament_team_id, tournament_id)
          REFERENCES tournament_teams(id, tournament_id) ON DELETE CASCADE,
        FOREIGN KEY (to_tournament_team_id, tournament_id)
          REFERENCES tournament_teams(id, tournament_id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS IDX_player_transfers_tournament_status
        ON player_transfers (tournament_id, status);
      CREATE UNIQUE INDEX IF NOT EXISTS UQ_player_transfers_pending_player
        ON player_transfers (tournament_id, player_id) WHERE status = 'pending';

      CREATE TABLE IF NOT EXISTS team_player_invitations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        player_id uuid REFERENCES players(id) ON DELETE CASCADE,
        payload jsonb,
        invited_by uuid REFERENCES accounts(id) ON DELETE SET NULL,
        status character varying NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'approved', 'rejected')),
        created_at timestamp NOT NULL DEFAULT now(),
        CHECK ((player_id IS NOT NULL) <> (payload IS NOT NULL)),
        UNIQUE (team_id, player_id)
      );

      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'match_events' AND column_name = 'teamId'
        ) AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'matchs' AND column_name = 'tournoi_id'
        ) THEN
          EXECUTE '
            UPDATE match_events e
            SET tournament_team_id = tt.id
            FROM matchs m, tournament_teams tt
            WHERE e."matchId" = m.id
              AND tt.tournament_id = m.tournoi_id
              AND tt.team_id = e."teamId"
              AND e.tournament_team_id IS NULL';
        END IF;
      END $$;

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_match_events_tournament_team') THEN
          ALTER TABLE match_events ADD CONSTRAINT FK_match_events_tournament_team
            FOREIGN KEY (tournament_team_id) REFERENCES tournament_teams(id) ON DELETE SET NULL;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE players ALTER COLUMN licence_no DROP DEFAULT;
      ALTER TABLE teams ALTER COLUMN licence_no DROP DEFAULT;
      DROP TRIGGER IF EXISTS TR_players_licence_immutable ON players;
      DROP TRIGGER IF EXISTS TR_teams_licence_immutable ON teams;
      DROP FUNCTION IF EXISTS prevent_licence_change();
      ALTER TABLE match_events DROP CONSTRAINT IF EXISTS FK_match_events_tournament_team;
      DROP TABLE IF EXISTS team_player_invitations;
      DROP TABLE IF EXISTS player_transfers;
      DROP TABLE IF EXISTS tournament_rosters;
      DROP TABLE IF EXISTS tournament_teams;
      DROP TABLE IF EXISTS registration_requests;
      DROP TABLE IF EXISTS team_staff;
      ALTER TABLE match_events DROP COLUMN IF EXISTS tournament_team_id;
      ALTER TABLE team_players DROP COLUMN IF EXISTS joined_at;
      ALTER TABLE team_players DROP COLUMN IF EXISTS left_at;
      ALTER TABLE tournois
        DROP COLUMN IF EXISTS min_players,
        DROP COLUMN IF EXISTS max_players,
        DROP COLUMN IF EXISTS allow_transfers,
        DROP COLUMN IF EXISTS transfer_window_start,
        DROP COLUMN IF EXISTS transfer_window_end,
        DROP COLUMN IF EXISTS registrations_open;
      ALTER TABLE players
        DROP COLUMN IF EXISTS licence_no,
        DROP COLUMN IF EXISTS user_id,
        DROP COLUMN IF EXISTS first_name,
        DROP COLUMN IF EXISTS last_name,
        DROP COLUMN IF EXISTS birth_date,
        DROP COLUMN IF EXISTS photo_url,
        DROP COLUMN IF EXISTS position,
        DROP COLUMN IF EXISTS is_suspended,
        DROP COLUMN IF EXISTS merged_into,
        DROP COLUMN IF EXISTS needs_review;
      ALTER TABLE teams
        DROP COLUMN IF EXISTS licence_no,
        DROP COLUMN IF EXISTS name_normalized,
        DROP COLUMN IF EXISTS city,
        DROP COLUMN IF EXISTS city_normalized,
        DROP COLUMN IF EXISTS logo_url,
        DROP COLUMN IF EXISTS captain_player_id,
        DROP COLUMN IF EXISTS is_active;
      DROP FUNCTION IF EXISTS format_licence(text, bigint);
      DROP SEQUENCE IF EXISTS player_licence_seq;
      DROP SEQUENCE IF EXISTS team_licence_seq;
    `);
  }
}
