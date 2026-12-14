# Weave

**A collaborative document workspace built for seamless writing and organization.**

Weave is a full-stack document management application designed to make writing and organizing documents simple and intuitive. It combines a rich-text editing experience with automatic saving, real-time synchronization, and version-based conflict detection.

## Features

- **Document Management** — Create, rename, select, and delete documents.
- **Rich Text Editing** — Format documents with headings, bold, italic, underline, strikethrough, lists, text alignment, and hyperlinks.
- **Automatic Saving** — Debounced autosaving automatically persists document changes.
- **Real-Time Synchronization** — Socket.IO communicates document updates between connected sessions.
- **Conflict Detection** — Version-based concurrency checks detect conflicting edits and prevent silent overwrites.
- **Conflict Recovery** — Preserve your draft or switch to the latest saved version when a conflict occurs.
- **Document Statistics** — View live word and character counts while editing.

## Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React 19, Vite 8 |
| Rich Text Editor | Tiptap 3 |
| Backend | Node.js, Express 5 |
| Database | PostgreSQL |
| Real-Time Communication | Socket.IO |
| Styling | CSS |

## Architecture

Weave uses a client-server architecture:

- **Frontend:** React handles the interface and rich-text editing experience.
- **Backend:** Express provides REST API endpoints for document operations.
- **Database:** PostgreSQL stores documents and their version information.
- **Real-Time Layer:** Socket.IO handles communication between connected clients.

## Getting Started

### Prerequisites

- Node.js and npm
- PostgreSQL
- Git

### 1. Clone the repository

```bash
git clone https://github.com/git-it-ratan/Weave.git
cd Weave
```

### 2. Set up the database

Create the PostgreSQL database:

```sql
CREATE DATABASE weave_db;
```

Connect to `weave_db` and create the documents table:

```sql
CREATE TABLE documents (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    content TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    version INTEGER DEFAULT 1
);
```

### 3. Configure the backend

Navigate to the server directory:

```bash
cd server
npm install
```

Create a `.env` file inside the `server` directory:

```env
DB_USER=postgres
DB_HOST=localhost
DB_NAME=weave_db
DB_PASSWORD=your_postgresql_password
DB_PORT=5432
```

Replace the database password with your local PostgreSQL password.

Start the backend:

```bash
npm run dev
```

The backend runs on `http://localhost:5000`.

### 4. Configure the frontend

Open another terminal from the project root:

```bash
cd client
npm install
npm run dev
```

Open the Vite development URL, usually:

`http://localhost:5173`

## Project Structure

```text
Weave/
├── client/
│   ├── src/
│   ├── public/
│   └── package.json
│
├── server/
│   ├── server.js
│   ├── .env
│   └── package.json
│
├── .gitignore
└── README.md
```

## Project Status

Weave is actively being developed. Core document management, rich-text editing, automatic saving, real-time synchronization, and conflict recovery are implemented.

Production deployment is planned.

## Author

**Ratan**

GitHub: [@git-it-ratan](https://github.com/git-it-ratan)

Built with curiosity and a passion for creating useful software.