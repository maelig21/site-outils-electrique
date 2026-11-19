-- ------------------------------------------------------------------ fiche de mise en service (remplie par les apprentis avant la mise sous tension)
-- À coller dans Supabase > SQL Editor > New query, puis « Run » (peut être relancé sans risque).
-- À lancer APRÈS supabase/partage-classes.sql (elle utilise ses fonctions).
-- Le formateur « demande » la fiche pour une grille d'évaluation et une classe : les apprentis de la classe voient alors un TP
-- (seulement son titre, jamais la grille) et remplissent leur fiche ; le formateur voit où ils en sont depuis la grille.

create table if not exists public.fiches_demandes (
  id uuid primary key default gen_random_uuid(),
  grille_id uuid not null references public.grilles on delete cascade,
  groupe_id uuid not null references public.groupes on delete cascade,
  titre text not null,
  cree_le timestamptz not null default now(),
  unique (grille_id, groupe_id)
);
alter table public.fiches_demandes enable row level security;

create table if not exists public.fiches_mise_en_service (
  id uuid primary key default gen_random_uuid(),
  demande_id uuid not null references public.fiches_demandes on delete cascade,
  apprenant_id uuid not null references auth.users on delete cascade,
  data jsonb not null default '{}'::jsonb,
  envoye_le timestamptz,        -- partie « hors tension » envoyée au formateur
  termine_le timestamptz,       -- essais sous tension et levée de réserves terminés
  maj timestamptz not null default now(),
  unique (demande_id, apprenant_id)
);
alter table public.fiches_mise_en_service enable row level security;

-- la demande appartient-elle à une grille accessible au formateur connecté (la sienne ou celle d'une classe partagée) ?
create or replace function public.demande_accessible(did uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fiches_demandes d where d.id = did and public.grille_accessible(d.grille_id));
$$;
-- la demande concerne-t-elle ma classe (apprenti) ?
create or replace function public.demande_de_mon_groupe(did uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fiches_demandes d where d.id = did and d.groupe_id = public.mon_groupe());
$$;

drop policy if exists "fiches_demandes : lecture" on public.fiches_demandes;
create policy "fiches_demandes : lecture" on public.fiches_demandes for select to authenticated
  using (groupe_id = public.mon_groupe() or (public.est_formateur() and public.grille_accessible(grille_id)));
drop policy if exists "fiches_demandes : gestion formateur" on public.fiches_demandes;
create policy "fiches_demandes : gestion formateur" on public.fiches_demandes for all to authenticated
  using (public.est_formateur() and public.grille_accessible(grille_id))
  with check (public.est_formateur() and public.grille_accessible(grille_id)
              and (public.groupe_est_a_moi(groupe_id) or public.groupe_partage_avec_moi(groupe_id)));

drop policy if exists "fiches : l'apprenti" on public.fiches_mise_en_service;
create policy "fiches : l'apprenti" on public.fiches_mise_en_service for all to authenticated
  using (apprenant_id = auth.uid() and public.demande_de_mon_groupe(demande_id))
  with check (apprenant_id = auth.uid() and public.demande_de_mon_groupe(demande_id));
drop policy if exists "fiches : les formateurs" on public.fiches_mise_en_service;
create policy "fiches : les formateurs" on public.fiches_mise_en_service for all to authenticated
  using (public.est_formateur() and public.est_mon_apprenant(apprenant_id) and public.demande_accessible(demande_id))
  with check (public.est_formateur() and public.est_mon_apprenant(apprenant_id) and public.demande_accessible(demande_id));
