"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Card, Titre } from "@/components/ui";
import { formatPct } from "@/lib/finance";
import { type Historique, type ResultatRecherche, inclutDividendes, rendementsParPeriode } from "@/lib/historique";

/** Raccourcis : ETF éligibles PEA les plus courants + un indice dividendes réinvestis */
const SUGGESTIONS: ResultatRecherche[] = [
  { symbole: "CW8.PA", nom: "Amundi MSCI World Swap UCITS ETF EUR Acc", type: "ETF", place: "Paris" },
  { symbole: "ESE.PA", nom: "BNP Paribas Easy S&P 500 UCITS ETF EUR C", type: "ETF", place: "Paris" },
  { symbole: "^SP500TR", nom: "S&P 500 (TR)", type: "INDEX", place: "" },
];

const TYPES: Record<string, string> = { ETF: "ETF", INDEX: "Indice", MUTUALFUND: "Fonds", EQUITY: "Action" };

// ───── Recherche ─────

export function RechercheIndice({
  texte, symbole, onTexte, onChoix,
}: {
  texte: string;
  symbole: string;
  onTexte: (t: string) => void;
  onChoix: (r: ResultatRecherche) => void;
}) {
  const idListe = useId();
  const [resultats, setResultats] = useState<ResultatRecherche[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [actif, setActif] = useState(-1);
  const [recherche, setRecherche] = useState<"idle" | "en-cours" | "erreur">("idle");
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requete = useRef(0);

  useEffect(() => () => { if (minuteur.current) clearTimeout(minuteur.current); }, []);

  const lancerRecherche = (q: string) => {
    if (minuteur.current) clearTimeout(minuteur.current);
    if (q.trim().length < 2) {
      setResultats([]);
      setOuvert(false);
      return;
    }
    minuteur.current = setTimeout(async () => {
      const n = ++requete.current;
      setRecherche("en-cours");
      try {
        const res = await fetch(`/api/indices?q=${encodeURIComponent(q.trim())}`);
        const data = await res.json();
        if (n !== requete.current) return; // une frappe plus récente a pris le relais
        if (!res.ok) throw new Error(data.error);
        setResultats(data.resultats ?? []);
        setActif(-1);
        setOuvert(true);
        setRecherche("idle");
      } catch {
        if (n === requete.current) setRecherche("erreur");
      }
    }, 300);
  };

  const choisir = (r: ResultatRecherche) => {
    onChoix(r);
    setOuvert(false);
    setResultats([]);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="etf" className="text-[13px] text-muted">ETF ou indice</label>
      <div className="relative">
        <input
          id="etf"
          type="text"
          role="combobox"
          aria-expanded={ouvert}
          aria-controls={idListe}
          aria-autocomplete="list"
          aria-activedescendant={actif >= 0 ? `${idListe}-${actif}` : undefined}
          autoComplete="off"
          value={texte}
          placeholder="Rechercher : MSCI World, S&P 500, CW8…"
          onChange={(e) => {
            onTexte(e.target.value);
            lancerRecherche(e.target.value);
          }}
          onFocus={() => resultats.length > 0 && setOuvert(true)}
          onBlur={() => setTimeout(() => setOuvert(false), 150)}
          onKeyDown={(e) => {
            if (!ouvert || resultats.length === 0) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActif((i) => Math.min(resultats.length - 1, i + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActif((i) => Math.max(0, i - 1)); }
            else if (e.key === "Enter" && actif >= 0) { e.preventDefault(); choisir(resultats[actif]); }
            else if (e.key === "Escape") setOuvert(false);
          }}
          className="min-h-10 w-full rounded-[9px] border border-line bg-bar px-3 pr-9 text-sm font-semibold outline-none transition-colors placeholder:font-normal placeholder:text-faint focus:border-ca"
        />
        {recherche === "en-cours" && (
          <span aria-hidden="true" className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-faint border-t-transparent" />
        )}
        {ouvert && (
          <ul
            id={idListe}
            role="listbox"
            className="absolute inset-x-0 top-full z-20 m-0 mt-1 max-h-72 list-none overflow-y-auto rounded-[10px] border border-line-strong bg-chip p-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
          >
            {resultats.length === 0 ? (
              <li className="px-3 py-2 text-xs text-faint">Aucun indice ou ETF trouvé</li>
            ) : (
              resultats.map((r, i) => (
                <li
                  key={r.symbole}
                  id={`${idListe}-${i}`}
                  role="option"
                  aria-selected={i === actif}
                  onMouseDown={(e) => { e.preventDefault(); choisir(r); }}
                  onMouseEnter={() => setActif(i)}
                  className={`cursor-pointer rounded-[7px] px-3 py-2 ${i === actif ? "bg-[#262b38]" : ""}`}
                >
                  <div className="truncate text-[13px] font-semibold text-txt">{r.nom}</div>
                  <div className="text-[11px] text-faint">
                    {r.symbole} · {TYPES[r.type] ?? r.type}{r.place ? ` · ${r.place}` : ""}
                  </div>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      {recherche === "erreur" && <span className="text-xs text-tva">Recherche indisponible pour le moment.</span>}
      {!symbole && (
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s.symbole}
              type="button"
              onClick={() => choisir(s)}
              className="rounded-full border border-line bg-bar px-2.5 py-1 text-[11px] text-muted hover:border-line-strong hover:text-txt"
            >
              {s.symbole}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ───── Historique ─────

function Courbe({ h, debut }: { h: Historique; debut: number }) {
  const pts = h.points;
  const t0 = pts[0].t;
  const t1 = pts[pts.length - 1].t;
  const logs = pts.map((p) => Math.log(p.v));
  const min = Math.min(...logs);
  const max = Math.max(...logs);
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * 100;
  const y = (l: number) => 38 - ((l - min) / Math.max(1e-9, max - min)) * 36;
  const ligne = pts.map((p, i) => `${x(p.t).toFixed(2)},${y(logs[i]).toFixed(2)}`).join(" ");
  const xDebut = x(debut);

  return (
    <div className="flex flex-col gap-1">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-28 w-full" aria-hidden="true">
        <rect x={xDebut} y={0} width={100 - xDebut} height={40} fill="#8B93FF" fillOpacity={0.08} />
        <line x1={xDebut} x2={xDebut} y1={0} y2={40} stroke="#8B93FF" strokeOpacity={0.5} strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
        <polyline points={ligne} fill="none" stroke="#3DD68C" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div aria-hidden="true" className="flex justify-between text-[11px] text-faint">
        <span>{new Date(t0).getFullYear()}</span>
        <span>échelle logarithmique</span>
        <span>{new Date(t1).getFullYear()}</span>
      </div>
    </div>
  );
}

type Etat = { symbole: string; data?: Historique; erreur?: string };

export function CarteHistorique({
  symbole, tauxActuel, fraisAnnuels, onAppliquer,
}: {
  symbole: string;
  /** Rendement annuel actuellement utilisé dans la simulation, en % */
  tauxActuel: number;
  fraisAnnuels: number;
  onAppliquer: (tauxPct: number) => void;
}) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [choix, setChoix] = useState<{ symbole: string; i: number } | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/indices?symbole=${encodeURIComponent(symbole)}`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Erreur");
        setEtat({ symbole, data });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setEtat({ symbole, erreur: e.message });
      });
    return () => ctrl.abort();
  }, [symbole]);

  const h = etat?.symbole === symbole ? etat.data : undefined;
  const erreur = etat?.symbole === symbole ? etat.erreur : undefined;
  const periodes = useMemo(() => (h ? rendementsParPeriode(h.points) : []), [h]);
  // Par défaut : 10 ans si l'historique le permet, sinon toute la période disponible
  const i10 = periodes.findIndex((per) => per.annees === 10);
  const iDefaut = i10 >= 0 ? i10 : periodes.length - 1;
  const iChoisi = choix?.symbole === symbole && choix.i < periodes.length ? choix.i : iDefaut;
  const p = periodes[iChoisi];
  const tauxPct = p ? Math.round(p.cagr * 1000) / 10 : 0;

  return (
    <Card aria-labelledby="titre-histo" aria-busy={!h && !erreur} className="flex flex-col gap-4 p-6">
      <Titre
        id="titre-histo"
        sub={h ? `${h.symbole} · cours mensuels Yahoo Finance${h.devise ? ` · en ${h.devise}` : ""}` : symbole}
      >
        Rendement historique{h ? ` · ${h.nom}` : ""}
      </Titre>

      {erreur && <div className="rounded-lg bg-[#3a1e1c] px-3 py-2 text-xs text-[#ffb4aa]">{erreur}</div>}
      {!h && !erreur && <div className="py-6 text-center text-xs text-faint">Chargement de l&apos;historique…</div>}
      {h && periodes.length === 0 && (
        <div className="text-xs text-faint">Moins d&apos;un an d&apos;historique : pas assez de recul pour calculer un rendement.</div>
      )}

      {h && p && (
        <>
          <div role="group" aria-label="Période de calcul" className="flex flex-wrap gap-2">
            {periodes.map((per, i) => (
              <button
                key={per.libelle}
                type="button"
                aria-pressed={i === iChoisi}
                onClick={() => setChoix({ symbole, i })}
                className={`flex flex-col items-start rounded-[10px] border px-3 py-2 text-left transition-colors ${
                  i === iChoisi ? "border-ca bg-[#1b2240]" : "border-line bg-bar hover:border-line-strong"
                }`}
              >
                <span className="text-[11px] text-faint">{per.libelle}</span>
                <span className={`font-display text-[15px] font-bold ${per.cagr >= 0 ? "text-net" : "text-tva"}`}>
                  {per.cagr >= 0 ? "+" : ""}{formatPct(per.cagr)}
                </span>
              </button>
            ))}
          </div>

          <Courbe h={h} debut={p.debut} />

          <dl className="m-0 grid grid-cols-3 gap-3 text-xs">
            <div>
              <dt className="text-faint">Rendement / an</dt>
              <dd className="m-0 mt-0.5 font-semibold text-net">{formatPct(p.cagr)}</dd>
            </div>
            <div>
              <dt className="text-faint">Volatilité / an</dt>
              <dd className="m-0 mt-0.5 font-semibold">{formatPct(p.volatilite)}</dd>
            </div>
            <div>
              <dt className="text-faint">Pire baisse</dt>
              <dd className="m-0 mt-0.5 font-semibold text-tva">{formatPct(p.pireBaisse)}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={tauxPct === tauxActuel}
              onClick={() => onAppliquer(tauxPct)}
              className="min-h-9 rounded-[9px] bg-ca px-4 text-xs font-semibold text-ink transition-colors hover:bg-ca-light disabled:cursor-default disabled:opacity-40"
            >
              {tauxPct === tauxActuel
                ? `${formatPct(tauxPct / 100)} utilisé dans la simulation`
                : `Utiliser ${formatPct(tauxPct / 100)} / an dans la simulation`}
            </button>
          </div>

          <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-xs text-faint">
            {!inclutDividendes(h) && (
              <li className="text-ir">
                Indice de prix : les dividendes ne sont pas inclus, le rendement réel d&apos;un ETF capitalisant est plus élevé.
                Cherche plutôt l&apos;ETF ou la version « TR » (dividendes réinvestis).
              </li>
            )}
            {h.devise && h.devise !== "EUR" && (
              <li>Performance en {h.devise} : l&apos;effet du taux de change euro n&apos;est pas pris en compte.</li>
            )}
            {h.type === "ETF" && fraisAnnuels > 0 && (
              <li className="text-ir">
                Le cours d&apos;un ETF est déjà net de ses frais : mets les frais annuels à 0 pour ne pas les compter deux fois.
              </li>
            )}
            <li>Les performances passées ne préjugent pas des performances futures.</li>
          </ul>
        </>
      )}
    </Card>
  );
}
