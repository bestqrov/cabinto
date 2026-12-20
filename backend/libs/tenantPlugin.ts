import mongoose, { Schema } from "mongoose";
import { getClinicId } from "./tenantContext";

/**
 * Isolation multi-tenant :
 * - ajoute le champ clinicId à chaque document
 * - filtre automatiquement toutes les requêtes par la clinique courante
 * - force clinicId à la création et empêche sa modification
 * Hors contexte (scripts, cron), aucun filtre n'est appliqué.
 */
const QUERY_OPS = [
  "find",
  "findOne",
  "countDocuments",
  "distinct",
  "findOneAndUpdate",
  "findOneAndDelete",
  "findOneAndReplace",
  "updateOne",
  "updateMany",
  "replaceOne",
  "deleteOne",
  "deleteMany",
] as const;

export function tenantPlugin(schema: Schema) {
  schema.add({
    clinicId: {
      type: Schema.Types.ObjectId,
      ref: "Clinic",
      index: true,
    },
  });

  for (const op of QUERY_OPS) {
    schema.pre(op as any, { document: false, query: true }, function (this: any) {
      const clinicId = getClinicId();
      if (!clinicId) return;
      this.where({ clinicId });
      const update = this.getUpdate?.();
      if (update) {
        delete update.clinicId;
        if (update.$set) delete update.$set.clinicId;
        if (update.$unset) delete update.$unset.clinicId;
      }
    });
  }

  schema.pre("save", function (this: any) {
    const clinicId = getClinicId();
    if (clinicId) {
      this.clinicId = clinicId;
    } else if (!this.isNew && this.isModified("clinicId")) {
      // jamais de déplacement silencieux entre cliniques
      this.invalidate("clinicId", "clinicId ne peut pas être modifié");
    }
  });

  schema.pre("insertMany", function (...args: any[]) {
    const clinicId = getClinicId();
    const docs = args.find(Array.isArray);
    if (clinicId && docs) {
      for (const d of docs) d.clinicId = clinicId;
    }
  });

  schema.pre("aggregate", function (this: any) {
    const clinicId = getClinicId();
    if (!clinicId) return;
    this.pipeline().unshift({
      $match: { clinicId: new mongoose.Types.ObjectId(clinicId) },
    });
  });
}
