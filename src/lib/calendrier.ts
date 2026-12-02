// Échéances fiscales et sociales d'une micro-entreprise (prélèvement à la source,
// déclarations URSSAF / TVA mensuelles, CFE) et exports (livre des recettes, .ics).

import { type FactureInfo, TVA_RATE, URSSAF_RATE, CFP_RATE, formatEur, libelleMois } from "./finance";

export interface Echeance {
  date: Date;
  titre: string;
  detail: string;
  montant: number | null;
  /** Date approximative (fixée par le Trésor public chaque année) */
  approx?: boolean;
}

/** Solde supérieur à 300 € : prélevé en 4 fois, fin septembre à fin décembre */
export const SEUIL_SOLDE_FRACTIONNE = 300;

/**
 * Ce que coûte en N+1 l'impôt sur les revenus de l'année N, pour une activité
 * qui démarre (aucun acompte versé en N) : solde en septembre–décembre N+1,
 * puis acomptes mensuels dès septembre N+1 sur la base des revenus N.
 */
export function calendrierImpot(anneeRevenus: number, impotActivite: number): Echeance[] {
  const n1 = anneeRevenus + 1;
  const ev: Echeance[] = [
    {
      date: new Date(n1, 4, 31),
      titre: `Déclarer tes revenus ${anneeRevenus}`,
      detail: "Recettes micro-BNC en case 5HQ (date limite selon ton département, fin mai – début juin)",
      montant: null,
      approx: true,
    },
  ];
  if (impotActivite > 0) {
    if (impotActivite > SEUIL_SOLDE_FRACTIONNE) {
      const part = impotActivite / 4;
      [8, 9, 10, 11].forEach((m, i) =>
        ev.push({
          date: new Date(n1, m, 25),
          titre: `Solde de l'impôt ${anneeRevenus} (${i + 1}/4)`,
          detail: "Prélevé sur le compte bancaire de ton espace particulier",
          montant: part,
          approx: true,
        }),
      );
    } else {
      ev.push({ date: new Date(n1, 8, 25), titre: `Solde de l'impôt ${anneeRevenus}`, detail: "Prélevé en une fois", montant: impotActivite, approx: true });
    }
    for (let m = 8; m <= 11; m++) {
      ev.push({
        date: new Date(n1, m, 15),
        titre: `Acompte sur tes revenus ${n1}`,
        detail: "Prélèvement à la source de l'activité, recalculé sur tes revenus déclarés",
        montant: impotActivite / 12,
      });
    }
  }
  ev.push({
    date: new Date(n1, 11, 15),
    titre: "Cotisation foncière des entreprises (CFE)",
    detail: "Avis dans ton espace professionnel impots.gouv.fr ; exonérée l'année de création",
    montant: null,
  });
  return ev.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Déclarations mensuelles URSSAF et TVA des 12 prochains mois */
export function declarationsMensuelles(depuis: Date = new Date(), nbMois = 12): Echeance[] {
  const ev: Echeance[] = [];
  for (let i = 0; i < nbMois; i++) {
    const d = new Date(depuis.getFullYear(), depuis.getMonth() + i, 1);
    const precedent = libelleMois({ mois: (d.getMonth() + 11) % 12, annee: d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear() }).toLowerCase();
    ev.push({
      date: new Date(d.getFullYear(), d.getMonth() + 1, 0),
      titre: "Déclaration URSSAF",
      detail: `Chiffre d'affaires encaissé en ${precedent} (autoentrepreneur.urssaf.fr)`,
      montant: null,
    });
    ev.push({
      date: new Date(d.getFullYear(), d.getMonth(), 19),
      titre: "Déclaration de TVA (CA3)",
      detail: `TVA encaissée en ${precedent} — date limite exacte selon ton SIE (entre le 15 et le 24)`,
      montant: null,
      approx: true,
    });
  }
  return ev;
}

// ───── Exports ─────

const csvCellule = (v: string | number) => {
  const s = typeof v === "number" ? v.toFixed(2).replace(".", ",") : v;
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const dateFr = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

/**
 * Livre des recettes (obligatoire en micro) : une ligne par encaissement de
 * l'année, dans l'ordre chronologique. Séparateur « ; » et BOM pour Excel.
 */
export function livreDesRecettesCSV(infos: FactureInfo[], annee: number, client: string): string {
  const lignes = infos
    .filter((f) => f.paye && f.montantTTC && f.encaissement.annee === annee)
    .sort((a, b) => (a.datePaiement?.getTime() ?? 0) - (b.datePaiement?.getTime() ?? 0));
  const entete = ["Date d'encaissement", "Référence", "Client", "Nature", "Montant HT", "TVA", "Montant TTC", "Mode de règlement"];
  const corps = lignes.map((f) => {
    const ttc = f.montantTTC ?? 0;
    const ht = ttc / (1 + TVA_RATE);
    return [
      f.datePaiement ? dateFr(f.datePaiement) : "",
      `Facture ${libelleMois(f.facture).toLowerCase()}`,
      client || "—",
      "Prestation de services",
      ht,
      ttc - ht,
      ttc,
      "Virement",
    ];
  });
  const totalTTC = lignes.reduce((s, f) => s + (f.montantTTC ?? 0), 0);
  const totalHT = totalTTC / (1 + TVA_RATE);
  corps.push(["", "Total", "", "", totalHT, totalTTC - totalHT, totalTTC, ""]);
  return "\uFEFF" + [entete, ...corps].map((l) => l.map(csvCellule).join(";")).join("\r\n") + "\r\n";
}

const icsDate = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
const icsTexte = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Calendrier .ics (événements sur la journée, rappel 3 jours avant) */
export function echeancesICS(evenements: Echeance[]): string {
  const maintenant = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const vevents = evenements.map((e, i) => {
    const fin = new Date(e.date.getFullYear(), e.date.getMonth(), e.date.getDate() + 1);
    const titre = e.montant ? `${e.titre} · ${formatEur(e.montant).replace(/\u202f|\u00a0/g, " ")}` : e.titre;
    return [
      "BEGIN:VEVENT",
      `UID:shine-${icsDate(e.date)}-${i}@shine-dashboard`,
      `DTSTAMP:${maintenant}`,
      `DTSTART;VALUE=DATE:${icsDate(e.date)}`,
      `DTEND;VALUE=DATE:${icsDate(fin)}`,
      `SUMMARY:${icsTexte(titre)}`,
      `DESCRIPTION:${icsTexte(e.detail + (e.approx ? " (date indicative)" : ""))}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsTexte(e.titre)}`,
      "TRIGGER:-P3D",
      "END:VALARM",
      "END:VEVENT",
    ].join("\r\n");
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//shine-dashboard//FR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Shine · échéances", ...vevents, "END:VCALENDAR", ""].join("\r\n");
}

export function telecharger(nom: string, contenu: string, type: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Cotisations URSSAF + CFP d'un montant HT */
export const cotisations = (ht: number) => ht * (URSSAF_RATE + CFP_RATE);
