CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS document_chunks (
  id BIGSERIAL PRIMARY KEY,
  company_key TEXT NOT NULL,
  company_name TEXT NOT NULL,
  source_name TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding HALFVEC(3072) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'document_chunks'
      AND column_name = 'embedding'
      AND udt_name = 'vector'
  ) THEN
    ALTER TABLE document_chunks
      ALTER COLUMN embedding TYPE HALFVEC(3072)
      USING embedding::HALFVEC(3072);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS document_chunks_company_key_idx
  ON document_chunks (company_key);

CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
  ON document_chunks USING ivfflat (embedding halfvec_cosine_ops)
  WITH (lists = 100);
