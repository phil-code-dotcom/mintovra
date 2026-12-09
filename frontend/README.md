# Pumpfun It Frontend

React + TypeScript frontend for the Pumpfun It launch-integrity investigation product.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

The development app runs at `http://localhost:5173`. Set `VITE_API_BASE_URL` to the Fastify backend origin, for example `http://localhost:3000`.

## Scripts

- `npm run dev` - start Vite
- `npm run build` - strict TypeScript check and production build
- `npm run lint` - lint the workspace
- `npm test` - run Vitest tests
- `npm run preview` - preview the production build

## API boundary

Network access is centralized in `src/lib/api.ts`. The frontend consumes the Fastify HTTP contract and validates responses with Zod. It does not access the database or backend internals.


Supported endpoints:



- `POST /api/v1/scans`
- `GET /api/v1/scans/:scanId`
- `GET /api/v1/scans`
- `GET /api/v1/scans/:scanId/report`

Environment variables containing `VITE_` are exposed to browser code. Never place provider keys or database credentials in them.
