# VehicleCare — Hybrid SQL + NoSQL Vehicle Service Record Management System

VehicleCare is a full-stack automotive service management web application built with **HTML, CSS, JavaScript**, **Python Flask**, **MySQL / TiDB Cloud**, and **MongoDB Atlas** (`pymongo`).

## Hybrid SQL + NoSQL Architecture

```text
VehicleCare Flask Application
    |
    |---- MySQL / TiDB Cloud (vehiclecare_db)
    |       |---- Vehicles
    |       |---- Mechanics
    |       |---- Services
    |
    |---- MongoDB Atlas (vehiclecare_nosql)
            |---- Service Notes (service_notes)
            |---- Activity Logs (activity_logs)
```

### Why MySQL / TiDB Cloud (Primary Relational Database)
- **Structured, relational entities**: `vehicles`, `mechanics`, and `services` have strict schemas, primary keys, foreign keys (`services.vehicle_id -> vehicles.vehicle_id`, `services.mechanic_id -> mechanics.mechanic_id`), and `UNIQUE` constraints (`registration_number`).
- **ACID integrity & aggregations**: Ensures accurate billing totals (`SUM(service_cost)`), counts (`COUNT(*)`), joins, and referential integrity.

### Why MongoDB Atlas (NoSQL Document Database)
- **Service Notes (`service_notes`)**: Technician complaints, diagnoses, work performed, parts replaced, and observations vary widely per repair and benefit from flexible JSON-like documents linked to MySQL via `service_id`.
- **Activity History (`activity_logs`)**: Append-only operational audit events (vehicle/service/note actions) naturally fit time-ordered event documents.
- **Graceful Degradation**: If MongoDB is unconfigured or temporarily unavailable, all MySQL/TiDB features continue working normally.

---

## Features

- **Dashboard & Analytics**: Live KPIs, monthly revenue & activity charts, service mix, and mechanic workload from MySQL/TiDB.
- **Vehicle, Service & Mechanic Management**: Full CRUD, search, filters, duplicate registration prevention, and non-negative cost validation.
- **Vehicle Service History**: Search by registration number for owner details, vertical service timeline, and total expenditure.
- **Service Notes (MongoDB)**: Add, view, filter, edit, and delete detailed diagnostic/repair notes validated against existing MySQL `service_id` records.
- **Activity History (MongoDB)**: Append-only timeline of workshop operations with newest-first ordering and entity-type filtering.

---

## API Endpoints

### Existing MySQL / TiDB Endpoints
- `GET /api/health` — MySQL & MongoDB health check
- `GET /api/dashboard` — Live KPIs, monthly revenue, breakdowns, recent activity
- `GET/POST /api/vehicles`, `PUT/DELETE /api/vehicles/<vehicle_id>`
- `GET/POST /api/mechanics`, `PUT/DELETE /api/mechanics/<mechanic_id>`
- `GET/POST /api/services`, `PUT/DELETE /api/services/<service_id>`
- `GET /api/history?registration_number=<reg>`

### New MongoDB Endpoints
- `GET /api/service-notes` — List notes (optional `?service_id=` or `?registration_number=`)
- `GET /api/service-notes/<service_id>` — Get notes for a specific SQL `service_id`
- `POST /api/service-notes` — Create a note (validates `service_id` exists in MySQL)
- `PUT /api/service-notes/<note_id>` — Update a note
- `DELETE /api/service-notes/<note_id>` — Delete a note
- `GET /api/activity-logs` — List append-only activity logs (optional `?type=vehicle|service|service_note&limit=50`)

---

## MongoDB Atlas Setup

1. Create a free cluster in [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**, create a database user with `readWrite` access to `vehiclecare_nosql`.
3. Under **Network Access**, allow your local IP (or `0.0.0.0/0` for Render).
4. Copy the Python driver connection string (`mongodb+srv://...`) and set `MONGODB_URI` and `MONGODB_DB_NAME=vehiclecare_nosql` in `.env` (never commit `.env`).

---

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `DB_HOST` | MySQL / TiDB host |
| `DB_PORT` | MySQL (`3306`) or TiDB (`4000`) port |
| `DB_USER` | SQL database username |
| `DB_PASSWORD` | SQL database password |
| `DB_NAME` | `vehiclecare_db` |
| `DB_SSL` | Set `true` for TiDB Cloud TLS |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | `vehiclecare_nosql` |
| `FLASK_DEBUG` | `True` locally, `False` in production |

---

## Local Setup & Run Instructions (Windows)

```powershell
cd D:\Downloads\carservice
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env with your SQL and MongoDB Atlas credentials
.\venv\Scripts\python.exe init_db.py
.\venv\Scripts\python.exe app.py
```

Open `http://127.0.0.1:5000` in your browser.

---

## Testing Instructions

1. Start the app (`.\venv\Scripts\python.exe app.py`) and verify the sidebar shows both `MySQL: vehiclecare_db` and `MongoDB: vehiclecare_nosql` (or `MongoDB: Not Configured` if `MONGODB_URI` is unset).
2. Verify existing Vehicle, Mechanic, Service CRUD, Dashboard, History, and Analytics continue working.
3. Open **Service Notes**, select a service record, save a note, edit it, and delete it.
4. Open **Activity History** and verify new actions appear at the top without edit/delete controls.

## Documentation
- [ER Diagram (Mermaid)](docs/er_diagram.md)
- [SQL Queries Documentation](docs/sql_queries.md)
- [Database Normalization (1NF, 2NF, 3NF)](docs/normalization.md)
