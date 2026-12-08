<<<<<<< HEAD
# TRIPSYC

**Plan trips together, without the group-chat chaos.**

TRIPSYC is a travel planning web app for organizing trips, coordinating with travel companions, keeping track of costs, finding stays, and saving trip memories in one place.

## Features

- **Accounts and sessions:** Register, sign in, and keep your account protected by a persistent session.
- **Trip planning:** Create trips with destinations, dates, budgets, companions, itineraries, ideas, polls, tasks, and packing lists.
- **Smart trip planner:** Generate three plan styles (budget-friendly, luxury, eco-friendly) from your destination, dates, group size, budget, transport, and interests; view day-by-day suggestions and save the chosen plan to My Trips.
- **Trip history and exports:** Filter upcoming and previous trips, edit or delete trips, and print a saved smart itinerary or choose Save as PDF in your browser.
- **Expense tracking:** Record trip expenses and review the trip budget.
- **Stay finder:** Search accommodation options, compare estimated prices by number of nights, and save stays to a trip.
- **Travel memories:** Create trip albums, upload photos and videos, and manage captions.
- **Explore:** Browse destination ideas and plan a new trip.
- **Travel guide chat:** Use the built-in guide; an optional OpenAI-compatible provider can be configured for assistant replies.
- **Responsive interface:** Use the app on desktop, tablet, and mobile-sized screens.
- **Light and dark themes:** Switch themes from the navigation bar; your choice is saved in this browser.

## Tech stack

- HTML, CSS, and JavaScript frontend
- Node.js and Express API
- SQLite database managed with Prisma
- `better-sqlite3` Prisma adapter
- `bcryptjs` password hashing and HTTP-only session cookies

## Requirements

- Node.js **20.19 or newer** (Node.js 20 or 22 LTS recommended)
- npm (included with Node.js)

No Docker, MongoDB, PostgreSQL, or separate frontend server is needed for local development. This supplied project uses SQLite; Phase 1 adds an optional planner-data column to the existing `Trip` table.

## Run locally

1. Clone the repository and open its root folder in VS Code.
2. In the VS Code terminal, install and initialize the backend:

   ```powershell
   cd backend
   npm install
   npm run db:setup
   npm start
   ```

3. Open [http://localhost:5000](http://localhost:5000) in your browser. The backend serves both the frontend and API.

The database is created at `backend/database/tripsyc.db`. On later runs, start the app with:

```powershell
cd backend
npm start
```

Check server health at [http://localhost:5000/api/health](http://localhost:5000/api/health) and database readiness at [http://localhost:5000/api/health/ready](http://localhost:5000/api/health/ready).

> `npm run db:reset` deletes and recreates the local database. Use it only when you intend to erase local app data.

## Configuration

The app has defaults for local development. To customize backend settings, copy `backend/.env.example` to `backend/.env` and edit it. Keep `backend/.env` private and do not commit it.

With `AI_PROVIDER_API_KEY` left blank, TRIPSYC uses its built-in travel guide and returns clearly labeled guided planner estimates. To enable model-generated itinerary options and assistant replies, configure a compatible provider on the backend. Provider keys are never included in frontend code.

| Variable | Purpose |
| --- | --- |
| `PORT` | Backend port; defaults to `5000`. |
| `NODE_ENV` | Runtime environment; defaults to `development`. |
| `SESSION_COOKIE_NAME` | Name for the authentication session cookie. |
| `COOKIE_SECURE` | Set to `true` when serving over HTTPS. |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins when frontend and API are hosted separately. |
| `AI_PROVIDER_API_KEY` | Optional server-only key for AI chat and itinerary generation. Leave blank to use the built-in guide and labeled guided planning estimates. |
| `AI_PROVIDER_BASE_URL` | Optional provider API base URL. |
| `AI_PROVIDER_MODEL` | Optional model name supported by that provider. |

Never put API keys in frontend JavaScript or commit them to GitHub.

## Tests and useful commands

Run the backend test suite:

```powershell
cd backend
npm test
```

Other backend commands:

```powershell
npm run db:generate  # Generate the Prisma client
npm run db:setup     # Generate client, create/update SQLite schema, seed data
npm run db:seed      # Seed destination catalogue data
npm run db:studio    # Open Prisma Studio
```

## API overview

The API is served from `/api` on the same origin as the app. Most user and trip data endpoints require a signed-in session.

- Authentication: `/api/auth` — register, login, current session, logout
- Smart planner: `POST /api/planner/generate` — generate budget, luxury, and eco-friendly plan options (signed-in session required)
- Profile and saved app state: `/api/profile`, `/api/state`
- Trips: `/api/trips` — trip CRUD and joining by invite code
- Itinerary and expenses: `/api/trips/:tripId/itinerary`, `/api/trips/:tripId/expenses`
- Travel details and saved stays: `/api/trips/:tripId/travel-details`, `/api/stays`
- Memories: `/api/memories` — albums and uploaded media
- Destinations: `/api/destinations`
- Chat: `/api/chat`
- Health: `/api/health`, `/api/health/ready`

## Trip invitation email setup

Trip invitations are sent through Resend from the backend. Set `RESEND_API_KEY` to a Resend API key, `EMAIL_FROM` to a sender address verified with Resend, and `APP_BASE_URL` to the public root URL of this app in `backend/.env`. For local use, `APP_BASE_URL=http://localhost:5000` is sufficient. Keep the API key in the backend environment only. An invitation is reported as successful only after Resend accepts it; a Resend acceptance confirms provider handoff, not final inbox delivery.

## Data and privacy notes

- Passwords are stored as bcrypt hashes, never as plaintext.
- Session cookies are HTTP-only; session tokens are stored hashed in the database.
- The SQLite database and uploaded memory media are local runtime data. Back them up separately if needed.
- Do not commit `.env` files, database files, uploaded private media, or `node_modules` to a public repository.
- Planner costs, lodging suggestions, and emissions are estimates. Guided CO₂ estimates use an assumed route distance; no live prices, bookings, or schedules are checked.
- The optional external chat provider receives messages sent to it when configured. Review the provider's privacy and usage terms before enabling it.

## Project structure

```text
TRIPSYC/
├── backend/       # Express API, Prisma schema, database setup, and tests
├── assets/        # Static visual assets
├── data/          # Destination and frontend data
├── *.html         # Frontend pages
├── *.js           # Frontend application scripts
└── *.css          # Shared and page-specific styles
```

## License

No license has been added yet. Add a `LICENSE` file before granting others permission to reuse or distribute this project.
=======
# TripSyc
>>>>>>> 88dd097650f2355bc83da4082615cf183ba352a3
