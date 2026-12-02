"use client";

import { IconeCheck } from "@/components/ui";
import type { Agregats } from "@/lib/agregats";
import {
  CFP_RATE,
  type FactureInfo,
  MOIS_NOMS_LONG,
  TVA_RATE,
  URSSAF_RATE,
  cleDeclaration,
  computeCalc,
  echeanceMois,
  formatDateCourte,
  formatEur,
  formatPct,
  joursAvant,
  libelleMois,
} from "@/lib/finance";

interface Tache {
  id: string;
  /** Cases à cocher ensemble (une par facture concernée) */
  cles: string[];
  tag: string;
  tagCls: string;
  badge: string;
  badgeCls: string;
  titre: string;
  montant: string;
  sub: string;
  /** Action spécifique à la place de « Fait » (ex. marquer une facture payée) */
  action?: { label: string; onClick: () => void };
}

const nomsFactures = (fs: FactureInfo[]) =>
  fs.map((f) => MOIS_NOMS_LONG[f.facture.mois].toLowerCase()).join(", ");

export default function AFaire({
  ag, tauxIR, faits, basculer, onVoirEcheances, onMarquerPayee,
}: {
  ag: Agregats;
  tauxIR: number;
  faits: Set<string>;
  basculer: (cle: string, valeur?: boolean) => void;
  onVoirEcheances: () => void;
  onMarquerPayee: (f: FactureInfo) => void;
}) {
  const now = ag.maintenant;
  const moisEnc = ag.moisADeclarer;
  const nomMoisEnc = MOIS_NOMS_LONG[moisEnc.mois].toLowerCase();
  const fs = ag.aDeclarer;
  const ttc = fs.reduce((t, f) => t + (f.montantTTC ?? 0), 0);
  const ht = ttc / (1 + TVA_RATE);
  const echeance = echeanceMois(now);
  const j = joursAvant(echeance);
  const zero = `${moisEnc.annee}-${String(moisEnc.mois + 1).padStart(2, "0")}`;
  const cles = (type: "urssaf" | "tva" | "ir") =>
    fs.length > 0 ? fs.map((f) => cleDeclaration(f.facture, type)) : [`${type}-zero-${zero}`];
  const factures = fs.length > 1 ? `factures de ${nomsFactures(fs)}` : fs.length === 1 ? `facture de ${nomsFactures(fs)}` : "";
  const ir = computeCalc(ttc, tauxIR).ir;

  const taches: Tache[] = [
    {
      id: "urssaf",
      cles: cles("urssaf"),
      tag: "URSSAF",
      tagCls: "text-urssaf",
      badge: `${j >= 0 ? `J-${j}` : `J+${-j}`} · ${formatDateCourte(echeance)}`,
      badgeCls: j <= 5 ? "bg-[#3a1e1c] text-[#ffb4aa]" : "bg-[#2a2140] text-[#d9c2ff]",
      titre: `Déclarer le CA encaissé en ${nomMoisEnc}`,
      montant: `${formatEur(ht)} HT`,
      sub: fs.length > 0
        ? `Cotisations + CFP : ${formatEur(ht * (URSSAF_RATE + CFP_RATE))} · ${factures}`
        : `Aucun paiement reçu en ${nomMoisEnc} : déclaration à 0 €`,
    },
    {
      id: "tva",
      cles: cles("tva"),
      tag: "TVA · CA3",
      tagCls: "text-tva",
      badge: MOIS_NOMS_LONG[now.mois],
      badgeCls: "bg-[#3a1e1c] text-[#ffb4aa]",
      titre: `TVA collectée sur les encaissements de ${nomMoisEnc}`,
      montant: formatEur(ttc * (TVA_RATE / (1 + TVA_RATE))),
      sub: fs.length > 0 ? "Date limite selon ton SIE" : "Déclaration « néant » si rien n'a été encaissé",
    },
  ];
  if (fs.length > 0) {
    taches.push({
      id: "ir",
      cles: cles("ir"),
      tag: "Impôt · provision",
      tagCls: "text-ir",
      badge: "Ce mois-ci",
      badgeCls: "bg-[#3a2e14] text-[#ffd98a]",
      titre: "Virer la provision d'impôt vers ta poche Impôts",
      montant: formatEur(ir),
      sub: `${factures.charAt(0).toUpperCase()}${factures.slice(1)} · taux ${formatPct(tauxIR)}`,
    });
  }
  for (const f of ag.enRetard) {
    taches.push({
      id: `retard-${f.id}`,
      cles: [],
      tag: "Paiement en retard",
      tagCls: "text-tva",
      badge: `prévu le ${formatDateCourte(f.reglementPrevu)}`,
      badgeCls: "bg-[#3a1e1c] text-[#ffb4aa]",
      titre: `Relancer le client : facture de ${libelleMois(f.facture).toLowerCase()}`,
      montant: formatEur(f.montantTTC ?? 0),
      sub: "Coche-la payée dès que le virement arrive",
      action: { label: "Payée", onClick: () => onMarquerPayee(f) },
    });
  }

  return (
    <section aria-labelledby="titre-afaire" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="titre-afaire" className="m-0 font-display text-[15px] font-semibold">
          À faire en {MOIS_NOMS_LONG[now.mois].toLowerCase()}
        </h2>
        <button type="button" onClick={onVoirEcheances} className="text-xs text-muted hover:text-txt">
          Tout le calendrier →
        </button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3">
        {taches.map((t) => {
          const fait = t.cles.length > 0 && t.cles.every((c) => faits.has(c));
          return (
            <article
              key={t.id}
              className={`flex flex-col gap-2.5 rounded-[14px] border px-[18px] py-4 transition-colors ${
                fait ? "border-[#1d3a2a] bg-[#0f1612]" : "border-line bg-panel"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold uppercase tracking-[0.04em] ${t.tagCls}`}>{t.tag}</span>
                <span className={`rounded-full px-2 py-[3px] text-[11px] font-semibold ${fait ? "bg-[#13291e] text-[#8be6b5]" : t.badgeCls}`}>
                  {fait ? "Fait" : t.badge}
                </span>
              </div>
              <div className={`text-[13px] text-muted ${fait ? "line-through" : ""}`}>{t.titre}</div>
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className={`font-display text-2xl font-bold tracking-[-0.02em] ${fait ? "text-faint" : ""}`}>{t.montant}</div>
                  <div className="mt-0.5 text-xs text-faint">{t.sub}</div>
                </div>
                <button
                  type="button"
                  aria-pressed={t.action ? undefined : fait}
                  onClick={() => (t.action ? t.action.onClick() : t.cles.forEach((c) => basculer(c, !fait)))}
                  className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-[9px] border px-3 text-xs font-medium transition-colors ${
                    fait ? "border-[#1d3a2a] bg-[#13291e] text-net" : "border-line-strong bg-panel-2 text-txt hover:bg-chip"
                  }`}
                >
                  <IconeCheck />
                  {t.action ? t.action.label : fait ? "Annuler" : "Fait"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
