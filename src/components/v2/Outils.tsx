"use client";

import { useState } from "react";
import Comparatif from "@/components/dashboard/Comparatif";
import InteretsComposes from "@/components/dashboard/InteretsComposes";
import type { ReglagesIR } from "@/lib/reglagesIR";
import { useEtatSync } from "@/lib/useStored";

export interface Parametres {
  /** Date de début d'activité (AAAA-MM-JJ) : plafond micro au prorata l'année de création */
  dateDebut: string;
  /** Nom du client, pour le livre des recettes */
  client: string;
}
export const PARAMETRES_DEFAUT: Parametres = { dateDebut: "", client: "" };

type SousOnglet = "comparatif" | "interets" | "exports";

export default function Outils({
  caHT, foyer, parametres, onParametres, onExportCSV, onExportICS, annee,
}: {
  caHT: number;
  foyer: ReglagesIR;
  parametres: Parametres;
  onParametres: (p: Parametres) => void;
  onExportCSV: () => void;
  onExportICS: () => void;
  annee: number;
}) {
  const [sous, setSous] = useState<SousOnglet>("comparatif");
  const sync = useEtatSync();

  return (
    <div className="flex flex-col gap-8">
      <div role="tablist" aria-label="Outils" className="flex flex-wrap gap-5 text-[13px]">
        {([
          ["comparatif", "Comparatif des statuts"],
          ["interets", "Intérêts composés"],
          ["exports", "Exports et réglages"],
        ] as [SousOnglet, string][]).map(([v, l]) => (
          <button key={v} role="tab" type="button" aria-selected={sous === v} onClick={() => setSous(v)}
            className={`border-b-2 pb-1 ${sous === v ? "border-txt font-semibold text-txt" : "border-transparent text-muted hover:text-txt"}`}>
            {l}
          </button>
        ))}
      </div>

      {sous === "comparatif" && <Comparatif caHTDashboard={caHT} foyer={foyer} />}
      {sous === "interets" && <InteretsComposes />}
      {sous === "exports" && (
        <div className="grid grid-cols-1 gap-12 md:grid-cols-2">
          <section aria-labelledby="t-exp" className="flex flex-col">
            <h2 id="t-exp" className="m-0 mb-3 text-[15px] font-semibold">Exports</h2>
            <div className="flex items-center justify-between gap-4 border-t border-line py-4">
              <div>
                <div className="text-[13px]">Livre des recettes {annee}</div>
                <div className="mt-0.5 text-xs text-faint">Obligatoire en micro-entreprise · une ligne par encaissement · s&apos;ouvre dans Excel</div>
              </div>
              <button type="button" onClick={onExportCSV} className="shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-[13px] hover:bg-chip">.csv</button>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-line py-4">
              <div>
                <div className="text-[13px]">Échéances dans ton agenda</div>
                <div className="mt-0.5 text-xs text-faint">URSSAF, TVA, impôt et CFE des 12 prochains mois, avec un rappel 3 jours avant</div>
              </div>
              <button type="button" onClick={onExportICS} className="shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-[13px] hover:bg-chip">.ics</button>
            </div>
          </section>

          <section aria-labelledby="t-reg" className="flex flex-col">
            <h2 id="t-reg" className="m-0 mb-3 text-[15px] font-semibold">Réglages</h2>
            <div className="flex flex-col gap-1.5 border-t border-line py-4">
              <label htmlFor="debut" className="text-[13px]">Date de début d&apos;activité</label>
              <input id="debut" type="date" value={parametres.dateDebut}
                onChange={(e) => onParametres({ ...parametres, dateDebut: e.target.value })}
                className="w-[11rem] rounded-md border border-line-strong bg-ink px-3 py-1.5 text-[13px] outline-none [color-scheme:dark] focus:border-muted" />
              <span className="text-xs text-faint">L&apos;année de création, le plafond micro est réduit au prorata des jours d&apos;activité. Vide = plafond plein.</span>
            </div>
            <div className="flex flex-col gap-1.5 border-t border-line py-4">
              <label htmlFor="client" className="text-[13px]">Client (livre des recettes)</label>
              <input id="client" type="text" value={parametres.client} placeholder="Nom de ton client"
                onChange={(e) => onParametres({ ...parametres, client: e.target.value })}
                className="rounded-md border border-line-strong bg-ink px-3 py-1.5 text-[13px] outline-none focus:border-muted" />
            </div>
            <div className="border-t border-line py-4 text-xs text-muted">
              {sync === "en-ligne"
                ? "Tes cases cochées, paiements et réglages sont sauvegardés en ligne sur ton compte Google : tu les retrouves sur tous tes appareils."
                : sync === "erreur"
                  ? "La dernière sauvegarde en ligne a échoué ; tes données restent sur cet appareil."
                  : "Tes données sont sauvegardées sur cet appareil uniquement. Pour les retrouver partout, ajoute le stockage Upstash Redis au projet Vercel."}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
