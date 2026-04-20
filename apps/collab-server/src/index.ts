/**
 * Hocuspocus Collaboration Server
 *
 * Y.js tabanlı real-time collaboration sunucusu.
 * Tiptap editörü ile WebSocket üzerinden iletişim kurar.
 *
 * Pivot v3: Section-level real-time editing için.
 */

import "dotenv/config";
import { Server } from "@hocuspocus/server";
import { Redis } from "@hocuspocus/extension-redis";
import { Database } from "@hocuspocus/extension-database";
import pg from "pg";
import jwt from "jsonwebtoken";

const PORT = parseInt(process.env.PORT || "1234", 10);
const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379/0";
const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@localhost:5432/sustainability";
const HOCUSPOCUS_SECRET = process.env.HOCUSPOCUS_SECRET || "";

// PostgreSQL bağlantı havuzu
const pool = new pg.Pool({ connectionString: DATABASE_URL });

/**
 * Y.js document state'ini veritabanından yükler.
 * Document adı formatı: "section:{section_id}"
 */
async function loadDocument(documentName: string): Promise<Uint8Array | null> {
  try {
    const result = await pool.query(
      `SELECT yjs_state FROM collab_documents WHERE document_name = $1`,
      [documentName]
    );

    if (result.rows.length > 0 && result.rows[0].yjs_state) {
      console.log(`[load] Document yüklendi: ${documentName}`);
      return result.rows[0].yjs_state;
    }

    console.log(`[load] Yeni document: ${documentName}`);
    return null;
  } catch (error) {
    console.error(`[load] Hata: ${documentName}`, error);
    return null;
  }
}

/**
 * Y.js document state'ini veritabanına kaydeder.
 * UPSERT ile mevcut kayıt varsa günceller.
 */
async function storeDocument(
  documentName: string,
  state: Uint8Array
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO collab_documents (document_name, yjs_state, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (document_name)
       DO UPDATE SET yjs_state = $2, updated_at = NOW()`,
      [documentName, Buffer.from(state)]
    );

    console.log(`[store] Document kaydedildi: ${documentName}`);
  } catch (error) {
    console.error(`[store] Hata: ${documentName}`, error);
  }
}

// Hocuspocus server oluşturma
const extensions = [];

// Redis extension — multi-instance sync için
try {
  const redisUrl = new URL(REDIS_URL);
  extensions.push(
    new Redis({
      host: redisUrl.hostname,
      port: parseInt(redisUrl.port || "6379", 10),
    })
  );
  console.log(`Redis extension aktif: ${redisUrl.hostname}:${redisUrl.port}`);
} catch (error) {
  console.warn("Redis extension oluşturulamadı, tek instance mod:", error);
}

// Database extension — PostgreSQL persistence
extensions.push(
  new Database({
    fetch: async ({ documentName }) => {
      return loadDocument(documentName);
    },
    store: async ({ documentName, state }) => {
      await storeDocument(documentName, state);
    },
  })
);

const server = Server.configure({
  port: PORT,
  extensions,

  // JWT authentication
  async onAuthenticate(data) {
    if (!HOCUSPOCUS_SECRET) {
      // Secret boşsa dev modda herkes bağlanabilir
      console.log(
        `[auth] Dev mod — bağlantı kabul: ${data.documentName}`
      );
      return;
    }

    const token = data.token;
    if (!token) {
      throw new Error("Authentication token gerekli");
    }

    try {
      const decoded = jwt.verify(token, HOCUSPOCUS_SECRET) as {
        user_id: string;
        email: string;
        role: string;
      };

      console.log(
        `[auth] Kullanıcı bağlandı: ${decoded.email} -> ${data.documentName}`
      );

      // Context'e kullanıcı bilgisi ekle
      return {
        user: decoded,
      };
    } catch {
      throw new Error("Geçersiz token");
    }
  },

  // Bağlantı logları
  async onConnect(data) {
    console.log(
      `[connect] Bağlantı: ${data.documentName} (${data.socketId})`
    );
  },

  async onDisconnect(data) {
    console.log(
      `[disconnect] Ayrıldı: ${data.documentName} (${data.socketId})`
    );
  },
});

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("SIGTERM alındı, sunucu kapatılıyor...");
  await server.destroy();
  await pool.end();
  process.exit(0);
});

process.on("SIGINT", async () => {
  console.log("SIGINT alındı, sunucu kapatılıyor...");
  await server.destroy();
  await pool.end();
  process.exit(0);
});

// Sunucuyu başlat
server.listen().then(() => {
  console.log(`
╔══════════════════════════════════════════════╗
║  Hocuspocus Collaboration Server             ║
║  Port: ${PORT}                                  ║
║  Redis: ${REDIS_URL.substring(0, 30)}...      ║
║  Status: Hazır ✅                             ║
╚══════════════════════════════════════════════╝
  `);
});
