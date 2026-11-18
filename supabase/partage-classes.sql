-- ------------------------------------------------------------------ partage d'une classe avec un collègue formateur
-- À coller dans Supabase > SQL Editor > New query, puis « Run » (peut être relancé sans risque).
-- Le propriétaire d'une classe invite un collègue (par son identifiant de compte MEV) : le collègue voit la classe,
-- ses apprentis, les grilles d'évaluation attribuées à cette classe, leurs évaluations, photos et adresses mail,
-- et peut les noter et les modifier (une seule copie, partagée). Seul le propriétaire supprime la classe ou une grille,
-- crée les comptes d'apprentis, et retire le partage.

create table if not exists public.groupes_partage (
  groupe_id uuid not null references public.groupes on delete cascade,
  formateur_id uuid not null references auth.users on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (groupe_id, formateur_id)
);
alter table public.groupes_partage enable row level security;

-- fonctions d'aide (security definer : elles lisent sans repasser par les règles, ce qui évite les boucles)
create or replace function public.groupe_est_a_moi(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groupes where id = g and formateur_id = auth.uid());
$$;

create or replace function public.groupe_partage_avec_moi(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groupes_partage where groupe_id = g and formateur_id = auth.uid());
$$;

-- apprenant d'un groupe à moi OU d'un groupe partagé avec moi (remplace la version précédente)
create or replace function public.est_mon_apprenant(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profils p join public.groupes g on g.id = p.groupe_id
    where p.id = u and (g.formateur_id = auth.uid()
      or exists (select 1 from public.groupes_partage s where s.groupe_id = g.id and s.formateur_id = auth.uid()))
  );
$$;

-- la grille est à moi, ou attribuée à une classe partagée avec moi
create or replace function public.grille_accessible(gid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.grilles g
    where g.id = gid and (g.formateur_id = auth.uid()
      or exists (select 1 from public.groupes_partage s
                 where s.formateur_id = auth.uid()
                   and s.groupe_id::text = coalesce(g.data->>'classe', g.data->'classes'->>0)))
  );
$$;

-- fichier d'une grille (<compte>/grilles/<id de la grille>/…) accessible si la grille l'est
create or replace function public.chemin_grille_accessible(nom text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare p text[] := storage.foldername(nom);
begin
  if p is null or array_length(p, 1) < 3 or p[2] <> 'grilles' or p[3] !~ '^[0-9a-fA-F-]{36}$' then return false; end if;
  return public.grille_accessible(p[3]::uuid);
end $$;

-- règles d'accès
drop policy if exists "groupes_partage : lecture" on public.groupes_partage;
create policy "groupes_partage : lecture" on public.groupes_partage for select to authenticated
  using (formateur_id = auth.uid() or public.groupe_est_a_moi(groupe_id));
drop policy if exists "groupes_partage : retrait" on public.groupes_partage;
create policy "groupes_partage : retrait" on public.groupes_partage for delete to authenticated
  using (formateur_id = auth.uid() or public.groupe_est_a_moi(groupe_id));
-- (l'ajout se fait uniquement par la fonction groupe_inviter ci-dessous)

drop policy if exists "groupes : lecture" on public.groupes;
create policy "groupes : lecture" on public.groupes for select to authenticated
  using (formateur_id = auth.uid() or id = public.mon_groupe() or public.groupe_partage_avec_moi(id));

drop policy if exists "grilles : classe partagée (lecture)" on public.grilles;
create policy "grilles : classe partagée (lecture)" on public.grilles for select to authenticated
  using (public.est_formateur() and public.grille_accessible(id));
drop policy if exists "grilles : classe partagée (modification)" on public.grilles;
create policy "grilles : classe partagée (modification)" on public.grilles for update to authenticated
  using (public.est_formateur() and public.grille_accessible(id))
  with check (public.est_formateur() and public.grille_accessible(id));

drop policy if exists "grilles_evaluations : formateur" on public.grilles_evaluations;
drop policy if exists "grilles_evaluations : formateurs de la classe" on public.grilles_evaluations;
create policy "grilles_evaluations : formateurs de la classe" on public.grilles_evaluations for all to authenticated
  using (public.est_formateur() and public.grille_accessible(grille_id))
  with check (public.est_formateur() and public.grille_accessible(grille_id) and public.est_mon_apprenant(apprenant_id));

drop policy if exists "apprenants_mails : formateur" on public.apprenants_mails;
drop policy if exists "apprenants_mails : formateurs de la classe" on public.apprenants_mails;
create policy "apprenants_mails : formateurs de la classe" on public.apprenants_mails for all to authenticated
  using (public.est_formateur() and public.est_mon_apprenant(apprenant_id))
  with check (public.est_formateur() and public.est_mon_apprenant(apprenant_id));

drop policy if exists "fichiers : grilles partagées" on storage.objects;
create policy "fichiers : grilles partagées" on storage.objects for all to authenticated
  using (bucket_id = 'fichiers' and public.est_formateur() and public.chemin_grille_accessible(name))
  with check (bucket_id = 'fichiers' and public.est_formateur() and public.chemin_grille_accessible(name));

-- invitation / liste / retrait (appelées par le site)
create or replace function public.groupe_inviter(g uuid, ident text) returns text
language plpgsql security definer set search_path = '' as $$
declare cible record;
begin
  if not (public.est_formateur() and public.groupe_est_a_moi(g)) then
    raise exception 'Seul le formateur propriétaire de la classe peut inviter un collègue.';
  end if;
  select id, nom_affiche into cible from public.profils where lower(identifiant) = lower(trim(ident)) and role = 'formateur';
  if not found then raise exception 'Aucun compte formateur avec cet identifiant.'; end if;
  if cible.id = auth.uid() then raise exception 'C''est votre propre compte.'; end if;
  insert into public.groupes_partage (groupe_id, formateur_id) values (g, cible.id) on conflict do nothing;
  return cible.nom_affiche;
end $$;

create or replace function public.groupe_collegues(g uuid)
returns table (formateur_id uuid, identifiant text, nom_affiche text, proprietaire boolean)
language sql stable security definer set search_path = '' as $$
  select gr.formateur_id, p.identifiant, p.nom_affiche, true
    from public.groupes gr join public.profils p on p.id = gr.formateur_id
   where gr.id = g and (public.groupe_est_a_moi(g) or public.groupe_partage_avec_moi(g))
  union all
  select s.formateur_id, p.identifiant, p.nom_affiche, false
    from public.groupes_partage s join public.profils p on p.id = s.formateur_id
   where s.groupe_id = g and (public.groupe_est_a_moi(g) or public.groupe_partage_avec_moi(g));
$$;

create or replace function public.groupe_retirer(g uuid, f uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.groupe_est_a_moi(g) or f = auth.uid()) then
    raise exception 'Seul le propriétaire peut retirer un collègue (ou le collègue lui-même).';
  end if;
  delete from public.groupes_partage where groupe_id = g and formateur_id = f;
end $$;
