import type { Request, Response } from "express";
import mongoose from "mongoose";
import Clinic from "../models/Clinic";
import User from "../models/User";
import Patient from "../models/Patient";

/** Liste des cabinets avec quelques compteurs (super-admin). */
export async function listClinics(_req: Request, res: Response) {
  try {
    const clinics = await Clinic.find().sort({ createdAt: -1 }).lean();
    const [users, patients] = await Promise.all([
      User.aggregate([{ $group: { _id: "$clinicId", n: { $sum: 1 } } }]),
      Patient.aggregate([{ $group: { _id: "$clinicId", n: { $sum: 1 } } }]),
    ]);
    const count = (rows: any[], id: any) =>
      rows.find((r) => String(r._id) === String(id))?.n || 0;

    return res.json(
      clinics.map((c) => ({
        ...c,
        usersCount: count(users, c._id),
        patientsCount: count(patients, c._id),
      }))
    );
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Erreur lors du chargement des cabinets" });
  }
}

/** Modifier statut / plan / dates d'abonnement d'un cabinet. */
export async function updateClinic(req: Request, res: Response) {
  try {
    const id = String(req.params.id);
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Identifiant invalide" });
    }
    const { status, plan, trialEndsAt, subscriptionEndsAt, name } = req.body;
    const update: any = {};
    if (status !== undefined) update.status = status;
    if (plan !== undefined) update.plan = plan;
    if (trialEndsAt !== undefined) update.trialEndsAt = trialEndsAt;
    if (subscriptionEndsAt !== undefined) update.subscriptionEndsAt = subscriptionEndsAt;
    if (name !== undefined) update.name = name;

    const clinic = await Clinic.findByIdAndUpdate(id, update, {
      new: true,
      runValidators: true,
    });
    if (!clinic) return res.status(404).json({ error: "Cabinet introuvable" });
    return res.json({ success: "Cabinet mis à jour", clinic });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Erreur lors de la mise à jour du cabinet" });
  }
}
