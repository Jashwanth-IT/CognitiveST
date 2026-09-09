# 🏥 Clinical Decision Support System (CDSS) — Monorepo

A full-stack, AI-powered Clinical Decision Support System built with a modern microservices architecture.

## Architecture Overview

```
cdss-monorepo/
├── backend/          # Node.js + Express + Mongoose (REST API & Auth)
├── ai-service/       # Python + FastAPI (ML inference & clinical reasoning)
├── frontend/         # React + Vite + Tailwind CSS (clinician dashboard)
├── docker-compose.yml
└── .env.example
```

## Services

| Service      | Technology              | Port  | Description                          |
|--------------|-------------------------|-------|--------------------------------------|
| `backend`    | Node.js + Express       | 5000  | Core API, auth, patient management   |
| `ai-service` | Python + FastAPI        | 8000  | ML inference, clinical NLP, alerts   |
| `frontend`   | React + Vite + Tailwind | 3000  | Clinician-facing dashboard           |
| `mongodb`    | MongoDB 7               | 27017 | Primary data store                   |

## Quick Start

### Prerequisites
- Docker & Docker Compose v2+
- Node.js 20+ (for local frontend dev)
- Python 3.11+ (for local ai-service dev)

### 1. Clone & Configure
```bash
cp .env.example .env
# Fill in secrets in .env
```

### 2. Run with Docker Compose
```bash
docker compose up --build
```

### 3. Access Services
- **Frontend:** http://localhost:3000
- **Backend API:** http://localhost:5000/api
- **AI Service Docs:** http://localhost:8000/docs
- **MongoDB:** mongodb://localhost:27017

## Development

### Backend (Node.js)
```bash
cd backend
npm install
npm run dev
```

### AI Service (Python)
```bash
cd ai-service
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### Frontend (React)
```bash
cd frontend
npm install
npm run dev
```

## Environment Variables

See [`.env.example`](.env.example) for all required variables.

## License

MIT — for educational and research purposes only. Not for clinical use without proper validation.
