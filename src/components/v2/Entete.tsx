"use client";

import { MOIS_NOMS_LONG } from "@/lib/finance";
import { type EtatSync, useEtatSync } from "@/lib/useStored";

export type Onglet = "accueil" | "factures" | "impots" | "outils";

const ONGLETS: { value: Onglet; label: string }[] = [
  { value: "accueil", label: "Accueil" },
  { value: "factures", label: "Factures" },
  { value: "impots", label: "Impôts" },
  { value: "outils", label: "Outils" },
];

const SYNC: Record<EtatSync, { label: string; cls: string }> = {
  "en-ligne": { label: "Sauvegardé en ligne", cls: "bg-ok" },
  chargement: { label: "Synchronisation…", cls: "bg-muted" },
  local: { label: "Sauvegardé sur cet appareil", cls: "bg-faint" },
  erreur: { label: "Échec de la sauvegarde en ligne", cls: "bg-ambre" },
};

export default function Entete({
  onglet, onOnglet, annee, annees, onAnnee,
}: {
  onglet: Onglet;
  onOnglet: (o: Onglet) => void;
  annee: number;
  annees: number[];
  onAnnee: (a: number) => void;
}) {
  const sync = SYNC[useEtatSync()];
  const maintenant = new Date();
  return (
    <header className="border-b border-line">
      <div className="mx-auto box-border flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-5 py-[18px] sm:px-8">
        <div className="flex flex-wrap items-center gap-7">
          <span className="text-base font-bold tracking-[-0.01em]">Shine</span>
          <nav aria-label="Sections" className="flex flex-wrap gap-[22px]">
            {ONGLETS.map((o) => {
              const actif = onglet === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-current={actif ? "page" : undefined}
                  onClick={() => onOnglet(o.value)}
                  className={`border-b-2 pb-1 text-sm transition-colors ${
                    actif ? "border-txt font-semibold text-txt" : "border-transparent text-muted hover:text-txt"
                  }`}
                >
                  {o.label}
                </button>
              );
            })}
          </nav>
        </div>
        <div className="flex items-center gap-4 text-[13px] text-muted">
          <span title={sync.label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${sync.cls}`} />
            <span className="sr-only">{sync.label}</span>
          </span>
          <span className="hidden sm:inline">
            {MOIS_NOMS_LONG[maintenant.getMonth()]} {maintenant.getFullYear()}
          </span>
          {annees.length > 1 && (
            <>
              <label className="sr-only" htmlFor="annee">Année affichée</label>
              <select
                id="annee"
                value={annee}
                onChange={(e) => onAnnee(Number(e.target.value))}
                className="rounded-md border border-line-strong bg-ink px-2 py-1 text-[13px] text-txt outline-none focus:border-muted"
              >
                {annees.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
