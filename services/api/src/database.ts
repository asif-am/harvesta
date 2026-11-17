import { query } from './db.js';

export async function initializeDatabase() {
  /*
   * V4 DATABASE INITIALIZATION
   *
   * Important:
   * - Safe to run against an existing V3/V4 database.
   * - Existing tables are NOT dropped.
   * - Missing columns are added before indexes are created.
   * - Legacy farmer_id is preserved.
   * - UUID relationships are kept consistent.
   */

  // ---------------------------------------------------------
  // EXTENSIONS
  // ---------------------------------------------------------

  await query(`
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
  `);

  // ---------------------------------------------------------
  // AUTH USERS
  // ---------------------------------------------------------

  await query(`
    CREATE TABLE IF NOT EXISTS auth_users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      phone TEXT NOT NULL UNIQUE,
      pin_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // ---------------------------------------------------------
  // AUTH USERS
  // ---------------------------------------------------------
  await query(`CREATE TABLE IF NOT EXISTS auth_users (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), phone TEXT NOT NULL UNIQUE, pin_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW());`);

  // ---------------------------------------------------------
  // OFFLINE SYNC / IDEMPOTENCY
  // ---------------------------------------------------------
  await query(`
    CREATE TABLE IF NOT EXISTS sync_operations (
      operation_id UUID PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
      entity TEXT NOT NULL CHECK (entity IN ('farm','field','crop','soil')),
      entity_id UUID NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('upsert','delete')),
      payload JSONB NOT NULL DEFAULT '{}',
      client_updated_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await query(`CREATE INDEX IF NOT EXISTS idx_sync_operations_user_created ON sync_operations(user_id, created_at);`);

  // ---------------------------------------------------------
  // FARMS
  // ---------------------------------------------------------

  await query(`
    CREATE TABLE IF NOT EXISTS farms (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      farmer_id UUID,
      name TEXT NOT NULL,
      owner_id TEXT,
      village TEXT,
      district TEXT,
      state TEXT,
      country TEXT DEFAULT 'India',
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      total_area_acres DOUBLE PRECISION,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    ALTER TABLE farms
      ADD COLUMN IF NOT EXISTS farmer_id UUID,
      ADD COLUMN IF NOT EXISTS owner_id TEXT,
      ADD COLUMN IF NOT EXISTS village TEXT,
      ADD COLUMN IF NOT EXISTS district TEXT,
      ADD COLUMN IF NOT EXISTS state TEXT,
      ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'India',
      ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS total_area_acres DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
  `);

  // Existing V3 databases may have farmer_id NOT NULL.
  // V4 uses owner_id for the demo/API identity.
  await query(`
    ALTER TABLE farms
      ALTER COLUMN farmer_id DROP NOT NULL;
  `);

  // ---------------------------------------------------------
  // FIELDS
  // ---------------------------------------------------------

  await query(`
    CREATE TABLE IF NOT EXISTS fields (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      farm_id UUID,
      name TEXT NOT NULL,
      area_acres DOUBLE PRECISION,
      soil_type TEXT,
      irrigation_type TEXT,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    ALTER TABLE fields
      ADD COLUMN IF NOT EXISTS farm_id UUID,
      ADD COLUMN IF NOT EXISTS name TEXT,
      ADD COLUMN IF NOT EXISTS area_acres DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS soil_type TEXT,
      ADD COLUMN IF NOT EXISTS irrigation_type TEXT,
      ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
  `);

  // ---------------------------------------------------------
  // CROPS
  // ---------------------------------------------------------

  await query(`
    CREATE TABLE IF NOT EXISTS crops (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      farm_id UUID,
      field_id UUID,
      name TEXT NOT NULL,
      variety TEXT,
      season TEXT DEFAULT 'other',
      stage TEXT DEFAULT 'planned',
      planting_date DATE,
      expected_harvest_date DATE,
      status TEXT DEFAULT 'planned',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  /*
   * Critical migration:
   *
   * Older V4/V3 databases may have crops without farm_id
   * or field_id. Add BOTH before creating any indexes.
   */
  await query(`
    ALTER TABLE crops
      ADD COLUMN IF NOT EXISTS farm_id UUID,
      ADD COLUMN IF NOT EXISTS field_id UUID,
      ADD COLUMN IF NOT EXISTS name TEXT,
      ADD COLUMN IF NOT EXISTS variety TEXT,
      ADD COLUMN IF NOT EXISTS season TEXT DEFAULT 'other',
      ADD COLUMN IF NOT EXISTS stage TEXT DEFAULT 'planned',
      ADD COLUMN IF NOT EXISTS planting_date DATE,
      ADD COLUMN IF NOT EXISTS expected_harvest_date DATE,
      ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'planned',
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
  `);

  /*
   * Backfill crop.farm_id from field.farm_id.
   *
   * This fixes rows created by an older schema where crops only
   * stored field_id.
   */
  await query(`
    UPDATE crops c
    SET farm_id = f.farm_id
    FROM fields f
    WHERE c.field_id = f.id
      AND c.farm_id IS NULL;
  `);

  // ---------------------------------------------------------
  // SOIL TESTS
  // ---------------------------------------------------------

  await query(`
    CREATE TABLE IF NOT EXISTS soil_tests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      farm_id UUID,
      field_id UUID,
      ph DOUBLE PRECISION,
      nitrogen DOUBLE PRECISION,
      phosphorus DOUBLE PRECISION,
      potassium DOUBLE PRECISION,
      organic_carbon DOUBLE PRECISION,
      ec DOUBLE PRECISION,
      moisture DOUBLE PRECISION,
      npk_unit TEXT DEFAULT 'kg/ha',
      source TEXT DEFAULT 'manual',
      notes TEXT,
      tested_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    ALTER TABLE soil_tests
      ADD COLUMN IF NOT EXISTS farm_id UUID,
      ADD COLUMN IF NOT EXISTS field_id UUID,
      ADD COLUMN IF NOT EXISTS ph DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS nitrogen DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS phosphorus DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS potassium DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS organic_carbon DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS ec DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS moisture DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS npk_unit TEXT DEFAULT 'kg/ha',
      ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'manual',
      ADD COLUMN IF NOT EXISTS notes TEXT,
      ADD COLUMN IF NOT EXISTS tested_at TIMESTAMPTZ DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
  `);

  await query(`
    UPDATE soil_tests st
    SET farm_id = f.farm_id
    FROM fields f
    WHERE st.field_id = f.id
      AND st.farm_id IS NULL;
  `);

  // ---------------------------------------------------------
  // ALERTS
  // ---------------------------------------------------------

  await query(`
    CREATE TABLE IF NOT EXISTS alerts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      farm_id UUID,
      severity TEXT DEFAULT 'info',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      read_at TIMESTAMPTZ
    );
  `);

  await query(`
    ALTER TABLE alerts
      ADD COLUMN IF NOT EXISTS farm_id UUID,
      ADD COLUMN IF NOT EXISTS severity TEXT DEFAULT 'info',
      ADD COLUMN IF NOT EXISTS title TEXT,
      ADD COLUMN IF NOT EXISTS message TEXT,
      ADD COLUMN IF NOT EXISTS category TEXT,
      ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
      ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
  `);

  // ---------------------------------------------------------
  // SAFE INDEX CREATION
  // ---------------------------------------------------------
  //
  // At this point every indexed column has definitely been
  // created. This prevents the "column field_id does not exist"
  // startup failure you just encountered.
  // ---------------------------------------------------------

  await query(`
    CREATE INDEX IF NOT EXISTS idx_farms_owner_id
      ON farms(owner_id);

    CREATE INDEX IF NOT EXISTS idx_farms_farmer_id
      ON farms(farmer_id);

    CREATE INDEX IF NOT EXISTS idx_fields_farm_id
      ON fields(farm_id);

    CREATE INDEX IF NOT EXISTS idx_crops_farm_id
      ON crops(farm_id);

    CREATE INDEX IF NOT EXISTS idx_crops_field_id
      ON crops(field_id);

    CREATE INDEX IF NOT EXISTS idx_soil_tests_farm_id
      ON soil_tests(farm_id);

    CREATE INDEX IF NOT EXISTS idx_soil_tests_field_id
      ON soil_tests(field_id);

    CREATE INDEX IF NOT EXISTS idx_alerts_farm_id
      ON alerts(farm_id);

    CREATE INDEX IF NOT EXISTS idx_alerts_created_at
      ON alerts(created_at DESC);
  `);

  // ---------------------------------------------------------
  // FOREIGN KEY CONSTRAINTS
  // ---------------------------------------------------------
  //
  // Add these only when they don't already exist.
  // NOT adding them blindly prevents duplicate-constraint
  // failures on an existing database.
  // ---------------------------------------------------------

  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fields_farm_id_fkey'
      ) THEN
        ALTER TABLE fields
          ADD CONSTRAINT fields_farm_id_fkey
          FOREIGN KEY (farm_id)
          REFERENCES farms(id)
          ON DELETE CASCADE;
      END IF;
    END
    $$;
  `);

  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'crops_field_id_fkey'
      ) THEN
        ALTER TABLE crops
          ADD CONSTRAINT crops_field_id_fkey
          FOREIGN KEY (field_id)
          REFERENCES fields(id)
          ON DELETE CASCADE;
      END IF;
    END
    $$;
  `);

  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'soil_tests_field_id_fkey'
      ) THEN
        ALTER TABLE soil_tests
          ADD CONSTRAINT soil_tests_field_id_fkey
          FOREIGN KEY (field_id)
          REFERENCES fields(id)
          ON DELETE CASCADE;
      END IF;
    END
    $$;
  `);

  console.log('[DB] Database initialized successfully');
}