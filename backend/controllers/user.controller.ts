import type { Request, Response } from "express";
import validator from "validator";
import User from "../models/User";
import Settings from "../models/Settings";
import bcrypt from "bcryptjs";
import { generateToken } from "../libs/token";
import cloudinary from "../libs/cloudinary";
import streamifier from "streamifier";
import mongoose from "mongoose";
import Clinic, { isClinicActive } from "../models/Clinic";
import { runAsClinic } from "../libs/tenantContext";

const STAFF_ROLES = ["Admin", "Dentist", "Receptionist"];

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function publicUser(u: any) {
  return {
    _id: u._id,
    fullname: u.fullname,
    email: u.email,
    role: u.role,
    avatar: u.avatar,
    cover: u.cover,
    bio: u.bio,
    specialization: u.specialization,
    permissions: u.permissions,
    clinicId: u.clinicId,
  };
}

function slugify(name: string) {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "cabinet"
  );
}

/**
 * Inscription publique d'un nouveau cabinet (tenant) + son administrateur.
 */
export async function registerClinic(req: Request, res: Response) {
  try {
    const { clinicName, specialite, fullname, email, password } = req.body;

    if (!clinicName || !fullname || !email || !password) {
      return res.status(400).json({ error: "Tous les champs sont requis" });
    }
    if (typeof email !== "string" || !validator.isEmail(email)) {
      return res.status(400).json({ error: "Email invalide" });
    }
    if (typeof password !== "string" || password.length < 8) {
      return res
        .status(400)
        .json({ error: "Le mot de passe doit contenir au moins 8 caractères" });
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (await User.findOne({ email: normalizedEmail })) {
      return res.status(409).json({ error: "Email déjà enregistré" });
    }

    let slug = slugify(String(clinicName));
    while (await Clinic.findOne({ slug })) {
      slug = `${slugify(String(clinicName))}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const trialDays = Number(process.env.TRIAL_DAYS || 14);
    const clinic = await Clinic.create({
      name: String(clinicName).trim(),
      slug,
      status: "trial",
      trialEndsAt: new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000),
    });

    const hashedPassword = await bcrypt.hash(password, 12);

    const admin = await runAsClinic(String(clinic._id), async () => {
      const user = await User.create({
        fullname,
        email: normalizedEmail,
        password: hashedPassword,
        role: "Admin",
        bio: "Hello User!",
      });
      await Settings.create({
        name: String(clinicName).trim(),
        specialite: specialite || "Chirurgie Dentaire",
        adminName: fullname,
        adminEmail: normalizedEmail,
        adminRole: "Admin",
      });
      return user;
    });

    clinic.owner = admin._id;
    await clinic.save();

    const token = generateToken({ _id: admin._id, role: admin.role });
    res.cookie("token", token, cookieOptions);

    return res.status(201).json({
      success: "Cabinet créé avec succès",
      user: publicUser(admin),
      clinic,
      token,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: "Erreur lors de la création du cabinet" });
  }
}

/**
 * Création d'un membre du personnel par l'administrateur du cabinet.
 * (route protégée : isAuthenticate + Admin)
 */
export async function register(req: Request, res: Response) {
  try {
    const { fullname, email, password, role, specialization, permissions } = req.body;

    switch (true) {
      case !fullname || !email || !password:
        return res.status(400).json({ error: "Tous les champs sont requis" });

      case typeof email !== "string" || !validator.isEmail(email):
        return res.status(400).json({ error: "Email invalide" });

      case typeof password !== "string" || password.length < 8:
        return res
          .status(400)
          .json({ error: "Le mot de passe doit contenir au moins 8 caractères" });
    }

    const normalizedEmail = email.toLowerCase().trim();
    // L'email reste unique sur toute la plateforme (connexion sans choix de cabinet)
    // collection brute : vérification hors filtre tenant
    const existsGlobally = await User.collection.findOne({ email: normalizedEmail });
    if (existsGlobally) {
      return res.status(409).json({ error: "Email déjà enregistré" });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const userRole = STAFF_ROLES.includes(role) ? role : "Receptionist";

    const newUser = await User.create({
      fullname,
      email: normalizedEmail,
      password: hashedPassword,
      role: userRole,
      specialization: specialization || undefined,
      permissions: permissions || undefined,
      bio: "Hello User!",
    });

    return res.status(201).json({
      success: "Compte créé avec succès",
      user: publicUser(newUser),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: "Erreur lors de la création du compte" });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body;

    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Tous les champs sont requis" });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ error: "Email ou mot de passe incorrect" });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ error: "Email ou mot de passe incorrect" });
    }

    let clinic: any = null;
    if (user.role !== "SuperAdmin") {
      const clinicId = (user as any).clinicId;
      clinic = clinicId ? await Clinic.findById(clinicId) : null;
      if (!clinic) {
        return res.status(403).json({ error: "Compte non rattaché à un cabinet" });
      }
      if (!isClinicActive(clinic)) {
        return res.status(402).json({
          error: "Abonnement expiré ou cabinet suspendu",
          code: "SUBSCRIPTION_INACTIVE",
        });
      }

      if (user.role === "Admin") {
        await runAsClinic(String(clinic._id), () =>
          Settings.findOneAndUpdate(
            {},
            {
              adminName: user.fullname,
              adminEmail: user.email,
              adminRole: user.role,
              adminPhoto: user.avatar || "",
            },
            { upsert: true, new: true }
          )
        );
      }
    }

    const token = generateToken({ _id: user._id, role: user.role });
    res.cookie("token", token, cookieOptions);

    return res.status(200).json({
      success: "Connexion réussie",
      user: publicUser(user),
      clinic,
      token,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: "Erreur lors de la connexion" });
  }
}

export async function me(req: Request, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: "Non autorisé" });
    }

    return res.status(200).json({
      _id: user._id,
      fullname: user.fullname,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      cover: user.cover,
      bio: user.bio,
      specialization: user.specialization,
      permissions: user.permissions,
      clinicId: user.clinicId,
      clinic: req.clinic || null,
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ error: "Erreur lors de l'affichage des données utilisateur" });
  }
}

export async function profileUser(req: Request, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: "Non autorisé" });
    }

    const files = req.files as {
      avatar?: Express.Multer.File[];
      cover?: Express.Multer.File[];
    };

    const avatarFile = files?.avatar?.[0];
    const coverFile = files?.cover?.[0];

    const updatedData: any = {};

    const extractPublicId = (url: string) => {
      const parts = url.split("/");
      const file = parts.pop()!;
      return file.split(".")[0];
    };

    const uploadToCloudinary = (file: Express.Multer.File, folder: string) => {
      return new Promise<any>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder },
          (err, result) => {
            if (err) reject(err);
            else resolve(result);
          }
        );
        streamifier.createReadStream(file.buffer).pipe(stream);
      });
    };

    if (avatarFile) {
      if (user.avatar && user.avatar.includes("res.cloudinary.com")) {
        const oldId = extractPublicId(user.avatar);
        await cloudinary.uploader.destroy(`users/avatars/${oldId}`);
      }

      const avatarUpload = await uploadToCloudinary(
        avatarFile,
        "users/avatars"
      );

      updatedData.avatar = avatarUpload.secure_url;
    }

    if (coverFile) {
      if (user.cover && user.cover.includes("res.cloudinary.com")) {
        const oldId = extractPublicId(user.cover);
        await cloudinary.uploader.destroy(`users/covers/${oldId}`);
      }

      const coverUpload = await uploadToCloudinary(coverFile, "users/covers");

      updatedData.cover = coverUpload.secure_url;
    }

    const updatedUser = await User.findByIdAndUpdate(user._id, updatedData, {
      new: true,
    }).select("-password");

    // Update Settings if user is Admin
    if (updatedUser && updatedUser.role === "Admin") {
      await Settings.findOneAndUpdate(
        {},
        {
          adminName: updatedUser.fullname,
          adminEmail: updatedUser.email,
          adminRole: updatedUser.role,
          adminPhoto: updatedUser.avatar || "",
        },
        { upsert: true, new: true }
      );
    }

    return res.status(200).json({
      success: "Profil mis à jour avec succès",
      user: updatedUser,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: "Erreur lors de la mise à jour du profil",
    });
  }
}

export async function editBio(req: Request, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(400).json({ error: "Non autorisé" });
    }

    const { bio } = req.body;
    if (!bio || typeof bio !== "string") {
      return res.status(400).json({ error: "Bio invalide" });
    }

    const updatedBio = await User.findOneAndUpdate(
      { _id: user._id },
      { bio },
      { new: true }
    ).select("-password");

    return res.status(200).json(updatedBio);
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: "Erreur lors de la mise à jour de la bio" });
  }
}

export async function getUsers(req: Request, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(400).json({ error: "Non autorisé" });
    }

    const { role } = req.query;

    let filter: any = {};
    if (role) {
      filter.role = role;
    }

    const users = await User.find(filter).select("-password").sort({ createdAt: -1 });

    return res.status(200).json(users);
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: "حدث خطأ اثناء جلب مستخدمين" });
  }
}

export async function getUserById(req: Request, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(400).json({ error: "غير مصرح بك" });
    }
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "معرف غير صالح" });
    }

    const userById = await User.findById(id).select("-password");
    if (!userById) {
      return res.status(404).json({ error: "مستخدم غير موجود" });
    }
    return res.status(200).json(userById);
  } catch (error) {
    console.log(error);
    return res
      .status(500)
      .json({ error: "حدث خطأ اثناء جلب مستخدم من خلال معرف" });
  }
}

export async function deleteUser(req: Request, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(400).json({ error: "غير مصرح بك" });
    }
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: "مستخدم غير موجود" });
    }
    const deleteUserById = await User.findByIdAndDelete(id);

    if (!deleteUserById) {
      return res.status(404).json({ error: "مستخدم غير موجود" });
    }
    return res.status(200).json({ success: "Utilisateur supprimé" });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      error: "حدث خطأ اثناء حذف مستخدم",
    });
  }
}

export async function updateUser(req: Request, res: Response) {
  try {
    const user = req.user;
    if (!user) {
      return res.status(400).json({ error: "غير مصرح بك" });
    }
    
    const { id } = req.params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: "مستخدم غير موجود" });
    }

    const { fullname, role, specialization, permissions } = req.body;
    if (role !== undefined && !STAFF_ROLES.includes(role)) {
      return res.status(400).json({ error: "Rôle invalide" });
    }

    const updatedUser = await User.findByIdAndUpdate(
      id,
      {
        fullname,
        role,
        specialization,
        permissions,
      },
      { new: true }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ error: "مستخدم غير موجود" });
    }

    return res.status(200).json({
      success: "تم تحديث المستخدم بنجاح",
      user: updatedUser,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      error: "حدث خطأ اثناء تحديث مستخدم",
    });
  }
}
