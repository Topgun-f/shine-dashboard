"use client";

import type { ReactNode } from "react";
import type { Agregats } from "@/lib/agregats";
import {
  type FactureInfo,
  MOIS_NOMS_COURT,
  MOIS_NOMS_LONG,
  TVA_RATE,
  cleDeclaration,
  computeCalc,
  echeanceMois,
  formatDateCourte,
  formatEur,
} from "@/lib/finance";
import { cotisations } from "@/lib/calendrier";
import { type PaiementDetecte, isoDate } from "./Registre";

function Chiffre({ label, valeur, unite, couleur = "", children }: { label: string; valeur: string; unite?: string; couleur?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`text-[40px] font-bold leading-none tracking-[-0.03em] ${couleur}`}>
        {valeur}
        {unite && <span className="ml-1.5 text-[15px] font-medium tracking-normal text-muted">{unite}</span>}
      </div>
      {children}
    </div>
  );
}

interface Tache {
  id: string;
  label: string;
  montant: string;
  quand: string;
  fait: boolean;
  urgent?: boolean;
  onToggle: () => void;
}

const nomMois = (m: number) => MOIS_NOMS_LONG[m].toLowerCase();
const de = (m: number) => (/^[aeiou]/i.test(MOIS_NOMS_LONG[m]) ? `d'${nomMois(m)}` : `de ${nomMois(m)}`);

function CeMois({ ag, tauxIR, faits, basculer, onPaiement, detections }: {
  ag: Agregats;
  tauxIR: number;
  faits: Set<string>;
  basculer: (cle: string, valeur?: boolean) => void;
  onPaiement: (f: FactureInfo, date: string | false) => void;
  detections: Record<string, PaiementDetecte>;
}) {
  const m = ag.moisADeclarer;
  const fs = ag.aDeclarer;
  const ttc = fs.reduce((s, f) => s + (f.montantTTC ?? 0), 0);
  const ht = ttc / (1 + TVA_RATE);
  const zero = `${m.annee}-${String(m.mois + 1).padStart(2, "0")}`;
  const cles = (type: "urssaf" | "tva") => (fs.length ? fs.map((f) => cleDeclaration(f.facture, type)) : [`${type}-zero-${zero}`]);
  const groupe = (cs: string[]) => {
    const fait = cs.every((c) => faits.has(c));
    return { fait, onToggle: () => cs.forEach((c) => basculer(c, !fait)) };
  };

  const taches: Tache[] = [
    {
      id: "urssaf",
      label: fs.length ? `Déclarer à l'URSSAF le CA encaissé en ${nomMois(m.mois)} (${formatEur(ht)} HT)` : `Déclarer 0 € à l'URSSAF (rien encaissé en ${nomMois(m.mois)})`,
      montant: formatEur(cotisations(ht)),
      quand: `avant le ${formatDateCourte(echeanceMois(ag.maintenant))}`,
      ...groupe(cles("urssaf")),
    },
    {
      id: "tva",
      label: fs.length ? `Déclarer la TVA encaissée en ${nomMois(m.mois)}` : `Déclaration de TVA néant pour ${nomMois(m.mois)}`,
      montant: formatEur(ttc - ht),
      quand: "selon ton SIE",
      ...groupe(cles("tva")),
    },
  ];

  // Impôt à mettre de côté : toutes les factures payées pas encore provisionnées,
  // plus celles du mois déclaré (pour voir ce qui est fait)
  const aProvisionner = ag.encaisseesAnnee
    .filter((f) => !f.provisionFaite || fs.includes(f))
    .sort((a, b) => a.facture.annee * 12 + a.facture.mois - (b.facture.annee * 12 + b.facture.mois));
  for (const f of aProvisionner) {
    const cle = cleDeclaration(f.facture, "ir");
    taches.push({
      id: cle,
      label: `Mettre de côté l'impôt de la facture ${de(f.facture.mois)}`,
      montant: formatEur(computeCalc(f.montantTTC ?? 0, tauxIR).ir),
      quand: f.provisionFaite ? "fait" : "poche Impôts",
      fait: f.provisionFaite,
      onToggle: () => basculer(cle),
    });
  }

  // Paiements attendus d'ici la fin du mois prochain (ou en retard)
  const limite = new Date(ag.maintenant.annee, ag.maintenant.mois + 2, 0);
  const attendues = [ag.prochain, ...ag.enRetard]
    .filter((f, i, arr): f is FactureInfo => !!f && arr.indexOf(f) === i)
    .filter((f) => f.statut === "retard" || f.reglementPrevu <= limite);
  for (const f of attendues) {
    const detecte = f.montantTTC ? detections[f.montantTTC.toFixed(2)] : undefined;
    taches.push({
      id: `paiement-${f.id}`,
      label: detecte
        ? `Virement détecté pour la facture ${de(f.facture.mois)} : coche pour confirmer`
        : f.statut === "retard"
          ? `Relancer le client : facture ${de(f.facture.mois)} non payée`
          : `Paiement attendu : facture ${de(f.facture.mois)}`,
      montant: `${formatEur(f.montantTTC ?? 0)} TTC`,
      quand: detecte?.date ? `reçu le ${formatDateCourte(new Date(`${detecte.date}T12:00:00`))}` : formatDateCourte(f.reglementPrevu),
      fait: false,
      urgent: f.statut === "retard" || !!detecte,
      onToggle: () => onPaiement(f, detecte?.date ?? isoDate(new Date())),
    });
  }

  return (
    <section aria-labelledby="t-mois" className="flex flex-col">
      <h2 id="t-mois" className="m-0 mb-3 text-[15px] font-semibold">Ce mois-ci</h2>
      {taches.map((t) => (
        <label key={t.id} className="flex cursor-pointer items-center gap-4 border-t border-line py-3.5">
          <input
            type="checkbox"
            checked={t.fait}
            onChange={t.onToggle}
            className="m-0 h-[18px] w-[18px] shrink-0 cursor-pointer accent-[#4ade80]"
          />
          <span className={`min-w-0 flex-1 ${t.fait ? "text-faint line-through" : t.urgent ? "text-ambre" : ""}`}>{t.label}</span>
          <span className={`whitespace-nowrap font-semibold ${t.fait ? "text-faint" : t.urgent ? "text-ambre" : ""}`}>{t.montant}</span>
          <span className="hidden w-[120px] text-right text-xs text-muted sm:block">{t.quand}</span>
        </label>
      ))}
    </section>
  );
}

function pas(max: number) {
  const brut = max / 4;
  const p = 10 ** Math.floor(Math.log10(brut));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= brut) ?? brut;
}
const kEur = (v: number) => (v === 0 ? "0" : `${Math.round(v / 1000)} k€`);

function CourbeCumul({ ag, annee, plafond }: { ag: Agregats; annee: number; plafond: number }) {
  const reel = ag.mensuel.map((v) => v / (1 + TVA_RATE));
  const prevu = ag.prevu.map((v) => v / (1 + TVA_RATE));
  // Dernier mois encaissé (la courbe pleine s'arrête là, l'attendu continue en pointillé)
  const moisMax = annee === ag.maintenant.annee ? ag.maintenant.mois : annee < ag.maintenant.annee ? 11 : -1;
  const dernierReel = reel.findLastIndex((v, i) => v > 0 && i <= moisMax);
  const premier = Math.max(0, reel.findIndex((v, i) => v > 0 || prevu[i] > 0));

  const cumul: number[] = [];
  const cumulTotal: number[] = [];
  for (let i = 0, a = 0, b = 0; i < 12; i++) {
    a += reel[i];
    b += reel[i] + prevu[i];
    cumul.push(a);
    cumulTotal.push(b);
  }
  const fin = cumulTotal[11];
  const p = pas(Math.max(fin, plafond) * 1.08);
  const max = p * 4;
  const y = (v: number) => 100 - (v / max) * 100;
  const x = (i: number) => ((i + 0.5) / 12) * 100;

  const ptsReel = dernierReel >= premier ? reel.slice(premier, dernierReel + 1).map((_, k) => `${x(premier + k)},${y(cumul[premier + k])}`) : [];
  const ptsPrevu = fin > cumul[Math.max(dernierReel, 0)] && dernierReel >= 0
    ? [`${x(dernierReel)},${y(cumul[dernierReel])}`, ...cumulTotal.slice(dernierReel + 1).map((v, k) => `${x(dernierReel + 1 + k)},${y(v)}`)]
    : [];
  const maxMois = Math.max(1, ...reel.map((v, i) => v + prevu[i]));
  const iDepasse = cumulTotal.findIndex((v) => v > plafond);
  const aria = `CA HT cumulé ${annee} : ${formatEur(cumul[Math.max(dernierReel, 0)])} encaissés${
    fin > cumul[Math.max(dernierReel, 0)] ? `, ${formatEur(fin)} avec les factures attendues` : ""
  } ; plafond micro ${formatEur(plafond)}${iDepasse >= 0 ? ` dépassé en ${nomMois(iDepasse)}` : " non atteint"}.`;

  return (
    <section aria-labelledby="t-courbe" className="flex flex-col gap-[18px]">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="t-courbe" className="m-0 text-[15px] font-semibold">CA cumulé {annee} (HT)</h2>
        <div className="flex flex-wrap gap-[18px] text-xs text-muted">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-3.5 bg-txt" />Encaissé</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 border-t-2 border-dashed border-muted" />Attendu</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-3.5 bg-ambre" />Plafond micro</span>
        </div>
      </div>
      <div className="flex gap-3">
        <div aria-hidden="true" className="flex h-[240px] w-[46px] shrink-0 flex-col justify-between text-right text-[11px] text-faint">
          {[4, 3, 2, 1, 0].map((k) => <span key={k} className="leading-none">{kEur(k * p)}</span>)}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div role="img" aria-label={aria} className="relative h-[240px] border-b border-line-strong">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              {[0, 1, 2, 3].map((k) => <div key={k} className="border-t border-line-soft" />)}
              <div />
            </div>
            <div aria-hidden="true" className="absolute inset-x-0 border-t-[1.5px] border-ambre" style={{ bottom: `${(plafond / max) * 100}%` }} />
            <div className="absolute left-1 text-[11px] text-ambre" style={{ bottom: `calc(${(plafond / max) * 100}% + 4px)` }}>
              plafond {formatEur(plafond)}
            </div>
            <div aria-hidden="true" className="absolute inset-0 grid grid-cols-12 items-end gap-[6px] px-1 sm:gap-[14px]">
              {reel.map((v, i) => (
                <div
                  key={i}
                  title={`${MOIS_NOMS_LONG[i]} : ${formatEur(v)} HT encaissés${prevu[i] ? ` · ${formatEur(prevu[i])} attendus` : ""} · cumul ${formatEur(cumulTotal[i])}`}
                  className="flex h-full flex-col justify-end"
                >
                  {prevu[i] > 0 && <div className="rounded-t-[3px] border border-dashed border-line-strong" style={{ height: `${(prevu[i] / maxMois) * 30}%` }} />}
                  {v > 0 && <div className={`bg-[#2f333d] ${prevu[i] > 0 ? "" : "rounded-t-[3px]"}`} style={{ height: `${(v / maxMois) * 30}%` }} />}
                </div>
              ))}
            </div>
            <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
              {ptsPrevu.length > 1 && (
                <polyline points={ptsPrevu.join(" ")} fill="none" stroke="#9aa0ac" strokeWidth={2} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
              )}
              {ptsReel.length > 0 && (
                <polyline points={ptsReel.join(" ")} fill="none" stroke="#edeef2" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {dernierReel >= 0 && cumul[dernierReel] > 0 && (
              <div
                className="absolute text-right text-xs"
                style={{ right: `${Math.max(2, 100 - x(dernierReel) + 2)}%`, bottom: `calc(${Math.min(88, (cumul[dernierReel] / max) * 100)}% + 8px)` }}
              >
                <div className="font-semibold">{formatEur(cumul[dernierReel])}</div>
                <div className="text-muted">fin {nomMois(dernierReel)}</div>
              </div>
            )}
          </div>
          <div aria-hidden="true" className="grid grid-cols-12 gap-[6px] px-1 text-center text-[11px] text-faint sm:gap-[14px]">
            {MOIS_NOMS_COURT.map((n) => <span key={n}><span className="sm:hidden">{n[0]}</span><span className="hidden sm:inline">{n}</span></span>)}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Accueil({
  ag, annee, tauxIR, plafond, faits, basculer, onPaiement, detections, registre,
}: {
  ag: Agregats;
  annee: number;
  tauxIR: number;
  plafond: { plafond: number; prorata: boolean };
  faits: Set<string>;
  basculer: (cle: string, valeur?: boolean) => void;
  onPaiement: (f: FactureInfo, date: string | false) => void;
  detections: Record<string, PaiementDetecte>;
  registre: ReactNode;
}) {
  const c = computeCalc(ag.caADate, tauxIR);
  const echelle = Math.max(c.caHT, plafond.plafond, 1);
  const ecart = c.caHT - plafond.plafond;
  const reste = Math.max(0, ag.irAnnee - ag.irVire);
  const libellePlafond = `plafond micro${plafond.prorata ? " au prorata" : ""} (${formatEur(plafond.plafond)})`;

  return (
    <div className="flex flex-col gap-12">
      <section aria-label="L'essentiel" className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-10">
        <Chiffre label={`Encaissé en ${annee}`} valeur={formatEur(c.caHT)} unite="HT">
          <div aria-hidden="true" className="relative mt-1.5 h-1 rounded-sm bg-[#22252d]">
            <div className="absolute inset-y-0 left-0 rounded-sm bg-txt" style={{ width: `${(c.caHT / echelle) * 100}%` }} />
            <div className="absolute -inset-y-[5px] w-0.5 bg-ambre" style={{ left: `${(plafond.plafond / echelle) * 100}%` }} />
          </div>
          <div className={`text-[13px] ${ecart > 0 ? "text-ambre" : "text-muted"}`}>
            {ecart > 0 ? `${formatEur(ecart)} au-dessus du ${libellePlafond}` : `${formatEur(-ecart)} de marge sous le ${libellePlafond}`}
          </div>
        </Chiffre>
        <Chiffre label="À toi, après tout" valeur={formatEur(c.net)} couleur="text-ok">
          <div className="mt-2.5 text-[13px] text-muted">
            après URSSAF {formatEur(c.urssaf + c.cfp)} et impôt {formatEur(c.ir)}
          </div>
        </Chiffre>
        <Chiffre label="Encore à mettre de côté" valeur={formatEur(reste)} couleur={reste > 0 ? "text-ambre" : "text-ok"}>
          <div className="mt-2.5 text-[13px] text-muted">
            impôt {annee} · {formatEur(ag.irVire)} déjà sur ta poche Impôts
          </div>
        </Chiffre>
      </section>

      {annee === ag.maintenant.annee && (
        <CeMois ag={ag} tauxIR={tauxIR} faits={faits} basculer={basculer} onPaiement={onPaiement} detections={detections} />
      )}

      <CourbeCumul ag={ag} annee={annee} plafond={plafond.plafond} />

      {registre}
    </div>
  );
}
