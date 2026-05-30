import dotenv from "dotenv";
dotenv.config({ override: true });

import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { Pool } from "pg";

import {
  products,
  categories,
  suppliers,
  reviews,
} from "./src/data";

// ================================
// DATABASE POOL (SAFE VERSION)
// ================================

let pool: Pool | null = null;

if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });

  pool.on("error", (err) => {
    console.error("🔥 Unexpected DB error:", err);
  });

  console.log("✅ Database pool initialized");
} else {
  console.log("⚠️ No DATABASE_URL found. Using mock data.");
}

// ================================
// DATABASE SETUP (NON-BLOCKING SAFE)
// ================================

async function setupDatabase() {
  if (!pool) return;

  try {
    console.log("🔄 Testing database connection...");

    await Promise.race([
      pool.query("SELECT 1"),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("DB timeout")), 8000)
      ),
    ]);

    console.log("✅ Database connected");

    // ========================
    // TABLE CREATION (SAFE)
    // ========================

    await pool.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id VARCHAR(255) PRIMARY KEY,
        "nameEn" VARCHAR(255),
        "nameFr" VARCHAR(255),
        "imageUrl" TEXT,
        icon VARCHAR(100)
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS suppliers (
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255),
        location VARCHAR(255),
        verified BOOLEAN,
        rating FLOAT
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS products (
        id VARCHAR(255) PRIMARY KEY,
        "nameEn" VARCHAR(255),
        "nameFr" VARCHAR(255),
        "descriptionEn" TEXT,
        "descriptionFr" TEXT,
        "priceFcfa" INTEGER,
        category VARCHAR(255),
        "imageUrl" TEXT,
        "supplierId" VARCHAR(255),
        "isFeatured" BOOLEAN,
        badges TEXT[],
        "imageUrls" TEXT[],
        "stockQuantity" INTEGER DEFAULT 0,
        "isTrending" BOOLEAN DEFAULT false,
        specifications JSONB
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id VARCHAR(255) PRIMARY KEY,
        author VARCHAR(255),
        "roleEn" VARCHAR(255),
        "roleFr" VARCHAR(255),
        "contentEn" TEXT,
        "contentFr" TEXT,
        rating FLOAT
      )
    `);

    // ========================
    // SEEDING (SAFE CHECK)
    // ========================

    const catCheck = await pool.query("SELECT COUNT(*) FROM categories");
    if (parseInt(catCheck.rows[0].count) === 0) {
      for (const c of categories) {
        await pool.query(
          `INSERT INTO categories (id, "nameEn", "nameFr", "imageUrl", icon)
           VALUES ($1,$2,$3,$4,$5)`,
          [c.id, c.nameEn, c.nameFr, c.imageUrl, c.icon]
        );
      }
    }

    const supCheck = await pool.query("SELECT COUNT(*) FROM suppliers");
    if (parseInt(supCheck.rows[0].count) === 0) {
      for (const s of suppliers) {
        await pool.query(
          `INSERT INTO suppliers (id, name, location, verified, rating)
           VALUES ($1,$2,$3,$4,$5)`,
          [s.id, s.name, s.location, s.verified, s.rating]
        );
      }
    }

    const prodCheck = await pool.query("SELECT COUNT(*) FROM products");
    if (parseInt(prodCheck.rows[0].count) === 0) {
      for (const p of products) {
        await pool.query(
          `INSERT INTO products (
            id, "nameEn", "nameFr", "descriptionEn", "descriptionFr",
            "priceFcfa", category, "imageUrl", "supplierId",
            "isFeatured", badges, "imageUrls",
            "stockQuantity", "isTrending", specifications
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [
            p.id,
            p.nameEn,
            p.nameFr,
            p.descriptionEn,
            p.descriptionFr,
            p.priceFcfa,
            p.category,
            p.imageUrl,
            p.supplierId,
            p.isFeatured || false,
            p.badges || [],
            p.imageUrls || [],
            p.stockQuantity || 0,
            p.isTrending || false,
            JSON.stringify(p.specifications || []),
          ]
        );
      }
    }

    const revCheck = await pool.query("SELECT COUNT(*) FROM reviews");
    if (parseInt(revCheck.rows[0].count) === 0) {
      for (const r of reviews) {
        await pool.query(
          `INSERT INTO reviews (
            id, author, "roleEn", "roleFr",
            "contentEn", "contentFr", rating
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            r.id,
            r.author,
            r.roleEn,
            r.roleFr,
            r.contentEn,
            r.contentFr,
            r.rating,
          ]
        );
      }
    }

    console.log("🚀 Database setup complete");
  } catch (err) {
    console.error("❌ DB setup failed (server still running):", err);
    pool = null;
  }
}

// ================================
// SERVER START (NON-BLOCKING DB)
// ================================

async function startServer() {
  setupDatabase().catch(console.error);

  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));

  const db = pool;

  // ========================
  // PRODUCTS API
  // ========================

  app.get("/api/products", async (_, res) => {
    if (!db) return res.json(products);

    try {
      const result = await db.query("SELECT * FROM products");
      res.json(result.rows);
    } catch {
      res.json(products);
    }
  });

  app.post("/api/products", async (req, res) => {
    const p = req.body;
    const id = `prod-${Date.now()}`;

    if (!db) return res.status(201).json({ id });

    try {
      await db.query(
        `INSERT INTO products (
          id,"nameEn","nameFr","descriptionEn","descriptionFr",
          "priceFcfa",category,"imageUrl","supplierId",
          "isFeatured",badges,"imageUrls",
          "stockQuantity","isTrending",specifications
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          id,
          p.nameEn,
          p.nameFr,
          p.descriptionEn,
          p.descriptionFr,
          p.priceFcfa,
          p.category,
          p.imageUrl,
          p.supplierId,
          p.isFeatured || false,
          p.badges || [],
          p.imageUrls || [],
          p.stockQuantity || 0,
          p.isTrending || false,
          JSON.stringify(p.specifications || []),
        ]
      );

      res.status(201).json({ id });
    } catch (err) {
      res.status(500).json({ error: "Create failed" });
    }
  });

  app.put("/api/products/:id", async (req, res) => {
    if (!db) return res.json({ success: true });

    try {
      const p = req.body;

      await db.query(
        `UPDATE products SET
          "nameEn"=$1,
          "nameFr"=$2,
          "descriptionEn"=$3,
          "descriptionFr"=$4,
          "priceFcfa"=$5,
          category=$6,
          "imageUrl"=$7,
          "supplierId"=$8,
          "isFeatured"=$9,
          badges=$10,
          "imageUrls"=$11,
          "stockQuantity"=$12,
          "isTrending"=$13,
          specifications=$14
        WHERE id=$15`,
        [
          p.nameEn,
          p.nameFr,
          p.descriptionEn,
          p.descriptionFr,
          p.priceFcfa,
          p.category,
          p.imageUrl,
          p.supplierId,
          p.isFeatured || false,
          p.badges || [],
          p.imageUrls || [],
          p.stockQuantity || 0,
          p.isTrending || false,
          JSON.stringify(p.specifications || []),
          req.params.id,
        ]
      );

      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Update failed" });
    }
  });

  app.delete("/api/products/:id", async (req, res) => {
    if (!db) return res.json({ success: true });

    try {
      await db.query("DELETE FROM products WHERE id=$1", [req.params.id]);
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Delete failed" });
    }
  });

  // ========================
  // CATEGORIES
  // ========================

  app.get("/api/categories", async (_, res) => {
    if (!db) return res.json(categories);

    try {
      const result = await db.query("SELECT * FROM categories");
      res.json(result.rows);
    } catch {
      res.json(categories);
    }
  });

  // ========================
  // SUPPLIERS
  // ========================

  app.get("/api/suppliers", async (_, res) => {
    if (!db) return res.json(suppliers);

    try {
      const result = await db.query("SELECT * FROM suppliers");
      res.json(result.rows);
    } catch {
      res.json(suppliers);
    }
  });

  // ========================
  // REVIEWS
  // ========================

  app.get("/api/reviews", async (_, res) => {
    if (!db) return res.json(reviews);

    try {
      const result = await db.query("SELECT * FROM reviews");
      res.json(result.rows);
    } catch {
      res.json(reviews);
    }
  });

  // ========================
  // VITE
  // ========================

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");

    app.use(express.static(distPath));

    app.get("*", (_, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Server running: http://localhost:${PORT}`);
  });
}

startServer().catch(console.error);