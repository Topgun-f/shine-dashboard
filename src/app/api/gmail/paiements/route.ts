import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { google } from "googleapis";
import { authOptions } from "@/lib/authOptions";

// Cherche, dans les e-mails envoyés par Shine (hors factures), une notification
// de virement reçu du montant TTC d'une facture non payée. Le résultat n'est
// qu'une suggestion : l'utilisateur confirme dans le dashboard.

function variantes(montant: number): string[] {
  const [ent, dec] = montant.toFixed(2).split(".");
  const milliers = ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const v = new Set([`"${milliers},${dec}"`, `"${ent},${dec}"`, `"${ent}.${dec}"`]);
  if (dec === "00") {
    v.add(`"${milliers} €"`);
    v.add(`"${ent} €"`);
  }
  return [...v];
}

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const accessToken = (session as { accessToken?: string } | null)?.accessToken;
  if (!accessToken) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const montants = (new URL(req.url).searchParams.get("montants") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(0, 12);
  if (montants.length === 0) return NextResponse.json({ resultats: [] });

  const auth = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
  auth.setCredentials({ access_token: accessToken });
  const gmail = google.gmail({ version: "v1", auth });

  try {
    const resultats = await Promise.all(
      montants.map(async (montant) => {
        const q = `from:shine.fr -from:facture@shine.fr newer_than:180d (${variantes(montant).join(" OR ")})`;
        const list = await gmail.users.messages.list({ userId: "me", q, maxResults: 3 });
        const premier = list.data.messages?.[0];
        if (!premier?.id) return { montant, trouve: false as const };
        const msg = await gmail.users.messages.get({
          userId: "me",
          id: premier.id,
          format: "metadata",
          metadataHeaders: ["Subject"],
        });
        const sujet = msg.data.payload?.headers?.find((h) => h.name?.toLowerCase() === "subject")?.value ?? "";
        const date = msg.data.internalDate ? new Date(Number(msg.data.internalDate)) : null;
        return {
          montant,
          trouve: true as const,
          sujet,
          date: date ? date.toISOString().slice(0, 10) : null,
        };
      }),
    );
    return NextResponse.json({ resultats });
  } catch {
    return NextResponse.json({ error: "Lecture Gmail impossible" }, { status: 502 });
  }
}
