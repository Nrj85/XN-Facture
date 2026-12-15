'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { publicConfig } from '@/lib/supabase/config';
import { fail, ok, type ActionResult } from '@/lib/actions/result';
import { googleSignInEnabled } from '@/lib/auth-providers';
import { parsePlan } from '@/lib/plans';
import { siteOrigin } from '@/lib/site-origin';
import { isCaptchaError, translateAuthError } from '@/lib/auth-errors';
import { cookies } from 'next/headers';
import { ACQUISITION_COOKIE, parseAcquisition } from '@/lib/acquisition';

/**
 * Enregistre la source d'acquisition (cookie `xn_src`, migration 0025) de
 * l'entreprise qu'on vient de créer.
 *
 * ⚠️ **NON EXPORTÉE, et c'est voulu** : dans un module `'use server'`, tout
 * export devient une Server Action appelable du navigateur.
 *
 * ⚠️ **UN ÉCHEC NE REMONTE JAMAIS**, même règle que `request_plan` : compter
 * une source ne vaut pas de priver quelqu'un de son espace. Cela couvre aussi
 * la période où le code est en ligne et la migration 0025 pas encore
 * appliquée — l'appel échoue en silence et l'inscription n'en sait rien.
 */
async function recordAcquisition(supabase: ReturnType<typeof createClient>): Promise<void> {
  try {
    const jar = await cookies();
    const source = parseAcquisition(jar.get(ACQUISITION_COOKIE)?.value);
    if (!source) return;
    // Chaîne vide plutôt que `null` : les types générés déclarent ces
    // arguments en `string`, et la base ramène une valeur vide à NULL.
    const { error } = await supabase.rpc('record_acquisition', {
      p_ref: source.ref ?? '',
      p_utm_source: source.utm_source ?? '',
      p_utm_medium: source.utm_medium ?? '',
      p_utm_campaign: source.utm_campaign ?? '',
      p_landing_path: source.p ?? '',
    });
    if (error) console.error('record_acquisition : échec ignoré', error.message);
    else jar.delete(ACQUISITION_COOKIE);
  } catch (e) {
    console.error('record_acquisition : échec ignoré', e);
  }
}

/**
 * Le fournisseur externe est-il RÉELLEMENT activé sur le projet Supabase ?
 *
 * `/auth/v1/settings` est publique et ne demande que la clé `anon` : elle rend
 * `{ external: { google: true, … } }`. C'est la source de vérité, là où
 * `XN_AUTH_GOOGLE` n'est qu'un interrupteur d'affichage que rien ne
 * synchronise.
 *
 * ⚠️ **Un échec réseau répond `false`, jamais `true`.** Dans le doute on
 * refuse ici, avec une phrase française et un chemin de repli — plutôt que
 * d'envoyer quelqu'un vers une page d'erreur en anglais hors du site.
 *
 * Le cache de 5 minutes évite un aller-retour à chaque clic : ce réglage
 * change une fois dans la vie du projet, pas toutes les secondes.
 */
async function providerActif(nom: 'google'): Promise<boolean> {
  try {
    const { url, anonKey } = publicConfig();
    const reponse = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      next: { revalidate: 300 },
    });
    if (!reponse.ok) return false;
    const reglages = (await reponse.json()) as { external?: Record<string, boolean> };
    return reglages.external?.[nom] === true;
  } catch {
    return false;
  }
}

/** Chemin interne, ou `null`. Un chemin venu du client ne vaut rien sans ça. */
function cheminInterne(valeur: string | null | undefined): string | null {
  const chemin = valeur?.trim();
  if (!chemin) return null;
  // `//exemple.com` est une URL absolue déguisée : le navigateur la suit
  // jusqu'à un autre domaine. C'est la forme classique de redirection ouverte.
  return chemin.startsWith('/') && !chemin.startsWith('//') ? chemin : null;
}


export async function signIn(
  email: string,
  password: string,
  captchaToken?: string | null,
): Promise<ActionResult<undefined>> {
  const supabase = createClient();

  // Le jeton Turnstile n'est transmis que s'il existe : tant que le Captcha
  // n'est pas activé chez Supabase, il est ignoré ; une fois activé, il est
  // exigé. Voir `components/auth/turnstile.tsx`.
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
    options: captchaToken ? { captchaToken } : undefined,
  });

  if (error) return fail(translateAuthError(error.message));

  // Toute la coquille dépend de la session : on invalide depuis la racine.
  revalidatePath('/', 'layout');
  return ok();
}

/**
 * Ouvre la connexion par compte Google.
 *
 * **Elle ne connecte personne : elle rend l'adresse chez Google**, que le
 * navigateur doit ensuite suivre. C'est volontaire — une Server Action ne peut
 * pas emmener l'utilisateur hors du site, et `redirect()` de Next ne sort pas
 * de l'application.
 *
 * ⚠️ **Le vérificateur PKCE est posé ici, en cookie.** C'est pour cette raison
 * que l'appel se fait côté serveur : `@supabase/ssr` écrit ce cookie par notre
 * adaptateur, et le callback le relira pour échanger le code contre une
 * session. Déclencher la même chose depuis le navigateur poserait le cookie
 * ailleurs, et l'échange échouerait.
 *
 * ⚠️ **Il n'y a pas d'inscription distincte chez un fournisseur externe.** Le
 * premier passage crée le compte ; il arrive donc **sans entreprise**, et
 * `requireSession()` l'emmène sur `/bienvenue` où il la crée. C'est le même
 * chemin que celui d'un compte confirmé par email, il n'y a rien à ajouter.
 */
export async function signInWithGoogle(
  suite?: string | null,
): Promise<ActionResult<{ url: string }>> {
  // Garde-fou : le bouton n'est déjà pas affiché sans la variable, mais une
  // Server Action est une route HTTP — on ne peut pas se fier à l'interface
  // pour savoir ce qui est appelable.
  if (!googleSignInEnabled()) {
    return fail('La connexion avec Google n’est pas disponible pour le moment.');
  }

  // ⚠️ **Le seul contrôle qui compte, et il est mesuré, pas supposé.**
  // `signInWithOAuth` ne contacte personne : elle fabrique l'adresse en local
  // et rend la main. Si le fournisseur n'est pas activé chez Supabase, c'est le
  // NAVIGATEUR qui découvre le refus — et Supabase ne redirige pas, il répond :
  //
  //   {"code":400,"error_code":"validation_failed",
  //    "msg":"Unsupported provider: provider is not enabled"}
  //
  // Constaté en conditions réelles le 22 sept. 2026 : l'utilisateur reste
  // planté sur une URL `supabase.co`, devant du JSON anglais, sans retour
  // possible autre que le bouton « précédent ». `/auth/v1/settings` est
  // publique et dit ce que le projet accepte vraiment : on le demande avant
  // d'envoyer qui que ce soit là-bas.
  if (!(await providerActif('google'))) {
    return fail(
      'La connexion avec Google n’est pas encore active. Utilisez votre email et votre mot de passe.',
    );
  }

  const retour = new URL('/api/auth/confirmation', await siteOrigin());
  retour.searchParams.set('suite', cheminInterne(suite) ?? '/dashboard');
  // Sans ce paramètre, un échec renverrait vers « mot de passe oublié » — la
  // destination par défaut du callback, absurde pour quelqu'un qui n'a jamais
  // eu de mot de passe chez nous.
  retour.searchParams.set('retour', '/connexion');

  const supabase = createClient();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: retour.toString(),
      // Le téléphone est souvent partagé ici, et Google réutilise sinon en
      // silence le dernier compte connecté : on finirait par créer une
      // entreprise sous l'identité de quelqu'un d'autre. Cet écran de choix
      // est le seul moment où l'erreur est encore rattrapable.
      queryParams: { prompt: 'select_account' },
    },
  });

  if (error || !data?.url) {
    return fail(
      error ? translateAuthError(error.message) : 'La connexion avec Google n’a pas pu démarrer.',
    );
  }

  return ok({ url: data.url });
}

export async function signUp(
  email: string,
  password: string,
  fullName: string,
  companyName: string,
  requestedPlan?: string | null,
  captchaToken?: string | null,
): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  const supabase = createClient();

  if (password.length < 8) {
    return fail('Le mot de passe doit compter au moins 8 caractères.');
  }
  if (!companyName.trim()) {
    return fail('Le nom de l’entreprise est obligatoire.');
  }

  const plan = parsePlan(requestedPlan);

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      ...(captchaToken ? { captchaToken } : {}),
      data: {
        full_name: fullName.trim(),
        // ⚠️ **DÉFAUT RÉPARÉ le 22 sept. 2026 : la formule choisie était
        // perdue à chaque inscription.** Depuis que `mailer_autoconfirm` vaut
        // `false`, il n'y a JAMAIS de session ici, donc le `request_plan`
        // plus bas n'était plus jamais atteint : quelqu'un qui cliquait
        // « Choisir Pro » sur la grille tarifaire arrivait en Découverte sans
        // que rien n'en garde trace. Le gabarit d'email ne peut pas porter la
        // valeur — il est fixe pour tout le projet — d'où ce dépôt, relu par
        // `/bienvenue` au moment où l'entreprise est enfin créée.
        //
        // ⚠️ `user_metadata` est modifiable par son propriétaire, et la règle
        // du projet interdit d'y ranger ce qui accorde un droit. **Celle-ci
        // n'en accorde aucun** : `requested` est une intention commerciale,
        // tout le monde reste en Découverte, et `request_plan` est de toute
        // façon déjà appelable par n'importe quel compte authentifié avec
        // n'importe quel code valide. Falsifier ce champ ne donne donc accès
        // à rien de plus que l'écran d'abonnement.
        ...(plan ? { requested_plan: plan } : {}),
      },
    },
  });

  if (error) return fail(translateAuthError(error.message));

  // Si la confirmation par email est exigée, il n'y a pas encore de session :
  // l'entreprise sera créée à la première connexion, par /bienvenue — qui
  // relira `requested_plan` et posera la formule demandée.
  if (!data.session) return ok({ needsConfirmation: true });

  const { error: companyError } = await supabase.rpc('create_company_for_current_user', {
    p_name: companyName.trim(),
    p_legal_name: companyName.trim(),
  });

  if (companyError) {
    return fail(`Compte créé, mais l’entreprise n’a pas pu l’être : ${companyError.message}`);
  }

  // La formule choisie sur la grille tarifaire, enregistrée telle qu'elle a été
  // demandée. Elle n'accorde RIEN : tout le monde démarre en Découverte, et
  // seule l'Edge Function de paiement pourra changer `subscriptions.plan`.
  //
  // ⚠️ Un échec ici ne doit pas faire échouer l'inscription. Le compte et
  // l'entreprise existent déjà ; refuser maintenant laisserait l'utilisateur
  // devant une erreur alors que tout ce qui compte a réussi.
  if (plan) {
    await supabase.rpc('request_plan', { p_plan: plan });
  }
  await recordAcquisition(supabase);

  revalidatePath('/', 'layout');
  return ok({ needsConfirmation: false });
}

/**
 * Crée l'entreprise d'un compte qui n'en a pas encore. Utilisé par /bienvenue.
 *
 * ⚠️ **C'est le SEUL endroit qui enregistre la formule demandée hors de
 * l'inscription directe**, et il couvre les deux chemins qui passent par ici :
 * la confirmation par email (formule relue dans `user_metadata`) et la
 * connexion Google (formule portée par `?plan=` jusqu'à `/bienvenue`). Deux
 * appels séparés à `request_plan` auraient fini par diverger.
 */
export async function createCompany(
  name: string,
  requestedPlan?: string | null,
): Promise<ActionResult<undefined>> {
  const supabase = createClient();

  if (!name.trim()) return fail('Le nom de l’entreprise est obligatoire.');

  const { error } = await supabase.rpc('create_company_for_current_user', {
    p_name: name.trim(),
    p_legal_name: name.trim(),
  });

  if (error) return fail(error.message);

  // Même règle qu'à l'inscription : un échec ne remonte pas. L'entreprise
  // existe, et `requested` n'accorde rien — refuser maintenant priverait la
  // personne de son espace pour une note commerciale.
  const plan = parsePlan(requestedPlan);
  if (plan) {
    await supabase.rpc('request_plan', { p_plan: plan });
  }
  await recordAcquisition(supabase);

  revalidatePath('/', 'layout');
  return ok();
}

export async function signOut(): Promise<void> {
  const supabase = createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/connexion');
}

/**
 * Envoie le lien de réinitialisation.
 *
 * **Le résultat est volontairement le même que l'adresse existe ou non.**
 * Répondre « compte inconnu » transformerait ce formulaire en outil
 * d'énumération : n'importe qui pourrait vérifier si telle personne est
 * cliente. C'est la même règle que pour `signIn`, qui ne dit jamais lequel de
 * l'email ou du mot de passe est faux.
 *
 * Seule exception : la limite de débit, qu'il faut dire — sinon l'utilisateur
 * réessaie en boucle sans jamais rien recevoir.
 */
export async function requestPasswordReset(
  email: string,
  captchaToken?: string | null,
): Promise<ActionResult<undefined>> {
  const trimmed = email.trim();
  if (!trimmed) return fail('L’adresse email est obligatoire.');

  const supabase = createClient();

  const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
    redirectTo: `${await siteOrigin()}/api/auth/confirmation?suite=%2Fnouveau-mot-de-passe`,
    ...(captchaToken ? { captchaToken } : {}),
  });

  if (error) {
    const normalized = error.message.toLowerCase();
    // ⚠️ Un refus de captcha ne révèle rien sur l'existence du compte : il
    // DOIT remonter. Avalé, l'écran annoncerait « email envoyé » alors que
    // Supabase n'a rien envoyé à personne.
    if (isCaptchaError(error.message)) return fail(translateAuthError(error.message));
    if (normalized.includes('rate limit') || normalized.includes('too many')) {
      return fail(translateAuthError(error.message));
    }
    // Tout le reste est avalé : le message affiché reste « si un compte
    // existe, un email est parti ».
  }

  return ok();
}

/**
 * Fixe un nouveau mot de passe pour la session en cours.
 *
 * Elle sert au retour du lien de réinitialisation : le callback a déjà ouvert
 * une session à partir du jeton, donc il n'y a plus qu'à écrire le mot de
 * passe. Sans session, on refuse — c'est le cas d'un lien expiré ou déjà servi.
 */
export async function updatePassword(password: string): Promise<ActionResult<undefined>> {
  if (password.length < 8) {
    return fail('Le mot de passe doit compter au moins 8 caractères.');
  }

  const supabase = createClient();

  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) {
    return fail('Votre lien a expiré ou a déjà servi. Demandez-en un nouveau.');
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return fail(translateAuthError(error.message));

  revalidatePath('/', 'layout');
  return ok();
}
