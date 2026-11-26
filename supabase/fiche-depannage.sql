-- ------------------------------------------------------------------ fiches de dépannage (faites par les apprentis quand ils veulent)
-- À coller dans Supabase > SQL Editor > New query, puis « Run » (peut être relancé sans risque).
-- À lancer APRÈS supabase/fiche-mise-en-service.sql (elle utilise ses fonctions et sa table fiches_demandes).
-- Un apprenti crée autant de fiches qu'il veut ; elles restent privées. Il peut en « joindre » une à un TP que le formateur
-- a donné à sa classe (fiches_demandes) : seules les fiches jointes sont visibles par les formateurs de la classe, dans la grille.

create table if not exists public.fiches_depannage (
  id uuid primary key default gen_random_uuid(),
  apprenant_id uuid not null default auth.uid() references auth.users on delete cascade,
  demande_id uuid references public.fiches_demandes on delete set null,   -- TP auquel la fiche est jointe (vide : fiche libre)
  titre text not null default 'Dépannage',
  data jsonb not null default '{}'::jsonb,
  cree_le timestamptz not null default now(),
  joint_le timestamptz,
  maj timestamptz not null default now()
);
alter table public.fiches_depannage enable row level security;
create index if not exists fiches_depannage_apprenant on public.fiches_depannage (apprenant_id);
create index if not exists fiches_depannage_demande on public.fiches_depannage (demande_id);

drop policy if exists "depannage : l'apprenti" on public.fiches_depannage;
create policy "depannage : l'apprenti" on public.fiches_depannage for all to authenticated
  using (apprenant_id = auth.uid())
  with check (apprenant_id = auth.uid() and (demande_id is null or public.demande_de_mon_groupe(demande_id)));
drop policy if exists "depannage : les formateurs (fiches jointes)" on public.fiches_depannage;
create policy "depannage : les formateurs (fiches jointes)" on public.fiches_depannage for select to authenticated
  using (demande_id is not null and public.est_formateur() and public.est_mon_apprenant(apprenant_id) and public.demande_accessible(demande_id));
