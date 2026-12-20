import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { API_URL } from "../../config";

interface Clinic {
  _id: string;
  name: string;
  slug: string;
  plan: "free" | "pro" | "premium";
  status: "trial" | "active" | "suspended" | "cancelled";
  trialEndsAt?: string;
  subscriptionEndsAt?: string;
  createdAt: string;
  usersCount: number;
  patientsCount: number;
}

const STATUS_STYLE: Record<Clinic["status"], string> = {
  trial: "bg-amber-100 text-amber-800",
  active: "bg-emerald-100 text-emerald-800",
  suspended: "bg-red-100 text-red-800",
  cancelled: "bg-gray-200 text-gray-700",
};

const fmt = (d?: string) => (d ? new Date(d).toLocaleDateString("fr-FR") : "—");

export default function Platform() {
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/platform/clinics`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Erreur");
      setClinics(data);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const update = async (id: string, patch: Partial<Clinic>) => {
    const res = await fetch(`${API_URL}/platform/clinics/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) return toast.error(data?.error || "Erreur");
    toast.success("Cabinet mis à jour");
    setClinics((cs) => cs.map((c) => (c._id === id ? { ...c, ...data.clinic } : c)));
  };

  const extend = (c: Clinic, days: number) => {
    const base = c.subscriptionEndsAt && new Date(c.subscriptionEndsAt) > new Date()
      ? new Date(c.subscriptionEndsAt)
      : new Date();
    base.setDate(base.getDate() + days);
    update(c._id, { status: "active", subscriptionEndsAt: base.toISOString() });
  };

  const logout = async () => {
    await fetch(`${API_URL}/auth/logout`, { method: "POST" });
    localStorage.clear();
    window.location.href = "/login";
  };

  const total = clinics.length;
  const active = clinics.filter((c) => c.status === "active").length;
  const trial = clinics.filter((c) => c.status === "trial").length;

  return (
    <div className="min-h-screen bg-gray-50 p-6" dir="ltr">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Cabinto — Plateforme</h1>
            <p className="text-sm text-gray-500">Gestion des cabinets abonnés</p>
          </div>
          <button onClick={logout} className="text-sm text-gray-600 hover:text-red-600">
            Déconnexion
          </button>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-6">
          {[
            ["Cabinets", total],
            ["Actifs (payants)", active],
            ["En essai", trial],
          ].map(([label, value]) => (
            <div key={label as string} className="bg-white rounded-xl border p-4">
              <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
              <div className="text-2xl font-bold text-gray-900 mt-1">{value}</div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="p-3">Cabinet</th>
                <th className="p-3">Statut</th>
                <th className="p-3">Plan</th>
                <th className="p-3 text-right">Utilisateurs</th>
                <th className="p-3 text-right">Patients</th>
                <th className="p-3">Fin essai / abonnement</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={7} className="p-6 text-center text-gray-400">Chargement…</td></tr>
              )}
              {!loading && clinics.length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-gray-400">Aucun cabinet</td></tr>
              )}
              {clinics.map((c) => (
                <tr key={c._id} className="border-t">
                  <td className="p-3">
                    <div className="font-medium text-gray-900">{c.name}</div>
                    <div className="text-xs text-gray-400">Créé le {fmt(c.createdAt)}</div>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[c.status]}`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="p-3">
                    <select
                      value={c.plan}
                      onChange={(e) => update(c._id, { plan: e.target.value as Clinic["plan"] })}
                      className="border rounded px-2 py-1"
                    >
                      <option value="free">free</option>
                      <option value="pro">pro</option>
                      <option value="premium">premium</option>
                    </select>
                  </td>
                  <td className="p-3 text-right tabular-nums">{c.usersCount}</td>
                  <td className="p-3 text-right tabular-nums">{c.patientsCount}</td>
                  <td className="p-3 text-gray-600">
                    {c.status === "trial" ? fmt(c.trialEndsAt) : fmt(c.subscriptionEndsAt)}
                  </td>
                  <td className="p-3 space-x-2 whitespace-nowrap">
                    <button onClick={() => extend(c, 30)} className="text-emerald-700 hover:underline">
                      +1 mois
                    </button>
                    <button onClick={() => extend(c, 365)} className="text-emerald-700 hover:underline">
                      +1 an
                    </button>
                    {c.status !== "suspended" ? (
                      <button onClick={() => update(c._id, { status: "suspended" })} className="text-red-600 hover:underline">
                        Suspendre
                      </button>
                    ) : (
                      <button onClick={() => update(c._id, { status: "active" })} className="text-blue-600 hover:underline">
                        Réactiver
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
