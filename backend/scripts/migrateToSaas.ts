/**
 * Migration mono-cabinet -> SaaS multi-cabinets.
 *
 * 1. Crée un cabinet par défaut (s'il n'existe pas)
 * 2. Rattache tous les documents existants sans clinicId à ce cabinet
 * 3. Supprime les anciens index uniques globaux et crée les index par cabinet
 * 4. (optionnel) Crée le compte SuperAdmin de la plateforme
 *
 * Usage :
 *   DEFAULT_CLINIC_NAME="Cabinet ..." \
 *   SUPERADMIN_EMAIL=... SUPERADMIN_PASSWORD=... \
 *   bun run scripts/migrateToSaas.ts
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import Clinic from "../models/Clinic";
import User from "../models/User";
import Patient from "../models/Patient";
import Appointment from "../models/Appointment";
import Facture from "../models/Facture";
import FeuilleDeSoins from "../models/FeuilleSoin";
import Invoice from "../models/Invoice";
import MedicalFile from "../models/MedicalFile";
import Notification from "../models/Notification";
import Ordonnance from "../models/Ordonnance";
import Personnel from "../models/Personnel";
import Prescription from "../models/Prescription";
import Settings from "../models/Settings";
import Supplier from "../models/Supplier";
import Inventory from "../models/inventory";

dotenv.config();

const TENANT_MODELS: mongoose.Model<any>[] = [
  User, Patient, Appointment, Facture, FeuilleDeSoins, Invoice, MedicalFile,
  Notification, Ordonnance, Personnel, Prescription, Settings, Supplier, Inventory,
];

// anciens index uniques globaux à remplacer par des index (clinicId, champ)
const OLD_UNIQUE_INDEXES: [mongoose.Model<any>, string][] = [
  [Facture, "numeroFacture_1"],
  [Personnel, "cin_1"],
  [Personnel, "email_1"],
  [Supplier, "email_1"],
];

async function main() {
  await mongoose.connect(process.env.DATABASE_URL as string);
  console.log("✔ Connecté");

  let clinic = await Clinic.findOne().sort({ createdAt: 1 });
  if (!clinic) {
    const settings: any = await Settings.collection.findOne({});
    const admin: any = await User.collection.findOne({ role: "Admin" });
    clinic = await Clinic.create({
      name: process.env.DEFAULT_CLINIC_NAME || settings?.name || "Cabinet principal",
      slug: "cabinet-principal",
      status: "active",
      plan: "pro",
      owner: admin?._id,
    });
    console.log(`✔ Cabinet par défaut créé : ${clinic.name} (${clinic._id})`);
  } else {
    console.log(`• Cabinet existant utilisé : ${clinic.name} (${clinic._id})`);
  }

  for (const Model of TENANT_MODELS) {
    const filter: any = { clinicId: { $exists: false } };
    if (Model === User) filter.role = { $ne: "SuperAdmin" };
    const r = await Model.collection.updateMany(filter, {
      $set: { clinicId: clinic._id },
    });
    console.log(`✔ ${Model.modelName}: ${r.modifiedCount} document(s) rattaché(s)`);
  }

  // Un seul document Settings par cabinet
  const settingsCount = await Settings.collection.countDocuments({ clinicId: clinic._id });
  if (settingsCount > 1) {
    console.warn(`⚠ ${settingsCount} documents Settings pour ce cabinet : seul le premier sera utilisé.`);
  }

  for (const [Model, name] of OLD_UNIQUE_INDEXES) {
    try {
      await Model.collection.dropIndex(name);
      console.log(`✔ Index supprimé : ${Model.modelName}.${name}`);
    } catch {
      /* déjà absent */
    }
  }
  for (const Model of [...TENANT_MODELS, Clinic]) {
    await Model.syncIndexes();
  }
  console.log("✔ Index synchronisés");

  const { SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD } = process.env;
  if (SUPERADMIN_EMAIL && SUPERADMIN_PASSWORD) {
    const email = SUPERADMIN_EMAIL.toLowerCase().trim();
    const exists = await User.collection.findOne({ email });
    if (!exists) {
      await User.collection.insertOne({
        fullname: "Super Admin",
        email,
        password: await bcrypt.hash(SUPERADMIN_PASSWORD, 12),
        role: "SuperAdmin",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      console.log(`✔ SuperAdmin créé : ${email}`);
    } else {
      console.log(`• ${email} existe déjà (non modifié)`);
    }
  }

  await mongoose.disconnect();
  console.log("✅ Migration terminée");
}

main().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect();
  process.exit(1);
});
