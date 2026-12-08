# Entity-Relationship (ER) Diagram — `vehiclecare_db`

## Mermaid ER Diagram

```mermaid
erDiagram
    VEHICLES ||--o{ SERVICES : "has many"
    MECHANICS ||--o{ SERVICES : "performs"

    VEHICLES {
        int vehicle_id PK "AUTO_INCREMENT"
        varchar(100) owner_name "NOT NULL"
        varchar(30) registration_number UK "UNIQUE, NOT NULL"
        varchar(50) vehicle_type "NOT NULL"
        varchar(100) model "NOT NULL"
        varchar(20) phone "NOT NULL"
        timestamp created_at "DEFAULT CURRENT_TIMESTAMP"
    }

    MECHANICS {
        int mechanic_id PK "AUTO_INCREMENT"
        varchar(100) name "NOT NULL"
        varchar(100) specialization "NOT NULL"
        varchar(20) phone "NOT NULL"
        timestamp created_at "DEFAULT CURRENT_TIMESTAMP"
    }

    SERVICES {
        int service_id PK "AUTO_INCREMENT"
        int vehicle_id FK "NOT NULL -> vehicles(vehicle_id)"
        int mechanic_id FK "NOT NULL -> mechanics(mechanic_id)"
        date service_date "NOT NULL"
        varchar(100) service_type "NOT NULL"
        text description "NOT NULL"
        decimal(10_2) service_cost "NOT NULL, CHECK (service_cost >= 0)"
        timestamp created_at "DEFAULT CURRENT_TIMESTAMP"
    }
```

## Relationships & Constraints

1. **One-to-Many (`vehicles` → `services`)**
   - One registered vehicle can undergo many service visits over time.
   - Each service record belongs to exactly one vehicle via `services.vehicle_id`.
   - `ON UPDATE CASCADE`, `ON DELETE RESTRICT` prevents accidental deletion of a vehicle that still has service history.

2. **One-to-Many (`mechanics` → `services`)**
   - One mechanic can perform many services.
   - Each service record is assigned to one mechanic via `services.mechanic_id`.
   - `ON UPDATE CASCADE`, `ON DELETE RESTRICT` preserves historical service attribution.

3. **Data Integrity Constraints**
   - `uq_vehicles_registration_number`: Enforces uniqueness of `registration_number` at the database level.
   - `chk_services_cost_non_negative`: Rejects negative `service_cost` values.
