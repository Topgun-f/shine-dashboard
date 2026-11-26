// Rendement historique d'un indice ou d'un ETF à partir de cours mensuels.
// Les données viennent de Yahoo Finance via /api/indices (cours ajustés des
// dividendes pour les ETF ; les indices « prix » ne les incluent pas).

export interface ResultatRecherche {
  symbole: string;
  nom: string;
  type: string;
  place: string;
}

export interface PointHisto {
  /** Date du point, en millisecondes */
  t: number;
  v: number;
}

export interface Historique {
  symbole: string;
  nom: string;
  devise: string | null;
  type: string | null;
  points: PointHisto[];
}

export interface RendementPeriode {
  /** Durée réelle couverte, en années */
  annees: number;
  libelle: string;
  /** Rendement annualisé (CAGR), en fraction */
  cagr: number;
  /** Volatilité annualisée des rendements mensuels, en fraction */
  volatilite: number;
  /** Plus forte baisse depuis un sommet, en fraction négative */
  pireBaisse: number;
  debut: number;
}

const AN_MS = 365.25 * 24 * 3600 * 1000;
const PERIODES = [1, 3, 5, 10, 15, 20, 30];

function statsSur(points: PointHisto[]): Omit<RendementPeriode, "libelle" | "annees" | "debut"> {
  const premier = points[0];
  const dernier = points[points.length - 1];
  const annees = (dernier.t - premier.t) / AN_MS;
  const cagr = annees > 0 ? Math.pow(dernier.v / premier.v, 1 / annees) - 1 : 0;

  const logs: number[] = [];
  let sommet = premier.v;
  let pireBaisse = 0;
  for (let i = 1; i < points.length; i++) {
    logs.push(Math.log(points[i].v / points[i - 1].v));
    sommet = Math.max(sommet, points[i].v);
    pireBaisse = Math.min(pireBaisse, points[i].v / sommet - 1);
  }
  const moy = logs.reduce((s, x) => s + x, 0) / Math.max(1, logs.length);
  const variance = logs.reduce((s, x) => s + (x - moy) ** 2, 0) / Math.max(1, logs.length - 1);
  return { cagr, volatilite: Math.sqrt(variance * 12), pireBaisse };
}

/** Rendements annualisés sur 1, 3, 5, 10… ans et depuis le début de l'historique */
export function rendementsParPeriode(points: PointHisto[]): RendementPeriode[] {
  if (points.length < 13) return [];
  const dernier = points[points.length - 1];
  const totalAnnees = (dernier.t - points[0].t) / AN_MS;
  const res: RendementPeriode[] = [];

  for (const n of PERIODES) {
    if (n > totalAnnees - 0.25) continue;
    const cible = dernier.t - n * AN_MS;
    const i = points.findIndex((p) => p.t >= cible);
    if (i < 0) continue;
    const tranche = points.slice(i);
    res.push({ annees: n, libelle: n === 1 ? "1 an" : `${n} ans`, debut: tranche[0].t, ...statsSur(tranche) });
  }

  // Depuis le début, sauf si ça fait doublon avec la dernière période
  if (!res.length || totalAnnees - res[res.length - 1].annees > 1) {
    res.push({
      annees: totalAnnees,
      libelle: `Depuis ${new Date(points[0].t).getFullYear()}`,
      debut: points[0].t,
      ...statsSur(points),
    });
  }
  return res;
}

/** Vrai si la série inclut a priori les dividendes réinvestis */
export function inclutDividendes(h: Pick<Historique, "type" | "nom" | "symbole">): boolean {
  if (h.type !== "INDEX") return true; // ETF, fonds, actions : cours ajustés des distributions
  return /\b(TR|NR|GR)\b|total\s*return|net\s*return|gross|dividend/i.test(`${h.nom} ${h.symbole}`);
}
