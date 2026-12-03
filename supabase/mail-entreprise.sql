-- ------------------------------------------------------------------ adresse mail de l'entreprise (tuteur) de chaque apprenti
-- À coller dans Supabase > SQL Editor > New query, puis « Run » (peut être relancé sans risque).
-- Saisie par le formateur dans la grille d'évaluation (tableau « E-mails des élèves de la classe »).
-- Sert au bouton « Envoyer à l'entreprise » : chaque entreprise reçoit la grille de SON apprenti uniquement.
-- Mêmes règles d'accès que l'adresse de l'apprenti (formateurs de la classe seulement).
alter table public.apprenants_mails add column if not exists email_entreprise text;
-- l'adresse de l'apprenti devient facultative : on peut n'avoir que celle de l'entreprise
alter table public.apprenants_mails alter column email drop not null;
