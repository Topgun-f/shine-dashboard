import { NextResponse } from "next/server";
import type { Historique, PointHisto, ResultatRecherche } from "@/lib/historique";

// Données de marché gratuites, sans clé : endpoints publics de Yahoo Finance.
// - ?q=texte      → recherche d'indices / ETF
// - ?symbole=XXX  → historique mensuel complet (cours ajustés des dividendes)

const YAHOO_RECHERCHE = "https://query2.finance.yahoo.com/v1/finance/search";
const YAHOO_HISTO = "https://query1.finance.yahoo.com/v8/finance/chart";
const ENTETES = { "User-Agent": "Mozilla/5.0 (compatible; shine-dashboard)", Accept: "application/json" };
const TYPES_UTILES = new Set(["ETF", "INDEX", "MUTUALFUND", "EQUITY"]);
const SYMBOLE_VALIDE = /^[\^A-Za-z0-9.\-=]{1,30}$/;

function repondre(corps: unknown, statut = 200, maxAge = 3600) {
  return NextResponse.json(corps, {
    status: statut,
    headers: statut === 200 ? { "Cache-Control": `public, s-maxage=${maxAge}, stale-while-revalidate=86400` } : {},
  });
}

async function rechercher(q: string) {
  const url = `${YAHOO_RECHERCHE}?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0&listsCount=0`;
  const res = await fetch(url, { headers: ENTETES, next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`Yahoo recherche ${res.status}`);
  const data = await res.json();
  const resultats: ResultatRecherche[] = (data.quotes ?? [])
    .filter((x: { symbol?: string; quoteType?: string }) => x.symbol && TYPES_UTILES.has(x.quoteType ?? ""))
    .map((x: { symbol: string; longname?: string; shortname?: string; quoteType: string; exchDisp?: string; exchange?: string }) => ({
      symbole: x.symbol,
      nom: x.longname || x.shortname || x.symbol,
      type: x.quoteType,
      place: x.exchDisp || x.exchange || "",
    }));
  return repondre({ resultats });
}

async function historique(symbole: string) {
  const fin = Math.floor(Date.now() / 1000);
  const url = `${YAHOO_HISTO}/${encodeURIComponent(symbole)}?period1=0&period2=${fin}&interval=1mo`;
  // L'historique mensuel bouge peu : une journée de cache suffit
  const res = await fetch(url, { headers: ENTETES, next: { revalidate: 86400 } });
  if (res.status === 404) return repondre({ error: "Symbole introuvable" }, 404);
  if (!res.ok) throw new Error(`Yahoo historique ${res.status}`);
  const r = (await res.json())?.chart?.result?.[0];
  if (!r?.timestamp) return repondre({ error: "Pas d'historique pour ce symbole" }, 404);

  const valeurs: (number | null)[] = r.indicators?.adjclose?.[0]?.adjclose ?? r.indicators?.quote?.[0]?.close ?? [];
  const points: PointHisto[] = [];
  r.timestamp.forEach((t: number, i: number) => {
    const v = valeurs[i];
    if (typeof v === "number" && v > 0) points.push({ t: t * 1000, v });
  });

  const corps: Historique = {
    symbole: r.meta?.symbol ?? symbole,
    nom: r.meta?.longName || r.meta?.shortName || symbole,
    devise: r.meta?.currency ?? null,
    type: r.meta?.instrumentType ?? null,
    points,
  };
  return repondre(corps, 200, 86400);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  const symbole = searchParams.get("symbole")?.trim();

  try {
    if (symbole) {
      if (!SYMBOLE_VALIDE.test(symbole)) return repondre({ error: "Symbole invalide" }, 400);
      return await historique(symbole);
    }
    if (q) {
      if (q.length > 60) return repondre({ error: "Recherche trop longue" }, 400);
      return await rechercher(q);
    }
    return repondre({ error: "Paramètre q ou symbole requis" }, 400);
  } catch {
    return repondre({ error: "Source de données indisponible, réessaie dans un instant" }, 502);
  }
}
