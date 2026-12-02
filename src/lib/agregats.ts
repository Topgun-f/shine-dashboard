import {
  CFP_RATE,
  type FactureInfo,
  type Mois,
  TVA_RATE,
  URSSAF_RATE,
  computeCalc,
  decaler,
  idxMois,
  moisCourant,
} from "./finance";

const memeMois = (a: Mois, b: Mois) => a.mois === b.mois && a.annee === b.annee;
const somme = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/**
 * Agrégats de l'année affichée. Seules les factures payées comptent comme
 * encaissées (au mois réel du paiement) ; les autres sont « attendues ».
 */
export function agreger(infos: FactureInfo[], annee: number, tauxIR: number, ref: Date = new Date()) {
  const maintenant = moisCourant(ref);
  const iNow = idxMois(maintenant);

  const mensuel: number[] = Array(12).fill(0);
  const prevu: number[] = Array(12).fill(0);
  const factureParMois: (FactureInfo | null)[] = Array(12).fill(null);
  for (const f of infos) {
    if (!f.montantTTC) continue;
    if (f.paye) {
      if (f.encaissement.annee !== annee) continue;
      mensuel[f.encaissement.mois] += f.montantTTC;
      factureParMois[f.encaissement.mois] = f;
    } else {
      // Une facture en retard est attendue dès ce mois-ci
      const attendu = idxMois(f.encaissementPrevu) < iNow ? maintenant : f.encaissementPrevu;
      if (attendu.annee !== annee) continue;
      prevu[attendu.mois] += f.montantTTC;
      factureParMois[attendu.mois] ??= f;
    }
  }

  const caADate = somme(mensuel);
  const caPrevu = somme(prevu);
  const moisAvecCA = mensuel.filter((v) => v > 0);
  const moyenne = moisAvecCA.length ? caADate / moisAvecCA.length : 0;
  const encaisseCeMois = annee === maintenant.annee ? mensuel[maintenant.mois] : 0;
  const nonPayees = infos
    .filter((f) => f.montantTTC && !f.paye)
    .sort((a, b) => a.reglementPrevu.getTime() - b.reglementPrevu.getTime());
  const prochain = nonPayees[0] ?? null;
  const enRetard = nonPayees.filter((f) => f.statut === "retard");

  // À déclarer ce mois-ci : ce qui a été payé le mois dernier
  const moisADeclarer = decaler(maintenant, -1);
  const aDeclarer = infos.filter((f) => f.paye && f.montantTTC && memeMois(f.encaissement, moisADeclarer));

  // Encaissé mais pas encore reversé (déclaration ce mois-ci ou le mois prochain)
  const dues = infos.filter((f) => f.paye && f.montantTTC && idxMois(f.declaration) >= iNow);
  const tvaDue = somme(dues.filter((f) => !f.tvaFaite).map((f) => (f.montantTTC ?? 0) * (TVA_RATE / (1 + TVA_RATE))));
  const urssafDue = somme(dues.filter((f) => !f.urssafFaite).map((f) => ((f.montantTTC ?? 0) / (1 + TVA_RATE)) * (URSSAF_RATE + CFP_RATE)));

  const encaisseesAnnee = infos.filter((f) => f.paye && f.montantTTC && f.encaissement.annee === annee);
  const irAnnee = somme(encaisseesAnnee.map((f) => computeCalc(f.montantTTC ?? 0, tauxIR).ir));
  const irVire = somme(encaisseesAnnee.filter((f) => f.provisionFaite).map((f) => computeCalc(f.montantTTC ?? 0, tauxIR).ir));

  return {
    maintenant,
    mensuel,
    prevu,
    factureParMois,
    caADate,
    caPrevu,
    moyenne,
    encaisseCeMois,
    prochain,
    enRetard,
    moisADeclarer,
    aDeclarer,
    tvaDue,
    urssafDue,
    irAnnee,
    irVire,
    encaisseesAnnee,
  };
}

export type Agregats = ReturnType<typeof agreger>;
