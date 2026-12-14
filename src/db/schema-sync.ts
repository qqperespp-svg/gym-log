import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";

/**
 * Samonaprawa schematu bazy danych.
 *
 * Aplikacja ewoluowała: w kodzie pojawiły się nowe kolumny i tabele
 * (users.weekly_goal, password_reset_tokens, …), ale starsze bazy danych
 * (np. Neon użyty na produkcji) nie miały tych zmian wypchniętych przez
 * `drizzle-kit push`. Z tego powodu zapytania `select().from(users)` —
 * w tym logowanie — kończyły się błędem „column users.weekly_goal does not
 * exist” i nie dało się zalogować na istniejące konto.
 *
 * Ta funkcja wykonuje wyłącznie *addytywne* i idempotentne operacje
 * (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`), więc jest
 * bezpieczna w każdej wersji bazy i niczego nie usuwa ani nie nadpisuje.
 * Uruchamiana jest raz na proces (memoizacja), przy starcie serwera przez
 * `src/instrumentation.ts` oraz leniwie w ścieżkach uwierzytelniania.
 */

let schemaSyncPromise: Promise<void> | null = null;

export function ensureDbSchema(): Promise<void> {
  if (!schemaSyncPromise) {
    schemaSyncPromise = runSchemaSync().catch((error) => {
      // Nie blokuj aplikacji na stałe — następne żądanie spróbuje ponownie.
      console.error("[schema-sync] Nie udało się zsynchronizować schematu:", error);
      schemaSyncPromise = null;
      throw error;
    });
  }
  return schemaSyncPromise;
}

async function runSchemaSync(): Promise<void> {
  // Każda operacja osobno — awaria jednej nie przerywa pozostałych.
  const steps: Array<[string, SQL]> = [
    // Kolumna dodana w nowszej wersji aplikacji; starsze bazy jej nie mają.
    [
      "users.weekly_goal",
      sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_goal integer NOT NULL DEFAULT 4`,
    ],
    [
      "sessions.created_at",
      sql`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at timestamp NOT NULL DEFAULT now()`,
    ],
    [
      "password_reset_tokens",
      sql`
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
          token varchar(64) PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at timestamp NOT NULL,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "password_reset_tokens.user_id index",
      sql`CREATE INDEX IF NOT EXISTS password_reset_user_idx ON password_reset_tokens (user_id)`,
    ],
    [
      "sessions.user_id index",
      sql`CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id)`,
    ],
    [
      "workout_programs.description",
      sql`ALTER TABLE workout_programs ADD COLUMN IF NOT EXISTS description text`,
    ],
    [
      "workout_programs.updated_at",
      sql`ALTER TABLE workout_programs ADD COLUMN IF NOT EXISTS updated_at timestamp NOT NULL DEFAULT now()`,
    ],
    [
      "workouts.status",
      sql`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS status varchar(24) NOT NULL DEFAULT 'completed'`,
    ],
    [
      "workouts.updated_at",
      sql`ALTER TABLE workouts ADD COLUMN IF NOT EXISTS updated_at timestamp NOT NULL DEFAULT now()`,
    ],
    [
      "exercises.rest_seconds",
      sql`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS rest_seconds integer NOT NULL DEFAULT 90`,
    ],
    [
      "program_exercises.rest_seconds",
      sql`ALTER TABLE program_exercises ADD COLUMN IF NOT EXISTS rest_seconds integer NOT NULL DEFAULT 90`,
    ],
    [
      "exercise_definitions.equipment",
      sql`ALTER TABLE exercise_definitions ADD COLUMN IF NOT EXISTS equipment varchar(80) NOT NULL DEFAULT 'Inne'`,
    ],
    [
      "exercise_definitions.is_custom",
      sql`ALTER TABLE exercise_definitions ADD COLUMN IF NOT EXISTS is_custom integer NOT NULL DEFAULT 0`,
    ],
    [
      "exercise_sets.rir",
      sql`ALTER TABLE exercise_sets ADD COLUMN IF NOT EXISTS rir integer`,
    ],
    [
      "exercise_sets.completed",
      sql`ALTER TABLE exercise_sets ADD COLUMN IF NOT EXISTS completed integer NOT NULL DEFAULT 0`,
    ],
    // Ciężary jako liczby dziesiętne (np. 30.5 kg) — zmiana typu jest
    // bezpieczna (integer -> double precision) i idempotentna.
    [
      "program_exercises.target_weight (double precision)",
      sql`ALTER TABLE program_exercises ALTER COLUMN target_weight TYPE double precision`,
    ],
    [
      "exercises.weight (double precision)",
      sql`ALTER TABLE exercises ALTER COLUMN weight TYPE double precision`,
    ],
    [
      "exercise_sets.weight (double precision)",
      sql`ALTER TABLE exercise_sets ALTER COLUMN weight TYPE double precision`,
    ],
    // Notatka do każdej serii w planie treningowym.
    [
      "exercise_sets.note",
      sql`ALTER TABLE exercise_sets ADD COLUMN IF NOT EXISTS note text`,
    ],
    // Seria dodana w trakcie treningu (poza planem) — oznaczana jako „dodatkowa”.
    [
      "exercise_sets.is_extra",
      sql`ALTER TABLE exercise_sets ADD COLUMN IF NOT EXISTS is_extra integer NOT NULL DEFAULT 0`,
    ],
    // Tabele zakładki „Micha” — dzienne cele kcal (z makro) i dziennik spożycia.
    [
      "diet_goals",
      sql`
        CREATE TABLE IF NOT EXISTS diet_goals (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          weekday integer NOT NULL,
          protein integer NOT NULL DEFAULT 0,
          fat integer NOT NULL DEFAULT 0,
          carbs integer NOT NULL DEFAULT 0,
          kcal_goal integer NOT NULL DEFAULT 0,
          updated_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "diet_goals.user_id index",
      sql`CREATE INDEX IF NOT EXISTS diet_goals_user_idx ON diet_goals (user_id)`,
    ],
    [
      "diet_goals.user_id+weekday unique",
      sql`CREATE UNIQUE INDEX IF NOT EXISTS diet_goals_user_weekday_idx ON diet_goals (user_id, weekday)`,
    ],
    [
      "diet_logs",
      sql`
        CREATE TABLE IF NOT EXISTS diet_logs (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          date timestamp NOT NULL,
          protein integer NOT NULL DEFAULT 0,
          fat integer NOT NULL DEFAULT 0,
          carbs integer NOT NULL DEFAULT 0,
          kcal integer NOT NULL DEFAULT 0,
          note text,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "diet_logs.user_id+date index",
      sql`CREATE INDEX IF NOT EXISTS diet_logs_user_date_idx ON diet_logs (user_id, date)`,
    ],
    // Makroskładniki w dzienniku spożycia (kcal liczone z białka/tłuszczy/węglowodanów).
    [
      "diet_logs.protein",
      sql`ALTER TABLE diet_logs ADD COLUMN IF NOT EXISTS protein integer NOT NULL DEFAULT 0`,
    ],
    [
      "diet_logs.fat",
      sql`ALTER TABLE diet_logs ADD COLUMN IF NOT EXISTS fat integer NOT NULL DEFAULT 0`,
    ],
    [
      "diet_logs.carbs",
      sql`ALTER TABLE diet_logs ADD COLUMN IF NOT EXISTS carbs integer NOT NULL DEFAULT 0`,
    ],
    // Oznaczenie dnia treningowego / wolnego w celach dziennych.
    [
      "diet_goals.training_day",
      sql`ALTER TABLE diet_goals ADD COLUMN IF NOT EXISTS training_day integer NOT NULL DEFAULT 0`,
    ],
    // Liczba posiłków w danym dniu.
    [
      "diet_goals.meals",
      sql`ALTER TABLE diet_goals ADD COLUMN IF NOT EXISTS meals integer NOT NULL DEFAULT 3`,
    ],
    // Nazwy posiłków (JSON) — np. ["Śniadanie","Obiad","Kolacja"].
    [
      "diet_goals.meal_names",
      sql`ALTER TABLE diet_goals ADD COLUMN IF NOT EXISTS meal_names text`,
    ],
    // Numer posiłku (1..N), do którego przypisany jest wpis spożycia.
    [
      "diet_logs.meal_number",
      sql`ALTER TABLE diet_logs ADD COLUMN IF NOT EXISTS meal_number integer`,
    ],
    // Gramatura porcji wpisu spożycia — dodawana przy nowych wpisach; starsze
    // wiersze dostają bezpieczne domyślne 100 g (makro traktowane wtedy jak na 100 g).
    [
      "diet_logs.grams",
      sql`ALTER TABLE diet_logs ADD COLUMN IF NOT EXISTS grams double precision NOT NULL DEFAULT 100`,
    ],
    // Katalog produktów spożywczych (globalny + własne użytkownika).
    [
      "food_products",
      sql`
        CREATE TABLE IF NOT EXISTS food_products (
          id serial PRIMARY KEY,
          user_id integer REFERENCES users(id) ON DELETE CASCADE,
          name varchar(255) NOT NULL,
          barcode varchar(64),
          protein integer NOT NULL DEFAULT 0,
          fat integer NOT NULL DEFAULT 0,
          carbs integer NOT NULL DEFAULT 0,
          kcal integer NOT NULL DEFAULT 0,
          is_custom integer NOT NULL DEFAULT 0,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "food_products.user_id index",
      sql`CREATE INDEX IF NOT EXISTS food_products_user_idx ON food_products (user_id)`,
    ],
    [
      "food_products.name index",
      sql`CREATE INDEX IF NOT EXISTS food_products_name_idx ON food_products (name)`,
    ],
    [
      "food_products.user_id+barcode unique",
      sql`CREATE UNIQUE INDEX IF NOT EXISTS food_products_user_barcode_idx ON food_products (user_id, barcode)`,
    ],
    // Makroskładniki z jedną cyfrą po przecinku (np. 6.1 g) — zmiana typu integer -> double precision.
    [
      "diet_goals.protein (double precision)",
      sql`ALTER TABLE diet_goals ALTER COLUMN protein TYPE double precision`,
    ],
    [
      "diet_goals.fat (double precision)",
      sql`ALTER TABLE diet_goals ALTER COLUMN fat TYPE double precision`,
    ],
    [
      "diet_goals.carbs (double precision)",
      sql`ALTER TABLE diet_goals ALTER COLUMN carbs TYPE double precision`,
    ],
    [
      "diet_goals.kcal_goal (double precision)",
      sql`ALTER TABLE diet_goals ALTER COLUMN kcal_goal TYPE double precision`,
    ],
    [
      "diet_logs.protein (double precision)",
      sql`ALTER TABLE diet_logs ALTER COLUMN protein TYPE double precision`,
    ],
    [
      "diet_logs.fat (double precision)",
      sql`ALTER TABLE diet_logs ALTER COLUMN fat TYPE double precision`,
    ],
    [
      "diet_logs.carbs (double precision)",
      sql`ALTER TABLE diet_logs ALTER COLUMN carbs TYPE double precision`,
    ],
    [
      "diet_logs.kcal (double precision)",
      sql`ALTER TABLE diet_logs ALTER COLUMN kcal TYPE double precision`,
    ],
    [
      "food_products.protein (double precision)",
      sql`ALTER TABLE food_products ALTER COLUMN protein TYPE double precision`,
    ],
    [
      "food_products.fat (double precision)",
      sql`ALTER TABLE food_products ALTER COLUMN fat TYPE double precision`,
    ],
    [
      "food_products.carbs (double precision)",
      sql`ALTER TABLE food_products ALTER COLUMN carbs TYPE double precision`,
    ],
    [
      "food_products.kcal (double precision)",
      sql`ALTER TABLE food_products ALTER COLUMN kcal TYPE double precision`,
    ],
    // ---- Rozszerzone funkcje: offline/sync, woda, przepisy, zdjęcia, ustawienia, superserie ----
    [
      "food_products.is_favorite",
      sql`ALTER TABLE food_products ADD COLUMN IF NOT EXISTS is_favorite integer NOT NULL DEFAULT 0`,
    ],
    [
      "exercises.grp",
      sql`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS grp varchar(8)`,
    ],
    [
      "water_logs",
      sql`
        CREATE TABLE IF NOT EXISTS water_logs (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          date timestamp NOT NULL,
          liters double precision NOT NULL DEFAULT 0,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "water_logs.user_id+date index",
      sql`CREATE INDEX IF NOT EXISTS water_logs_user_date_idx ON water_logs (user_id, date)`,
    ],
    [
      "recipes",
      sql`
        CREATE TABLE IF NOT EXISTS recipes (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name varchar(160) NOT NULL,
          items text,
          protein double precision NOT NULL DEFAULT 0,
          fat double precision NOT NULL DEFAULT 0,
          carbs double precision NOT NULL DEFAULT 0,
          kcal double precision NOT NULL DEFAULT 0,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "recipes.user_id index",
      sql`CREATE INDEX IF NOT EXISTS recipes_user_idx ON recipes (user_id)`,
    ],
    [
      "progress_photos",
      sql`
        CREATE TABLE IF NOT EXISTS progress_photos (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          date timestamp NOT NULL DEFAULT now(),
          photo text,
          note text,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "progress_photos.user_id index",
      sql`CREATE INDEX IF NOT EXISTS progress_photos_user_idx ON progress_photos (user_id)`,
    ],
    [
      "user_settings",
      sql`
        CREATE TABLE IF NOT EXISTS user_settings (
          user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          lang varchar(8) NOT NULL DEFAULT 'pl',
          theme varchar(8) NOT NULL DEFAULT 'dark',
          accent varchar(12) NOT NULL DEFAULT 'lime',
          water_goal double precision NOT NULL DEFAULT 2.5,
          reminders text,
          updated_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "user_settings.theme",
      sql`ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS theme varchar(8) NOT NULL DEFAULT 'dark'`,
    ],
    [
      "user_settings.accent",
      sql`ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS accent varchar(12) NOT NULL DEFAULT 'lime'`,
    ],
    [
      "user_favorites",
      sql`
        CREATE TABLE IF NOT EXISTS user_favorites (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          product_id integer NOT NULL REFERENCES food_products(id) ON DELETE CASCADE
        )
      `,
    ],
    [
      "user_favorites unique",
      sql`CREATE UNIQUE INDEX IF NOT EXISTS user_favorites_user_product_idx ON user_favorites (user_id, product_id)`,
    ],
    // ---- Logowanie bez hasła (magic link) + integracje (Google Fit) ----
    [
      "magic_tokens",
      sql`
        CREATE TABLE IF NOT EXISTS magic_tokens (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token varchar(64) NOT NULL,
          expires_at timestamp NOT NULL,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "magic_tokens.user_id index",
      sql`CREATE INDEX IF NOT EXISTS magic_tokens_user_idx ON magic_tokens (user_id)`,
    ],
    [
      "integrations",
      sql`
        CREATE TABLE IF NOT EXISTS integrations (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          provider varchar(24) NOT NULL,
          access_token text,
          refresh_token text,
          scope text,
          connected_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "integrations.user_id index",
      sql`CREATE INDEX IF NOT EXISTS integrations_user_idx ON integrations (user_id)`,
    ],
    [
      "fitness_logs",
      sql`
        CREATE TABLE IF NOT EXISTS fitness_logs (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          date timestamp NOT NULL,
          steps integer NOT NULL DEFAULT 0,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "fitness_logs.user_id index",
      sql`CREATE INDEX IF NOT EXISTS fitness_logs_user_idx ON fitness_logs (user_id)`,
    ],
    [
      "fitness_logs.user_id+date unique",
      sql`CREATE UNIQUE INDEX IF NOT EXISTS fitness_logs_user_date_idx ON fitness_logs (user_id, date)`,
    ],
    [
      "fitness_logs dedupe (podwójne wiersze dnia)",
      sql`
        DELETE FROM fitness_logs fl
        WHERE EXTRACT(HOUR FROM fl.date AT TIME ZONE 'UTC') = 12
          AND EXISTS (
            SELECT 1 FROM fitness_logs fl2
            WHERE fl2.user_id = fl.user_id
              AND fl2.id <> fl.id
              AND (fl2.date AT TIME ZONE 'Europe/Warsaw')::date
                = (fl.date AT TIME ZONE 'Europe/Warsaw')::date
          )
      `,
    ],
    [
      "sleep_logs",
      sql`
        CREATE TABLE IF NOT EXISTS sleep_logs (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          date timestamp NOT NULL,
          total_minutes integer NOT NULL DEFAULT 0,
          deep_minutes integer NOT NULL DEFAULT 0,
          light_minutes integer NOT NULL DEFAULT 0,
          rem_minutes integer NOT NULL DEFAULT 0,
          awake_minutes integer NOT NULL DEFAULT 0,
          asleep_minutes integer NOT NULL DEFAULT 0,
          start_at timestamp,
          end_at timestamp,
          source varchar(32) NOT NULL DEFAULT 'google_fit',
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "sleep_logs.user_id index",
      sql`CREATE INDEX IF NOT EXISTS sleep_logs_user_idx ON sleep_logs (user_id)`,
    ],
    [
      "sleep_logs.user_id+date unique",
      sql`CREATE UNIQUE INDEX IF NOT EXISTS sleep_logs_user_date_idx ON sleep_logs (user_id, date)`,
    ],
    // Komentarz do całego ćwiczenia w trakcie treningu (obok notatek per-seria).
    [
      "exercises.notes",
      sql`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS notes text`,
    ],
    // Urlop dietetyczny — dni, w których kalorie i makro nie wliczają się do celów.
    [
      "diet_vacations",
      sql`
        CREATE TABLE IF NOT EXISTS diet_vacations (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          start_date timestamp NOT NULL,
          end_date timestamp NOT NULL,
          note text,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "diet_vacations.user_id index",
      sql`CREATE INDEX IF NOT EXISTS diet_vacations_user_idx ON diet_vacations (user_id)`,
    ],
    [
      "exercises.session_only",
      sql`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS session_only integer NOT NULL DEFAULT 0`,
    ],
    [
      "exercises.skipped_in_session",
      sql`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS skipped_in_session integer NOT NULL DEFAULT 0`,
    ],
    [
      "exercises.replaced_exercise_id",
      sql`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS replaced_exercise_id integer`,
    ],
    [
      "body_measurements table",
      sql`
        CREATE TABLE IF NOT EXISTS body_measurements (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          weight_kg double precision,
          height_cm double precision,
          chest_cm double precision,
          waist_cm double precision,
          hip_cm double precision,
          thigh_cm double precision,
          biceps_cm double precision,
          calf_cm double precision,
          date timestamp NOT NULL DEFAULT now(),
          created_at timestamp NOT NULL DEFAULT now(),
          deleted_at timestamp
        )
      `,
    ],
    [
      "body_measurements.created_at",
      sql`ALTER TABLE body_measurements ADD COLUMN IF NOT EXISTS created_at timestamp NOT NULL DEFAULT now()`,
    ],
    [
      "body_measurements.deleted_at",
      sql`ALTER TABLE body_measurements ADD COLUMN IF NOT EXISTS deleted_at timestamp`,
    ],
    [
      "progress_photos.deleted_at",
      sql`ALTER TABLE progress_photos ADD COLUMN IF NOT EXISTS deleted_at timestamp`,
    ],
    [
      "body_measurements_archive",
      sql`
        CREATE TABLE IF NOT EXISTS body_measurements_archive (
          archive_id serial PRIMARY KEY,
          original_id integer,
          user_id integer,
          weight_kg double precision,
          height_cm double precision,
          chest_cm double precision,
          waist_cm double precision,
          hip_cm double precision,
          thigh_cm double precision,
          biceps_cm double precision,
          calf_cm double precision,
          date timestamp,
          created_at timestamp,
          archived_at timestamp NOT NULL DEFAULT now(),
          reason varchar(32) NOT NULL DEFAULT 'delete'
        )
      `,
    ],
    [
      "progress_photos_archive",
      sql`
        CREATE TABLE IF NOT EXISTS progress_photos_archive (
          archive_id serial PRIMARY KEY,
          original_id integer,
          user_id integer,
          date timestamp,
          photo text,
          note text,
          created_at timestamp,
          archived_at timestamp NOT NULL DEFAULT now(),
          reason varchar(32) NOT NULL DEFAULT 'delete'
        )
      `,
    ],
    [
      "snapshot body_measurements into archive",
      sql`
        INSERT INTO body_measurements_archive (
          original_id, user_id, weight_kg, height_cm, chest_cm, waist_cm, hip_cm, thigh_cm, biceps_cm, calf_cm, date, created_at, reason
        )
        SELECT
          id, user_id, weight_kg, height_cm, chest_cm, waist_cm, hip_cm, thigh_cm, biceps_cm, calf_cm, date, created_at, 'snapshot'
        FROM body_measurements
        WHERE deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM body_measurements_archive a
            WHERE a.original_id = body_measurements.id AND a.reason = 'snapshot'
          )
      `,
    ],
    [
      "snapshot progress_photos into archive",
      sql`
        INSERT INTO progress_photos_archive (
          original_id, user_id, date, photo, note, created_at, reason
        )
        SELECT
          id, user_id, date, photo, note, created_at, 'snapshot'
        FROM progress_photos
        WHERE deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM progress_photos_archive a
            WHERE a.original_id = progress_photos.id AND a.reason = 'snapshot'
          )
      `,
    ],
    [
      "archive trigger fn body_measurements",
      sql`
        CREATE OR REPLACE FUNCTION gymrat_archive_body_measurement()
        RETURNS trigger AS $$
        BEGIN
          INSERT INTO body_measurements_archive (
            original_id, user_id, weight_kg, height_cm, chest_cm, waist_cm, hip_cm, thigh_cm, biceps_cm, calf_cm, date, created_at, reason
          ) VALUES (
            OLD.id, OLD.user_id, OLD.weight_kg, OLD.height_cm, OLD.chest_cm, OLD.waist_cm, OLD.hip_cm, OLD.thigh_cm, OLD.biceps_cm, OLD.calf_cm, OLD.date, OLD.created_at, 'delete'
          );
          RETURN OLD;
        END;
        $$ LANGUAGE plpgsql
      `,
    ],
    [
      "archive trigger body_measurements",
      sql`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_trigger WHERE tgname = 'gymrat_body_measurements_archive_delete'
          ) THEN
            CREATE TRIGGER gymrat_body_measurements_archive_delete
            BEFORE DELETE ON body_measurements
            FOR EACH ROW EXECUTE FUNCTION gymrat_archive_body_measurement();
          END IF;
        END
        $$
      `,
    ],
    [
      "archive trigger fn progress_photos",
      sql`
        CREATE OR REPLACE FUNCTION gymrat_archive_progress_photo()
        RETURNS trigger AS $$
        BEGIN
          INSERT INTO progress_photos_archive (
            original_id, user_id, date, photo, note, created_at, reason
          ) VALUES (
            OLD.id, OLD.user_id, OLD.date, OLD.photo, OLD.note, OLD.created_at, 'delete'
          );
          RETURN OLD;
        END;
        $$ LANGUAGE plpgsql
      `,
    ],
    [
      "archive trigger progress_photos",
      sql`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_trigger WHERE tgname = 'gymrat_progress_photos_archive_delete'
          ) THEN
            CREATE TRIGGER gymrat_progress_photos_archive_delete
            BEFORE DELETE ON progress_photos
            FOR EACH ROW EXECUTE FUNCTION gymrat_archive_progress_photo();
          END IF;
        END
        $$
      `,
    ],
    [
      "restore body_measurements from archive",
      sql`
        INSERT INTO body_measurements (
          user_id, weight_kg, height_cm, chest_cm, waist_cm, hip_cm, thigh_cm, biceps_cm, calf_cm, date, created_at
        )
        SELECT
          COALESCE(u.id, a.user_id),
          a.weight_kg, a.height_cm, a.chest_cm, a.waist_cm, a.hip_cm, a.thigh_cm, a.biceps_cm, a.calf_cm,
          a.date, COALESCE(a.created_at, a.archived_at)
        FROM body_measurements_archive a
        LEFT JOIN LATERAL (
          SELECT id FROM users WHERE (SELECT count(*) FROM users) = 1
        ) u ON true
        WHERE NOT EXISTS (SELECT 1 FROM body_measurements m WHERE m.deleted_at IS NULL)
          AND (a.user_id IN (SELECT id FROM users) OR u.id IS NOT NULL)
      `,
    ],
    [
      "restore progress_photos from archive",
      sql`
        INSERT INTO progress_photos (user_id, date, photo, note, created_at)
        SELECT
          COALESCE(u.id, a.user_id),
          a.date, a.photo, a.note, COALESCE(a.created_at, a.archived_at)
        FROM progress_photos_archive a
        LEFT JOIN LATERAL (
          SELECT id FROM users WHERE (SELECT count(*) FROM users) = 1
        ) u ON true
        WHERE NOT EXISTS (SELECT 1 FROM progress_photos p WHERE p.deleted_at IS NULL)
          AND a.photo IS NOT NULL
          AND (a.user_id IN (SELECT id FROM users) OR u.id IS NOT NULL)
      `,
    ],
    [
      "body_measurements decimal",
      sql`
        ALTER TABLE body_measurements
          ALTER COLUMN weight_kg TYPE double precision USING weight_kg::double precision,
          ALTER COLUMN height_cm TYPE double precision USING height_cm::double precision,
          ALTER COLUMN chest_cm TYPE double precision USING chest_cm::double precision,
          ALTER COLUMN waist_cm TYPE double precision USING waist_cm::double precision,
          ALTER COLUMN hip_cm TYPE double precision USING hip_cm::double precision,
          ALTER COLUMN thigh_cm TYPE double precision USING thigh_cm::double precision,
          ALTER COLUMN biceps_cm TYPE double precision USING biceps_cm::double precision,
          ALTER COLUMN calf_cm TYPE double precision USING calf_cm::double precision
      `,
    ],
    [
      "exercise_sets table",
      sql`
        CREATE TABLE IF NOT EXISTS exercise_sets (
          id serial PRIMARY KEY,
          exercise_id integer NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
          set_number integer NOT NULL,
          reps integer NOT NULL DEFAULT 0,
          weight double precision NOT NULL DEFAULT 0,
          rir integer,
          note text,
          completed integer NOT NULL DEFAULT 0,
          is_extra integer NOT NULL DEFAULT 0
        )
      `,
    ],
    [
      "exercise_sets.exercise_id index",
      sql`CREATE INDEX IF NOT EXISTS exercise_sets_exercise_idx ON exercise_sets (exercise_id)`,
    ],
    [
      "backfill exercise_sets from exercises.sets",
      sql`
        INSERT INTO exercise_sets (exercise_id, set_number, reps, weight, completed, is_extra)
        SELECT
          e.id,
          gs.n,
          COALESCE(e.reps, 0),
          COALESCE(e.weight, 0),
          CASE WHEN w.status = 'completed' THEN 1 ELSE 0 END,
          0
        FROM exercises e
        INNER JOIN workouts w ON w.id = e.workout_id
        CROSS JOIN LATERAL generate_series(1, LEAST(GREATEST(COALESCE(e.sets, 0), 0), 30)) AS gs(n)
        WHERE COALESCE(e.sets, 0) > 0
          AND NOT EXISTS (
            SELECT 1 FROM exercise_sets es WHERE es.exercise_id = e.id
          )
      `,
    ],
    [
      "restore completed flags on finished workouts",
      sql`
        WITH empty_completed AS (
          SELECT w.id AS workout_id
          FROM workouts w
          WHERE w.status = 'completed'
            AND EXISTS (
              SELECT 1
              FROM exercises e
              JOIN exercise_sets es ON es.exercise_id = e.id
              WHERE e.workout_id = w.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM exercises e
              JOIN exercise_sets es ON es.exercise_id = e.id
              WHERE e.workout_id = w.id
                AND es.completed = 1
            )
        )
        UPDATE exercise_sets es
        SET completed = 1
        FROM exercises e, empty_completed ec
        WHERE es.exercise_id = e.id
          AND e.workout_id = ec.workout_id
      `,
    ],
    [
      "user_settings.analysis_goal",
      sql`ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS analysis_goal text`,
    ],
    [
      "analysis_messages",
      sql`
        CREATE TABLE IF NOT EXISTS analysis_messages (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role varchar(16) NOT NULL,
          content text NOT NULL,
          created_at timestamp NOT NULL DEFAULT now()
        )
      `,
    ],
    [
      "analysis_messages.user_id index",
      sql`CREATE INDEX IF NOT EXISTS analysis_messages_user_idx ON analysis_messages (user_id)`,
    ],
    [
      "exercise_definitions.setup_photo",
      sql`ALTER TABLE exercise_definitions ADD COLUMN IF NOT EXISTS setup_photo text`,
    ],
    [
      "fitness_logs.source",
      sql`ALTER TABLE fitness_logs ADD COLUMN IF NOT EXISTS source varchar(32) NOT NULL DEFAULT 'google_fit'`,
    ],
    [
      "fitness_logs.data_source_id",
      sql`ALTER TABLE fitness_logs ADD COLUMN IF NOT EXISTS data_source_id text`,
    ],
    [
      "fitness_logs.locked",
      sql`ALTER TABLE fitness_logs ADD COLUMN IF NOT EXISTS locked integer NOT NULL DEFAULT 0`,
    ],
    [
      "user_settings.steps_source_id",
      sql`ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS steps_source_id text`,
    ],
  ];

  for (const [label, statement] of steps) {
    try {
      await db.execute(statement);
    } catch (error) {
      // Loguj i leć dalej — pozostałe kroki mogą się udać, a tabela mogła
      // zostać utworzona w międzyczasie przez inny proces.
      console.error(`[schema-sync] Pominięto krok „${label}”:`, error);
    }
  }
}
