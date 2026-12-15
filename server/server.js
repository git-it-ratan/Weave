const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const { Server } = require("socket.io");
require("dotenv").config();

const app = express();

const PORT = process.env.PORT || 5000;

const http = require("http");

app.use(cors({
    origin: [
        "http://localhost:5173",
        "https://YOUR-VERCEL-URL.vercel.app"
    ]
}));
app.use(express.json());

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
    ssl: process.env.DB_SSL === "true"
        ? { rejectUnauthorized: false }
        : false
});

app.get("/", (req, res) => {
    res.send("Weave backend is running!");
});

app.get("/api/documents", async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM documents ORDER BY id"
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({
            error: "Failed to fetch documents"
        });
    }
});

app.post("/api/documents", async (req, res) => {
    try {
        const result = await pool.query(
            `INSERT INTO documents (title, content)
             VALUES ($1, $2)
             RETURNING *`,
            ["Untitled Document", ""]
        );

        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({
            error: "Failed to create document"
        });
    }
});

app.put("/api/documents/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { content, version } = req.body;

        console.log("PUT received:", content);
        console.log("Client version:", version);

        const result = await pool.query(
            `UPDATE documents
            SET content = $1, version = version + 1, updated_at = CURRENT_TIMESTAMP
            WHERE id = $2 AND version = $3
            RETURNING *`,
            [content, id, version]
        );

        if (result.rows.length === 0) {
            const documentExists = await pool.query(
                "SELECT id FROM documents WHERE id = $1",
                [id]
            );

            if (documentExists.rows.length === 0) {
                return res.status(404).json({
                    error: "Document not found"
                });
            }

            return res.status(409).json({
                error: "Document version conflict. Please refresh and try again."
            });
        }

        const savedDocument = result.rows[0];

        io.to(`document-${id}`).emit("documentSaved", {
            documentId: savedDocument.id,
            content: savedDocument.content,
            version: savedDocument.version,
            updatedAt: savedDocument.updated_at
        });

        res.json(savedDocument);

    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({
            error: "Failed to update document"
        });
    }
});

app.patch("/api/documents/:id/title", async (req, res) => {
    try {
        const { id } = req.params;
        const { title } = req.body;

        const result = await pool.query(
            `UPDATE documents
            SET title = $1
            WHERE id = $2
            RETURNING *`,
            [title, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Document not found"
            });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({
            error: "Failed to update document"
        });
    }
});

app.delete("/api/documents/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(
            `DELETE FROM documents
             WHERE id = $1
             RETURNING *`,
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Document not found"
            });
        }

        res.json({
            message: "Document deleted successfully",
            document: result.rows[0]
        });
    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({
            error: "Failed to delete document"
        });
    }
});

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: [
            "http://localhost:5173",
            "https://YOUR-VERCEL-URL.vercel.app"
        ]
    }
});

io.on("connection", (socket) => {
    console.log("A user connected: ", socket.id);
    socket.on("documentChanged", (data) => {
        console.log("Document Changed:", data);
        console.log("Client version:", data.version);

        socket.to(`document-${data.documentId}`).emit(
            "documentChanged",
            data
        );
    });

    socket.on("joinDocument", (documentId) => {
        if (socket.currentDocument) {
            socket.leave(`document-${socket.currentDocument}`);
        }

        socket.join(`document-${documentId}`);

        socket.currentDocument = documentId;

        console.log(
            `${socket.id} joined document-${documentId}`
        );
    });

    socket.on("disconnect", () => {
        console.log("A user disconnected:", socket.id);
    });
});

server.listen(PORT, () => {
    console.log(`Weave is running on http://localhost:${PORT}`);
});