import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import multer from "multer";
import pdfParse from "pdf-parse";
import mammoth from "mammoth";
import { readFile, unlink } from "node:fs/promises";
import { extname, join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { GoogleGenAI } from "@google/genai";

const app = express();
const upload = multer({ dest: "uploads/", limits: { fileSize: 12 * 1024 * 1024 } });
const pgPool = new pg.Pool({ connectionString: process.env.POSTGRES_URL });
const ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2-preview";
const EMBEDDING_DIMENSIONS = Number(process.env.GEMINI_EMBEDDING_DIMENSIONS || 3072);

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: "*",
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.static(join(process.cwd(), "public")));

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    key: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

const userSchema = new mongoose.Schema(
  {
    name: String,
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company" },
  },
  { timestamps: true }
);

const chatSchema = new mongoose.Schema(
  {
    sessionId: { type: String, index: true },
    companyKey: { type: String, index: true },
    companyName: String,
    visitor: Object,
    messages: [
      {
        role: String,
        text: String,
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

const Company = mongoose.model("Company", companySchema);
const User = mongoose.model("User", userSchema);
const Chat = mongoose.model("Chat", chatSchema);

function signToken(user) {
  return jwt.sign({ userId: user._id.toString() }, JWT_SECRET, { expiresIn: "7d" });
}

function cleanKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function auth(req, res, next) {
  try {
    const token = req.headers.authorization?.replace("Bearer ", "");
    if (!token) return res.status(401).json({ error: "Missing token" });

    const payload = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(payload.userId).populate("companyId");
    if (!user) return res.status(401).json({ error: "Invalid token" });

    req.user = user;
    req.company = user.companyId;
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
}

function chunkText(text) {
  const normalized = text.replace(/\s+/g, " ").trim();
  const chunks = [];
  const size = 1400;
  const overlap = 180;

  for (let start = 0; start < normalized.length; start += size - overlap) {
    const chunk = normalized.slice(start, start + size).trim();
    if (chunk.length > 80) chunks.push(chunk);
  }

  return chunks;
}

async function extractText(file) {
  const extension = extname(file.originalname).toLowerCase();
  const buffer = await readFile(file.path);

  if (extension === ".pdf") {
    const parsed = await pdfParse(buffer);
    return parsed.text;
  }

  if (extension === ".docx") {
    const parsed = await mammoth.extractRawText({ buffer });
    return parsed.value;
  }

  return buffer.toString("utf8");
}

function readEmbeddingValues(item, label) {
  const values = item?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error(`Gemini embedding missing for ${label}. Check GOOGLE_API_KEY and GEMINI_EMBEDDING_MODEL.`);
  }

  if (values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`Gemini returned ${values.length} dimensions for ${label}, expected ${EMBEDDING_DIMENSIONS}.`);
  }

  return values;
}

async function embedOne(content, index) {
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: [content],
    config: { outputDimensionality: EMBEDDING_DIMENSIONS },
  });

  return readEmbeddingValues(response.embeddings?.[0], `item ${index + 1}`);
}

async function embed(contents) {
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents,
    config: { outputDimensionality: EMBEDDING_DIMENSIONS },
  });

  if (response.embeddings?.length === contents.length) {
    return response.embeddings.map((item, index) => readEmbeddingValues(item, `item ${index + 1}`));
  }

  const embeddings = [];
  for (let index = 0; index < contents.length; index += 1) {
    embeddings.push(await embedOne(contents[index], index));
  }

  return embeddings;
}

function vectorSql(values) {
  if (!Array.isArray(values)) {
    throw new Error("Cannot write empty embedding to vector database.");
  }

  return `[${values.join(",")}]`;
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "insurance-chatbot" });
});

app.post("/api/signup", async (req, res) => {
  try {
    const { name, email, password, companyName, companyKey } = req.body;
    if (!email || !password || !companyName) {
      return res.status(400).json({ error: "name, email, password and companyName are required" });
    }

    const key = cleanKey(companyKey || companyName);
    const company = await Company.create({ name: companyName, key });
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, passwordHash, companyId: company._id });

    res.status(201).json({
      token: signToken(user),
      company: { id: company._id, name: company.name, key: company.key },
    });
  } catch (error) {
    res.status(400).json({ error: error.code === 11000 ? "Email or company key already exists" : error.message });
  }
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).populate("companyId");
  if (!user || !(await bcrypt.compare(password || "", user.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  res.json({
    token: signToken(user),
    company: { id: user.companyId._id, name: user.companyId.name, key: user.companyId.key },
    user: { name: user.name, email: user.email },
  });
});

app.get("/api/me", auth, (req, res) => {
  res.json({
    user: { name: req.user.name, email: req.user.email },
    company: { id: req.company._id, name: req.company.name, key: req.company.key },
  });
});

app.post("/api/documents", auth, upload.single("document"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Upload a document file" });

  try {
    const text = await extractText(req.file);
    const chunks = chunkText(text);
    if (!chunks.length) return res.status(400).json({ error: "Document has no readable text" });

    const embeddings = await embed(chunks);
    const client = await pgPool.connect();

    try {
      await client.query("BEGIN");
      for (let index = 0; index < chunks.length; index += 1) {
        await client.query(
          `INSERT INTO document_chunks
           (company_key, company_name, source_name, chunk_index, content, embedding)
           VALUES ($1, $2, $3, $4, $5, $6::halfvec)`,
          [
            req.company.key,
            req.company.name,
            req.file.originalname,
            index,
            chunks[index],
            vectorSql(embeddings[index]),
          ]
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    res.json({ uploaded: req.file.originalname, chunks: chunks.length });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await unlink(req.file.path).catch(() => {});
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const { companyKey, message, sessionId = randomUUID(), visitor = {} } = req.body;
    if (!companyKey || !message) return res.status(400).json({ error: "companyKey and message are required" });

    const company = await Company.findOne({ key: cleanKey(companyKey) });
    if (!company) return res.status(404).json({ error: "Unknown company key" });

    const [questionEmbedding] = await embed([message]);
    const { rows } = await pgPool.query(
      `SELECT source_name, content, 1 - (embedding <=> $1::halfvec) AS score
       FROM document_chunks
       WHERE company_key = $2
       ORDER BY embedding <=> $1::halfvec
       LIMIT 5`,
      [vectorSql(questionEmbedding), company.key]
    );

    const context = rows
      .map((row, index) => `Source ${index + 1}: ${row.source_name}\n${row.content}`)
      .join("\n\n");

    const prompt = `You are an insurance support chatbot for ${company.name}.
Answer only from the provided document context. If the answer is not available, say that the uploaded documents do not contain that information and ask the customer to contact support.
Keep the answer short, clear, and suitable for a customer.

Context:
${context || "No matching document context found."}

Customer question:
${message}`;

    const gemini = await ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt });
    const answer = gemini.text || "I could not generate an answer right now.";

    const chat = await Chat.findOneAndUpdate(
      { sessionId, companyKey: company.key },
      {
        $setOnInsert: { companyName: company.name, visitor },
        $push: {
          messages: {
            $each: [
              { role: "customer", text: message },
              { role: "bot", text: answer },
            ],
          },
        },
      },
      { new: true, upsert: true }
    );

    res.json({
      sessionId: chat.sessionId,
      answer,
      sources: rows.map((row) => ({ sourceName: row.source_name, score: Number(row.score).toFixed(3) })),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/chats", auth, async (req, res) => {
  const chats = await Chat.find({ companyKey: req.company.key }).sort({ updatedAt: -1 }).limit(50);
  res.json({ chats });
});

await mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/insurance_chatbot");
await pgPool.query("SELECT 1");

app.listen(PORT, () => {
  console.log(`Insurance chatbot API running on http://localhost:${PORT}`);
});
