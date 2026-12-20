import bcrypt from "bcryptjs";
import User from "../models/User";

/**
 * Crée le compte SuperAdmin de la plateforme au démarrage s'il n'existe pas.
 * Lit SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD (ou ADMIN_EMAIL / ADMIN_PASSWORD).
 * Ne modifie jamais un compte existant.
 */
export async function bootstrapSuperAdmin() {
  const email = (process.env.SUPERADMIN_EMAIL || process.env.ADMIN_EMAIL || "")
    .toLowerCase()
    .trim();
  const password = process.env.SUPERADMIN_PASSWORD || process.env.ADMIN_PASSWORD || "";

  if (!email || !password) {
    console.warn("⚠ SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD non définis : aucun super-admin créé");
    return;
  }
  if (password.length < 8) {
    console.warn("⚠ Mot de passe super-admin trop court (min. 8 caractères) : non créé");
    return;
  }

  const existing = await User.collection.findOne({ email });
  if (existing) {
    if (existing.role !== "SuperAdmin") {
      console.warn(`⚠ ${email} existe déjà avec le rôle ${existing.role} : non promu SuperAdmin`);
    }
    return;
  }

  await User.collection.insertOne({
    fullname: "Super Admin",
    email,
    password: await bcrypt.hash(password, 12),
    role: "SuperAdmin",
    avatar: "",
    cover: "",
    bio: "",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  console.log(`✔ SuperAdmin créé : ${email}`);
}
