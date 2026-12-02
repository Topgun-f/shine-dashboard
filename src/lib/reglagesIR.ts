import { CFP_RATE, URSSAF_RATE } from "./finance";
import {
  type FoyerFiscal,
  type ParametresIR,
  type RegimeBnc,
  type Situation,
  impotDeclarationsSeparees,
  impotImputableBnc,
  simulerIR,
} from "./impot";

export const REGLAGES_IR_KEY = "shine-simulation-ir";

/** Chiffre d'affaires sur lequel la simulation est calculée quand elle est liée au dashboard */
export type BaseCA = "encaisse" | "estimation" | "projection";

export interface ReglagesIR {
  baseCA: BaseCA;
  situation: Situation;
  enfants: number;
  parentIsole: boolean;
  regimeBnc: RegimeBnc;
  lieAuDashboard: boolean;
  montantBncManuel: number;
  salaires1: number;
  salaires2: number;
  autresRevenus: number;
  chargesDeductibles: number;
}

export const REGLAGES_IR_DEFAUT: ReglagesIR = {
  baseCA: "encaisse",
  situation: "seul",
  enfants: 0,
  parentIsole: false,
  regimeBnc: "micro",
  lieAuDashboard: true,
  montantBncManuel: 0,
  salaires1: 0,
  salaires2: 0,
  autresRevenus: 0,
  chargesDeductibles: 0,
};

export function construireFoyer(r: ReglagesIR, montantBnc: number): FoyerFiscal {
  return {
    situation: r.situation,
    enfants: r.enfants,
    parentIsole: r.parentIsole,
    regimeBnc: r.regimeBnc,
    montantBnc,
    salaires1: r.salaires1,
    salaires2: r.situation === "couple" ? r.salaires2 : 0,
    autresRevenus: r.autresRevenus,
    chargesDeductibles: r.chargesDeductibles,
  };
}

/**
 * Simule l'impôt du foyer pour l'année et en déduit `tauxCA` : la part du CA HT
 * qui part en impôt sur le revenu. C'est ce taux que tout le dashboard applique.
 * `caHT` : recettes HT de la base choisie (encaissé, estimation ou projection).
 */
export function simulerDepuisDashboard(r: ReglagesIR, caHT: number, params: ParametresIR) {
  const montantBncLie = r.regimeBnc === "micro" ? caHT : caHT * (1 - URSSAF_RATE - CFP_RATE);
  const montantBnc = r.lieAuDashboard ? montantBncLie : r.montantBncManuel;
  const foyer = construireFoyer(r, montantBnc);
  const res = simulerIR(foyer, params);
  const impotBnc = impotImputableBnc(foyer, params);
  const impotSepare = r.situation === "couple" ? impotDeclarationsSeparees(foyer, params) : null;
  // CA HT de référence : en réel, le montant saisi est un bénéfice après cotisations
  const caHTRef = r.lieAuDashboard
    ? caHT
    : r.regimeBnc === "micro"
      ? montantBnc
      : montantBnc / (1 - URSSAF_RATE - CFP_RATE);
  const tauxCA = caHTRef > 0 ? impotBnc / caHTRef : null;
  return { foyer, montantBnc, montantBncLie, res, impotBnc, impotSepare, tauxCA, params };
}

export type SimulationDashboard = ReturnType<typeof simulerDepuisDashboard>;
