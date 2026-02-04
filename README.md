# crm-immoconsult

Ein leichtgewichtiges CRM für ImmoConsult Immobilienmakler. Die Anwendung läuft rein im Browser, speichert Daten lokal im `localStorage` und bietet eine übersichtliche Pipeline, Aufgabenverwaltung, Objektübersicht und Kontaktliste.

## Start (Frontend)

```bash
python -m http.server 8000
```

Danach `http://localhost:8000` im Browser öffnen.

## Backend mit Datenbank & Login

Der Backend-Server nutzt SQLite, JWT-Login und eine Activity-Logik für Leads, Aufgaben, Kontakte und Objekte.

### Installation

```bash
npm install
npm run seed
npm start
```

Standardmäßig läuft der Server auf Port `3000`.

### Beispiel-Login

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@immoconsult.local","password":"admin123"}'
```

Das Token aus der Antwort wird als `Authorization: Bearer <TOKEN>` für weitere API-Calls verwendet.

### Wichtige Endpunkte (Auszug)

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET/POST/PUT/DELETE /api/leads`, `PATCH /api/leads/:id/status`, `POST /api/leads/:id/notes`, `PUT /api/leads/:id/tags`
- `GET/POST/PUT/DELETE /api/tasks`
- `GET/POST/PUT/DELETE /api/properties`
- `GET/POST/PUT/DELETE /api/clients`
- `GET /api/activities`

### Hinweise

- Die SQLite-Datenbank liegt unter `data/crm.sqlite`.
- Setze `JWT_SECRET` per `.env`, wenn du ein eigenes Secret verwenden möchtest.
