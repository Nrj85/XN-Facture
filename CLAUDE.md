# XN-Facture — mémoire du projet

Document de référence unique. Il est chargé à chaque session : **le lire avant de toucher au
code**, et le mettre à jour quand une décision structurante est prise. Les sections 1 à 4
décrivent ce qui existe ; les sections 5 à 8 disent pourquoi c'est ainsi ; la section 9 explique
comment travailler ici.

**Interface en français par défaut, anglais disponible** — voir « Langue de l'interface » en
section 2. Le **code** reste commenté en français, et les **documents PDF restent français**
quelle que soit la langue choisie.

---

## 1. Ce que fait l'application

SaaS de facturation pour **entrepreneurs et petites structures d'Afrique centrale**, avec le
Cameroun et la zone CEMAC comme cible primaire. Il répond à une question quotidienne :
*combien on me doit, depuis combien de temps, et à qui dois-je le rappeler ?*

Trois particularités de ce marché ont façonné le produit et ne sont pas négociables :

- **Le FCFA n'a pas de centimes.** Tout montant est un entier de francs.
- **Les mentions légales sont obligatoires** sur une facture (NIU, RCCM) — elles ne sont pas
  décoratives.
- **Le téléphone est l'appareil principal**, souvent sur un réseau lent. Le responsive n'est
  pas une adaptation de second rang, et le budget JS compte.

### État du projet

Phase 3 **appliquée et éprouvée sur la base réelle**. L'application est full-stack : Supabase
(Postgres + RLS + Auth), lectures en Server Components, écritures en Server Actions. Le store
`localStorage` et `lib/mock-data.ts` ont disparu ; la date du jour n'est plus figée, elle vient
de `lib/today.ts` (fuseau `Africa/Douala`).

Projet Supabase : **`tpzmmgcfpnsysaghdqrx`** (région `eu-west-1`, Postgres 17). Les trois
migrations et le seed y sont appliqués. Ce qui a été **réellement vérifié** (et non supposé) :

| Contrôle | Résultat |
|---|---|
| RLS, deux comptes / deux entreprises, 15 tentatives de contournement | Aucune fuite, aucune écriture croisée |
| Suppression d'un client rattaché | Refusée par la base (`23503`), pas seulement par l'interface |
| Facture émise sans numéro | Refusée par la base (`23514`) |
| 8 appels simultanés à `next_document_number` | 8 numéros distincts |
| Deux factures au même numéro | Refusé (`23505`) |
| Conversion d'un devis deux fois | Refusée par l'index unique partiel |
| Écriture puis **rechargement complet** (facture, statut, client, paramètres) | Donnée relue en base |
| Chiffres du tableau de bord | 25 000 166 / 11 211 550 / 13 788 616, tranches d'ancienneté = reste à encaisser |
| Contrôle chiffré de référence, du formulaire au PDF | 2 110 000 · 406 175 · 2 516 175 |

⚠️ **LES COMPTES DE DÉMONSTRATION N'EXISTENT PLUS — supprimés le 17 sept. 2026.**
`atelier@example.com` (Atelier Nkolo), `concurrent@example.com` et `verif@example.com` ont été
effacés avec leurs entreprises et toutes leurs données, avant l'ouverture au public. Il ne
reste que des comptes réels.

**Conséquence pratique, à connaître avant d'écrire un test :** les chiffres du tableau de bord
cités plus haut (25 000 166 / 11 211 550 / 13 788 616) venaient d'Atelier Nkolo. **Ils ne sont
plus reproductibles en l'état** — `supabase/seed.sql` recrée le jeu de démonstration, mais il
faut le rejouer, et lui rattacher un compte.

⚠️ **Supprimer le compte d'authentification NE SUFFIT PAS.** `company_members.user_id` est en
`on delete cascade`, mais `companies` ne l'est pas : l'entreprise survit, sans aucun membre,
invisible sous RLS et pourtant bien présente. Descendre dans l'ordre des dépendances —
factures, devis, clients, puis l'entreprise, puis le compte. `invoices.client_id` étant en
`on delete restrict`, supprimer l'entreprise d'un bloc peut faire échouer la cascade.

⚠️ **PostgREST renvoie 204 même quand rien n'a été supprimé.** Exiger
`Prefer: return=representation` et compter les lignes rendues, sinon on croit avoir effacé ce
qui est toujours là.

⚠️ **Les entreprises orphelines ont été supprimées elles aussi** (17 sept. 2026) — quatre
résidus de scripts de test dont le compte avait été effacé sans l'entreprise. **État vérifié
après ménage : 4 entreprises, 4 appartenances, 4 comptes, aucune orpheline.**

Phases restantes : **5** envoi par email, lien public, avoirs, relances · **6** page d'accueil
publique · **7** tests de bout en bout, sécurité, déploiement Vercel.

### Ce qui reste à régler côté Supabase

- ~~Aucun SMTP propre~~ — **réglé le 4 sept. 2026 : Resend est branché**, voir « Envoi des
  emails » en section 2. `mailer_autoconfirm` reste à `false`, ce qui est le bon réglage
  maintenant que les emails partent réellement.
- ~~Aucun domaine vérifié chez Resend~~ — **RÉGLÉ le 17 sept. 2026.** `xn-facture.com` est
  `verified`, l'expéditeur est `no-reply@xn-facture.com`, et **`mailer_autoconfirm` est
  repassé à `false`** : les adresses sont de nouveau réellement vérifiées à l'inscription.
  Le contournement du 8 sept. est levé. Détail en « Envoi des emails », section 2.

  Le paragraphe qui suit est conservé **pour mémoire** : il décrit la panne guérie, et le
  symptôme à reconnaître si un jour l'expédition retombe.

  > L'expéditeur d'essai `onboarding@resend.dev` ne délivre qu'à l'adresse propriétaire du
  > compte Resend. Tant que `mailer_autoconfirm` valait `false` **sans domaine vérifié**,
  > Supabase créait le compte, échouait à envoyer l'email de confirmation, et renvoyait un
  > **500** : l'inscription était **impossible pour tout le monde**, avec à l'écran « La
  > demande n'a pas abouti. Vérifiez vos informations » — un message qui accusait la saisie
  > de l'utilisateur. Erreur exacte, en appelant `/auth/v1/signup` en direct :
  >
  > ```
  > 500  unexpected_failure  Error sending confirmation email
  > ```
  >
  > Contournement alors employé : `mailer_autoconfirm = true`. **Ne plus y revenir sans
  > nécessité** — il désactive la vérification des adresses pour tout le monde.

  `translateAuthError` garde son cas dédié : si l'envoi échoue de nouveau, l'utilisateur lit
  une phrase française qui désigne le serveur, et non sa saisie.
- **Supabase refuse les domaines sans enregistrement MX** (`@example.com`, `@xnfacture.cm`) avec
  `email_address_invalid`. Ce n'est pas un défaut de l'application ; inutile de le rediagnostiquer.

### Dettes assumées

- **Logo en `logo_data_url`** : une data URL de ~50 ko relue à chaque lecture d'entreprise.
  Supabase Storage serait meilleur, mais touche l'uploader, l'aperçu et le PDF.
- **Les captures d'écran de la section 9 ne sont pas automatisées** : elles passent par une
  session déjà ouverte, pilotée en CDP.
- **« Partiellement payée » est promis mais jamais affiché.** `StoredStatus` connaît
  `partially_paid`, mais `DisplayStatus` ne le porte pas : `deriveStatus` le replie sur
  `sent` (ou `overdue`). Une facture soldée à moitié garde donc le badge « Envoyée », alors
  que `record-payment-dialog.tsx:79` annonce à l'utilisateur « La facture passera à
  « Partiellement payée » ». Constaté en conditions réelles : base à `partially_paid`,
  montants justes à l'écran (encaissé −1 000 000, reste dû 1 516 175), badge « Envoyée ».
  Le repli est défendable — ce qui compte est le reste dû, et un cinquième badge chargerait
  la liste — mais **la promesse et l'affichage doivent s'accorder**. À trancher : ajouter le
  statut d'affichage, ou corriger le texte du dialogue. Décision utilisateur, non tranchée.

---

## 2. Fonctionnalités implémentées

### Page d'accueil publique — `/`

Point d'entrée du site depuis le 5 sept. 2026. La racine redirigeait vers `/dashboard` ;
elle porte désormais la landing, et `'/'` a rejoint les `PUBLIC_PATHS` du middleware.

⚠️ **Ajouter `'/'` à cette liste n'ouvre que la racine.** `isPublic` teste `pathname === path`
puis `startsWith(path + '/')` — soit `'//'`, qui ne correspond à aucun chemin réel. Vérifié :
`/dashboard`, `/factures`, `/devis`, `/clients`, `/parametres`, `/paiements` redirigent
toujours vers `/connexion?suite=`.

**La page est STATIQUE**, **1,86 ko de JS** — seuls l'en-tête et le retour en haut sont des
composants clients. C'est délibéré : la première page que voit un prospect sur un réseau lent
ne doit rien attendre.

⚠️ **Ce chiffre bouge, et chaque mouvement est pesé.** 1,42 ko à l'origine · **1,81 ko** le
19 sept. 2026, le bouton de retour en haut ayant coûté **410 octets** · **1,86 ko** le
7 oct. 2026, la liste « à venir » de la grille tarifaire ayant coûté **50 octets**. Toute
addition future se pèse de la même façon — `npm run build` donne la taille route par route,
et **c'est le seul juge**. Un composant client de plus sur cette page n'est pas gratuit.

⚠️ **Les relevés DATÉS plus bas (26 et 28 sept.) citent encore 1,81 ko : c'est volontaire.**
Un relevé dit ce qui a été mesuré CE JOUR-LÀ ; le réécrire en ferait un faux témoignage.
Seules les trois phrases qui décrivent l'état courant ont été mises à jour.

**Elle n'utilise pas Tailwind mais des modules CSS.** C'est le seul endroit du projet dans ce
cas, et c'était une demande explicite. La landing a des compositions longues, des dégradés et
des animations d'ambiance que des attributs `class` rendraient illisibles. Les jetons sont
**recopiés** de `tailwind.config.ts` dans `app/(marketing)/marketing.css` — un module CSS ne
peut pas lire le thème Tailwind. **Toute modification d'une couleur doit donc être répercutée
aux deux endroits.** C'est le coût de la séparation, et il est borné à cette liste de jetons.

- Composants dans `components/marketing/`, chacun avec son `.module.css`.
- `Section`, `InfoCardGrid` et `CtaButton` sont les trois briques réutilisées partout :
  les sections « défis », « fonctionnalités » et « étapes » sont la **même** grille, et tous
  les boutons de la page sont le **même** composant.
- **Palette de l'application, pas celle de la maquette fournie.** La maquette proposait un
  fond bleuté `#f6faff` ; une landing froide suivie d'une app crème se lit comme deux
  produits. Structure et sections de la maquette : conservées telles quelles.
- **Polices déjà auto-hébergées** (Archivo + Inter). Charger Plus Jakarta Sans depuis Google
  aurait cassé la règle du build hermétique de la section 3.
- **Icônes lucide et non Material Symbols** : cela évite une police externe sur un réseau lent.
- Les chiffres de la maquette d'aperçu sont ceux du **contrôle chiffré de référence**
  (2 110 000 · 406 175 · 2 516 175). Inventer des montants aurait affiché une TVA fausse sur
  la page qui vend justement le calcul de la TVA.
- ⚠️ **LES TROIS TÉMOIGNAGES GABARIT SONT PUBLIÉS EN LIGNE — état constaté le
  7 oct. 2026, et MAINTENU par décision explicite de l'utilisateur.** Ils ont quitté le dur
  (`testimonials.tsx`) le 1er oct. pour venir de la base, et ils y ont été **publiés le
  1er oct. à 08h26**, à trois secondes d'intervalle. Ce ne sont pas de vrais clients : les
  citations sont les miennes, et les trois sont signées **« Prénom Nom »**.

  **Mesuré sur le HTML réellement servi par la production**, et non supposé :

  ```
  GET https://www.xn-facture.com/   ->  6 occurrences de « Prénom Nom »
                                        lien « Témoignages » présent dans l'en-tête
  base : 3 lignes, published = true, updated_at = 2026-10-01T08:26
  ```

  ⚠️ **Ce paragraphe affirmait le contraire** (« non publiés », « plus rien d'inventé n'est
  en ligne ») : c'était vrai à l'écriture, et faux depuis le 1er oct. **Mon ménage de test
  annonçait « 0 publié » — il portait sur le témoignage AJOUTÉ par le test, pas sur les
  trois d'origine.** C'est le même défaut que l'assertion qui ne peut pas échouer du §9 :
  un contrôle qui ne regarde pas la bonne ligne laisse écrire « vérifié ».

  ⚠️ **NE PAS LES DÉPUBLIER DE SA PROPRE INITIATIVE.** La question a été posée le
  7 oct. 2026 avec le retrait en recommandation, et l'utilisateur a choisi de les laisser
  en ligne. C'est sa page et son arbitrage commercial. Les textes restent disponibles comme
  gabarit le jour où de vraies citations les remplaceront.

#### La grille tarifaire dit ce qui EXISTE — 7 oct. 2026

⚠️ **TROIS ARGUMENTS DE VENTE ÉTAIENT SERVIS EN PRODUCTION SANS AUCUNE IMPLÉMENTATION**, et
un quatrième passait pour exclusif alors qu'il est ouvert à tous. Trouvé en voulant appliquer
`maxMembers`, puis mesuré sur le HTML réellement servi par `www.xn-facture.com` :

| Carte | Argument | État réel |
|---|---|---|
| **Pro** 5 000/mois *(mise en avant)* | « Relances par email » | **N'existe pas** — phase 5. Les seules relances du projet sont NOS avis d'échéance d'abonnement (0011), qui partent à nos abonnés ; rien ne relance les clients de l'utilisateur |
| **Entreprise** 15 000/mois | « Jusqu'à 5 utilisateurs » | **N'existe pas** — `company_members` n'a aucune politique d'écriture |
| **Entreprise** 15 000/mois | « Export comptable » | ~~N'existe pas~~ — **LIVRÉ le 21 oct. 2026** : `lib/accounting-export.ts` + `/api/comptabilite/export`. La ligne est passée dans `features`, et elle est réelle |
| **Entreprise** 15 000/mois | « Tableau de bord et encours par ancienneté » | Existe, mais ouvert à **toutes** les formules, Découverte comprise |

⚠️ **C'EST LE CONTRÔLE MORT DU §6.1 PORTÉ AU NIVEAU COMMERCIAL** — la pire variante, puisqu'on
en demande le prix. Et les CGU ne disent rien de l'abonnement, donc l'écart n'avait aucun
filet contractuel.

⚠️ ~~**PRO ET ENTREPRISE SONT FONCTIONNELLEMENT IDENTIQUES AUJOURD'HUI.**~~ — **PLUS VRAI
DEPUIS LE 21 oct. 2026.** L'export comptable est réservé à Entreprise, et c'est la **seule**
chose qui les sépare. Le paragraphe d'époque est conservé ci-dessous : il décrit l'état qui a
motivé le travail, et il reste exact sur le plafond de factures.

⚠️ **PRO ET ENTREPRISE ÉTAIENT FONCTIONNELLEMENT IDENTIQUES.**
`enforce_invoice_quota()` (0007) ne distingue que `discovery` du reste : `if v_plan <>
'discovery' then return`. **Rien, dans tout le dépôt, ne sépare les deux formules payantes.**
Il ne reste donc à Entreprise qu'une seule ligne réelle et exclusive — « Support prioritaire »
— et elle ne tient pas au code, c'est une promesse humaine. À savoir avant d'en défendre
l'écart de prix.

⚠️ **`upcoming` EST UN CHAMP SÉPARÉ DE `features`, ET NON UN DRAPEAU DEDANS.** C'est le point
de conception : **un rendu qui ignore `upcoming` n'affiche QUE ce qui existe**, donc le défaut
est honnête et un nouvel écran ne peut pas promettre par accident. C'est exactement pourquoi
`plan-limit.tsx` — la fenêtre qui sert à convaincre quelqu'un qui vient d'être refusé — n'a
eu **aucune modification** : on ne persuade pas avec du vide. Les deux écrans qui le rendent
sont ceux où l'on DÉCIDE d'acheter : la grille publique et `/abonnement`.

⚠️ **LA DISTINCTION NE REPOSE PAS SUR LA COULEUR** (§6.2, règle 5) : coche contre **horloge**,
et le mot **« à venir »**. Les deux survivent au noir et blanc et au daltonisme.

⚠️ **PIÈGE DE CONTRASTE MESURÉ, ET ÉVITÉ DE JUSTESSE.** Le tableau du §6.2 donne `ink-3` à
4,58:1 — **sur `paper`**. Mesuré sur les fonds réels :

```
ink-3 / surface      4,85:1   OK     -> la grille publique (carte blanche)
ink-3 / sand         4,24:1   REFUSE
ink-3 / brand-soft   4,30:1   REFUSE -> la carte « formule courante » de /abonnement
ink-2 / sand         6,50:1   OK     -> le badge « à venir »
ink-2 / brand-soft   6,59:1   OK     -> le texte sur /abonnement
```

**D'où une asymétrie VOULUE** : `pricing.module.css` emploie `ink-3`, `plan-chooser.tsx`
emploie `ink-2`. **Harmoniser les deux vers `ink-3` produirait une infraction silencieuse.**
Le contrôle qui tranche porte sa propre contre-épreuve : le script retrouve d'abord le 4,58:1
documenté avant de livrer le moindre autre chiffre — une formule fausse donnerait sinon des
chiffres faux avec aplomb (`scratchpad/contrastes.mjs`).

**Coût mesuré : la landing passe de 1,81 à 1,86 ko et reste `○ /`.** 50 octets pour cesser de
vendre trois fonctions absentes.

**Vérifié à l’écran, aux deux largeurs, et de bout en bout sur `/abonnement` (15 contrôles)** :

```
grille publique   « Relances par email » a DISPARU du HTML servi
                  3 entrees « a venir », 3 badges, 2 listes
                  les 2 formules payantes annoncent leur cumul
                  1440 px et 500 px : aucun debordement
/abonnement       compte jetable -> connexion -> entreprise -> ecran reel
                  3 mentions « a venir », les 3 bonnes entrees
                  aucun debordement a 1440 ni a 500 px
menage            8 entreprises, 8 comptes, 0 orpheline, 0 journal orphelin,
                  un seul administrateur — le vrai
```

⚠️ **DEUX PIÈGES DE TEST PAYÉS ICI, DONT L'ASSERTION QUI NE PEUT PAS ÉCHOUER — ENCORE.**

1. **Attendre « autre chose que `/connexion` » ne suffit pas.** La connexion renvoie d'abord
   vers `?suite=`, donc `/dashboard`, et c'est `requireSession()` qui rebondit ensuite vers
   `/bienvenue` faute d'entreprise. Ma boucle sortait sur l'étape intermédiaire, la suite du
   script travaillait sur la mauvaise page. **Attendre la DESTINATION, nommée.**
2. **Conséquence directe : deux assertions sont passées au vert sur une page sans grille** —
   dont « l'ancien libellé a disparu », qui est évidemment vraie sur une page qui n'affiche
   aucun tarif. C'est le §9 repayé le jour même où je le citais. **Le correctif est
   d'affirmer d'abord `location.pathname`**, et de lever si ce n'est pas la bonne page : une
   mesure ne vaut rien tant que la page mesurée n’est pas prouvée.

#### Témoignages modifiables sans développeur — migration 0016 (1er oct. 2026)

Demande de l'utilisateur : *« je veux avoir la possibilité de modifier les éléments sur le
front par moi-même, par exemple les témoignages, sans toutefois toujours passer par ici »*.
Les textes vivaient en dur dans `components/marketing/testimonials.tsx` : seul un développeur
pouvait les changer. Ils viennent maintenant de `site_testimonials` et s'éditent depuis
**`/admin/temoignages`**.

⚠️ **LA LANDING RESTE STATIQUE À 1,86 ko, et c'est le point technique central.** Lire en base
aurait dû la rendre dynamique — ce qui aurait coûté le rendu serveur par visiteur sur la
première page que voit un prospect, décision documentée plus haut. Ce n'est pas arrivé, parce
que **ce n'est pas l'attente de données qui force le rendu à la requête, c'est `cookies()`**.
La lecture publique passe donc par `createIsolatedClient()`, qui ne touche aucun cookie, et
Next continue de prérendre la page.

**Le contrôle qui tranche est la sortie de `npm run build` : `○ /` et 1,86 ko** — pas `ƒ /`.
C'est la ligne à regarder après toute modification de `app/(marketing)/page.tsx` ou de sa
coquille.

⚠️ **CHAQUE ÉCRITURE DOIT APPELER `revalidatePath('/', 'layout')`.** Sans lui, un
enregistrement réussi **n'apparaîtrait jamais** en ligne : la page est servie depuis le cache,
et l'éditeur conclurait que la fonction ne marche pas. Le `'layout'` n'est pas décoratif — la
coquille `(marketing)/layout.tsx` lit le même contenu pour décider d'afficher le lien
« Témoignages » de l'en-tête, et un `revalidatePath('/')` seul laisserait l'en-tête en
désaccord avec la page.

⚠️ **AUCUN TÉMOIGNAGE PUBLIÉ ⇒ LA SECTION ENTIÈRE DISPARAÎT**, titre compris, **et le lien de
l'en-tête avec elle**. Deux raisons : une grille vide sous « Ce qu'en disent les premiers
utilisateurs » afficherait en toutes lettres qu'aucun client ne dit rien ; et un lien d'ancre
vers un `#temoignages` inexistant est le contrôle mort du §6.1, sur la page la plus vue du
site. Le drapeau est calculé dans la coquille (composant serveur) et passé à `SiteHeader`, qui
est un composant **client** : lui faire sonder le DOM ferait clignoter le lien.

⚠️ **`lib/testimonials.ts` NE DOIT RIEN IMPORTER DU SERVEUR — piège payé au build.**
L'éditeur est un composant client et a besoin du type et des initiales ; tant que les requêtes
vivaient dans ce fichier, les importer tirait `next/headers` dans le bundle client :

```
You're importing a component that needs "next/headers".
Import trace: lib/supabase/server.ts → lib/testimonials.ts
              → components/admin/testimonials-editor.tsx
```

D'où la séparation **`lib/testimonials.ts`** (type + `initials()`, pur) et
**`lib/db/testimonials.ts`** (les lectures). **C'est exactement la séparation
`lib/i18n/dictionaries.ts` / `index.ts`, et pour la même raison.** Ne pas la défaire.

⚠️ **LES INITIALES SONT DÉRIVÉES DU NOM, plus un champ à saisir.** Un champ `initials` distinct
pouvait rester à « KM » sous un nom qu'on venait de changer — et c'est un champ de moins à
remplir sur un téléphone.

⚠️ **LES LONGUEURS SONT CONTRAINTES PAR LA BASE** (`check` sur les trois textes, 0016), pas
seulement par le formulaire. La grille est réglée au pixel : un texte de 2 000 caractères ne la
rend pas « moins jolie », il la casse. Le formulaire compte les caractères à la saisie, mais un
`PATCH` REST direct ne passe pas par lui — et son auteur est précisément quelqu'un qui a le
droit d'écrire. ⚠️ **Les bornes de `lib/actions/testimonials.ts` recopient celles de la
migration : si l'une bouge, l'autre doit bouger**, sinon le formulaire accepte ce que la base
refuse.

⚠️ **« Publier » EST SÉPARÉ DE « Enregistrer ».** C'est le seul geste qui change ce que voit le
public, et le plus fréquent. Les fondre obligerait à renvoyer les trois textes pour basculer un
booléen, donc à risquer d'écraser une saisie en cours.

##### Ce que cela rouvre, et ce que cela ne rouvre pas

⚠️ **L'ESPACE D'ADMINISTRATION N'EST PLUS STRICTEMENT EN LECTURE SEULE — décision §8 rouverte
le 1er oct. 2026, à la demande de l'utilisateur, et POUR CETTE SEULE TABLE.** Aucune politique
d'écriture n'a été ajoutée ailleurs : `platform_admins`, `subscriptions`,
`subscription_orders`, `subscription_reminders` et `activity_log` restent sans aucune écriture
possible depuis l'interface. **Ne pas prendre 0016 comme précédent** : la question à se poser
reste « que peut faire quelqu'un qui obtient ce droit ? ». Ici, changer un texte d'accroche sur
une page publique. Pour une facture, une formule ou un journal, la réponse est tout autre.

**Vérifié de bout en bout, 15 contrôles, avec un administrateur jetable** :

```
depart            aucune section sur la landing · lien d en-tete absent
client ordinaire  ecarte de /admin/temoignages
administrateur    l editeur s ouvre · les 3 brouillons sont la · l ecran
                  annonce qu aucun n est publie
ajout             enregistre NON publie · absent de la landing
publication       la base dit publie · LA SECTION REVIENT · le texte saisi est
                  REELLEMENT sur la landing · le lien d en-tete revient
retrait           disparait de nouveau, section comprise
menage            3 temoignages, 7 entreprises, 7 comptes,
                  un seul administrateur — le vrai

⚠️ **LA LIGNE « 0 publie » A ETE RETIREE DE CE RELEVE : elle etait FAUSSE.**
Constate le 7 oct. 2026 — les trois temoignages d origine etaient publies depuis
le 1er oct. a 08h26 et le sont toujours. Mon controle ne regardait que le
temoignage ajoute par le test, pas l etat de la table. **Un decompte de menage
doit porter sur TOUTES les lignes, pas sur celles que le test a creees.**
```

⚠️ **TROIS PIÈGES DE TEST PAYÉS ICI, DONT DEUX DÉJÀ CONSIGNÉS PLUS BAS.**

1. **`innerText` rend le texte TRANSFORMÉ par CSS** — deux fois dans le même script. Le titre
   (`.type-display`) et le badge d'état (`uppercase`) s'y lisent en capitales : `/Témoignages/`
   et `/Brouillon/` ne matchaient jamais, et le test annonçait « 0 brouillon » sur un écran qui
   en affichait trois. **Comparer sans tenir compte de la casse**, ou viser un libellé de
   bouton, que le CSS ne transforme pas.
2. **`[...document.querySelectorAll('input')]` INCLUT UN CHAMP CACHÉ** que Next pose pour les
   Server Actions. Remplir « le premier et le deuxième champ » mettait donc le rôle au mauvais
   endroit, et le serveur refusait « Précisez l'activité et la ville » sur un formulaire que je
   croyais rempli. **Cibler par le `placeholder`**, qu'on écrit soi-même.
3. **Un `node -e` dans un `bash -c` en guillemets doubles exécute les backticks** — déjà
   consigné en section 9, repayé ici en voulant corriger un motif qui en contenait.

**Apparition au défilement** (`marketing/reveal.tsx`). La maquette d'aperçu se construit
morceau par morceau quand elle entre dans l'écran : barre du navigateur, formulaire de gauche,
puis document de droite — l'ordre raconte le geste réel, on saisit à gauche et le document se
compose à droite.

- **Un seul `IntersectionObserver` par groupe.** Les enfants marqués `data-reveal` s'échelonnent
  ensuite par `transition-delay: calc(var(--reveal-index) * 70ms)`. Un observateur par élément
  n'aurait rien apporté.
- **L'observation s'arrête au premier passage** : rejouer l'animation à chaque aller-retour de
  molette donnerait une page qui clignote — c'est le défaut le plus courant du procédé.
- ⚠️ **Le contenu est masqué par CSS avant l'exécution du script**, pour éviter le clignotement
  « visible → caché → révélé ». Un échec du script laisserait donc la maquette invisible : deux
  filets couvrent ce risque, `@media (scripting: none)` et le repli du composant quand
  `IntersectionObserver` n'existe pas.
- ⚠️ **§6.6 proscrit l'apparition au défilement — pour l'APPLICATION.** Cette mécanique est
  réservée à la landing, et ne doit pas franchir la frontière.

**Animations.** La landing s'autorise plus de mouvement que l'application — ce n'est pas un
écran où l'on manipule de l'argent. Le plafond de 240 ms de la section 6.6 reste tenu pour
tout ce qui **répond à une action** ; seules les animations d'ambiance (flottement, halo,
lueur) sont longues, et toutes sont coupées par `prefers-reduced-motion`.

⚠️ **Piège CSS rencontré :** `.base:active` et `.primary:hover` ont la même spécificité (une
classe + une pseudo-classe) — c'est l'ordre du fichier qui départage. Placée avant le survol,
la règle d'enfoncement était écrasée et le bouton ne redescendait jamais. Constaté en forçant
`:active` par CDP `CSS.forcePseudoState`, pas supposé.

#### Retour en haut — `marketing/back-to-top.tsx` (19 sept. 2026)

La landing fait plusieurs écrans, et les trois pages légales sont de longs textes : arrivé en
bas, rien ne ramenait au début. L'en-tête est collant mais ne sert qu'à naviguer.

⚠️ **Posé dans la COQUILLE `(marketing)/layout.tsx`**, donc présent sur la landing **et** sur
les trois pages légales. Le besoin y est identique, et un seul exemplaire évite quatre copies
qui auraient divergé.

⚠️ **Le seuil est UNE HAUTEUR D'ÉCRAN**, pas un nombre de pixels.
`window.scrollY > window.innerHeight` se règle tout seul du téléphone au grand moniteur, là où
un seuil fixe serait juste sur l'un et faux sur l'autre. **Vérifié : caché à un écran moins
50 px, visible au-delà.**

⚠️ **`visibility: hidden`, et non `opacity: 0` seule.** L'opacité laisse l'élément dans l'ordre
de tabulation : on tabulerait sur un bouton invisible. `visibility` l'en sort, et elle est
retardée à la fin de la transition pour que la disparition reste visible — d'où le
`transition: … visibility 0s linear 200ms`, remis à `0s` sur l'état visible. `tabIndex` et
`aria-hidden` suivent l'état.

⚠️ **LE CLIC DÉPLACE LE FOCUS, pas seulement la page.** Sans cela il resterait sur un bouton
devenu invisible : au clavier on repartirait du bas, et un lecteur d'écran continuerait
d'annoncer le pied de page. Il est posé sur l'ancre `#haut` — un `div` de hauteur nulle en
`tabIndex={-1}`, au tout début de la coquille. **Vérifié : `document.activeElement.id` vaut
bien `haut` après le clic.**

⚠️ **Défilement instantané sous `prefers-reduced-motion`**, et plus aucun déplacement ni mise
à l'échelle. Un défilement animé sur toute la hauteur d'une page est précisément ce que ce
réglage vise. **Vérifié en forçant le média par CDP `Emulation.setEmulatedMedia`.**

⚠️ **La marge suit `--gutter`** — 16 px sur téléphone, 24 px puis 32 px plus haut : le bouton
respire comme le reste de la page au lieu de porter une valeur en dur. `env(safe-area-inset-*)`
par-dessus, sinon il se pose sur la barre de gestes des iPhone.

44 × 44 px — au-dessus du plancher de 36 px du §6.5, et la cible tactile confortable au pouce,
là où il sert le plus.

**Vérifié à l'écran (16 contrôles)** : absent de la vue et hors tabulation en haut · apparaît
passé le seuil, `tabIndex` à 0 · toujours là au pied de page · le clic remonte à 0 et emmène le
focus · le bouton s'efface ensuite de lui-même · mouvement réduit : aucun déplacement, remontée
en moins de 250 ms · présent et visible sur les trois pages légales · sur 500 px : visible,
44 × 44, marge de 16 px.

### Tableau de bord — `/dashboard`
Quatre cartes de statistiques (Factures émises · Montant facturé · Montant encaissé · Reste à
encaisser), un panneau d'**ancienneté de créance** en barre empilée à quatre tranches
(à échoir, 1–30 j, 31–60 j, +60 j), et les dernières factures.
*Contrôle croisé permanent : la somme des quatre tranches doit égaler le reste à encaisser.*

**Filtres : période et recherche** (`dashboard-filters.tsx`). Période par préréglages —
depuis le début, ce mois-ci, le mois dernier, 3 derniers mois, cette année — plus une plage
personnalisée à deux `DatePicker`. Recherche par nom de client ou numéro.

- **Les deux filtrent l'écran entier**, cartes et panneau d'ancienneté compris, pas seulement
  la liste du bas. Filtrer la liste seule afficherait deux vérités contradictoires sur la même
  page. Une ligne sous les filtres dit ce que couvrent les chiffres, sans quoi des totaux
  partiels se lisent comme ceux de l'entreprise entière. Le contrôle croisé continue de
  tenir : tout est calculé sur le même sous-ensemble.
- **La période porte sur la date d'ÉMISSION**, pas l'échéance : c'est elle qui rattache une
  facture à un exercice.
- **Les bornes couvrent la période entière**, pas « jusqu'à aujourd'hui » : une facture datée
  du 30 septembre doit apparaître dans « Ce mois-ci » dès le 5.
- **L'état vit dans le composant, pas dans l'URL.** Le porter en `?periode=` imposerait
  `useSearchParams`, donc un `<Suspense>` : le tableau de bord ne serait plus rendu qu'après
  hydratation — cf. `/connexion`, dont le HTML statique est vide pour cette raison. Sur réseau
  lent, le coût dépasse le bénéfice d'un lien partageable.
- **Le filtrage se fait sur les données déjà chargées.** La page reçoit déjà toutes les
  factures ; une requête par frappe coûterait bien plus que le tri local.
- `lib/period.ts` porte l'arithmétique des bornes (`Date.UTC`, comme `lib/format.ts`).
  Éprouvée sur 19 cas : bascule d'année, février bissextile, 31 mars → février.
- `matchesQuery` (`lib/invoices.ts`) est l'**unique** prédicat de recherche, partagé avec
  `/factures` pour que les deux ne puissent pas diverger.

**Menu d'actions ⋯ par ligne** (`invoice-row-actions.tsx`) : ouvrir, télécharger le PDF,
transitions de statut, supprimer.

- Le panneau passe par `ui/action-menu.tsx`, **rendu en portail**. `Popover` aurait été rogné
  par le `overflow-x-auto` du tableau — c'est la raison d'être de la règle « rien ne flotte »
  de la section 7.3, que ce portail lève proprement.
- **Les transitions ne sont pas réécrites** : elles viennent de `invoice-status-actions.ts`,
  la même table que la page de détail. Deux copies auraient fini par diverger sur des
  opérations qui attribuent un numéro ou soldent un encaissement.
- Confirmation de suppression et saisie d'encaissement vivent dans la liste, en **un seul
  exemplaire** : une modale par ligne en monterait sept.

### Factures — `/factures`
- **Liste** : filtres par statut avec compteurs, recherche par client ou numéro, bascule en
  cartes sous `md`, états vides distincts (aucune facture / aucun résultat).
- **Actions rapides** par ligne : action contextuelle (marquer un brouillon comme envoyé,
  encaisser), modifier, télécharger le PDF, supprimer avec confirmation.
- **Création / modification** (`/nouvelle`, `/[id]/modifier`) : client, dates, lignes
  dynamiques, TVA automatique, et **aperçu du document en temps réel** calculé par le même
  moteur que l'enregistrement.
- **Détail** (`/[id]`) : lignes, totaux, encaissements, aperçu, menu de statut, PDF, édition,
  suppression.
- **Statuts** : brouillon → envoyée → partiellement payée → payée, plus annulée.
  « En retard » est **dérivé**, jamais stocké.
- **Encaissements partiels** : le montant se saisit, le statut en découle.
- **Numérotation** `FAC-AAAA-NNNN`, attribuée **à l'émission** — un brouillon ne consomme pas de
  numéro, ce qui évite les trous dans la séquence.

#### XN-Facture N'ENVOIE PAS vos documents, et l'écran le dit — 16 oct. 2026

⚠️ **REMONTÉ PAR L'UTILISATEUR, ET IL AVAIT RAISON** : *« lorsque j'édite une facture et que
j'ai déjà enregistré le client avec son mail, quand je clique sur envoyé la facture n'arrive
pas dans la boîte mail du client »*.

**Rien n'était cassé. L'envoi par email N'EXISTE PAS** — c'est la phase 5. Mesuré avant de
répondre, et non récité depuis ce document :

```
grep resend|sendEmail|nodemailer|smtp  sur lib/ app/ components/
  -> AUCUN envoi applicatif. Que des commentaires, les pages legales,
     et des mailto: vers NOTRE propre adresse de contact.
sendInvoiceAction  1. attribue le numero FAC-AAAA-NNNN
                   2. status = sent        <- c est TOUT
```

⚠️ **LE DÉFAUT N'ÉTAIT PAS L'ABSENCE, C'ÉTAIT L'ÉTIQUETTE — et c'est le §6.1 sous sa pire
forme.** Pas un contrôle qui ne fait rien : il attribue un numéro, ce qui est réel et
irréversible. Mais **un contrôle dont le NOM affirme une action qu'il ne fait pas.** Le bouton
disait « Envoyer », portait un avion en papier, affichait « Envoi… », et la facture passait à
« Envoyée » — sur un document dont le client a une adresse enregistrée. **Personne ne peut en
conclure autre chose.** Et la conséquence est sérieuse : on croit son client servi, et on
attend un paiement pour un document qu'il n'a jamais reçu.

C'est le défaut de la grille tarifaire du 7 oct. (« Relances par email » vendu sans
implémentation), **mais à l'intérieur du produit**.

##### Ce qui a été renommé, et pourquoi pas tout

| Où | Avant | Après |
|---|---|---|
| Détail facture / devis | « Envoyer » · « Envoi… » · icône avion | « Marquer comme envoyée » · « Enregistrement… » · icône document-coche |
| Action rapide de la liste | « Envoyer la facture de X » | « Marquer comme envoyée la facture de X » |
| Formulaire de création | « Envoyer la facture » | « **Émettre** la facture » |
| Fenêtre de confirmation | « Facture créée et **envoyée** » | « Facture **émise** » |
| Maquette de la landing | « Envoyer » | « Émettre » |
| Partout | « attribué à l'envoi » | « attribué à l'émission » |

⚠️ **LES DEUX MENUS DE STATUT DISAIENT DÉJÀ JUSTE** — « Marquer comme envoyée » /
« Marquer comme envoyé », avec le bon libellé d'aide. **Le bon mot était donc déjà choisi**, et
seuls les contrôles les PLUS VISIBLES mentaient. Le renommage les aligne sur eux, il n'invente
rien.

⚠️ **« Envoyer le lien » DU MOT DE PASSE OUBLIÉ N'EST PAS TOUCHÉ : celui-là est VRAI.** Il
envoie réellement un email. **Vérifier avant de renommer en masse** — un grep sur « Envoyer »
rend aussi les contrôles honnêtes.

⚠️ **LE STATUT « Envoyée » RESTE, ET CE N'EST PAS UNE INCOHÉRENCE.** Ce n'est pas une
affirmation du logiciel : c'est une **déclaration de l'utilisateur** — « je l'ai envoyée ».
D'où « MARQUER comme envoyée ». Renommer l'état aurait touché le badge, les filtres, les
statistiques et l'i18n, pour supprimer un mot qui, à cette place, est juste.

⚠️ **LES DEVIS ONT ÉTÉ TRAITÉS AUSSI, et il le fallait.** Le problème a été signalé sur une
facture, mais les devis portaient le mot à l'identique : **corriger la moitié d'un défaut
laisse l'autre moitié tromper**, et rend le produit incohérent.

##### La bande qui dit le vrai chemin

Renommer ne suffisait pas : **rien à l'écran ne disait comment transmettre réellement le
document.** Une bande apparaît donc sur le détail, et **son texte dépend de l'état** :

```
brouillon  « Marquer comme envoyee » attribue le numero definitif et fige la
           facture. CELA N ENVOIE AUCUN EMAIL : telechargez ensuite le PDF
           pour le transmettre a votre client, par email ou par WhatsApp.
emise      XN-FACTURE N ENVOIE PAS VOS FACTURES A VOS CLIENTS. Ce statut dit
           que VOUS l avez envoyee. Si ce n est pas encore fait, telechargez
           le PDF et transmettez-le-lui.
```

⚠️ **DEUX MOMENTS, DEUX TEXTES, ET AUCUN AUTRE.** Sur un brouillon, l'explication arrive
**avant** le clic — là où elle empêche la fausse croyance. Sur un document émis, elle reste
visible **tant que le paiement se fait attendre**, c'est-à-dire précisément quand on se demande
pourquoi le client ne règle pas. Elle **disparaît** une fois payé ou annulé : la question ne se
pose plus, et une note permanente deviendrait du bruit.

⚠️ **LA FENÊTRE DE CONFIRMATION ÉTAIT DÉJÀ À MOITIÉ HONNÊTE** — son corps disait « Téléchargez
le PDF pour le transmettre à votre client ». C'est son **titre** qui mentait. **Quand un titre
et un corps se contredisent, c'est le titre qu'on retient** : il est plus gros et lu en premier.

**Vérifié à l'écran, les deux états, 1440 et 500 px** — page d'aperçu temporaire montée hors du
groupe `(app)`, supprimée aussitôt :

```
brouillon  bouton « Marquer comme envoyee » · icone document-coche
           la bande annonce le numero ET dit qu aucun email ne part
           l apercu dit « Numero attribue a l emission »
emise      plus aucun bouton de transition · badge « Envoyee »
           la bande dit que XN-Facture n envoie rien, et que le statut
           est une DECLARATION
500 px     la rangee passe sur deux lignes, aucun debordement,
           aucune troncature
landing    inchangee : ○ / a 1,86 ko
```

⚠️ **TROIS PIÈGES PAYÉS POUR OBTENIR CETTE CAPTURE.**

1. **UN `200` QUI NE PROUVAIT RIEN.** Ma page d'aperçu n'était pas dans `PUBLIC_PATHS` : le
   middleware renvoyait un **307** vers `/connexion`, et `Invoke-WebRequest` suit les
   redirections par défaut. J'ai lu « 200 » et capturé… l'écran de connexion. **Affirmer le
   code réel avec `-MaximumRedirection 0`** — c'est exactement le piège que mes propres notes
   venaient de consigner pour `fetch`.
2. **Pas besoin de toucher au middleware :** `isPublic` teste `startsWith(path + '/')`, donc
   une page posée sous `/conditions/…` est publique **sans aucune modification à annuler**.
3. **`.next/types` A GARDÉ LA PAGE SUPPRIMÉE** et `tsc` a échoué sur trois fichiers générés
   visant un fichier qui n'existait plus. Ce n'est pas le code : c'est le piège du `.next`
   périmé du §9. **Rebâtir d'abord.**

##### ⚠️ CE QUI N'A PAS PU ÊTRE VÉRIFIÉ, ET POURQUOI

Le 16 oct. 2026, le jeton de gestion Supabase répondait `401 Invalid access token`.
Conséquence : **aucun parcours contre la base réelle n'a pu être joué**, ni en local ni en
production. Le contrôle visuel est passé par une page d'aperçu à props synthétiques — ce qui
prouve le **rendu des deux états**, et non le parcours réel.

⚠️ **LE JETON A ÉTÉ RENOUVELÉ LE 20 oct. 2026, ET LE MÉNAGE EST FAIT** — le compte jetable
`557e1d38-f23e-4013-a87d-0a05916ec139` (`envoi.zbo1d6@gmail.com`) est supprimé, contre-épreuves
comprises : 0 reste sous cet identifiant, 0 compte d'essai restant, 9 comptes · 9 entreprises ·
9 appartenances · 0 orpheline · 0 journal orphelin · un seul administrateur, le vrai.

⚠️ **MAIS LE PARCOURS RÉEL DE CE RENOMMAGE N'A TOUJOURS PAS ÉTÉ JOUÉ.** Ne pas écrire
« vérifié de bout en bout » pour le changement de libellé tant qu'un compte réel n'a pas suivi
le chemin complet jusqu'au PDF.

###### Renouveler ce jeton — pièges mesurés le 20 oct. 2026

⚠️ **LE PRESET « Read-only » ÉCRASE SILENCIEUSEMENT LE RÉGLAGE QUI COMPTE.** L'écran de
création propose des presets ; choisir `Read-only` configure une trentaine de permissions d'un
coup **et repose `Database` sur `Read`** — exactement l'état qui fait échouer tout DDL en
`25006`. Il faut donc, APRÈS le preset, rouvrir la section `Database` et remettre la ligne
`Database` sur **`Read-write`** ; le libellé du preset rebascule alors sur `Custom`, et c'est
le signe que la correction a pris.

⚠️ **`Migrations` RESTE SUR `None`, ET CE N'EST PAS UN OUBLI** — ce projet n'a aucun registre
de migrations, elles sont appliquées en SQL direct par `POST /database/query`, qui relève de la
permission `Database`. De même, **`Application services` reste entièrement sur `None`** :
Storage et Realtime ne sont utilisés nulle part (mesuré par `grep` sur `lib/`, `app/`,
`components/` : zéro occurrence), et **`Auth` est laissé fermé délibérément** — l'endpoint
`GET /config/auth` rend les réglages SMTP, or le mot de passe SMTP de ce projet EST la clé
d'API Resend. On n'accorde pas un droit dont on ignore ce qu'il expose.

⚠️ **LA SONDE QUI TRANCHE EST UN VRAI DDL — ET NE PAS SONDER `GET /v1/projects/<ref>`.**
C'est la correction du 21 oct. 2026, et elle porte sur **ma propre consigne de la veille** :
j'avais prescrit cet endpoint comme « sans ambiguïté », **après avoir recommandé de mettre
tout sauf `Database` sur `None`**. Or ces deux conseils se contredisent — la métadonnée de
projet relève de la permission `project_admin_read`, qu'on vient précisément de retirer.
Mesuré sur le jeton du 21 oct., parfaitement fonctionnel :

```
GET /v1/projects/<ref>   403  Missing required permission(s): project_admin_read
GET /v1/projects         403  Missing required permission(s): projects_read
select 1                 201  [{"ok":1}]
create table + drop      201  ACCEPTE          <- la base repond tres bien
```

⚠️ **401 ET 403 NE DISENT PAS LA MÊME CHOSE, et la contre-épreuve le prouve** — c'est la
distinction à retenir, parce qu'elle évite de déclarer révoqué un jeton qui va bien :

```
jeton VOLONTAIREMENT faux  401  « JWT could not be decoded »   -> invalide ou expire
jeton correct, droit absent 403  « Missing required permission(s): … »
                                 -> VALIDE, et le corps NOMME ce qui manque
```

**Le seul contrôle qui mord reste donc un `create table` suivi d'un `drop table`**, avec sa
contre-épreuve de ménage. Un jeton en LECTURE y répondrait `25006`.

⚠️ **ET LA NOTE DU 5 oct. SUR `GET /v1/projects` TOMBE AVEC.** Elle annonçait qu'un 401 sur la
liste du compte pouvait signaler une portée projet. **Le 20 oct. cet appel a rendu 200, le
21 oct. un 403** : il ne dit donc rien sur la portée, seulement sur les permissions accordées.
Ne rien en conclure.

⚠️ **CE JETON EXPIRE.** Celui du 20 oct. est à 7 jours. Une expiration et une révocation
donnent **le même `401`**, indiscernables de l'extérieur : avant de conclure à une révocation,
vérifier la date d'expiration dans le tableau de bord.

### Devis — `/devis`
Même squelette que les factures, avec trois différences de fond : une **date de validité** au
lieu d'une échéance, une séquence de numérotation **distincte** (`DEV-AAAA-NNNN`), et aucune
coordonnée de règlement sur le document — rien n'est encore dû.
- Statuts : brouillon → envoyé → accepté / refusé, plus les dérivés **expiré** et **facturé**.
- **Conversion en facture** en un clic, une seule fois.
- Trois statistiques en tête : en attente de réponse, devis remportés, **taux de
  transformation** (affiché `—` tant qu'aucun devis n'a été tranché).

### Clients — `/clients`
Liste avec recherche, ajout et modification en modale (nom, contact, email, téléphone, adresse,
ville). **La suppression est refusée** si le client porte des factures ou des devis, avec le
décompte exact : supprimer en cascade détruirait de la comptabilité.

### Préférences personnelles — nom et langue

Carte séparée du formulaire d'entreprise, dans **Paramètres** (`settings/personal-form.tsx`).
Elle porte les deux réglages qui appartiennent à la personne au clavier et non à la société :
son nom affiché, et la langue de son interface. Les mêler aux réglages d'entreprise aurait
laissé croire qu'on renomme ses collègues ou qu'on change leur langue.

#### Nom du titulaire du compte

**Il n'y avait aucun moyen de le changer, jusqu'au 9 sept. 2026.** `full_name` était écrit une
seule fois, à l'inscription (`lib/actions/auth.ts`), puis relu à chaque session pour alimenter
la barre latérale et le « Bonjour … » du tableau de bord. Une faute de frappe à l'inscription
était donc définitive. `updateUser` n'existait qu'une fois dans tout le projet, pour le mot de
passe. Corrigé par `lib/actions/account.ts` → `updateDisplayNameAction`.

⚠️ **Ne pas confondre avec le nom de l'ENTREPRISE.** Ce sont deux champs distincts, dans deux
cartes distinctes : le nom commercial et la raison sociale vivent dans `companies` et signent
les factures ; celui-ci vit dans `user_metadata` et ne quitte jamais l'écran. Deux associés
d'une même société ont deux noms — les confondre aurait fait renommer l'un en renommant
l'autre. **Le nom d'entreprise était et reste modifiable** : vérifié dans le navigateur et
contre la base, ce n'était pas là que se trouvait le défaut.

⚠️ **`Session` porte DEUX champs de nom, et il faut le bon.** `displayName` retombe sur
l'email quand aucun nom n'est enregistré — juste pour AFFICHER, faux pour ÉDITER : le
formulaire aurait préchargé une adresse email dans « Votre nom », et le premier enregistrement
l'aurait gravée comme nom. `fullName` est le nom réellement enregistré, **vide s'il ne l'est
pas**. C'est lui que reçoit le formulaire, et lui qui décide si le bouton est actif.

⚠️ **Le nom a un bouton, la langue n'en a pas — c'est voulu.** La langue s'applique au choix :
une seule valeur, réversible d'un clic, dont le résultat est immédiatement visible. Un nom se
tape lettre par lettre : l'enregistrer à chaque frappe écrirait une fois par caractère et
afficherait « Jea » dans la barre latérale.

⚠️ **`user_metadata` est modifiable par son propriétaire, par construction.** Sans conséquence
ici : chacun ne change que son propre nom d'affichage, et ce champ ne sert à aucune décision
d'autorisation. **Ne jamais y ranger quoi que ce soit qui accorde un droit.**

**Vérifié de bout en bout**, et non supposé : saisie → confirmation à l'écran en ~3 s →
**rechargement complet** de `/parametres`, champ relu depuis la base → reconnexion en session
neuve, barre latérale « Josue Rengou », avatar « JR », salutation « Bonjour Josue » (elle
affichait auparavant `verif@example....`) → nom vide refusé, et la salutation reste intacte
après la tentative → bascule en anglais, « Your name » / « Save ».

#### Sécurité et connexion — `settings/security-form.tsx` (15 sept. 2026)

Carte **distincte** des préférences personnelles : le nom et la langue sont du confort, ceci
touche à l'accès au compte. Les mêler aurait mis un champ de mot de passe à côté d'un
sélecteur de langue.

Ni l'adresse ni le mot de passe n'étaient modifiables : l'adresse était figée à l'inscription,
et le mot de passe ne se changeait qu'en se **déconnectant** pour passer par « mot de passe
oublié » — pour une opération qu'on veut faire depuis son compte.

⚠️ **L'ANCIEN mot de passe est exigé par NOUS, pas par Supabase.**
`security_update_password_require_reauthentication` vaut `false` sur ce projet : **vérifié en
conditions réelles, un `PUT /auth/v1/user` avec le seul jeton passe en 200**. Quelqu'un qui
trouve un navigateur déverrouillé prend donc le compte et en verrouille le titulaire dehors.
`updatePasswordAction` revalide en tentant une connexion avec l'ancien mot de passe — seule
façon de le contrôler, Supabase ne stockant qu'une empreinte. Un échec de cette tentative ne
touche pas la session en cours.

⚠️ **Le message de refus dit « Mot de passe actuel incorrect », jamais celui de Supabase.**
Le sien serait « Invalid login credentials », qui laisse croire que l'email est en cause.

⚠️ **LE CHANGEMENT D'ADRESSE ÉCHOUE POUR TOUT LE MONDE, aujourd'hui.** Erreur exacte, relevée
le 15 sept. 2026 :

```
500  unexpected_failure  "Error sending email change email"
```

**Même cause que l'échec d'inscription** : aucun domaine n'est vérifié chez Resend, et
l'expéditeur d'essai ne délivre qu'au propriétaire du compte. Ce n'est PAS un défaut de
`updateEmailAction` : le jour où un domaine est vérifié, elle fonctionne sans changer une
ligne. `translateAuthError` porte un cas dédié — placé **avant** le cas générique d'envoi, qui
parlerait sinon de création de compte à quelqu'un qui change d'adresse.

`mailer_secure_email_change_enabled` vaut `true` : Supabase écrit à l'ANCIENNE **et** à la
NOUVELLE adresse, les deux liens doivent être suivis. C'est ce qui rend inutile de demander le
mot de passe ici — un intrus sur une session ouverte n'a pas l'ancienne boîte.

⚠️ **`translateAuthError` a quitté `lib/actions/auth.ts` pour `lib/auth-errors.ts`.** Un module
`'use server'` ne peut exporter que des fonctions **asynchrones** ; celle-ci est synchrone et
deux modules d'actions en ont besoin.

**Vérifié de bout en bout** : saisies divergentes refusées avant tout appel · mauvais mot de
passe actuel refusé, **et l'ancien fonctionne toujours** · nouveau trop court refusé ·
changement légitime → connexion au nouveau, ancien refusé, **les trois champs vidés** ·
changement d'adresse → message français expliquant que c'est le serveur, adresse inchangée en
base.

##### Afficher / masquer le mot de passe — `ui/password-input.tsx` (23 sept. 2026)

Demandé par l'utilisateur : rien ne permettait de relire ce qu'on tapait, et
changer son mot de passe revenait à saisir **deux fois à l'aveugle** une chaîne
qu'on ne verrait jamais. Sur téléphone, où la frappe est la moins sûre, c'est
précisément là que la relecture compte.

⚠️ **UN SEUL composant pour les SEPT champs du projet** — connexion,
inscription, nouveau mot de passe ×2, carte Sécurité ×3. **Il ne reste plus un
seul `type="password"` en dur dans le dépôt**, et c'est le contrôle à rejouer
après tout ajout : `grep -rn 'type="password"' components/ app/` doit ne rien
rendre.

⚠️ **PIÈGE DU CLAVIER MOBILE, le plus sérieux de ce composant.** Passer le champ
de `password` à `text` fait perdre les garanties implicites du type : Android et
iOS appliquent alors **majuscule automatique, correction et suggestions**.
Quelqu'un qui révèle son mot de passe puis continue de taper obtiendrait un
« M » là où il a frappé « m », **sans rien voir d'anormal**. D'où
`autoCapitalize="off"`, `autoCorrect="off"` et `spellCheck={false}` en dur —
**ne pas les retirer.**

⚠️ **`type="button"` est obligatoire.** Un `<button>` sans type vaut `submit`
dans un formulaire : cliquer sur l'œil aurait soumis la connexion. Vérifié sur
les sept champs — le clic ne déclenche aucune soumission.

⚠️ **Le libellé décrit CE QUE LE CLIC VA FAIRE et change avec l'état.** Figé, il
ferait annoncer « afficher » par un lecteur d'écran sur un mot de passe déjà
affiché. Il est traduit sur `/parametres` (`passwordReveal` / `passwordHide`) et
en français en dur sur les écrans d'authentification, qui ne sont pas encore
traduits.

⚠️ **Chaque champ a SON état, et rien ne se réinitialise tout seul.** Révéler
« nouveau mot de passe » n'affiche ni l'actuel ni la confirmation — vérifié. Une
bascule qui se refermerait à la perte du focus ou au vidage du champ
surprendrait plus qu'elle ne protégerait.

`pr-11` sur le champ : sans ce retrait, la fin d'un long mot de passe passe sous
le bouton — exactement ce que la bascule est censée éviter. 36 × 36 px, le
plancher tactile du §6.5, tenu à l'intérieur d'un champ de 40 px.

**Vérifié à l'écran, les sept champs (24 contrôles)** : masqué au chargement
partout · le clic révèle la saisie réelle · le libellé passe à « Masquer » puis
revient · **aucune soumission déclenchée** · 36 × 36 partout · `padding-right`
44 px · majuscules/correction/orthographe coupées · `autoComplete` préservé et
distinct (`current-password` vs `new-password`) · **le bouton reste DANS le
champ même dans la colonne étroite de la grille à deux colonnes** · états
indépendants · sur 500 px : aucun débordement.

##### Double authentification — troisième carte de l'écran (28 sept. 2026)

`settings/mfa-form.tsx`, un code TOTP à six chiffres en plus du mot de passe. **La garde qui
l'applique vit dans `getSession()`**, pas dans cette carte : sans elle, Supabase laisserait le
mot de passe seul ouvrir le compte malgré le facteur activé. Conception, pièges et les
19 contrôles : **section 3, « Revue de sécurité applicative »**.

⚠️ **Carte à part, et non fondue dans « Sécurité et connexion ».** Les deux cartes précédentes
**remplacent** un identifiant ; celle-ci en **ajoute** un. Réunies, elles auraient formé un
formulaire à cinq champs où l'on ne distingue plus les deux gestes.

⚠️ **Piège de test :** `/parametres` porte **deux** champs `input[type=email]` — celui des
coordonnées de l'ENTREPRISE et celui de la carte Sécurité. Un `querySelector('input[type=email]')`
attrape le premier, laisse le second vide, et le bouton reste désactivé : le test conclut à un
bug là où l'application a raison. Cibler par le formulaire conteneur.

#### Langue de l'interface

Sélecteur dans la même carte que le nom. Français par défaut, anglais disponible.

- **Préférence PERSONNELLE, pas réglage d'entreprise.** Deux associés partagent la même
  société sans forcément lire la même langue : le choix vit dans un cookie (`xn-langue`), pas
  dans la table `companies`. Aucune migration, rien à synchroniser.
- **Les documents ne suivent PAS.** Factures et devis restent en français : ce sont des pièces
  comptables camerounaises portant des mentions (NIU, RCCM) sans équivalent traduit. Décision
  prise avec l'utilisateur — ne pas la rouvrir sans lui demander. Le sélecteur le dit à
  l'écran, pour éviter la question « pourquoi ma facture est-elle encore en français ? ».
- **Les routes restent françaises** (`/factures`, `/devis`). Les traduire casserait tous les
  liens déjà partagés.

**Architecture.** `lib/i18n/` : `fr.ts` est la référence, `en.ts` est typé `typeof fr` — une
clé manquante fait échouer `tsc`. `dictionaries.ts` est utilisable des deux côtés,
`index.ts` porte les fonctions serveur, `context.tsx` le `useT()` des composants clients.

⚠️ **Trois pièges déjà payés :**
- **Pas de `as const` sur `fr.ts`.** Il fige chaque chaîne en type littéral, et `'Dashboard'`
  n'est alors pas assignable au type `'Tableau de bord'`. Sans lui, la vérification porte sur
  la forme — c'est ce qu'on veut.
- **`context.tsx` ne doit importer que `dictionaries.ts`.** Passer par `index.ts` tire
  `next/headers` dans le bundle client : « You're importing a component that needs
  next/headers », et l'erreur désigne l'importateur, pas le fautif.
- **`lang` est posé sur la coquille applicative, pas sur `<html>`.** La racine est partagée
  avec la landing, qui est STATIQUE : y lire le cookie rendrait toute la page dynamique.

**Ce qui est traduit** : navigation, fil d'Ariane, statuts, tableau de bord entier (cartes,
encours, tranches, filtres, liste, menu ⋯), libellés d'échéance, paramètres.
**Ce qui ne l'est pas encore** : `/factures`, `/devis`, `/clients`, les pages de détail, les
écrans d'authentification, les dialogues, et les messages d'erreur des Server Actions.

### Paramètres — `/parametres`
Quatre sections — Identité (dont téléversement du logo, redimensionné à 256 px avant stockage),
Coordonnées, Facturation (devise, taux de TVA, délai de règlement, préfixe, mention par
défaut), Encaissement (banque, compte, MTN MoMo, Orange Money). Suivi des modifications non
enregistrées, validation, réinitialisation. Tout se répercute immédiatement sur les nouveaux
documents ; **les documents existants gardent leur propre taux de TVA**.

Ces quatre sections décrivent l'ENTREPRISE et sont partagées par l'équipe. La carte
« Préférences personnelles » qui les suit n'appartient qu'à la personne au clavier — voir
plus haut.

#### Papier à en-tête — migration 0017 (5 oct. 2026), RÉPARÉ le 6 oct. 2026

⚠️ **LA FONCTION NE MARCHAIT PAS, ET JE L'AVAIS DÉCLARÉE VÉRIFIÉE.** Remonté par
l'utilisateur : *« je veux que le papier en-tête soit inséré tel qu'il a été édité par
l'entreprise et téléversé tel quel, pas seulement laisser un espace en haut et en bas »*.
Il avait raison sur toute la ligne, et la preuve était dans sa propre base : il avait
téléversé son papier le 5 oct. à 11h08, en mode `image`, et **le PDF ne l'imprimait pas**.

**La cause, en une ligne :** `buildInvoicePayload` était appelé avec **trois** arguments au
lieu de quatre. L'import de `getLetterhead` était bien en tête des deux routes PDF ; l'appel
n'avait jamais été écrit. Les routes réservaient donc le blanc et ne dessinaient rien.

⚠️ **UN IMPORT INUTILISÉ NE FAIT ÉCHOUER NI `tsc` NI `lint` ICI**, et le quatrième paramètre
de `buildInvoicePayload` est **facultatif** : rien, dans la chaîne de vérification habituelle,
ne pouvait attraper cet oubli.

⚠️ **CE QUI A VRAIMENT ÉCHOUÉ, C'EST MON CONTRÔLE — et c'est la leçon à retenir.**
L'assertion était `buf.includes('/Image')`. Cette chaîne existe dans un PDF produit par
`@react-pdf` **même quand aucune image n'est dessinée** : elle passait donc au vert sur des
documents sans en-tête. **Une assertion qui ne peut pas échouer ne prouve rien, et elle est
pire que pas d'assertion — elle donne le droit d'écrire « vérifié ».** Le contrôle qui tranche
mesure le placement dans le flux (`cm … Do`) et exige la page entière, **avec sa
contre-épreuve** : en mode pré-imprimé, aucune image pleine page ne doit exister.
`scratchpad/mesure-pdf.mjs`.

⚠️ **DEUXIÈME DÉFAUT, CELUI QUI EXPLIQUE LA PERCEPTION : l'aperçu ne montrait jamais
l'en-tête.** Il affichait un cadre en pointillé annonçant que « de l'espace est réservé » —
donc même si le PDF avait fonctionné, l'écran aurait continué de décrire une fonction qui ne
sait que ménager une marge. **L'aperçu affiche désormais les deux bandes RÉELLES**, haute et
basse, à l'échelle exacte : la carte fait la largeur d'une page, donc une bande de `topMm` se
rend par un cadre au rapport `210 / topMm` où l'image, posée pleine largeur au rapport A4, est
rognée. Étirer l'image sur la carte l'aurait déformée — la carte n'a pas les proportions d'une
A4, sa hauteur suit son contenu.

⚠️ **L'image est passée par les SIX pages qui portent un aperçu, jamais par `CompanyProvider`.**
`letterheadIfUsed()` (`lib/db/letterhead.ts`) est le point **unique** de la condition « on ne
lit que si le mode est `image` » — elle sert aux deux routes PDF et aux six pages, et la
recopier huit fois garantirait qu'une d'elles lise pour rien.

⚠️ **TROISIÈME DÉFAUT : le téléversement ne normalisait pas au format A4.** Le PDF dessine
l'en-tête sur la page entière ; une image aux proportions d'origine était donc **étirée**. Elle
est désormais inscrite dans une toile A4 (`contain`, centrée, sur blanc) : ce qui est stocké
EST au format de la page. *Mesuré sur le fichier réel de l'utilisateur : 1240 × 1752 px, soit
0,1 % d'écart avec l'A4 — aucune déformation visible, rien à re-téléverser.*

⚠️ **LA CARTE DE RÉGLAGE MONTRE L'EN-TÊTE, et c'est un revirement assumé.** Elle ne lisait que
la PRÉSENCE (`head: true` + décompte) pour s'épargner des kilo-octets, et affichait « En-tête
enregistré » — on téléversait donc son papier sans jamais le revoir. La règle « on ne lit que
ce qui sert » n'est pas abandonnée, elle est **appliquée** : sur cet écran, l'image EST ce qui
sert. La vignette repère en plus les deux zones réservées, sinon on ne peut pas savoir si les
45 mm tombent sous le logo ou en plein dessin.

⚠️ **« J'ai mon en-tête en fichier » est passé AVANT « J'imprime sur mon papier ».** C'est
l'option que cherchait l'utilisateur, et la seule qui tienne quand la facture part par email ou
WhatsApp — le cas courant ici.

⚠️ **CE RELEVÉ EST LOCAL, et il l'est resté trois jours.** La fonction n'a été regardée **en
production** que le 9 oct. 2026 — voir « Le papier à en-tête est RÉSERVÉ AUX FORMULES
PAYANTES », où le PDF servi par `www.xn-facture.com` porte bien l'en-tête sur 595,28 × 841,89
points. **Une réparation vérifiée en local seulement n'est pas une réparation vérifiée** : les
deux pannes de PDF de ce projet (5 et 26 sept.) étaient invisibles en développement.

**Vérifié après correction, local, PDF mesurés et écrans regardés (19 + 8 contrôles)** :

```
PDF, vraie route   en-tete dessine sur 595,28 x 841,89 pt — la PAGE ENTIERE
contre-epreuve     pre-imprime : AUCUNE image pleine page
carte de reglage   vignette 218 x 309 px · les 2 zones reservees reperees
apercu de facture  la bande d en-tete ET le pied sont affiches, plus aucun pointille
```

#### Papier à en-tête — conception (5 oct. 2026)

**Migration 0017 APPLIQUÉE et éprouvée contre la base réelle le 5 oct. 2026.**

⚠️ **PIÈGE DE JETON PAYÉ CE JOUR-LÀ — « Read » N'EST PAS « Read-write ».** Les jetons Supabase
sont désormais à **portée fine**, et un jeton accordé en lecture sur les 42 capacités laisse
passer les `select` et la **génération des types**, mais fait répondre à tout DDL :

```
400  25006: cannot execute ALTER TABLE in a read-only transaction
```

⚠️ **Le paramètre `read_only: false` dans le corps de la requête NE CHANGE RIEN** — essayé :
c'est la portée du jeton qui impose la transaction en lecture seule, pas un drapeau d'appel.
Il faut **Database → Read-write** à la création ; le reste peut rester en lecture.
⚠️ Et avec un jeton **à portée projet**, `GET /v1/projects` (liste du compte) peut répondre
401 **alors que le jeton est valide** : sonder `GET /v1/projects/<ref>`, sinon on croit le
jeton révoqué.

⚠️ **CE PROJET N'A AUCUN REGISTRE DE MIGRATIONS** — `supabase_migrations.schema_migrations`
n'existe pas : **les vingt migrations du dossier sont appliquées, toutes en SQL direct**
(mesuré le 9 oct. 2026 sur `information_schema`). Ne pas créer ce registre à l'occasion d'une
migration : il n'inscrirait que celle-là et laisserait croire que les dix-neuf autres n'ont
jamais été jouées.

⚠️ **CE DÉCOMPTE A ÉTÉ FAUX DEUX FOIS, ET LA SECONDE EST DE MA MAIN.** Il annonçait
« dix-sept » le 5 oct., puis « dix-neuf, dont 0017 non appliquée » le 8 oct. — **j'ai recopié
l'avertissement du §4 au lieu de mesurer.** 0017 EST appliquée : `company_letterheads` existe
et les quatre colonnes `letterhead_*` sont bien sur `companies`. **Un décompte de migrations se
lit dans le catalogue, jamais dans ce document.**

Retour client : *« beaucoup d'entreprises ont leur propre papier à en-tête »*. Deux situations
réelles, un seul mécanisme : **le document s'efface pour ne pas imprimer par-dessus ce que le
papier porte déjà** — logo, bloc « Émetteur », ligne légale.

| Mode | Ce qui se passe |
|---|---|
| `none` | Rien ne change. **Défaut**, donc aucune entreprise existante n'est touchée |
| `preprinted` | Papier physique : on réserve le blanc, on ne dessine rien |
| `image` | L'en-tête téléversé est dessiné sur **chaque** page (`fixed`) |

⚠️ **`preprinted` COMPTE AUTANT QUE `image`, et c'est le piège de conception.** On serait tenté
de ne traiter que le cas où une image existe — or celui qui imprime sur son papier physique n'en
téléverse aucune, et c'est **lui** qui a le plus besoin que le document s'efface : sinon le logo
généré s'imprime par-dessus le logo déjà sur la feuille.

⚠️ **L'IMAGE NE VIT PAS SUR `companies`.** `getSession()` y fait un `select('*')` **à chaque
chargement de page**, et le résultat traverse `CompanyProvider`. Une image de page entière y
serait transportée à chaque visite de chaque membre, pour ne servir qu'au PDF. Les RÉGLAGES
(mode, deux marges, un booléen) restent sur `companies` — l'aperçu et le PDF doivent les
connaître partout ; l'IMAGE vit dans `company_letterheads`, lue par `lib/db/letterhead.ts`
seulement. **Ne jamais la faire remonter dans `Company`** : le coût ne se verrait ni au build,
ni aux types, seulement sur la bande passante des utilisateurs.

⚠️ **ON NE LIT L'IMAGE QUE SI ELLE SERT.** Les routes PDF n'interrogent
`company_letterheads` que si `letterheadMode === 'image'` — le mode est déjà en main, et un
aller-retour vers Dublin pour un `null` à chaque PDF serait gratuit. L'écran de réglage, lui,
ne lit que la **présence** (`head: true` + décompte), jamais les octets.

⚠️ **LES MARGES SONT EN MILLIMÈTRES.** On mesure son papier à la règle ; personne ne connaît la
hauteur de son en-tête en points PostScript. **La conversion (× 72 ÷ 25,4) vit à UN seul
endroit**, `invoice-document.tsx`. Bornes en base : 0–120 mm en haut, 0–80 en bas — une A4 fait
297 mm, et 150 mm réservés ne laisseraient pas la place d'un tableau de lignes.

⚠️ **LA LIGNE LÉGALE RESTE PAR DÉFAUT (`letterhead_keep_legal`), et ce n'est pas un choix
esthétique.** Une facture camerounaise doit porter le NIU et le RCCM ; rien ne garantit que le
papier de l'entreprise les porte. L'écran **avertit en rouge** quand on la retire : « votre
papier DOIT alors porter votre NIU et votre RCCM ». C'est la seule chose qui sépare un réglage
de forme d'une facture non conforme.

⚠️ **LA PAGINATION SURVIT TOUJOURS**, même sans ligne légale. Elle n'est pas une mention
légale : c'est ce qui rend un document de trois feuilles manipulable.

⚠️ **MÊME LISTE BLANCHE QUE LE LOGO POUR L'IMAGE — c'est le SSRF du 26 sept. 2026.** Elle finit
dans `<Image src={…} />` de `@react-pdf`, qui va chercher une URL distante **depuis le
serveur**. `image/svg+xml` est exclu : un SVG est un document, il porte du script. Le filtre
existe **trois fois** — contrainte `check` en base, zod dans l'action, et relecture dans
`getLetterhead()` — parce qu'ils protègent trois choses différentes : écrire, soumettre,
imprimer.

⚠️ **`fromCompany` EXCLUT LES QUATRE COLONNES, et ce n'est pas un oubli.** Elles y étaient
d'abord, et `tsc` était content : `companySchema` ne les porte pas, elles arrivaient donc
`undefined`, et **seul le fait que `JSON.stringify` abandonne `undefined`** empêchait
l'enregistrement des paramètres d'entreprise d'écraser le réglage d'en-tête. Une protection par
accident n'est pas une protection. Elles sont désormais dans le `Omit` de la signature, donc le
formulaire d'entreprise ne nomme plus ces colonnes du tout — ce qui lui permet aussi de
continuer à fonctionner sur une base où 0017 n'est pas appliquée.

⚠️ **CE QUI CASSE, ET CE QUI NE CASSE PAS, SANS LA MIGRATION.** Vérifié en relisant chaque
accès : `getSession()` fait `select('*')`, donc les colonnes absentes retombent sur les valeurs
par défaut du mappeur · le décompte sur `company_letterheads` revient en erreur, `count` est
`null`, l'écran lit « aucun en-tête » · les routes PDF n'interrogent la table que si le mode
vaut `image`, ce qui est impossible sans la migration. **Seule la carte de réglage est un
contrôle mort** (§6.1) : elle s'affiche et son enregistrement échoue avec un message français.
C'est la raison pour laquelle ce travail **n'est pas poussé** tant que 0017 n'est pas appliquée.

⚠️ **LA CARTE EST POSÉE AVEC LES RÉGLAGES D'ENTREPRISE, pas après les préférences
personnelles.** Elle décrit l'entreprise et s'applique aux documents de toute l'équipe. Elle
était d'abord placée entre « Préférences personnelles » et « Sécurité », ce qui **coupait les
cartes personnelles en deux** — et le commentaire de `page.tsx` annonçait déjà le bon
placement pendant que le code en faisait un autre. **Constaté en capture, pas à la relecture** :
l'écran doit se lire « ce qui est partagé, puis ce qui est à moi », sans retour en arrière.

⚠️ **Les libellés sont en LANGAGE COURANT, pas dans le vocabulaire interne** — « J'imprime sur
mon papier », « J'ai mon en-tête en fichier ». `preprinted` et `image` ne sortent jamais à
l'écran. Piège de test payé : mon assertion cherchait « pré-imprimé » et annonçait un défaut
sur une carte parfaitement correcte.

⚠️ **L'APERÇU SUIT LE MÊME RÉGLAGE** (`invoice-preview.tsx`). Il prétend montrer « le document
tel que le client le recevra » : s'il gardait le logo et le bloc Émetteur que le PDF n'imprime
plus, la personne réglerait son papier et croirait que rien n'a changé. **Depuis le
6 oct. 2026 il affiche les bandes RÉELLES de l'en-tête** — le bandeau en pointillé ne subsiste
que pour le papier pré-imprimé, où il n'y a aucune image à montrer.

**Vérifié CONTRE LA BASE RÉELLE, par la vraie route PDF, documents relus (18 contrôles)** :

```
compte jetable     inscription publique → entreprise → client → facture émise
entreprise neuve   mode « none », 45 / 25 mm, ligne légale gardée — rien n'a changé
aucun en-tête      adresse de l'émetteur imprimée · RCCM · Page 1/1 · 4 621 octets
pré-imprimé        adresse et email de l'émetteur DISPARUS · destinataire conservé
                   ligne légale conservée (défaut)
sans ligne légale  RCCM absent · la PAGINATION survit
image téléversée   posée par un MEMBRE (201) · émetteur absent · le PDF porte une image
marges réelles     120 mm + 80 mm → le document DÉBORDE sur une 2e page (Page 1/2)
contraintes        mode fantaisiste · 200 mm · 90 mm · http:// · SVG · file://
                   — les SIX refusés par la base en 23514
ménage             8 entreprises, 8 comptes, 0 orpheline, 0 journal orphelin,
                   0 en-tête, un seul administrateur — le vrai
```

**RLS éprouvée avec DEUX entreprises (9 contrôles)** — le premier jet ne prouvait rien, la
base ne portant qu'un seul en-tête : il n'y avait rien à isoler.

```
A ne voit que le sien · ne LIT pas celui de B même en le visant
A ne MODIFIE pas (0 ligne) · ne SUPPRIME pas (0 ligne) · n'ÉCRIT pas sous B (403)
l'en-tête de B est INTACT après les quatre tentatives
un visiteur ANONYME n'en voit aucun
```

⚠️ **`Prefer: return=representation` est indispensable sur le `DELETE`** — PostgREST rend 204
même quand la RLS n'a rien laissé passer. Sans lui on conclut à une suppression réussie.

⚠️ **PIÈGE DE TEST PAYÉ — UN COMPTE JETABLE EST RESTÉ EN BASE.** `/auth/v1/signup` rend
l'utilisateur **à la racine** quand une confirmation par email est exigée
(`mailer_autoconfirm = false`, le réglage de ce projet), et **sous `user`** seulement quand une
session est émise. Mon script ne lisait que `user.id` : il levait **avant** d'avoir noté
l'identifiant, et le `finally` a donc supprimé un compte `null` pendant qu'un vrai compte, avec
un **mot de passe connu**, survivait. Constaté par le décompte (9 comptes au lieu de 8), retiré
aussitôt. **Lire `inscrit.user?.id ?? inscrit.id`**, et noter l'identifiant avant toute
assertion.

⚠️ **LA PREUVE DES MARGES PASSE PAR LE DÉBORDEMENT, et il a fallu y venir.** Deux mesures ont
échoué avant : `pdftotext` est ici **Xpdf 4, sans `-bbox`** (pas de coordonnées), et son
`-layout` ne produit **aucune ligne blanche** pour une marge haute — un premier jet mesurait
« 0 » dans les quatre cas et ne prouvait rien. Lire les coordonnées dans le flux PDF n'a pas
marché non plus : `@react-pdf` place le texte par une matrice de retournement **constante**
(`ty = 841,89` partout), donc aucune différence ne s'y lit. **Une marge extrême qui pousse le
contenu sur une deuxième page est une conséquence observable**, et la pagination la dit.

⚠️ **Pour rendre le composant hors de Next**, `scratchpad/transpile.mjs` transpile l'arbre dans
un dossier temporaire **à l'intérieur** du projet (sinon `node_modules` ne remonte pas), puis le
supprime. Deux impasses déjà payées : `import()` sur une URL de données ne résout aucun
spécificateur nu, et transpiler le seul fichier laisse ses imports `@/lib/…` sans résolution.

⚠️ **PIÈGE DE TEST — un PNG écrit de mémoire est invalide.** Pour la deuxième fois dans ce
projet (voir la preuve du SSRF), un PNG de synthèse en base64 a produit « Incomplete or corrupt
PNG file ». **Prendre une vraie image du dépôt** (`app/icon.png`).

#### Le papier à en-tête est RÉSERVÉ AUX FORMULES PAYANTES — migration 0021 (9 oct. 2026)

Demande de l’utilisateur : *« que l’option du papier en-tête personnalisé ne soit disponible
qu’à partir de la formule Pro et non pas à la formule gratuite »*.

⚠️ **CE N’EST PAS UNE RESTRICTION NOUVELLE, C’EST UN ALIGNEMENT — et c’est le 7 oct. DANS
L’AUTRE SENS.** La grille tarifaire VENDAIT déjà cette fonction comme une ligne de la formule
Pro — « Votre papier à en-tête sur chaque facture et chaque devis » (`lib/plans.ts`), servi en
production — alors qu’elle était ouverte à Découverte. Le 7 oct. on vendait ce qui n’existait
pas ; ici on donnait ce qu’on faisait payer. **Les deux sont le même défaut** : un écart entre
la page qui vend et le code qui livre.

⚠️ **LE VERROU EST EN BASE, PAS DANS LA SERVER ACTION — leçon de 0007.** `companies_update`
(0003) autorise un membre à modifier **n’importe quelle colonne** de son entreprise, et
`company_letterheads` porte sa propre politique d’écriture. Un contrôle applicatif se
sauterait d’un `PATCH /rest/v1/companies?id=eq.<uuid>` avec `letterhead_mode=image`. **Deux
déclencheurs**, donc : un sur `companies` (le réglage), un sur `company_letterheads` (l’image)
— ce sont deux portes distinctes, et fermer l’une laisserait l’autre.

##### ⚠️ ON FERME L’ÉCRITURE, PAS L’IMPRESSION — décision de l’utilisateur

Un en-tête **déjà enregistré continue d’être dessiné sur les PDF**, même en Découverte. Trois
raisons, et la première est une règle du projet :

1. « À l’expiration, redescendre en Découverte, **jamais fermer** : lecture, export PDF et
   devis restent ouverts. » Arrêter le dessin fermerait.
2. **Un PDF est une pièce déjà remise à un client.** Le projet gèle `vat_rate` et `vat_exempt`
   sur chaque document précisément pour qu’une réimpression ressemble à ce que le client a
   reçu. Un en-tête qui disparaîtrait rétroactivement contredirait cette discipline.
3. **Mesuré AVANT d’écrire, et c’est ce qui a tranché** : les 8 entreprises de la base sont
   en Découverte, et **une seule utilise la fonction** — celle de l’utilisateur. Fermer
   l’impression n’aurait eu qu’un seul effet observable : lui retirer son en-tête.

Contrepartie commerciale assumée : **un mois de Pro suffit à poser un en-tête qui restera.**
Mais il devient **figé** — changer de logo, d’adresse ou de marges demande une formule payante.

⚠️ **`getLetterhead()` et `letterheadIfUsed()` NE REGARDENT DONC PAS LA FORMULE, et il ne faut
pas « corriger » cela.** Y ajouter un contrôle changerait silencieusement l’apparence de
factures déjà envoyées. Le commentaire du fichier le dit.

##### Deux sorties restent ouvertes, sans quoi le verrou serait une PRISON

⚠️ **REVENIR À « aucun » EST TOUJOURS PERMIS**, et supprimer son image aussi. On n’empêche
jamais de RÉDUIRE son usage. Sans ces deux sorties, quelqu’un qui bascule sur « Aucun » par
curiosité ne pourrait plus revenir — il aurait perdu son en-tête d’un clic — et quelqu’un qui
ne veut plus de son papier resterait enfermé avec, ses factures continuant d’effacer leur bloc
« Émetteur ». **L’écran avertit que le retrait est définitif en Découverte.**

##### Le piège qui aurait tout cassé

⚠️ **LE DÉCLENCHEUR NE REFUSE QUE SI L’UNE DES QUATRE COLONNES D’EN-TÊTE CHANGE RÉELLEMENT.**
Un refus portant sur tout `update` d’une entreprise dont le mode vaut `image` aurait empêché
cette entreprise **d’enregistrer le moindre réglage** : ni son nom, ni son adresse, ni son
taux de TVA. Le formulaire d’entreprise ne nomme pas ces colonnes (`fromCompany` les exclut),
donc elles arrivent inchangées — d’où le `is distinct from` sur le quadruplet.

##### `plan_effectif()` — la règle d’expiration est maintenant en TROIS exemplaires

⚠️ **ET IL FAUT LE DIRE.** Les trois : `effectivePlan()` (`lib/plans.ts`, affichage),
`enforce_invoice_quota()` (0007/0008, qui l’inline) et `public.plan_effectif()` (0021).
**Toute modification de la règle doit toucher les trois.**

Pourquoi ne pas avoir unifié tout de suite : brancher 0007 dessus obligerait à **remplacer**
`enforce_invoice_quota()` en entier — `create or replace` ne connaît pas la modification
partielle — donc à réécrire le verrou principal du produit. Faisable et souhaitable, **avec
son propre plan de contrôle** (5 acceptées / la 6ᵉ refusée / brouillons libres / `PATCH` sur
une facture déjà émise accepté / plafond levé en Pro / retrouvé à l’expiration). **Tâche à
part entière, pas en passant.**

##### Ce que l’application fait, et ce qu’elle ne décide pas

⚠️ **`customLetterhead` dans `lib/plans.ts` N’AUTORISE RIEN — il décrit.** À ne pas confondre
avec `maxMembers`, son voisin, qui n’est lu nulle part : celui-ci est lu par `/parametres`
pour **verrouiller la carte**, afin de ne pas livrer un formulaire que la base refusera (§6.1).
La règle vit donc en deux exemplaires, comme l’expiration : ici l’affichage, en base
l’application.

⚠️ **LA CARTE RESTE, ELLE NE DISPARAÎT PAS.** §7.4 dit « les transitions impossibles sont
ABSENTES, pas grisées » — d’où le retrait des champs. Mais faire disparaître la carte
cacherait l’existence d’une fonction qu’on VEND, et « un refus qui n’ouvre aucun chemin est
un cul-de-sac » : elle porte donc un lien vers `/abonnement`. L’aperçu de l’en-tête gelé y
reste aussi — le cacher laisserait croire qu’il a disparu des factures.

⚠️ **L’ACTION MASQUAIT LE REFUS, et c’était un vrai défaut.** `updateLetterheadAction` rendait
« Les réglages n’ont pas pu être enregistrés. Réessayez. » sur toute erreur : un refus du
déclencheur serait arrivé à l’écran en **invitation à refaire ce qui échouera toujours**, en
cachant la seule information utile. Elle passe désormais par `failFromDb`, et `saveLetterhead`
rend l’erreur au lieu d’un booléen qui la jetait.

⚠️ **PAS de `hint = plan-limit` sur le `raise`**, contrairement à 0008 : ce `hint` ouvre la
fenêtre `plan-limit.tsx`, dont tout le texte parle du plafond de cinq factures. Elle répondrait
à côté. Sans `hint`, `failFromDb` retombe sur `fail(message)` et la phrase française de la base
s’affiche sur la carte, là où le geste a été fait.

**Vérifié en base, 12 sondes AVEC leur témoin négatif — toute écriture d’essai annulée** :

```
Decouverte  mode -> image            REFUSE P0001 + la phrase francaise
            mode -> preprinted       REFUSE
            insert image             REFUSE
  deja equipee : changer une marge   REFUSE
  deja equipee : remplacer l image   REFUSE
ouvert      retour a « aucun »       ACCEPTE   <- pas de prison
            autres reglages          ACCEPTE   <- nom, adresse, TVA saufs
            retirer son image        ACCEPTE
TEMOIN      en PRO : activer + televerser      ACCEPTE
            Pro EXPIRE hier : activer          REFUSE
etat reel   mode=image haut=45 images=1  — INTACT
```

⚠️ **SANS LE TÉMOIN EN PRO, LES CINQ REFUS NE PROUVERAIENT RIEN** : un déclencheur qui
refuserait tout le monde rendrait exactement les mêmes verdicts.

**Vérifié à l’écran, 22 contrôles, compte jetable, quatre états** :

```
Decouverte nue   « FORMULES PRO ET ENTREPRISE » · « Voir les formules »
                 AUCUN champ · aucun apercu
Pro              le formulaire REVIENT · les trois modes · plus de mention
                 de verrou
Pro + en-tete    image posee PAR LE CLIENT (201) · marges saisissables
                 · avertissement NIU/RCCM
Pro EXPIRE       verrouille · « reste imprime » · « plus etre modifie »
                 · « Retirer l en-tete » offert · « retrait est definitif »
                 · apercu rendu · le mode RESTE image, l image RESTE en base
500 px           aucun debordement
menage           8 comptes, 8 entreprises, 0 orpheline, 0 journal orphelin,
                 un seul administrateur — le vrai, et l en-tete reel intact
```

##### ⚠️ ET LE TOUT A ÉTÉ REJOUÉ **EN PRODUCTION** le 9 oct. 2026 — 39 contrôles, 0 échec

Le §3 le dit : **un `build` vert et un serveur local qui répond ne prouvent rien sur Vercel.**
Le papier à en-tête n’avait jamais été regardé en ligne depuis sa réparation du 6 oct., et la
promesse « gelé mais toujours imprimé » n’était prouvée qu’au composant et en base.

**Parcours complet contre `www.xn-facture.com`, PDF réellement produits et mesurés (22) :**

```
deploiement      marqueur public : l article 6 des CGU est servi -> le code du
                 jour est bien en ligne (sans quoi on mesurerait l ancien)
aucun en-tete    adresse de l emetteur · RCCM · Page 1/1 · 4 607 octets
pre-imprime      emetteur DISPARU · ligne legale conservee
                 contre-epreuve : AUCUNE image dessinee
en-tete televerse  pose par un MEMBRE (201) · emetteur absent
                 L EN-TETE EST DESSINE SUR LA PAGE ENTIERE  595,28 x 841,89 pt
marges           120 + 80 mm -> le document DEBORDE (Page 1/2)
RLS              le membre ne voit QUE son en-tete
VERROU 0021      retombe en Decouverte : l en-tete S IMPRIME TOUJOURS
                 changer une marge -> REFUSE P0001, meme par l API de gestion
                 TEMOIN : la meme marge passe une fois en Pro
```

**Écrans servis par la production, lus en HTTP avec le cookie de session (17) :**

```
/parametres Pro        le formulaire est OUVERT · aucune mention de verrou
/parametres Decouverte VERROUILLEE · « reste imprime » · « Retirer l en-tete »
                       offert · « retrait definitif » · AUCUN champ · apercu rendu
/admin                 carte Comptes rendue · le compte jetable y figure
                       aucun bandeau d echec · le journal porte des lignes
export CSV             200, avec l adresse du titulaire
menage                 8/8/8, 0 orpheline, 0 journal orphelin,
                       un seul administrateur — le vrai
```

⚠️ **LE PREMIER CONTRÔLE EST LE MARQUEUR DE DÉPLOIEMENT, et il n’est pas décoratif.** Sans
preuve que Vercel sert bien le code du jour, tout le reste mesurerait l’ancien et conclurait
faux — c’est la leçon de 0020. Le marqueur doit être **public** (aucune session) et **neuf du
jour** : ici l’article 6 des conditions d’utilisation.

⚠️ **AUCUN NAVIGATEUR POUR LES ÉCRANS, et c’est suffisant** : `/parametres` et `/admin` sont
des composants **serveur**, donc leur contenu est dans le HTML servi. Le cookie se fabrique
depuis la réponse du `grant_type=password` —
`sb-<projet>-auth-token=base64-<session en base64>`. Beaucoup plus rapide que CDP, et cela
évite l’interception d’IDM sur les PDF.

⚠️ **UN COMPTE JETABLE A ÉTÉ PROMU ADMINISTRATEUR** pour le contrôle de `/admin`. Révocation
**en premier** dans le `finally`, puis relecture de `platform_admins` : il ne reste que
l’adresse réelle. Un compte d’essai qui survit avec ce droit n’est pas un résidu, c’est un
accès.

⚠️ **COÛT ASSUMÉ DE CE CONTRÔLE :** chaque inscription jetable déclenche un email de
confirmation vers une adresse Gmail inexistante, donc **un rebond** qui pèse un peu sur la
réputation du domaine d’envoi. Deux comptes ici. C’est le prix d’un parcours réel ; en
multiplier les passages ne serait pas gratuit.

⚠️ **TROIS PIÈGES PAYÉS ICI, ET LES TROIS SONT DANS MON SCRIPT, PAS DANS LE PRODUIT.**

1. **UN COMPTE JETABLE A SURVÉCU AU PREMIER PASSAGE.** La RPC a répondu `PGRST202` (sa
   signature est `(p_legal_name, p_name)`, je passais `p_city`), j’avais affecté l’objet
   d’erreur à `companyId`, et le `finally` l’a interpolé en `[object Object]` : le ménage a
   échoué en `22P02` et **le compte est resté, avec un mot de passe connu**. C’est le piège du
   5 oct. sous une autre forme. **Valider le TYPE avant d’affecter**, et poser un filet de
   rattrapage sur le motif d’adresse.
2. **UNE ASSERTION QUI NE POUVAIT JAMAIS PASSER — le §9 à l’envers.** « Plus de bouton *Voir
   les formules* » : ce texte existe AUSSI dans `plan-limit.tsx`, monté en permanence par
   `app/(app)/layout.tsx`, donc présent dans le DOM de **toutes** les pages de l’application.
3. **Je cherchais les marges là où elles ne doivent pas être.** « Blanc réservé en haut » vit
   dans le bloc `{actif && …}` : absent tant que le mode vaut « Aucun », ce qui est l’état
   d’une entreprise neuve. Le test annonçait un défaut sur un écran correct — pour la énième
   fois. Les marges se vérifient à l’état où le mode EST actif.

#### Facturer SANS TVA — migration 0014 (25 sept. 2026)

Toutes les entreprises de la zone ne collectent pas la TVA : en dessous des seuils, un
entrepreneur relève d'un régime qui ne l'y assujettit pas. Il facture pourtant. Demande de
l'utilisateur : *« prévois la TVA pour les entreprises qui y sont assujetties, mais que les
autres puissent faire des factures »*. Un interrupteur **« Mon entreprise est assujettie à la
TVA »** dans la section Facturation, **coché par défaut** — toute entreprise existante reste
exactement dans l'état où elle était.

⚠️ **UN BOOLÉEN, PAS SIMPLEMENT UN TAUX À ZÉRO.** Ce sont deux situations juridiquement
distinctes : « non assujetti » est hors du champ de la taxe et la facture porte une mention
sans aucune ligne de TVA ; « assujetti à 0 % » est dans le champ, taxé à taux nul
(exportation, produit exonéré), et la ligne « TVA 0 % » a un sens. Un seul taux ne peut pas
dire les deux — et imprimer « TVA non applicable » sur le document de quelqu'un qui a
simplement saisi 0 lui ferait déclarer une chose fausse.

⚠️ **LE DRAPEAU EST COPIÉ SUR LE DOCUMENT (`invoices.vat_exempt`, `quotes.vat_exempt`), pas
seulement sur l'entreprise.** Même règle que `vat_rate` : une entreprise qui s'assujettit plus
tard ne doit pas voir ses anciennes factures se couvrir rétroactivement d'une ligne de taxe.
Ce sont des pièces déjà remises à des clients.

⚠️ **LA BASE GARANTIT LA COHÉRENCE** — `check (not vat_exempt or vat_rate = 0)` sur les deux
tables. Un document exempté à 19,25 % n'afficherait aucune TVA tout en en ayant calculé une :
le total imprimé et le total stocké divergeraient. **Vérifié : un `update` qui tente la
contradiction est refusé en `23514`.** La contrainte est à **sens unique** — « assujetti +
taux 0 » reste permis.

⚠️ **LE TAUX DE L'ENTREPRISE N'EST PAS EFFACÉ quand elle se déclare non assujettie.** Il dort.
Quelqu'un qui décoche par erreur, ou qui s'assujettit plus tard, retrouve son 19,25 % sans le
retaper. **Conséquence directe : on ne lit JAMAIS `company.vatRate` seul** — `newDocumentVat()`
(`lib/vat.ts`) est le seul endroit qui tranche, et il sert **des deux côtés** : les formulaires
pour l'aperçu, les Server Actions pour l'écriture. Les lire séparément afficherait 19,25 % dans
l'aperçu pendant que le serveur enregistrerait 0.

⚠️ **`lib/vat.ts` décide du CONTENU du bloc de totaux, pas de son apparence.** Ce bloc est
peint à **cinq endroits** — récapitulatif de saisie, aperçu, détail facture, détail devis,
PDF — avec deux technologies différentes (DOM et `@react-pdf`). Écrire cinq fois la même
condition, c'est garantir qu'elles divergeront au premier ajustement de texte. `totalsBlock()`
rend les lignes, le libellé du total et la mention ; chaque rendu ne fait que les peindre.
`totalLabel()` est extrait à part pour les deux écrans qui n'affichent QUE le total
(confirmation de création, dialogue d'encaissement).

⚠️ **« TTC » DISPARAÎT AUSSI, et le sous-total avec.** Sans taxe, « sous-total HT » et
« total TTC » portent le même montant : les afficher tous deux ferait lire deux fois la même
somme sous deux noms qui suggèrent une différence. Une seule ligne, « Total ».

⚠️ **LA CONVERSION DEVIS → FACTURE recopie le drapeau, pas seulement le taux.** Sans cela une
facture issue d'un devis sans TVA serait à 0 % **non exemptée** : elle afficherait « TVA 0 % »
là où le devis portait « TVA non applicable », et le client aurait sous les yeux deux pièces
qui se contredisent. Défaut attrapé à la relecture, avant tout essai.

⚠️ **LA MENTION EST « TVA non applicable », SANS RÉFÉRENCE À UN ARTICLE DE LOI.** Le projet
n'invente pas de mention légale — même discipline que pour le NIU et le RCCM. L'entreprise qui
doit citer son régime précis dispose du champ « mention par défaut », imprimé sur chaque
document ; l'écran de réglage le lui dit. **Question portée au juriste**, section 2.9 de
`docs/mentions-legales-questions-juriste.md`.

⚠️ **Aucune politique RLS n'est ajoutée.** `invoices_insert` laisse déjà un membre écrire ses
propres factures : rien n'empêche un `PATCH` REST posant `vat_exempt = true`. **Ce n'est pas
une élévation de privilège** — il ne touche que SES documents, et savoir s'il avait le droit de
ne pas collecter la taxe se règle avec l'administration fiscale, pas avec nous. Le produit
enregistre ce que l'entreprise déclare ; la contrainte garantit seulement que la déclaration
reste cohérente avec ce qui est imprimé. Par le chemin applicatif, le drapeau vient du
**serveur** : le client ne l'envoie jamais.

**Vérifié de bout en bout, contre la base réelle et sur le PDF (24 contrôles)** :

```
par défaut          interrupteur coché, champ de taux visible — rien ne change
décoché             le champ de taux DISPARAÎT (pas de contrôle mort, §6.1)
                    l'écran annonce la mention et dit que l'existant ne bouge pas
base                vat_registered = false · le taux 19,25 DORT, il n'est pas effacé
facture émise       vat_rate = 0,00 · vat_exempt = true · FAC-2026-0001
écran de détail     mention affichée, aucun taux, pas de « TTC », pas de sous-total
PDF RÉELLEMENT LU   « Total 1 000 000 FCFA » puis « TVA non applicable »
non-régression      assujettie : « Sous-total HT 1 000 000 » · « TVA 19,25 % 192 500 »
                    · « Total TTC 1 192 500 » — arithmétique recalculée à la main
contrainte          exempté + 19,25 % refusé par la base (23514)
```

### Abonnements — `/abonnement` (9 sept. 2026, PARTIEL)

Monétisation de XN-Facture **par XN-Facture**, à ne pas confondre avec l'encaissement des
factures de nos utilisateurs auprès de leurs clients. Nous vendons notre propre service, sur
notre propre compte marchand : **aucune question d'agrément COBAC**, et à 5 000 / 15 000 FCFA
les plafonds mobile money ne mordent pas.

**Trois formules, définies UNE SEULE FOIS dans `lib/plans.ts`** — Découverte (gratuit),
Pro (5 000/mois), Entreprise (15 000/mois). Elles n'existaient que dans le composant marketing,
en dur ; l'application en avait besoin de son côté, et deux copies auraient fini par annoncer
un prix sur la page d'accueil et en réclamer un autre à la caisse.

#### Ce qui marche

- **Chaque bouton de la grille porte sa formule** — `/inscription?plan=pro`. Les trois
  pointaient vers `/inscription` tout court : « Choisir Pro » et « Créer mon compte » menaient
  au même endroit, et le choix était perdu à la seconde où on cliquait.
- L'inscription **annonce la formule choisie** et l'enregistre dans `subscriptions.requested`.
- `/abonnement` montre l'état réel : formule active, échéance, formule demandée, journal.

#### Le plafond de Découverte — APPLIQUÉ (migration 0007)

**5 factures émises par mois**, tenu par le déclencheur `invoices_quota`.

- **Un brouillon ne consomme rien**, exactement comme il ne consomme pas de numéro. Le
  plafond ne mord qu'au passage à l'état émis.
- **Le mois est celui de la DATE D'ÉMISSION**, pas de `now()` — sinon une facture antidatée
  tomberait dans le mauvais mois, en désaccord avec le tableau de bord et les filtres.
- **Modifier une facture déjà émise reste libre** : la bloquer serait revenir en douce sur une
  décision verrouillée (§8).
- **Les devis restent illimités**, comme la grille tarifaire le promet.
- **Un abonnement expiré retombe en Découverte, sans rien fermer** : lecture, export PDF et
  devis restent ouverts. Les factures d'un entrepreneur sont sa comptabilité.

⚠️ **Le contrôle est dans la BASE, pas dans les Server Actions.** `invoices_insert` et
`invoices_update` laissent tout membre écrire ses factures : un contrôle applicatif se
sauterait d'un `PATCH /invoices?id=eq.…` avec `status=sent`. Un plafond qu'on saute en une
commande curl n'est pas un plafond.

⚠️ **Le message d'erreur du déclencheur est écrit EN FRANÇAIS, pour être lu à l'écran.**
`describeDbError` a un cas `P0001` qui le relaie tel quel — c'est voulu. Toute nouvelle
exception `raise` de ce type doit donc être rédigée comme un texte d'interface.

#### La fenêtre de plafond — `components/subscription/plan-limit.tsx`

Le refus s'affichait en bandeau rouge, **sans le moindre lien vers la suite** : l'utilisateur
apprenait que sa formule était épuisée au milieu d'un formulaire qu'il venait de remplir, et
il ne lui restait qu'à fermer l'onglet. Un refus qui n'ouvre aucun chemin est un cul-de-sac.
Une modale le remplace, avec ce que la formule Pro apporte et un bouton vers `/abonnement`.

- **Un seul exemplaire**, monté dans `app/(app)/layout.tsx` et piloté par contexte
  (`usePlanLimit()`). Cinq écrans peuvent la déclencher — formulaire de création, page de
  détail, actions rapides de la liste, menu ⋯ du tableau de bord, dialogue d'encaissement —
  et cinq copies auraient divergé au premier ajustement de texte.
- **La saisie n'est pas perdue** : la fenêtre s'ouvre par-dessus le formulaire, qui reste en
  place avec son contenu. Vérifié.
- Elle ne décide rien : le refus vient du déclencheur. La fermer ne débloque rien.

⚠️ **Le refus est reconnu par `hint`, jamais par le texte du message.** La migration 0008
ajoute `hint = 'plan-limit'` au `raise`, et `failFromDb()` (`lib/actions/result.ts`) le traduit
en `reason: 'plan-limit'` sur l'`ActionResult`. Comparer des chaînes aurait cassé à la première
reformulation. `errcode` ne pouvait pas servir : PostgREST traduit `P0001` en 400, un SQLSTATE
inventé retomberait en 500.

⚠️ **Le plafond chiffré n'apparaît QUE dans le message venu de la base.** La fenêtre ne le
répète pas depuis `lib/plans.ts` : deux sources auraient fini par annoncer un plafond que la
base n'applique pas.

⚠️ **Une enveloppe `run` typée `{ ok: boolean; error?: string }` PERD `reason` en silence.**
C'est exactement ce qui est arrivé à `invoice-status-actions.ts` : la forme structurelle
compilait, mais l'appelant ne pouvait plus distinguer un plafond d'une panne. Ces enveloppes
prennent `ActionResult<unknown>`, pas une forme approchante.

⚠️ **La règle d'expiration existe en DEUX exemplaires** : `effectivePlan()` (`lib/plans.ts`)
pour l'affichage, `enforce_invoice_quota()` (0007) pour l'appliquer. **Modifier l'une oblige à
modifier l'autre**, sinon l'écran annonce « Pro » pendant que la base refuse.

**Vérifié contre la base réelle**, et non supposé : 8 brouillons acceptés malgré le plafond ·
5 émises acceptées, la 6ᵉ refusée · `PATCH` sur une facture déjà émise accepté · brouillon →
envoyée refusé aussi (pas seulement l'`INSERT`) · plafond levé en formule Pro · plafond
retrouvé quand l'abonnement est expiré, **lecture et devis toujours ouverts**. Puis, par le
vrai chemin applicatif : clic sur « Envoyer » → message du déclencheur affiché en `role=alert`
→ facture toujours brouillon, `number` toujours `null` en base.

#### Commander une formule — `subscription_orders` (migration 0009)

La grille montrait les trois formules **sans aucun bouton pour en prendre une** : la fenêtre de
plafond y menait, et le parcours s'arrêtait là. `PlanChooser` porte désormais le choix
mensuel / annuel et un bouton par formule payante ; `OrderSummary` affiche la commande, sa
référence et les instructions de règlement.

**Le règlement est mobile money MANUEL**, pas un débit : aucun agrégateur n'est branché. On
commande, on reçoit une référence, on envoie l'argent, la formule s'ouvre au paiement constaté.
C'est ainsi que démarrent la plupart des SaaS de la zone, et l'agrégateur remplacera l'étape
de constat sans rien jeter du reste.

⚠️ **Une commande n'est PAS un paiement**, d'où deux tables. `subscription_payments`
journalise de l'argent réellement encaissé ; `subscription_orders` note une intention. Les
confondre aurait fait figurer au journal des sommes jamais reçues.

⚠️ **La commande ne porte AUCUN montant**, et c'est à la fois une règle de cohérence et une
protection. Le prix vit dans `lib/plans.ts` ; le figer en base en ferait une seconde vérité.
Et comme `start_subscription_order()` est appelable directement par tout client authentifié,
un montant en paramètre aurait permis de se commander la formule Pro à 1 FCFA. Elle ne prend
que `plan` et `period`, tous deux revalidés contre une liste fermée.

⚠️ **Aucune politique d'écriture sur `subscription_orders`**, comme partout ailleurs ici. Une
politique d'`update` aurait permis de faire passer sa propre commande en « payée ».

⚠️ **Un index unique partiel** (`where status = 'pending'`) garantit une seule commande en
attente par entreprise : la référence affichée est LA référence à rappeler. Recliquer le même
choix rend la **même** référence — elle ne doit pas changer sous les yeux de quelqu'un qui la
recopie sur son téléphone.

⚠️ **Référence hexadécimale** (`XN-PRO-A3F91C`) : l'alphabet 0-9A-F ne contient ni O ni I,
donc rien à confondre avec un zéro ou un un à la recopie.

⚠️ **LA COMMANDE S'AFFICHE AU-DESSUS DE LA GRILLE — IL FAUT DONC Y EMMENER.**
Piège d'ergonomie payé le 17 sept. 2026, et remonté par l'utilisateur en ces termes : « ça ne
redirige vers rien… c'est statique et ça ne bouge pas ». La commande **était** créée, avec sa
référence et les numéros mobile money ; simplement, elle apparaissait **hors de l'écran**, au
-dessus du bouton qu'on venait de cliquer en bas de page. Du siège de l'utilisateur, le clic
n'avait rien produit.

Le placement reste le bon — la référence est l'information la plus utile de la page. C'est la
**transition** qui manquait :

- la carte porte `id="commande"`, `tabIndex={-1}` et `scroll-mt-20` (80 px : la barre
  supérieure est collante et haute de 56 px, sans quoi la carte arrive dessous) ;
- `PlanChooser` y défile après une commande réussie, et **y pose le focus** — sans ce focus, un
  lecteur d'écran continue d'annoncer la grille, et le correctif ne vaudrait que pour ceux qui
  voient ;
- le défilement est **instantané** sous `prefers-reduced-motion`.

⚠️ **`router.refresh()` NE REND PAS DE PROMESSE.** Au moment où il revient, le serveur n'a rien
re-rendu et `#commande` n'existe pas encore : il faut guetter son apparition, avec une limite.

⚠️ **Le bouton de la formule déjà commandée n'est PLUS désactivé.** Il affichait « Commande en
attente » et ne faisait rien — un contrôle mort (§6.1), et la seule chose à l'écran qui
répondait au clic. Il dit désormais **« Voir ma commande »** et y ramène.

⚠️ **Piège de test associé : ne pas comparer `scrollY` avant/après.** La carte est **insérée**
au-dessus de la grille, ce qui décale tout le document : un défilement parfaitement correct
fait donc *augmenter* `scrollY`. Mesurer la position de la carte **dans l'écran**
(`getBoundingClientRect().top`), pas celle du document. Mon assertion inverse a crié au bug là
où le rendu était juste.

#### L'écran de commande doit proposer une ACTION (17 sept. 2026)

Deuxième remontée de l'utilisateur sur le même écran : « le numéro apparaît bien mais aucun
bouton ne redirige vers un moyen de paiement, c'est statique et il n'y a pas d'action à
mener ».

⚠️ **Un bouton « Payer » NE PEUT PAS exister tant qu'aucun lien de paiement n'est branché.**
Ce serait le contrôle mort par excellence (§6.1). Ce qu'on peut offrir aujourd'hui, et qui
répond au vrai besoin :

- **Un bouton « Copier » sur la référence et sur chaque numéro.** Le règlement se termine dans
  une AUTRE application, celle de l'opérateur, où il faut retaper neuf chiffres. Chaque
  caractère retapé est une occasion de se tromper de destinataire, **et une somme envoyée au
  mauvais numéro ne se rattrape pas**. Ce n'est donc pas du confort.
- **Une marche à suivre numérotée en trois temps**, et non un paragraphe : l'écran se lit d'une
  main pendant qu'on manipule son téléphone de l'autre.

⚠️ **L'échec de copie est DIT, jamais avalé.** L'API du presse-papiers exige un contexte
sécurisé et peut être refusée : le bouton affiche alors « Copie refusée », et la valeur est
lue à voix haute pour les lecteurs d'écran — sans quoi la personne reste sans recours.

⚠️ **Le bouton d'annulation est passé de `ghost` à `secondary`.** En `ghost` il n'avait ni
bordure ni fond : il se lisait comme une phrase, et rien ne disait qu'on pouvait cliquer
dessus. Il garde `secondary` et non primaire — ce n'est pas l'action qu'on attend de cet
écran, seulement celle dont il ne faut pas priver — et **pas de ton `danger`** : rien n'est
détruit, la commande se repasse d'un clic. Un filet l'écarte des instructions, sinon on le
clique par erreur en suivant la marche à suivre.

⚠️ **PIÈGE DE TEST — `element.click()` ne produit PAS d'activation utilisateur**, et l'API du
presse-papiers l'exige. Un test qui clique ainsi observe un refus du navigateur et conclut à
tort que le bouton ne marche pas. Passer par CDP `Input.dispatchMouseEvent`
(`mousePressed` + `mouseReleased` au centre de l'élément), et accorder
`clipboardReadWrite` par `Browser.grantPermissions`.

**Vérifié à l'écran** : trois étapes numérotées · trois boutons « Copier » (référence + deux
canaux) · **la référence et le numéro réellement présents dans le presse-papiers** après un
vrai clic · le libellé passe à « Copié » puis revient à « Copier » · le bouton d'annulation
porte une bordure, un fond, 36 px de haut (§6.5) et un filet le sépare.

⚠️ **Les coordonnées d'encaissement viennent de l'ENVIRONNEMENT** (`lib/billing-config.ts` :
`XN_MOMO_MTN`, `XN_MOMO_ORANGE`, `XN_PAYMENT_HOLDER`, `XN_BILLING_EMAIL`), **jamais du code**.
Un numéro vers lequel des gens envoient de l'argent n'a rien à faire dans un dépôt public, et
une faute de frappe versée mille fois ne se rattrape pas. **Tant qu'aucun n'est renseigné,
aucune instruction de paiement n'est affichée** — un faux numéro serait bien pire qu'une
absence. À ne pas confondre avec `companies.momo_mtn`, qui est le numéro de CHAQUE entreprise
cliente, imprimé sur SES factures.

#### Tara (Dikalo) — liens de paiement (migration 0010)

⚠️ **LE DOMAINE ÉTAIT FAUX : L'INTÉGRATION N'A JAMAIS PU FONCTIONNER — découvert le
6 oct. 2026.** Le code appelait `www.dikalo.co`, qui **n'a aucun enregistrement DNS**. Mesuré,
et non déduit :

```
POST https://www.dikalo.co/api/tara/paymentlinks  -> 000   (aucune resolution DNS)
POST https://www.dklo.co/api/tara/paymentlinks    -> 200
  {"status":"ERROR","message":"API_KEY_IS_NULL"}
```

⚠️ **RIEN NE L'A SIGNALÉ, et c'est l'enseignement principal.** La règle « un échec de Tara ne
fait jamais échouer la commande » est bonne — mais elle rendait une panne **totale**
indiscernable d'une fonctionnalité volontairement désactivée : dans les deux cas, l'écran
retombe sur le mobile money manuel. **Un repli muet masque la panne qu'il amortit.** Le motif
d'échec (`injoignable`, `http-404`, `refus-…`) doit être journalisé, sans quoi personne ne
saura jamais que l'appel ne part nulle part.

⚠️ **Ces trois corrections viennent de la skill `tara-api-developer`** (installée le
6 oct. 2026), pas d'une documentation retrouvée.

⚠️ **SON DOSSIER `reference/` N'EST TOUJOURS PAS SYNCHRONISÉ** — revérifié le 7 oct. 2026 :
le dossier installé ne contient que `SKILL.md`. **Les quatre fichiers existent pourtant dans
l'archive d'origine** (`https://taramoney.com/skills/skills.zip`), et c'est la SYNCHRONISATION
qui les perd, pas le paquet. Je m'étais trompé en accusant le paquet.

**Ils sont versionnés dans `docs/tara-api/`** — le bloc-notes est propre à une session et les
aurait perdus. Ce sont eux qui ont permis,
le 7 oct., de découvrir que `/transactions/status` ne rend aucun montant et que `webHookUrl`
est porté par la transaction — deux faits qui ont changé la conception de l'Edge Function et
**corrigé une alerte que j'avais surévaluée**. **Les relire avant de toucher à Tara.**

`POST https://www.dklo.co/api/tara/paymentlinks` rend **six liens** pour un même règlement :
général, carte, WhatsApp, SMS, Telegram, Dikalo. Au Cameroun cette variété compte autant que le
paiement lui-même — tout le monde n'a pas la même application.

**La correspondance est directe** : `productId` = **notre référence de commande** (unique par
construction, donc elle sert d'ancre d'idempotence) · `productPrice` = `priceFor()` calculé
**côté serveur** · `returnUrl` = `/abonnement?commande=<ref>` · `webHookUrl` = notre route
gardée par un secret.

⚠️ **Appel SERVEUR uniquement.** La clé transite dans le CORPS de la requête : la poser dans
un composant client la publierait. Jamais de préfixe `NEXT_PUBLIC_`.

⚠️ **Un échec de Tara ne fait JAMAIS échouer la commande.** Elle existe déjà avec sa
référence ; refuser laisserait l'utilisateur devant une erreur alors que le règlement manuel
reste ouvert. Sans lien, l'écran retombe sur les coordonnées mobile money, puis sur le repli
« nous revenons vers vous ». Délai de 15 s sur l'appel : un prestataire lent ne doit pas figer
la Server Action.

⚠️ **LES LIENS SONT FILTRÉS PAR SCHÉMA, et c'est indispensable.** Ils viennent d'une API tierce
et finissent dans un `href` : un `javascript:` renvoyé par un serveur détourné s'exécuterait au
clic. Seuls `https:`, `sms:`, `tg:`, `whatsapp:` passent — à l'écriture **et** à la relecture
(`lienSur`, `readStoredLinks`). Un `http:` nu est écarté aussi. **Vérifié avec un lot piégé :
le `javascript:` et le `http://` ne sont rendus nulle part dans la page.**

⚠️ **Le retour de `returnUrl` ne CONCLUT rien.** Revenir sur la page ne prouve pas que le
règlement a abouti ; annoncer un succès non constaté serait démenti par la formule toujours
fermée. Le message est affiché seulement si la référence de l'URL correspond à la commande
réellement en attente.

**Les trois questions bloquantes du 17 sept. 2026 — RÉPONDUES le 6 oct. 2026**, par la skill
`tara-api-developer` :

1. **Contenu du webhook** — *partiellement*. **Trois formats de charge circulent** selon le type
   de paiement, et **aucun champ `event` ne les distingue : seul `status` varie.** ⚠️ **`amount`
   est une CHAÎNE** (`"100"`, pas `100`) : à convertir avant tout calcul, sinon une
   concaténation passera pour une addition sur de l'argent. Les schémas exacts sont dans un
   fichier `reference/webhooks.md` **qui n'a pas été synchronisé** — donc toujours inconnus.
2. **Preuve d'origine — TOUJOURS PAS DOCUMENTÉE, et il ne faut pas l'inventer.** Le tableau de
   bord Tara engendre bien un « webhook secret » et leur documentation parle de signatures
   HMAC, mais **aucun en-tête, aucun algorithme, aucune chaîne canonique n'est publié**.
   Écrire une vérification HMAC devinée donnerait une fausse assurance — pire que rien.
3. ✅ **UN POINT DE VÉRIFICATION EXISTE : `POST /transactions/status`.** **C'est lui qui
   débloque le webhook**, et il remplace avantageusement la signature manquante : au lieu de
   chercher à prouver qu'un appel vient de Tara, **on ne croit pas l'appel du tout** — il ne
   sert que de signal, et on rappelle Tara avec le `productId` (notre référence de commande)
   pour lire l'état réel. Un attaquant qui découvre l'URL du webhook ne gagne alors rien :
   c'est la réponse de Tara qui décide, pas la sienne.

⚠️ **AUCUNE IDEMPOTENCE, AUCUN RENVOI AUTOMATIQUE côté Tara.** Rien n'empêche de recevoir deux
fois la même notification, et rien ne la rejoue si elle se perd (il existe un
`POST /resend-webhook` manuel). La déduplication est donc **à notre charge**, sur
`paymentId` + `productId` — ce que `subscription_payments` porte déjà avec son
`unique (provider, provider_reference)`. **Cette contrainte n'était pas une précaution de
confort : elle est la seule protection existante.**

**Autres règles de l'API, à connaître avant d'y toucher :**

- ⚠️ **HTTP 200 NE VEUT PAS DIRE SUCCÈS.** L'échec est annoncé dans le CORPS. La documentation
  annonce `status: "FAILURE"` ; **l'API réelle nous a répondu `"ERROR"`** — `createPaymentLink`
  accepte donc les deux.
- ⚠️ **La clé part dans le CORPS *et* en `Authorization: Bearer`.** La documentation ne montre
  que le corps, le SDK officiel ajoute l'en-tête, et aucune source ne tranche. `x-api-key`
  n'existe nulle part : ne pas l'inventer.
- ⚠️ **`/api/tara/order` est MORT (410 Gone)** et **`cmmobile` est dépréciée depuis le
  1er janv. 2026** — pour encaisser, c'est `mobilepay`. Nous n'utilisons ni l'un ni l'autre.
- Le montant est un **entier en devise locale** (XAF ici) : cela coïncide avec la règle FCFA du
  §5, mais c'est une coïncidence heureuse, pas une garantie du prestataire.
- ⚠️ **`"API_ORDER_SUCESSFULL"` s'écrit avec un seul `C`** — faute de frappe présente dans la
  réponse réelle. La recopier telle quelle si on la teste un jour ; ne pas la « corriger ».
- **Pas d'URL de bac à sable distincte** : le même hôte sert les deux, le mode est réglé par
  business côté Tara.

En attendant, `TARA_WEBHOOK_SECRET` (24 caractères minimum) forme un segment imprévisible dans
l'URL de notification. **Ce n'est PAS l'équivalent d'une signature** et ne prétend pas l'être :
c'est ce qu'on peut faire sans la coopération du prestataire.

**Variables d'environnement** : `TARA_API_KEY`, `TARA_BUSINESS_ID`, `TARA_WEBHOOK_SECRET`.
Tant qu'elles sont vides, aucun appel n'est fait et le parcours manuel reste en place.

⚠️ **LES TROIS SONT POSÉES EN LOCAL DEPUIS LE 7 oct. 2026 — ET SUR AUCUN AUTRE
ENVIRONNEMENT.** `.env.local` ne sert qu'à la machine de développement : **la production ne
les voit pas**, et le parcours y reste manuel tant qu'elles ne sont pas sur Vercel.

⚠️ **`TARA_WEBHOOK_SECRET` EST EN `base64url`, ET CE N'EST PAS UN DÉTAIL.** Il voyage dans
`?s=<secret>`. Le base64 ordinaire contient `+`, `/` et `=` : un `+` redevient une **espace**
à la lecture, et le `memeSecret()` de l'Edge Function refuserait un secret pourtant juste —
panne totale que **rien ne signalerait**, puisqu'on répond toujours 200 à Tara. Engendrer
avec `randomBytes(32).toString('base64url')` : 43 caractères, aucun caractère à encoder.

⚠️ **LE SECRET EN PLACE FAIT 24 CARACTÈRES, PAS 43 — mesuré le 21 oct. 2026**, et deux
endroits annonçaient 43 (ce paragraphe et `config.toml`). Ce n'est **pas** un défaut :
`webhookSecret()` exige 24 au minimum, et la forme a été vérifiée **base64url pure, sans
aucun `+` `/` ni `=`** — le piège de l'espace est donc bel et bien écarté. 24 caractères de
base64url valent 144 bits : largement assez. **Le conseil de génération ci-dessus reste le
bon pour un secret NEUF** ; ce qui était faux, c'est de décrire l'existant.

⚠️ **LA MÊME VALEUR DOIT ÊTRE POSÉE DANS L'ENVIRONNEMENT DE L'EDGE FUNCTION.** Deux valeurs
différentes = toutes les notifications refusées, en silence.

##### ⚠️⚠️ AUCUN LIEN TARA N'EST PAYABLE — ET C'EST LE VRAI BLOCAGE. Mesuré le 21 oct. 2026

**Question de l'utilisateur : « est-ce que je peux recevoir les paiements via Tara sans
problème ? »** Mesuré par `POST /transactionlist` sur le compte réel — lecture seule, aucun
lien créé. **Les quatre transactions du compte, sans exception :**

```
XN-PRO-27B3B4    isActive=false   collectionStatus=ERROR     encaisse=0   5 000 F, 8 oct.
product-456      isActive=false   collectionStatus=PENDING   encaisse=0
XN-CTRL-F7CBB0   isActive=false   collectionStatus=PENDING   encaisse=0
XN-CTRL-C399A5   isActive=false   collectionStatus=PENDING   encaisse=0
certified=false  sur le seul vrai lien d abonnement
```

⚠️ **`isActive = false` PARTOUT, ET `totalAmount = 0` PARTOUT : PAS UN FRANC N'A JAMAIS ÉTÉ
ENCAISSÉ.** Et le seul lien d'abonnement réel — Pro à 5 000 F, créé le 8 oct. — porte
`collectionStatus = ERROR`, là où les liens de contrôle à 100 F sont restés `PENDING`.
Contre-épreuve en base : `subscription_payments` est **vide**, et les trois commandes qui
portent des liens Tara (7–8 oct.) sont **toutes encore `pending`**.

⚠️ **CE BLOCAGE EST EN AMONT DE TOUT LE CODE.** Déployer l'Edge Function et poser les
`TARA_*` sur Vercel **ne changerait rien** : le lien qu'on fabriquerait sortirait inactif. Le
webhook n'est donc PAS la première chose à régler — il était jusqu'ici présenté comme le
seul mur, et c'est faux.

⚠️ **CE QUE JE NE PEUX PAS TRANCHER, ET QU'IL NE FAUT PAS DEVINER : POURQUOI.** Ni
`isActive`, ni `collectionStatus`, ni `certified` ne figurent dans la documentation — aucun
des quatre fichiers de `docs/tara-api/` ne les mentionne. Les hypothèses plausibles (compte
marchand non certifié / KYC, aucun collecteur configuré, lien à activer depuis le tableau de
bord) **sont des hypothèses**. Le contrôle qui tranche n'est pas un appel d'API : c'est le
tableau de bord Tara, ou leur support. **Question pour le titulaire du compte, pas pour moi.**

##### ⚠️ LE SECRET DU WEBHOOK EST VISIBLE CHEZ TARA — mais il faut la clé d'API pour le lire

⚠️ **CE TITRE ANNONÇAIT « LE SECRET DU WEBHOOK N'EST PAS SECRET » : c'était mon erreur, pas un
constat.** Corrigé le 21 oct. 2026 quelques heures plus tard, après avoir sondé le bon
endpoint. Le détail et la contre-épreuve suivent — **et un titre faux est pire qu'un titre
absent, parce qu'on le retient sans lire la suite.**

`POST /transactionlist` rend, pour chaque transaction, le **`webHookUrl` complet, secret
inclus**. Constaté le 21 oct. 2026 sur `XN-PRO-27B3B4`.

⚠️⚠️ **J'AI ÉCRIT ICI « quiconque connaît le `businessId` peut lire notre secret » — C'EST
FAUX, ET JE LE CORRIGE LE MÊME JOUR.** J'avais étendu la découverte du 7 oct. (« Tara ne
valide pas `apiKey` »), mesurée sur `/paymentlinks` et `/transactions/status`, à
`/transactionlist` **sans l'éprouver sur CET endpoint**. Mesuré, avec un faux de **même
longueur et même alphabet** pour que seule la valeur diffère :

```
/transactionlist     vraie cle            ACCEPTE — webHookUrl lisible
                     meme FORME, fausse   REFUSE  « API_KEY_IS_NULL »  (24 car.)
                     vraie cle PERMUTEE   REFUSE                       (24 car.)
/transactions/status vraie cle            TRANSACTION_NOT_FOUND
                     meme FORME, fausse   TRANSACTION_NOT_FOUND   <- IDENTIQUES
```

⚠️ **LA CONTRE-ÉPREUVE EST CE QUI REND CE RELEVÉ CONCLUANT** : la **même** fausse clé est
refusée sur un endpoint et acceptée sur l'autre. Sans elle, « refusé » pourrait venir d'un
hoquet de Tara. **`/transactionlist` valide la clé par sa VALEUR, pas par sa forme** — et le
message `API_KEY_IS_NULL` est trompeur, il sort aussi sur une clé non vide mais fausse.

**Ce qui reste vrai, et c'est beaucoup plus étroit :** le secret est stocké en clair chez Tara
et rendu par un appel **authentifié**. Il est donc exposé à qui détient `TARA_API_KEY` — nous,
et Tara. **C'est une frontière de confiance tierce ordinaire, pas une faille.** Le
`businessId` seul ne l'ouvre pas, et `TARA_API_KEY` reste bien un secret.

⚠️ **LA LEÇON EST CELLE DU 7 oct., À L'ENVERS.** Ce jour-là j'avais surévalué une faille faute
d'avoir lu par où arrive la notification ; ici j'ai surévalué une fuite faute d'avoir sondé
l'endpoint dont je parlais. **Un comportement mesuré sur un endpoint ne se transporte pas aux
autres** — cette API le prouve deux fois, puisque deux de ses endpoints traitent la même clé
différemment.

⚠️ **IL RESTE UNE FUITE RÉELLE, ET C'EST LA SEULE : le secret a été imprimé dans une
transcription de session le 21 oct. 2026.** Elle ne vient pas de Tara, elle vient de ma sonde.
**C'est à elle seule le motif de rotation** — pas une faiblesse de conception.

⚠️ **CE QUI TIENT ENCORE, ET C'EST CE QUI SAUVE LA CONCEPTION :** la fonction **ne croit pas
la notification**. Elle rappelle `POST /transactions/status` et exige `SUCCESS`. Un attaquant
qui lit le secret et forge une notification doit donc produire un `productId` **réellement
réglé** — c'est-à-dire payer. La garde utile a toujours été le rappel, jamais le secret.
**Ne pas renforcer le secret en croyant renforcer la sécurité ; c'est le rappel qui protège.**

⚠️ **CE SECRET A ÉTÉ IMPRIMÉ DANS UNE TRANSCRIPTION DE SESSION le 21 oct. 2026**, par une
sonde qui demandait tous les champs de la transaction. **À faire tourner** — bien que, le
point ci-dessus étant établi, la rotation ne protège pas de grand-chose. Les deux copies
doivent bouger ensemble (Vercel + environnement de la fonction).

##### ⚠️ TROIS ERREURS DANS `docs/tara-api/endpoints.md`, mesurées le 21 oct. 2026

Le skill `tara-api-developer` prime sur ce document, mais **l'API réelle prime sur le
skill** :

| `endpoints.md` annonce | Mesuré |
|---|---|
| `/transactionlist` : « la réponse est **un tableau à la racine** (pas d'enveloppe) » | **Faux** — c'est `{ price, transactionList: [...], message? }` |
| `/paid/transactionlist` : « même requête et même forme de réponse » | **Faux** — **HTTP 405**, et du **HTML** en corps. L'endpoint n'accepte pas ce `POST` |
| champs `transactionId`, `amount`, `createdAt` | Réels : `identifier`, `dailyAmount`/`totalAmount`, `creationDate` |

⚠️ **ET UN PIÈGE DE SILENCE, DE LA FAMILLE DU §6.1.** Une fenêtre de pagination trop large
rend **HTTP 200**, un corps **sans champ `status`**, et `transactionList: []` :

```
start=0 size=1,2,3   OK
start=0 size=5       OK — rend les 4
start=0 size=10      message=INVALID_SEARCH_RANGE   transactionList=[]   HTTP 200
```

**La règle d'or n° 1 du skill ne suffit donc pas ici** : tester `res.ok` ou
`status === 'FAILURE'` laisse conclure « ce compte n'a aucune transaction » sur une erreur de
paramètre. **Lire `message` aussi**, et garder `size` petit. Sans effet sur nous aujourd'hui —
aucun code du dépôt n'appelle `/transactionlist` — mais à savoir avant d'en écrire.

##### ⚠️ L'API TARA N'AUTHENTIFIE PAS LA CLÉ — mesuré le 7 oct. 2026

**C'est la découverte la plus lourde de conséquences sur cette intégration.** Essayé avec
l'accord explicite du titulaire du compte, en appelant le VRAI `createPaymentLink()` du dépôt :

```
cle VIDE    + vrai businessId   API_KEY_IS_NULL       refus
vraie cle   + businessId FAUX   BUSINESS_NONEXISTENT  refus
cle BIDON   + vrai businessId   SUCCES — lien de paiement REEL cree
vraie cle   + vrai businessId   SUCCES — lien de paiement REEL cree
```

**Tara vérifie seulement que `apiKey` est NON VIDE.** Sa valeur n'est jamais contrôlée. Le
seul verrou réel est le `businessId`.

⚠️ **CONSÉQUENCE 1 — `TARA_BUSINESS_ID` EST LE SECRET, PAS `TARA_API_KEY`.** Il doit être posé
en **Sensitive** sur Vercel au même titre que la clé, et ne jamais être traité comme un
identifiant public, bien que Tara l'affiche en clair dans son tableau de bord.

⚠️ **CONSÉQUENCE 2 — `TARA_BUSINESS_ID` DOIT ÊTRE TRAITÉ COMME UN SECRET**, en « Sensitive »
sur Vercel au même titre que la clé. Quiconque le connaît peut créer des liens de paiement
sur le compte marchand.

##### ⚠️ J'AI SURÉVALUÉ LA SUITE, ET JE REVIENS DESSUS — même jour, quelques heures après

**Ce paragraphe annonçait une faille exploitable** : commander Entreprise, créer soi-même un
lien Tara à 100 FCFA portant notre référence de commande, le régler, et voir la formule
s'activer. **Ce chemin ne fonctionne pas**, et la raison tient en une ligne de
`reference/webhooks.md` que je n’avais pas encore lue :

> Tara envoie un `POST` sur le `webHookUrl` que tu fournis **au moment de l’initiation du
> paiement** (chaque endpoint d’encaissement prend ce champ).

**L'adresse de notification est portée par la TRANSACTION, pas par le compte.** Le lien d'un
tiers porte donc SON `webHookUrl` : nous ne sommes jamais prévenus, et rien ne s'active.
Atteindre la fonction exige le secret de l'URL.

⚠️ **CETTE PHRASE DISAIT « de 43 caractères » — c'est faux, il en fait 24**, mesuré le
21 oct. 2026 (au-dessus du minimum de 24 exigé par `webhookSecret()`, donc sans défaut).

⚠️ **ELLE DISAIT AUSSI « que personne d'autre n'a », ET J'AI D'ABORD CRU DEVOIR LE CORRIGER —
À TORT.** J'ai annoncé le même jour que le `businessId` suffisait à lire le secret, puis
mesuré que **non** : `/transactionlist` valide `TARA_API_KEY` par sa valeur. Le relevé et sa
contre-épreuve sont plus haut. **La phrase d'origine était donc substantiellement juste** : le
secret n'est lisible que par qui détient la clé d'API. **Ce qui protège réellement reste le
rappel à `/transactions/status`, pas le secret** — cela n'a jamais changé.

⚠️ **J'avais écrit « EXPLOITABLE, NE PAS DÉPLOYER » dans CLAUDE.md, dans le message du commit
`8cc7f1d` et en tête de la fonction, sans avoir vérifié par où la notification arrive.**
C'est l'erreur symétrique de l'assertion qui ne peut pas échouer du §9 : **une alarme qu'on
ne peut pas déclencher ne vaut pas mieux qu'un contrôle qui ne peut pas échouer.** Les deux
viennent de ne pas avoir cherché ce qui rendrait l’affirmation fausse.

##### Ce qui restait VRAI, et que la fonction traite désormais

⚠️ **LE STATUT DE LA COMMANDE N'ÉTAIT PAS REGARDÉ — vrai défaut, sans aucune condition
préalable.** Le lien de paiement d'une commande **annulée** reste payable chez Tara : rien,
de leur côté, ne le désactive. Régler un vieux lien activait donc la formule d'une commande
abandonnée. La fonction exige maintenant `status = 'pending'`.

**Le montant n'était comparé à rien.** Nos propres liens sont tarifés par `priceFor()` côté
serveur, donc cohérents — mais une activation qui ne regarde pas ce qui a été encaissé n'a
aucun filet le jour où le secret fuite, où Tara change de comportement, ou sur un règlement
partiel. C’est de la défense en profondeur, pas un correctif de faille.

⚠️ **`/transactions/status` NE REND AUCUN MONTANT** — lu dans `reference/endpoints.md` :
`{ productId, status, message }`, rien d'autre. Le seul montant disponible est celui de la
notification, et **la charge Mobile Money n'en porte aucun**. D'où la règle retenue :

```
montant PRESENT et inferieur au prix   -> REFUS, journalise en error
montant ABSENT (Mobile Money)          -> on passe
```

Refuser le canal Mobile Money — le plus courant au Cameroun — rendrait l'activation
automatique inutile là où elle sert le plus. Et un montant absent reste acceptable : la
notification est arrivée sur notre URL secrète, donc sur un lien que NOUS avons tarifé.

⚠️ **LA TABLE DES PRIX EST DUPLIQUÉE CÔTÉ DENO**, comme le décodeur, et pour la même raison :
Deno ne peut pas importer `lib/plans.ts`, et `subscription_orders` ne porte aucun montant —
délibérément, puisqu'un montant en paramètre de `start_subscription_order()` permettrait de
se commander Pro à 1 FCFA. **Tout changement de tarif doit être reporté dans la fonction.**
Une divergence vers le BAS accepte un paiement insuffisant ; vers le HAUT elle refuse un
paiement légitime — **et seul le second cas se voit**, parce que le client se plaint.

⚠️ **DEUX LIENS DE PAIEMENT RÉELS ONT ÉTÉ CRÉÉS PENDANT CE CONTRÔLE**, à 100 FCFA, libellés
« Contrôle technique » : `1678061799` (par la clé bidon) et `1767949921`
(réf. `XN-CTRL-F7CBB0`). **Le premier n'était pas prévu** — je m'attendais à ce que la clé
bidon soit refusée. Personne n'est tenu de les régler ; ils peuvent être supprimés côté Tara.

##### Ce que la sonde `/transactions/status` peut prouver — et ce qu’elle ne peut PAS

⚠️ **CETTE SONDE NE VALIDE PAS LA CLÉ D'API, et croire le contraire est le piège.** Mesuré le
7 oct. 2026, avec un `productId` volontairement inexistant :

```
aucune cle                        API_KEY_IS_NULL
cle bidon + businessId inconnu    BUSINESS_NONEXISTENT
vraie cle, sans businessId        BUSINESSID_IS_NULL
cle bidon  + VRAI businessId      TRANSACTION_NOT_FOUND   <-- !!
vraie cle  + VRAI businessId      TRANSACTION_NOT_FOUND
```

**Les deux dernières lignes sont IDENTIQUES.** Tara valide le `businessId`, puis cherche la
transaction — **sans jamais rejeter une clé fausse**. Cette sonde prouve donc deux choses et
une seule de plus :

- ✅ **le `businessId` est reconnu** (`BUSINESS_NONEXISTENT` a disparu) ;
- ✅ **la requête traverse toute la pile** jusqu'à la recherche de transaction ;
- ❌ **la validité de la clé reste INDÉTERMINÉE**, et aucune réponse de cet endpoint ne
  pourra jamais la trancher.

⚠️ **MON SCRIPT DE SONDE A RENDU UN VERDICT FAUX** en concluant « réponse identique à la clé
bidon, donc la clé est refusée ». Le raisonnement supposait qu'une clé bidon serait rejetée ;
elle ne l'est pas. **Un comparateur dont le témoin négatif ne se déclenche jamais ne
discrimine rien** — c'est la famille de l'assertion qui ne peut pas échouer du §9, sous une
autre forme. Lire les messages, pas le verdict.

**Le seul endpoint qui authentifie réellement est `POST /paymentlinks`** : c'est lui qui a
rendu `API_KEY_IS_NULL` le 6 oct. Mais il **crée un lien de paiement** sur le compte marchand
— un effet de bord sur un service tiers. **Ne pas l'appeler sans l'accord explicite du
titulaire du compte.**

⚠️ `siteOrigin()` a quitté `lib/actions/auth.ts` pour `lib/site-origin.ts` : deux copies en
auraient divergé. Elle privilégie `NEXT_PUBLIC_SITE_URL` parce que les en-têtes viennent du
client — un `Host` falsifié détournerait l'adresse du webhook vers un serveur choisi par
l'attaquant.

**Activation après paiement — à la main, par la console SQL :**

```sql
update public.subscriptions
set plan = 'pro', expires_at = current_date + interval '1 month'
where company_id = (select company_id from public.subscription_orders
                    where reference = 'XN-PRO-A3F91C');
update public.subscription_orders set status = 'paid' where reference = 'XN-PRO-A3F91C';
```

**Vérifié contre la base réelle** : commander la formule gratuite refusé · période fantaisiste
refusée · `INSERT` direct d'une commande « payée » refusé (403) · recliquer rend la même
référence · changer de formule en crée une nouvelle et annule l'ancienne · une seule en attente
· se marquer « payée » soi-même : 0 ligne · `DELETE` de ses commandes : 0 ligne · **la formule
reste Découverte après commande**. Et à l'écran, sur 500 px : boutons présents, prix qui suit
la période, référence affichée, instructions présentes quand un canal est configuré et repli
honnête sinon, annulation qui rend le bouton « Choisir ».

#### ⚠️ Ce qui n'existe PAS encore — ne pas le croire

- ⚠️ **LE MULTI-UTILISATEUR N'EXISTE PAS DU TOUT — et ce paragraphe affirmait l'inverse.**
  Il disait « `maxMembers` n'est pas appliqué, rien n'empêche une sixième personne de
  rejoindre une entreprise ». **Le risque est exactement retourné : rien ne permet à une
  DEUXIÈME personne de rejoindre une entreprise.** Constaté le 7 oct. 2026 en relisant
  chaque accès, puis mesuré contre la base réelle :

  ```
  politiques sur company_members   company_members_select        SELECT
                                   company_members_admin_select  SELECT
                                   -- AUCUNE en INSERT, UPDATE ni DELETE
  seul insert du projet entier     create_company_for_current_user (0002:139)
                                   -> le createur, en role owner
  base reelle                      8 entreprises · 8 appartenances
                                   0 entreprise a plusieurs membres · maximum 1
  ```

  Il n'y a **ni invitation, ni Server Action, ni RPC, ni écran** : `company_members` est
  écrite une seule fois dans la vie d'une entreprise, par la fonction qui la crée. Une
  entreprise = son créateur, définitivement. `maxMembers` n'est lu **nulle part** dans le
  dépôt — pas même pour s'afficher.

  ⚠️ **ET LA GRILLE TARIFAIRE VEND POURTANT CET ARGUMENT, EN PRODUCTION.** Relevé sur le
  HTML réellement servi par `www.xn-facture.com` : **« Jusqu'à 5 utilisateurs », 3
  occurrences**, sur la carte Entreprise à **15 000 FCFA/mois**. C'est le contrôle mort du
  §6.1 porté au niveau commercial — la pire variante, puisqu'on en demande le prix.

  ⚠️ **Conséquence à connaître avant de toucher aux rôles :** `company_members.role` existe
  en base et `0011` / `0013` s'en servent pour trouver le `owner` à relancer, mais aucun
  rôle autre que `owner` n'a jamais été écrit. **Un code qui distinguerait `owner` de
  `member` ne serait éprouvé par aucune donnée réelle.**

  **Deux sorties, et c'est une décision produit, pas un correctif :** construire le
  parcours d'invitation (migration, politiques d'écriture, écran, et ALORS le plafond),
  ou retirer la promesse de la grille jusqu'à ce que la fonction existe. **Ne pas
  trancher à la place de l'utilisateur.**
- **Aucun débit automatique.** Pas d'agrégateur, pas de webhook : l'activation est manuelle.
- ~~Aucune relance avant échéance~~ — **FAIT le 17 sept. 2026**, migration 0011. Voir
  « Relance avant échéance » ci-dessous.

#### Badges de la barre latérale — `layout/account-badge.tsx` (17 sept. 2026)

Deux badges au pied de la barre latérale : **Admin** et la **formule payante**.

⚠️ **DEUX badges, parce que ce sont DEUX attributs distincts.** La formule appartient à
l'**ENTREPRISE** — elle s'applique à toute l'équipe, et deux associés ne peuvent pas être l'un
en Pro et l'autre en Découverte. Le rôle d'administrateur appartient à la **PERSONNE**
(`platform_admins` est indexée par `user_id`). Les fondre en un seul aurait laissé croire que
la formule se règle par utilisateur.

⚠️ **Le badge d'administrateur ne vaut PAS un badge de formule, et ne le remplace jamais.**
Être administrateur ne lève aucun plafond : `invoices_quota` s'applique à l'entreprise sans
exception pour qui que ce soit. Afficher « Pro » à un administrateur dont l'entreprise est en
Découverte serait un mensonge que la base démentirait à la sixième facture du mois.

⚠️ **Le plan affiché est le plan EFFECTIF**, résolu par `effectivePlan()` dans
`app/(app)/layout.tsx`. Passer `subscriptions.plan` brut mettrait un badge « Pro » sur un
abonnement expiré — la divergence exacte contre laquelle cette section met en garde.
**Vérifié : à J+1 après l'échéance, le badge de formule disparaît et seul Admin demeure.**

⚠️ **Rien n'est affiché en Découverte** : c'est l'état par défaut, un badge n'y apprendrait
rien et occuperait une place rare.

⚠️ **PIÈGE DE MISE EN PAGE DÉJÀ PAYÉ — les badges ont leur PROPRE rangée.** Posés à côté des
noms, ils prenaient la place dans une barre de 248 px : « Josue Rengou » devenait « Josu… » et
« Atelier Badge » devenait « At… ». **Constaté en capture d'écran, pas supposé** — et c'est
précisément ce que les trois commandes de vérification ne montrent jamais. Un badge qui rend le
nom illisible coûte plus qu'il n'apporte. `pl-12` aligne la rangée sous le texte (36 px
d'avatar + 12 px d'écart).

**Vérifié à l'écran (14 contrôles)** : Pro seul · le libellé suit la formule (Entreprise) ·
Admin apparaît **automatiquement** sans remplacer celui de la formule · **abonnement expiré →
plus de badge de formule, Admin demeure** · Découverte → aucun badge · dans le **tiroir mobile
à 500 px** : tiroir réellement ouvert, deux badges visibles, **ni le nom ni l'entreprise
tronqués** avec « Atelier Nkolo Mobile ».

⚠️ **Piège de test associé :** interroger `querySelectorAll` depuis le document entier trouve
la barre latérale **masquée** (`hidden lg:block`) et fait croire que le tiroir est correct. Il
faut filtrer sur la visibilité réelle (`getBoundingClientRect`), et vérifier que le tiroir s'est
bien ouvert avant de conclure. Le libellé du bouton du tiroir est en `sr-only`, pas en
`aria-label`.

#### Ne pas renouveler — migration 0013 (17 sept. 2026)

⚠️ **LE MOT « RÉSILIER » EST ÉVITÉ PARTOUT, et ce n'est pas de la coquetterie.**
Le mobile money ne sait pas prélever : **il n'existe aucun débit récurrent à
interrompre**. Un bouton « Résilier mon abonnement » laisserait croire à un arrêt immédiat, et
l'accès qui continue jusqu'à l'échéance passerait pour un dysfonctionnement — ou pour un
prélèvement qu'on n'a pas su arrêter. Le bouton dit donc **« Je ne souhaite pas renouveler »**.

Ce que la déclaration fait **réellement** — sans quoi ce serait un contrôle mort (§6.1) :

1. **les relances J-7 et J-1 cessent** — réclamer un paiement à qui a dit non est du
   harcèlement ;
2. **l'écran annonce la date de fin** au lieu de proposer le renouvellement.

⚠️ **`expires_at` N'EST PAS TOUCHÉE.** Ce qui est payé reste dû : quelqu'un qui a réglé douze
mois d'avance et renonce au mois suivant garde son accès jusqu'au terme. Avancer l'échéance
reviendrait à lui reprendre son argent.

⚠️ **La relance J-0 est CONSERVÉE**, même après refus. Elle ne réclame rien : elle constate le
retour en Découverte et rassure sur ce qui est gardé. La supprimer ferait découvrir le plafond
de cinq factures au milieu d'une saisie.

⚠️ **`set_renewal_intent(p_renew)` ne prend PAS d'identifiant d'entreprise**, exactement comme
`request_plan` : elle agit sur celle de l'appelant, il n'y a rien à falsifier. C'est ce qui
permet d'ouvrir cette écriture alors que `subscriptions` n'a **aucune politique d'écriture**.

⚠️ **Le bouton n'est pas en ton `danger` et n'est pas mis en avant.** Rien n'est détruit, et la
décision se défait d'un clic ; un bouton rouge dramatiserait un geste réversible.

**Vérifié contre la base réelle et à l'écran (19 contrôles)** : relance J-7 normale avant ·
déclaration acceptée et enregistrée · **formule toujours Pro et échéance inchangée** · J-7 et
J-1 supprimées · **J-0 envoyée quand même** · retour en arrière accepté, relances reprises ·
refus sur Découverte avec un message **français** lisible à l'écran · `PATCH` direct de
`renewal_declined` et `expires_at` → **0 ligne** · à l'écran sur 500 px : bouton présent et
neutre, confirmation qui explique et dit la réversibilité, état « ne sera pas renouvelée » avec
la date, bouton de reprise.

#### Relance avant échéance — migration 0011 (17 sept. 2026)

Le mobile money ne sait pas prélever : chaque renouvellement est un paiement **manuel**, que
rien ne déclenche. Sans relance, un abonné perdait sa formule un matin sans avoir rien décidé.
**Trois messages** partent désormais : **J-7**, **J-1**, et **J-0**.

⚠️ **TOUT VIT DANS LA BASE, et c'est la conséquence directe d'une règle du projet.** Un
traitement périodique n'a **pas de session** et doit pourtant lire les abonnements de *toutes*
les entreprises. Le faire depuis l'application imposerait `SUPABASE_SERVICE_ROLE_KEY` sur
Vercel — ce que « Déploiement » interdit. Donc : **`pg_cron`** déclenche depuis Postgres,
**`pg_net`** appelle Resend, et la clé d'API dort dans **`vault`**, chiffrée. Aucun secret ne
quitte la base, et Vercel garde ses trois seules variables.

⚠️ **LA CLÉ RESEND N'EST PAS DANS LA MIGRATION**, et ne doit jamais y être — ce dépôt est
public. Elle est déposée à part :

```sql
select vault.create_secret('<la clé>', 'resend_api_key', 'Clé d''API Resend — relances');
```

Sans elle, `send_expiry_reminders()` **n'envoie rien, ne marque rien**, et le signale en
`warning`. Elle ne tombe pas : un déploiement sans coffre ne casse pas la base.

⚠️ **L'idempotence tient sur un index unique `(company_id, kind, expires_at)`**, pas sur du
code. La tâche tourne tous les jours et rien n'empêche qu'elle tourne deux fois. **On RÉSERVE
la ligne avant d'envoyer** : l'insertion sert de verrou, donc deux exécutions simultanées ne
peuvent pas produire deux messages. L'ordre inverse — envoyer puis marquer — enverrait deux
fois au moindre incident entre les deux.

⚠️ **`expires_at` fait partie de la clé**, et c'est ce qui rend le renouvellement gratuit à
gérer : dès que l'échéance change, la nouvelle période porte ses propres relances. Rien à
purger, aucune tâche de nettoyage.

⚠️ **Aucun PRIX dans le SQL.** Le message nomme la formule mais ne chiffre rien : le montant
vit dans `lib/plans.ts`, source unique. L'inscrire aussi en base en ferait une seconde vérité,
et une relance annoncerait un jour un tarif que la caisse ne pratique plus. Le message renvoie
vers `/abonnement`, où le prix est celui qui sera réellement demandé.

⚠️ **Le message J-0 doit RASSURER.** La règle du projet est de redescendre en Découverte,
jamais de fermer — les factures d'un entrepreneur sont sa comptabilité. Le texte dit
explicitement que rien n'est perdu, que tout reste consultable et exportable, et que seule
l'émission redevient plafonnée. Un message alarmant ferait croire à une perte de données qui
n'a pas lieu.

⚠️ **La date est calculée en `Africa/Douala`**, comme `lib/today.ts`. En UTC, la relance
« demain » serait partie le jour même pour qui vit à Douala.

⚠️ **`pg_net` est ASYNCHRONE** : il rend un identifiant, la réponse arrive plus tard dans
`net._http_response`. La fonction ne peut donc pas savoir si l'envoi a abouti. D'où la vue
`subscription_reminders_status`, qui rapproche les deux — sans elle, un échec d'acheminement
serait invisible.

⚠️ **`subscription_reminders` n'a AUCUNE politique d'écriture**, comme partout ici. Lecture
réservée aux administrateurs de plateforme. Une politique d'insertion permettrait à un client
de se déclarer « déjà relancé » et de supprimer ses propres rappels.

**Ne déclenchent PAS de relance**, et c'est vérifié : une formule Découverte · un abonnement
sans échéance · une échéance à J-3 ou tout autre jalon · un abonnement **déjà expiré** depuis
plusieurs jours — relancer au bout de cinq jours ne serait plus une relance, ce serait du
harcèlement · **un abonnement dont le titulaire a déclaré ne pas renouveler** (J-7 et J-1
seulement ; le J-0 part quand même — voir 0013 ci-dessus).

⚠️ **La migration 0013 REMPLACE `send_expiry_reminders()` en entier**, pour une seule ligne de
`where`. C'est le prix de `create or replace` sur une fonction PL/pgSQL : il n'existe pas de
modification partielle. **Toute évolution ultérieure doit repartir de la version de 0013, pas
de celle de 0011** — sinon on réintroduit les relances à quelqu'un qui a dit non.

**Vérifié contre la base réelle, 15 contrôles** : une relance à J-7 · **aucun doublon au
second passage** · J-1 et J-0 distinctes · les quatre cas qui ne doivent rien déclencher ·
retour à la même échéance sans nouveau message · **les trois emails réellement livrés**, sujets
français portant le nom de la formule · **la base constate un HTTP 200 pour chacun** via la vue
· tâche `relances-abonnement` planifiée à `0 7 * * *` et active · relances effacées en cascade
avec l'entreprise.

#### Tarification annuelle — décidée le 14 sept. 2026

**Pro 50 000 FCFA/an, Entreprise 150 000 FCFA/an : dix mois payés pour douze.** Ce n'est pas
une promotion décorative. Le mobile money ne sait pas prélever automatiquement, donc chaque
renouvellement est un paiement **manuel** qui peut ne pas venir : douze occasions de perdre un
client par an contre une seule. La remise coûte moins cher que l'attrition qu'elle évite, et
elle encaisse d'avance.

⚠️ **L'annuel n'est PAS sur la page d'accueil**, seulement dans `lib/plans.ts` et sur
`/abonnement`. Le porter sur la grille publique est une décision commerciale : à valider avec
l'utilisateur avant.

#### ⚠️ Pourquoi la formule n'est PAS une colonne de `companies`

`companies_update` (0003_rls.sql) autorise un membre à modifier **n'importe quelle colonne**
de son entreprise. Une colonne `plan` y aurait été modifiable par son titulaire : un `PATCH`
REST suffisait à s'offrir Pro. Elle vit donc dans `subscriptions`, **sans aucune politique
d'écriture** — même protection que `platform_admins`.

Le seul écrit ouvert au client est `request_plan(p_plan)`, `security definer`, qui n'écrit que
`requested` et **ne prend pas d'identifiant d'entreprise** : elle agit sur celle de l'appelant,
il n'y a rien à falsifier. `requested` n'accorde rien.

**Six tentatives d'élévation, toutes repoussées** (vérifié, pas supposé) : `PATCH plan=pro`
→ 0 ligne · `PATCH expires_at=2099` → 0 ligne · `INSERT` d'une formule → 403 · `INSERT` d'un
faux paiement → 403 · `DELETE` de sa formule → **0 ligne supprimée** · `request_plan('gratuit-
a-vie')` → 400. Après quoi la formule vaut toujours `discovery`.

⚠️ Le `DELETE` renvoie **204 même quand la RLS n'a rien laissé passer** : c'est le
comportement normal de PostgREST, et non une suppression réussie. Pour trancher, exiger
`Prefer: return=representation` et compter les lignes rendues.

#### Le mur qui vient : le webhook

⚠️ **LA ROUTE DU WEBHOOK N'EXISTE PAS — constaté le 6 oct. 2026.** `webhookUrl()`
(`lib/billing-config.ts`) annonce `/api/paiements/tara/<secret>` à Tara depuis la migration
0010, et **`app/api/paiements/` n'a jamais été créé** : une notification serait tombée sur un
404. Avec le domaine faux corrigé le même jour, cela fait **deux** maillons morts sur la même
chaîne, chacun masqué par le repli silencieux vers le mobile money manuel.

**Décodage et vérification sont écrits et éprouvés** — `lib/payments/tara-webhook.ts` :

- `lireNotification()` absorbe les **trois** formes de charge (28 contrôles contre les exemples
  réels de la documentation) ;
- `verifierPaiement()` interroge `POST /transactions/status`. **Vérifié en direct contre l'API
  réelle** : sans clé comme avec une clé bidon, elle rend `{ok:false, reason:'refus-ERROR'}` —
  un refus n'est jamais pris pour un succès.

⚠️ **LE PIÈGE DE LA FORME C.** La charge Mobile Money ne porte **ni `productId` ni `amount`**,
or `productId` EST notre référence de commande. Sur ce canal — le plus courant au Cameroun —
**la notification seule ne permet de rapprocher aucune commande**. Le décodeur rend donc `null`
plutôt qu'un `0` ou une chaîne vide, pour que l'appelant soit obligé d'en tenir compte.

⚠️ **La déduplication se fait sur `paymentId`, pas sur `productId`** — c'est le seul champ
présent dans les trois formes. `subscription_payments` porte déjà
`unique (provider, provider_reference)`.

⚠️ **CE QUI MANQUE EST L'ÉCRITURE, et c'est un choix d'architecture, pas du code.** Un webhook
n'a pas de session, et `subscriptions` n'a **aucune politique d'écriture**. La sortie documentée
est une **Edge Function Supabase**, qui détient `service_role` dans son propre environnement —
`service_role` ne doit pas aller sur Vercel (voir « Déploiement »).

⚠️ **Le jeton de gestion ne peut PAS la déployer** : mesuré le 6 oct. 2026, la création répond
`403 Missing required permission(s): edge_functions_write`. La lecture passe (`GET /functions`
→ `[]`, aucune fonction n'existe). Il faut donc **`edge_functions_write` sur le jeton**, ou un
`supabase functions deploy` par le titulaire du compte.

**La fonction est ÉCRITE — `supabase/functions/tara-webhook/index.ts` — mais NON DÉPLOYÉE**,
donc **jamais exécutée, jamais éprouvée**. À lire comme une proposition, pas comme du code
vérifié.

⚠️ **`webhookUrl()` POINTE DÉSORMAIS SUR SUPABASE**, plus sur notre domaine :
`<projet>.supabase.co/functions/v1/tara-webhook?s=<secret>`. Le paramètre `origin` est conservé
mais inutilisé — `returnUrl`, lui, ramène toujours chez nous.

⚠️ **`verify_jwt` DOIT ÊTRE DÉSACTIVÉ**, et c'est le piège principal. Par défaut Supabase
exige un JWT sur une Edge Function. Tara n'en a aucun : **toutes les notifications seraient
refusées en 401 sans que rien ne le signale chez nous** — la formule resterait fermée après
un paiement encaissé.

**Le réglage vit dans `supabase/config.toml`**, créé le 7 oct. 2026 :

```toml
project_id = "tpzmmgcfpnsysaghdqrx"

[functions.tara-webhook]
verify_jwt = false
```

⚠️ **CE N'EST PAS ÉQUIVALENT À `--no-verify-jwt`, et le choix est délibéré.** Le drapeau doit
être retapé à **chaque** déploiement : un seul `supabase functions deploy` lancé sans lui
remet la vérification, et la panne est **silencieuse**. Le fichier, lui, est versionné — le
réglage survit à qui déploie et depuis où. La documentation Supabase le dit dans ces termes :
« This ensures your function configurations are consistent across all environments and
deployments. »

⚠️ **CE `config.toml` EST VOLONTAIREMENT MINIMAL, et NE DOIT PAS être régénéré par
`supabase init`.** Ce projet n'utilise pas la CLI pour sa base : les vingt migrations ont
été appliquées en SQL direct et `supabase_migrations.schema_migrations` n'existe pas. Un
fichier complet déclarerait une pile locale que personne ne fait tourner, et inviterait à des
commandes `supabase db` qui se compareraient à un registre inexistant.

⚠️ **LE JETON DE GESTION A BESOIN DE DEUX PERMISSIONS, pas une** — mesuré le 7 oct. 2026 :

```
POST /v1/projects/<ref>/functions   403  Missing permission: edge_functions_write
POST /v1/projects/<ref>/secrets     403  Missing permission: edge_functions_secrets_write
GET  /v1/projects/<ref>/secrets     200  []   (la LECTURE passe deja)
```

La seconde est facile à oublier : sans elle, la fonction se déploie mais n'a **aucune**
variable d’environnement, donc elle refuse tout en silence.

⚠️ **IL EN FAUT QUATRE, ET LA LIGNE « la LECTURE passe deja » NE VAUT PLUS — remesuré le
21 oct. 2026 sur le jeton courant** :

```
GET /v1/projects/<ref>/functions   403  Missing: edge_functions_read
GET /v1/projects/<ref>/secrets     403  Missing: edge_functions_secrets_read
```

Ce n'est **pas** une régression : c'est la conséquence directe du conseil « tout sur `None`
sauf `Database` » suivi à la lettre lors du renouvellement. Le relevé du 7 oct. décrivait un
jeton plus ouvert. **Pour déployer et vérifier, il faut donc les quatre** —
`edge_functions_write`, `edge_functions_secrets_write`, et les deux `..._read` sans lesquels
on ne peut même pas constater ce qu'on vient de poser. Ou un `supabase functions deploy` par
le titulaire du compte.

⚠️ **SEULES LES TROIS `TARA_*` SONT À POSER.** `SUPABASE_URL` et
`SUPABASE_SERVICE_ROLE_KEY` — les deux autres noms que la fonction lit — sont **injectées
par Supabase** dans toute Edge Function. C'est précisément ce qui fait de l'Edge Function la
bonne sortie : `service_role` y vit sans jamais toucher Vercel, ce que « Déploiement »
interdit. **À confirmer au premier déploiement réel** : tant que la fonction n'a pas tourné,
c'est une lecture de la documentation de Supabase, pas une mesure.

⚠️ **`supabase/functions` est EXCLU de `tsconfig.json`.** Le fichier tourne sur **Deno**, avec
des globales qui n'existent pas dans l'application ; sans cette exclusion, `**/*.ts` le ferait
échouer à la compilation de Next.

⚠️ **CONSÉQUENCE : `npx tsc --noEmit` NE VOIT PAS CE FICHIER**, et la chaîne de vérification
habituelle le laisse donc passer quoi qu'il contienne. **Le contrôler à part**, ce qui a
attrapé un vrai bug le 7 oct. 2026 :

```bash
npx tsc --noEmit --skipLibCheck --target es2022 --module esnext \
  --moduleResolution bundler --lib es2022,dom \
  supabase/functions/tara-webhook/index.ts
```

**Ce qu'il a trouvé :** ma garde sur le montant déclarait `const attendu`, **nom déjà pris
dans le handler par le secret du webhook**. La comparaison portait donc sur une chaîne
(`TS2365: Operator '<' cannot be applied to types 'number' and 'string'`). Déployée telle
quelle, elle aurait refusé ou accepté au hasard. **À rejouer après toute modification de
cette fonction** — c'est le seul filet qu'elle ait.

⚠️ **LE DÉCODEUR EST DUPLIQUÉ, et c'est subi.** Deno ne peut pas importer
`lib/payments/tara-webhook.ts`. **Toute correction à l'un doit être reportée à l'autre** — la
version Next est celle qui porte les 28 contrôles.

⚠️ **L'ORDRE DES ÉCRITURES N'EST PAS INDIFFÉRENT.** Le paiement est journalisé **avant**
l'activation : si l'insertion est refusée par `unique (provider, provider_reference)`, le
message a déjà été traité et on s'arrête. L'ordre inverse prolongerait l'abonnement une fois
par renvoi — et Tara autorise les renvois manuels.

⚠️ **L'échéance est prolongée depuis L'ÉCHÉANCE EN COURS, pas depuis aujourd'hui.** Renouveler
une semaine avant le terme ferait sinon perdre cette semaine : on paierait pour se faire retirer
du temps.

⚠️ **On répond 200 à Tara même sur refus.** Ils ne retentent jamais : un 4xx ne provoquerait
aucun renvoi, il perdrait seulement l'événement. Le motif reste dans le journal de la fonction.

##### ⚠️ MAIS LE HANDLER EST SYNCHRONE, ET LA RÉFÉRENCE PRESCRIT LE CONTRAIRE — 21 oct. 2026

Trouvé en confrontant `docs/tara-api/webhooks.md` au code, et non en relisant ce document.
La référence est explicite : *« Réponds `2xx` **immédiatement**, puis traite en asynchrone.
Un handler lent fait échouer la livraison. »* **Notre fonction fait tout avant de répondre** —
mesuré sur le fichier :

```
1 appel a Tara /transactions/status     AbortSignal.timeout(15000)
5 aller-retours PostgREST               AUCUN delai borne
puis seulement le 200
```

⚠️ **ET TARA NE RETENTE JAMAIS.** Une livraison perdue, c'est donc un abonnement **encaissé**
dont la formule reste **fermée**, et **rien chez nous ne le signalerait** — exactement la
famille du repli muet payé le 6 oct. sur le domaine faux.

⚠️ **CE QUI EST INCONNU, ET QU'IL NE FAUT PAS DEVINER : le budget de livraison de Tara.** Il
n'est documenté nulle part (`webhooks.md` dit qu'un handler lent échoue, sans jamais chiffrer
le seuil). **On ne peut donc PAS affirmer qu'on le dépasse** — seulement que notre marge
n'est bornée nulle part, les cinq appels PostgREST n'ayant aucun délai. Écrire « la fonction
est trop lente » serait inventer un chiffre ; écrire « tout va bien » serait pire.

**Trois sorties, à trancher le jour du déploiement :**

1. **Borner les cinq `rest()`**, comme l'appel à Tara l'est déjà. Le moins coûteux, et utile
   quoi qu'il arrive.
2. **Répondre 200 d'abord**, puis traiter — ce que la référence demande. ⚠️ Mais cela
   **retire le seul endroit où un refus est visible** : aujourd'hui le motif part au journal
   avant la réponse. À ne pas faire sans décider où le refus devient observable.
3. **Utiliser `/resend-webhook`** — un `productId`, et Tara rejoue. ⚠️ **C'est le filet
   existant, et nous ne l'employons pas**, ni même ne savons détecter qu'une notification a
   manqué. Depuis le 21 oct., l'octroi manuel de `/admin` est une seconde marche arrière.

⚠️ **CE QUI A ÉTÉ CONFRONTÉ ET QUI EST CONFORME, pour ne pas le revérifier** : `status`
comparé en majuscules avec repli (jamais de liste fermée sans *fallback*) · déduplication sur
`paymentId` et non `productId` · `amount` parsé depuis une **chaîne**, en tolérant aussi un
nombre · `/transactions/status` comme vérification, **aucun HMAC inventé** ·
`Authorization: Bearer` **et** `apiKey` dans le corps, dans les deux copies qui appellent
l'API · `webHookUrl` en HTTPS.

⚠️ **`reference/` DU SKILL N'EST TOUJOURS PAS SYNCHRONISÉ — revérifié le 21 oct. 2026** : le
dossier installé ne contient que `SKILL.md`. Les quatre fichiers de `docs/tara-api/` restent
la seule source. **Les relire, et non relire ce document.**

⚠️ **L'idempotence tient sur `unique (provider, provider_reference)`**, dans
`subscription_payments` — pas dans le code applicatif. Un webhook est rejoué.

⚠️ **Le mobile money ne sait pas prélever automatiquement.** L'abonnement est donc à
renouvellement **manuel** : une période payée, un accès jusqu'à une date, une relance avant
échéance (Resend est déjà branché). À l'expiration, **redescendre en Découverte, jamais
fermer** : les factures d'un entrepreneur sont sa comptabilité.

**Prestataires pour le Cameroun** : prendre un agrégateur (CamPay, Fapshi, Monetbil, Tranzak,
CinetPay) plutôt que les API MTN et Orange séparément — un seul contrat, un seul format.
Ordre de grandeur des frais : 1,5 à 2,5 %, soit 100 FCFA sur un abonnement Pro.

⚠️ **`/inscription` est devenue DYNAMIQUE** (elle était statique). Elle lit `?plan=` côté
serveur. C'est délibéré, et meilleur que l'alternative : `useSearchParams` aurait imposé un
`<Suspense>`, et le formulaire n'aurait plus existé qu'après hydratation — exactement ce qui
vide le HTML statique de `/connexion`.

### Espace administrateur de plateforme — `/admin`

Vue transversale de **toutes les entreprises**, en lecture seule **sauf deux exceptions
nommées** — les témoignages (0016) et la formule d'une entreprise (0022) : chiffres de la
plateforme, liste des entreprises avec leurs volumes, comptes avec dernière connexion, et
journal d'activité.

**L'accès est appliqué par la BASE, pas par l'interface.** Migration `0004_admin.sql` :
table `platform_admins`, fonction `is_platform_admin()`, et **huit politiques
`*_admin_select` AJOUTÉES** — aucune politique existante n'est modifiée. Trois raisons, toutes
importantes :

- l'isolation entre entreprises reste exactement ce qu'elle était, et une relecture du fichier
  montre d'un coup d'œil ce qui a été ajouté ;
- `invoice_items_all` et `quote_items_all` sont des politiques `for all` : y glisser
  `or is_platform_admin()` aurait ouvert **l'écriture** en même temps que la lecture ;
- aucune politique d'insertion, de mise à jour ou de suppression n'est accordée à un
  administrateur. **La clé `service_role` reste inutilisée** et absente de Vercel.

**Vérifié après migration** : un compte ordinaire ne voit toujours qu'une entreprise, un
client, une facture et trois lignes ; il ne voit pas la liste des administrateurs ; ses
écritures croisées touchent zéro ligne ; l'écriture dans le journal et l'auto-promotion sont
refusées en 403.

#### Octroyer une formule depuis `/admin` — migration 0022 (21 oct. 2026)

Demande de l'utilisateur : *« que je puisse, depuis mon compte administrateur, octroyer une
nouvelle formule à un client qui est par exemple à Découverte, le faire passer à Pro ou à
Entreprise »*. Une colonne **Formule** dans le tableau des entreprises, cliquable, qui ouvre un
dialogue : formule, durée, confirmation.

⚠️ **CETTE CAPACITÉ EXISTAIT DÉJÀ — 0022 la sort de la console SQL, il ne l'invente pas.**
CLAUDE.md documente depuis le 9 sept. 2026 la procédure manuelle d'activation après paiement :
un `update` sur `subscriptions`, un autre sur `subscription_orders`. **Le risque n'augmente
donc pas**, il se déplace d'un endroit sans trace vers un endroit qui en laisse une. C'est la
réponse à la question « est-ce que cela alourdit le code ? » : le poids en lignes est modeste,
et ce qui comptait vraiment était ailleurs — voir les trois points ci-dessous.

##### ⚠️ LA DÉCISION « LECTURE SEULE » DU §8 EST ROUVERTE, pour la DEUXIÈME fois

0016 l'avait rouverte pour les **seuls** témoignages, avec cet avertissement : « ne pas en
faire un précédent — pour une facture, une formule ou un journal, la réponse est tout autre ».
**C'est précisément une formule.** La décision est reprise **par l'utilisateur, explicitement**,
et elle reste bornée :

- **aucune politique RLS d'écriture n'est ajoutée** sur `subscriptions` — la table reste sans
  `insert`, `update` ni `delete` **pour qui que ce soit**, administrateur compris ;
- le seul chemin est `admin_set_plan()`, `security definer`, dont la garde
  `is_platform_admin()` est **à l'intérieur** ;
- `platform_admins`, `subscription_payments`, `subscription_orders`, `subscription_reminders`
  et `activity_log` restent sans aucune écriture possible depuis l'interface.

⚠️ **POURQUOI PAS UNE POLITIQUE RLS.** Un `update … using (is_platform_admin())` laisserait un
administrateur écrire **n'importe quelle colonne, sur n'importe quelle ligne, par un simple
`PATCH` REST** — une échéance en 2099, ou `requested` réécrit pour brouiller la piste. Une
fonction ne peut faire que ce qu'elle fait : trois écritures nommées, bornées, journalisées.

##### Le bandeau de l'écran disait « Cet espace n'écrit rien » — il est corrigé

⚠️ **LE LAISSER AURAIT ÉTÉ LE §6.1 SOUS SA FORME LA PLUS TRAÎTRE** : non pas un bouton qui ne
fait rien, mais **un écran qui nie ce qu'il fait**. Il annonce désormais « Presque tout est en
lecture seule » et nomme les deux exceptions. **Toute nouvelle ouverture d'écriture doit
repasser par cette phrase.**

##### Prolonger ou repartir — la règle, et pourquoi elle dépend du changement de formule

```
meme formule, echeance encore valable   -> PROLONGE depuis l echeance
formule differente, ou echeance passee  -> REPART d aujourd hui
Decouverte                              -> echeance EFFACEE, duree ignoree
```

C'est la règle déjà retenue pour le webhook Tara : renouveler une semaine avant le terme ferait
sinon **perdre cette semaine** — on paierait pour se faire retirer du temps. À l'inverse,
prolonger un Pro expiré depuis trois mois offrirait ces trois mois, et prolonger un Pro en
cours par du Entreprise **surclasserait gratuitement la période déjà payée**.

⚠️ **L'ÉCRAN AFFICHE L'ÉCHÉANCE RENDUE PAR LA BASE, jamais une date recalculée côté client.**
Refaire ce calcul dans le dialogue produirait un jour une date affichée qui n'est pas celle
qui est enregistrée.

##### Ce qui n'est volontairement PAS fait

⚠️ **AUCUNE ÉCRITURE DANS `subscription_payments`.** Le réflexe serait « on active, donc on a
été payé » — et ce serait faux. Cette table journalise de l'argent **réellement encaissé**,
avec son montant, son canal et sa référence de prestataire. Un octroi peut suivre un virement,
un geste commercial, une correction ou un essai : y inscrire un montant inventé polluerait la
seule source du chiffre d'affaires réel. **Le dialogue le dit à l'écran**, pour qu'un
administrateur ne croie pas avoir mis son chiffre d'affaires à jour. La trace est dans
`activity_log`, à sa place.

⚠️ **AUCUNE RÈGLE D'EXPIRATION NOUVELLE — elle existe déjà en TROIS exemplaires** :
`effectivePlan()`, `enforce_invoice_quota()` (0007/0008) et `plan_effectif()` (0021). 0022
**pose** une échéance, elle ne décide jamais si une formule est expirée ; et `/admin` affiche
la formule **effective** en passant par `effectivePlan()`. Un quatrième exemplaire aurait
garanti la divergence.

⚠️ **LA COMMANDE N'EST SOLDÉE QUE SI ELLE PORTE LA MÊME FORMULE.** L'index unique partiel de
0009 garantit au plus **une** commande en attente par entreprise — mais rien ne dit qu'elle
porte la formule octroyée. Octroyer Pro en marquant « payée » une commande Entreprise écrirait
une contre-vérité dans la seule table qui trace les intentions d'achat.

⚠️ **LE CHAMP « Durée » DISPARAÎT POUR DÉCOUVERTE**, il n'est pas grisé. Il ne serait pas
seulement inutile, il serait **mensonger** : la formule gratuite n'a pas d'échéance, et la base
ignore la valeur. §6.1, pas de contrôle mort.

⚠️ **UN SEUL DIALOGUE, piloté par la ligne sélectionnée** — une modale par ligne en monterait
autant qu'il y a d'entreprises. Même règle que la confirmation de suppression et le dialogue
d'encaissement. Il se réinitialise à chaque ouverture sur l'état **réel** de l'entreprise :
sans cela, octroyer Pro à une société puis ouvrir la suivante proposerait Pro par défaut, et un
clic distrait changerait la formule de quelqu'un qui n'avait rien demandé.

**Éprouvée en base, 13 sondes AVEC leurs témoins négatifs, dans une transaction ANNULÉE** —
aucune donnée réelle touchée :

```
A. compte ordinaire -> business   REFUSE 42501 « Reserve aux administrateurs »
B-E. formule / 99 mois / 0 mois / entreprise inconnue   REFUSES
F. remise a Decouverte            echeance EFFACEE
G. Decouverte -> Pro 1 mois       aujourd hui + 1 mois
H. Pro + 1 mois (meme formule)    PROLONGE 11-21 -> 12-21
I. Pro -> Entreprise 1 mois       REPART d aujourd hui
J. commande Pro / octroi Entreprise   reste EN ATTENTE
K. commande Pro / octroi Pro          SOLDEE
L. journal     6 lignes, actor_id = l administrateur
M. paiements   0 ligne, INCHANGE
ACL   {postgres, authenticated, service_role} — aucune entree nue
```

⚠️ **SANS LE TÉMOIN « compte ordinaire », LES QUATRE REFUS NE PROUVERAIENT RIEN** : une
fonction qui refuserait tout le monde rendrait exactement les mêmes verdicts.

**Et le parcours RÉEL, par un vrai clic, 18 contrôles** — compte et entreprise **jetables**,
l'octroi portant sur **l'entreprise jetable et jamais sur un client réel** :

```
/admin          l ancien bandeau « n ecrit rien » a DISPARU
                la colonne « Formule » existe · la ligne dit « Decouverte »
dialogue        vise la BONNE entreprise · annonce la formule actuelle
                dit qu AUCUN paiement n est inscrit
                le champ « Duree » APPARAIT pour une formule payante
octroi          « Pro jusqu au 21 nov. 2026 »
LA BASE         pro / 2026-11-21 — exactement la date attendue
journal         status=pro · granted_by_admin=true · acteur = l administrateur
contre-epreuve  0 paiement inscrit
RECHARGEMENT    la ligne dit « Pro -> 21/11/2026 »
500 px          aucun debordement
menage          administrateur REVOQUE EN PREMIER · 9 entreprises, 9 comptes,
                0 orpheline, 0 journal orphelin, un seul administrateur — le vrai
```

⚠️ **UN PREMIER PASSAGE A ÉCHOUÉ À LA CONNEXION, PAS SUR L'OCTROI — et il faut savoir lire
ça.** L'attente du formulaire a expiré : `/connexion` n'a **rien dans son HTML statique**
(`useSearchParams` impose un `<Suspense>`), le formulaire n'existe qu'après hydratation. Le
second passage, script identique, est passé de bout en bout. **Lire à QUELLE étape un test
échoue avant d'incriminer le changement qu'on vient de faire** — et une attente sans
diagnostic fait accuser le produit : celle-ci rend désormais l'URL et un aperçu de la page.

⚠️ **CE RELEVÉ EST LOCAL.** Le §3 est formel : un `build` vert et un serveur local qui répond
ne prouvent rien sur Vercel. **À rejouer en production** — `SITE=https://www.xn-facture.com`.

#### Entreprise se sépare de Pro, et les paiements reçus se saisissent — 21 oct. 2026

Deux demandes de l'utilisateur, après l'explication de 0022 : *« Oui sépare »* et *« un endroit
où le saisir »*.

##### L'export comptable — la SEULE chose qui sépare Entreprise de Pro

⚠️ **LES DEUX FORMULES ÉTAIENT FONCTIONNELLEMENT IDENTIQUES**, et la carte à 15 000 FCFA
vendait « Export comptable » **sans aucune implémentation** depuis le 7 oct. Deux sorties
existaient : livrer, ou retirer la promesse. **L'utilisateur a choisi de livrer**, après une
question posée explicitement — l'autre promesse, « Jusqu'à 5 utilisateurs », demandait une
phase entière (migration, politiques d'écriture, invitation, écran, rôles qu'aucune donnée
réelle n'a jamais éprouvés) et **reste affichée « à venir ».**

⚠️ **LA GARDE DE FORMULE EST APPLICATIVE, ET ELLE NE PEUT PAS ÊTRE AILLEURS — ne pas y lire un
relâchement de la règle de 0007.** Cette règle vise les **écritures** : un plafond qu'on saute
d'un `PATCH` REST n'est pas un plafond, d'où le déclencheur en base. Un export est une
**LECTURE des propres factures de l'appelant**, que la RLS lui accorde déjà et qu'il peut
consulter écran par écran. Contourner la garde ne donnerait accès à **rien de nouveau**,
seulement à une mise en forme. Il n'y a aucune écriture à verrouiller, et inventer une table
pour en créer une serait pire que le mal.

⚠️ **LA RÈGLE VIT DONC EN DEUX EXEMPLAIRES**, comme pour le papier à en-tête : `/factures`
décide de l'**affichage** (bouton réel ou lien verrouillé), `/api/comptabilite/export` décide
de l'**accès**. Les deux passent par `effectivePlan()` — un abonnement Entreprise **expiré**
vaut Découverte, sans quoi la seule fonction qui justifie l'écart de prix n'expirerait jamais.

⚠️ **402 ET NON 403.** Ce n'est pas un refus de droit, c'est une fonction qui existe et qu'il
faut souscrire. Le code le dit, et le bouton peut donc proposer `/abonnement` plutôt qu'un
cul-de-sac. Hors formule, le bouton est **remplacé par un lien**, ni grisé (contrôle mort,
§6.1) ni masqué (cacher une fonction qu'on VEND).

**Trois décisions de contenu, qui sont des décisions comptables :**

- ⚠️ **LES BROUILLONS SONT EXCLUS, LES ANNULÉES NON.** Un brouillon n'a pas de numéro : ce
  n'est pas une pièce comptable, c'est une intention. Une annulée **garde son numéro**, et la
  séquence `FAC-AAAA-NNNN` doit rester continue — l'omettre creuserait un trou que le
  comptable lirait comme une facture manquante.
- ⚠️ **ON EXPORTE LE STATUT STOCKÉ, PAS L'AFFICHÉ.** `deriveStatus` replie `partially_paid`
  sur « Envoyée » — dette assumée, défendable à l'écran où ce qui compte est le reste dû.
  **Pour un comptable, c'est faux.** Symétriquement « en retard » n'y figure pas : c'est un
  statut dérivé d'une date, qui changerait tout seul entre deux exports du même exercice.
- ⚠️ **LES MONTANTS SORTENT EN ENTIERS NUS, sans espace ni symbole.** `formatMoney` produit
  « 1 192 500 FCFA » avec une espace fine insécable : lisible à l'écran, **inutilisable dans
  un tableur**, qui y verrait du texte et refuserait d'additionner.

⚠️ **LA MÉCANIQUE CSV A ÉTÉ EXTRAITE DANS `lib/csv.ts`.** Elle vivait privée dans
`lib/admin/company-export.ts` ; la recopier aurait garanti qu'un jour l'un des deux fichiers
s'ouvre proprement dans Excel et pas l'autre — ou, bien pire, **qu'un seul des deux reste
protégé contre l'injection de formules**. Les deux exports la partagent désormais, et rien
d'autre : ils ont deux publics distincts.

##### Enregistrer un paiement reçu — migration 0023

0022 n'écrivait **rien** dans `subscription_payments`, délibérément : un octroi peut suivre un
virement, un geste commercial, une correction ou un essai, et inventer un montant polluerait
la seule source du chiffre d'affaires réel. **Conséquence signalée à l'utilisateur, et qu'il a
voulu combler : l'argent réellement reçu par mobile money n'était tracé nulle part.**

La règle ne change pas, elle se précise : **ce n'est plus le logiciel qui devine un montant,
c'est l'exploitant qui déclare ce qu'il a reçu.** La saisie est **facultative et repliée par
défaut** — un octroi sans versement reste parfaitement légitime.

⚠️ **FONCTION SÉPARÉE, ET NON UN PARAMÈTRE DE PLUS SUR `admin_set_plan`.** Ajouter des
paramètres à une fonction qui en a déjà un à valeur par défaut crée une **surcharge** : deux
fonctions de même nom, et tout appel devient ambigu. C'est le piège évité en 0006.

⚠️ **LE PAIEMENT S'ENREGISTRE AVANT L'OCTROI, et l'ordre n'est pas indifférent.** C'est la
règle déjà retenue pour le webhook Tara : si l'insertion est refusée par
`unique (provider, provider_reference)`, ce versement a déjà été traité — et on s'arrête
**avant** de prolonger une seconde fois. L'ordre inverse prolongerait l'abonnement une fois
par saisie en double, et c'est la saisie en double qu'on cherche à attraper.

⚠️ **LA RÉFÉRENCE EST OBLIGATOIRE, et ce n'est pas de la paperasse** : c'est elle qui porte
l'idempotence. Une référence vide rendrait la contrainte inopérante.

⚠️ **`period_start` ET `period_end` RESTENT NULLES.** La période est portée par
`subscriptions.expires_at`, que `admin_set_plan` calcule. La recopier ici en ferait une
seconde vérité.

⚠️ **`provider = 'manuel'`.** Le jour où Tara encaissera, ses lignes porteront
`provider = 'tara'` : les deux sources resteront distinguables dans le même journal.

##### Vérifié EN PRODUCTION — 27 contrôles, 0 échec

```
MARQUEUR        « Export comptable de vos factures » servi par www.xn-facture.com
contre-epreuve  « 5 utilisateurs » toujours annonce « a venir »
Decouverte      le lien VERROUILLE est servi · il OUVRE vers /abonnement
                le bouton d export est ABSENT · la route refuse en 402
                le refus nomme la formule qu il faut, en francais
paiement        enregistre · MEME reference -> REFUSEE, message dedie
                1 seule ligne, 15 000 FCFA
octroi          Entreprise jusqu au 2026-11-21
Entreprise      le VRAI bouton est servi · plus de lien verrouille
le FICHIER      200 · text/csv · nom date et nomme · EF BB BF · CRLF
                13 colonnes · UNE facture (le brouillon est EXCLU)
                1000000 / 192500 / 1192500 — entiers SOMMABLES
/admin          bandeau juste · colonne Formule servie
menage          administrateur revoque EN PREMIER · 9/9 · 0 orpheline
                0 journal orphelin · 0 paiement · le vrai admin seul
```

⚠️ **UN CONTRÔLE A ÉCHOUÉ AU PREMIER PASSAGE, ET C'ÉTAIT MON ASSERTION — PAS LE PRODUIT.**
« Le lien verrouillé est servi » cherchait `Export comptable — formule Entreprise` d'un bloc.
**React SSR insère `<!-- -->` entre deux nœuds de texte adjacents**, et ce libellé est coupé
par `{planByCode('business').name}` : la chaîne entière n'existe donc jamais dans le HTML, sur
une page parfaitement correcte. **Normaliser avant de comparer** (`replace(/<!--\s*-->/g, '')`)
— c'est le piège de l'espace fine insécable des montants, sous un autre caractère. Et le
diagnostic a été **ajouté avant de corriger**, pour prouver l'hypothèse au lieu de relâcher
l'assertion jusqu'à ce qu'elle passe.

#### Cinq défauts de 0022/0023 corrigés — 23 oct. 2026

Trouvés par une revue du code livré le 21 oct., **chacun vérifié sur pièces
avant d'être corrigé** — plusieurs constats de revue se révèlent faux, et on ne
corrige pas sur parole.

⚠️ **1. L'EXPORT COMPTABLE EMPORTAIT LES BROUILLONS — le plus grave, parce
qu'il sort de l'entreprise.** `isAccountable` ne testait que `number !== null`,
sur la foi de « un brouillon n'a pas de numéro ». **C'est faux** :
`setInvoiceStatusAction` n'attribue un numéro que dans le sens
`status !== 'draft' && number === null` et **conserve** celui qui existe. Donc
une facture **repassée en brouillon** partait chez le comptable, étiquetée
« Brouillon » — précisément ce que l'en-tête du fichier jure d'éviter. Le
statut STOCKÉ est désormais le juge.

⚠️ **2. « 5000,50 » ÉTAIT ENREGISTRÉ 500 050 FCFA.** `montant.replace(/[^0-9]/g,
'')` effaçait la virgule au lieu de la refuser : **cent fois trop**, en
silence, dans la seule table qui porte le chiffre d'affaires réel. Le §5 pose
que le FCFA n'a pas de centimes — une décimale n'est donc pas une imprécision
à arrondir, c'est une saisie à REFUSER. `francsSaisis()` accepte les
séparateurs de milliers (« 5 000 », « 5.000 », l'espace fine U+202F que produit
`formatAmount`) et refuse toute décimale. **17 contrôles dont 10 en
contre-épreuve.**

⚠️ **3. LE PANNEAU DE VERSEMENT S'AFFICHAIT POUR DÉCOUVERTE**, alors que le
champ « Durée » disparaît pour exactement cette raison. On pouvait donc
inscrire un encaissement en regard d'une formule **gratuite**. **Et le masquer
ne suffisait pas** : la réinitialisation ne s'exécute qu'au changement
d'ENTREPRISE (`[company]`), pas de formule — cocher sur Pro puis basculer sur
Découverte laissait le versement partir. **La validation tranche aussi**
(`avecPaiement && !gratuit`).

⚠️ **4. UN 402 « RÉSERVÉ À ENTREPRISE » ÉTAIT SERVI À UN CLIENT QUI PAIE.**
`getSubscription` ignorait son `error` : une lecture qui n'aboutit pas rendait
le repli `discovery`, et l'export comptable refusait — poliment, correctement
formulé, **et faux**. C'est le défaut du 8 oct. à l'identique : un échec et une
absence rendus de la même forme. D'où `readFailed?: true` sur `Subscription`,
et **503 au lieu de 402** sur la route. ⚠️ **On ne LÈVE pas** :
`getSubscription` sert la coquille applicative, une exception emporterait toute
l'application pour un badge de formule.

⚠️ **5. CHAQUE VERSEMENT S'AFFICHAIT « ? → ? » AU JOURNAL.** 0023 écrit
`entity = 'subscription'` comme 0022, mais ses `details` portent
`{ payment, amount, channel, reference, plan }` — **ni `previous_status` ni
`status`**. `resume()` les lisait quand même et `parsePlan(undefined)` rendait
`null`. L'écran censé tracer l'argent n'en disait donc rien. Le drapeau
`payment` est lu **avant** tout le reste.

**Vérifié** : `tsc`, `lint`, `build` · **`○ /` toujours à 1,86 ko**.

##### Les deux derniers défauts — migration 0024, **APPLIQUÉE le 23 oct. 2026**

| Défaut de 0023 | Ce que 0024 en fait |
|---|---|
| `admin_record_payment` puis `admin_set_plan` sont **deux appels, donc deux transactions** | `admin_grant_with_payment()` les enchaîne **dans un seul appel**. Une exception annule désormais AUSSI le versement |
| `unique (provider, provider_reference)` est **global** | La clé passe à `(company_id, provider, provider_reference)` |

⚠️ **LE DÉFAUT D'ATOMICITÉ N'ÉTAIT PAS « UN VERSEMENT EN TROP » — C'ÉTAIT UNE
IMPASSE.** Si l'octroi échouait après l'écriture du versement : l'argent était
compté, la formule n'était pas posée, **et la reprise devenait impossible** —
la référence était déjà prise par la ligne orpheline. L'exploitant n'avait plus
que la console SQL, c'est-à-dire exactement ce que 0022 voulait faire
disparaître.

⚠️ **LA CONTRAINTE EST RESCOPÉE, JAMAIS SUPPRIMÉE.** C'est elle qui attrape la
saisie en double **avant** de prolonger deux fois, et c'est **le seul filet du
webhook Tara** contre un renvoi. Vérifié avant d'y toucher : un rejeu Tara
porte le même `paymentId`, donc le même `productId`, donc la **même
entreprise** — la clé est identique et le doublon reste refusé. La portée par
entreprise n'affaiblit la déduplication **sur aucun chemin réel**.

⚠️ **0024 NE RÉÉCRIT NI 0022 NI 0023 : elle les APPELLE.** Recopier la règle
« prolonger ou repartir » ou les cinq validations du versement en ferait un
troisième exemplaire, qui divergerait au premier ajustement. Et c'est une
**fonction nouvelle**, surtout pas un paramètre de plus — le piège de la
surcharge ambiguë de 0006.

**Éprouvée dans une transaction ANNULÉE, 8 contrôles, aucune donnée touchée :**

```
A. TEMOIN compte ordinaire      refuse 42501
B. octroi + versement           echeance 2026-11-23, 1 paiement
C. octroi qui ECHOUE (99 mois)  refuse, AUCUN versement orphelin
D. MEME ref, duree valide       ACCEPTEE — la reference n etait pas consommee
E. meme ref, DEUX entreprises   les deux acceptees
F. meme ref, MEME entreprise    refuse P0001
G. rejeu Tara, meme paymentId   refuse 23505
H. ACL  {postgres, authenticated, service_role} — aucune entree nue
```

⚠️ **C ET D VONT ENSEMBLE, et c'est ce qui rend C concluant.** C seul
passerait aussi si la fonction refusait **avant** d'écrire — un contrôle qui ne
discrimine rien, famille du §9. **D prouve que le versement avait bien été
écrit puis annulé**, puisque la même référence est réacceptée.

⚠️ **L'ORDRE D'APPLICATION EST CONTRAINT, et il a été suivi dans cet ordre** —
le noter, parce qu'une prochaine migration le redemandera :

1. appliquer 0024 ;
2. **régénérer `database.types.ts`** — le client est typé depuis le 9 oct.,
   donc `tsc` REFUSE un nom de fonction que le fichier ne connaît pas. Brancher
   le code avant cette étape ne compile tout simplement pas ;
3. seulement alors, brancher `grantPlanAction` sur la nouvelle RPC.

**État appliqué, vérifié sur la base réelle** :

```
contrainte  UNIQUE (company_id, provider, provider_reference)
fonction    (p_company, p_plan, p_months, p_amount, p_channel, p_reference)
ACL         {postgres, authenticated, service_role} — aucune entree nue
```

**Et le PARCOURS RÉEL, par PostgREST avec un administrateur jetable** — la
sonde précédente tournait en transaction annulée, donc elle prouvait la
logique et non le chemin :

```
A. TEMOIN non-administrateur    403  42501
B. octroi + versement           200  pro, echeance 2026-11-23
   la BASE dit                  plan=pro, expires_at=2026-11-23
   le VERSEMENT                 5000, mtn_momo, provider=manuel
C. octroi qui ECHOUE (99 mois)  400  « Duree hors borne »
   versements avant -> apres    1 -> 1          AUCUN orphelin
D. MEME ref, duree valide       200  ACCEPTEE   la reference etait libre
E. doublon, MEME entreprise     400  P0001      l idempotence mord
menage  9 entreprises, 9 comptes, 0 paiement, 0 orpheline,
        un seul administrateur — le vrai
```

⚠️ **`admin_record_payment` N'EST PLUS APPELÉE PAR L'APPLICATION, et il ne faut
pas la supprimer pour autant.** `admin_grant_with_payment` l'appelle en
interne : c'est elle qui porte les cinq validations du versement, et les
recopier dans la nouvelle en ferait un second exemplaire voué à diverger.

#### Une lecture ratée ne dit plus « 0 » — 8 oct. 2026

⚠️ **LES TROIS LECTURES DE L'ESPACE ADMIN IGNORAIENT LEUR `error`**, et c'est le contrôle mort
du §6.1 sous sa forme la plus traître : non pas un bouton qui ne fait rien, mais **un chiffre
faux présenté comme un constat.** Trouvé par les deux revues de code du même jour, puis mesuré
avec le vrai client contre le vrai projet :

```
anon sur admin_actors          error 42501    data null   -> (data ?? []) = []
fonction au nom inexistant     error PGRST202 data null   -> (data ?? []) = []
contre-epreuve, appel autorise error null                 -> la branche ne mord pas a tort
```

**Ce que chaque échec produisait, sans la moindre alerte :** l'écran `/admin` annonçait
« 0 compte » au-dessus d’un tableau vide ; le journal affichait « Journal vide » ; et **la
route d'export rendait un 200 avec un CSV d'apparence normale dont la colonne « Email du
titulaire » était vide partout** — la seule exploitable dans un fichier de prospection.

⚠️ **`tsc` NE POUVAIT RIEN**, et c’est la raison pour laquelle le défaut a vécu : le client
Supabase n'était pas typé (§4), donc `.rpc('nom_inexistant')` compilait. Une RPC révoquée,
renommée ou non déployée se lisait comme une base vide.

⚠️ **CE CHEMIN EST FERMÉ DEPUIS LE 9 oct. 2026** : le générique `<Database>` est posé, et `tsc`
refuse un nom de fonction ou de table inconnu. Le contrôle des `error`, lui, reste nécessaire —
un nom juste peut échouer pour des droits.

##### `AdminRead<T>` : un tableau vide et un échec ne sont plus la même chose

⚠️ **C’EST TOUT L’OBJET DU TYPE.** Un `T[]` dit « il n’y en a pas » et « je n’ai pas pu lire »
avec la même forme, donc l’écran ne pouvait pas les distinguer. `{ rows, failure }` le lui
permet : quand `failure` est renseigné, la carte affiche le motif **et ne porte plus aucun
décompte** — « Lecture indisponible » remplace « 0 compte ».

⚠️ **ON NE LÈVE PAS, et c’est délibéré.** `/admin` fait quatre lectures indépendantes en
`Promise.all` : une exception emporterait les trois autres, donc la liste des entreprises et
le journal, qui n’ont rien. **Chaque carte porte son propre échec.**

⚠️ **LE MOTIF TECHNIQUE NE SORT JAMAIS VERS L’ÉCRAN** — il arriverait en anglais, avec son
SQLSTATE. Il part au journal du serveur (`console.error`), et l’écran dit une phrase française
qui désigne la panne. Même discipline que `translateAuthError`.

⚠️ **LES DEUX LECTURES SECONDAIRES DU JOURNAL SE DÉGRADENT, elles n’échouent pas.**
`companies` et `admin_actors` n’y servent qu’à résoudre des noms : une ligne sans nom
d'entreprise ni email d'acteur reste vraie sur ce qu'elle rapporte, et l'écran affiche déjà
« entreprise supprimée » pour les orphelines. Les faire échouer priverait l’exploitant d’un
journal entièrement lisible. **Mais le motif est journalisé** : un repli muet masque la panne
qu'il amortit — la leçon payée sur Tara le 6 oct. Seul l'échec du journal LUI-MÊME est un
échec d’écran, parce que « Journal vide » est une affirmation.

##### L’export est TOUT-OU-RIEN, et répond 503

⚠️ **UN FICHIER PARTIEL EST PIRE QU’UNE ABSENCE DE FICHIER** : celui qui le télécharge n’a
aucun moyen de voir ce qui manque, et il part en campagne avec. Les **huit** lectures de
`getCompanyExport()` sont donc contrôlées, pas seulement `admin_actors` :

| Lecture en échec | Ce que le fichier devenait |
|---|---|
| `admin_actors()` | « Email du titulaire » vide sur toutes les lignes — la seule colonne exploitable |
| `marketing_recipients()` | **aucun lien de désabonnement, et les désabonnés redevenus démarchables** : `prefs` vide, donc plus personne n’est exclu |
| `company_members` | plus de titulaire : ni email ni jeton, les deux effets ci-dessus à la fois |
| comptages (`clients`, `invoices`, `quotes`) | des chiffres faux dans un fichier qui sert à cibler |

⚠️ **LA SECONDE LIGNE N’EST PAS UN DÉFAUT D’AFFICHAGE : c’est le mécanisme légal qui cesse de
fonctionner.** Le désabonnement de 0012 existe précisément pour qu'une campagne offre une
issue ; un fichier qui le perd en silence le réduit à un décor. `marketing_recipients()` est
donc contrôlée **avant tout le reste**, et on sort immédiatement.

⚠️ **503 ET NON 500** : rien n’est cassé chez nous, une lecture n’a pas abouti. Et **en JSON** —
la règle du projet pour `/api/` : refuser, jamais rediriger. `usePdfDownload` lit déjà ce
corps et affiche la phrase.

##### `auth.users.created_at` EST NULLABLE — mesuré, pas supposé

```
information_schema : created_at, last_sign_in_at, email, email_confirmed_at
                     ->  tous is_nullable = YES
les 8 lignes reelles : 0 sans date, 0 sans email
                     ->  defaut LATENT, pas constate
```

⚠️ **ET IL AURAIT EMPORTÉ TOUTE LA PAGE.** `b.createdAt.localeCompare(a.createdAt)` sur `null`
lève une `TypeError` dans un composant serveur. Pire, le repli « évident » vers `''` ne sauve
rien : le `jour()` de l'écran fait `Intl.DateTimeFormat().format(new Date(iso))`, qui rend
**« 01/01/1970 » sur `null`** et **lève `RangeError: Invalid time value` sur une chaîne vide**.
Le type porte donc `string | null`, le tri range les sans-date en fin de liste, et la cellule
imprime `—`.

**Vérifié en rendant le VRAI composant avec de vraies props, 19 contrôles — sans base ni
navigateur, puisque ce qu’il fallait prouver est une fonction des props** :

```
cas normal     les 3 adresses · « 3 comptes » · 01/10/2026 · la date ABSENTE -> —
               aucun bandeau · le journal affiche sa ligne
lecture ratee  bandeau affiche · « ce n est pas une liste vide » · PLUS AUCUN
               « 0 compte » · « Lecture indisponible » · aucun titre « Journal
               vide » · LE RESTE DE L ECRAN SURVIT (entreprise, 2 516 175)
vraiment vide  « Aucun compte » et « Journal vide » redeviennent legitimes
la paire       « 0 compte » AFFICHE quand c est vrai, ABSENT quand c est rate
contre-epreuve les trois rendus sont distincts deux a deux
menage         8 comptes, 8 entreprises, 0 orpheline, 0 journal orphelin,
               un seul administrateur — le vrai
```

⚠️ **PIÈGE DE TEST PAYÉ ICI, ET C’EST LE §9 SOUS UN NOUVEAU VISAGE : mon assertion attrapait MA
PROPRE PHRASE D’EXPLICATION.** « Plus aucun Journal vide » cherchait la sous-chaîne, et la
trouvait dans le texte du bandeau — « Ce n’est pas un **journal vide** : la base n’a pas
répondu ». Le test annonçait un défaut sur un rendu parfaitement correct. **Viser le TITRE**
(`>Journal vide<`, qu'`EmptyState` rend dans un `<p>`), pas la chaîne n'importe où. Corollaire :
**ne jamais mettre dans le TEXTE DU PRODUIT un mot que les assertions cherchent à exclure** —
la règle du §3 ne vaut pas que pour les données de test.

⚠️ **ET MON TÉMOIN NÉGATIF A ÉCHOUÉ POUR UNE MAUVAISE RAISON.** Il appelait
`set_marketing_preference` avec `p_marketing`, alors que le paramètre est **`p_accept`**
(0012:51) : il recevait donc un `PGRST202`, c’est-à-dire un `error` renseigné — exactement ce
que le témoin devait réfuter. **Lire le code de l’erreur avant de conclure**, sinon un appel
mal écrit passe pour un comportement du produit.

⚠️ ~~CE QUI N’A PAS ÉTÉ EXÉCUTÉ~~ — **FAIT EN PRODUCTION le 9 oct. 2026**, avec un
administrateur jetable promu puis révoqué :

```
/admin en prod   la carte Comptes est rendue · le compte jetable y figure
                 AUCUN bandeau « Lecture indisponible » · aucun « Journal vide »
export CSV       200, et il porte l adresse du titulaire
```

⚠️ **LA BRANCHE D’ÉCHEC, ELLE, N’EST TOUJOURS PAS EXERCÉE EN PRODUCTION** : le bandeau de
lecture ratée et le 503 de l’export ne se déclenchent que si une lecture échoue, ce qu’on ne
peut pas provoquer en ligne sans casser quelque chose pour de vrai. Ils restent prouvés au
niveau du composant (19 contrôles) et de la prémisse (`error` renseigné). **Ne pas écrire
qu’ils sont vérifiés de bout en bout.**

#### L'aller-retour entre l'espace admin et son entreprise (25 sept. 2026)

⚠️ **LE RETOUR N'EXISTAIT PAS SUR TÉLÉPHONE.** Le lien « Mon entreprise » de l'en-tête
d'administration portait `hidden … sm:inline-flex` : **invisible sous 640 px**. Remonté par
l'utilisateur, capture à l'appui : « je n'ai pas le moyen de revenir à mon compte entreprise,
je peux juste me déconnecter ». C'est exactement ce que l'écran offrait — la déconnexion était
la seule sortie.

**Le sens inverse fonctionnait déjà** : `ADMIN_NAV` est rendu par `sidebar.tsx`, donc présent
dans le tiroir mobile. Seul le retour manquait, et c'est pourquoi le défaut a survécu à
l'écran de développement : sur grand écran, les deux sens existent.

⚠️ **Le badge « PLATEFORME » de l'en-tête s'efface sous `sm` pour faire la place.** Il ne
manque à personne : le titre de la page, deux lignes plus bas, annonce déjà
« PLATEFORME / ESPACE ADMINISTRATEUR ». Sur téléphone il ne faisait que répéter l'information
en occupant les ~110 px dont le retour avait besoin.

⚠️ **Le lien mesurait 32 px de haut, sous le plancher de 36 px du §6.5.** Le défaut passait
inaperçu tant qu'il n'existait qu'à la souris ; devenu le contrôle principal du téléphone, il
a reçu `min-h-9`. **Mesuré, pas supposé** — et c'est le genre d'écart que seul un
`getBoundingClientRect` révèle.

⚠️ **Sans entreprise, le lien mène à `/bienvenue`, et c'est la bonne réponse.** Un
administrateur de plateforme n'en a pas forcément ; `requireSession()` l'y envoie, où il peut
en créer une. **Vérifié : le clic donne bien `/bienvenue`**, pas une page d'erreur.

**Vérifié à l'écran, avec un administrateur jetable (26 contrôles)** : lien présent et dans
l'écran à **360, 390, 500 et 1440 px**, aucun débordement · 36 px de haut partout · badge
absent sous 640 px, présent au-dessus · déconnexion toujours là · **sans entreprise →
`/bienvenue`** · **avec entreprise → `/dashboard`**, par un vrai clic · le tiroir mobile porte
bien le lien vers `/admin`, donc l'aller-retour est complet.

⚠️ **Le compte de test était PROMU administrateur** : révocation et suppression dans un
`finally`, puis relecture de `platform_admins` — **vérifié, il ne reste que l'adresse réelle**.
C'est la discipline exigée plus haut dans cette section.

#### Export CSV des entreprises (17 sept. 2026)

Bouton « Exporter tout (CSV) » dans l'en-tête de la carte Entreprises, pour les campagnes de
prospection. Route `GET /api/admin/entreprises/export`, composition dans
`lib/admin/company-export.ts`.

⚠️ **C'est une LECTURE — l'espace reste en lecture seule.** Le bouton n'écrit rien, et la base
ne le lui permettrait pas.

⚠️ **ET DEPUIS LE 8 oct. 2026, UNE LECTURE RATÉE REFUSE L'EXPORT (503 JSON) au lieu de le
livrer amputé** — voir « Une lecture ratée ne dit plus « 0 » » plus haut. C'est le point le
plus lourd de cette route : un échec de `marketing_recipients()` produisait un fichier **sans
aucun lien de désabonnement et incluant les désabonnés**.

⚠️ **La route REFUSE, elle ne redirige jamais** (401 sans session, 403 sans droit
d'administrateur, en JSON). Une redirection 307 serait suivie par `fetch`, et le navigateur
enregistrerait la page de connexion sous le nom `xn-facture-entreprises-….csv`. Même règle que
les routes PDF.

⚠️ **Le bouton passe par `fetch`, pas par une `<a download>`.** Une ancre qui reçoit un 403
enregistre le JSON d'erreur dans un fichier `.csv` : l'administrateur croit tenir son export et
ne découvre la surprise que dans son tableur.

⚠️ **DEUX adresses email cohabitent, et il ne faut pas les confondre.** `companies.email` est
l'adresse de facturation saisie dans les paramètres, imprimée sur les factures — **souvent
vide**. L'adresse du **titulaire** est celle de son compte : elle existe toujours. Pour une
campagne, seule la seconde est exploitable. Les deux figurent dans le fichier, sous des
intitulés distincts.

⚠️ **INJECTION CSV — `neutraliser()` n'est pas une coquetterie.** Les noms d'entreprise sont
saisis par les utilisateurs, et Excel évalue toute cellule commençant par `=`, `+`, `-` ou
`@`. Quelqu'un qui nomme son entreprise `=HYPERLINK(...)` attaquerait la machine de celui qui
ouvre l'export — la nôtre. Le préfixe apostrophe force la lecture en texte. **Vérifié avec une
entreprise délibérément nommée `=SUM(1+1) Piegee`.** Effet de bord assumé : un numéro de
téléphone en `+237…` reçoit aussi l'apostrophe, que le tableur masque.

⚠️ **Trois détails décident si le fichier s'ouvre proprement dans Excel** : séparateur
**point-virgule** (Excel français empile tout en une colonne avec la virgule), **marque d'ordre
d'octets** en tête (sans elle « Échéance » et « Société » sont illisibles), et fins de ligne
**CRLF**.

⚠️ **Piège de test :** `response.text()` **supprime la marque d'ordre d'octets** en décodant.
Un test qui vérifie `charCodeAt(0) === 0xFEFF` échoue sur un fichier parfaitement correct.
Contrôler les octets par `arrayBuffer()` — `EF BB BF`.

⚠️ **Le bouton réemploie `usePdfDownload`**, qui n'a rien de spécifique au PDF. **Dette
assumée : son nom ment.** Le renommer toucherait `download-pdf-button` et
`invoice-row-actions` ; en écrire un second aurait dupliqué le garde-fou du corps vide et la
gestion d'erreur, et un doublon est un bug.

⚠️ **L'export porte TOUTES les entreprises, pas le filtre de recherche voisin.** D'où le mot
« tout » dans le libellé : sans lui, la proximité des deux contrôles induit en erreur.

⚠️ **Conséquence juridique, à moitié réglée.** Le **désabonnement existe** depuis le
17 sept. 2026 (migration 0012, voir ci-dessous). En revanche la **politique de confidentialité
ne mentionne toujours pas la prospection commerciale** parmi les finalités — l'utilisateur a
demandé d'y revenir plus tard. Question portée au juriste, section 2.8 de
`docs/mentions-legales-questions-juriste.md`.

#### Désabonnement des emails de prospection — migration 0012 (17 sept. 2026)

Sans lui, une campagne n'offrait aucune issue : le seul recours du destinataire était le bouton
« courrier indésirable », qui abîme la réputation du **domaine d'envoi** bien au-delà de la
personne concernée.

⚠️ **LE REFUS NE COUVRE QUE LE COMMERCIAL.** Confirmation d'adresse, mot de passe oublié et
**avis d'échéance** continuent de partir : ce sont des messages liés à l'exécution du service.
Laisser quelqu'un perdre sa formule faute d'avoir été prévenu serait lui nuire, pas le
respecter. La page de désabonnement le dit **explicitement**, sinon un avis d'échéance reçu
après coup se lit comme un désabonnement qui n'a pas marché.

⚠️ **`/desabonnement` est dans les `PUBLIC_PATHS`, et doit y rester.** On clique depuis sa boîte
mail, sur un appareil sans session. Derrière `/connexion`, se désabonner exigerait de se
connecter — c'est-à-dire n'existerait pas pour qui a oublié son mot de passe. L'autorisation
vient du **jeton** porté par l'URL, pas d'une session.

⚠️ **Le jeton est distinct de `user_id`.** Publier l'identifiant de compte dans un lien d'email
le ferait fuiter vers tout intermédiaire qui lit l'URL. Ce jeton n'ouvre qu'une porte : changer
une préférence d'envoi.

⚠️ **RIEN N'EST ENREGISTRÉ AU CHARGEMENT DE LA PAGE.** Les passerelles antispam et les clients
de messagerie **visitent les liens** d'un message pour les inspecter. Une page qui se
désabonnerait à l'ouverture retirerait des gens qui n'ont jamais cliqué, et qui attendraient
ensuite des messages qu'ils ne recevraient plus. Le geste vient d'un **bouton**. Vérifié : après
chargement de la page, la base dit toujours `marketing = true`.

⚠️ **L'export RETIRE les désabonnés, il ne les signale pas par une colonne.** Un fichier de
campagne contenant encore ces adresses n'attendrait qu'une inattention pour les démarcher quand
même, et le désabonnement ne serait qu'un décor. Leur nombre est affiché **près du bouton**,
sinon l'écart entre le nombre d'entreprises et le nombre de lignes passerait pour un défaut.

⚠️ **Chaque ligne du CSV porte SON lien de désabonnement.** Les campagnes partent d'un outil
externe à partir de ce fichier : sans cette colonne, le lien n'existerait dans aucun message.

⚠️ **`marketing_recipients()` est `security definer`, donc la RLS y tombe : la garde
`is_platform_admin()` est DANS la fonction.** Sans elle, n'importe quel compte authentifié
obtiendrait les jetons de tout le monde — et pourrait désabonner autrui.

⚠️ **PIÈGE PL/pgSQL déjà payé — `42702 column reference "user_id" is ambiguous`.** `returns
table (user_id …)` déclare une **variable** homonyme de la colonne : `on conflict (user_id)`
devient ambigu et la fonction échoue **à l'exécution**, pas à la création. Écrire
`on conflict on constraint email_preferences_pkey`, et qualifier partout par l'alias.

**Vérifié de bout en bout (17 contrôles)** : le CSV porte le lien, bien formé · **le chargement
de la page ne désabonne pas** · le clic enregistre, affiche l'adresse concernée, dit ce qui
continue d'arriver et offre le retour en arrière · **l'export exclut la ligne**, puis la remet
au réabonnement · un utilisateur ordinaire ne peut ni lister les jetons (400), ni lire la table
(RLS, `[]`), ni désabonner autrui (`PATCH` → 0 ligne) · jeton inconnu → message neutre qui ne
dit pas s'il existe · lien sans jeton → page explicative.

**Vérifié de bout en bout** : sans session → **401 JSON**, aucune page HTML · utilisateur
ordinaire → **403, aucune adresse email dans la réponse** · administrateur → 200, `text/csv`,
nom de fichier daté, 14 colonnes, les deux emails distingués, ville et formule présentes ·
injection neutralisée · `EF BB BF` en tête et CRLF en fin, sur les octets bruts.

**Ajout d'un administrateur : par la console SQL uniquement.** `platform_admins` n'a aucune
politique d'écriture — ce n'est pas un oubli, c'est la protection principale.

⚠️ **UN SCRIPT DE TEST INTERROMPU LAISSE UN ADMINISTRATEUR DERRIÈRE LUI.** Constaté le
17 sept. 2026 : un essai qui promeut un compte jetable en administrateur puis échoue avant son
ménage laisse la ligne `platform_admins` en place. Le compte survit avec un **mot de passe
connu** et la lecture de **toutes** les entreprises — ce n'est plus du résidu, c'est un accès.
**Après tout ménage, relire `platform_admins` et vérifier qu'il ne contient que de vraies
adresses**, avant même de compter les entreprises :

```sql
select u.email from public.platform_admins a join auth.users u on u.id = a.user_id;
```

Un test qui accorde ce droit devrait le retirer dans un `finally`, pas à la dernière ligne.

⚠️ **Trois pièges déjà payés :**
- **`/admin` est dans son propre groupe `(admin)`, pas dans `(app)`.** La coquille
  applicative appelle `requireSession()`, qui renvoie vers `/bienvenue` tout compte sans
  entreprise — **or un administrateur de plateforme n'en a pas forcément**. Constaté : la base
  répondait `is_platform_admin() = true` pendant que la page rendait un 307 vers
  `/bienvenue`. `requireAdmin()` ne s'appuie donc PAS sur `getSession()`.
- **PL/pgSQL ne court-circuite pas le `and`.** Le déclencheur testait
  `tg_op = 'UPDATE' and new.status is distinct from old.status` : l'insertion d'un CLIENT
  échouait aussitôt en `record "new" has no field "status"`, la table n'ayant pas cette
  colonne. D'où une branche `if` par table, et des `if` imbriqués plutôt qu'une condition
  combinée.
- **Le journal n'a pas de clé étrangère sur `company_id`.** Délibéré : une contrainte ferait
  disparaître l'historique en même temps que ce qu'il journalise.

  ⚠️ **Conséquence à connaître : supprimer une entreprise laisse ses lignes de journal
  derrière elle.** Le 17 sept. 2026, après le retrait des comptes de démonstration, le journal
  comptait **154 lignes dont 143 renvoyaient à des entreprises disparues** — l'écran, qui n'en
  montre que 60, ne donnait plus à voir qu'un historique fantôme. L'affichage était pourtant
  honnête (`entreprise supprimée` au lieu d'un nom) : le défaut était le **volume**, pas le
  libellé. Après purge : 7 lignes, toutes réelles.

  ⚠️ **PURGER LE JOURNAL AVANT DE SUPPRIMER L'ENTREPRISE NE SERT À RIEN — payé le
  23 sept. 2026.** Le déclencheur écrit une ligne `company / deleted` **pendant** la
  suppression : une purge placée plus haut dans la même transaction s'exécute avant que
  cette ligne n'existe, et le `delete from public.companies` la recrée aussitôt derrière.
  **La purge vient APRÈS, en dernier.** Constaté sur une suppression pourtant menée dans
  le bon ordre de dépendances : tout était propre, et le journal comptait une orpheline
  de plus.

  ⚠️ **Un script de test qui supprime ses entreprises laisse SES lignes de journal.**
  Quatre résidus du 22 sept. 2026 (deux comptes jetables, `created` + `deleted`) ont
  survécu à un ménage qui vérifiait pourtant entreprises, comptes, appartenances,
  orphelines et `platform_admins` — mais pas le journal. **Ajouter le décompte des
  lignes de journal orphelines à tout contrôle de ménage**, c'est une colonne de plus
  dans la même requête.

  **Purge des lignes devenues orphelines — par la console SQL**, comme l'ajout d'un
  administrateur :

  ```sql
  delete from public.activity_log a
  where a.company_id is not null
    and not exists (select 1 from public.companies c where c.id = a.company_id);
  ```

  ⚠️ **PAS de bouton de purge dans l'interface, et c'est délibéré.** L'espace d'administration
  est en lecture seule par décision explicite de l'utilisateur (§8) : lui accorder une
  politique de suppression sur `activity_log` rendrait le journal effaçable depuis l'écran par
  celui-là même qu'il trace, ce qui lui ôterait sa valeur. La demande a été faite le
  17 sept. 2026 et cette réponse lui a été exposée ; **ne pas ajouter ce bouton sans le lui
  redemander.**

Les totaux de la page sont calculés **en TypeScript** par `computeTotals`, jamais en SQL —
même règle qu'ailleurs. ⚠️ La lecture charge toutes les factures de toutes les entreprises
avec leurs lignes : exact, mais **à revoir quand le volume grandira**.

### Une erreur serveur n'est plus un cul-de-sac — 23 oct. 2026

⚠️ **LE DÉPÔT N'AVAIT AUCUNE FRONTIÈRE D'ERREUR. AUCUNE.** Ni `global-error`,
ni le moindre `error.tsx`, nulle part — mesuré, pas supposé. Toute exception
d'un composant serveur ou d'une Server Action livrait donc à l'utilisateur la
page brute de Next :

```
Application error: a server-side exception has occurred while loading
www.xn-facture.com (see the server logs for more information).
Digest: 4166884167@E352
```

En **anglais**, sur un produit dont tout le reste est français ; sans dire ce
qui s'est passé ; **et sans aucun bouton pour en sortir.** C'est exactement le
cul-de-sac que le projet s'interdit ailleurs — « un refus qui n'ouvre aucun
chemin est un cul-de-sac » — mais appliqué au moment où l'utilisateur est le
plus démuni. **Remonté par l'utilisateur**, qui le voyait à l'enregistrement et
à la déconnexion.

⚠️ **CES FRONTIÈRES NE RÉPARENT AUCUNE PANNE — elles la rendent LISIBLE et
RÉCUPÉRABLE.** Ne jamais lire cette section comme un correctif de cause. La
cause du signalement du 23 oct. **n'a PAS été trouvée** : voir plus bas.

**Quatre fichiers, et le choix de leur emplacement est le point :**

| Fichier | Couvre |
|---|---|
| `app/(app)/error.tsx` | `/dashboard`, `/factures`, `/devis`, `/clients`, `/parametres`, `/abonnement` |
| `app/(auth)/error.tsx` | **la plus importante** — `signOut()` finit par `redirect('/connexion')` : une panne là laissait dehors, sans session et sans retour |
| `app/(admin)/error.tsx` | `/admin` vit dans son PROPRE groupe : une frontière dans `(app)` ne l'aurait jamais couvert |
| `app/global-error.tsx` | dernier recours, quand la coquille racine elle-même tombe |

⚠️ **AUCUNE FRONTIÈRE SUR `(marketing)`, ET C'EST DÉLIBÉRÉ.** Une `error.tsx`
embarque du JavaScript client dans le graphe de sa route : la poser sur la
landing aurait alourdi la page que le §2 pèse à l'octet. `global-error.tsx` la
couvre. **Contrôle : `○ /` reste à 1,86 ko après le build** — vérifié.

⚠️ **`global-error.tsx` N'IMPORTE RIEN DU PROJET, pour deux raisons
indépendantes.** (1) Il remplace `<html>` et `<body>` : la coquille racine
ayant échoué, ni `globals.css` ni les polices ne sont garanties, donc une
classe Tailwind ne peindrait peut-être rien — d'où des styles **en ligne**,
seule exception admise au §6.1. (2) Importer `ErrorScreen` ou `Button` les
ferait entrer dans le graphe de la landing. **Ses couleurs sont le QUATRIÈME
exemplaire de la rampe de marque** (après `tailwind.config.ts`,
`marketing.css`, `invoice-document.tsx`) : si la rampe bouge, ce fichier aussi.

⚠️ **DEUX BOUTONS, ET L'ORDRE PORTE LA LEÇON.** « Recharger la page »
(`location.reload()`) est **premier** parce qu'il retélécharge le code ;
« Réessayer sans recharger » (`reset()` de Next) rejoue le rendu avec le
JavaScript **déjà en mémoire** et ne peut donc rien contre un onglet périmé.

#### ⚠️ UN IDENTIFIANT DE SERVER ACTION PÉRIMÉ REND 500 — et rien ne l'attrape

Mesuré **en production** le 23 oct. 2026, avec son témoin :

```
action PERIMEE, chemin JavaScript   404  « Server action not found. »
action PERIMEE, chemin progressif   500  « 500: Internal Server Error »
action VALIDE,  chemin progressif   303  -> /connexion      <- tout va bien
```

C'est ce que détient un onglet resté ouvert **à travers un déploiement** : les
pages se chargent (ce sont des `GET` neufs) mais **toute soumission échoue**.

⚠️ **ET LES NOUVELLES FRONTIÈRES N'Y CHANGENT RIEN — vérifié, pas supposé.**
Next traite « Server action not found » **avant tout rendu React**, donc aucune
`error.tsx` n'est jamais montée : on reçoit la page 500 de l'ancien routeur.
**Ne pas annoncer que les frontières couvrent ce cas.** La vraie parade est la
protection de décalage de version (*Skew Protection* chez Vercel, ou
`deploymentId` dans `next.config.mjs`) — **aucune des deux n'est en place**.

#### ⚠️ CE QUI N'A PAS ÉTÉ TROUVÉ, ET IL FAUT LE DIRE

**La cause du signalement du 23 oct. n'est pas identifiée.** Tout répond
normalement depuis une session neuve :

```
11 pages de l application, session ordinaire   200 partout
/admin et /admin/temoignages, admin jetable    200
deconnexion, VRAIE Server Action               303 -> /connexion
etat du compte signalant   derniere connexion 21 oct., 0 facteur MFA,
                           1 session, entreprise en mode « image »
```

⚠️ **J'AI CRU LA REPRODUIRE, ET C'ÉTAIT MOI.** Ma première sonde rendait un 500
sur la déconnexion — j'avais mêlé l'en-tête `Next-Action` à un corps
multipart. **Sans la contre-épreuve (chemin progressif pur → 303), j'annonçais
une fausse cause.** C'est la famille de l'assertion qui ne peut pas échouer du
§9, retournée : **une panne qu'on provoque soi-même ne prouve rien.**

**Vérifié dans un vrai navigateur (CDP), sur une page qui lève pour de vrai :**

```
l ecran FRANCAIS est rendu   « CETTE PAGE N A PAS PU S AFFICHER »
                             « aucune de vos donnees n est perdue »
les 2 boutons sont la        Recharger la page · Reessayer sans recharger
la reference est affichee    le digest, seul lien vers le journal serveur
LA COQUILLE SURVIT           barre laterale, menu, deconnexion utilisables
build                        ○ / toujours a 1,86 ko · tsc et lint propres
menage                       9 entreprises, 9 comptes, 0 orpheline,
                             un seul administrateur — le vrai
```

⚠️ **LE `digest` EST AFFICHÉ À L'ÉCRAN, et c'est volontaire.** C'est la seule
chose qui relie la capture d'écran d'un utilisateur à une ligne du journal
serveur. Il ne divulgue rien : c'est une empreinte, jamais le message, qui lui
reste en anglais et côté serveur — même discipline que `translateAuthError` et
`AdminRead<T>`.

⚠️ **PIÈGE DE TEST PAYÉ ICI :** un `curl | grep` sur la page d'erreur ne trouve
**aucun** de ses textes. Next envoie `<html id="__next_error__">` et la
frontière **se rend côté client, après hydratation** — la charge ne porte que
la référence `app/(app)/error`. C'est le piège de `/connexion` du §9 sous un
autre visage : **inspecter le DOM, pas le HTML servi.**

### Pages légales — `/confidentialite`, `/conditions`, `/mentions-legales`
Trois pages statiques (420 o chacune), bâties sur un gabarit unique
(`marketing/legal-page.tsx`) : mêmes documents de texte long, même mise en page.
**Elles sont dans les `PUBLIC_PATHS`** — des mentions légales derrière une authentification
n'auraient aucun sens.

**Mentions légales réécrites le 17 sept. 2026**, en vue d'une relecture par un juriste :
identification de l'éditeur rassemblée dans **un seul tableau** (dix champs, donc un seul
endroit à remplir), liste **complète** des quatre sous-traitants avec leur rôle et leur
localisation, propriété des contenus, cookies, disponibilité, droit applicable, signalement des
failles. La note à emporter chez le juriste est dans
`docs/mentions-legales-questions-juriste.md` — elle ne doit **pas** figurer sur la page
publique, elle s'adresse au relecteur.

⚠️ **`contact@xn-facture.cm` — mauvais domaine, corrigé en `.com`.** L'adresse était fausse aux
trois endroits où elle apparaissait, dont le pied de page commun aux trois documents. **La boîte
~~`contact@xn-facture.com` reste à créer et à relever~~ — **CRÉÉE ET FONCTIONNELLE, déclarée
par l'utilisateur le 7 oct. 2026.** Une adresse de contact citée dans des mentions légales et
qui ne répond pas est pire que pas d'adresse du tout : ce n'est plus le cas.

⚠️ **NON VÉRIFIÉE PAR MOI** — relever une boîte demande ses identifiants, que je n'ai pas et
ne dois pas avoir. C'est une déclaration de l'utilisateur, pas une mesure. **Si un doute
surgit un jour, le contrôle qui tranche est d'y envoyer un message et de constater sa
réception**, pas de relire cette ligne.

⚠️ **Réserves assumées, à lever avant l'ouverture :**
- Chaque page porte un encart « document de travail, non validé juridiquement ». Il reste tant
  qu'un juriste n'a pas relu les textes.
- Les champs d'identification de l'éditeur sont des **espaces réservés visibles**
  (`[à compléter]`). Un produit qui impose le NIU et le RCCM sur chaque facture ne peut pas en
  inventer pour lui-même — **ne jamais les remplir d'office.**
- ~~**Les CGU ne disent RIEN de l'abonnement**~~ — **ÉCRIT le 9 oct. 2026**, article 6
  « Abonnement, tarifs et paiement » : formules et prix, périmètre contractuel de chacune,
  absence de renouvellement automatique, règlement et référence, ce qui se passe à l'échéance,
  non-renouvellement, remboursement, changement de tarif.

  ⚠️ **LES PRIX SONT LUS DANS `lib/plans.ts`, PAS RECOPIÉS — et c'est plus important dans un
  contrat qu'ailleurs.** Un tarif écrit en dur deviendrait une seconde vérité, et les CGU
  annonceraient un jour un prix que la caisse ne pratique plus.

  ⚠️ **SEUL `features` EST RENDU, JAMAIS `upcoming`.** Promettre une fonction absente sur la
  page qui vend est une faute ; **dans un contrat, on s'engagerait à la fournir.** Vérifié sur
  le HTML prérendu : « Relances automatiques », « Jusqu'à 5 utilisateurs » et « Export
  comptable » y ont **zéro occurrence**.

  ⚠️ **L'ANCIEN §6 ÉTAIT FAUX SUR LE VOCABULAIRE** : il annonçait des formules « résiliables à
  tout moment », alors que 0013 a établi qu'**on n'emploie jamais le mot « résilier »** — le
  mobile money ne prélève pas, il n'y a aucun engagement à rompre. Le contrat dit désormais la
  même chose que le produit.

  **Reste au juriste** (note, §2.5) : le droit de rétractation, la mention HT/TTC et la TVA sur
  nos propres abonnements. **La clause de remboursement est une PROPOSITION** — période entamée
  non remboursée — à confirmer, c'est un arbitrage commercial autant que juridique.
- Le contenu décrit l'infrastructure **réelle** (Supabase en Irlande, Vercel, Resend, LWS,
  isolation par RLS). Décrire un traitement qui n'existe pas serait pire que de ne rien écrire.
  ⚠️ **Conséquence : toute évolution d'infrastructure oblige à relire ces pages.** La mise en
  service des relances d'échéance a ainsi rendu fausse la phrase « Resend — emails
  d'authentification, **uniquement** » de la politique de confidentialité.

### Campagne de lancement — 29 oct. 2026

Trois changements pour la campagne XN-Facture du 16 nov. au 15 déc. 2026 (plan :
`sultant-starter-kit`, Claude Doc « Campagne de lancement XN-Facture »).

- **Mention « Document créé avec XN-Facture » en pied des PDF, formule Découverte
  uniquement** — décision de l'utilisateur. `lib/pdf/powered-by.ts` décide, les deux routes
  PDF la posent sur `payload.poweredBy`, `invoice-document.tsx` l'imprime sous la ligne
  légale (6,5 pt, `bottom: 12`). Le papier à en-tête étant réservé aux formules payantes
  (0021), cette zone est toujours libre quand la mention s'affiche. ⚠️ **Une lecture
  d'abonnement ratée (`readFailed`) ne pose PAS la mention** : mieux vaut l'oublier sur un
  compte gratuit que l'imposer à un abonné. Vérifié par rendu hors ligne : présente en
  Découverte, absente sinon.
- **Colonne « Contact » dans le pied de la landing** : WhatsApp +237 672 006 132 et
  `xncorp.cm@gmail.com` (coordonnées données par l'utilisateur ; les pages légales citent
  encore `contact@xn-facture.com`, à harmoniser). La grille passe à 5 colonnes en ≥ 1024 px.
  Vérifié sans débordement à 1440 et 500 px. La note de la grille tarifaire mentionne le
  règlement par Orange Money ou MTN Mobile Money.
- **`/tarifs` redirige vers `/#tarifs`** (`next.config.mjs`) : l'adresse tombait sur la
  protection du middleware et affichait l'écran de connexion.

Le prix Fondateurs (2 500 FCFA/mois pour les 20 premiers abonnés Pro) **n'est pas codé** : il
passe par `admin_record_payment` (0023) avec le montant réellement reçu, puis l'octroi.

**Faux témoignages dépubliés le 5 nov. 2026** (demande de l'utilisateur, avant la campagne) :
les deux avis signés « Prénom Nom » (cabinet de conseil à Douala, prestataire à Kribi) sont
passés à `published = false` dans `site_testimonials`, sans rien supprimer ; ils se remettent
en ligne depuis `/admin/temoignages`. Celui de Gabriel Makani (Yaoundé) reste publié, **son
authenticité reste à confirmer**. ⚠️ **La landing étant prérendue, un changement fait
directement en base n'apparaît qu'à la construction suivante** : seul `revalidatePath` (action
d'administration) ou un déploiement la régénère. Ici, un commit de documentation a servi à
relancer le déploiement.

#### Source des inscriptions — migration 0025 (préparée le 29 oct. 2026)

But : savoir quel canal amène les inscrits, et donner à chaque comptable partenaire un lien à
son nom (`xn-facture.com/?ref=cabinet-ndoumbe`).

- **Captation** : `lib/supabase/middleware.ts` pose le cookie `xn_src` (90 jours, `HttpOnly`)
  quand un visiteur SANS session arrive avec `?ref=` ou `utm_*`, et **seulement s'il n'en a pas
  déjà un** — la première source gagne. Logique partagée dans `lib/acquisition.ts`, sans
  dépendance Node puisque le middleware l'importe. La landing reste prérendue (`○ /`).
- **Enregistrement** : `recordAcquisition()` (NON exportée, module `'use server'`) dans
  `lib/actions/auth.ts`, appelée après la création de l'entreprise — dans `createCompany`
  (email confirmé ET Google, qui passent tous deux par `/bienvenue`) et dans l'inscription
  directe. Elle appelle `record_acquisition` puis efface le cookie. **Un échec est ignoré**,
  comme `request_plan`.
- **Base** : table `company_acquisition` (une ligne par entreprise, valeurs normalisées et
  bornées par des `check`), écriture uniquement par `record_acquisition` (`security definer`,
  entreprise prise par `current_company_id()`, `on conflict do nothing`), lecture réservée à
  `is_platform_admin()`.
- **Affichage** : `/admin`, sous la date de création de chaque entreprise : « 1re facture
  jj/mm/aaaa » ou « aucune facture », et « via <source> » (le `ref` prime, sinon
  `utm_source / utm_campaign`). La date de première facture se calcule depuis les factures
  émises, sans colonne nouvelle.

⚠️ **LE CODE TOLÈRE L'ABSENCE DE LA TABLE.** Mis en ligne avant la migration, l'appel RPC
échoue en silence et `/admin` lit `data` sans exiger l'absence d'`error` : la mention « via »
reste simplement vide. On peut donc déployer d'abord et migrer ensuite.

**Types** : écrits à la main avant la migration, puis **régénérés depuis la base le 31 oct.
2026** (`GET …/types/typescript`) — identiques à l'ordre d'une fonction près. Les arguments de
`record_acquisition` sont des `string` : l'appel passe `''` plutôt que `null`, et la base
ramène une valeur vide à NULL.

⚠️ **UNE SOURCE EST DÉCLARATIVE ET FALSIFIABLE** : elle sert à compter. Aucune commission de
parrainage ne doit être versée sur sa seule foi.

**Vérifié avant application** : `tsc`, lint, build ; cookie posé avec `ref`+`utm`, absent
sans paramètre, non écrasé quand il existe, posé aussi sur `/inscription` ; relecture par
`RequestCookies` de Next qui rend la source d'origine (« Cabinet Ndoumbé »).

**0025 APPLIQUÉE le 31 oct. 2026** (SQL direct, `POST /database/query`, jeton renouvelé le
même jour — l'ancien avait expiré). **Vérifié contre la base réelle :**

```
RLS active, une seule politique      company_acquisition_admin_select : SELECT
ACL des deux fonctions               postgres, authenticated, service_role — ni anon ni public
normalisation                        « Cabinet Ndoumbé » -> cabinet-ndoumbe · « Facebook ADS » ->
                                     facebook-ads · « Lancement Nov/2026! » -> lancement-nov2026 ·
                                     espaces seuls -> NULL
compte ordinaire (transaction annulée par exception, 0 ligne restante ensuite)
  deux appels successifs             1 ligne : cabinet-ndoumbe|facebook|cpc|lancement-nov|/
                                     (le second, « autre-cabinet », n'a rien réécrit)
  lecture de la table                0 ligne visible
anon par l'API publique              rpc -> 401 42501 permission denied · lecture -> []
```

**Parcours réel constaté le 31 oct. 2026**, en production : fenêtre privée sur
`?ref=test-jacques`, inscription par email (`jrengou88+test-ref@gmail.com`), confirmation,
création d'entreprise → ligne `company_acquisition` écrite, et « via test-jacques. » affiché
dans `/admin` (vu par l'utilisateur). Puis ménage : compte, entreprise (et en cascade
appartenance, abonnement, source) et les deux lignes de journal — dont celle que le
déclencheur écrit PENDANT la suppression (`company deleted`, à effacer après coup). État
vérifié : 11 entreprises · 11 appartenances · 11 comptes · 0 orpheline · 0 journal orphelin ·
un seul administrateur.

#### Ponctuation en bout de source — migration 0026 (31 oct. 2026), APPLIQUÉE

Le parcours réel avait enregistré `test-jacques.` : le lien copié emportait le point de la
phrase, et `cabinet-x` / `cabinet-x.` auraient été comptés séparément. 0026 remplace
`normalize_acquisition_value` : après le nettoyage de 0025, elle retire `.`, `-` et `_` en
DÉBUT et en FIN (ceux du milieu restent). **Seule la base normalise** : le cookie garde la
valeur brute et `acquisitionFromUrl` n'y touche pas — une seule règle, au seul endroit qui
écrit. Aucune donnée à reprendre (table vide au moment du correctif).

Vérifié contre la base : `test-jacques.` → `test-jacques` · `Cabinet Ndoumbé,` →
`cabinet-ndoumbe` · `...-cabinet-x-...` → `cabinet-x` · `lancement.nov_2026` inchangé ·
`Facebook ADS` → `facebook-ads` · `.-_` → NULL · ACL inchangée (ni anon ni public).

#### Statistiques pour le pilote marketing — migration 0027 (13 nov. 2026), APPLIQUÉE

Projet `XN-Pilote-Marketing` (dossier voisin, `docs/PRD.md` et `docs/PLAN.md`) : un workflow
n8n poste chaque dimanche dans Slack le bilan de la campagne. Il lit **une seule fonction**,
`pilote_stats(p_cle text) → jsonb` : totaux, chiffres depuis le 16-11 et sur 7 jours,
sources, places Fondateurs restantes (versements Pro de 2 500 FCFA), et `a_relancer`
(inscrits de la campagne sans facture émise : entreprise, téléphone, e-mail, nombre de devis).

⚠️ **APPEL PAR `anon` + CLÉ PROPRE AU PILOTE, PAS `service_role`** (toujours inutilisée,
0004). La table `pilote_cles` ne garde que l'**empreinte SHA-256** ; RLS active sans
politique, droits de table retirés à `anon` et `authenticated`. La clé vit dans une
credential n8n, jamais dans le dépôt. Révoquer : `update pilote_cles set revoque_le = now()`.
⚠️ **La sortie contient des données personnelles** : c'est la raison d'être de la clé.

⚠️ **Mêmes règles que /admin, rien de recopié** : facture émise = ni `draft` ni `cancelled`
(comme `emise` dans `admin-queries.ts`), formule par `plan_effectif()` (0021), libellé de
source identique. Le critère du pilote est « chiffres identiques à /admin ».

Vérifié contre la base : mauvaise clé → 42501 (SQL et REST, 401) · `anon` exécute,
`authenticated` non · lecture REST de `pilote_cles` par `anon` refusée · vraie clé → 200,
11 inscrits / 6 actifs / 3 payants au total le 13-11 (comptes de test, campagne à 0).

**0028 (13 nov. 2026), APPLIQUÉE** : `pilote_stats` ajoute `candidats_testeurs` (entreprises
avec **2 devis ou plus**, critère choisi par l'utilisateur, pour inviter des testeurs de
XN-RelancePro) et `company_id` dans les deux listes. ⚠️ **Les entreprises dont un membre est
dans `platform_admins` sont exclues des deux listes** (nos comptes de test), mais restent
comptées dans `total`, qui doit rester identique à /admin. Même signature, mêmes droits :
`anon` exécute, `authenticated` non, mauvaise clé → 42501 (revérifié après application).

### PDF
Génération serveur — `GET /api/factures/[id]/pdf` et `GET /api/devis/[id]/pdf` — avec logo,
mentions légales, bloc de règlement, pagination. Le document est **relu en base sous RLS** :
il ne peut plus être fabriqué pour une facture qui n'est pas la vôtre. Un brouillon porte la
mention **BROUILLON — NON ÉMISE** et se télécharge sous `Brouillon-<client>.pdf` ; un document
émis prend son numéro.

⚠️ **Piège de déploiement, réglé le 5 sept. 2026 — 500 sur Vercel, 200 partout ailleurs.**
Erreur exacte, relevée sur la fonction déployée :

    Cannot find module '/var/task/node_modules/pdfkit/js/standard-fonts/Helvetica.cjs'

`pdfkit` charge les polices de base par un **sous-chemin d'import de paquet** —
`require('#standard-fonts/Helvetica')`, résolu à l'exécution via le champ `imports` de son
`package.json`. L'analyse statique de Next ne suit pas cette indirection : les 29 fichiers du
dossier étaient absents de la trace, donc du bundle déployé. En local rien ne paraissait,
`node_modules` étant présent en entier.

Le correctif tient dans `next.config.mjs`, `experimental.outputFileTracingIncludes`, pour les
deux routes PDF. **Contrôle après tout changement de dépendance** :

```bash
node -e "const a=require('./.next/server/app/api/factures/[id]/pdf/route.js.nft.json').files;   console.log(a.filter(f=>f.includes('standard-fonts')).length)"   # doit rendre 30, pas 0
```

⚠️ **Fausse piste, ne pas la refaire.** J'ai d'abord accusé les métriques `.afm` de
`pdfkit/js/data/` — absentes de la trace elles aussi, ce qui rendait l'hypothèse séduisante.
Les forcer n'a **rien changé** : le module manquant est un `.cjs`, pas un `.afm`. La leçon
tient en une phrase : **lire l'erreur avant de deviner la cause.** Une route qui renvoie
temporairement `cause.message` et six lignes de pile tranche en un déploiement.

**Filigrane.** Le logo de l'émetteur est repris en grand au centre de chaque page, à
**opacité 0,07**, rendu avant le contenu et marqué `fixed` pour se répéter sur toutes les
pages. Absent si l'entreprise n'a pas de logo — aucun repli textuel, deux lettres géantes en
fond ne ressembleraient à rien.

⚠️ **L'opacité est reprise à l'identique dans `invoice-preview.tsx`** : l'aperçu prétend
montrer « le document tel que le client le recevra », les deux doivent bouger ensemble. 0,05
faisait disparaître un logo à traits fins ; au-delà de 0,10 les montants souffrent.

⚠️ **Piège d'empilement CSS, côté aperçu uniquement.** Il faut `-z-10` sur le filigrane ET
`isolate` sur la carte. Sans `isolate`, un enfant à indice négatif passe derrière le fond du
parent — donc sous le `bg-surface` blanc, invisible. Constaté en capturant la carte avec et
sans filigrane : **empreintes identiques**. Le contrôle vaut d'être rejoué si l'aperçu change,
parce que l'œil ne voit pas la différence entre « très pâle » et « absent ».

Ces deux routes sont **hors du `matcher` du middleware**, et refusent elles-mêmes en **401
JSON**. Ce n'est pas un relâchement : une redirection 307 vers `/connexion` serait suivie par
`fetch`, et le client enregistrerait la page de connexion sous le nom `FAC-2026-0052.pdf`.
**Toute nouvelle route d'API suit cette règle : refuser, jamais rediriger.**

### Confirmation de création
Après enregistrement, une fenêtre rappelle client, numéro, statut et total, et offre le
téléchargement du PDF.

### Authentification — `/connexion`, `/inscription`, `/bienvenue`
Supabase Auth par email et mot de passe. Le `middleware.ts` rafraîchit la session et redirige
vers `/connexion` en mémorisant la destination dans `?suite=`. L'inscription crée l'entreprise
**et** l'appartenance dans la même transaction (`create_company_for_current_user`) ; si le
projet exige une confirmation par email, il n'y a pas encore de session à l'inscription et
`/bienvenue` rattrape le cas — un compte sans entreprise serait un cul-de-sac.

#### Connexion et inscription avec un compte Google (22 sept. 2026) — **ACTIF EN PRODUCTION depuis le 23 sept. 2026**

Bouton en tête de **`/connexion`** (« Continuer avec Google ») **et de
`/inscription`** (« S'inscrire avec Google »), au-dessus du formulaire email et
séparé par un « ou ». Au-dessus, parce que le placer dessous en ferait un
chemin de repli alors que c'est le plus court — un clic contre quatre champs.

**Activé le 23 sept. 2026.** Projet Google Cloud `xn-facture`
(numéro 1066202177367), écran de consentement **Externe**, état **En
production** — donc sans limite de 100 utilisateurs de test. Vérifié depuis
l'extérieur : `external.google = true` sur `/auth/v1/settings`, bouton servi
sur `/connexion` et `/inscription`, et **le clic mène réellement à
`accounts.google.com` sans écran de blocage**.

##### L'écran de Google affiche « XN-Facture » — validation obtenue le 23 sept. 2026

⚠️ **AVANT validation, il affichait `tpzmmgcfpnsysaghdqrx.supabase.co`.** Ce
n'était pas un défaut de configuration : **le nom de l'application n'apparaît
qu'une fois la marque validée par Google**. Tant qu'elle ne l'est pas, Google
montre le domaine de l'URI de redirection — celui de Supabase. Une chaîne de
20 caractères aléatoires sur l'écran où l'on confie son compte Google, pour un
produit qui manipule de l'argent : c'est ce qui a motivé la démarche.

**La validation a été instantanée**, et c'est la conséquence directe des
autorisations demandées. Supabase ne réclame que `email` et `profile`, qui ne
sont **pas sensibles** : ni examen manuel, ni vidéo de démonstration, ni délai.
La documentation et l'interface parlent pourtant de « jours à semaines » et
affichent une bannière d'avertissement — **ne pas s'y fier, elle est générique
et vise les autorisations sensibles.** Si un jour une demande d'accès sensible
était ajoutée, tout cela changerait.

**Ce qu'il a fallu, dans l'ordre :** écran de consentement Externe → **En
production** (le bouton reste grisé tant que page d'accueil et politique de
confidentialité manquent) → propriété de `xn-facture.com` prouvée dans **Google
Search Console** par un **deuxième TXT sur l'apex** → domaine autorisé accepté
dans *Branding* → « Vérifier le branding ».

⚠️ **LE TXT DE GOOGLE S'AJOUTE AU SPF, il ne le remplace pas.** Deux TXT sur
`@` est normal et valide. Écraser
`v=spf1 mx:xn-facture.com a:mail.xn-facture.com a:mailphp.lws-hosting.com -all`
ferait tomber les emails du domaine en indésirables, et le symptôme
n'apparaîtrait que chez les destinataires, des jours plus tard. La ligne est
versionnée dans `xn-facture.com.zone` avec le commentaire qui le rappelle.

**Vérifié après validation, en production** : l'écran dit « Accéder à
l'application **XN-Facture** », la chaîne `supabase.co` a disparu, aucun
avertissement · TXT servi par **les quatre** serveurs `ns17-20.lwsdns.com` et
vu par **8.8.8.8, 1.1.1.1, 9.9.9.9 et OpenDNS** · **SPF, MX, DKIM Resend et
DMARC relus intacts** sur le serveur faisant autorité.

⚠️ **Le logo est rendu dans un carré d'environ 36 px.** Le logo horizontal
(tuile + mot « FACTURE ») y est **illisible** — constaté en capture, pas
supposé. Une version carrée, la tuile « XN » seule, y serait nette.

**Le fichier existe désormais dans le dépôt** — `app/icon.png` (192 × 192),
depuis le 28 sept. 2026 : c'est exactement l'image carrée qu'il faut.
**Reste à la téléverser dans *Branding*, ce que seul le titulaire du compte
Google Cloud peut faire.**

**Alternative écartée, pour mémoire :** le domaine d'authentification propre de
Supabase (option payante) aurait fait afficher `auth.xn-facture.com`. Plus
rapide en apparence, mais payant, récurrent, et cela reste un domaine — pas le
nom de l'application. La validation était gratuite et a mieux répondu.

⚠️ **DEUX RÉGLAGES DOIVENT S'ACCORDER**, et l'un ne suffit jamais :

1. **Supabase** — *Authentication > Sign In / Providers > Google*, avec le
   *Client ID* et le *Client Secret* de Google Cloud. C'est ce qui fait
   marcher la connexion.
2. **`XN_AUTH_GOOGLE=1`** (`lib/auth-providers.ts`) — décide seulement si le
   bouton s'affiche. Même motif que `lib/billing-config.ts` : sans la
   variable, aucun contrôle n'apparaît (§6.1). Posée sur Vercel en **Config**,
   **Production seulement** : les liens de retour partent toujours vers
   `www.xn-facture.com` (`NEXT_PUBLIC_SITE_URL`), donc un bouton sur un
   déploiement de prévisualisation ramènerait l'utilisateur en production au
   milieu de son parcours.

⚠️ **PIÈGE D'ORDRE PAYÉ LE 23 sept. 2026 : enregistrer la variable APRÈS avoir
redéployé ne sert à rien.** Le premier redéploiement a reconstruit avec
l'ancien environnement ; le code neuf était bien en ligne (prouvé par la sonde
`?retour=`, et `X-Vercel-Cache: MISS` écartait le cache) mais le bouton restait
absent. **De l'extérieur, une variable absente et une variable vide sont
indiscernables** — seule la liste Vercel les distingue. Toujours : enregistrer,
**puis** redéployer.

Dans Google Cloud, l'URI de redirection autorisée est celle de **Supabase**,
pas la nôtre : `https://tpzmmgcfpnsysaghdqrx.supabase.co/auth/v1/callback`.

⚠️ **PIÈGE MESURÉ, et c'est le plus coûteux de cette fonctionnalité.**
`signInWithOAuth` **ne contacte personne** : elle fabrique l'URL en local et
rend la main. Quand le fournisseur n'est pas activé, c'est le navigateur qui
découvre le refus — et **Supabase ne redirige pas, il RÉPOND** :

```
{"code":400,"error_code":"validation_failed",
 "msg":"Unsupported provider: provider is not enabled"}
```

L'utilisateur reste planté sur une URL `supabase.co`, devant du JSON anglais,
hors du site, sans autre issue que le bouton « précédent ». Poser
`XN_AUTH_GOOGLE=1` avant de configurer Supabase suffisait à produire cela.
D'où le contrôle **mesuré** de `providerActif()` : `GET /auth/v1/settings`
(publique, clé `anon`) rend `{ external: { google: … } }`, interrogé avant
d'envoyer qui que ce soit chez Google, en cache 5 minutes. **Un échec réseau
répond `false`, jamais `true`** — dans le doute on refuse chez nous, en
français, avec le formulaire email juste dessous.

⚠️ **Le callback est `/api/auth/confirmation`, celui des emails — PAS un
second.** Google emploie le même `?code=` PKCE ; un deuxième échangeur aurait
divergé. Seule la destination d'échec change, portée par **`?retour=`**.
Renvoyer vers « mot de passe oublié » quelqu'un qui n'a jamais eu de mot de
passe chez nous n'aurait aucun sens. `retour` est validé comme `suite` (chemin
interne, `//` refusé) et **réduit à son `pathname`**, sinon un `?` déjà présent
casserait le `?motif=` ajouté.

⚠️ **`access_denied` ne produit AUCUN bandeau.** Fermer l'écran de Google est
une décision, pas une panne : on repose la personne sur `/connexion`, d'où elle
partait. Un message rouge lui reprocherait son propre choix.

⚠️ **Le vérificateur PKCE est posé par la Server Action, en cookie.** C'est la
raison pour laquelle l'appel est côté serveur : déclenché depuis le navigateur,
le cookie serait posé ailleurs et l'échange échouerait au retour.

⚠️ **`prompt: 'select_account'` est délibéré.** Le téléphone est souvent
partagé ici, et Google réutilise sinon en silence le dernier compte connecté :
on créerait une entreprise sous l'identité de quelqu'un d'autre. Cet écran de
choix est le dernier moment où l'erreur est rattrapable.

**Il n'y a pas d'inscription distincte** : le premier passage crée le compte,
qui arrive **sans entreprise**, et `requireSession()` l'emmène sur
`/bienvenue`. Chemin déjà existant, rien à ajouter. `user_metadata.full_name`
est rempli par Google, donc la barre latérale affiche le bon nom sans code
supplémentaire, et `email_preferences` se crée à la volée dans
`marketing_recipients()` (0012).

⚠️ **Les couleurs du logo sont EN DUR, seule exception admise au §6.2.** Ce
n'est pas une couleur de produit mais une marque déposée : les conditions
d'usage de Google interdisent d'en changer la teinte. lucide ne fournit plus
les logos de marque, d'où le tracé en ligne — pas une image chargée chez
Google, qui coûterait une requête réseau.

##### La formule choisie doit survivre au trajet — et elle était PERDUE

⚠️ **DÉFAUT PRÉEXISTANT TROUVÉ ET RÉPARÉ le 22 sept. 2026, sans rapport avec
Google.** `signUp` sort sur `if (!data.session) return ok({ needsConfirmation:
true })` **avant** d'appeler `request_plan`. Depuis que `mailer_autoconfirm`
est repassé à `false` (17 sept.), il n'y a **jamais** de session à ce moment :
le `request_plan` de `signUp` n'était plus jamais atteint. Quelqu'un qui
cliquait « Choisir Pro » sur la grille tarifaire arrivait en Découverte
**sans que rien n'en garde trace** — et l'écart ne se voyait nulle part, ni à
l'écran ni dans un journal.

**Deux porteurs, UN SEUL point d'écriture.** `createCompany()` est désormais le
seul à appeler `request_plan` hors inscription directe, et il couvre les deux
chemins qui aboutissent à `/bienvenue` :

| Chemin | Porteur | Pourquoi celui-là |
|---|---|---|
| Google | `?plan=` dans `suite` → `/bienvenue?plan=pro` | Nous fabriquons le `redirect_to`, donc nous pouvons y mettre ce que nous voulons |
| Email | `user_metadata.requested_plan`, déposé par `signUp` | **Le gabarit d'email est FIXE pour tout le projet** (`suite=%2Fbienvenue` en dur) : il ne peut rien transporter de propre à une personne |

L'URL l'emporte sur `user_metadata` : c'est le choix le plus récent.

⚠️ **`requested_plan` dans `user_metadata` ne viole PAS la règle du projet**,
qui interdit d'y ranger ce qui accorde un droit. Il n'en accorde aucun :
`requested` est une intention commerciale, tout le monde reste en Découverte,
et `request_plan` est de toute façon **déjà** appelable par n'importe quel
compte authentifié avec n'importe quel code valide. Falsifier ce champ ne donne
accès à rien de plus que l'écran d'abonnement. **Ne pas généraliser** : c'est
l'analyse de CE champ, pas une levée de la règle.

⚠️ **`components/auth/chosen-plan.tsx` est extrait de `sign-up-form.tsx`**,
parce qu'il en fallait un second exemplaire sur `/bienvenue` — c'est là
qu'atterrit un compte Google, et là que l'entreprise est réellement créée. Deux
copies auraient divergé sur un texte qui parle d'argent.

**Vérifié à l'écran et contre la base réelle (26 contrôles)** :

- **sans la variable**, sur les DEUX écrans : aucun bouton, pas de séparateur
  orphelin, formulaires intacts (2 et 4 champs), formule toujours annoncée ;
- **avec elle** : libellés distincts par écran, 40 px, `type=button` (il ne
  soumet pas le formulaire), les quatre couleurs du G, séparateur présent,
  placé avant le formulaire · tabulation Google → email → mot de passe · sur
  500 px : tient, aucun débordement ;
- **clic réel, Google non activé** : message français sur notre page, **on ne
  quitte pas le site** ;
- **`redirect_to` observé** : `…/api/auth/confirmation?suite=/bienvenue?plan=pro&retour=/connexion`, avec `prompt=select_account` ;
- callback `access_denied` → `/connexion` **sans motif** · autre erreur →
  `?motif=fournisseur` · **`retour=//evil.example.com` et
  `retour=https://evil…` → repli sur `/mot-de-passe-oublie`, aucune redirection
  ouverte** · sans `retour`, les liens d'email sont inchangés ;
- **bout en bout contre la base, deux comptes jetables** : porteur URL →
  `requested = 'pro'` · porteur `user_metadata` → `requested = 'business'` ·
  **`plan` reste `discovery` dans les deux cas — rien n'a été accordé** ·
  formule rappelée à l'écran sur `/bienvenue` ·
  **ménage vérifié : 0 entreprise, 0 compte, 0 orpheline, 1 administrateur
  (le vrai)**.

**Vérifié EN PRODUCTION le 23 sept. 2026, après activation (8 contrôles)** :
bouton présent sur `/connexion` (40 px, les quatre couleurs du G, séparateur) ·
présent sur `/inscription` avec la formule toujours annoncée · **le clic mène
réellement à `accounts.google.com`** · **aucun écran de blocage, aucun
avertissement « application non validée »** · `redirect_to` observé en
`https://www.xn-facture.com/api/auth/confirmation?suite=/dashboard&retour=/connexion`
· les sondes `?retour=` et anti-redirection-ouverte répondent juste sur le
domaine réel.

**LE PARCOURS COMPLET EST ÉPROUVÉ — 23 sept. 2026.** Connexion menée à son
terme par l'utilisateur, puis **constatée en base** :

```
jrengou.mail.pro@gmail.com   raw_app_meta_data->>'provider' = 'google'
full_name = « Jacques » (repris de Google, jamais saisi)
entreprise « Jacques.Pro » créée par /bienvenue · plan = discovery
```

La chaîne entière tient donc : Google → callback → session → aucune entreprise
→ `/bienvenue` → `create_company_for_current_user`. **Aucun code spécifique à
Google n'a été nécessaire après le callback** — c'est exactement le chemin du
compte confirmé par email, ce qui était le pari de conception.

⚠️ `requested` vaut `null` sur ce compte, et c'est **correct** : le parcours est
parti de `/connexion`, pas d'un bouton de la grille tarifaire. Ne pas y lire une
régression du transport de formule, qui est éprouvé à part (voir ci-dessus).

### Mot de passe oublié — `/mot-de-passe-oublie`, `/nouveau-mot-de-passe`
Trois étapes : demande (adresse email) → lien reçu par email → choix du nouveau mot de passe,
suivi d'une connexion immédiate. Le lien passe par **`GET /api/auth/confirmation`**, qui
échange le jeton contre une session puis redirige.

- **La route de retour est sous `/api/`** parce que le middleware exclut ce préfixe. Ailleurs,
  il l'aurait renvoyée vers `/connexion` avant exécution — or l'utilisateur qui arrive là n'a
  justement pas encore de session.
- **Deux formes de jeton sont acceptées.** `?code=` (flux PKCE, celui de `@supabase/ssr` par
  défaut) exige que le lien soit ouvert **dans le navigateur qui a fait la demande**, le
  vérificateur étant un cookie ; `?token_hash=&type=` (gabarit d'email utilisant
  `{{ .TokenHash }}`) fonctionne depuis n'importe quel appareil. Le message d'échec dit
  explicitement le cas « autre appareil », sans quoi il est indevinable.
- **`?suite=` n'accepte qu'un chemin interne.** Il transite par Supabase et reviendrait sinon
  en redirection ouverte.
- **La réponse est la même que l'adresse existe ou non.** Dire « compte inconnu » ferait de ce
  formulaire un outil d'énumération de clients. Seule la limite de débit est signalée — sans
  quoi l'utilisateur réessaie en boucle sans jamais rien recevoir.
- **Configuration requise** : `NEXT_PUBLIC_SITE_URL` (sinon l'origine est déduite d'en-têtes
  fournis par le client), et l'adresse `<site>/api/auth/confirmation` déclarée dans Supabase
  sous *Authentication > URL Configuration > Redirect URLs*.
### Envoi des emails — configuration en place (4 sept. 2026)

**Resend est branché comme SMTP de Supabase.** Le service d'email intégré a été abandonné :
il plafonnait à 2 messages par heure, ne livrait qu'aux membres du projet, et — c'est le
point qui l'a condamné — **verrouillait les gabarits**. L'API de gestion refusait toute
modification :

> `Email template modification is not available for free tier projects using the default
> email provider.`

Un SMTP personnalisé débloque les trois d'un coup : livraison, traduction, et forme du lien.

| Réglage | Valeur |
|---|---|
| `smtp_host` / `smtp_user` | `smtp.resend.com` / `resend` (mot de passe = `RESEND_API_KEY`) |
| `smtp_admin_email` | **`no-reply@xn-facture.com`** (17 sept. 2026 ; était `onboarding@resend.dev`) |
| `mailer_autoconfirm` | **`false`** — les adresses sont réellement vérifiées |
| `smtp_sender_name` | `XN-Facture` |
| `rate_limit_email_sent` | 30/h (était 2) |
| `uri_allow_list` | `https://xn-facture.com/**`, `https://www.xn-facture.com/**`, `https://xn-facture.vercel.app/**`, `http://localhost:3000/**` |
| `site_url` | `https://www.xn-facture.com` (16 sept. 2026) |
| Gabarits | Français : `recovery`, `confirmation`, `password_changed_notification`, `email_change`, `email_changed_notification` |

**Les gabarits pointent sur `{{ .TokenHash }}`, pas sur `{{ .ConfirmationURL }}`.** Le lien va
donc directement à l'application et ne dépend d'aucun cookie : il s'ouvre depuis n'importe
quel appareil. Avec `ConfirmationURL` on héritait du flux PKCE, qui exige d'ouvrir le lien
dans le navigateur ayant fait la demande — intenable quand on demande depuis Chrome mobile et
qu'on ouvre le message dans l'application Gmail, c'est-à-dire le cas courant ici.

~~**Deux limites à lever avant l'ouverture au public**~~ — **LES DEUX SONT LEVÉES.**

1. ~~Aucun domaine vérifié chez Resend~~ — **RÉGLÉ le 17 sept. 2026.** Voir « Vérification du
   domaine chez Resend » ci-dessous. `smtp_admin_email` est passé à `no-reply@xn-facture.com`
   et `mailer_autoconfirm` est revenu à `false`.
2. ~~**`site_url` vaut `http://localhost:3000`**~~ — **RÉGLÉ.** Il vaut
   `https://www.xn-facture.com` depuis le 16 sept. 2026, et `uri_allow_list` couvre le nouveau
   domaine, son apex, `xn-facture.vercel.app` et localhost.

   *(Auparavant : les liens envoyés ne fonctionnaient que sur la machine de développement.)*

#### Vérification du domaine chez Resend — VÉRIFIÉ le 17 sept. 2026

Domaine `xn-facture.com`, identifiant Resend `df95aeb0-dc85-4baa-ba4b-a576044a17fd`, région
`eu-west-1` (Irlande). Les quatre enregistrements — TXT `resend._domainkey`, MX `send`,
TXT `send`, CNAME `rsend` — sont publiés dans la zone LWS (voir `xn-facture.com.zone`) et
tous `verified`.

**La validation a mis environ 24 heures**, alors que la documentation de Resend annonce
« souvent moins de 15 minutes ». Le DKIM et le CNAME sont passés en premier, la paire
MX + TXT sur `send` bien plus tard. **Il n'y avait rien à corriger.**

⚠️ **Deux explications ont été proposées puis RÉFUTÉES par la mesure. Ne pas les reprendre :**
(1) le cache négatif des résolveurs — le TTL minimum du SOA vaut 3600 s, et passé ce délai les
enregistrements étaient visibles sur 1.1.1.1, 8.8.8.8, 9.9.9.9 et OpenDNS pendant que Resend
refusait toujours ; (2) les relances de vérification trop fréquentes — une heure de veille
strictement passive n'a rien débloqué non plus. **La cause était l'attente, rien d'autre.**

Ce qui a été vérifié entre-temps, et qui sert de protocole si le cas se reproduit : valeurs
attendues par l'API comparées aux valeurs publiées, **priorité 10 comprise** · les quatre
serveurs `ns17-20.lwsdns.com` · une seule chaîne TXT et un seul MX sur `send`, **aucun CNAME
ni A parasite** qui invaliderait le nœud · aucun CAA · toute la liste de dépannage officielle
de Resend (région, MX multiples, suffixe ajouté par le fournisseur, DNS géré à plusieurs
endroits, CNAME proxifié) — aucune ne s'appliquait.

⚠️ **`POST /domains/:id/verify` REMET TOUS LES ENREGISTREMENTS À `pending`** avant de les
retester, y compris ceux déjà validés. Ne pas y lire une régression. `veille-resend.mjs`, au
bloc-notes, observe sans jamais déclencher.

⚠️ **Le statut ne se déduit pas, il se prouve par un envoi.** `POST /emails` répondait
`403 validation_error` tant que la vérification n'était pas complète — c'est le seul contrôle
qui tranche, et il doit être rejoué après toute modification de la zone.

**Vérifié de bout en bout le 17 sept. 2026**, et non supposé : envoi réel depuis
`no-reply@xn-facture.com` → `delivered` · **inscription** (qui renvoyait un 500 pour tout le
monde) → compte créé, `email_verified: false`, email de confirmation livré, lien suivi jusqu'à
`/bienvenue`, `email_confirmed_at` renseigné **en base** · **mot de passe oublié** → email
livré, sujet français, lien vers `www.xn-facture.com` · **changement d'adresse** (qui renvoyait
`500 Error sending email change email`) → deux emails livrés, les deux liens suivis, adresse
réellement changée en base, connexion avec la nouvelle.

##### Gabarits `email_change` et `email_changed_notification` (17 sept. 2026)

Ils étaient restés **en anglais** — ils n'avaient jamais pu être éprouvés, la fonction
échouant. Traduits, et leur lien passé de `{{ .ConfirmationURL }}` à `{{ .TokenHash }}` comme
les autres : `ConfirmationURL` hérite du flux PKCE, qui exige d'ouvrir le lien dans le
navigateur ayant fait la demande — intenable quand on demande depuis un navigateur et qu'on
ouvre le message dans l'application Gmail du téléphone. `type=email_change` est bien accepté
par `EmailOtpType`, donc par `/api/auth/confirmation` sans modification.

⚠️ **`mailer_secure_email_change_enabled = true` : le gabarit part aux DEUX adresses**,
l'ancienne et la nouvelle, et **les deux liens doivent être suivis** pour que le changement
prenne effet. Le texte le dit à l'utilisateur, sans quoi il attend un effet qui ne vient pas.

⚠️ **PIÈGE DE TEST — le service d'authentification garde les gabarits en cache une dizaine de
minutes.** Deux essais lancés une et deux minutes après la modification ont reçu l'**ancien
gabarit anglais**, alors que l'API de gestion renvoyait déjà le français et qu'aucune chaîne
anglaise ne subsistait nulle part dans la configuration. Le troisième, treize minutes plus
tard, est passé. **Attendre avant de conclure qu'un gabarit n'est pas pris en compte.**

⚠️ `mailer_notifications_email_changed_enabled` vaut **`false`** : le gabarit
`email_changed_notification` est traduit mais **ne part jamais**. À basculer si l'on veut
qu'un changement d'adresse soit notifié — c'est une protection utile contre un détournement
de compte.

**Vérifié de bout en bout le 4 sept. 2026** *(relevé d'époque : l'expéditeur était encore
`onboarding@resend.dev` — voir plus haut pour l'état actuel)* : demande depuis
`/mot-de-passe-oublie` → journal Resend `statut=delivered` vers la boîte réelle, sujet
« Réinitialisez votre mot de passe — XN-Facture » → lien du gabarit rendu avec un vrai jeton
et suivi → `/nouveau-mot-de-passe`, compte reconnu.

### Déploiement Vercel — `www.xn-facture.com`

Dépôt **`github.com/Nrj85/XN-Facture`**, branche `main`, déployée automatiquement. **En ligne
et vérifié le 4 sept. 2026** : connexion, destination mémorisée par `?suite=`, tableau de bord
et factures lus depuis Supabase, lien « Mot de passe oublié ? » fonctionnel.

#### Le domaine propre — `www.xn-facture.com` (16 sept. 2026)

Domaine acheté chez **LWS**, qui reste l'hébergeur DNS. `xn-facture.vercel.app` continue de
répondre et sert de filet.

**`www` est l'adresse officielle, choisie par l'utilisateur**, et `xn-facture.com` redirige
vers elle en 308 — réglage par défaut de Vercel quand on déclare les deux, conservé tel quel.
`NEXT_PUBLIC_SITE_URL`, `site_url` et les liens d'email doivent tous porter la **forme www** :
une divergence ferait traverser une redirection à chaque lien de réinitialisation.

Quatre lignes de la zone LWS ont changé, et **seulement** quatre :

| Ligne | Avant (LWS) | Après (Vercel) |
|---|---|---|
| `@` **A** | `193.203.239.78` | `216.198.79.1` |
| `@` **AAAA** | `2a00:7ee0:8:0:3:3883:0:dab` | **supprimée** |
| `ftp` | CNAME vers `@` | A `193.203.239.78` |
| `www` | CNAME vers `@` | CNAME `48460a88f6a26d4d.vercel-dns-017.com.` |

La zone complète est versionnée dans **`xn-facture.com.zone`**, et l'état antérieur dans
**`xn-facture.com.zone.avant-vercel`**. Les deux servent de marche arrière.

⚠️ **NE JAMAIS accepter l'onglet « Vercel DNS ».** Il propose de basculer les serveurs de noms
sur `ns1/ns2.vercel-dns.com`, ce qui **déplace toute la zone** chez Vercel — lequel ne recrée
que ce qui concerne le web. Disparaîtraient d'un coup le MX, SPF, DKIM, DMARC et **les quatre
enregistrements Resend**. La messagerie du domaine cesserait d'arriver. Vercel n'a besoin que
d'un enregistrement par domaine, pris dans l'onglet **« DNS Records »**.

⚠️ **Supprimer la ligne AAAA est obligatoire, et c'est le piège le plus coûteux.** Elle n'est
pas remplacée par une AAAA Vercel : si on la laisse pointer sur LWS, les visiteurs en **IPv6**
atterrissent sur l'ancien hébergeur pendant que ceux en IPv4 voient l'application. Un site qui
marche une fois sur deux selon le réseau du visiteur, et rien dans les journaux pour le dire.

⚠️ **`ftp` pointait sur `@`** : il aurait suivi le domaine jusque chez Vercel. Figé sur
l'adresse LWS. Même vigilance pour tout futur enregistrement défini comme CNAME vers `@`.

⚠️ **La valeur du CNAME `www` est PROPRE AU PROJET** (`48460a88f6a26d4d.vercel-dns-017.com.`),
elle ne se devine pas. `cname.vercel-dns.com` et `76.76.21.21` restent acceptés en héritage,
mais **c'est l'onglet « DNS Records » du projet qui fait foi** — le recopier, pas le supposer.

**Vérifié, et non supposé** : `https://www.xn-facture.com` → 200 avec le titre attendu et un
certificat valide · `https://xn-facture.com` → 308 vers www · `/dashboard` sans session → 307
vers `/connexion?suite=%2Fdashboard` · pages légales et `/connexion` → 200 · MX, SPF, DKIM,
DMARC et `mail` relus **sur le serveur faisant autorité**, intacts · les quatre lignes Resend
servies par **les quatre** serveurs LWS · aucune AAAA résiduelle · propagation constatée sur
1.1.1.1, 8.8.8.8, 9.9.9.9 et OpenDNS.

##### L'ancienne adresse redirige — `next.config.mjs`, `redirects()`

Vercel continue de servir l'application sur `xn-facture.vercel.app` **et** sur le domaine
propre, et **ne sait pas rediriger son propre sous-domaine `.vercel.app` depuis l'interface**.
Un favori, un onglet resté ouvert ou un lien partagé avant la migration gardait donc
l'ancienne adresse sous les yeux de l'utilisateur, indéfiniment. D'où une règle de
redirection portée par le code, filtrée sur l'en-tête `host`.

⚠️ **`permanent: false` (307), pas 308.** Un 308 est mis en cache durablement par le
navigateur : le jour où le domaine propre poserait problème, `xn-facture.vercel.app` ne
redonnerait plus accès à l'application pour quiconque l'a visitée une fois. **Le filet de
secours doit rester praticable.** Le référencement n'en souffre pas — l'adresse `.vercel.app`
n'est pas l'adresse de marque.

⚠️ **`/api/` est EXCLU de la redirection**, pour la raison exacte qui l'exclut du `matcher` du
middleware : `fetch` suit les redirections sans broncher, et le cookie de session est posé sur
l'**ancien** domaine — une route PDF redirigée vers le nouveau répondrait 401, et le bouton
enregistrerait cette erreur sous le nom du document. La règle du projet tient : **une route
d'API refuse, elle ne redirige pas.**

⚠️ **Les déploiements de prévisualisation ne sont pas touchés** : leur hôte
(`xn-facture-git-<branche>-<compte>.vercel.app`) ne correspond pas à la valeur filtrée.

**Vérifié sur le serveur de production local**, en forgeant l'en-tête `Host` : `/` → 307 ·
`/dashboard` → 307 · `/factures/abc` → 307 · `/connexion?suite=%2Fdashboard` → 307 **avec les
paramètres préservés** · `/api/factures/abc/pdf` → **401 sans redirection** · depuis
`www.xn-facture.com` → 200 · depuis un hôte de prévisualisation → 200.

**Trois variables indispensables** — toutes en type **Config**, sur *All Environments* :

```
NEXT_PUBLIC_SUPABASE_URL       https://tpzmmgcfpnsysaghdqrx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY  (208 caractères)
NEXT_PUBLIC_SITE_URL           https://www.xn-facture.com
```

⚠️ **Ce paragraphe disait « et seulement trois » — c'est devenu faux.** S'y ajoutent les
variables **facultatives** qui n'ouvrent une fonctionnalité que si on les pose, et dont
l'absence est un comportement prévu, jamais une panne :

```
XN_MOMO_MTN, XN_MOMO_ORANGE, XN_PAYMENT_HOLDER, XN_BILLING_EMAIL   encaissement
TARA_API_KEY, TARA_BUSINESS_ID, TARA_WEBHOOK_SECRET                liens de paiement
XN_AUTH_GOOGLE                                                     bouton Google
```

⚠️ **Les trois de Tara sont « Sensitive », Production seulement.** Elles ne sont **jamais**
préfixées `NEXT_PUBLIC_` : la clé Tara transite dans le corps de la requête, la publier la
donnerait à tout visiteur. La liste des variables **interdites** sur Vercel n'a pas changé —
voir juste dessous.

⚠️ **`NEXT_PUBLIC_SITE_URL` restait à `https://xn-facture.vercel.app` au 16 sept. 2026**, le
changement étant à faire dans l'interface Vercel. Il décide de l'adresse inscrite dans les
liens d'email (`siteOrigin()`). **Changer la valeur ne suffit pas** : voir le piège n° 3
ci-dessous, il faut redéployer en décochant le cache de build.

**`SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_ACCESS_TOKEN` ne doivent PAS y être.**
`serviceRoleKey()` existe dans `lib/supabase/config.ts` mais n'est appelé nulle part ; la
poser exposerait une clé qui contourne la RLS sans aucun bénéfice. `SUPABASE_ACCESS_TOKEN` est
un jeton personnel qui pilote *tous* les projets Supabase du compte : il n'a rien à faire sur
un serveur web. `RESEND_API_KEY` non plus — elle vit sur Supabase comme mot de passe SMTP.

Le fichier `.env.vercel.local` (ignoré par git) contient le bloc prêt à coller.

#### Les trois pièges rencontrés — ne pas les rediagnostiquer

**1. Importer `.env.example` au lieu de `.env.local`.** Les deux se ressemblent ; le premier
est versionné et **vide par construction**. Symptôme : quatre variables aux bons noms, toutes
sans valeur.

**2. Une variable `NEXT_PUBLIC_*` ne peut pas être de type « Secret ».** Vercel refuse
d'enregistrer (« Remove the public framework prefix… change the variable to Config ») — mais
une variable déjà enregistrée en Secret **ne se convertit pas** (« Saved secrets are
write-only »). Seule issue : **la supprimer et la recréer en Config**, le type se choisissant
avant le premier enregistrement. C'est légitime ici : ce qui contourne la RLS reste secret,
ce que la RLS protège peut être public.

**3. `NEXT_PUBLIC_*` est inscrit en dur À LA COMPILATION.** Corriger la valeur dans l'interface
ne change **rien** au binaire déjà déployé. Il faut **Redeploy en décochant « Use existing
Build Cache »**. Signature observée : `NEXT_PUBLIC_SITE_URL` — absente du build précédent, donc
laissée en lecture à l'exécution — arrivait correctement, tandis que les deux variables déjà
présentes mais vides restaient vides. Une variable *absente* au build se lit à l'exécution ;
une variable *présente mais vide* est gravée à vide.

#### Comment diagnostiquer, si cela se reproduit

Le test décisif est **comparatif**, sur `/dashboard` sans session :

| | Attendu | Si les clés manquent |
|---|---|---|
| `/dashboard` | `307 → /connexion?suite=%2Fdashboard` | **500** |
| `/` | 307 vers `/connexion` | 307 **sans `Location`**, page blanche |

Le 500 vient de `isConfigured()` faux dans le middleware : il laisse passer, puis la page lève
`ConfigError`. En cas de doute sur *quelle* variable manque, une route temporaire
`app/api/diagnostic/route.ts` renvoyant présence et longueur (jamais les valeurs) tranche en
un déploiement.

⚠️ **Ne pas chercher les clés dans les bundles JavaScript servis.** C'est une fausse piste :
`lib/supabase/client.ts` n'est importé nulle part, tout Supabase passe par le serveur, donc
`NEXT_PUBLIC_SUPABASE_URL` n'apparaît dans aucun bundle client — même en local avec toutes les
clés. L'absence n'y prouve rien.

⚠️ **`/connexion` n'a rien dans son HTML statique** : `useSearchParams` impose un `<Suspense>`,
donc le formulaire n'existe qu'après hydratation. Un `curl | grep` sur cette page ne prouve
rien non plus — il faut inspecter le DOM. Et tester le lien « Mot de passe oublié ? » exige
une session purgée, sinon le middleware renvoie `/connexion` vers `/dashboard`.

---

## 3. Technologies

| Brique | Choix | Pourquoi |
|---|---|---|
| Framework | **Next.js 15.5**, App Router | Route groups, Server Components, route handlers. **Monté depuis 14.2 le 26 sept. 2026 — voir « Audit des paquets » ci-dessous** |
| Bibliothèque UI | **React 19.3** | Montée en même temps que Next, et **par nécessité** : Next 15 embarque son propre React 19 |
| Langage | **TypeScript 5.5** strict + `noUncheckedIndexedAccess` | Un index non vérifié est une source d'erreur silencieuse sur des montants |
| Styles | **Tailwind CSS 3.4**, jetons dans `tailwind.config.ts` | Aucune valeur en dur dans un composant |
| Icônes | **lucide-react** | Attention : certains glyphes portent un `$` — proscrit dans un produit FCFA |
| PDF | **@react-pdf/renderer 4.9** | Runtime Node obligatoire (`export const runtime = 'nodejs'`) |
| Polices | **Archivo** + **Inter**, auto-hébergées (`next/font/local`) | `next/font/google` retombe **silencieusement** sur les polices système si le réseau échoue au build |
| Utilitaires | `clsx` + `tailwind-merge` via `cn()` | — |
| Base et auth | **Supabase** — `@supabase/supabase-js` + `@supabase/ssr` | `@supabase/auth-helpers-nextjs` est déprécié : ne pas y revenir |
| Validation serveur | **zod 4** (`lib/actions/schemas.ts`) | Une Server Action est une route HTTP : le client peut y envoyer n'importe quoi |
| À venir | Déploiement Vercel | — |

Aucune bibliothèque de formulaires : l'état des formulaires reste contrôlé à la main. `zod`
ne sert qu'à la **frontière serveur**, pas à la saisie.

### Audit des paquets — 26 sept. 2026

`npm audit` rendait **5 vulnérabilités, dont 1 critique**, toutes imputables à `next@14.2.35`.

⚠️ **14.2.35 EST LA DERNIÈRE 14.2.x PUBLIÉE.** La branche 14 ne reçoit plus de correctifs :
les avis portent des plages du type `>=13.0.0 <15.5.21`, c'est-à-dire « corrigé en 15.5.21 ».
Rester en 14 n'était pas un choix conservateur, c'était un choix de ne plus être corrigé.

**Résultat après montée : `found 0 vulnerabilities`.**

⚠️ **Toutes les failles ne s'appliquaient pas ici, et le dire honnêtement compte** : le projet
n'utilise **ni `next/image` ni `next/script`**, ce qui écartait les avis Image Optimizer (dont
une RCE) et `beforeInteractive` ; pas d'i18n Pages Router ; pas de serveur personnalisé. La RCE
« serveurs hébergés sous Windows » ne visait pas Vercel — mais visait bien **le serveur de
développement de cette machine**. Restaient applicables : empoisonnement de cache du
middleware, déni de service sur les Server Actions, confusion de cache des corps de réponse,
divulgation des points d'entrée des Server Functions.

#### Les quatre pièges de la montée — tous payés

⚠️ **1. `outputFileTracingIncludes` A QUITTÉ `experimental` EN NEXT 15.** Laissé dedans, il
serait **ignoré en silence** : build vert, et les PDF retombent en 500 sur Vercel — la panne du
5 sept. à l'identique, sans rien pour la relier à la montée de version.

⚠️ **2. `cookies()`, `headers()`, `params`, `searchParams` sont devenus ASYNCHRONES.**
`createClient()` est appelée **63 fois** : la rendre asynchrone aurait voulu dire 63 `await` à
ne pas oublier, sur une application qui a des utilisateurs. `@supabase/ssr` accepte un
adaptateur de cookies asynchrone (`GetAllCookies = () => Promise<…> | …`) : **le `await` vit
donc dans l'adaptateur, et aucun appelant n'a changé.** `siteOrigin()` n'a pas eu cette chance
— elle est devenue `async`, ses quatre appelants l'étaient déjà.

⚠️ **3. LES DEUX ROUTES PDF RÉPONDAIENT 500, ET LE BUILD RÉUSSISSAIT.** Erreur exacte, non
minifiée :

```
Minified React error #31 — object with keys {$$typeof, type, key, props, _owner, _store}
```

« Un objet n'est pas un enfant React valide », alors que l'objet **est** un élément React. La
cause, prouvée et non supposée :

```
next/dist/compiled/react   Symbol.for('react.transitional.element')   → React 19
react du projet            Symbol.for('react.element')                → React 18
```

**Next 15 embarque son propre React 19.** Notre JSX, compilé dans la route contre ce React-là,
produisait des éléments que `@react-pdf/renderer` — tournant sur le React 18 du projet — ne
reconnaissait pas. D'où la montée en **React 19, qui n'est pas cosmétique mais nécessaire.**
`serverExternalPackages: ['@react-pdf/renderer']` a été ajouté au passage et conservé : il
garantit que le paquet est chargé par la résolution Node ordinaire, donc avec un seul React.

⚠️ **4. Next 15 DEVINE la racine du projet** en remontant les dossiers à la recherche d'un
fichier de verrouillage, et en avertit quand il en trouve plusieurs. Un `package-lock.json`
traînait dans le dossier personnel de l'utilisateur. La trace est restée juste, mais elle
reposait sur une supposition — or c'est elle qui décide si les polices de pdfkit sont
embarquées. `outputFileTracingRoot` est désormais **figé** sur le dossier du projet.

#### Le `postcss` imbriqué dans Next

Next épingle `postcss@8.4.31`, vulnérable, et `npm audit` ne proposait que `next@16`. Un
`overrides: { "postcss": "$postcss" }` aligne les **huit** exemplaires sur la dépendance
directe (8.5.28). ⚠️ **npm refuse un override qui contredit la dépendance directe**
(`EOVERRIDE`) : il a fallu relever `devDependencies.postcss` d'abord, puis pointer l'override
dessus par `$postcss`.

⚠️ **Vérifié que l'override ne change RIEN au rendu** : les quatre fichiers CSS produits sont
**identiques à l'octet près**, mêmes longueurs et mêmes empreintes SHA-256 avant et après.
Échanger une faille contre une régression de style aurait été un mauvais marché.

#### Ce que la montée a coûté, mesuré

⚠️ **Le JS partagé passe de 87,3 ko à 103 ko.** La landing elle-même descend à 1,81 ko, mais
son *first load* monte de ~96 ko à 108 ko. Sur l'audience de ce produit — téléphone, réseau
lent — **c'est un vrai coût, pas un détail**, et il vient de React 19 et du runtime de Next 15.
Il n'était pas évitable en restant corrigé.

**Vérifié sur le build final, et non supposé** : `tsc`, `lint`, `build` · **trace pdfkit à 30
fichiers sur les deux routes** · parcours complet compte → entreprise → paramètres → client →
facture émise par le formulaire → base → écran de détail → **PDF réellement lu** · bascule
afficher/masquer sur les 7 champs · contrastes de l'interrupteur · aller-retour
admin ↔ entreprise à 360/390/500/1440 px · sondes du callback, **redirection ouverte toujours
refusée** · en-têtes de sécurité présents · redirection de `xn-facture.vercel.app` en 307 ·
base revenue à 6 entreprises, 6 comptes, 0 orpheline.

⚠️ **LE CONTRÔLE DÉCISIF EST EN PRODUCTION, PAS EN LOCAL — 26 sept. 2026.** La panne des PDF
décrite ci-dessus était un défaut de **bundling** : elle se manifestait au serveur de
production local et **pas du tout** en développement. Un build vert et un `npm run start` qui
répond ne prouvent donc rien sur Vercel, où la trace de fichiers et l'externalisation des
paquets sont rejouées autrement.

**Le parcours complet a donc été rejoué contre `https://www.xn-facture.com`**, après
déploiement : compte jetable créé par le vrai formulaire → entreprise → TVA décochée dans les
paramètres → client inséré → facture émise par le formulaire → relue en base
(`vat_exempt = true`, `vat_rate = 0.00`, `FAC-2026-0001`) → écran de détail (mention affichée,
aucune ligne de taux, pas de « TTC », pas de sous-total) → **route PDF appelée avec le cookie
de session : 200, 4 341 octets, `application/pdf`** → document **réellement lu** par
`pdftotext` :

```
Total              1 000 000 FCFA
TVA non applicable
```

Ménage vérifié après coup : **6 entreprises, 6 comptes, 0 orpheline, 0 ligne de journal
orpheline, un seul administrateur — le vrai.**

⚠️ **Le script de parcours prend son adresse de l'environnement** (`SITE`, défaut
`http://localhost:3000`) : c'est ce qui permet de le pointer sur la production sans le
modifier. **À rejouer ainsi après toute montée de version de Next ou de React**, et pas
seulement en local.

⚠️ **PIÈGE DE TEST — mon propre jeu d'essai a fait échouer une assertion.** L'entreprise
jetable s'appelait « Essai TVA `<suffixe aléatoire>` », et l'assertion « aucune ligne de taux »
cherchait `/TVA[ ]+[0-9]/`. Quand le suffixe commençait par un chiffre, elle matchait **le nom
de l'entreprise**. Échec intermittent, page parfaitement correcte — confirmé en capture.
**Ne jamais mettre dans une donnée de test un mot que les assertions recherchent.**

### Avis de sécurité Supabase — 26 sept. 2026, migration 0015

⚠️ **`npm audit` NE VOIT QUE LES PAQUETS. Il rendait `found 0 vulnerabilities` pendant que
Supabase signalait 36 avis, dont 2 en ERROR.** Ce sont deux inventaires disjoints, et l'un ne
renseigne en rien sur l'autre. **Les deux se relèvent :**

```bash
npm audit                                                   # les paquets npm
GET https://api.supabase.com/v1/projects/<ref>/advisors/security      # la base
```

**Résultat : 36 avis → 19.** Et le point le plus important de cette section :

⚠️ **AUCUNE FAILLE N'ÉTAIT EXPLOITABLE, et le dire honnêtement compte plus que le chiffre.**
Les 30 avis « fonction `security definer` exécutable » ont tous été **essayés depuis
l'extérieur avec la clé `anon`** avant d'écrire une ligne de correctif. Chaque fonction porte sa
garde interne, et chacune a refusé :

```
rpc create_company_for_current_user   401  « Authentification requise. »
rpc next_document_number              401  « Accès refusé à cette entreprise. »
rpc attach_payment_links              401  « Aucune entreprise pour ce compte. »
rpc start_subscription_order          401  « Aucune entreprise pour ce compte. »
GET admin_actors                      401  permission denied for view
```

Sans session, `auth.uid()` est nul : `current_company_id()` rend `null`, `is_company_member()`
rend `false`. La migration 0015 retire une **surface**, elle ne referme pas une porte.

#### Le défaut réel : `revoke all from public` ne suffit pas sur Supabase

⚠️ **Les migrations 0002, 0006, 0009 et 0010 portent un commentaire FAUX** : « Par défaut,
PostgreSQL accorde l'exécution à `public`, ce qui inclut le rôle anonyme. On restreint aux
comptes authentifiés. » Supabase pose un `alter default privileges … grant execute on functions
to anon, authenticated, service_role` : chaque fonction reçoit donc un droit **nominatif** pour
`anon`, en plus du droit implicite de `public`. Révoquer `public` retire le second et laisse le
premier. **Mesuré avant correctif : `anon` avait `EXECUTE` sur 14 fonctions `security definer`**,
dont toutes celles que ces commentaires déclaraient réservées. 0005 et 0012 s'en sortaient parce
qu'elles nomment `anon` explicitement.

⚠️ **ET LA RÉCIPROQUE EST VRAIE AUSSI — payé dans la même heure.** Un premier jet de 0015 ne
révoquait que `anon, authenticated` : `log_activity` s'est fermée, les trois autres fonctions de
déclencheur **non**, parce que leurs migrations n'avaient jamais révoqué `public` et que `anon`
en est membre. **Les deux formes sont nécessaires, aucune ne remplace l'autre.** Le seul contrôle
qui tranche est l'ACL brute, où une entrée sans rôle à gauche désigne PUBLIC :

```sql
select proacl from pg_proc where proname = '…';
--  =X/postgres            ⇒ PUBLIC a EXECUTE          (encore ouvert)
--  postgres=X/postgres    ⇒ nominatif seulement       (fermé)
```

⚠️ **`has_function_privilege('anon', …)` est le bon juge, PAS la lecture du fichier de
migration.** Le fichier disait vrai sur son intention et faux sur son effet pendant des semaines.

#### Ce qui reste signalé, et pourquoi on n'y touche pas

| Avis restant | Pourquoi il reste |
|---|---|
| ~~`auth_users_exposed`~~ (ERROR) | **DISPARU le 8 oct. 2026** — `admin_actors` n'est plus une vue mais une fonction (0019 + 0020) |
| ~~`security_definer_view`~~ (ERROR) | **DISPARU le 8 oct. 2026**, pour la même raison : le linter ne détecte que les vues |
| `set_marketing_preference` ouverte à `anon` | **Voulu, et à ne pas « corriger ».** Le désabonnement se clique depuis une boîte mail, sans session ; son autorisation vient du jeton d'URL (0012). La fermer supprimerait la page pour tout le monde |
| `rls_auto_enable` ouverte à `anon` | Fonction de Supabase, pas la nôtre. Elle rend `event_trigger` : PostgREST ne l'expose pas |
| 13 fonctions ouvertes à `authenticated` | C'est le produit. Un membre connecté DOIT pouvoir créer son entreprise, numéroter ses factures, commander une formule. Chacune porte sa garde interne |
| `extension_in_public` (`pg_net`) | Géré par Supabase |
| `auth_leaked_password_protection` | **Bloqué : `PATCH /config/auth` répond `402 Payment Required`** — réglage réservé à un plan Supabase payant. Décision de l'utilisateur, non prise |

#### `admin_actors` était MODIFIABLE — migration 0018 (7 oct. 2026)

⚠️ **J'AVAIS CLASSÉ CET AVIS SANS SUITE LE 26 sept., ET J'AVAIS TORT.** Le tableau ci-dessus
disait « le lint ne sait pas lire une clause `where` — faux positifs ». C'était exact sur la
LECTURE, et **mon analyse n'avait regardé que la lecture**. L'utilisateur a reposé la question
le 7 oct. ; en remesurant au lieu de reciter le document, voici ce qui est sorti :

```
administrateur de plateforme, une seule requete REST
  DELETE /rest/v1/admin_actors?id=eq.<uuid>   ->  HTTP 200, ligne rendue
  le compte auth.users cible N EXISTAIT PLUS
```

**Trois faits se combinaient**, et aucun n’était suffisant seul :

1. la vue est **`security definer`** (`security_invoker` non posé), donc elle atteint
   `auth.users` ;
2. elle est **auto-modifiable** — un seul `from`, pas de `group by` ni de `distinct` —, donc
   PostgreSQL y propage `delete` et `update` ;
3. `authenticated` détenait **INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER** dessus.

La clause `where is_platform_admin()` filtrait bien : un compte ordinaire touchait **zéro
ligne**. Ce n'était donc pas une fuite externe, mais une **élévation à l'intérieur de l'espace
d'administration**, qui est en LECTURE SEULE par décision explicite (§8).

⚠️ **L'ORIGINE EST LE MÊME RÉGLAGE PAR DÉFAUT QUE 0015** : `alter default privileges … grant
all on tables to anon, authenticated`. **Toute vue créée ici naît modifiable.** Une vue
`security definer` sur une table système doit systématiquement se faire retirer ses droits
d'écriture, dans la migration qui la crée.

⚠️ **ON NE PASSE PAS LA VUE EN `security_invoker` — ce serait la casser en silence.** Un
compte `authenticated`, même administrateur, n'a aucun droit sur `auth.users` : la vue ne
rendrait plus rien et `/admin` afficherait une liste vide **sans la moindre erreur**. Le
`security definer` lui permet de lire, la garde `where` l’y autorise : les deux se tiennent.
L'avis `security_definer_view` restera donc affiché, et celui-là est bien un faux positif.

⚠️ **UNE SEULE AUTRE VUE EXISTE** (`subscription_reminders_status`) et elle n'avait **aucun**
droit d'écriture — vérifié dans le même passage, pas supposé.

**Vérifié en rejouant la MÊME sonde avant et après (7 contrôles), avec deux comptes
jetables dont la cible du `delete`** :

```
AVANT   administrateur  DELETE -> HTTP 200, le compte cible a DISPARU
APRES   compte ordinaire  lecture 0 ligne · DELETE 403
        administrateur    lecture 10 lignes (son role, intact)
                          DELETE 403 permission denied for view admin_actors
                          PATCH  403 — adresse intacte
                          LE COMPTE CIBLE EXISTE TOUJOURS
menage  8 comptes, 8 entreprises, un seul administrateur — le vrai
```

⚠️ **PIÈGE DE TEST PAYÉ : mon contrôle du `PATCH` ne prouvait rien au premier passage.** Il
s'exécutait APRÈS le `delete` réussi, donc sur une ligne déjà supprimée : « 0 ligne modifiée »
était vrai pour la mauvaise raison. **Un contrôle qui suit une opération destructrice doit
être rejoué sur une cible vivante**, sinon il mesure l'absence, pas la protection.

#### `admin_actors` devient une FONCTION — migrations 0019 + 0020 (8 oct. 2026)

⚠️ **IL N'Y A PLUS AUCUN AVIS `ERROR` SUR CE PROJET.** Mesuré avant et après :

```
AVANT   total 19   ERROR 2   WARN 17
APRES   total 18   ERROR 0   WARN 18
```

⚠️ **UN WARN DE PLUS, ET C'EST NORMAL** :
`authenticated_security_definer_function_executable` passe de 13 à 14 — la nouvelle fonction
en est une. C'est la catégorie déjà décrite plus haut comme « c'est le produit ».

**Pourquoi 0018 ne suffisait pas.** Elle a fermé l'ÉCRITURE ; le linter ne la regarde pas.
Sa définition ne vise que la forme :

> Detects if `auth.users` is exposed to anon or authenticated roles **via a view or
> materialized view** in schemas exposed to PostgREST.

Tant qu'`admin_actors` était une vue dans `public` avec un `select` pour `authenticated` — ce
qui fait vivre l'écran `/admin` — il signalait. Et `security_definer_view` disait une chose
simplement vraie.

⚠️ **MAIS FAIRE TAIRE UN LINTER SERAIT UN MAUVAIS MOTIF À LUI SEUL.** La vraie raison est
ailleurs : **une fonction ne peut pas être auto-modifiable.** Le défaut de 0018 tenait à ce
qu'une vue à un seul `from`, sans `group by` ni `distinct`, propage `delete` et `update`
jusqu'à `auth.users`. 0018 l'a refermé par des `revoke` — **qu'une migration future pouvait
rouvrir sans bruit.** Avec une fonction, le chemin n'existe plus : il n'y a plus rien à
refermer.

⚠️ **DEUX MIGRATIONS, ET L'ORDRE EST LE POINT.** 0019 crée la fonction en **laissant la vue
en place** ; le code passe à `.rpc()`, on déploie, on vérifie ; **puis** 0020 retire la vue.
Dans l'autre ordre, `/admin` serait cassé entre la migration et la fin du déploiement Vercel.
Les deux coexistent sans conflit — PostgreSQL range relations et routines dans des espaces de
noms distincts, et PostgREST les sert à deux adresses (`/admin_actors` contre
`/rpc/admin_actors`).

⚠️ **LE PIÈGE DE 0015 SE REPRODUIT À L'IDENTIQUE SUR LES FONCTIONS.** Supabase accorde
`execute` à `anon` par défaut : il faut révoquer `public` **et** `anon`, aucune des deux
formes ne remplaçant l'autre. Le juge est l'ACL brute, pas le fichier :

```
select proacl from pg_proc where proname = 'admin_actors';
  {postgres=X/postgres, authenticated=X/postgres, service_role=X/postgres}
  -- aucune entree nue « =X/postgres » ⇒ PUBLIC n a rien
```

⚠️ **`search_path = ''` OBLIGE À TOUT QUALIFIER** — `auth.users` comme
`public.is_platform_admin()`. L'oublier ne casse pas la création, seulement l'exécution.
Et `auth.users.email` est un `character varying` : sans le cast `::text`, le type de retour
déclaré ne correspond pas et la fonction échoue **à l'exécution**.

⚠️ **LE TRI EST PASSÉ EN TYPESCRIPT.** La vue ordonnait en SQL via `.order()`. PostgREST sait
ordonner le résultat d'une fonction, mais je ne veux pas que le classement de cet écran
dépende de ce détail de comportement : neuf lignes se trient en mémoire pour rien.

⚠️ **`tsc` NE POUVAIT PAS ATTRAPER UNE RPC FAUSSE — vrai le 8 oct., FAUX depuis le 9.** Le
client Supabase n'était pas typé (§4) : `.rpc('nom_inexistant')` compilait, et l'écran aurait
affiché une liste **vide sans la moindre erreur**. Le générique `<Database>` a été posé depuis,
et `tsc` refuse désormais un nom de fonction inconnu.

⚠️ **Mais regarder `/admin` avec un administrateur réel reste le contrôle qui tranche** : le
typage vérifie le NOM, pas que la fonction rende ce qu'on croit.

**Vérifié — 10 contrôles sur la fonction, 11 sur les écrans, EN PRODUCTION** :

```
anonyme             RPC refusee par les DROITS (401, 42501)
authentifie simple  200 et ZERO ligne — un refus, pas une erreur
administrateur      9 lignes · les 5 colonnes aux memes noms · email en texte
                    · email_confirme en booleen · autant de lignes que de
                      comptes reels
contre-epreuve      DELETE sur la RPC -> 405, nombre de comptes INCHANGE
/admin en prod      la page s ouvre · 37 adresses affichees · 17 lignes
                    · le vrai administrateur ET le compte jetable
export CSV          200, porte l adresse du titulaire
menage              8 comptes, 8 entreprises, 0 orpheline,
                    un seul administrateur — le vrai
```

⚠️ **LE CONTRÔLE DÉCISIF EST CELUI D'APRÈS 0020.** Tant que la vue existait, la production
passait les tests **quelle que soit la version du code déployée** — l'ancien chemin
fonctionnait encore. C'est le passage mené **une fois la vue supprimée** qui prouve que le
code neuf est en ligne. Un test qui réussirait aussi bien avec l'ancien code ne mesure rien :
même famille que l'assertion qui ne peut pas échouer du §9.

⚠️ **UN ÉCHEC TRANSITOIRE A FAIT PEUR POUR RIEN, et il faut savoir le reconnaître.** Le
premier passage après 0020 a échoué **à la connexion**, pas sur `/admin` — donc sans rapport
avec la vue, que la connexion ne touche pas. Vérifié aussitôt : `/auth/v1/token` répondait
200, aucune limite de débit. C'était une Server Action froide. **Lire à QUELLE étape un test
échoue avant d'incriminer le changement qu'on vient de faire.**

#### Revue de sécurité du 8 oct. 2026 — trois défauts dans mon travail de la veille

Les trois portaient sur des **fichiers**, pas sur la base : l'état appliqué était correct
(ACL mesurée). Ce qui était faux, c'est la **procédure écrite** — donc ce que quelqu'un
referait en la suivant.

⚠️ **1. MA MARCHE ARRIÈRE REMETTAIT LA FAILLE QUE 0018 AVAIT FERMÉE.** Le bloc « si jamais »
de 0020 recopiait :

```sql
revoke all on public.admin_actors from public, anon;   -- 0020 ET 0005, ligne 37
```

**Mot pour mot les lignes 37-38 de 0005** — celles qui ont laissé la vue modifiable pendant
des semaines. 0018 a eu besoin de **TROIS** révocations, et `authenticated` est **la seule
qui comptait** : révoquer `public` et `anon` ne lui retire rien, puisqu'il détient un droit
nominatif. Pire, mon avertissement disait « NE PAS LA RECRÉER SANS LES DEUX `revoke` » — il
**validait** la forme cassée. Corrigé : trois révocations, la décisive signalée.

⚠️ **2. 0020 POUVAIT S'APPLIQUER AVANT 0019.** L'en-tête disait « à n'appliquer qu'une fois
0019 en ligne », et rien ne l'empêchait. Appliquée seule, elle retire la seule source de
données de `/admin` — et comme les appels ne regardent pas leur erreur, l'écran afficherait
« 0 compte » **sans la moindre alerte**. **Une consigne qu'on peut ignorer sans conséquence
visible n'est pas une protection** : elle est devenue un bloc `do $ … raise exception $`.

**Éprouvée AVEC sa contre-épreuve**, sans quoi elle ne prouverait rien :

```
0020 rejouee, la fonction presente   HTTP 201 — passe
meme garde, nom INEXISTANT           P0001 « garde declenchee » — elle MORD
```

⚠️ **3. 0019 N'ÉTAIT PAS TRANSACTIONNELLE, alors que 0005 l'était.** Sans `begin;`/`commit;`,
le `create or replace` valide seul : si la session tombe ou si un `revoke` échoue, la fonction
reste en place **avec l'`execute` que Supabase accorde par défaut à `anon`**. La garde `where`
renverrait toujours zéro ligne, donc **rien ne se verrait**. Corrigé.

⚠️ **ET MA NOTE SUR 0005 CASSAIT LE REJEU** — le contrôle obligatoire du §9. Elle disait « ne
pas le rejouer tel quel » ; or 0018 fait `revoke all on public.admin_actors` **sans
`if exists`**, et `revoke` n’en accepte pas. Mesuré :

```
revoke all on public.admin_actors from public;
  ERROR  42P01: relation "public.admin_actors" does not exist
```

Sauter 0005 arrêtait donc le rejeu avant 0019 et 0020. **Le rejouer est sans danger** : 0020
supprime la vue à la fin.

##### `npm audit` : 3 avis en production, AUCUN applicable — et le dire compte plus que le chiffre

CLAUDE.md annonçait « found 0 vulnerabilities » depuis le 26 sept. C'était vrai ce jour-là ;
de nouveaux avis ont paru depuis. Relevé le 8 oct. : **3 en production** (2 hautes,
1 modérée), 12 avec les dépendances de développement. Comme le 26 sept., le compte ne suffit
pas — il faut regarder si le chemin existe **ici** :

| Avis | Origine | Applicable ? |
|---|---|---|
| `next` 15.0.0–15.5.26, empoisonnement de cache SSG/ISR (modéré) | dépendance directe | **NON, pour deux raisons indépendantes.** L'avis dit : « This vulnerability specifically affects self-hosted Next.js applications. The issue does not affect applications deployed on Vercel's managed platform. » Et il exige « a root-level catch-all page » — **le projet n'en a aucune** (vérifié : aucun `[...]` ni `[[...]]` sous `app/`). Corrigé en 15.5.27 |
| `sharp` <0.35.5, CVE librsvg (haute) | transitive, via `next` | **NON.** `sharp` n'est tiré que par l'optimiseur d'images, et le projet n'utilise **ni `next/image` ni `next/script`** — vérifié par `grep`, zéro occurrence. Même raisonnement qu'au 26 sept. |
| `source-map-js` 1.0.0–1.2.1, déni de service (haute) | transitive, via `postcss` | **NON.** `postcss` est un outil de **build** : rien de tout cela ne tourne en production |

⚠️ **CELA NE VEUT PAS DIRE QU'IL NE FAUT RIEN FAIRE.** Les trois correctifs sont
**non cassants** (`fixAvailable: true`, aucune version majeure), et la leçon du 26 sept. vaut
toujours : « rester en 14 n'était pas un choix conservateur, c'était un choix de ne plus être
corrigé ». **Mais une montée de `next`, même de `.26` à `.27`, oblige à rejouer le contrôle
de la trace pdfkit (30 fichiers sur les deux routes PDF) et le parcours complet EN
PRODUCTION** — c'est la règle du §3. À faire comme une tâche à part entière, pas en passant.

##### Ce que la revue a aussi contrôlé, et qui est sain

```
secrets en dur            aucun (motifs sk- / re_ / eyJ / service_role)
.env* versionnes          seul .env.example, vide par construction
dangerouslySetInnerHTML   AUCUN — seulement 2 mentions en COMMENTAIRE, qui
  et innerHTML            expliquent pourquoi il n y en a pas. Le raisonnement
                          de la CSP (§3) tient toujours
ACL de admin_actors()     {postgres, authenticated, service_role} — aucune
                          entree nue, donc PUBLIC n a rien
```

#### `pg_net` — SSRF latent, pas atteignable

`net.http_post`, `http_get`, `http_delete` et `http_collect_response` étaient exécutables par
`anon`. Une base qui émet des requêtes HTTP arbitraires est un SSRF **si on peut l'atteindre** :

```
POST /rest/v1/rpc/http_post                          404  PGRST202
POST /rest/v1/rpc/http_post  (Content-Profile: net)
  406  « Only the following schemas are exposed: public, graphql_public »
```

Le schéma `net` n'est pas exposé — **c'est là qu'est la vraie protection.** Les droits
nominatifs d'`anon` ont été retirés, mais **le droit de PUBLIC subsiste** : ces fonctions
appartiennent à `supabase_admin`, et `postgres` ne peut pas révoquer ce qu'il n'a pas accordé.

⚠️ **Supabase porte un déclencheur d'événement `issue_pg_net_access` → `grant_pg_net_access`,
qui réaccorde ces droits à chaque DDL sur l'extension.** Une mise à jour de `pg_net` peut donc
annuler ce durcissement en silence. Ne pas y lire une intervention manuelle.

#### Mot de passe compromis — le code est prêt, le réglage non

⚠️ **ACTIVER `password_hibp_enabled` SANS TOUCHER À `translateAuthError` AFFICHERAIT UN MESSAGE
FAUX.** Supabase refuse alors avec `weak_password` / « Password is known to be weak and easy to
guess » — un message qui contient le mot `password`, donc attrapé par le fourre-tout de
`lib/auth-errors.ts`, qui répondait **« Mot de passe trop court : 8 caractères au minimum »** sur
un mot de passe de trente caractères. La personne le rallonge, se fait refuser encore, et rien
ne le lui explique. Le cas dédié est **écrit, déployé et placé AVANT le fourre-tout** ; il
n'attend que le réglage, et ne nuit pas en attendant.

⚠️ ~~**`password_min_length` vaut 6 côté Supabase**~~ — **IL VAUT 8, relevé le
7 oct. 2026.** Ce paragraphe annonçait un `PATCH` à reprendre séparément de HIBP : **il n'y a
plus rien à reprendre.** Supabase et l'application exigent tous deux 8 caractères
(`lib/actions/auth.ts:158` et `:310`, `lib/actions/account.ts:62`), donc l'écart qui ne
valait que pour un appel direct à `/auth/v1/signup` avec la clé `anon` a disparu.

```
GET /v1/projects/<ref>/config/auth
  password_min_length        8
  password_hibp_enabled      false   (toujours bloqué, 402 — plan payant)
  security_captcha_enabled   false
```

#### Vérifié après migration, et non supposé

```
anon, 8 sondes REST     permission denied for function / for view — le refus vient
                        désormais de la couche de DROITS, avant le corps de la fonction
désabonnement anon      toujours 200 — la page publique n'est pas cassée
déclencheurs            log_activity écrit · create_default_subscription crée la formule
                        discovery · touch_updated_at ÉCRASE une date de 2020 imposée à la
                        main (5 déclencheurs branchés) · enforce_invoice_quota refuse hors
                        déclencheur (« trigger functions can only be called as trigger »)
parcours complet        rejoué EN PRODUCTION : compte → entreprise → TVA décochée → client
                        → facture émise → base → détail → PDF 200, 4 338 octets
relances                postgres garde EXECUTE sur net.http_post · tâche active à 0 7 * * *
                        · dernier passage « succeeded » le 26/09/2026 07:00
base                    6 entreprises, 6 comptes, 0 orpheline, 0 journal orphelin,
                        un seul administrateur — le vrai
```

⚠️ **PIÈGE DE TEST PAYÉ ICI — `now()` NE BOUGE PAS DANS UNE TRANSACTION.** Mon contrôle de
`touch_updated_at` comparait `updated_at` avant et après une mise à jour, avec un `pg_sleep`
entre les deux : il rendait `false` sur un déclencheur parfaitement fonctionnel, `now()` étant
l'heure de **début de transaction**. Le contrôle qui tranche est de **tenter d'imposer une date
ancienne** et de vérifier que le déclencheur l'écrase.

⚠️ **PIÈGE DE TEST — `raise notice` NE REMONTE PAS par `POST /database/query`.** Un premier
script rendait ses constats en `notice` : la réponse était `[]`, et j'ai cru à un échec des
déclencheurs. Écrire les constats dans une **table temporaire** et finir par un `select`.
Corollaire payé dans le même script : un `exception when others then null` autour d'une erreur
de typage a **annulé silencieusement** l'insertion d'essai, et le bloc suivant travaillait sur
une entreprise inexistante — trois contrôles annonçaient un défaut là où la base avait raison.

### Revue de sécurité applicative — 26–28 sept. 2026

Demandée par l'utilisateur après l'audit des paquets et les avis Supabase, **qui n'avaient rien
trouvé d'exploitable**. Celle-ci, menée en relisant le code plutôt qu'en interrogeant un outil,
a trouvé **une vraie faille**. C'est la leçon à retenir : `npm audit` voit les paquets, les avis
Supabase voient la base, et **aucun des deux ne lit le code de l'application**.

#### 1. SSRF par le champ du logo — la seule faille exploitable trouvée

⚠️ **`logoDataUrl` ÉTAIT UN `z.string()` NU**, et sa valeur part telle quelle dans
`<Image src={company.logoDataUrl} />` (`lib/pdf/invoice-document.tsx`). **`@react-pdf` accepte
une URL distante et va la chercher depuis le serveur.**

Le chemin tenait en quatre gestes, ouverts à n'importe qui puisque l'inscription est publique :
créer un compte → créer son entreprise → envoyer `logoDataUrl = 'http://169.254.169.254/…'`
**directement à la Server Action** (le redimensionnement du navigateur rasterise tout en PNG,
mais rien n'obligeait à passer par lui) → télécharger sa propre facture.

**PROUVÉ, et non déduit** : un écouteur HTTP local a reçu la requête sortante, agent `node`, et
**le PDF a été produit quand même** — 1 174 octets, aucune erreur visible. Un SSRF aveugle et
**silencieux**, donc invisible dans les journaux applicatifs.

⚠️ **Le premier jet du contrôle a planté en prouvant le point.** L'écouteur servait un PNG 1×1
dont le base64 était malformé : `png-js` a levé `Z_DATA_ERROR` **dans un rappel zlib**, une
exception asynchrone qu'aucun `try/catch` ne rattrape, et le script est mort. Or pour échouer à
décoder l'image, il fallait l'avoir **téléchargée**. Répondre `404` en texte évite le décodeur
et laisse le compteur de l'écouteur trancher.

**DEUX filtres, et les deux sont nécessaires** — même forme, deux rôles distincts :

| Où | Rôle |
|---|---|
| `logoDataUrlSchema` (`lib/actions/schemas.ts`) | Empêche d'**écrire** autre chose qu'une image en ligne |
| `withSafeLogo()` (`lib/pdf/build.ts`) | Empêche d'**imprimer** autre chose |

Le second n'est pas redondant : `companies_update` laisse un membre modifier n'importe quelle
colonne, donc une ligne peut arriver en base par un `PATCH` REST, un script de reprise ou une
restauration, **sans passer par le schéma**. Un logo écarté ne fait pas échouer le document —
il disparaît, et l'en-tête retombe sur les deux initiales déjà prévues.

⚠️ **LISTE BLANCHE, PAS LISTE NOIRE.** Seul `data:image/(png|jpeg|webp);base64,…` passe. Pas de
`http:`, pas de `https:`, pas de `file:`. **`image/svg+xml` est exclu délibérément** : un SVG est
un document, il porte du script, et il finit dans un `<img>` de l'aperçu comme dans le PDF.

⚠️ **Contrôle mené AVANT de poser le filtre : le seul logo en base est un
`data:image/png;base64,` de 3 758 caractères, il passe.** Sans ce contrôle, un logo légitime
refusé aurait bloqué l'enregistrement des paramètres de cette entreprise, sans rapport apparent
avec le logo.

**11 cas essayés, sur les expressions extraites des fichiers réels** (et non recopiées dans le
test) : les 2 légitimes acceptés · adresse locale, métadonnées d'instance `169.254.169.254`,
domaine tiers, `file://`, SVG, HTML déguisé en `data:`, `javascript:`, espaces en tête, retour à
la ligne injecté — **tous refusés aux deux étages, 0 requête sortante.**

#### 2. Politique de sécurité du contenu — elle manquait

Cinq en-têtes étaient servis, la CSP non. Voir `next.config.mjs`, qui porte le raisonnement
complet. L'essentiel :

⚠️ **`'unsafe-inline'` SUR `script-src` EST UN COMPROMIS ASSUMÉ : la politique NE BLOQUE PAS un
script injecté en ligne.** Next insère la charge RSC dans des `<script>` en ligne variables ;
les autoriser demande un `nonce` ou `'unsafe-inline'`. Le `nonce` est lu par Next dans l'en-tête
de la **requête**, ce qui **rend la page dynamique** — or `/` et les trois pages légales sont
STATIQUES par décision documentée, et une page prérendue ne peut pas porter un `nonce` engendré
à la requête : ses scripts seraient bloqués et la page cesserait de fonctionner.

**Ce qui est bloqué malgré tout** : script d'un domaine tiers, `<object>`/`<embed>`, affichage
en iframe, réécriture des URL par un `<base>`, et **envoi d'un formulaire vers un autre
domaine** — l'exfiltration, c'est-à-dire l'étape qui transforme une injection en vol.

⚠️ **CE QUI PROTÈGE RÉELLEMENT DE L'INJECTION EN LIGNE RESTE LE CODE**, et cela repose sur
trois faits vérifiés : React échappe tout ce qu'il affiche · **le dépôt ne contient aucun
`dangerouslySetInnerHTML` ni aucun `innerHTML`** · les deux sorties où une chaîne d'utilisateur
devient une URL sont filtrées à part (liens de paiement par schéma, logo par format).
**Si l'un de ces trois faits cesse d'être vrai, la CSP ne rattrapera pas la faute** — c'est le
moment de passer au `nonce` et d'accepter la landing dynamique.

⚠️ **`'unsafe-eval'` est ajouté EN DÉVELOPPEMENT SEULEMENT** : le rechargement à chaud de Next
évalue par `eval`, et sans cette exception `npm run dev` s'arrête sur un écran blanc. **Vérifié
sur l'en-tête réellement servi en production : l'exception est absente.**

⚠️ **`Strict-Transport-Security` n'est PAS posé ici**, délibérément. Vercel le sert déjà. Y
ajouter `includeSubDomains` forcerait HTTPS sur **tous** les sous-domaines, dont `mail.` et
`webmail.` restés chez LWS : la messagerie deviendrait inaccessible, et le symptôme
n'apparaîtrait pas sur le site.

⚠️ **`connect-src` admet `https://*.supabase.co`** bien qu'aucun trafic navigateur → Supabase
n'existe aujourd'hui (`lib/supabase/client.ts` n'est importé nulle part). C'est une précaution :
le jour où il en existerait, l'absence de cette ligne se manifesterait par une panne
silencieuse chez l'utilisateur.

#### 3. Double authentification (TOTP) — `lib/actions/mfa.ts`

⚠️ **AUCUNE INTERFACE N'EXISTAIT, alors que `mfa_totp_enroll_enabled` valait `true` chez
Supabase.** La capacité était là, inatteignable. Pour un outil qui porte la comptabilité de
quelqu'un, sur un téléphone souvent partagé, le mot de passe était le seul mur.

⚠️ **LE FACTEUR EST INUTILE SANS LA GARDE, et ce serait PIRE QUE RIEN.** Supabase émet une
session **`aal1`** après le seul mot de passe, **même pour un compte qui a un facteur vérifié** :
il n'interdit rien de lui-même. Sans contrôle de notre côté, l'utilisateur activerait la
fonction, lirait « activée » à l'écran, et son mot de passe continuerait d'ouvrir seul son
compte — une fausse assurance, la version la plus nuisible du contrôle mort du §6.1.

⚠️ **LA GARDE VIT DANS `getSession()`, ET NULLE PART AILLEURS** (`lib/db/queries.ts`), parce
que c'est le **seul** point par lequel tout passe : les pages via `requireSession()`, et les
routes d'API — PDF facture, PDF devis, export CSV — qui l'appellent en direct. Le middleware
aurait laissé les routes d'API dehors (`api/` est hors du `matcher`) ; la coquille applicative
aurait laissé dehors `/admin`, qui a son propre groupe. Les routes d'API répondent **401 JSON
sans modification**, leur `if (!auth.ok)` couvrant le nouveau motif.

⚠️ **Aucun appel réseau supplémentaire** : `user.factors` arrive avec le `getUser()` déjà fait,
et la condition sort à la première ligne pour les comptes sans facteur — le cas général.

⚠️ **`/verification` NE DOIT JAMAIS APPELER `requireSession()`.** C'est la page où l'on arrive
en `aal1`, et `requireSession()` y redirige : l'appeler produirait une boucle, donc
`ERR_TOO_MANY_REDIRECTS` et **aucun moyen d'entrer dans son compte**. Elle fait son contrôle à
la main, et renvoie au tableau de bord si la session est déjà `aal2` ou s'il n'y a aucun
facteur — cas réel quand on revient sur l'adresse par l'historique.

⚠️ **UN CODE VALIDE EST EXIGÉ POUR DÉSACTIVER, PAS LE MOT DE PASSE.** Désactiver est
précisément ce que ferait quelqu'un ayant trouvé un navigateur déverrouillé. Un code prouve la
**possession de l'appareil**, qui est ce que la fonction protège, et il ne touche pas à la
session. Quelqu'un qui perd son téléphone ne peut plus désactiver seul — compromis assumé, la
sortie passe par la console SQL :
`delete from auth.mfa_factors where user_id = '<uuid>';`

⚠️ **VÉRIFIER LE MOT DE PASSE ACTUEL REMPLAÇAIT LA SESSION — défaut préexistant révélé par la
double authentification.** `updatePasswordAction` contrôle l'ancien mot de passe en tentant une
connexion ; une connexion **réussie** émet une session neuve et l'écrit dans les cookies. Cette
session est en `aal1` : la garde aurait renvoyé l'utilisateur sur l'écran de code **juste après
un changement de mot de passe réussi**, qu'il aurait pris pour un échec. D'où
`createIsolatedClient()` (`lib/supabase/server.ts`), qui ne lit ni n'écrit aucun cookie.

⚠️ **TOTP SEULEMENT, pas de SMS** — détournement de carte SIM, interception, et un coût par
message. TOTP fonctionne hors ligne, ce qui compte sur un réseau intermittent.
**Un seul facteur par compte**, là où Supabase en accepte dix : plusieurs demanderaient une
liste, des noms, un choix à la connexion.

⚠️ **LE QR CODE EST UNE `<img src="data:image/svg+xml,…">`, PAS UN SVG INJECTÉ.** Un
`dangerouslySetInnerHTML` aurait été le réflexe, mais **le raisonnement de la CSP ci-dessus
s'appuie sur le fait que le dépôt n'en contient aucun** : en introduire un affaiblirait la
sécurité de tout le projet pour économiser un `encodeURIComponent`.

⚠️ **LA CLÉ EN CLAIR EST AFFICHÉE À CÔTÉ DU QR, et c'est nécessaire.** Sur téléphone, l'écran
qui montre le QR est souvent celui-là même qui porte l'application d'authentification : on ne
peut pas se scanner soi-même. Sans la clé, la fonction serait inutilisable pour qui n'a qu'un
appareil — c'est-à-dire l'essentiel de nos utilisateurs.

⚠️ **Le refus d'un code dit AUSSI de regarder l'horloge du téléphone.** Un code TOTP se calcule
sur le temps : quelques minutes de dérive et tous les codes sont refusés indéfiniment, sans que
rien ne l'explique. Ce n'est pas la cause la plus intuitive, c'est la plus fréquente.

**Vérifié de bout en bout, 19 contrôles, avec un compte jetable** :

```
activation        carte présente, état « non activée » lu depuis le serveur
                  QR affiché 168 px · clé de 32 caractères
                  base : UN facteur totp « verified » · écran : « activée »
LA GARDE          après le mot de passe seul → /verification
                  /dashboard en direct     → /verification
                  /parametres en direct    → /verification
                  route PDF en aal1        → 401 JSON, sans redirection (et NON 404)
le code ouvre     mauvais code → refusé, message FRANÇAIS, champ vidé, on reste
                  bon code     → /dashboard · route PDF → 404 (la garde est franchie)
désactivation     mauvais code → la protection RESTE en place
                  bon code     → facteur retiré
retour normal     sans facteur, le mot de passe suffit de nouveau
```

⚠️ **Le contraste « 401 en aal1 / 404 en aal2 » sur un identifiant inexistant est LE contrôle
qui tranche** pour une route d'API : un 404 prouverait que la garde a été franchie, un 401
qu'elle a mordu. Sans identifiant volontairement inexistant, les deux cas sont indistinguables.

⚠️ **Un générateur TOTP est indispensable pour éprouver tout cela**, et il doit être validé
avant usage : `scratchpad/totp.mjs` (HMAC-SHA1, base32, aucune dépendance) est vérifié contre
**les six vecteurs de la RFC 6238**, dont `T=20000000000` qui exige un compteur sur 64 bits. Un
générateur faux ferait conclure à un défaut de l'application.

⚠️ **Supabase refuse un code DÉJÀ présenté dans la même fenêtre de 30 s.** Un test qui réutilise
le même code échoue au deuxième usage et accuse la garde. Attendre une fenêtre neuve.

#### Ce qui reste ouvert, et pourquoi

| Point | État |
|---|---|
| **Mots de passe compromis** (`password_hibp_enabled`) | **Bloqué : `402 Payment Required`** — plan Supabase payant. Le message français est écrit, déployé et placé AVANT le fourre-tout de `translateAuthError` ; il n'attend que le réglage |
| ~~**CAPTCHA**~~ (`security_captcha_enabled`) | **ACTIF EN PRODUCTION depuis le 15 déc. 2026.** Turnstile, widget Cloudflare (`www.xn-facture.com` + apex, mode Géré). Voir « Captcha Turnstile » juste dessous |
| **`PUT /auth/v1/user` change le mot de passe sans l'ancien** | `security_update_password_require_reauthentication` et `..._require_current_password` valent `false`. Notre Server Action exige l'ancien, **mais l'appel direct à l'API le contourne**. Basculer le réglage sans adapter le code **casserait les changements de mot de passe pour tout le monde** : c'est un changement en deux temps (code, puis réglage), à faire avec une vérification dédiée |
| **Signature du webhook Tara** | **Toujours non publiée** par Tara — mais ce n'est plus bloquant : `POST /transactions/status` permet de **ne pas croire** la notification et d'aller lire l'état réel. Voir « Tara (Dikalo) », §2 |
| ~~**`/favicon.ico` répond 404**~~ | **RÉGLÉ le 28 sept. 2026** — le projet n'avait **aucune** icône. Voir ci-dessous |

#### Captcha Turnstile — 15 déc. 2026

⚠️ **ACTIVER LE CAPTCHA CHEZ SUPABASE AVANT LE CODE FERME LA PORTE À TOUT LE
MONDE — et c'est arrivé.** Le 15 déc. 2026 le réglage a été enregistré avant le
déploiement : connexion, inscription et mot de passe oublié refusaient tous
`400 captcha_failed « no captcha_token found »`. Google seul passait. Découvert
par MON test local, dont le mauvais mot de passe recevait un refus de captcha
au lieu d'« incorrect ». **Ordre obligatoire : déployer, vérifier, PUIS activer.**

**Vérifié en production, Captcha ACTIF** : sans jeton → `captcha_failed (no
captcha_token found)` · faux jeton → `captcha_failed (invalid-input-response)`,
donc Cloudflare contrôle réellement · **connexion réelle réussie** depuis le
navigateur du titulaire · widget servi sur `/connexion`, `/inscription`,
`/mot-de-passe-oublie`, aucune violation de CSP, aucun débordement à 1440 et
500 px.

**Inscription, mot de passe oublié et changement de mot de passe (Paramètres >
Sécurité) éprouvés par le titulaire** le même jour, avec un vrai jeton —
déclaration de l'utilisateur, pas une mesure de ma part. Les quatre parcours
protégés sont donc validés.

⚠️ **L'INSCRIPTION N'A CRÉÉ AUCUN COMPTE** (0 compte créé dans les 48 h,
mesuré) : l'adresse avait sans doute déjà un compte, et Supabase répond alors
« vérifiez vos emails » sans rien créer. Le Captcha a bien laissé passer la
demande ; une inscription NEUVE de bout en bout n'a pas été constatée.

⚠️ **CES PARCOURS NE PEUVENT PAS ÊTRE JOUÉS PAR UN AGENT EN PRODUCTION** : il
faudrait saisir un mot de passe sur le site de production, et un Chrome
automatisé n'obtient de toute façon aucun jeton réel. Les faire faire par le
titulaire.

⚠️ **UN CHROME HEADLESS NE REÇOIT JAMAIS DE JETON RÉEL** : Cloudflare lui
demande de cocher la case — c'est son travail. Les contrôles automatisés
peuvent prouver que le widget est servi, jamais qu'il valide. Seul un vrai
navigateur le peut.

⚠️ **LE PREMIER BUILD N'AVAIT PAS LA CLÉ** : composant servi, clé absente de
tous les chunks, donc aucun widget. Variable posée pendant que le build tournait
déjà — le piège de Google du 23 sept. Contrôle qui tranche : chercher
`0x4AAAAAAGxClxohFvlW1kBh` dans les `/_next/static/chunks/*.js` servis.

**La sonde qui tranche** (lecture seule, clé `anon`) : un `POST
/auth/v1/token?grant_type=password` sans jeton, avec un faux compte. Captcha
inactif → `invalid_credentials` ; actif → `captcha_failed`.

- `components/auth/turnstile.tsx` est le **seul** widget. Sans
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, rien ne s'affiche et aucun jeton ne part.
  Clé publique `0x4AAAAAAGxClxohFvlW1kBh`, sur Vercel en Config, Production. Le
  SECRET vit chez Supabase seulement.
- ⚠️ **QUATRE appels, pas trois** : `signIn`, `signUp`, `requestPasswordReset`
  **et `updatePasswordAction`** — la vérification de l'ancien mot de passe EST
  une connexion. Sans jeton, chaque changement de mot de passe aurait été lu
  « mot de passe actuel incorrect ».
- ⚠️ **`isCaptchaError` passe AVANT les erreurs avalées.** Le mot de passe
  oublié avale tout (anti-énumération) : un refus de captcha y aurait affiché
  « email envoyé » sans que rien ne parte.
- ⚠️ **Un jeton ne sert qu'une fois** : `resetKey` en redemande un après
  chaque réponse du serveur.
- ⚠️ **L'iframe vit dans un shadow root FERMÉ** : `querySelector('iframe')` ne
  la trouve jamais. Vérifier par `input[name="cf-turnstile-response"]` et par
  une capture.
- ⚠️ **En local, une fois le Captcha actif, la connexion échoue** : la clé de
  test `1x00000000000000000000AA` produit un jeton que le VRAI secret refuse,
  et `localhost` n'est pas dans les noms d'hôte du widget.
- ⚠️ **Les scripts de test qui appellent `/auth/v1/signup` ou
  `/auth/v1/token` en direct échoueront aussi** une fois le Captcha actif.

⚠️ **Le 404 du favicon a fait échouer mon contrôle de CSP à tort.** Le test comptait toute
erreur réseau comme une violation. Il existait déjà sur la production **avant** la CSP :
comparer avec l'état déployé avant d'accuser sa propre modification.

#### Icônes du site — 28 sept. 2026

Le projet n'avait **aucune icône** : ni `app/icon.*`, ni `favicon.ico`, ni dossier `public/`.
L'onglet affichait le globe par défaut, et `/favicon.ico` répondait 404. La tuile « XN » carrée
fournie par l'utilisateur (PNG 512 × 512) comble les deux.

⚠️ **TROIS FICHIERS, PAS UN SEUL COPIÉ TROIS FOIS.** Servir le 512 partout aurait coûté ~51 ko
d'icônes sur un produit qui pèse sa landing à l'octet près. Rééchantillonné :

| Fichier | Taille | Poids | Rôle |
|---|---|---|---|
| `app/icon.png` | 192 × 192 | 8,3 ko | Onglet, favori, écran d'accueil Android |
| `app/apple-icon.png` | 180 × 180 | 7,5 ko | Écran d'accueil iOS |
| `app/favicon.ico` | 64 × 64 | 1,9 ko | La requête directe `/favicon.ico` |

**17,6 ko au total**, contre 51. Aucun n'est sur le chemin critique du rendu, et tous sont
mis en cache après la première visite.

⚠️ **`app/icon.png` NE SERT PAS `/favicon.ico`.** Next émet bien la balise `<link rel="icon">`
vers `/icon.png?<empreinte>`, mais un client qui demande `/favicon.ico` **en dur** — certains
agrégateurs, lecteurs de flux, aperçus de lien, vieux navigateurs — continue de recevoir un
404. Seul `app/favicon.ico` occupe ce chemin. Les deux sont donc nécessaires, et ce n'est pas
un doublon.

⚠️ **UN `.ico` N'OBLIGE PAS À ENCODER DU BMP.** Depuis Windows Vista, le format accepte une
image **PNG telle quelle** : 6 octets d'en-tête, 16 octets de description, puis le PNG. C'est
ce qui permet de fabriquer le fichier sans encodeur BMP ni dépendance d'image.
**Preuve que l'en-tête écrit à la main est valide : Next y a lu `sizes="64x64"` tout seul** et
l'a reporté dans la balise.

⚠️ **Piège du format, non rencontré ici mais à connaître : une dimension de 256 ou plus
s'écrit `0`** dans la description — le champ ne fait qu'un octet.

⚠️ **Le redimensionnement passe par le canvas de Chrome en CDP**, pas par une bibliothèque
d'image. C'est déjà l'outil du projet, le rééchantillonnage est correct
(`imageSmoothingQuality = 'high'`), et cela évite d'ajouter une dépendance pour trois fichiers
produits une fois. Script : `scratchpad/icones.mjs`.

⚠️ **`components/layout/logo.tsx` reste du TEXTE, pas l'image** — mais il a été **refait à
l'identique du logo** le 28 sept. 2026, à la demande de l'utilisateur. Poser le PNG dans la
tuile ajouterait une requête réseau à chaque page de l'application et perdrait en netteté à
32 px, là où du texte reste parfait. L'image sert là où seul un fichier est possible : l'onglet,
l'écran d'accueil, l'écran de consentement Google.

**Ce qui a changé dans la tuile** : elle portait « XN » en **blanc sur `brand`**. Le logo réel
oppose un **X sombre à un N clair sur l'orange vif** — c'est ce contraste interne qui le rend
reconnaissable à 32 px, et le reproduire tient en deux `span` imbriqués. La police passe à
`type-display` (Archivo), la seule des deux qui ait la graisse du logo.

⚠️ **Le fond de la tuile est `brand-bright` (#F23005, la couleur EXACTE), et non `brand`.**
Le §6.2 interdit `brand-bright` sous du texte blanc parce qu'il échoue au seuil de 4,5:1 —
mais **WCAG 1.4.3 exempte explicitement les logotypes** de ce seuil. La règle vise le texte qui
doit être lu ; ici l'ensemble est `aria-hidden`, le nom accessible vient de l'`aria-label` du
lien, et la fidélité de la marque prime. **Ne pas généraliser : c'est l'exception du logo, pas
une levée de la règle.**

**Vérifié** : `tsc`, `lint`, `build` · **la landing reste à 1,81 ko** · les trois fichiers
servis en **200** avec le bon type · les trois balises émises avec les bonnes tailles ·
structure de l'ICO relue octet par octet (type 1, une image, 64 × 64, 32 bpp, charge PNG
cohérente) · icône affichée et **regardée**, pas supposée.

**Vérifié EN PRODUCTION après déploiement** : CSP servie, `unsafe-eval` absent · **8 pages, 0
violation**, JS actif (12/12 éléments révélés, bascule du mot de passe fonctionnelle) ·
**6 en-têtes de sécurité** (5 avant) · parcours complet jusqu'au **PDF de 4 342 octets** ·
`/verification` sans session → 307 vers `/connexion` (aucune boucle) · route PDF → **401 JSON** ·
`retour=//evil.example.com` → repli, **aucune redirection ouverte** · base à 7 entreprises,
7 comptes, 0 orpheline, 0 journal orphelin.

⚠️ **La base est passée de 6 à 7 comptes, et ce n'est PAS un résidu de test.**
`mgabrielmarcel@gmail.com` (« Mboko ») s'est inscrit le 26 sept. 2026 à 14:20 : un vrai client.
J'ai d'abord annoncé un résidu — c'était faux. **Lire la liste des comptes avant de conclure
qu'un décompte inattendu est un déchet de test** : le supprimer aurait détruit les données d'un
utilisateur réel.

---

## 4. Structure des fichiers

```
middleware.ts                   Session + protection des routes

supabase/
  config.toml                   MINIMAL, et à garder tel quel : uniquement
                                `project_id` et `[functions.tara-webhook]
                                verify_jwt = false`. NE PAS lancer
                                `supabase init` — ce projet applique ses
                                migrations en SQL direct, sans registre
  migrations/0001_schema.sql    Tables, contraintes, index
  migrations/0002_functions.sql is_company_member, current_company_id,
                                next_document_number, create_company_for_current_user
  migrations/0003_rls.sql       Politiques, toutes `to authenticated`
  migrations/0004_admin.sql     platform_admins, is_platform_admin, journal, déclencheurs
  migrations/0005_admin_actors.sql  Vue des comptes, réservée aux administrateurs
                                ⚠️ **LA VUE N’EXISTE PLUS** — remplacée par une
                                fonction en 0019/0020. **Le fichier se REJOUE
                                quand même** : 0018 révoque sur cette vue sans
                                `if exists`, donc le sauter fait échouer le
                                rejeu en `42P01`. 0020 la supprime à la fin
  migrations/0006_abonnements.sql   subscriptions + subscription_payments, request_plan
  migrations/0007_quota_factures.sql invoices_quota — plafond Découverte, par déclencheur
  migrations/0008_quota_hint.sql    hint = 'plan-limit' : refus reconnaissable par le code
  migrations/0009_commandes.sql     subscription_orders + start/cancel_subscription_order
  migrations/0010_liens_paiement.sql provider + payment_links, attach_payment_links
  migrations/0011_relances_echeance.sql subscription_reminders, send_expiry_reminders,
                                pg_cron + pg_net + vault — la clé Resend N'Y EST PAS
  migrations/0012_desabonnement.sql email_preferences, set_marketing_preference,
                                marketing_recipients — jeton d'URL, page publique
  migrations/0013_resiliation.sql   renewal_declined + set_renewal_intent ; REMPLACE
                                send_expiry_reminders (repartir de CE fichier)
  migrations/0014_tva_non_assujetti.sql vat_registered + vat_exempt ; contrainte
                                « exempté ⇒ taux nul », à SENS UNIQUE
  migrations/0015_durcissement_droits.sql Droits d'exécution retirés à `anon` ;
                                `search_path` figé. AUCUNE faille n'était
                                exploitable — voir « Avis de sécurité » § 2
  migrations/0016_temoignages.sql site_testimonials — contenu éditorial de la
                                landing. SEULE table du projet ouverte en
                                ÉCRITURE aux administrateurs. Ne pas en faire
                                un précédent
  migrations/0019_admin_actors_fonction.sql APPLIQUÉE le 8 oct. 2026.
                                `admin_actors` devient une FONCTION. La vue
                                reste en place : le code déployé la lit encore
  migrations/0024_octroi_transactionnel.sql APPLIQUÉE le 23 oct. 2026,
                                et le code est branché. Corrige les
                                deux derniers défauts de 0023 :
                                `admin_grant_with_payment()` enchaîne
                                versement et octroi EN UNE TRANSACTION — les
                                deux appels séparés laissaient, si l'octroi
                                échouait, un versement orphelin dont la
                                référence bloquait TOUTE reprise ; et
                                l'unicité passe de `(provider, reference)`
                                à `(company_id, provider, reference)`.
                                ⚠️ La contrainte est RESCOPÉE, jamais
                                supprimée : c'est le seul filet du webhook
                                Tara. 8 sondes en transaction ANNULÉE.
                                ⚠️ **L ORDRE A ÉTÉ : appliquer, PUIS régénérer
                                database.types.ts, PUIS brancher le code** —
                                `tsc` refuse une RPC qu'il ne connaît pas
  migrations/0023_paiement_manuel.sql APPLIQUÉE le 21 oct. 2026.
                                `admin_record_payment()` — l'exploitant
                                DÉCLARE un versement réellement reçu.
                                Fonction SÉPARÉE (un paramètre de plus sur
                                0022 aurait créé une surcharge ambiguë).
                                **À appeler AVANT l'octroi** : l'unicité
                                (provider, provider_reference) attrape la
                                saisie en double avant de prolonger deux fois
  migrations/0022_admin_octroi_formule.sql APPLIQUÉE le 21 oct. 2026.
                                `admin_set_plan()` — un administrateur de
                                plateforme octroie une formule. ROUVRE la
                                décision « lecture seule » du §8 pour la
                                DEUXIÈME fois, et **toujours sans aucune
                                politique RLS d'écriture** : la garde
                                `is_platform_admin()` est DANS la fonction.
                                N'écrit JAMAIS dans `subscription_payments`
  migrations/0021_entete_formule_payante.sql APPLIQUÉE le 9 oct. 2026.
                                Le papier à en-tête devient une fonction
                                des formules PAYANTES. DEUX déclencheurs —
                                le réglage sur `companies`, l’image sur
                                `company_letterheads` — plus
                                `plan_effectif()`, TROISIÈME exemplaire de
                                la règle d’expiration. **Ferme
                                l’ÉCRITURE, pas l’IMPRESSION**
  migrations/0020_admin_actors_vue_retiree.sql APPLIQUÉE le 8 oct. 2026,
                                APRÈS le déploiement. Retire la vue : les deux
                                avis CRITICAL disparaissent, et le chemin
                                d'écriture n'existe plus par construction
  migrations/0018_admin_actors_lecture_seule.sql APPLIQUÉE le 7 oct. 2026.
                                Retire INSERT/UPDATE/DELETE/TRUNCATE à
                                `authenticated` sur la vue `admin_actors`.
                                Un administrateur pouvait supprimer de VRAIS
                                comptes auth.users en une requête REST
  migrations/0017_papier_en_tete.sql APPLIQUÉE — ⚠️ **cette ligne annonçait
                                « NON APPLIQUÉE » et c'était FAUX**, hérité du
                                jeton révoqué le 5 oct. 2026. Mesuré le
                                9 oct. 2026 : `company_letterheads` existe et
                                les 4 colonnes `letterhead_*` sont sur
                                `companies`. Réglages d'en-tête sur `companies`
                                + image dans `company_letterheads` ; l'image ne
                                remonte JAMAIS dans `Company`

docs/
  mentions-legales-questions-juriste.md  Note de relecture juridique (à emporter chez
                                le juriste) — lacunes connues et points à trancher
  seed.sql                      Jeu de démonstration, rejouable

app/
  layout.tsx                    Polices auto-hébergées, <html lang="fr">
  (marketing)/page.tsx          Landing publique — STATIQUE, modules CSS
  (marketing)/marketing.css     Jetons recopiés de tailwind.config.ts
  (auth)/connexion|inscription|bienvenue/
  (auth)/mot-de-passe-oublie/   Demande du lien de réinitialisation
  (auth)/nouveau-mot-de-passe/  Choix du nouveau mot de passe (session déjà ouverte)
  (auth)/desabonnement/         PUBLIQUE — refus des emails de prospection, par jeton
  (auth)/verification/          Second facteur (TOTP). N'appelle PAS requireSession :
                                c'est la page où l'on arrive en aal1 → boucle
  (admin)/admin/                Espace administrateur — coquille propre, sans entreprise
  (admin)/admin/temoignages/    SEUL écran d'ÉCRITURE de l'espace (contenu éditorial)
  (app)/abonnement/             Formule de l'entreprise (lecture seule, sans caisse)
  (app)/layout.tsx              requireSession + CompanyProvider + AppShell
  (app)/dashboard|factures|devis|clients|parametres|paiements|rapports|aide/
  api/admin/entreprises/export  GET, CSV des entreprises (admins, refuse en JSON)
  api/auth/confirmation         GET, jeton d'email → session (hors middleware)
  api/factures/[id]/pdf         GET, lit la base (runtime Node)
  api/devis/[id]/pdf            GET, idem
  global-error.tsx              DERNIER RECOURS — il remplace <html> et <body>,
                                donc AUCUN import du projet : ni la feuille de
                                styles ni les polices ne sont garanties, et un
                                import tirerait le systeme de design dans le
                                graphe de la LANDING (pesee a l octet)
  (app)/error.tsx               Frontiere de l application
  (auth)/error.tsx              LA PLUS IMPORTANTE — signOut() finit par
                                redirect('/connexion') : une panne la laissait
                                dehors, sans session et sans retour
  (admin)/error.tsx             /admin a son PROPRE groupe : une frontiere
                                posee dans (app) ne l aurait jamais couvert
                                ⚠️ AUCUNE sur (marketing) : elle alourdirait
                                la landing, que global-error couvre deja
  icon.png                      192×192 — icône du site, balise émise par Next
  apple-icon.png                180×180 — écran d'accueil iOS
  favicon.ico                   64×64 — sert /favicon.ico, demandé en direct
  fonts/                        archivo-latin.woff2, inter-latin.woff2
  globals.css                   Classes .type-display .label-caps .tabular, reduced-motion

components/
  admin/       admin-view, export-companies-button (export CSV des entreprises),
               testimonials-editor (témoignages — publier est séparé d'enregistrer),
               plan-granter (octroi d'une formule — UN SEUL dialogue, piloté par
               la ligne choisie ; l'échéance affichée vient de la BASE)
  ui/          Primitives : button, icon-button, card, input, field, switch, combobox,
               date-picker, dialog, popover, action-menu, status-badge, empty-state,
               password-input (bascule afficher/masquer — les 7 champs du projet)
  layout/      app-shell, sidebar, topbar, logo, page-placeholder,
               account-badge (Admin + formule payante)
  marketing/   site-header (le lien « Témoignages » suit l'existence de la section),
               site-footer (+ FinalCta), hero, app-preview, reveal,
               back-to-top (retour en haut, landing + pages légales),
               section, info-card, cta-button, pricing, testimonials, legal-page
               — chacun avec son .module.css, hors Tailwind
  auth/        auth-card (enveloppe commune), sign-in-form, sign-up-form,
               create-company-form, forgot-password-form, reset-password-form,
               google-button (connexion Google — masqué sans XN_AUTH_GOOGLE),
               chosen-plan (rappel de la formule — inscription ET /bienvenue),
               mfa-challenge-form (code à six chiffres, après le mot de passe)
  dashboard/   dashboard-view, dashboard-filters, stat-card, recent-invoices,
               invoice-row-actions, receivables-panel
  invoices/    invoice-form, invoice-list, invoice-detail, invoice-editor, invoice-preview,
               invoice-status-actions (table UNIQUE des transitions),
               line-items-editor, totals-summary, invoice-quick-actions,
               record-payment-dialog, download-invoice-button
  quotes/      quote-form, quote-list, quote-detail, quote-editor, quote-quick-actions
  clients/     client-list
  settings/    settings-form, logo-uploader, personal-form (nom + langue),
               letterhead-form (papier à en-tête — avertit en ROUGE si l'on
               retire la ligne NIU/RCCM),
               security-form (adresse email + mot de passe),
               mfa-form (double authentification — QR, clé, activation, retrait)
  subscription/ plan-limit (fenêtre de plafond), plan-chooser (choix + commande),
                order-summary (référence et instructions de règlement),
                renewal-intent (ne pas renouveler / revenir dessus)
  documents/   status-menu, document-created-dialog, use-creation-notice   (facture + devis)
  pdf/         download-pdf-button
  layout/error-screen.tsx  L ECRAN D ERREUR, seul du projet. Rendu par les
               QUATRE frontieres ci-dessous. Il ne repare rien : il rend une
               panne lisible et RECUPERABLE. « Recharger la page » en premier
               (il retelecharge le code), `reset()` en second

lib/
  types.ts          Client, Invoice/InvoiceView, Quote/QuoteView, Company, statuts
  money.ts          SOCLE — arrondi, TVA, formatage. Aucun montant ne le contourne
  invoice-calc.ts   computeTotals : lignes → sous-total → TVA → TTC
  format.ts         Dates civiles en UTC, formatage jj/mm/aaaa
  today.ts          Date du jour en fuseau Africa/Douala
  invoices.ts       deriveStatus, toView, computeStats, computeAging
  quotes.ts         deriveQuoteStatus, toQuoteView, computeQuoteStats, QUOTE_NOTES
  company-context.tsx  CompanyProvider — LECTURE SEULE (company, formatMoney, user)
  supabase/         config (env typé), client (navigateur), middleware,
                    server (RSC/actions + createIsolatedClient : vérifie un mot de
                    passe SANS toucher à la session — sinon elle retombe en aal1)
  db/               database.types (GÉNÉRÉ — ⚠️ **À RÉGÉNÉRER APRÈS CHAQUE
                    MIGRATION** depuis le 9 oct. 2026 : le client est
                    désormais typé, donc un fichier périmé REFUSE un nom
                    que la base connaît. Voir §4),
                    letterhead (image de l'en-tête — la SEULE lecture de
                    company_letterheads ; jamais dans Company),
                    types (alias de lignes), mappers (ligne ↔ domaine),
                    queries (lectures serveur, `getSession` et `requireSession`)
  actions/          auth, account (nom affiché), company, clients, invoices, quotes
                    · mfa (TOTP : enrôlement, défi, retrait — la GARDE est dans getSession)
                    · email-preferences (désabonnement, SANS session)
                    · testimonials (contenu de la landing — CHAQUE écriture
                      doit appeler revalidatePath('/', 'layout'))
                    · letterhead (papier à en-tête — MÊME liste blanche que le logo)
                    · locale · result, schemas, context
  csv.ts            Mécanique CSV COMMUNE — anti-injection Excel, marque
                    d'ordre d'octets, point-virgule, CRLF. **Un seul
                    exemplaire** : les deux exports la partagent
  accounting-export.ts  Export comptable des factures d'UNE entreprise, pour
                    SON comptable. Brouillons exclus, ANNULÉES incluses (la
                    séquence comptable doit rester continue) · statut STOCKÉ
                    et non affiché · montants en entiers nus, sommables.
                    Réservé à la formule Entreprise — voir §2
  admin/company-export.ts  Lignes et CSV de l export des entreprises (anti-injection)
                    — TRANSVERSAL et réservé aux admins. **Ne pas confondre
                    avec `accounting-export.ts`** : deux publics distincts
  vat.ts            Régime de TVA — contenu du bloc de totaux (5 rendus) et régime
                    d'un nouveau document. Le taux de l'entreprise ne se lit JAMAIS seul
  plans.ts          Les trois formules et leurs prix — SOURCE UNIQUE du montant
  billing-config.ts Coordonnées d'encaissement et secret du webhook (ENVIRONNEMENT)
  site-origin.ts    Origine publique du site — source UNIQUE (emails, retours, webhook)
  auth-errors.ts    translateAuthError — PAS 'use server' (fonction synchrone partagée)
  testimonials.ts   Type + initiales, PUR — aucun import serveur, l'éditeur est
                    un composant client (même séparation que i18n/dictionaries)
  auth-providers.ts Affichage du bouton Google (XN_AUTH_GOOGLE) — l'activation
                    RÉELLE est chez Supabase, vérifiée par /auth/v1/settings
  payments/tara.ts  Tara/Dikalo : création du lien, filtrage des URL par schéma
  period.ts         Préréglages de période du tableau de bord (bornes en Date.UTC)
  calendar.ts       Grille du DatePicker (lundi en tête)
  nav.ts            Navigation et libellés de fil d'Ariane
  utils.ts          cn()
  pdf/              payload (contrat), build (assembleurs), invoice-document (rendu),
                    use-pdf-download (hook client)
```

> Le dossier `XN-FACTURE/` à la racine est **vide et sans usage** — reliquat, à ignorer.

### Comment circulent les données

**Lecture.** La page (Server Component) appelle `requireSession()` puis une fonction de
`lib/db/queries.ts`, et passe le résultat en props. `requireSession` redirige vers `/connexion`
sans session, vers `/bienvenue` sans entreprise.

**Écriture.** Le composant client **importe directement la Server Action** — rien ne descend en
props. Chaque action valide (zod), écrit, appelle `revalidatePath`, et rend un
`ActionResult` : `{ ok: true, data }` ou `{ ok: false, error }`. Une action qui peut être
légitimement refusée **ne lève pas** : une exception traverserait la frontière serveur en
message générique.

**`CompanyProvider`** ne porte que l'entreprise, `formatMoney` et l'utilisateur — parce que
`formatMoney` sert dans huit composants présentationnels et que les traverser en props
reviendrait à faire descendre l'entreprise partout. Les factures, devis et clients ne sont
**jamais** dans un contexte.

⚠️ **`database.types.ts` EST DEVENU UN GARDE-FOU — le générique `<Database>` est posé depuis le
9 oct. 2026** (`lib/supabase/server.ts`, les deux fabriques).

**Ce qu'il attrape, et ce qu'il n'attrape pas — mesuré par contre-épreuve**, en écrivant des
noms volontairement faux puis en lisant la sortie de `tsc` :

```
from('table_qui_nexiste_pas')                  TS2769  REFUSE
rpc('rpc_qui_nexiste_pas')                     TS2345  REFUSE
from('companies').select('colonne_inventee')           PASSE  <-- NON attrape
```

⚠️ **LES NOMS DE COLONNE DANS `select()` NE SONT PAS VÉRIFIÉS. Ne pas vendre ce garde-fou pour
plus qu'il n'est** : il couvre les noms de TABLE et de FONCTION, pas le contenu des chaînes de
sélection.

⚠️ **CE DOCUMENT ANNONÇAIT « 63 sites d'appel : à décider avec l'utilisateur » — C'ÉTAIT FAUX,
et ce chiffre a retardé la décision de quatre jours.** 63 était le nombre d'appelants de
`createClient()`, et **aucun n'avait à changer** : le générique vit dans la fabrique. **Mesuré
en le posant pour de vrai : 4 erreurs, 3 fichiers** — puis **1 seule** après régénération des
types, parce que trois des quatre étaient les `.rpc('admin_actors')` que le fichier déclarait
encore comme une VUE. **`tsc` aurait donc attrapé le défaut du 8 oct.**

La dernière erreur était réelle et se corrige par un mot-clé : `PaymentLinks` était une
`interface`, et **TypeScript ne donne d'index signature implicite qu'aux alias de type**,
jamais aux interfaces — elle ne pouvait donc pas être affectée au paramètre `Json` de
`attach_payment_links`. Passée en `type`, sans aucun `as unknown as`.

⚠️ **CONSÉQUENCE OPÉRATIONNELLE : `database.types.ts` doit être RÉGÉNÉRÉ APRÈS CHAQUE
MIGRATION.** Tant qu'il n'était que de la documentation, un fichier périmé ne gênait personne ;
maintenant il **refusera un nom que la base connaît**. C'est exactement ce qui s'est passé ici :
les trois erreurs `admin_actors` venaient du fichier, pas du code.

```
GET https://api.supabase.com/v1/projects/<ref>/types/typescript?included_schemas=public
```

**La preuve historique reste vraie et vaut d'être gardée** : `site_testimonials` a manqué
entièrement du fichier de types du 1er au 5 octobre pendant que **six** appels l'utilisaient,
sans qu'une seule compilation échoue. C'est ce qui ne peut plus arriver.

**Le mappeur `lib/db/mappers.ts` est la seule frontière** où `snake_case` devient `camelCase`
et où `qty_milli` redevient une quantité. C'est ce qui permet à `toView`, `computeTotals`,
`computeStats` et `computeAging` de rester inchangés depuis la phase 2.

---

## 5. Argent, dates, statuts — les règles produit

Prioritaires sur toute considération visuelle.

- Le **FCFA n'a pas de centimes**. Montants en **entiers de francs** (`bigint` en base). Aucun
  flottant ne touche un montant.
- `formatMoney(250000)` → `250 000 FCFA`. `formatAmount` pour le nombre seul.
- Les quantités fractionnaires circulent en **millièmes entiers** (`qtyMilli`).
- Un seul arrondi dans tout le projet : `roundHalfUp` de `lib/money.ts`.
- **TVA : un seul arrondi par base taxable, jamais par ligne.** Arrondir ligne à ligne accumule
  l'erreur et produit un total qui ne correspond pas à celui du client.
- Dates métier en `date` (`AAAA-MM-JJ`), jamais `timestamptz` : une facture émise le 8 janvier
  s'affiche le 8 janvier à Douala comme à Paris. Parsing en `Date.UTC` — sinon décalage d'un
  jour selon le fuseau.
- **Les statuts dérivés ne sont jamais stockés** : « en retard » (`deriveStatus`), « expiré » et
  « facturé » (`deriveQuoteStatus`). Les stocker imposerait un traitement nocturne sur toute la
  base, avec dérive garantie entre deux passages.
- Un **encaissement borné au total** : un montant supérieur donnerait un solde négatif, que ni
  les statistiques ni les tranches d'ancienneté ne savent représenter.
- **Une entreprise peut ne pas être assujettie à la TVA.** Le document porte alors la mention
  « TVA non applicable » et **aucune ligne de taxe** — ni sous-total, ni « TTC ». Le régime est
  **gelé sur le document** (`vat_exempt`) comme le taux, et la base refuse un exempté à taux
  non nul. Une seule fonction décide du contenu du bloc de totaux : `lib/vat.ts`.
- Un devis converti garde le **taux de TVA du devis**, pas celui de l'entreprise : le total
  facturé doit rester celui que le client a accepté. Il ne se convertit **qu'une fois** —
  `invoiceId` verrouille la seconde tentative.

### Ce que la base garantit désormais

Trois règles ont cessé d'être des conventions JavaScript pour devenir des contraintes que
rien ne contourne :

| Règle | Mécanisme |
|---|---|
| On ne supprime pas un client rattaché à des documents | `on delete restrict` sur `invoices.client_id` et `quotes.client_id` |
| Une facture émise porte un numéro | `check (status = 'draft' or number is not null)` |
| Un devis ne se convertit qu'une fois | index unique partiel sur `quotes.invoice_id` |
| La formule Découverte plafonne à 5 factures émises par mois | déclencheur `invoices_quota` (0007) |
| Un client ne peut pas s'accorder une formule payante | `subscriptions`, aucune politique d'écriture (0006) |
| Une commande ne peut pas se déclarer payée | `subscription_orders`, aucune politique d'écriture (0009) |
| Une seule commande en attente par entreprise | index unique partiel `where status = 'pending'` (0009) |

Et une garantie neuve : **la numérotation est atomique**. En mémoire, le numéro suivant se
déduisait d'un balayage du tableau ; deux envois simultanés auraient obtenu le même. La
fonction `next_document_number` incrémente `document_counters` en une seule instruction
`insert … on conflict … returning`. Un rollback laisse un trou dans la séquence — c'est le
prix de l'atomicité, très inférieur au risque de deux factures partageant un numéro.

**Aucun total, aucune TVA, aucun arrondi n'est calculé en SQL.** Réécrire `roundHalfUp` en
PL/pgSQL garantirait qu'un jour les deux versions divergent, sur de l'argent. La base ne
stocke que des lignes ; `computeTotals` reste la seule autorité.

**Aucun flottant ne touche la base** : `bigint` pour les francs, `qty_milli integer` pour les
quantités (« 2,5 heures » se stocke `2500`).

---

## 6. Design système

Extrait du tableau de bord validé. **Toute nouvelle page s'y conforme. Aucun écran ne réinvente
sa propre échelle.**

### 6.1 Règles absolues

1. **Réutiliser avant de créer.** Vérifier `components/ui/` avant d'écrire un composant. Un
   second bouton ou une seconde carte est un bug.
2. **Aucune valeur en dur hors jetons.** Pas de `#hex` ni de `text-[17px]` inventé : tout vient
   de `tailwind.config.ts`. Si un jeton manque, on l'ajoute au thème, on ne le contourne pas.
3. **Tout montant passe par `lib/money.ts`.** Jamais de `toLocaleString`, jamais d'arithmétique
   flottante sur de l'argent.
4. **Toute date passe par `lib/format.ts`.**
5. **Un statut n'est jamais transmis par la couleur seule** — toujours pastille + libellé.
6. **Pas de contrôle mort.** On ne livre pas un interrupteur, un filtre ou un raccourci qui ne
   fait rien. Mieux vaut l'absence que le mensonge.
7. **Jamais de `<select>` ni de `<input type="date">` nus** — ils ouvrent des panneaux du
   système d'exploitation, impossibles à styler : utiliser `Combobox` et `DatePicker`.
8. **Un panneau flottant passe par `Popover`.** Il gère la bascule au-dessus quand la place
   manque, et l'alignement (`stretch` pour un champ, `end` pour un menu).

### 6.2 Couleurs

Neutres **chauds** (teintés de brun/jaune). Un gris froid posé sur le fond crème paraît sale :
ne jamais utiliser `gray-*`, `slate-*`, `zinc-*` de Tailwind.

| Jeton | Hex | Usage |
|---|---|---|
| `paper` | `#FBF8F3` | Fond de l'application |
| `surface` | `#FFFFFF` | Cartes, panneaux, ligne de nav active |
| `sand` | `#F4EFE6` | Sidebar, pistes de contrôles, carrés d'icônes |
| `sand-deep` | `#EDE6D9` | Survol sur `sand`, fond de jauge |
| `line` | `#E8E1D4` | Bordures par défaut |
| `line-strong` | `#D8CFBD` | Bordure au survol |
| `ink` | `#1B1815` | Texte principal |
| `ink-2` | `#5C544A` | Texte secondaire — 7,0:1 sur `paper` |
| `ink-3` | `#7A7064` | Texte atténué — 4,58:1, **plancher AA, ne pas éclaircir** |
| `brand` | `#E32D05` | Fond de bouton primaire — 4,52:1 avec du blanc |
| `brand-hover` | `#C12604` | Survol du bouton primaire (5,92:1), **et couleur de texte obligatoire dès que le fond est `brand-soft`** (5,24:1) |
| `brand-bright` | `#F23005` | **LA couleur du logo.** Repères graphiques, icône de nav active, anneau de focus (3,81:1 sur `paper`), tuile du logo. **Jamais sous du texte blanc** — 4,04:1, échoue AA |
| `brand-soft` | `#FDEEEA` | Fond de survol des liens de marque, avatar. Piège : `brand` posé dessus reste sous le seuil — le texte doit passer en `brand-hover` |

#### La rampe de marque vient du LOGO — 28 sept. 2026

Demande de l'utilisateur : *« récupère le code couleur du logo et applique-le au site pour avoir
une cohérence graphique »*. Les quatre jetons ci-dessus ont donc changé, et **ils sont tous sur
la teinte du logo, 11°** (ils étaient à 17–22°).

**Couleurs relevées AU PIXEL sur `app/icon.png`**, et non estimées à l'œil :

```
#F23005   80,63 % de l'image   le fond orange
#F2F1F0    8,50 %              le « N »
#0D0D0D    5,58 %              le « X »
```

⚠️ **L'ORANGE DU LOGO NE PEUT PAS ÊTRE `brand`, et c'est le piège central de ce
changement.** Mesuré : **du blanc sur `#F23005` ne donne que 4,04:1**, sous le plancher de
4,5:1. Or `brand` est le fond de **tous** les boutons primaires, qui portent du texte blanc :
l'y poser aurait rendu non conforme chaque bouton du produit, d'un seul coup, pour une raison
invisible à la relecture du code. Il vit donc dans **`brand-bright`**, dont le §6.2 dit déjà
qu'il ne passe jamais sous du texte blanc — et où il fait **mieux** que le jeton qu'il remplace
(4,04 contre 3,74).

`brand` et `brand-hover` sont la **même teinte assombrie** jusqu'à franchir leur seuil : la
famille reste celle du logo, la lisibilité aussi. Dérivation et contrôles :
`scratchpad/rampe.mjs`.

⚠️ **LES COULEURS SONT ÉCRITES À TROIS ENDROITS, et les trois doivent bouger ensemble** — deux
de plus que ce que la section « landing » annonçait :

| Fichier | Pourquoi une copie |
|---|---|
| `tailwind.config.ts` | La source |
| `app/(marketing)/marketing.css` | Un module CSS ne peut pas lire le thème Tailwind |
| `lib/pdf/invoice-document.tsx` | `@react-pdf` non plus. `BRAND` y peint la tuile de repli (initiales) quand l'entreprise n'a pas de logo — du blanc dessus, donc le seuil de 4,5:1 s'y applique aussi |

⚠️ **LA RAMPE `aging-*` N'A PAS SUIVI, délibérément.** Elle est à 25–30°, la marque descend à
11° : la tirer vers le rouge la rapprocherait de `status-overdue` (`#D93A2B`), et son travail
est précisément de rester distinguable du rouge « en retard » dans le panneau d'ancienneté.
Une cohérence de marque payée par une confusion de statut serait un mauvais échange.

⚠️ **`themeColor` reste `#FBF8F3`** (`app/layout.tsx`), la couleur du papier et non celle de la
marque. Elle teinte la barre du navigateur sur Android : à l'orange, elle formerait un bandeau
vif au-dessus d'une page crème. La faire disparaître dans la page est plus cohérent que de la
faire ressortir.

**Statuts (`status-*`)** — trio `texte` / `-bg` / `-dot`, tous entre 6:1 et 7:1, rendus
exclusivement par `status-badge.tsx` :

| Statut | Texte | Fond | Pastille |
|---|---|---|---|
| `paid` — Payée | `#0B5C43` | `#E6F4EE` | `#12946B` |
| `sent` — Envoyée | `#92400E` | `#FDF0E3` | `#DE8A3A` |
| `draft` — Brouillon | `#57534E` | `#F1ECE2` | `#A89C8B` |
| `overdue` — En retard | `#9B1C1C` | `#FCEBEA` | `#D93A2B` |

Les statuts de devis **réemploient ces mêmes trios** : `accepted` et `converted` en vert,
`refused` en rouge, `expired` en gris. Aucun jeu de couleurs supplémentaire — deux verts
proches seraient indistinguables et n'apprendraient rien de plus.

Ces couleurs sont **réservées aux statuts** : jamais comme couleur de série dans un graphique.

**Rampe `aging-1..4`** — `#E9A06B` → `#D97A34` → `#B4520F` → `#7C3308`. Séquentielle (une
teinte, du clair au foncé) pour les échelles ordonnées. Jamais pour distinguer des catégories
sans ordre.

**Règles graphiques** : magnitude → rampe `aging-*` · deux segments accolés se séparent par un
écart de 2 px en couleur de surface, jamais par un contour · tout segment sous 3:1 avec le fond
porte une **étiquette directe** · le texte ne porte jamais la couleur de la donnée (libellés en
`ink*`, l'identité vient de la pastille) · jamais deux axes verticaux.

### 6.3 Typographie

- **`font-display`** (Archivo) — titres uniquement, via `.type-display`.
- **`font-sans`** (Inter) — tout le reste. Seule des deux à offrir des chiffres tabulaires.

**Échelle fermée — n'inventer aucune autre taille :**

| Rôle | Classe |
|---|---|
| Micro-libellé | `.label-caps` (11px, `tracking-[0.08em]`, `ink-2`) |
| Méta | `text-[11.5px]` |
| Aide | `text-[12.5px]` |
| Contrôle | `text-[13px]` — boutons, liens, champs, navigation |
| Donnée | `text-[13.5px]` — corps de tableau |
| Corps | `text-sm` |
| Titre de bloc | `text-[15px] font-semibold` |
| Valeur de stat | `text-[25px] sm:text-[28px] font-bold tracking-[-0.03em]` |
| Titre de page | `.type-display text-[26px] sm:text-[32px]` |
| Chiffre héros | `.type-display text-[30px] sm:text-[34px]` |

**Tout montant, toute date, tout numéro porte `.tabular`.** Un produit de facturation est fait
de colonnes de chiffres : elles doivent s'aligner. Les grands montants se composent en deux
parties — le nombre en gros corps, l'unité `FCFA` en `text-[12.5px] font-semibold text-ink-3`.

### 6.4 Espacement, rayons, ombres

Espacement en **multiples de 4** uniquement. Page : `px-4 py-6 sm:px-6 lg:px-8`, conteneur
`mx-auto w-full max-w-[1240px]`. Entre sections : `space-y-5`. Entre cartes : `gap-4`.
Intérieur de carte : `p-4 sm:p-5`. En-tête de carte : `px-5 py-4`. Cellule : `px-5 py-3.5`.

Rayons — quatre valeurs : `rounded-lg` (boutons-icônes, liens à fond) · `rounded-[10px]`
(boutons, champs, nav) · `rounded-card` 14px (cartes) · `rounded-full` (badges, pastilles).

Ombres — `shadow-card` (repos) · `shadow-raised` (survol primaire) · `shadow-pop` (tiroir,
panneau flottant). **Toute carte porte `border border-line` : la bordure fait le relief, pas
l'ombre.**

### 6.5 Responsive

| Seuil | Bascule |
|---|---|
| `lg` (1024px) | Sidebar fixe ↔ tiroir coulissant + hamburger |
| `md` (768px) | **Tableau ↔ liste de cartes** — un tableau de plus de 3 colonnes est illisible sur téléphone |
| `sm` (640px) | Grille de statistiques 1 ↔ 2 colonnes |
| `xl` (1280px) | Grille de statistiques 4 colonnes |

Aucun défilement horizontal de page · tout tableau conservé vit dans un `overflow-x-auto` ·
cible tactile minimale **36 × 36 px**.

### 6.6 Animation

Une animation doit porter une information, sinon elle est retirée. Durée maximale **240 ms**.

| Élément | Spécification |
|---|---|
| Bouton | `transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out` + `active:scale-[0.97] active:duration-75` |
| Bouton-icône | idem, avec `active:scale-90` |
| Flèche dans un lien | `transition-transform duration-200 ease-out group-hover:translate-x-0.5` |
| Lien, élément de nav | `transition-colors duration-150` |
| Entrée de page | `animate-fade-in` (240 ms) |
| Tiroir mobile | `animate-slide-in` (220 ms, `cubic-bezier(0.22, 1, 0.36, 1)`) |

Hiérarchie : **75 ms** l'enfoncement — seule animation qui porte vraiment une information, elle
confirme la prise en compte du clic ; **150 ms** couleurs et ombres ; **200–240 ms**
déplacements. Tout `transform` animé s'accompagne de `motion-reduce:transition-none` et
`motion-reduce:active:scale-100`.

**Proscrit** : rebond et `ease-back`, balayage lumineux, dégradé animé, apparition au
défilement, toute durée au-delà de 240 ms. Dans un outil où l'on manipule de l'argent, le
mouvement décoratif sape la crédibilité.

### 6.7 Accessibilité — plancher non négociable

- Texte normal ≥ 4,5:1. `ink-3` est à 4,58:1 : ne pas l'éclaircir.
- **Un contraste se vérifie sur le fond réel, y compris au survol.** Un lien conforme sur
  `surface` peut basculer sous le seuil dès qu'un fond teinté apparaît — c'est exactement ce
  qui est arrivé aux liens de marque (4,11:1 sur `brand-soft`).
- Focus visible partout (`:focus-visible` global en `ring-brand-bright`). Ne jamais poser
  `outline-none` sans remplacement.
- L'information ne passe jamais par la couleur seule.
- Icône décorative → `aria-hidden`. Bouton-icône → libellé en `sr-only`.
- Tableau : `<caption className="sr-only">` et `scope="col"`.
- **Corriger l'ARIA, ne pas le faire taire.** Deux erreurs passées : `aria-invalid` sur un
  bouton (ignoré) et un `role="grid"` qui mentait sur la structure. Remplacés, pas masqués.

⚠️ **LE SEUIL DES ÉLÉMENTS D'INTERFACE EST 3:1, PAS 4,5:1** — et il avait été oublié.
Le 4,5:1 du tableau ci-dessus vise le **texte** ; les contours, les pistes d'interrupteur, les
bordures de champ relèvent de la règle 1.4.11, à **3:1 contre ce qui les entoure**. Un
composant peut donc être parfaitement conforme sur son libellé et illisible sur son état.

**Cas payé le 25 sept. 2026 — l'interrupteur.** Remonté par l'utilisateur, capture à l'appui :
« on ne voit pas bien quand c'est sélectionné ou désélectionné ». La piste éteinte était en
`line-strong` (#D8CFBD) sur `paper` (#FBF8F3), **moins de 1,5:1**, avec un curseur blanc posé
dessus — donc invisible lui aussi. Allumé et éteint se ressemblaient.

⚠️ **La correction ne s'est PAS contentée de foncer la couleur.** §6.7 interdit de faire
reposer une information sur la couleur seule, or un interrupteur n'a que deux états à
distinguer. Trois indices les portent désormais :

1. **plein contre creux** — allumé, la piste est remplie ; éteint, elle est claire avec un
   contour franc. **C'est le seul indice qui survit au noir et blanc et au daltonisme** ;
2. **la position du curseur** ;
3. la couleur, en dernier renfort.

⚠️ **Le curseur change de couleur avec l'état.** Blanc sur `brand` : 4,55:1. Blanc sur une
piste claire : rien du tout. Éteint, il passe en `ink-3`.

**Contrastes MESURÉS dans le navigateur** (et non déduits du tableau des jetons) :

```
allumé   contour brand-hover / fond paper     5,63:1
         curseur blanc / piste brand          4,55:1
éteint   curseur ink-3 / piste sand-deep      3,91:1
         contour au survol ink-2 / paper      7,02:1
```

⚠️ **Le 7,02:1 est le contour AU SURVOL**, pas au repos : le pointeur reste sur le contrôle
après le clic qui bascule l'état, et la mesure attrape donc `ink-2`. Au repos le contour vaut
`ink-3`, soit **4,58:1 sur `paper`** d'après le tableau des jetons — au-dessus du seuil, mais
ce n'est pas une mesure fraîche. **Un test qui bascule par un clic mesure toujours l'état
survolé** : déplacer le pointeur avant de lire, ou le savoir.

L'ancien interrupteur faisait 36 × 20 px dans un bouton haut de 20 px, sous le plancher
tactile de 36 px du §6.5. Il fait désormais 44 × 24 dans un bouton de 36.

---

## 7. Composants et motifs

### 7.1 Inventaire — à réutiliser, pas à redéfinir

| Fichier | Rôle |
|---|---|
| `ui/button.tsx` | `primary` / `secondary` / `ghost`, tailles `sm` / `md`. `buttonClasses()` permet à un `<Link>` de porter la même apparence |
| `ui/icon-button.tsx` | Bouton-icône 36 × 36, tons `neutral` / `brand` / `danger`. `label` **obligatoire** |
| `ui/card.tsx` | `Card`, `CardHeader`, `CardTitle` |
| `ui/status-badge.tsx` | **Seule** façon d'afficher un statut. Couvre factures et devis ; `label` sert à accorder au masculin |
| `ui/popover.tsx` | Panneau flottant `absolute` : bascule au-dessus si la place manque, alignement, clic extérieur, Échap. **Rogné par un ancêtre à `overflow`** |
| `ui/action-menu.tsx` | Menu ⋯ en **portail** (`fixed` sur `document.body`) : le seul qui survive à un `overflow-x-auto`. Se replace au défilement |
| `ui/combobox.tsx` | Sélecteur déroulant, `searchable`, `disabled`. **Remplace `<select>` partout** |
| `ui/date-picker.tsx` | Calendrier. **Remplace `<input type="date">` partout** |
| `ui/dialog.tsx` | `Dialog` et `ConfirmDialog` sur `<dialog>` natif — piège à focus, Échap, inertie gratuits. ⚠️ **Son bouton « Fermer » fait 32 px**, sous le plancher de 36 px du §6.5 — mesuré, non corrigé : il touche toutes les modales |
| `ui/field.tsx` · `input.tsx` · `empty-state.tsx` | Champs et états |
| `ui/switch.tsx` | Interrupteur 44 × 24 dans un bouton de 36 px. **L'état tient sur TROIS indices** : plein/creux, position du curseur, couleur. Refait le 25 sept. 2026 — voir §6.7 |
| `ui/password-input.tsx` | **Seule** façon d écrire un champ de mot de passe : bascule afficher/masquer, clavier mobile neutralisé. Aucun `type="password"` en dur ailleurs |
| `layout/logo.tsx` | Marque. **`href` la rend cliquable** ; sans lui elle reste un `<span>` — un logo qui ne mène nulle part ne doit pas se comporter comme un lien. Destination : `/` depuis les écrans d'authentification, `/dashboard` depuis l'application. ⚠️ **La tuile « XN » y est du TEXTE sur `bg-brand`, et le reste** : la remplacer par `app/icon.png` ajouterait une requête réseau à chaque page et perdrait en netteté à 32 px, là où le texte reste parfait |
| `layout/app-shell.tsx` · `sidebar` · `topbar` | Coquille et navigation. L'action principale de la barre supérieure **suit la section** (`primaryAction`) |
| `dashboard/stat-card.tsx` | Carte de statistique (valeur, unité, jauge, aide) |
| `dashboard/recent-invoices.tsx` | Motif de référence **tableau + bascule liste mobile** |
| `dashboard/receivables-panel.tsx` | Motif de référence **barre empilée + étiquetage direct** |
| `invoices/invoice-preview.tsx` | Aperçu du document. `variant="quote"` bascule les libellés et retire le bloc de règlement |
| `invoices/line-items-editor.tsx` · `totals-summary.tsx` | Saisie des lignes et récapitulatif, partagés facture/devis |
| `invoices/record-payment-dialog.tsx` | Saisie du montant encaissé — le statut en découle |
| `documents/status-menu.tsx` | **Seule** façon de changer un statut depuis une page de détail |
| `documents/document-created-dialog.tsx` · `use-creation-notice.ts` | Confirmation après enregistrement |
| `pdf/download-pdf-button.tsx` | Téléchargement PDF, en bouton plein ou en icône |
| `lib/pdf/build.ts` | `buildInvoicePayload` / `buildQuotePayload` — **seule** façon de composer une charge PDF. `withSafeLogo()` y écarte tout logo qui n'est pas une image en ligne : second filet contre le SSRF |
| `settings/mfa-form.tsx` | Double authentification. QR en `<img src="data:…">` — **jamais** un SVG injecté : le raisonnement de la CSP repose sur l'absence de `dangerouslySetInnerHTML` dans tout le dépôt |

### 7.2 Squelette de page

```tsx
<div className="animate-fade-in space-y-5">
  <header>
    <p className="label-caps">{contexte}</p>
    <h1 className="type-display mt-1.5 text-[26px] leading-none sm:text-[32px]">{titre}</h1>
    <p className="mt-2 text-sm text-ink-2">{sousTitre}</p>
  </header>
  {/* sections en <Card> */}
</div>
```

Routes sous `app/(app)/`, **nommées en français**. Chaque page exporte `metadata`. Une page qui
lit `useSearchParams` **doit** être enveloppée dans `<Suspense>`, sans quoi Next refuse de la
prérendre. Server Component par défaut ; `'use client'` uniquement pour de l'état ou des
gestionnaires. Prévoir systématiquement l'**état vide** — c'est une invitation à agir, pas une
page blanche.

### 7.3 Actions rapides dans une liste

1. **Une seule action contextuelle**, celle que le statut appelle. Un document au bout de sa
   course n'en propose aucune.
2. **Rien ne flotte** — un menu déroulant serait rogné par l'`overflow-x-auto` du tableau.
   ⚠️ **Vrai de `Popover`, faux de `ActionMenu`.** `Popover` se positionne en `absolute` dans
   le flux, donc un ancêtre à `overflow` le découpe. `ui/action-menu.tsx` rend son panneau
   dans un **portail sur `document.body`**, en `fixed` : aucun ancêtre ne peut plus le rogner.
   C'est ce qui permet le menu ⋯ du tableau de bord. La règle reste valable pour tout panneau
   bâti sur `Popover`.
3. **`stopPropagation` sur chaque bouton** : la ligne entière est un raccourci vers le détail.

Sur téléphone, la carte ne peut plus être un `<Link>` enveloppant — un lien ne contient pas de
boutons. Le lien couvre l'en-tête, les actions vivent sur leur rangée sous un filet.

### 7.4 Changement de statut

Par un **menu de transitions**, jamais par une liste déroulante d'états. Une liste déroulante
laisse croire qu'on choisit une valeur ; on déclenche en réalité une opération, qui peut
attribuer un numéro ou solder un encaissement.

- Entrées nommées par ce qu'elles font : **« Marquer comme payée »**, pas « Payée ».
- Les transitions impossibles sont **absentes**, pas grisées.
- Les statuts **dérivés** n'y figurent jamais ; un pied de panneau explique pourquoi.
- Corrections et annulations séparées des avancements par un filet.
- **Un statut qui suppose un montant se saisit par son montant** — `recordPayment` rend
  impossible une facture partiellement payée à zéro franc.

---

## 8. Décisions verrouillées

Prises avec l'utilisateur. **Ne pas les rouvrir sans le lui demander.**

| Sujet | Décision |
|---|---|
| Multi-utilisateur | `companies` + `company_members` avec rôles (phase 3) |
| Périmètre v1 | Paiements partiels, PDF + email, devis, avoirs, relances |
| Devise et TVA | Configurables par entreprise (XAF et 19,25 % par défaut) |
| Modification d'une facture envoyée | **Libre.** Choix explicite de l'utilisateur, contre ma recommandation de la verrouiller |
| Numéro de facture | Attribué **à l'émission**, pas à la création |
| Devise par facture | Pas de sélecteur — elle vient des paramètres |
| Préfixe de devis | Constante `DEV`, non configurable (contrairement au préfixe de facture, qui porte une contrainte comptable) |
| Espace d'administration en lecture seule | **ROUVERTE DEUX FOIS, chaque fois à la demande explicite de l'utilisateur et pour une table nommée** : les témoignages (0016, 1er oct. 2026) puis la formule d'une entreprise (0022, 21 oct. 2026). Tout le reste — factures, clients, journal, paiements, commandes, liste des administrateurs — n'a **toujours aucune politique d'écriture**. La question à se poser avant toute nouvelle ouverture reste « que peut faire quelqu'un qui obtient ce droit ? », et la réponse doit tenir en une phrase |

---

## 9. Instructions pour un futur modèle

### Avant d'écrire

1. **Lire ce document en entier.** Il contient des pièges déjà payés une fois.
2. **Chercher le composant existant** avant d'en créer un. Un doublon est un bug.
3. Pour un montant, une date, un statut ou une charge PDF : **passer par le socle**
   (`money.ts`, `format.ts`, `StatusBadge`, `lib/pdf/build.ts`). Ne jamais recalculer à côté.

### Vérifier — obligatoire avant de déclarer terminé

```bash
npx tsc --noEmit && npm run lint && npm run build
```

**Ces trois commandes ne prouvent que la cohérence des types.** Depuis la phase 3, elles
passent même si aucune requête n'atteint la base. Les contrôles qui comptent :

- **Rejouer migrations puis seed** sur une base neuve, sans erreur.
- **Tenter de violer la RLS.** Deux comptes, deux entreprises : le premier ne doit voir ni
  modifier aucune donnée du second. Une politique qu'on n'a pas essayé de contourner n'est
  pas une politique vérifiée.
- **Recharger la page après une écriture.** C'est le seul contrôle qui distingue un vrai
  full-stack d'un état React qui en a l'air.
- **Supprimer un client rattaché à des factures** : le refus doit venir de la base, pas
  seulement du message affiché.
- **Deux envois simultanés** doivent produire deux numéros distincts.

Puis **regarder le rendu, ne pas le supposer.** Le serveur de production se lance détaché
(les tâches de fond du harnais sont tuées en fin de tour) :

```powershell
Start-Process cmd.exe -ArgumentList "/c npm run start > $env:TEMP\xn.log 2>&1" -WindowStyle Hidden
```

Capture d'écran — **passer par PowerShell**, l'accès en écriture est refusé autrement :

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu `
  --hide-scrollbars --virtual-time-budget=6000 --window-size=1440,1100 `
  "--screenshot=<chemin absolu>.png" "http://localhost:3000/<route>"
```

Pour un parcours réel (clics, formulaires, téléchargements), piloter Chrome par CDP via le
`WebSocket` global de Node — sans aucune dépendance. Lancer Chrome avec
`--remote-debugging-port=9222`, puis `Runtime.evaluate`. Pour les téléchargements, utiliser
`Browser.setDownloadBehavior` (`Page.setDownloadBehavior` est obsolète et **silencieusement
ignoré**), et attendre l'apparition du fichier plutôt qu'un délai fixe.

**Vérifier les chiffres à la main.** Contrôle de référence : `2 × 500 000 + 1 × 750 000 +
3 × 120 000` = 2 110 000 HT, TVA 19,25 % = **406 175**, TTC = **2 516 175**. Ces trois nombres
doivent être identiques dans le formulaire, l'aperçu, le détail et le PDF.

### Pièges de cette machine — ne pas les rediagnostiquer

- **Chrome headless impose une largeur minimale d'environ 500 px sous Windows.** Une capture à
  390 px est **recadrée**, pas re-mise en page : tester le mobile à 500 px.
- **Chrome 153 ignore l'URL passée à `PUT /json/new?<url>`** : l'onglet s'ouvre sur
  `about:blank` et y reste. Créer l'onglet vide, puis **naviguer par `Page.navigate`**. Le
  symptôme est trompeur — la connexion CDP réussit, seul le `waitFor` expire.
- **`innerText` ne voit pas la landing.** Ses sections sont masquées par CSS jusqu'à
  l'apparition au défilement (`marketing/reveal.tsx`), et `innerText` ignore ce qui est caché.
  Pour vérifier la page d'accueil en headless, interroger le **DOM** (`textContent`,
  `getAttribute`), jamais le texte rendu.
- **`formatAmount` sépare les milliers par U+202F**, l'espace fine insécable — pas une espace
  ASCII. Un `html.includes('15 000')` tapé au clavier échoue donc sur un montant parfaitement
  correct. Normaliser avant de comparer (`replace(/\s+/g, ' ')` suffit : `\s` couvre U+202F),
  ou comparer sur les octets. Piège payé une fois : le test criait au bug là où le rendu était
  juste.
- **Les heredocs Bash mangent les antislashs** (`\\` devient `\`). Pour tout fichier contenant
  une expression régulière, utiliser l'outil d'écriture, pas `cat > fichier <<'EOF'`. Payé une
  fois de plus le 17 sept. 2026 : un `node -e` de remplacement a inséré un **vrai retour à la
  ligne au milieu d'un littéral regex**, et le script ne se chargeait plus.

  ⚠️ **AGGRAVATION PAYÉE LE 22 sept. 2026 : l'antislash est mangé DEUX fois.** Un script CDP
  écrit par heredoc, dont l'expression est un **littéral gabarit** passé à `Runtime.evaluate` :
  le heredoc retire le premier antislash, le gabarit retire le second. `/\\s+/g` arrive chez
  Chrome en **`/s+/g`** — qui remplace chaque lettre « s » par une espace. Symptôme observé :
  `innerText.includes('Formule choisie')` échouait sur une page qui l'affichait parfaitement,
  pendant que `/Pro/` passait (aucun « s »). **Le test criait au bug là où le rendu était
  juste**, pour la seconde fois de ce document. Ne jamais écrire `\s`, `\d` ou `\w` dans une
  expression destinée à `Runtime.evaluate` : classes explicites (`[ \t\n]`), ou fichier écrit
  par l'outil d'écriture. Contrôle qui tranche en un appel :
  `evaluate(t, "(/\\s+/).source")` doit rendre `\s+`, pas `s+`.
- ⚠️ **`Network.clearBrowserCookies` vide les cookies du NAVIGATEUR ENTIER, pas de l'onglet.**
  Piège coûteux : appelé à l'ouverture de chaque onglet, il supprime la session ouverte dans
  l'onglet précédent. Symptôme observé — la route d'export répondait **401**, et l'assertion
  « la ligne a disparu du fichier » **passait à tort**, puisqu'un message d'erreur ne contient
  évidemment pas l'adresse cherchée. **Toujours vérifier le code HTTP avant de conclure sur le
  contenu d'une réponse.** Purger une seule fois, au début, ou créer un contexte de navigateur
  séparé.
- ⚠️ **`innerText` rend le texte TRANSFORMÉ par CSS.** `.type-display` et `.label-caps`
  passent en capitales : `innerText.includes('Lien incomplet')` échoue sur une page qui affiche
  correctement « LIEN INCOMPLET ». Comparer sans tenir compte de la casse, ou interroger le DOM.
- **La première invocation d'une Server Action sur un serveur fraîchement démarré compile à
  froid** : un test qui n'attend que 3 s conclut à un bouton mort. Précharger la route, ou
  attendre par condition plutôt que par délai fixe.
- ⚠️ **`Input.dispatchMouseEvent` PREND DES COORDONNÉES DANS L'ÉCRAN, pas dans le document.**
  Payé le 23 sept. 2026 sur `/parametres`, qui est une page longue : la carte Sécurité est
  sous la ligne de flottaison, `getBoundingClientRect().y` valait plus que la hauteur de la
  fenêtre, et le clic est **tombé dans le vide sans rien signaler**. L'assertion échouait donc
  sur un composant parfaitement fonctionnel — le même clic passait sur une page courte.
  **Appeler `scrollIntoView({ block: 'center' })` puis RECALCULER le rectangle**, et vérifier
  `r.top >= 0 && r.bottom <= window.innerHeight` avant de cliquer. Un clic CDP hors écran
  n'émet aucune erreur : c'est le silence qui rend ce piège coûteux.
- ⚠️ **`pdftotext` EST DISPONIBLE sur cette machine** (`/mingw64/bin/pdftotext`, fourni avec
  Git Bash). C'est la façon de **lire réellement** un PDF produit par l'application, au lieu de
  supposer son contenu : `pdftotext -layout fichier.pdf -`. Découvert le 25 sept. 2026, après
  avoir perdu du temps à décompresser les flux à la main — le seul flux qui s'inflate est la
  police embarquée, pas le contenu. Les accents ressortent mal dans la sortie de `pdftotext`,
  c'est un défaut de SON encodage, pas du PDF : comparer sur des sous-chaînes sans accent.
- ⚠️ **Un `node -e` dans un `bash -c` en GUILLEMETS DOUBLES exécute les backticks.** Payé le
  25 sept. 2026 : les `` `vat_exempt` `` d'un texte à insérer dans CLAUDE.md sont partis en
  substitution de commande, et le document s'est retrouvé avec des parenthèses vides. Le script
  annonçait pourtant « 3 emplacements sur 3 ». **Pour tout texte contenant des backticks,
  passer par l'outil d'écriture ou d'édition** — c'est le même piège que les antislashs, sous
  un autre caractère.
- Écrire une capture d'écran depuis Bash échoue en « Accès refusé » : passer par PowerShell.
- En développement, Next compile chaque route au premier accès (~25 s) : `curl -m 90` avant de
  conclure qu'un serveur est en panne.
- Un `.next` corrompu produit des erreurs sur des pages intactes — `rm -rf .next` avant
  d'enquêter plus loin.
- **CAUSE ÉLUCIDÉE (4 sept. 2026) — c'est Internet Download Manager, pas l'application.**
  Chromium annulait sur cette machine tout téléchargement de PDF servi en local : `fetch`
  recevait un **204 sans corps**, un téléchargement natif passait par `downloadWillBegin`
  puis `canceled`, 0 octet. Le coupable est l'**« Advanced Integration » d'IDM** (`IDMan.exe`),
  qui détourne les réponses `application/pdf` au niveau du réseau. La preuve est dans le
  `statusText` de la réponse, visible uniquement par CDP `Network.responseReceived` :

  ```
  ← réponse 204 « Intercepted by the IDM Advanced Integration » | protocole http/1.0
  ```

  Cela explique pourquoi `--disable-extensions` n'y changeait rien : l'intégration avancée
  n'est pas une extension, elle s'accroche sous le navigateur et s'applique donc même à un
  profil neuf et au mode headless.

  **Conséquences pratiques.** La route `/api/factures/[id]/pdf` est saine : en curl avec le
  cookie de session elle rend **200, ~4,8 ko, `Content-Disposition` correct, en ~2,7 s**.
  Pour vérifier un PDF sur cette machine, **utiliser curl avec le cookie de session** (le
  récupérer par CDP `Network.getCookies`), puis extraire le texte. Pour un essai dans le
  navigateur, arrêter `IDMan.exe` au préalable. Le garde-fou de `use-pdf-download.ts`
  (`blob.size === 0`) fait son travail : l'utilisateur voit « Le document reçu est vide »
  au lieu d'enregistrer un fichier de zéro octet.

  ⚠️ Le commentaire des lignes 34–41 de `lib/pdf/use-pdf-download.ts` attribue encore ce 204
  au « gestionnaire de téléchargement de Chromium ». C'est faux — il vise IDM. `Content-
  Disposition` a été **formellement mis hors de cause** : réponse fabriquée en même origine
  par CDP `Fetch.fulfillRequest`, corps identique, avec et sans l'en-tête — les deux
  arrivent intactes à `fetch`.
- **Une erreur d'authentification Supabase ne doit jamais remonter telle quelle** : elle est
  en anglais. `translateAuthError` retombe désormais sur une phrase française générique.

### Honnêteté

- **Un contrôle qui échoue est un fait à rapporter**, pas une gêne à contourner. Si un test
  échoue parce que le test se trompe, le dire et corriger le test — c'est arrivé plusieurs fois.
- Ne pas annoncer « vérifié » ce qui n'a pas été exécuté.
- ⚠️ **UNE ASSERTION QUI NE PEUT PAS ÉCHOUER EST PIRE QUE PAS D'ASSERTION — payé le
  6 oct. 2026.** `buf.includes('/Image')` devait prouver qu'un en-tête était dessiné dans un
  PDF. Cette chaîne y est de toute façon : le contrôle passait au vert sur des documents qui
  n'en portaient aucun, j'ai écrit « vérifié », et la fonction était morte depuis le début —
  c'est l'utilisateur qui l'a découverte. **Avant d'écrire une assertion, se demander ce qui la
  ferait échouer** ; si la réponse ne vient pas, elle ne mesure rien. Le réflexe qui tranche
  est la **contre-épreuve** : faire tourner le même contrôle sur un cas où il DOIT échouer.
- Un doute sur un calcul se lève en le refaisant, pas en le supposant. Mon arithmétique
  mentale s'est déjà trompée là où le code avait raison.

### Tenir ce document à jour

Une décision structurante, un piège résolu, un composant partagé : **ils viennent ici**. Un
document faux est pire qu'un document absent.
