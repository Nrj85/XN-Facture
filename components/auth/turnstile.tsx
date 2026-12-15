'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Vérification anti-robot Cloudflare Turnstile, exigée par Supabase sur la
 * connexion, l'inscription et la réinitialisation du mot de passe.
 *
 * ⚠️ **SANS `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, RIEN NE S'AFFICHE ET AUCUN JETON
 * N'EST ENVOYÉ.** Même motif que `XN_AUTH_GOOGLE` : la variable décide de
 * l'affichage, mais c'est le réglage Supabase (Attack Protection > Captcha)
 * qui décide si le jeton est EXIGÉ. L'ordre sûr est donc : déployer ce code
 * avec la clé, vérifier, PUIS activer le Captcha chez Supabase. Dans l'ordre
 * inverse, plus personne ne peut se connecter.
 *
 * ⚠️ **UN JETON NE SERT QU'UNE FOIS.** Supabase le présente à Cloudflare, qui
 * le consomme. Après chaque réponse du serveur — succès ou échec — il faut en
 * redemander un : c'est le rôle de `resetKey`. Sans cela, la deuxième
 * tentative après un mauvais mot de passe échouerait sur le captcha, et
 * l'utilisateur lirait une erreur sans rapport avec ce qu'il vient de taper.
 *
 * ⚠️ **ON NE BLOQUE PAS LE BOUTON EN ATTENDANT LE JETON.** Si le script de
 * Cloudflare ne charge pas (réseau coupé, bloqueur), bloquer le bouton
 * fermerait la connexion même quand Supabase n'exige rien. C'est Supabase qui
 * tranche, et `translateAuthError` dit son refus en français.
 *
 * Développement : la clé de test publique `1x00000000000000000000AA` passe
 * toujours, mais son jeton n'est accepté que par le secret de TEST. Contre un
 * projet Supabase où le Captcha est activé avec le vrai secret, elle échoue.
 */

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Un seul chargement du script pour toute la session de navigation. */
let chargement: Promise<TurnstileApi> | null = null;

function chargerTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (chargement) return chargement;

  chargement = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile absent'));
    script.onerror = () => {
      // Permet un nouvel essai à la prochaine montée du composant.
      chargement = null;
      reject(new Error('script Turnstile injoignable'));
    };
    document.head.appendChild(script);
  });
  return chargement;
}

/** La clé publique, ou `null` quand la protection n'est pas configurée. */
export function turnstileSiteKey(): string | null {
  const cle = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  return cle ? cle : null;
}

export function Turnstile({
  onToken,
  resetKey = 0,
  className,
}: {
  /** Reçoit le jeton, ou `null` quand il expire, échoue ou est réinitialisé. */
  onToken: (token: string | null) => void;
  /** Incrémenter pour demander un nouveau jeton (après chaque soumission). */
  resetKey?: number;
  className?: string;
}) {
  const siteKey = turnstileSiteKey();
  const conteneur = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const rappel = useRef(onToken);
  rappel.current = onToken;
  const [indisponible, setIndisponible] = useState(false);

  useEffect(() => {
    if (!siteKey || !conteneur.current) return;
    let annule = false;

    chargerTurnstile()
      .then((api) => {
        if (annule || !conteneur.current) return;
        widget.current = api.render(conteneur.current, {
          sitekey: siteKey,
          language: 'fr',
          theme: 'light',
          size: 'flexible',
          callback: (token: string) => {
            setIndisponible(false);
            rappel.current(token);
          },
          'expired-callback': () => rappel.current(null),
          'error-callback': () => {
            rappel.current(null);
            setIndisponible(true);
          },
        });
      })
      .catch(() => {
        if (!annule) setIndisponible(true);
      });

    return () => {
      annule = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetKey === 0) return;
    rappel.current(null);
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetKey]);

  if (!siteKey) return null;

  return (
    <div className={className}>
      {/* Hauteur réservée : sans elle, le formulaire saute quand le widget
          apparaît, et le bouton glisse sous le pouce au moment du clic. */}
      <div ref={conteneur} className="min-h-[65px]" />
      {indisponible && (
        <p className="mt-1.5 text-[12.5px] text-ink-3">
          La vérification anti-robot ne s’est pas chargée. Vérifiez votre connexion, puis
          rechargez la page si le problème persiste.
        </p>
      )}
    </div>
  );
}
