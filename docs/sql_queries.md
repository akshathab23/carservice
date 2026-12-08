# SQL Queries Documentation

All SQL queries in `app.py` use **parameterized placeholders (`%s`)** via `mysql-connector-python` to prevent SQL injection.

## 1. `INSERT` — Creating Records

```sql
-- Register a new vehicle
INSERT INTO vehicles (owner_name, registration_number, vehicle_type, model, phone)
VALUES (%s, %s, %s, %s, %s);

-- Add a new mechanic
INSERT INTO mechanics (name, specialization, phone)
VALUES (%s, %s, %s);

-- Log a new service record
INSERT INTO services (vehicle_id, mechanic_id, service_date, service_type, description, service_cost)
VALUES (%s, %s, %s, %s, %s, %s);
```

## 2. `SELECT`, `WHERE`, `ORDER BY` — Searching & Filtering

```sql
-- Search vehicles by owner, registration number, model, or phone, filtered by type
SELECT vehicle_id, owner_name, registration_number, vehicle_type, model, phone, created_at
FROM vehicles
WHERE 1=1
  AND (owner_name LIKE %s OR registration_number LIKE %s OR model LIKE %s OR phone LIKE %s)
  AND vehicle_type = %s
ORDER BY vehicle_id DESC;
```

## 3. `UPDATE` — Modifying Records

```sql
-- Update vehicle details
UPDATE vehicles
SET owner_name = %s,
    registration_number = %s,
    vehicle_type = %s,
    model = %s,
    phone = %s
WHERE vehicle_id = %s;

-- Update a service record
UPDATE services
SET vehicle_id = %s,
    mechanic_id = %s,
    service_date = %s,
    service_type = %s,
    description = %s,
    service_cost = %s
WHERE service_id = %s;
```

## 4. `DELETE` — Removing Records

```sql
DELETE FROM vehicles WHERE vehicle_id = %s;
DELETE FROM mechanics WHERE mechanic_id = %s;
DELETE FROM services WHERE service_id = %s;
```

## 5. `JOIN` — Relational Queries Across Tables

```sql
-- Recent service activities on the Dashboard and Services table
SELECT
    s.service_id,
    s.service_date,
    s.service_type,
    s.description,
    s.service_cost,
    v.vehicle_id,
    v.registration_number,
    v.owner_name,
    v.model AS vehicle_model,
    m.mechanic_id,
    m.name AS mechanic_name
FROM services s
JOIN vehicles v ON s.vehicle_id = v.vehicle_id
JOIN mechanics m ON s.mechanic_id = m.mechanic_id
ORDER BY s.service_date DESC, s.service_id DESC;
```

## 6. `GROUP BY`, `COUNT()`, `SUM()` — Aggregations & Analytics

```sql
-- Dashboard totals
SELECT COUNT(*) AS total_vehicles FROM vehicles;
SELECT COUNT(*) AS total_services, COALESCE(SUM(service_cost), 0) AS total_revenue FROM services;
SELECT COUNT(*) AS total_mechanics FROM mechanics;

-- Service breakdown by type
SELECT
    service_type,
    COUNT(*) AS service_count,
    COALESCE(SUM(service_cost), 0) AS total_cost
FROM services
GROUP BY service_type
ORDER BY service_count DESC, total_cost DESC;

-- Mechanic workload summary (includes mechanics with 0 jobs via LEFT JOIN)
SELECT
    m.mechanic_id,
    m.name,
    m.specialization,
    COUNT(s.service_id) AS jobs_completed,
    COALESCE(SUM(s.service_cost), 0) AS total_billed
FROM mechanics m
LEFT JOIN services s ON m.mechanic_id = s.mechanic_id
GROUP BY m.mechanic_id, m.name, m.specialization
ORDER BY jobs_completed DESC, m.name ASC;

-- Vehicle service history total expenditure
SELECT
    COUNT(*) AS total_services,
    COALESCE(SUM(service_cost), 0) AS total_expenditure
FROM services
WHERE vehicle_id = %s;
```
