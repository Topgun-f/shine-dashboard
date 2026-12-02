import { describe, expect, it } from "vitest";
import { agreger } from "./agregats";
import { calendrierImpot, echeancesICS, livreDesRecettesCSV } from "./calendrier";
import { comparerStatuts, PARAMS_COMPARATIF_DEFAUT } from "./comparatif";
import { type Facture, analyserFactures, computeCalc, plafondMicro } from "./finance";
import { PARAMETRES_IR_2026, PARAMETRES_IR_2027, parametresPourRevenus, simulerIR, type FoyerFiscal } from "./impot";
import { REGLAGES_IR_DEFAUT, simulerDepuisDashboard } from "./reglagesIR";

// Cas réel : 88 898 € HT encaissés en 2026, marié, 1 enfant, conjointe 20 000 € de salaires
const FOYER: FoyerFiscal = {
  situation: "couple",
  enfants: 1,
  parentIsole: false,
  regimeBnc: "micro",
  montantBnc: 88898,
  salaires1: 0,
  salaires2: 20000,
  autresRevenus: 0,
  chargesDeductibles: 0,
};

describe("impôt sur le revenu", () => {
  it("choisit le barème selon l'année des revenus", () => {
    expect(parametresPourRevenus(2025)).toBe(PARAMETRES_IR_2026);
    expect(parametresPourRevenus(2026)).toBe(PARAMETRES_IR_2027);
  });

  it("barème 2026 (revenus 2025) : plafonnement du quotient familial", () => {
    const r = simulerIR(FOYER, PARAMETRES_IR_2026);
    expect(r.parts).toBe(2.5);
    expect(r.revenuImposable).toBeCloseTo(76673, -1);
    expect(r.impotAvantPlafond).toBeCloseTo(5762, -1);
    expect(r.impotNet).toBeCloseTo(7403, -1);
  });

  it("barème 2027 (revenus 2026, +2,1 %) : 7 075 €", () => {
    const r = simulerIR(FOYER, PARAMETRES_IR_2027);
    expect(r.impotAvantPlafond).toBeCloseTo(5400, -1);
    expect(r.plafonnementQF).toBeCloseTo(1675, -1);
    expect(r.decote).toBe(0);
    expect(r.impotNet).toBeCloseTo(7075, -1);
  });

  it("taux du dashboard = impôt de l'activité ÷ CA HT", () => {
    const sim = simulerDepuisDashboard(
      { ...REGLAGES_IR_DEFAUT, situation: "couple", enfants: 1, salaires2: 20000 },
      88898,
      PARAMETRES_IR_2027,
    );
    // Les salaires seuls (18 000 € sur 2,5 parts) ne sont pas imposables : tout l'impôt vient de l'activité
    expect(sim.impotBnc).toBeCloseTo(7075, -1);
    expect(sim.tauxCA).toBeCloseTo(7075 / 88898, 3);
    expect(computeCalc(88898 * 1.2, sim.tauxCA ?? 0).ir).toBeCloseTo(7075, -1);
  });

  it("célibataire sans enfant, revenu modeste : décote", () => {
    const r = simulerIR({ ...FOYER, situation: "seul", enfants: 0, salaires2: 0, montantBnc: 30000 }, PARAMETRES_IR_2027);
    // 30 000 × 66 % = 19 800 → (19 800 − 11 844) × 11 % = 875 ; décote 916 − 45,25 % × 875 = 520
    expect(r.impotAvantPlafond).toBeCloseTo(875, 0);
    expect(r.decote).toBeCloseTo(520, 0);
    expect(r.impotNet).toBeCloseTo(355, 0);
  });
});

describe("micro-entreprise", () => {
  it("décompose un montant TTC", () => {
    const c = computeCalc(120, 0.1);
    expect(c.caHT).toBeCloseTo(100);
    expect(c.tva).toBeCloseTo(20);
    expect(c.urssaf).toBeCloseTo(25.6);
    expect(c.cfp).toBeCloseTo(0.2);
    expect(c.ir).toBeCloseTo(10);
    expect(c.net).toBeCloseTo(64.2);
  });

  it("plafond au prorata l'année de création seulement", () => {
    expect(plafondMicro(2026, "")).toEqual({ plafond: 83600, prorata: false });
    expect(plafondMicro(2026, "2019-05-01")).toEqual({ plafond: 83600, prorata: false });
    // 1er mars → 31 déc. 2026 : 306 jours sur 365
    expect(plafondMicro(2026, "2026-03-01")).toEqual({ plafond: 70087, prorata: true });
  });
});

const facture = (mois: string, montant: number, id = mois): Facture => ({
  id,
  sujet: `Facture ${mois} 2026 de FICHANT MAVRICK`,
  expediteur: "facture@shine.fr",
  date: "",
  montant,
  snippet: "",
  isShine: true,
  attachments: [],
});

describe("factures et agrégats", () => {
  const ref = new Date(2026, 11, 2);
  const factures = [facture("Novembre", 4824), facture("Octobre", 4200), facture("Septembre", 17877), facture("Août", 13560)];
  const faits = new Set(["urssaf-2026-08", "tva-2026-08", "ir-2026-08"]);
  const infos = analyserFactures(factures, {}, faits, { "2026-09": "2026-11-30" }, ref);

  it("paiement réel, paiement implicite et factures attendues", () => {
    const parMois = Object.fromEntries(infos.map((f) => [f.facture.mois, f]));
    expect(parMois[7].paye).toBe(true); // août déclarée → payée à la date prévue
    expect(parMois[7].statut).toBe("declaree");
    expect(parMois[8].paye).toBe(true);
    expect(parMois[8].statut).toBe("a-declarer"); // payée en novembre → à déclarer en décembre
    expect(parMois[9].statut).toBe("attente"); // octobre attendue le 30 décembre
    expect(parMois[10].statut).toBe("attente");
  });

  it("agrège l'encaissé, l'attendu et la provision", () => {
    const ag = agreger(infos, 2026, 0.08, ref);
    expect(ag.caADate).toBeCloseTo(17877 + 13560);
    expect(ag.caPrevu).toBeCloseTo(4200); // novembre est attendue en janvier 2027
    expect(ag.aDeclarer.map((f) => f.facture.mois)).toEqual([8]);
    expect(ag.irAnnee).toBeCloseTo(((17877 + 13560) / 1.2) * 0.08);
    expect(ag.irVire).toBeCloseTo((13560 / 1.2) * 0.08);
    expect(ag.prochain?.facture.mois).toBe(9);
  });

  it("livre des recettes : encaissements de l'année, ordre chronologique", () => {
    const csv = livreDesRecettesCSV(infos, 2026, "ACME");
    const lignes = csv.replace("﻿", "").trim().split("\r\n");
    expect(lignes).toHaveLength(4); // en-tête + août + septembre + total
    expect(lignes[1]).toBe("30/10/2026;Facture août 2026;ACME;Prestation de services;11300,00;2260,00;13560,00;Virement");
    expect(lignes[2].startsWith("30/11/2026;Facture septembre 2026")).toBe(true);
    expect(lignes[3]).toContain("31437,00");
  });
});

describe("calendrier", () => {
  it("solde en 4 fois et acomptes dès septembre", () => {
    const ev = calendrierImpot(2026, 7075);
    const soldes = ev.filter((e) => e.titre.startsWith("Solde"));
    expect(soldes).toHaveLength(4);
    expect(soldes.every((e) => e.date.getFullYear() === 2027 && e.montant === 7075 / 4)).toBe(true);
    const acomptes = ev.filter((e) => e.titre.startsWith("Acompte"));
    expect(acomptes.map((e) => e.date.getMonth())).toEqual([8, 9, 10, 11]);
    expect(acomptes[0].montant).toBeCloseTo(589.58, 1);
  });

  it("solde de 300 € ou moins en une fois", () => {
    expect(calendrierImpot(2026, 250).filter((e) => e.titre.startsWith("Solde"))).toHaveLength(1);
  });

  it("fichier .ics valide avec rappels", () => {
    const ics = echeancesICS(calendrierImpot(2026, 7075));
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(10);
    expect(ics).toContain("TRIGGER:-P3D");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270925");
  });
});

describe("comparatif des statuts", () => {
  it("micro : net = CA − frais − cotisations − impôt", () => {
    const res = comparerStatuts({ ...PARAMS_COMPARATIF_DEFAUT, caHT: 88898 }, { ...REGLAGES_IR_DEFAUT, situation: "couple", enfants: 1, salaires2: 20000 });
    const micro = res.find((s) => s.id === "micro")!;
    expect(micro.cotisations).toBeCloseTo(88898 * 0.258);
    expect(micro.ir).toBeCloseTo(7075, -1);
    expect(micro.netEnPoche).toBeCloseTo(88898 - micro.fraisGestion - micro.cotisations - micro.ir);
    expect(res.map((s) => s.id)).toEqual(["micro", "ei", "eurl-ir", "eurl-is", "sasu", "portage"]);
  });
});
