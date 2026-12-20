import Appointment from "./models/Appointment";
import Notification from "./models/Notification";
import User from "./models/User";
import { runAsClinic } from "./libs/tenantContext";

/**
 * Tâche planifiée (hors requête HTTP, donc hors contexte tenant) :
 * on traite chaque rendez-vous dans le contexte de SA clinique et on
 * notifie les administrateurs de cette clinique uniquement.
 */
export async function checkUpcomingAppointments() {
  const now = new Date();
  const oneMinuteAgo = new Date(now.getTime() - 1 * 60 * 1000);
  const twoMinutesAgo = new Date(now.getTime() - 2 * 60 * 1000);

  const appointments: any[] = await Appointment.find({
    createdAt: { $gte: twoMinutesAgo, $lte: oneMinuteAgo },
    status: "قيد الأنتظار",
    clinicId: { $exists: true },
  })
    .populate("praticien", "_id name")
    .populate("patient", "name");

  for (const app of appointments) {
    const clinicId = String(app.clinicId);
    await runAsClinic(clinicId, async () => {
      const admins = await User.find({ role: "Admin" }).select("_id");
      const message = `تذكير: مضت دقيقة واحدة على إنشاء موعد مع ${
        app.patient?.name ?? ""
      } الساعة ${app.createdAt.toLocaleTimeString()}`;

      for (const admin of admins) {
        await Notification.create({
          user: admin._id,
          message,
          appointment: app._id,
        });
      }
    });
  }
}
