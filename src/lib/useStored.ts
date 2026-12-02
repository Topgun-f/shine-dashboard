"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

/**
 * État persisté : localStorage (immédiat, hors ligne) + sauvegarde en ligne
 * via /api/etat quand le stockage est configuré côté Vercel. Seules les
 * clés « métier » sont synchronisées ; les préférences d'affichage restent locales.
 */
export const CLES_SYNCHRONISEES = new Set([
  "shine-urssaf-declarations-faites",
  "shine-paiements",
  "shine-simulation-ir",
  "shine-ca-projection",
  "shine-parametres",
  "shine-comparatif",
  "shine-interets-composes",
]);

export type EtatSync = "local" | "chargement" | "en-ligne" | "erreur";

let etatSync: EtatSync = "local";
const abonnes = new Set<() => void>();
function definirEtatSync(e: EtatSync) {
  etatSync = e;
  abonnes.forEach((f) => f());
}

let chargement: Promise<void> | null = null;
const minuteries = new Map<string, ReturnType<typeof setTimeout>>();
const EVT = "shine-etat-distant";

function envoyer(cle: string, valeur: unknown) {
  if (!CLES_SYNCHRONISEES.has(cle) || etatSync !== "en-ligne") return;
  clearTimeout(minuteries.get(cle));
  minuteries.set(
    cle,
    setTimeout(() => {
      fetch("/api/etat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cle, valeur }),
      })
        .then((r) => definirEtatSync(r.ok ? "en-ligne" : "erreur"))
        .catch(() => definirEtatSync("erreur"));
    }, 600),
  );
}

/** Récupère l'état en ligne une seule fois par chargement de page */
function chargerEtatDistant() {
  if (chargement) return chargement;
  definirEtatSync("chargement");
  chargement = fetch("/api/etat", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { disponible: false, etat: {} }))
    .then(({ disponible, etat }: { disponible: boolean; etat: Record<string, unknown> }) => {
      if (!disponible) return definirEtatSync("local");
      definirEtatSync("en-ligne");
      for (const cle of CLES_SYNCHRONISEES) {
        if (cle in etat) {
          localStorage.setItem(cle, JSON.stringify(etat[cle]));
          window.dispatchEvent(new CustomEvent(EVT, { detail: { cle, valeur: etat[cle] } }));
        } else {
          // Première synchro : on envoie ce que ce navigateur connaît déjà
          const local = localStorage.getItem(cle);
          if (local !== null) envoyer(cle, JSON.parse(local));
        }
      }
    })
    .catch(() => definirEtatSync("local"));
  return chargement;
}

export function useEtatSync() {
  return useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => etatSync,
    () => "local" as EtatSync,
  );
}

/**
 * Valeur persistée. La valeur stockée est lue après l'hydratation
 * (le rendu serveur utilise toujours `initial`).
 */
export function useStoredValue<T>(key: string, initial: T, initialSiAbsent?: T) {
  const [val, setVal] = useState<T>(initial);
  const [pret, setPret] = useState(false);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- lecture du localStorage après hydratation */
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) setVal(JSON.parse(raw));
      else if (initialSiAbsent !== undefined) {
        setVal(initialSiAbsent);
        localStorage.setItem(key, JSON.stringify(initialSiAbsent));
      }
    } catch {
      // silence
    }
    setPret(true);
    /* eslint-enable react-hooks/set-state-in-effect */

    if (!CLES_SYNCHRONISEES.has(key)) return;
    const surDistant = (e: Event) => {
      const { cle, valeur } = (e as CustomEvent<{ cle: string; valeur: T }>).detail;
      if (cle === key) setVal(valeur);
    };
    window.addEventListener(EVT, surDistant);
    chargerEtatDistant();
    return () => window.removeEventListener(EVT, surDistant);
    // initialSiAbsent n'est lu qu'au premier chargement
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const maj = useCallback(
    (v: T | ((prev: T) => T)) => {
      setVal((prev) => {
        const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // silence
        }
        envoyer(key, next);
        return next;
      });
    },
    [key],
  );

  return [val, maj, pret] as const;
}

/** Ensemble de clés persisté (cases cochées) */
export function useStoredSet(key: string, defautSiAbsent: string[] = []) {
  const [liste, setListe] = useStoredValue<string[]>(key, [], defautSiAbsent);
  const set = useMemo(() => new Set(liste), [liste]);
  const basculer = useCallback(
    (cle: string, valeur?: boolean) => {
      setListe((prev) => {
        const s = new Set(prev);
        const activer = valeur ?? !s.has(cle);
        if (activer) s.add(cle);
        else s.delete(cle);
        return [...s];
      });
    },
    [setListe],
  );
  return [set, basculer] as const;
}
