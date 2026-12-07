# Routebook agent guide

Run commands from the repository root. Use Node.js 22.18 or newer. Start the local UI with `npm run dev`. Install build dependencies with `npm ci`. Run `npm test`, `npm run test:runtime`, and `npm run build` after changes.

## Code map

- `app/app.js` renders the interface. `app/data/itinerary.js` holds the six fictional days, meeting point and checklist. Provide at least one initial stop on the first day. Keep the ISO date, displayed date and weekday consistent.
- `app/itinerary-model.js` and `app/checklist-model.js` apply edits. Existing stops use day ID and original index as persistent keys. Existing checklist items use group ID and original label. Migrate stored edits when changing those keys for an existing deployment.
- `app/data/guide-catalog.js` shows a working guide binding. Add offline modules and locally licensed media to the asset build and `app/sw.js` shell list and bump the cache version when changing it.
- `app/sync.js` handles pending edits and conflicts. `backend/src/index.js` implements sessions, validators and versioned writes. Keep client and server data shapes aligned.
- `backend/src/places.js` handles optional Google Places calls. Keep service credentials on the Worker. Test against synthetic fixtures.
- `scripts/runtime-test.mjs` exercises the API with disposable users and an isolated D1 database. Local development and verification use no production accounts.
