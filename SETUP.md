# Tripsyc – run it in VS Code (no Docker, no PostgreSQL)

The database is a single file inside the project: `backend/database/tripsyc.db`.
You only need Node.js (LTS 20 or 22) from https://nodejs.org

## First time
Open the Tripsyc folder in VS Code, open the terminal (Ctrl+`) and run:

    cd backend
    npm install
    npm run db:setup
    npm start

(or: Ctrl+Shift+P → Tasks: Run Task → "Tripsyc: First-time setup and start")

## Every other time
    cd backend
    npm start

Then open http://localhost:5000/login.html  (not Live Server, not by double-clicking a file).
Check http://localhost:5000/api/health/ready – it should say "connected".

## Start with an empty database again
    npm run db:reset

## Chatbot
It works with the built-in travel guide. To add a real AI provider, put your key in
`backend/.env` as AI_PROVIDER_API_KEY=... and restart.
