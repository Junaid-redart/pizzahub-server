# PizzaHub server

Express and TypeScript API for PizzaHub. Use Node 24 and npm ci.
Copy .env.example to .env locally. PORT defaults to 5000 and CLIENT_ORIGIN to http://localhost:3000.
Set MONGODB_URI privately to enable native MongoDB ping on GET /api/health.
An empty URI reports not_configured. An unreachable configured database returns 503.

Run npm run dev (Nodemon and tsx), npm run typecheck, npm run build and npm start (compiled server).
