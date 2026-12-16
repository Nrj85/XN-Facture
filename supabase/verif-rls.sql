-- =============================================================================
-- XN-Facture — Contrôle de l'état RLS DÉPLOYÉ (lecture seule)
-- =============================================================================
-- À coller dans Supabase > SQL Editor. N'écrit RIEN : uniquement des SELECT
-- sur les catalogues système (pg_class, pg_policies, pg_proc, pg_views).
-- Objectif : confirmer que la prod correspond aux migrations, et qu'aucune
-- policy ou droit n'a dérivé depuis (modif manuelle en console, régression
-- silencieuse d'un défaut Supabase, etc.).
--
-- BLOC 1 = tableau de verdict (une ligne par contrôle).
-- BLOCS 2+ = requêtes de détail pour creuser toute ligne « A CORRIGER ».
-- Lance le BLOC 1 seul d'abord ; descends dans les détails au besoin.
-- =============================================================================


-- ======================= BLOC 1 — TABLEAU DE VERDICT =========================
with
tables_sans_rls as (
  select count(*) n
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
),
policies_anon as (
  -- Exception voulue : site_testimonials_select_anon laisse anon lire les
  -- témoignages PUBLIÉS pour le site vitrine (migration 0016). Toute AUTRE
  -- policy visant anon/public reste signalée.
  select count(*) n
  from pg_policies
  where schemaname = 'public'
    and (roles::text[] && array['anon','public']::text[])
    and policyname <> 'site_testimonials_select_anon'
),
fn_anon as (
  -- Fonctions SECURITY DEFINER réellement APPELABLES par anon via l'API et qui
  -- ne devraient pas l'être. On écarte :
  --  · les fonctions de déclencheur (trigger/event_trigger) : PostgREST ne les
  --    expose jamais, donc le droit d'exécution de anon est sans effet. Cela
  --    couvre aussi rls_auto_enable(), une fonction de Supabase (pas la nôtre) ;
  --  · deux exceptions VOULUES, appelables par anon avec un secret en argument
  --    et non par une session : set_marketing_preference (jeton de désabonnement,
  --    0012) et pilote_stats (clé du pilote n8n hashée en SHA-256, 0027).
  -- Toute AUTRE fonction SECDEF appelable par anon reste signalée.
  select count(*) n
  from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.prosecdef
    and has_function_privilege('anon', p.oid, 'EXECUTE')
    and p.prorettype not in ('pg_catalog.trigger'::regtype, 'pg_catalog.event_trigger'::regtype)
    and p.proname not in ('set_marketing_preference', 'pilote_stats')
),
fn_sans_searchpath as (
  select count(*) n
  from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.prosecdef
    and (p.proconfig is null
         or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
),
admin_actors_vue as (
  select count(*) n from pg_views where schemaname = 'public' and viewname = 'admin_actors'
),
admin_actors_fn as (
  select count(*) n
  from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.proname = 'admin_actors'
),
platform_admins_ecriture as (
  select count(*) n
  from pg_policies
  where schemaname = 'public' and tablename = 'platform_admins' and cmd <> 'SELECT'
)
select ordre, libelle, valeur, verdict from (
  select 1 ordre, 'Tables publiques sans RLS (doit etre 0)' libelle,
         (select n from tables_sans_rls)::text valeur,
         case when (select n from tables_sans_rls) = 0 then 'OK' else 'A CORRIGER' end verdict
  union all
  select 2, 'Policies ouvertes a anon/public (doit etre 0)',
         (select n from policies_anon)::text,
         case when (select n from policies_anon) = 0 then 'OK' else 'A CORRIGER' end
  union all
  select 3, 'Fonctions SECDEF executables par anon, hors desabonnement (doit etre 0)',
         (select n from fn_anon)::text,
         case when (select n from fn_anon) = 0 then 'OK' else 'A CORRIGER' end
  union all
  select 4, 'Fonctions SECDEF sans search_path fige (doit etre 0)',
         (select n from fn_sans_searchpath)::text,
         case when (select n from fn_sans_searchpath) = 0 then 'OK' else 'A CORRIGER' end
  union all
  select 5, 'admin_actors : vue residuelle (doit etre 0)',
         (select n from admin_actors_vue)::text,
         case when (select n from admin_actors_vue) = 0 then 'OK' else 'A CORRIGER' end
  union all
  select 6, 'admin_actors : fonction presente (doit etre 1)',
         (select n from admin_actors_fn)::text,
         case when (select n from admin_actors_fn) = 1 then 'OK' else 'A CORRIGER' end
  union all
  select 7, 'platform_admins : policies d ecriture (doit etre 0)',
         (select n from platform_admins_ecriture)::text,
         case when (select n from platform_admins_ecriture) = 0 then 'OK' else 'A CORRIGER' end
) t
order by ordre;


-- ======================= BLOC 2 — DÉTAIL : RLS par table =====================
-- Toute ligne rls_active = false est à corriger.
select n.nspname as schema, c.relname as "table", c.relrowsecurity as rls_active
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relrowsecurity, c.relname;


-- =============== BLOC 3 — DÉTAIL : policies et roles visés ===================
-- Attendu : les lignes montrent roles = {authenticated}, à l'exception voulue
-- de site_testimonials_select_anon (lecture publique des témoignages publiés).
-- Toute AUTRE policy portant {anon} ou {public} est à revoir.
select tablename, policyname, cmd, roles::text as roles, qual as using_expr
from pg_policies
where schemaname = 'public'
order by tablename, cmd, policyname;


-- ========= BLOC 4 — DÉTAIL : droit EXECUTE de anon (LE contrôle qui tranche) ==
-- anon_execute doit etre false, SAUF trois cas voulus (true) :
--   · set_marketing_preference (jeton de désabonnement, 0012),
--   · pilote_stats            (clé du pilote n8n, 0027),
--   · rls_auto_enable         (fonction event_trigger de Supabase, non exposée).
-- proacl : une entree commencant par « = » (grantee vide) = PUBLIC.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       coalesce(array_to_string(p.proacl::text[], ' | '), '(defaut: PUBLIC EXECUTE)') as acl
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by anon_execute desc, p.prosecdef desc, p.proname;


-- ============ BLOC 5 — DÉTAIL : search_path des fonctions SECDEF =============
-- proconfig doit contenir un search_path pour chaque fonction security definer.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.proconfig
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
order by p.proname;


-- ============ BLOC 6 — DÉTAIL : pg_net joignable par anon/authenticated ? ====
-- Vide = le schema net n'existe pas, ou pas de fonctions http*. Si des lignes
-- sortent avec anon_execute/auth_execute = true, le SSRF n'est bride que par
-- le fait que PostgREST n'expose pas le schema net (voir note ci-dessous).
select p.proname,
       has_function_privilege('anon', p.oid, 'EXECUTE')          as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'net' and p.proname like 'http%'
order by p.proname;

-- =============================================================================
-- CE QUE CE SCRIPT NE VOIT PAS (à vérifier à la main dans la console Supabase) :
--
--  * Schémas exposés par PostgREST : Settings > API > "Exposed schemas" doit
--    ne contenir que `public` et `graphql_public`. C'est la vraie protection
--    contre l'accès direct a `net`, `auth`, etc. — elle ne se lit pas en SQL.
--  * La clé service_role ne doit PAS être posée en variable d'environnement sur
--    Vercel (elle contourne toute la RLS). Elle ne vit que dans l'Edge Function
--    tara-webhook. À vérifier dans les env vars du projet Vercel.
--  * verify_jwt = false sur l'Edge Function tara-webhook (supabase/config.toml),
--    sinon toutes les notifications Tara tombent en 401 silencieusement.
-- =============================================================================
