"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Accueil from "@/components/v2/Accueil";
import Entete, { type Onglet } from "@/components/v2/Entete";
import Impots from "@/components/v2/Impots";
import Outils, { PARAMETRES_DEFAUT, type Parametres } from "@/components/v2/Outils";
import Registre, { ConnexionGmail, type PaiementDetecte } from "@/components/v2/Registre";
import { agreger } from "@/lib/agregats";
import { calendrierImpot, declarationsMensuelles, echeancesICS, livreDesRecettesCSV, telecharger } from "@/lib/calendrier";
import { type FactureInfo, type Paiements, analyserFactures, cleFacture, computeCalc, plafondMicro } from "@/lib/finance";
import { parametresPourRevenus } from "@/lib/impot";
import { REGLAGES_IR_DEFAUT, REGLAGES_IR_KEY, type ReglagesIR, simulerDepuisDashboard } from "@/lib/reglagesIR";
import { useFacturesShine } from "@/lib/useFacturesShine";
import { useStoredSet, useStoredValue } from "@/lib/useStored";

// Clé historique : les cases déjà cochées restent valables (clés par mois de facture)
const DECLARATIONS_KEY = "shine-urssaf-declarations-faites";
// CA d'avril 2026 déjà déclaré sur l'URSSAF avant la mise en place de ce suivi
const DECLARATIONS_DEFAUT = ["urssaf-2026-04"];

/** Cherche dans Gmail les virements reçus correspondant aux factures non payées */
function useDetectionPaiements(infos: FactureInfo[], actif: boolean) {
  const [detections, setDetections] = useState<Record<string, PaiementDetecte>>({});
  const montants = useMemo(
    () => [...new Set(infos.filter((f) => !f.paye && f.montantTTC).map((f) => (f.montantTTC as number).toFixed(2)))].join(","),
    [infos],
  );
  useEffect(() => {
    if (!actif || !montants) return;
    let annule = false;
    fetch(`/api/gmail/paiements?montants=${montants}`)
      .then((r) => (r.ok ? r.json() : { resultats: [] }))
      .then(({ resultats }: { resultats: ({ montant: number; trouve: boolean } & Partial<PaiementDetecte>)[] }) => {
        if (annule) return;
        const d: Record<string, PaiementDetecte> = {};
        for (const r of resultats ?? []) {
          if (r.trouve) d[r.montant.toFixed(2)] = { montant: r.montant, date: r.date ?? null, sujet: r.sujet ?? "" };
        }
        setDetections(d);
      })
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, [montants, actif]);
  return detections;
}

export default function Home() {
  const anneeCourante = new Date().getFullYear();
  const [onglet, setOnglet] = useState<Onglet>("accueil");
  const [annee, setAnnee] = useState(anneeCourante);
  const [periode, setPeriode] = useStoredValue("shine-periode-gmail", "548d");
  const [caProjection, setCaProjection] = useStoredValue("shine-ca-projection", 154000);
  const [reglagesStockes, setReglages] = useStoredValue<ReglagesIR>(REGLAGES_IR_KEY, REGLAGES_IR_DEFAUT);
  const [parametresStockes, setParametres] = useStoredValue<Parametres>("shine-parametres", PARAMETRES_DEFAUT);
  const [faits, basculer] = useStoredSet(DECLARATIONS_KEY, DECLARATIONS_DEFAUT);
  const [paiements, setPaiements] = useStoredValue<Paiements>("shine-paiements", {});
  // Date ISO du paiement réel, ou false pour « pas encore payée »
  const definirPaiement = useCallback(
    (f: FactureInfo, date: string | false) => setPaiements((prev) => ({ ...prev, [cleFacture(f.facture)]: date })),
    [setPaiements],
  );

  const g = useFacturesShine(periode);
  const reglages = useMemo(() => ({ ...REGLAGES_IR_DEFAUT, ...reglagesStockes }), [reglagesStockes]);
  const parametres = useMemo(() => ({ ...PARAMETRES_DEFAUT, ...parametresStockes }), [parametresStockes]);

  const infos = useMemo(
    () => analyserFactures(g.factures, g.montantsPdf, faits, paiements),
    [g.factures, g.montantsPdf, faits, paiements],
  );
  const detections = useDetectionPaiements(infos, g.connecte);

  // Chiffre d'affaires de l'année affichée (ne dépend pas du taux d'impôt)
  const agCA = useMemo(() => agreger(infos, annee, 0), [infos, annee]);
  // Estimation du CA annuel : encaissé + attendu + mois restants sans facture × moyenne
  const estimation = useMemo(() => {
    if (annee !== anneeCourante || agCA.caADate + agCA.caPrevu <= 0) return null;
    const moisVides = agCA.mensuel.filter((v, i) => i > agCA.maintenant.mois && v === 0 && agCA.prevu[i] === 0).length;
    return agCA.caADate + agCA.caPrevu + moisVides * agCA.moyenne;
  }, [agCA, annee, anneeCourante]);

  // Bases possibles (TTC) pour la simulation d'impôt
  const basesCA = useMemo(
    () => ({
      encaisse: agCA.caADate,
      estimation: estimation ?? agCA.caADate + agCA.caPrevu,
      projection: caProjection,
    }),
    [agCA.caADate, agCA.caPrevu, estimation, caProjection],
  );
  const calcSim = useMemo(() => computeCalc(basesCA[reglages.baseCA] ?? basesCA.encaisse), [basesCA, reglages.baseCA]);

  // Simulation du foyer au barème de l'année des revenus → part du CA HT qui part en impôt
  const params = parametresPourRevenus(annee);
  const sim = useMemo(() => simulerDepuisDashboard(reglages, calcSim.caHT, params), [reglages, calcSim.caHT, params]);
  const tauxIR = sim.tauxCA ?? 0;

  const ag = useMemo(() => agreger(infos, annee, tauxIR), [infos, annee, tauxIR]);
  const plafond = useMemo(() => plafondMicro(annee, parametres.dateDebut), [annee, parametres.dateDebut]);

  const annees = useMemo(() => {
    const s = new Set<number>([anneeCourante]);
    for (const f of infos) s.add(f.encaissement.annee);
    return [...s].sort((a, b) => b - a);
  }, [infos, anneeCourante]);

  const exporterCSV = useCallback(
    () => telecharger(`livre-des-recettes-${annee}.csv`, livreDesRecettesCSV(infos, annee, parametres.client), "text/csv;charset=utf-8"),
    [infos, annee, parametres.client],
  );
  const exporterICS = useCallback(() => {
    const ev = [...declarationsMensuelles(), ...calendrierImpot(anneeCourante, simulerDepuisDashboard(reglages, calcSim.caHT, parametresPourRevenus(anneeCourante)).impotBnc)];
    telecharger("shine-echeances.ics", echeancesICS(ev.sort((a, b) => a.date.getTime() - b.date.getTime())), "text/calendar;charset=utf-8");
  }, [anneeCourante, reglages, calcSim.caHT]);

  const afficherConnexion = !g.connecte && g.status !== "loading";
  const registreProps = {
    infos,
    tauxIR,
    basculer,
    onPaiement: definirPaiement,
    loading: g.loading,
    error: g.error,
    pdfEnCours: g.pdfEnCours,
    detections,
  };

  return (
    <main className="min-h-screen bg-ink text-sm text-txt">
      <Entete onglet={onglet} onOnglet={setOnglet} annee={annee} annees={annees} onAnnee={setAnnee} />

      <div className="mx-auto box-border flex max-w-[1120px] flex-col gap-12 px-5 pb-16 pt-10 sm:px-8">
        {onglet === "accueil" && (
          <>
            {afficherConnexion && <ConnexionGmail />}
            <Accueil
              ag={ag}
              annee={annee}
              tauxIR={tauxIR}
              plafond={plafond}
              faits={faits}
              basculer={basculer}
              onPaiement={definirPaiement}
              detections={detections}
              registre={g.connecte ? <Registre {...registreProps} limite={5} onVoirTout={() => setOnglet("factures")} /> : null}
            />
          </>
        )}

        {onglet === "factures" &&
          (afficherConnexion ? (
            <ConnexionGmail />
          ) : (
            <Registre
              {...registreProps}
              email={g.session?.user?.email}
              periode={periode}
              onPeriode={setPeriode}
              onRafraichir={g.rafraichir}
              onExport={exporterCSV}
            />
          ))}

        {onglet === "impots" && (
          <Impots
            r={reglages}
            setR={(fn) => setReglages((prev) => fn({ ...REGLAGES_IR_DEFAUT, ...prev }))}
            sim={sim}
            basesCA={basesCA}
            caHT={calcSim.caHT}
            annee={annee}
            ag={ag}
            caProjection={caProjection}
            onCaProjection={setCaProjection}
          />
        )}

        {onglet === "outils" && (
          <Outils
            caHT={calcSim.caHT}
            foyer={reglages}
            parametres={parametres}
            onParametres={setParametres}
            onExportCSV={exporterCSV}
            onExportICS={exporterICS}
            annee={annee}
          />
        )}

        <p className="m-0 text-xs text-faint">
          Micro-BNC : URSSAF 25,6 %, formation professionnelle 0,2 %, TVA 20 % · impôt au {params.label.charAt(0).toLowerCase() + params.label.slice(1)} · non contractuel
        </p>
      </div>
    </main>
  );
}
