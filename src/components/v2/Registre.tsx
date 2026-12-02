"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { signIn, signOut } from "next-auth/react";
import {
  type FactureInfo,
  MOIS_NOMS_COURT,
  MOIS_NOMS_LONG,
  TVA_RATE,
  computeCalc,
  formatDateCourte,
  formatEur,
  formatPct,
  libelleMois,
} from "@/lib/finance";
import { cleDeclaration } from "@/lib/finance";

export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export interface PaiementDetecte {
  montant: number;
  date: string | null;
  sujet: string;
}

export function ConnexionGmail() {
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 border-y border-line py-6">
      <div>
        <div className="text-[15px] font-semibold">Importer tes factures Shine</div>
        <div className="mt-1 text-[13px] text-muted">
          Connecte ton compte Google pour lire les factures envoyées par facture@shine.fr.
        </div>
      </div>
      <button
        type="button"
        onClick={() => signIn("google")}
        className="min-h-10 rounded-lg bg-txt px-5 text-sm font-semibold text-ink transition-opacity hover:opacity-90"
      >
        Connecter Gmail
      </button>
    </section>
  );
}

const PERIODES = [
  { label: "12 mois", value: "365d" },
  { label: "18 mois", value: "548d" },
  { label: "2 ans", value: "730d" },
];

/** Case à trois états : cochée, vide ou partielle (URSSAF faite mais pas la TVA…) */
function CaseMixte({ checked, partiel, onChange, label }: { checked: boolean; partiel: boolean; onChange: () => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partiel;
  }, [partiel]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={onChange}
      className="h-4 w-4 shrink-0 cursor-pointer accent-[#4ade80]"
    />
  );
}

/** Ce qui est dû sur les mois cochés, et le net à se virer */
function DetailSelection({ selection, tauxIR, onVider }: { selection: FactureInfo[]; tauxIR: number; onVider: () => void }) {
  const c = computeCalc(selection.reduce((s, f) => s + (f.montantTTC ?? 0), 0), tauxIR);
  const titre = selection.length === 1 ? `Facture ${libelleMois(selection[0].facture).toLowerCase()}` : `${selection.length} factures sélectionnées`;
  const lignes = [
    { label: "TVA à reverser", sub: "20 % du HT", montant: c.tva },
    { label: "URSSAF", sub: "25,6 % du HT", montant: c.urssaf },
    { label: "Formation professionnelle", sub: "0,2 % du HT", montant: c.cfp },
    { label: "Impôt sur le revenu", sub: `${formatPct(tauxIR)} du HT`, montant: c.ir },
  ];
  return (
    <div aria-live="polite" className="grid grid-cols-1 gap-8 border-t border-line pt-6 sm:grid-cols-[1fr_auto]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <div className="text-[13px] font-semibold">{titre}</div>
            <div className="mt-0.5 text-xs text-muted">{formatEur(c.caTTC)} TTC · {formatEur(c.caHT)} HT</div>
          </div>
          <button type="button" onClick={onVider} className="text-xs text-faint hover:text-muted">Tout décocher</button>
        </div>
        <ul className="m-0 flex list-none flex-col p-0 text-[13px]">
          {lignes.map((l) => (
            <li key={l.label} className="flex items-baseline justify-between gap-3 border-t border-line py-2">
              <span className="text-muted">{l.label} <span className="text-faint">· {l.sub}</span></span>
              <span className="text-ambre">−{formatEur(l.montant)}</span>
            </li>
          ))}
          <li className="flex items-baseline justify-between gap-3 border-t border-line py-2">
            <span className="text-muted">À laisser sur Shine</span>
            <span className="font-semibold text-ambre">{formatEur(c.tva + c.urssaf + c.cfp + c.ir)}</span>
          </li>
        </ul>
      </div>
      <div className="flex flex-col justify-center gap-1 sm:min-w-[200px] sm:text-right">
        <div className="text-[13px] text-muted">Net à te virer</div>
        <div className="text-[34px] font-bold leading-none tracking-[-0.03em] text-ok">{formatEur(c.net)}</div>
        <div className="text-xs text-faint">{formatPct(c.caHT > 0 ? c.net / c.caHT : 0)} du HT</div>
      </div>
    </div>
  );
}

export default function Registre({
  infos, limite, tauxIR, basculer, onPaiement, loading, error, email, pdfEnCours,
  periode, onPeriode, onRafraichir, onVoirTout, detections, onExport,
}: {
  infos: FactureInfo[];
  limite?: number;
  tauxIR: number;
  basculer: (cle: string, valeur?: boolean) => void;
  onPaiement: (f: FactureInfo, date: string | false) => void;
  loading: boolean;
  error: string | null;
  email?: string | null;
  pdfEnCours: string | null;
  periode?: string;
  onPeriode?: (p: string) => void;
  onRafraichir?: () => void;
  onVoirTout?: () => void;
  detections?: Record<string, PaiementDetecte>;
  onExport?: () => void;
}) {
  const complet = !limite;
  const lignes = limite ? infos.slice(0, limite) : infos;
  const [selectionIds, setSelectionIds] = useState<Set<string>>(new Set());
  const selection = useMemo(() => infos.filter((f) => selectionIds.has(f.id) && f.montantTTC !== null), [infos, selectionIds]);
  const basculerSelection = (id: string) =>
    setSelectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const cellule = "border-t border-line py-[13px] pr-4 align-middle";

  return (
    <section aria-labelledby="titre-factures" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="titre-factures" className="m-0 text-[15px] font-semibold">Factures</h2>
          {complet && <div className="mt-1 text-xs text-faint">Importées depuis facture@shine.fr{email ? ` · ${email}` : ""}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[13px]">
          {onPeriode && periode && (
            <div role="group" aria-label="Période de recherche" className="flex gap-3">
              {PERIODES.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={periode === p.value}
                  onClick={() => onPeriode(p.value)}
                  className={periode === p.value ? "font-semibold text-txt" : "text-muted hover:text-txt"}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          {onRafraichir && (
            <button type="button" onClick={onRafraichir} disabled={loading} className="text-muted hover:text-txt disabled:opacity-40">
              {loading ? "Chargement…" : "Actualiser"}
            </button>
          )}
          {onExport && (
            <button type="button" onClick={onExport} className="text-muted hover:text-txt">
              Livre des recettes (.csv)
            </button>
          )}
          {complet && (
            <button type="button" onClick={() => signOut()} className="text-faint hover:text-muted">
              Déconnecter
            </button>
          )}
          {onVoirTout && infos.length > lignes.length && (
            <button type="button" onClick={onVoirTout} className="text-muted hover:text-txt">
              Tout voir →
            </button>
          )}
        </div>
      </div>

      {error && <div className="text-xs text-ambre">{error}</div>}

      {lignes.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-xs text-faint">
                {complet && <th scope="col" className="w-8 py-2.5 font-medium"><span className="sr-only">Sélection</span></th>}
                <th scope="col" className="py-2.5 pr-4 font-medium">Facture</th>
                <th scope="col" className="py-2.5 pr-8 text-right font-medium">HT</th>
                <th scope="col" className="py-2.5 pr-4 font-medium">Payée</th>
                <th scope="col" className="py-2.5 pr-4 font-medium">Déclarée</th>
                <th scope="col" className="py-2.5 font-medium">Impôt mis de côté</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((f) => {
                const nom = `${MOIS_NOMS_LONG[f.facture.mois]}${f.facture.annee !== new Date().getFullYear() ? ` ${f.facture.annee}` : ""}`;
                const libelle = `Facture ${libelleMois(f.facture).toLowerCase()}`;
                const ttc = f.montantTTC;
                const ir = ttc ? computeCalc(ttc, tauxIR).ir : 0;
                const declaree = f.urssafFaite && f.tvaFaite;
                const moisDecl = `${MOIS_NOMS_COURT[f.declaration.mois].toLowerCase()}.`;
                const detecte = !f.paye && ttc ? detections?.[ttc.toFixed(2)] : undefined;
                return (
                  <tr key={f.id} className={selectionIds.has(f.id) ? "bg-white/[0.03]" : ""}>
                    {complet && (
                      <td className={cellule}>
                        <input
                          type="checkbox"
                          aria-label={`Détail de la ${libelle.toLowerCase()}`}
                          checked={selectionIds.has(f.id)}
                          disabled={ttc === null}
                          onChange={() => basculerSelection(f.id)}
                          className="h-4 w-4 cursor-pointer accent-[#edeef2] disabled:opacity-30"
                        />
                      </td>
                    )}
                    <td className={`${cellule} font-medium`}>
                      {nom}
                      {ttc !== null && <span className="ml-2 text-xs font-normal text-faint">{formatEur(ttc)} TTC</span>}
                    </td>
                    <td className={`${cellule} pr-8 text-right`}>
                      {pdfEnCours === f.id ? <span className="text-faint">lecture…</span> : ttc !== null ? formatEur(ttc / (1 + TVA_RATE)) : "—"}
                    </td>
                    <td className={cellule}>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={`${libelle} payée`}
                          checked={f.paye}
                          onChange={(e) => onPaiement(f, e.target.checked ? isoDate(new Date()) : false)}
                          className="h-4 w-4 shrink-0 cursor-pointer accent-[#4ade80]"
                        />
                        {f.paye ? (
                          <input
                            type="date"
                            aria-label={`Date de paiement de la ${libelle.toLowerCase()}`}
                            value={f.datePaiement ? isoDate(f.datePaiement) : ""}
                            onChange={(e) => e.target.value && onPaiement(f, e.target.value)}
                            className="w-[8.5rem] rounded border border-transparent bg-transparent px-1 py-0.5 text-[13px] text-ok outline-none [color-scheme:dark] hover:border-line-strong focus:border-muted"
                          />
                        ) : detecte ? (
                          <button
                            type="button"
                            onClick={() => onPaiement(f, detecte.date ?? isoDate(new Date()))}
                            title={detecte.sujet}
                            className="rounded border border-ok/40 px-2 py-0.5 text-xs text-ok hover:bg-ok/10"
                          >
                            Virement vu{detecte.date ? ` le ${formatDateCourte(new Date(`${detecte.date}T12:00:00`))}` : ""} · confirmer
                          </button>
                        ) : (
                          <span className={f.statut === "retard" ? "text-ambre" : "text-faint"}>
                            {f.statut === "retard" ? "en retard · " : "attendue le "}
                            {formatDateCourte(f.reglementPrevu)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={cellule}>
                      {f.paye ? (
                        <label className="flex cursor-pointer items-center gap-2">
                          <CaseMixte
                            checked={declaree}
                            partiel={f.urssafFaite !== f.tvaFaite}
                            label={`${libelle} déclarée à l'URSSAF et en TVA`}
                            onChange={() => {
                              basculer(cleDeclaration(f.facture, "urssaf"), !declaree);
                              basculer(cleDeclaration(f.facture, "tva"), !declaree);
                            }}
                          />
                          <span className={declaree ? "text-ok" : f.statut === "a-declarer" || f.statut === "a-verifier" ? "text-ambre" : "text-muted"}>
                            {declaree ? moisDecl : f.urssafFaite !== f.tvaFaite ? `${f.urssafFaite ? "TVA" : "URSSAF"} à faire` : `en ${moisDecl}`}
                          </span>
                        </label>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                    <td className={`${cellule} pr-0`}>
                      {f.paye && ttc ? (
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Impôt de la ${libelle.toLowerCase()} mis de côté`}
                            checked={f.provisionFaite}
                            onChange={() => basculer(cleDeclaration(f.facture, "ir"))}
                            className="h-4 w-4 shrink-0 cursor-pointer accent-[#4ade80]"
                          />
                          <span className={f.provisionFaite ? "text-ok" : "text-ambre"}>
                            {f.provisionFaite ? "" : "à virer · "}
                            {formatEur(ir)}
                          </span>
                        </label>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="border-t border-line py-8 text-center text-[13px] text-faint">
          {loading ? "Lecture des factures Shine…" : "Aucune facture Shine trouvée sur cette période"}
        </div>
      )}

      {complet && lignes.length > 0 &&
        (selection.length > 0 ? (
          <DetailSelection selection={selection} tauxIR={tauxIR} onVider={() => setSelectionIds(new Set())} />
        ) : (
          <div className="text-xs text-faint">
            Coche une ou plusieurs factures (première colonne) pour voir la TVA, l&apos;URSSAF, l&apos;impôt et le net à te virer.
          </div>
        ))}
    </section>
  );
}
