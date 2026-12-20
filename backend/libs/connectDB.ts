import mongoose from "mongoose";

export async function connecDB() {
  try {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL n'est pas défini");
    }
    await mongoose.connect(process.env.DATABASE_URL, { serverSelectionTimeoutMS: 15000 });
    console.log("Database Connected");
  } catch (error) {
    console.error("❌ Database Fail :", (error as Error)?.message || error);
    console.error("   Vérifiez DATABASE_URL et l'accès réseau (IP du VPS) dans MongoDB Atlas.");
  }
}
