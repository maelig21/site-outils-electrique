-- ------------------------------------------------------------------ corrections du formateur sur la fiche de mise en service
-- À coller dans Supabase > SQL Editor > New query, puis « Run » (peut être relancé sans risque).
-- Le formateur marque des lignes « À refaire » ; elles sont gardées à part des réponses de l'apprenti (colonne corrections),
-- pour que l'enregistrement automatique de la fiche par l'apprenti ne les efface jamais.
alter table public.fiches_mise_en_service add column if not exists corrections jsonb not null default '{}'::jsonb;
alter table public.fiches_mise_en_service add column if not exists corrige_le timestamptz;   -- dernière correction envoyée à l'apprenti
