# Database Normalization Explanation (`vehiclecare_db`)

The `vehiclecare_db` schema is normalized up to **Third Normal Form (3NF)** to eliminate data redundancy and prevent insertion, update, and deletion anomalies.

---

## 1. First Normal Form (1NF)
A table is in **1NF** if:
- Every column holds atomic (indivisible) values.
- There are no repeating groups or multi-valued attributes.
- Every row is uniquely identifiable by a Primary Key.

**How `vehiclecare_db` satisfies 1NF:**
- `vehicles` has atomic columns (`owner_name`, `registration_number`, `vehicle_type`, `model`, `phone`) and primary key `vehicle_id`.
- `mechanics` has atomic columns (`name`, `specialization`, `phone`) and primary key `mechanic_id`.
- `services` stores one service visit per row with atomic columns (`service_date`, `service_type`, `description`, `service_cost`) and primary key `service_id`.

---

## 2. Second Normal Form (2NF)
A table is in **2NF** if:
- It is already in 1NF.
- Every non-key attribute is **fully functionally dependent** on the entire primary key (no partial dependencies).

**How `vehiclecare_db` satisfies 2NF:**
- Each table uses a single-column surrogate primary key (`vehicle_id`, `mechanic_id`, `service_id`).
- Because there are no composite primary keys, partial dependency on part of a key cannot occur:
  - In `vehicles`, all columns depend fully on `vehicle_id`.
  - In `mechanics`, all columns depend fully on `mechanic_id`.
  - In `services`, `service_date`, `service_type`, `description`, `service_cost`, `vehicle_id`, and `mechanic_id` all depend fully on `service_id`.

---

## 3. Third Normal Form (3NF)
A table is in **3NF** if:
- It is already in 2NF.
- There are **no transitive dependencies** (non-key attributes do not depend on other non-key attributes).

**How `vehiclecare_db` satisfies 3NF:**
- If `services` stored `owner_name`, `model`, or `mechanic_specialization` directly, those attributes would transitively depend on `vehicle_id` or `mechanic_id` (`service_id -> vehicle_id -> owner_name`).
- Instead, vehicle details live exclusively in `vehicles` and mechanic details live exclusively in `mechanics`.
- `services` references them only through foreign keys (`vehicle_id` and `mechanic_id`).
- Updating an owner's phone number or a mechanic's specialization requires updating **only one row** in `vehicles` or `mechanics`, avoiding update anomalies.
