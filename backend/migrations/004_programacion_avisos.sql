BEGIN;
ALTER TABLE campusia.avisos ADD COLUMN IF NOT EXISTS inicio_al_publicar boolean NOT NULL DEFAULT false;
ALTER TABLE campusia.avisos ADD COLUMN IF NOT EXISTS duracion text CHECK (duracion IN ('hour','end','day','week'));
COMMIT;
