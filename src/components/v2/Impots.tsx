"use client";

import { useState } from "react";
import { type BaseCA, REGLAGES_IR_DEFAUT, type ReglagesIR, type SimulationDashboard, simulerDepuisDashboard } from "@/lib/reglagesIR";
import { PARAMETRES_IR_2026 } from "@/lib/impot";
import { MOIS_NOMS_COURT, TVA_RATE, formatDateCourte, formatEur, formatPct } from "@/lib/finance";
import { calendrierImpot } from "@/lib/calendrier";
import type { Agregats } from "@/lib/agregats";

const BASES: Record<BaseCA, { label: string; aide: string }> = {
  encaisse: { label: "Encaissé à date", aide: "factures payées cette année" },
  estimation: { label: "Estimation fin d'année", aide: "encaissé + attendu + mois restants à la moyenne" },
  projection: { label: "Projection saisie", aide: "CA annuel que tu prévois" },
};

function Champ({ id, label, value, onChange, aide, disabled }: { id: string; label: string; value: number; onChange: (v: number) => void; aide?: string; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] text-muted">{label}</label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step={100}
          value={Number.isFinite(value) ? Math.round(value) : 0}
          disabled={disabled}
          onChange={(e) => {
            const n = parseFloat(e.target.value.replace(",", "."));
            onChange(isNaN(n) ? 0 : n);
          }}
          className="min-h-10 w-full rounded-md border border-line-strong bg-ink px-3 pr-7 text-sm outline-none focus:border-muted disabled:opacity-50"
        />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-faint">€</span>
      </div>
      {aide && <span className="text-xs text-faint">{aide}</span>}
    </div>
  );
}

function Choix<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-4 text-[13px]">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`border-b-2 pb-1 ${value === o.value ? "border-txt font-semibold text-txt" : "border-transparent text-muted hover:text-txt"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Ligne({ label, valeur, fort, cls = "" }: { label: string; valeur: string; fort?: boolean; cls?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 border-t border-line py-2.5 ${fort ? "font-semibold" : ""}`}>
      <span className={fort ? "" : "text-muted"}>{label}</span>
      <span className={cls}>{valeur}</span>
    </div>
  );
}

function resumeFoyer(r: ReglagesIR) {
  const morceaux = [r.situation === "couple" ? "marié·e ou pacsé·e" : "célibataire"];
  morceaux.push(r.enfants === 0 ? "sans enfant" : `${r.enfants} enfant${r.enfants > 1 ? "s" : ""}`);
  if (r.situation === "couple" && r.salaires2 > 0) morceaux.push(`conjoint·e ${formatEur(r.salaires2)} de salaires`);
  if (r.salaires1 > 0) morceaux.push(`tes salaires ${formatEur(r.salaires1)}`);
  if (r.autresRevenus > 0) morceaux.push(`autres revenus ${formatEur(r.autresRevenus)}`);
  if (r.regimeBnc === "reel") morceaux.push("BNC au réel");
  return morceaux.join(" · ");
}

export default function Impots({
  r, setR, sim, basesCA, caHT, annee, ag, caProjection, onCaProjection,
}: {
  r: ReglagesIR;
  setR: (fn: (prev: ReglagesIR) => ReglagesIR) => void;
  sim: SimulationDashboard;
  /** CA TTC de l'année selon chaque base */
  basesCA: Record<BaseCA, number>;
  caHT: number;
  annee: number;
  ag: Agregats;
  caProjection: number;
  onCaProjection: (v: number) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const maj = <K extends keyof ReglagesIR>(k: K, v: ReglagesIR[K]) => setR((prev) => ({ ...prev, [k]: v }));
  const { res, impotBnc, impotSepare, tauxCA, params } = sim;
  const caHTRef = r.lieAuDashboard ? caHT : r.regimeBnc === "micro" ? sim.montantBnc : sim.montantBnc / 0.742;

  // Ce qui est déjà de côté (cases cochées dans le registre)
  const vise = impotBnc;
  const dejaVire = Math.min(ag.irVire, vise);
  const reste = Math.max(0, vise - ag.irVire);

  // Paiements de l'année suivante
  const n1 = annee + 1;
  const echeances = calendrierImpot(annee, impotBnc);
  const parMois = Array.from({ length: 12 }, () => ({ solde: 0, acompte: 0 }));
  for (const e of echeances) {
    if (e.date.getFullYear() !== n1 || !e.montant) continue;
    if (e.titre.startsWith("Solde")) parMois[e.date.getMonth()].solde += e.montant;
    else parMois[e.date.getMonth()].acompte += e.montant;
  }
  const maxMois = Math.max(1, ...parMois.map((m) => m.solde + m.acompte));
  const acompteMensuel = impotBnc / 12;

  // Scénarios
  const avec = (r2: Partial<ReglagesIR>, ca = caHT, p = params) => simulerDepuisDashboard({ ...r, ...r2 }, ca, p).impotBnc;
  const scenarios: { label: string; montant: number; ecart: number; note?: string }[] = [];
  if (r.enfants > 0) {
    const m = avec({ enfants: r.enfants - 1 });
    scenarios.push({ label: `Avec un enfant de moins (naissance en ${n1})`, montant: m, ecart: m - impotBnc });
  }
  const attenduHT = ag.caPrevu / (1 + TVA_RATE);
  if (r.lieAuDashboard && r.baseCA === "encaisse" && attenduHT > 0) {
    const m = avec({}, caHT + attenduHT);
    scenarios.push({ label: `Si les ${formatEur(attenduHT)} HT attendus sont payés avant le 31 déc.`, montant: m, ecart: m - impotBnc });
  }
  if (params !== PARAMETRES_IR_2026) {
    const m = avec({}, caHT, PARAMETRES_IR_2026);
    scenarios.push({ label: "Si le barème n'est finalement pas revalorisé", montant: m, ecart: m - impotBnc });
  }
  if (impotSepare !== null) {
    scenarios.push({ label: "Deux déclarations séparées (impôt total du foyer)", montant: impotSepare, ecart: impotSepare - res.impotNet });
  }

  const parts = res.parts.toString().replace(".", ",");

  return (
    <div className="flex flex-col gap-12">
      {/* Foyer */}
      <section aria-label="Foyer fiscal" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px]">
          <span className="text-muted">Foyer :</span>
          <span>{resumeFoyer(r)}</span>
          <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)} className="text-muted underline decoration-line-strong underline-offset-4 hover:text-txt">
            {ouvert ? "Fermer" : "Modifier"}
          </button>
        </div>
        {ouvert && (
          <form onSubmit={(e) => e.preventDefault()} className="grid grid-cols-1 gap-x-10 gap-y-6 border-y border-line py-6 md:grid-cols-3">
            <div className="flex flex-col gap-4">
              <Choix label="Situation" value={r.situation} onChange={(v) => maj("situation", v)}
                options={[{ value: "seul", label: "Célibataire" }, { value: "couple", label: "Marié · Pacsé" }]} />
              <div className="flex items-center justify-between text-[13px]">
                <span id="l-enfants" className="text-muted">Enfants à charge au 31 déc.</span>
                <div role="group" aria-labelledby="l-enfants" className="flex items-center gap-1">
                  <button type="button" aria-label="Retirer un enfant" onClick={() => maj("enfants", Math.max(0, r.enfants - 1))} className="h-8 w-8 rounded-md border border-line-strong hover:bg-chip">−</button>
                  <span aria-live="polite" className="w-7 text-center font-semibold">{r.enfants}</span>
                  <button type="button" aria-label="Ajouter un enfant" onClick={() => maj("enfants", Math.min(10, r.enfants + 1))} className="h-8 w-8 rounded-md border border-line-strong hover:bg-chip">+</button>
                </div>
              </div>
              {r.situation === "seul" && r.enfants > 0 && (
                <label className="flex items-center gap-2 text-[13px] text-muted">
                  <input type="checkbox" checked={r.parentIsole} onChange={(e) => maj("parentIsole", e.target.checked)} className="h-4 w-4 accent-[#edeef2]" />
                  Parent isolé (case T)
                </label>
              )}
              {r.situation === "couple" && (
                <Champ id="sal2" label="Salaires nets imposables du / de la conjoint·e" value={r.salaires2} onChange={(v) => maj("salaires2", v)} aide="Abattement de 10 % appliqué" />
              )}
            </div>
            <div className="flex flex-col gap-4">
              <Choix label="Régime" value={r.regimeBnc} onChange={(v) => maj("regimeBnc", v)}
                options={[{ value: "micro", label: "Micro-BNC" }, { value: "reel", label: "Réel (2035)" }]} />
              <div role="radiogroup" aria-label="Chiffre d'affaires utilisé" className="flex flex-col gap-2 text-[13px]">
                {(Object.keys(BASES) as BaseCA[]).map((b) => (
                  <label key={b} className="flex cursor-pointer items-baseline gap-2.5">
                    <input type="radio" name="base" checked={r.lieAuDashboard && r.baseCA === b}
                      onChange={() => setR((p) => ({ ...p, lieAuDashboard: true, baseCA: b }))} className="h-4 w-4 accent-[#edeef2]" />
                    <span className="flex-1">
                      {BASES[b].label} <span className="text-faint">· {BASES[b].aide}</span>
                    </span>
                    <span className="text-muted">{formatEur(basesCA[b] / (1 + TVA_RATE))}</span>
                  </label>
                ))}
                <label className="flex cursor-pointer items-baseline gap-2.5">
                  <input type="radio" name="base" checked={!r.lieAuDashboard}
                    onChange={() => setR((p) => ({ ...p, lieAuDashboard: false, montantBncManuel: Math.round(sim.montantBncLie) }))} className="h-4 w-4 accent-[#edeef2]" />
                  <span className="flex-1">Saisie libre</span>
                </label>
              </div>
              {r.lieAuDashboard && r.baseCA === "projection" && (
                <Champ id="proj" label="CA annuel prévu (TTC)" value={caProjection} onChange={onCaProjection} />
              )}
              {!r.lieAuDashboard && (
                <Champ id="bnc" label={r.regimeBnc === "micro" ? "Recettes HT de l'année" : "Bénéfice BNC"} value={r.montantBncManuel} onChange={(v) => maj("montantBncManuel", v)} />
              )}
            </div>
            <div className="flex flex-col gap-4">
              <Champ id="sal1" label="Tes salaires nets imposables" value={r.salaires1} onChange={(v) => maj("salaires1", v)} />
              <Champ id="autres" label="Autres revenus nets imposables" value={r.autresRevenus} onChange={(v) => maj("autresRevenus", v)} aide="Fonciers, pensions… déjà nets" />
              <Champ id="per" label="Charges déductibles (PER, pension…)" value={r.chargesDeductibles} onChange={(v) => maj("chargesDeductibles", v)} />
              <button type="button" onClick={() => setR(() => REGLAGES_IR_DEFAUT)} className="self-start text-xs text-faint hover:text-muted">Réinitialiser</button>
            </div>
          </form>
        )}
      </section>

      {/* Montant et progression */}
      <section aria-label="Impôt estimé" className="grid grid-cols-1 gap-10 md:grid-cols-2">
        <div className="flex flex-col gap-2.5">
          <div className="text-[13px] text-muted">Impôt sur tes revenus {annee}, payé en {n1}</div>
          <div className="text-[48px] font-bold leading-none tracking-[-0.03em] text-ambre">{formatEur(impotBnc)}</div>
          <div className="text-[13px] text-muted">
            soit <span className="text-txt">{tauxCA !== null ? formatPct(tauxCA) : "—"} de ton CA HT</span> ({formatEur(caHTRef)}) · {params.label.replace(/^Barème /, "barème ")}
          </div>
          {res.impotNet - impotBnc > 1 && (
            <div className="text-xs text-faint">
              Impôt total du foyer {formatEur(res.impotNet)}, dont {formatEur(res.impotNet - impotBnc)} sur les autres revenus (déjà prélevé à la source par l&apos;employeur).
            </div>
          )}
          {res.depassementPlafondMicro && (
            <div className="text-xs text-ambre">
              Recettes au-dessus du plafond micro : tu restes en micro-BNC tant que le plafond n&apos;est pas dépassé deux années de suite.
            </div>
          )}
        </div>
        <div className="flex flex-col justify-end gap-3">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="text-muted">Déjà mis de côté</span>
            <span><span className="font-semibold text-ok">{formatEur(dejaVire)}</span> <span className="text-muted">sur {formatEur(vise)}</span></span>
          </div>
          <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-[#22252d]">
            <div className="h-full rounded-full bg-ok" style={{ width: `${vise > 0 ? (dejaVire / vise) * 100 : 0}%` }} />
          </div>
          <div className="text-[13px] text-muted">
            Reste à virer : <span className="font-semibold text-ambre">{formatEur(reste)}</span> d&apos;ici septembre {n1}
            <span className="text-faint"> · coche « Impôt mis de côté » dans Factures</span>
          </div>
        </div>
      </section>

      {/* Calendrier */}
      <section aria-labelledby="t-cal" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="t-cal" className="m-0 text-[15px] font-semibold">Ce que tu paieras en {n1}</h2>
          <div className="flex gap-[18px] text-xs text-muted">
            <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-ambre" />Solde de l&apos;impôt {annee}</span>
            <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-[#5b606b]" />Acomptes {n1}</span>
          </div>
        </div>
        <div role="img" aria-label={`En ${n1} : solde de ${formatEur(impotBnc)} de septembre à décembre, plus des acomptes d'environ ${formatEur(acompteMensuel)} par mois à partir de septembre.`}
          className="grid h-[140px] grid-cols-12 items-end gap-[6px] border-b border-line-strong sm:gap-[14px]">
          {parMois.map((m, i) => (
            <div key={i} className="flex h-full flex-col justify-end">
              {m.solde + m.acompte > 0 && <div className="mb-1 text-center text-[11px] text-muted">{Math.round(m.solde + m.acompte).toLocaleString("fr-FR")}</div>}
              {m.acompte > 0 && <div className="bg-[#5b606b]" style={{ height: `${(m.acompte / maxMois) * 70}%` }} />}
              {m.solde > 0 && <div className="bg-ambre" style={{ height: `${(m.solde / maxMois) * 70}%` }} />}
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="-mt-3 grid grid-cols-12 gap-[6px] text-center text-[11px] text-faint sm:gap-[14px]">
          {MOIS_NOMS_COURT.map((n) => <span key={n}><span className="sm:hidden">{n[0]}</span><span className="hidden sm:inline">{n}</span></span>)}
        </div>
        <ul className="m-0 flex list-none flex-col p-0 text-[13px]">
          {echeances.filter((e) => !e.titre.startsWith("Acompte") && !/\((2|3|4)\/4\)/.test(e.titre)).map((e) => {
            const solde = e.titre.startsWith("Solde");
            const fractionne = solde && impotBnc > 300;
            return (
              <li key={e.titre} className="flex items-baseline gap-4 border-t border-line py-3">
                <span className="w-[92px] shrink-0 text-muted">{fractionne ? "25 sept. → déc." : `${e.approx ? "≈ " : ""}${formatDateCourte(e.date)}`}</span>
                <span className="flex-1">{fractionne ? `Solde de l'impôt ${annee} en 4 fois` : e.titre}<span className="hidden text-faint sm:inline"> · {e.detail}</span></span>
                <span className="whitespace-nowrap font-semibold">{fractionne ? `4 × ${formatEur(impotBnc / 4)}` : e.montant ? formatEur(e.montant) : "—"}</span>
              </li>
            );
          })}
          {impotBnc > 0 && (
            <li className="flex items-baseline gap-4 border-t border-line py-3">
              <span className="w-[92px] shrink-0 text-muted">15 sept. →</span>
              <span className="flex-1">Acomptes mensuels sur tes revenus {n1}<span className="hidden text-faint sm:inline"> · recalculés sur ta déclaration</span></span>
              <span className="whitespace-nowrap font-semibold">≈ {formatEur(acompteMensuel)} / mois</span>
            </li>
          )}
        </ul>
        {impotBnc > 0 && (
          <p className="m-0 text-xs text-muted">
            Pour lisser : crée dès janvier un acompte d&apos;environ {formatEur(acompteMensuel)} / mois dans « Gérer mon prélèvement à la source » de ton espace particulier,
            plutôt que de tout cumuler en fin d&apos;année (solde + acomptes : jusqu&apos;à {formatEur(maxMois)} en un mois).
          </p>
        )}
      </section>

      {/* Scénarios */}
      {scenarios.length > 0 && (
        <section aria-labelledby="t-scen" className="flex flex-col">
          <h2 id="t-scen" className="m-0 mb-3 text-[15px] font-semibold">Et si…</h2>
          {scenarios.map((s) => (
            <div key={s.label} className="flex items-baseline gap-4 border-t border-line py-3 text-[13px]">
              <span className="flex-1 text-muted">{s.label}</span>
              <span className="font-semibold">{formatEur(s.montant)}</span>
              <span className={`w-[90px] text-right ${s.ecart > 0 ? "text-ambre" : s.ecart < 0 ? "text-ok" : "text-faint"}`}>
                {Math.abs(s.ecart) < 1 ? "=" : `${s.ecart > 0 ? "+" : "−"} ${formatEur(Math.abs(s.ecart))}`}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Détail */}
      <section aria-labelledby="t-det" className="flex flex-col text-[13px] md:max-w-[560px]">
        <h2 id="t-det" className="m-0 mb-3 text-[15px] font-semibold">Détail du calcul</h2>
        <Ligne
          label={r.regimeBnc === "micro" ? `Recettes ${formatEur(sim.montantBnc)} − abattement 34 %` : "Bénéfice BNC"}
          valeur={formatEur(res.bncImposable)}
        />
        {res.salairesNets > 0 && <Ligne label="Salaires − 10 %" valeur={formatEur(res.salairesNets)} />}
        {r.autresRevenus > 0 && <Ligne label="Autres revenus" valeur={formatEur(r.autresRevenus)} />}
        {r.chargesDeductibles > 0 && <Ligne label="Charges déductibles" valeur={`− ${formatEur(r.chargesDeductibles)}`} cls="text-ok" />}
        <Ligne label={`Revenu imposable · ${parts} part${res.parts > 1 ? "s" : ""}`} valeur={formatEur(res.revenuImposable)} fort />
        <Ligne label={`Impôt au barème (tranche marginale ${formatPct(res.tmi, 0)})`} valeur={formatEur(res.impotAvantPlafond)} />
        {res.plafonnementQF > 0 && (
          <Ligne label="Plafonnement du quotient familial (avantage des enfants limité)" valeur={`+ ${formatEur(res.plafonnementQF)}`} cls="text-ambre" />
        )}
        {res.decote > 0 && <Ligne label="Décote" valeur={`− ${formatEur(res.decote)}`} cls="text-ok" />}
        {res.cehr > 0 && <Ligne label="Contribution sur les hauts revenus" valeur={`+ ${formatEur(res.cehr)}`} cls="text-ambre" />}
        <Ligne label="Impôt du foyer" valeur={formatEur(res.impotNet)} fort />
        {res.impotNet - impotBnc > 1 && <Ligne label="dont dû à ton activité" valeur={formatEur(impotBnc)} cls="text-ambre" />}
        <p className="m-0 mt-4 text-xs text-faint">
          {params.label}. Hors réductions et crédits d&apos;impôt (frais de garde, dons…) et hors prélèvements sociaux. Le chiffre officiel : simulateur impots.gouv.fr.
        </p>
      </section>
    </div>
  );
}
