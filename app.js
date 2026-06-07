import express from "express";
import multer from "multer";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOADS_DIR = path.join(__dirname, "uploads");

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "text/html" || file.originalname.endsWith(".html")) {
      cb(null, true);
    } else {
      cb(new Error("Only HTML files are allowed"), false);
    }
  },
  limits: { fileSize: 5 * 1024 * 1024 },
});

const activeRoutes = new Map();

app.use(express.static(path.join(__dirname, "public")));

app.post("/api/upload", (req, res) => {
  upload.single("file")(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message });
    if (!req.file) return res.status(400).json({ success: false, error: "No file uploaded" });

  const durationHours = parseFloat(req.body.duration);
  const validDurations = [1, 5, 12, 24];
  if (!validDurations.includes(durationHours)) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({ success: false, error: "Invalid duration" });
  }

  const slug = crypto.randomBytes(6).toString("hex");
  const expiresAt = Date.now() + durationHours * 60 * 60 * 1000;
  const filePath = req.file.path;

  activeRoutes.set(slug, { filePath, expiresAt });

  const baseUrl = `${req.protocol}://${req.get("host")}`;
  const shareUrl = `${baseUrl}/share/${slug}`;

    res.json({ success: true, url: shareUrl, expiresAt });
  });
});

app.get("/share/:slug", (req, res) => {
  const { slug } = req.params;
  const route = activeRoutes.get(slug);

  if (!route) return res.status(404).send("<h1>404 — Link not found or expired.</h1>");
  if (Date.now() > route.expiresAt) {
    cleanupRoute(slug);
    return res.status(410).send("<h1>410 — This link has expired.</h1>");
  }

  res.sendFile(route.filePath);
});

function cleanupRoute(slug) {
  const route = activeRoutes.get(slug);
  if (!route) return;
  if (fs.existsSync(route.filePath)) {
    try { fs.unlinkSync(route.filePath); } catch {}
  }
  activeRoutes.delete(slug);
}

setInterval(() => {
  const now = Date.now();
  for (const [slug, route] of activeRoutes.entries()) {
    if (now > route.expiresAt) cleanupRoute(slug);
  }
}, 60 * 1000);

app.use((err, req, res, next) => {
  res.status(500).json({ success: false, error: err.message });
});

app.listen(PORT, () => {
  console.log(`Relius Cloud running at http://localhost:${PORT}`);
});
