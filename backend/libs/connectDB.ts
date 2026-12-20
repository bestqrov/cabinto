import mongoose from "mongoose";

const RETRY_DELAY_MS = 10_000;

/**
 * Connexion à MongoDB avec nouvelles tentatives : si Atlas refuse au démarrage
 * (IP non autorisée, réseau…), on réessaie toutes les 10 s au lieu d'abandonner.
 */
export async function connecDB(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL n'est pas défini");
    return;
  }
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(process.env.DATABASE_URL, { serverSelectionTimeoutMS: 15000 });
      console.log("Database Connected");
      return;
    } catch (error) {
      console.error(`❌ Database Fail (tentative ${attempt}) :`, (error as Error)?.message || error);
      console.error("   Vérifiez DATABASE_URL et l'accès réseau (IP du VPS) dans MongoDB Atlas.");
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }
}
