# Weave

**A collaborative document workspace built for seamless writing and organization.**

Weave is a full-stack document management application designed to make writing and organizing documents simple and intuitive. It combines a rich-text editing experience with automatic saving, real-time synchronization, and version-based conflict detection.

**[Live Demo](https://git-it-ratan.github.io/Weave/)**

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
| Database | PostgreSQL (Neon) |
| Real-Time Communication | Socket.IO |
| Styling | CSS |
| Frontend Hosting | GitHub Pages |
| Backend Hosting | Render |

## Architecture

Weave uses a client-server architecture:

- **Frontend:** React handles the interface and rich-text editing experience. It is hosted on GitHub Pages.
- **Backend:** Express provides REST API endpoints for document operations and is hosted on Render.
- **Database:** PostgreSQL, hosted on Neon, stores documents and their version information.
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
DB_SSL=false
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
```

Create a `.env` file inside the `client` directory:

```env
VITE_API_URL=http://localhost:5000
```

Start the frontend:

```bash
npm run dev
```

Open the Vite development URL, usually:

`http://localhost:5173`

## Project Structure

```text
Weave/
├── .github/
│   └── workflows/
│       └── deploy.yml
├── client/
│   ├── src/
│   ├── public/
│   └── package.json
├── server/
│   ├── server.js
│   ├── .env
│   └── package.json
├── .gitignore
└── README.md
```

## Deployment

Weave is deployed using the following services:

- **GitHub Pages:** Hosts the React frontend.
- **Render:** Hosts the Express backend and Socket.IO server.
- **Neon:** Provides the hosted PostgreSQL database.

The frontend is automatically built and deployed through GitHub Actions whenever changes are pushed to the `main` branch.

## Project Status

Weave is deployed and its core features are implemented, including document management, rich-text editing, automatic saving, real-time synchronization, and version-based conflict recovery.

## Author

**Ratan**

GitHub: [@git-it-ratan](https://github.com/git-it-ratan)

Built with curiosity and a passion for creating useful software.