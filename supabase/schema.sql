-- Comptes formateur / apprenant du site d'outils électriques (Supabase).
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis « Run ».
-- Les comptes sont créés uniquement par les formateurs (fonction api/comptes.js, clé secrète côté Vercel) :
-- l'inscription libre est désactivée dans Supabase.

-- ------------------------------------------------------------------ tables
create table if not exists public.groupes (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  formateur_id uuid not null references auth.users on delete cascade,
  cree_le timestamptz not null default now()
);

create table if not exists public.profils (
  id uuid primary key references auth.users on delete cascade,
  identifiant text not null unique,
  nom_affiche text not null,
  role text not null check (role in ('formateur', 'apprenant')),
  groupe_id uuid references public.groupes on delete set null,
  cree_le timestamptz not null default now()
);

alter table public.groupes enable row level security;
alter table public.profils enable row level security;

-- ------------------------------------------------------------------ fonctions d'aide
-- « security definer » : elles lisent les tables sans repasser par les règles ci-dessous (évite les boucles).
create or replace function public.est_formateur() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profils where id = auth.uid() and role = 'formateur');
$$;

create or replace function public.mon_groupe() returns uuid
language sql stable security definer set search_path = '' as $$
  select groupe_id from public.profils where id = auth.uid();
$$;

-- vrai si l'utilisateur u est un apprenant d'un groupe du formateur connecté
create or replace function public.est_mon_apprenant(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profils p join public.groupes g on g.id = p.groupe_id
    where p.id = u and g.formateur_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------------ règles d'accès (RLS)
drop policy if exists "groupes : lecture" on public.groupes;
create policy "groupes : lecture" on public.groupes for select to authenticated
  using (formateur_id = auth.uid() or id = public.mon_groupe());

drop policy if exists "groupes : gestion par le formateur" on public.groupes;
create policy "groupes : gestion par le formateur" on public.groupes for all to authenticated
  using (formateur_id = auth.uid() and public.est_formateur())
  with check (formateur_id = auth.uid() and public.est_formateur());

-- profils : chacun voit le sien, le formateur voit ceux de ses apprenants.
-- Création, modification, suppression : uniquement par api/comptes.js (clé secrète).
drop policy if exists "profils : lecture" on public.profils;
create policy "profils : lecture" on public.profils for select to authenticated
  using (id = auth.uid() or public.est_mon_apprenant(id));

-- ------------------------------------------------------------------ stockage des fichiers
-- Dossier privé « fichiers », un sous-dossier par compte : <id du compte>/<application>/<nom du fichier>
insert into storage.buckets (id, name, public, file_size_limit)
values ('fichiers', 'fichiers', false, 10485760)  -- 10 Mo par fichier
on conflict (id) do nothing;

drop policy if exists "fichiers : les miens" on storage.objects;
create policy "fichiers : les miens" on storage.objects for all to authenticated
  using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "fichiers : ceux de mes apprenants" on storage.objects;
create policy "fichiers : ceux de mes apprenants" on storage.objects for select to authenticated
  using (bucket_id = 'fichiers' and public.est_mon_apprenant(((storage.foldername(name))[1])::uuid));

-- ------------------------------------------------------------------ applications accessibles par groupe (ajouté après coup)
-- Liste des applications visibles par les apprenants du groupe (choisie par le formateur sur le site).
alter table public.groupes add column if not exists applications text[]
  not null default '{knx,logo,zelio,automatisme,maquettes,electriques}';

-- Exemples et corrigés visibles pour les apprenants du groupe (décoché par défaut : le travail n'est pas mâché).
alter table public.groupes add column if not exists montrer_exemples boolean not null default false;

-- Nouvelle application « Étiquettes de tableau » : ajoutée par défaut aux nouveaux groupes.
alter table public.groupes alter column applications set default '{knx,logo,zelio,automatisme,maquettes,electriques,etiquettes}';
-- Pour l'activer dans les groupes déjà créés (sinon, cochez-la dans « Applications accessibles à ce groupe ») :
-- update public.groupes set applications = array_append(applications, 'etiquettes') where not ('etiquettes' = any(applications));

-- ------------------------------------------------------------------ exercices donnés à un groupe (page « Exercices »)
create table if not exists public.exercices_assignes (
  id uuid primary key default gen_random_uuid(),
  groupe_id uuid not null references public.groupes on delete cascade,
  exercice_id text not null,
  note text,
  cree_le timestamptz not null default now(),
  unique (groupe_id, exercice_id)
);
alter table public.exercices_assignes enable row level security;

drop policy if exists "exercices : lecture" on public.exercices_assignes;
create policy "exercices : lecture" on public.exercices_assignes for select to authenticated
  using (groupe_id = public.mon_groupe() or exists (select 1 from public.groupes g where g.id = groupe_id and g.formateur_id = auth.uid()));

drop policy if exists "exercices : gestion par le formateur" on public.exercices_assignes;
create policy "exercices : gestion par le formateur" on public.exercices_assignes for all to authenticated
  using (public.est_formateur() and exists (select 1 from public.groupes g where g.id = groupe_id and g.formateur_id = auth.uid()))
  with check (public.est_formateur() and exists (select 1 from public.groupes g where g.id = groupe_id and g.formateur_id = auth.uid()));

-- La page « Exercices » est ajoutée par défaut aux nouveaux groupes.
alter table public.groupes alter column applications set default '{knx,logo,zelio,automatisme,maquettes,electriques,etiquettes,exercices}';
-- Pour l'activer dans les groupes déjà créés :
update public.groupes set applications = array_append(applications, 'exercices') where not ('exercices' = any(applications));

-- La page « Alarmes incendie et intrusion » est ajoutée par défaut aux nouveaux groupes.
alter table public.groupes alter column applications set default '{knx,logo,zelio,automatisme,maquettes,electriques,etiquettes,exercices,alarmes}';
-- Pour l'activer dans les groupes déjà créés :
-- update public.groupes set applications = array_append(applications, 'alarmes') where not ('alarmes' = any(applications));

-- ------------------------------------------------------------------ suivi des apprenants (résultats des exercices) et mode évaluation
-- Mode d'un exercice donné : 'entrainement' (corrigé et coups de pouce possibles) ou 'evaluation' (sans aide, avec score à rendre).
alter table public.exercices_assignes add column if not exists mode text not null default 'entrainement' check (mode in ('entrainement', 'evaluation'));

-- Un résultat par apprenant, par exercice et par mode : meilleur score, nombre d'essais, remarque du formateur.
create table if not exists public.resultats (
  id uuid primary key default gen_random_uuid(),
  apprenant_id uuid not null references auth.users on delete cascade,
  exercice_id text not null,
  mode text not null default 'entrainement' check (mode in ('entrainement', 'evaluation')),
  score integer,
  total integer,
  reussi boolean not null default false,
  tentatives integer not null default 1,
  note_formateur text,
  maj timestamptz not null default now(),
  unique (apprenant_id, exercice_id, mode)
);
alter table public.resultats enable row level security;

drop policy if exists "resultats : les miens" on public.resultats;
create policy "resultats : les miens" on public.resultats for all to authenticated
  using (apprenant_id = auth.uid()) with check (apprenant_id = auth.uid());

drop policy if exists "resultats : ceux de mes apprenants (lecture)" on public.resultats;
create policy "resultats : ceux de mes apprenants (lecture)" on public.resultats for select to authenticated
  using (public.est_mon_apprenant(apprenant_id));

drop policy if exists "resultats : remarque du formateur" on public.resultats;
create policy "resultats : remarque du formateur" on public.resultats for all to authenticated
  using (public.est_formateur() and public.est_mon_apprenant(apprenant_id))
  with check (public.est_formateur() and public.est_mon_apprenant(apprenant_id));

-- ------------------------------------------------------------------ grilles d'évaluation pratique (espace formateur uniquement)
-- Une grille = la liste des critères d'un TP (JSON). Une évaluation = la grille remplie pour un apprenant.
-- Aucune règle de lecture pour les apprenants : ils ne voient ni les grilles ni les évaluations.
create table if not exists public.grilles (
  id uuid primary key default gen_random_uuid(),
  formateur_id uuid not null references auth.users on delete cascade,
  titre text not null,
  data jsonb not null,
  cree_le timestamptz not null default now(),
  maj timestamptz not null default now()
);
alter table public.grilles enable row level security;
drop policy if exists "grilles : formateur" on public.grilles;
create policy "grilles : formateur" on public.grilles for all to authenticated
  using (formateur_id = auth.uid() and public.est_formateur())
  with check (formateur_id = auth.uid() and public.est_formateur());

create table if not exists public.grilles_evaluations (
  id uuid primary key default gen_random_uuid(),
  grille_id uuid not null references public.grilles on delete cascade,
  apprenant_id uuid not null references auth.users on delete cascade,
  formateur_id uuid not null references auth.users on delete cascade,
  data jsonb not null default '{}'::jsonb,        -- niveaux cochés, champs, remarque, photos
  total numeric,
  note numeric,
  maj timestamptz not null default now(),
  unique (grille_id, apprenant_id)
);
alter table public.grilles_evaluations enable row level security;
drop policy if exists "grilles_evaluations : formateur" on public.grilles_evaluations;
create policy "grilles_evaluations : formateur" on public.grilles_evaluations for all to authenticated
  using (formateur_id = auth.uid() and public.est_formateur())
  with check (formateur_id = auth.uid() and public.est_formateur() and public.est_mon_apprenant(apprenant_id));

-- ------------------------------------------------------------------ adresses mail pro des apprenants (envoi des grilles d'évaluation)
-- Visible et modifiable uniquement par le formateur de l'apprenant.
create table if not exists public.apprenants_mails (
  apprenant_id uuid primary key references auth.users on delete cascade,
  formateur_id uuid not null references auth.users on delete cascade,
  email text not null,
  maj timestamptz not null default now()
);
alter table public.apprenants_mails enable row level security;
drop policy if exists "apprenants_mails : formateur" on public.apprenants_mails;
create policy "apprenants_mails : formateur" on public.apprenants_mails for all to authenticated
  using (formateur_id = auth.uid() and public.est_formateur())
  with check (formateur_id = auth.uid() and public.est_formateur() and public.est_mon_apprenant(apprenant_id));
