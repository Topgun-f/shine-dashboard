import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/authOptions";

// Sauvegarde en ligne des réglages et des cases cochées, par compte Google.
// Stockage : Redis via l'API REST d'Upstash (intégration « Upstash for Redis »
// ou « Vercel KV » dans le projet Vercel). Sans ces variables, le dashboard
// reste en sauvegarde locale (navigateur).

const URL_REDIS = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const TOKEN_REDIS = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

// Seules ces clés sont acceptées (pas de stockage arbitraire)
const CLES_AUTORISEES = new Set([
  "shine-urssaf-declarations-faites",
  "shine-paiements",
  "shine-simulation-ir",
  "shine-ca-projection",
  "shine-parametres",
  "shine-comparatif",
  "shine-interets-composes",
]);

async function redis(commande: (string | number)[]) {
  const res = await fetch(URL_REDIS!, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN_REDIS}`, "Content-Type": "application/json" },
    body: JSON.stringify(commande),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  return (await res.json()).result;
}

async function cleUtilisateur() {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  return email ? `shine:etat:${email.toLowerCase()}` : null;
}

export async function GET() {
  const cle = await cleUtilisateur();
  if (!cle) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!URL_REDIS || !TOKEN_REDIS) return NextResponse.json({ disponible: false, etat: {} });
  try {
    const brut: string[] = (await redis(["HGETALL", cle])) ?? [];
    const etat: Record<string, unknown> = {};
    for (let i = 0; i + 1 < brut.length; i += 2) {
      try {
        etat[brut[i]] = JSON.parse(brut[i + 1]);
      } catch {
        // valeur illisible : ignorée
      }
    }
    return NextResponse.json({ disponible: true, etat });
  } catch {
    return NextResponse.json({ disponible: false, etat: {}, erreur: "Stockage injoignable" });
  }
}

export async function PUT(req: Request) {
  const cle = await cleUtilisateur();
  if (!cle) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!URL_REDIS || !TOKEN_REDIS) return NextResponse.json({ disponible: false }, { status: 503 });
  const corps = await req.json().catch(() => null);
  if (!corps || typeof corps.cle !== "string" || !CLES_AUTORISEES.has(corps.cle)) {
    return NextResponse.json({ error: "Clé refusée" }, { status: 400 });
  }
  const valeur = JSON.stringify(corps.valeur ?? null);
  if (valeur.length > 100_000) return NextResponse.json({ error: "Valeur trop volumineuse" }, { status: 413 });
  try {
    await redis(["HSET", cle, corps.cle, valeur]);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Stockage injoignable" }, { status: 502 });
  }
}
