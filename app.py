"""VehicleCare - Vehicle Service Record Management System (Flask Backend)."""

from datetime import datetime, timezone
from decimal import Decimal
import os
import re

from bson import ObjectId
from bson.errors import InvalidId
from flask import Flask, jsonify, render_template, request
import mysql.connector
from mysql.connector import errorcode
from pymongo import DESCENDING
from pymongo.errors import PyMongoError

from db import get_connection, get_db_config
from mongo_db import check_mongo_health, get_mongo_db, log_activity

app = Flask(__name__)

PHONE_PATTERN = re.compile(r"^[0-9+\-\s()]{7,20}$")


def serialize_row(row):
    """Convert Decimal and date/datetime objects in a MySQL dict row to JSON-safe values."""
    if not row:
        return row
    result = {}
    for key, value in row.items():
        if isinstance(value, Decimal):
            result[key] = float(value)
        elif hasattr(value, "isoformat"):
            result[key] = value.isoformat()
        else:
            result[key] = value
    return result


def serialize_rows(rows):
    """Convert a list of MySQL dict rows to JSON-safe dicts."""
    return [serialize_row(r) for r in rows]


def validate_phone(phone):
    """Validate phone number format."""
    return bool(phone and PHONE_PATTERN.match(phone))


def validate_vehicle_payload(data):
    """Validate and normalize vehicle form payload. Returns (cleaned, error_message)."""
    owner_name = (data.get("owner_name") or "").strip()
    registration_number = re.sub(r"\s+", "", (data.get("registration_number") or "")).upper()
    vehicle_type = (data.get("vehicle_type") or "").strip()
    model = (data.get("model") or "").strip()
    phone = (data.get("phone") or "").strip()

    if not owner_name:
        return None, "Owner name is required."
    if not registration_number or len(registration_number) < 4:
        return None, "Valid registration number is required (at least 4 characters)."
    if not vehicle_type:
        return None, "Vehicle type is required."
    if not model:
        return None, "Vehicle model is required."
    if not validate_phone(phone):
        return None, "Valid phone number is required (7-20 digits)."

    return {
        "owner_name": owner_name,
        "registration_number": registration_number,
        "vehicle_type": vehicle_type,
        "model": model,
        "phone": phone,
    }, None


def validate_mechanic_payload(data):
    """Validate and normalize mechanic form payload. Returns (cleaned, error_message)."""
    name = (data.get("name") or "").strip()
    specialization = (data.get("specialization") or "").strip()
    phone = (data.get("phone") or "").strip()

    if not name:
        return None, "Mechanic name is required."
    if not specialization:
        return None, "Specialization is required."
    if not validate_phone(phone):
        return None, "Valid phone number is required (7-20 digits)."

    return {
        "name": name,
        "specialization": specialization,
        "phone": phone,
    }, None


def validate_service_payload(data):
    """Validate and normalize service record payload. Returns (cleaned, error_message)."""
    try:
        vehicle_id = int(data.get("vehicle_id"))
        mechanic_id = int(data.get("mechanic_id"))
    except (TypeError, ValueError):
        return None, "Valid vehicle and mechanic selections are required."

    service_date_raw = (data.get("service_date") or "").strip()
    service_type = (data.get("service_type") or "").strip()
    description = (data.get("description") or "").strip()

    try:
        datetime.strptime(service_date_raw, "%Y-%m-%d")
    except ValueError:
        return None, "Valid service date (YYYY-MM-DD) is required."

    if not service_type:
        return None, "Service type is required."
    if not description:
        return None, "Service description is required."

    try:
        service_cost = float(data.get("service_cost"))
    except (TypeError, ValueError):
        return None, "Service cost must be a valid number."

    if service_cost < 0:
        return None, "Service cost cannot be negative."

    return {
        "vehicle_id": vehicle_id,
        "mechanic_id": mechanic_id,
        "service_date": service_date_raw,
        "service_type": service_type,
        "description": description,
        "service_cost": round(service_cost, 2),
    }, None


def db_error_response(err, fallback_message="A database error occurred."):
    """Return a clean JSON error response for MySQL exceptions."""
    return jsonify({"error": f"{fallback_message} ({err.msg})"}), 500


def serialize_mongo_doc(doc):
    """Convert MongoDB ObjectId fields into JSON-safe strings."""
    if not doc:
        return doc
    result = dict(doc)
    if "_id" in result:
        result["_id"] = str(result["_id"])
    return result


def validate_service_note_payload(data, require_service_id=True):
    """Validate Service Note form payload. Returns (cleaned, error_message)."""
    service_id = None
    if require_service_id:
        try:
            service_id = int(data.get("service_id"))
        except (TypeError, ValueError):
            return None, "Valid service ID is required."

    complaint = (data.get("complaint") or "").strip()
    diagnosis = (data.get("diagnosis") or "").strip()
    work_performed = (data.get("work_performed") or "").strip()
    parts_replaced = (data.get("parts_replaced") or "").strip()
    additional_observations = (data.get("additional_observations") or "").strip()

    if not complaint:
        return None, "Complaint description is required."
    if not diagnosis:
        return None, "Diagnosis is required."
    if not work_performed:
        return None, "Work performed is required."

    cleaned = {
        "complaint": complaint,
        "diagnosis": diagnosis,
        "work_performed": work_performed,
        "parts_replaced": parts_replaced,
        "additional_observations": additional_observations,
    }
    if require_service_id:
        cleaned["service_id"] = service_id
    return cleaned, None


def lookup_sql_service(service_id):
    """Verify a service record exists in MySQL and return its summary dict, or None."""
    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT s.service_id, s.service_type, s.service_date, v.registration_number
            FROM services s
            JOIN vehicles v ON s.vehicle_id = v.vehicle_id
            WHERE s.service_id = %s
            """,
            (service_id,),
        )
        row = serialize_row(cursor.fetchone())
        cursor.close()
        return row
    finally:
        if conn and conn.is_connected():
            conn.close()


# ----------------------------------------------------------------------------
# Pages & Health Check
# ----------------------------------------------------------------------------
@app.route("/")
def index():
    """Serve the main single-page application."""
    return render_template("index.html")


@app.route("/api/health", methods=["GET"])
def health_check():
    """Verify MySQL and MongoDB connectivity."""
    mongo_status = check_mongo_health()
    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT 1")
        cursor.fetchone()
        cursor.close()
        return jsonify({
            "status": "connected",
            "database": get_db_config()["database"],
            "mongodb": mongo_status,
        })
    except mysql.connector.Error as err:
        return jsonify({"status": "error", "error": err.msg, "mongodb": mongo_status}), 500
    finally:
        if conn and conn.is_connected():
            conn.close()


# ----------------------------------------------------------------------------
# Dashboard Statistics (Live from MySQL)
# ----------------------------------------------------------------------------
@app.route("/api/dashboard", methods=["GET"])
def get_dashboard():
    """Return live dashboard counts, revenue, recent activities, and aggregations."""
    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute("SELECT COUNT(*) AS total_vehicles FROM vehicles")
        total_vehicles = cursor.fetchone()["total_vehicles"]

        cursor.execute(
            "SELECT COUNT(*) AS total_services, COALESCE(SUM(service_cost), 0) AS total_revenue FROM services"
        )
        service_stats = serialize_row(cursor.fetchone())

        cursor.execute("SELECT COUNT(*) AS total_mechanics FROM mechanics")
        total_mechanics = cursor.fetchone()["total_mechanics"]

        cursor.execute(
            """
            SELECT
                s.service_id,
                s.service_date,
                s.service_type,
                s.description,
                s.service_cost,
                v.vehicle_id,
                v.registration_number,
                v.owner_name,
                v.model,
                m.mechanic_id,
                m.name AS mechanic_name
            FROM services s
            JOIN vehicles v ON s.vehicle_id = v.vehicle_id
            JOIN mechanics m ON s.mechanic_id = m.mechanic_id
            ORDER BY s.service_date DESC, s.service_id DESC
            LIMIT 6
            """
        )
        recent_services = serialize_rows(cursor.fetchall())

        cursor.execute(
            """
            SELECT
                service_type,
                COUNT(*) AS service_count,
                COALESCE(SUM(service_cost), 0) AS total_cost
            FROM services
            GROUP BY service_type
            ORDER BY service_count DESC, total_cost DESC
            """
        )
        service_breakdown = serialize_rows(cursor.fetchall())

        cursor.execute(
            """
            SELECT
                m.mechanic_id,
                m.name,
                m.specialization,
                COUNT(s.service_id) AS jobs_completed,
                COALESCE(SUM(s.service_cost), 0) AS total_billed
            FROM mechanics m
            LEFT JOIN services s ON m.mechanic_id = s.mechanic_id
            GROUP BY m.mechanic_id, m.name, m.specialization
            ORDER BY jobs_completed DESC, m.name ASC
            """
        )
        mechanic_workload = serialize_rows(cursor.fetchall())

        cursor.execute(
            """
            SELECT
                DATE_FORMAT(service_date, '%Y-%m') AS month,
                DATE_FORMAT(service_date, '%b %Y') AS month_label,
                COUNT(*) AS service_count,
                COALESCE(SUM(service_cost), 0) AS total_revenue
            FROM services
            GROUP BY month, month_label
            ORDER BY month ASC
            """
        )
        monthly_revenue = serialize_rows(cursor.fetchall())

        cursor.close()
        return jsonify({
            "stats": {
                "total_vehicles": total_vehicles,
                "total_services": service_stats["total_services"],
                "total_mechanics": total_mechanics,
                "total_revenue": service_stats["total_revenue"],
            },
            "recent_services": recent_services,
            "service_breakdown": service_breakdown,
            "mechanic_workload": mechanic_workload,
            "monthly_revenue": monthly_revenue,
        })
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to load dashboard data")
    finally:
        if conn and conn.is_connected():
            conn.close()


# ----------------------------------------------------------------------------
# Vehicles CRUD
# ----------------------------------------------------------------------------
@app.route("/api/vehicles", methods=["GET"])
def list_vehicles():
    """List vehicles with optional search and vehicle_type filter."""
    search = (request.args.get("search") or "").strip()
    vehicle_type = (request.args.get("type") or "").strip()

    query = """
        SELECT vehicle_id, owner_name, registration_number, vehicle_type, model, phone, created_at
        FROM vehicles
        WHERE 1=1
    """
    params = []

    if search:
        like_term = f"%{search}%"
        query += """
            AND (
                owner_name LIKE %s
                OR registration_number LIKE %s
                OR model LIKE %s
                OR phone LIKE %s
            )
        """
        params.extend([like_term, like_term, like_term, like_term])

    if vehicle_type:
        query += " AND vehicle_type = %s"
        params.append(vehicle_type)

    query += " ORDER BY vehicle_id DESC"

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(query, tuple(params))
        rows = serialize_rows(cursor.fetchall())
        cursor.close()
        return jsonify({"vehicles": rows})
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to fetch vehicles")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/vehicles", methods=["POST"])
def create_vehicle():
    """Register a new vehicle."""
    data = request.get_json(silent=True) or {}
    cleaned, error = validate_vehicle_payload(data)
    if error:
        return jsonify({"error": error}), 400

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO vehicles (owner_name, registration_number, vehicle_type, model, phone)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (
                cleaned["owner_name"],
                cleaned["registration_number"],
                cleaned["vehicle_type"],
                cleaned["model"],
                cleaned["phone"],
            ),
        )
        conn.commit()
        new_id = cursor.lastrowid
        cursor.execute("SELECT * FROM vehicles WHERE vehicle_id = %s", (new_id,))
        created = serialize_row(cursor.fetchone())
        cursor.close()
        _, warning = log_activity(
            "Vehicle added",
            "vehicle",
            new_id,
            f"Registered {created['model']} ({created['registration_number']}) for {created['owner_name']}.",
            created["registration_number"],
        )
        res = {"message": "Vehicle registered successfully.", "vehicle": created}
        if warning:
            res["warning"] = warning
        return jsonify(res), 201
    except mysql.connector.IntegrityError as err:
        if err.errno == errorcode.ER_DUP_ENTRY:
            return jsonify({
                "error": f"Registration number '{cleaned['registration_number']}' is already registered."
            }), 409
        return db_error_response(err, "Integrity error while registering vehicle")
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to register vehicle")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/vehicles/<int:vehicle_id>", methods=["PUT"])
def update_vehicle(vehicle_id):
    """Update an existing vehicle."""
    data = request.get_json(silent=True) or {}
    cleaned, error = validate_vehicle_payload(data)
    if error:
        return jsonify({"error": error}), 400

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE vehicles
            SET owner_name = %s,
                registration_number = %s,
                vehicle_type = %s,
                model = %s,
                phone = %s
            WHERE vehicle_id = %s
            """,
            (
                cleaned["owner_name"],
                cleaned["registration_number"],
                cleaned["vehicle_type"],
                cleaned["model"],
                cleaned["phone"],
                vehicle_id,
            ),
        )
        if cursor.rowcount == 0:
            cursor.close()
            return jsonify({"error": "Vehicle not found."}), 404
        conn.commit()
        cursor.execute("SELECT * FROM vehicles WHERE vehicle_id = %s", (vehicle_id,))
        updated = serialize_row(cursor.fetchone())
        cursor.close()
        _, warning = log_activity(
            "Vehicle updated",
            "vehicle",
            vehicle_id,
            f"Updated {updated['model']} ({updated['registration_number']}) for {updated['owner_name']}.",
            updated["registration_number"],
        )
        res = {"message": "Vehicle updated successfully.", "vehicle": updated}
        if warning:
            res["warning"] = warning
        return jsonify(res)
    except mysql.connector.IntegrityError as err:
        if err.errno == errorcode.ER_DUP_ENTRY:
            return jsonify({
                "error": f"Registration number '{cleaned['registration_number']}' belongs to another vehicle."
            }), 409
        return db_error_response(err, "Integrity error while updating vehicle")
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to update vehicle")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/vehicles/<int:vehicle_id>", methods=["DELETE"])
def delete_vehicle(vehicle_id):
    """Delete a vehicle if it has no linked service records."""
    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT registration_number, model FROM vehicles WHERE vehicle_id = %s", (vehicle_id,))
        existing = cursor.fetchone()
        if not existing:
            cursor.close()
            return jsonify({"error": "Vehicle not found."}), 404
        cursor.execute("DELETE FROM vehicles WHERE vehicle_id = %s", (vehicle_id,))
        conn.commit()
        cursor.close()
        _, warning = log_activity(
            "Vehicle deleted",
            "vehicle",
            vehicle_id,
            f"Deleted vehicle {existing['model']} ({existing['registration_number']}).",
            existing["registration_number"],
        )
        res = {"message": "Vehicle deleted successfully."}
        if warning:
            res["warning"] = warning
        return jsonify(res)
    except mysql.connector.IntegrityError as err:
        if err.errno == errorcode.ER_ROW_IS_REFERENCED_2:
            return jsonify({
                "error": "Cannot delete this vehicle because it has existing service records. Delete those service records first."
            }), 409
        return db_error_response(err, "Integrity error while deleting vehicle")
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to delete vehicle")
    finally:
        if conn and conn.is_connected():
            conn.close()


# ----------------------------------------------------------------------------
# Mechanics CRUD
# ----------------------------------------------------------------------------
@app.route("/api/mechanics", methods=["GET"])
def list_mechanics():
    """List mechanics with optional search and specialization filter."""
    search = (request.args.get("search") or "").strip()
    specialization = (request.args.get("specialization") or "").strip()

    query = """
        SELECT mechanic_id, name, specialization, phone, created_at
        FROM mechanics
        WHERE 1=1
    """
    params = []

    if search:
        like_term = f"%{search}%"
        query += " AND (name LIKE %s OR specialization LIKE %s OR phone LIKE %s)"
        params.extend([like_term, like_term, like_term])

    if specialization:
        query += " AND specialization = %s"
        params.append(specialization)

    query += " ORDER BY mechanic_id DESC"

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(query, tuple(params))
        rows = serialize_rows(cursor.fetchall())
        cursor.close()
        return jsonify({"mechanics": rows})
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to fetch mechanics")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/mechanics", methods=["POST"])
def create_mechanic():
    """Add a new mechanic."""
    data = request.get_json(silent=True) or {}
    cleaned, error = validate_mechanic_payload(data)
    if error:
        return jsonify({"error": error}), 400

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO mechanics (name, specialization, phone)
            VALUES (%s, %s, %s)
            """,
            (cleaned["name"], cleaned["specialization"], cleaned["phone"]),
        )
        conn.commit()
        new_id = cursor.lastrowid
        cursor.execute("SELECT * FROM mechanics WHERE mechanic_id = %s", (new_id,))
        created = serialize_row(cursor.fetchone())
        cursor.close()
        return jsonify({"message": "Mechanic added successfully.", "mechanic": created}), 201
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to add mechanic")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/mechanics/<int:mechanic_id>", methods=["PUT"])
def update_mechanic(mechanic_id):
    """Update an existing mechanic."""
    data = request.get_json(silent=True) or {}
    cleaned, error = validate_mechanic_payload(data)
    if error:
        return jsonify({"error": error}), 400

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE mechanics
            SET name = %s,
                specialization = %s,
                phone = %s
            WHERE mechanic_id = %s
            """,
            (cleaned["name"], cleaned["specialization"], cleaned["phone"], mechanic_id),
        )
        if cursor.rowcount == 0:
            cursor.close()
            return jsonify({"error": "Mechanic not found."}), 404
        conn.commit()
        cursor.execute("SELECT * FROM mechanics WHERE mechanic_id = %s", (mechanic_id,))
        updated = serialize_row(cursor.fetchone())
        cursor.close()
        return jsonify({"message": "Mechanic updated successfully.", "mechanic": updated})
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to update mechanic")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/mechanics/<int:mechanic_id>", methods=["DELETE"])
def delete_mechanic(mechanic_id):
    """Delete a mechanic if not assigned to existing service records."""
    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM mechanics WHERE mechanic_id = %s", (mechanic_id,))
        if cursor.rowcount == 0:
            cursor.close()
            return jsonify({"error": "Mechanic not found."}), 404
        conn.commit()
        cursor.close()
        return jsonify({"message": "Mechanic deleted successfully."})
    except mysql.connector.IntegrityError as err:
        if err.errno == errorcode.ER_ROW_IS_REFERENCED_2:
            return jsonify({
                "error": "Cannot delete this mechanic because they are assigned to existing service records."
            }), 409
        return db_error_response(err, "Integrity error while deleting mechanic")
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to delete mechanic")
    finally:
        if conn and conn.is_connected():
            conn.close()


# ----------------------------------------------------------------------------
# Services CRUD
# ----------------------------------------------------------------------------
@app.route("/api/services", methods=["GET"])
def list_services():
    """List service records with joined vehicle and mechanic info plus filters."""
    search = (request.args.get("search") or "").strip()
    service_type = (request.args.get("service_type") or "").strip()
    mechanic_id = (request.args.get("mechanic_id") or "").strip()

    query = """
        SELECT
            s.service_id,
            s.vehicle_id,
            s.mechanic_id,
            s.service_date,
            s.service_type,
            s.description,
            s.service_cost,
            v.registration_number,
            v.owner_name,
            v.model AS vehicle_model,
            v.vehicle_type,
            m.name AS mechanic_name,
            m.specialization AS mechanic_specialization
        FROM services s
        JOIN vehicles v ON s.vehicle_id = v.vehicle_id
        JOIN mechanics m ON s.mechanic_id = m.mechanic_id
        WHERE 1=1
    """
    params = []

    if search:
        like_term = f"%{search}%"
        query += """
            AND (
                v.registration_number LIKE %s
                OR v.owner_name LIKE %s
                OR v.model LIKE %s
                OR s.service_type LIKE %s
                OR s.description LIKE %s
                OR m.name LIKE %s
            )
        """
        params.extend([like_term, like_term, like_term, like_term, like_term, like_term])

    if service_type:
        query += " AND s.service_type = %s"
        params.append(service_type)

    if mechanic_id:
        try:
            params.append(int(mechanic_id))
            query += " AND s.mechanic_id = %s"
        except ValueError:
            return jsonify({"error": "Invalid mechanic filter."}), 400

    query += " ORDER BY s.service_date DESC, s.service_id DESC"

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(query, tuple(params))
        rows = serialize_rows(cursor.fetchall())
        cursor.close()
        return jsonify({"services": rows})
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to fetch service records")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/services", methods=["POST"])
def create_service():
    """Create a new service record."""
    data = request.get_json(silent=True) or {}
    cleaned, error = validate_service_payload(data)
    if error:
        return jsonify({"error": error}), 400

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            INSERT INTO services (vehicle_id, mechanic_id, service_date, service_type, description, service_cost)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                cleaned["vehicle_id"],
                cleaned["mechanic_id"],
                cleaned["service_date"],
                cleaned["service_type"],
                cleaned["description"],
                cleaned["service_cost"],
            ),
        )
        conn.commit()
        new_id = cursor.lastrowid
        cursor.execute("SELECT * FROM services WHERE service_id = %s", (new_id,))
        created = serialize_row(cursor.fetchone())
        cursor.execute("SELECT registration_number FROM vehicles WHERE vehicle_id = %s", (cleaned["vehicle_id"],))
        veh_row = cursor.fetchone()
        reg_no = veh_row["registration_number"] if veh_row else None
        cursor.close()
        _, warning = log_activity(
            "Service created",
            "service",
            new_id,
            f"Logged {cleaned['service_type']} (₹{cleaned['service_cost']:.2f}) on {cleaned['service_date']}.",
            reg_no,
        )
        res = {"message": "Service record added successfully.", "service": created}
        if warning:
            res["warning"] = warning
        return jsonify(res), 201
    except mysql.connector.IntegrityError as err:
        if err.errno == errorcode.ER_NO_REFERENCED_ROW_2:
            return jsonify({"error": "Selected vehicle or mechanic does not exist."}), 400
        return db_error_response(err, "Integrity error while creating service record")
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to add service record")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/services/<int:service_id>", methods=["PUT"])
def update_service(service_id):
    """Update an existing service record."""
    data = request.get_json(silent=True) or {}
    cleaned, error = validate_service_payload(data)
    if error:
        return jsonify({"error": error}), 400

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            UPDATE services
            SET vehicle_id = %s,
                mechanic_id = %s,
                service_date = %s,
                service_type = %s,
                description = %s,
                service_cost = %s
            WHERE service_id = %s
            """,
            (
                cleaned["vehicle_id"],
                cleaned["mechanic_id"],
                cleaned["service_date"],
                cleaned["service_type"],
                cleaned["description"],
                cleaned["service_cost"],
                service_id,
            ),
        )
        if cursor.rowcount == 0:
            cursor.close()
            return jsonify({"error": "Service record not found."}), 404
        conn.commit()
        cursor.execute("SELECT * FROM services WHERE service_id = %s", (service_id,))
        updated = serialize_row(cursor.fetchone())
        cursor.execute("SELECT registration_number FROM vehicles WHERE vehicle_id = %s", (cleaned["vehicle_id"],))
        veh_row = cursor.fetchone()
        reg_no = veh_row["registration_number"] if veh_row else None
        cursor.close()
        _, warning = log_activity(
            "Service updated",
            "service",
            service_id,
            f"Updated service #{service_id}: {cleaned['service_type']} (₹{cleaned['service_cost']:.2f}).",
            reg_no,
        )
        res = {"message": "Service record updated successfully.", "service": updated}
        if warning:
            res["warning"] = warning
        return jsonify(res)
    except mysql.connector.IntegrityError as err:
        if err.errno == errorcode.ER_NO_REFERENCED_ROW_2:
            return jsonify({"error": "Selected vehicle or mechanic does not exist."}), 400
        return db_error_response(err, "Integrity error while updating service record")
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to update service record")
    finally:
        if conn and conn.is_connected():
            conn.close()


@app.route("/api/services/<int:service_id>", methods=["DELETE"])
def delete_service(service_id):
    """Delete a service record."""
    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT s.service_type, v.registration_number
            FROM services s
            JOIN vehicles v ON s.vehicle_id = v.vehicle_id
            WHERE s.service_id = %s
            """,
            (service_id,),
        )
        existing = cursor.fetchone()
        if not existing:
            cursor.close()
            return jsonify({"error": "Service record not found."}), 404
        cursor.execute("DELETE FROM services WHERE service_id = %s", (service_id,))
        conn.commit()
        cursor.close()
        _, warning = log_activity(
            "Service deleted",
            "service",
            service_id,
            f"Deleted service #{service_id} ({existing['service_type']}).",
            existing["registration_number"],
        )
        res = {"message": "Service record deleted successfully."}
        if warning:
            res["warning"] = warning
        return jsonify(res)
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to delete service record")
    finally:
        if conn and conn.is_connected():
            conn.close()


# ----------------------------------------------------------------------------
# Vehicle Service History Lookup
# ----------------------------------------------------------------------------
@app.route("/api/history", methods=["GET"])
def get_vehicle_history():
    """Retrieve vehicle details, all service records, and total expenditure by registration number."""
    reg_raw = (request.args.get("registration_number") or "").strip()
    reg_number = re.sub(r"\s+", "", reg_raw).upper()

    if not reg_number:
        return jsonify({"error": "Please enter a vehicle registration number."}), 400

    conn = None
    try:
        conn = get_connection()
        cursor = conn.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT vehicle_id, owner_name, registration_number, vehicle_type, model, phone, created_at
            FROM vehicles
            WHERE UPPER(registration_number) = %s
            """,
            (reg_number,),
        )
        vehicle = serialize_row(cursor.fetchone())
        if not vehicle:
            cursor.close()
            return jsonify({"error": f"No vehicle found with registration number '{reg_number}'."}), 404

        cursor.execute(
            """
            SELECT
                s.service_id,
                s.service_date,
                s.service_type,
                s.description,
                s.service_cost,
                m.mechanic_id,
                m.name AS mechanic_name,
                m.specialization AS mechanic_specialization
            FROM services s
            JOIN mechanics m ON s.mechanic_id = m.mechanic_id
            WHERE s.vehicle_id = %s
            ORDER BY s.service_date DESC, s.service_id DESC
            """,
            (vehicle["vehicle_id"],),
        )
        services = serialize_rows(cursor.fetchall())

        cursor.execute(
            """
            SELECT
                COUNT(*) AS total_services,
                COALESCE(SUM(service_cost), 0) AS total_expenditure
            FROM services
            WHERE vehicle_id = %s
            """,
            (vehicle["vehicle_id"],),
        )
        summary = serialize_row(cursor.fetchone())
        cursor.close()

        return jsonify({
            "vehicle": vehicle,
            "services": services,
            "summary": summary,
        })
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to retrieve vehicle service history")
    finally:
        if conn and conn.is_connected():
            conn.close()


# ----------------------------------------------------------------------------
# Service Notes (MongoDB)
# ----------------------------------------------------------------------------
@app.route("/api/service-notes", methods=["GET"])
def list_service_notes():
    """List service notes with optional service_id or registration_number filter."""
    db, error, status = get_mongo_db()
    if error:
        return jsonify({"error": error}), status

    query = {}
    service_id_raw = (request.args.get("service_id") or "").strip()
    reg_raw = (request.args.get("registration_number") or "").strip()

    if service_id_raw:
        try:
            query["service_id"] = int(service_id_raw)
        except ValueError:
            return jsonify({"error": "Invalid service_id filter."}), 400

    if reg_raw:
        reg_clean = re.sub(r"\s+", "", reg_raw).upper()
        query["vehicle_registration_number"] = reg_clean

    try:
        docs = list(db["service_notes"].find(query).sort("created_at", DESCENDING).limit(100))
        return jsonify({"notes": [serialize_mongo_doc(d) for d in docs]})
    except PyMongoError:
        return jsonify({"error": "Failed to fetch service notes from MongoDB."}), 503


@app.route("/api/service-notes/<int:service_id>", methods=["GET"])
def get_notes_for_service(service_id):
    """Retrieve all MongoDB service notes for a specific SQL service_id."""
    db, error, status = get_mongo_db()
    if error:
        return jsonify({"error": error}), status

    try:
        docs = list(
            db["service_notes"]
            .find({"service_id": service_id})
            .sort("created_at", DESCENDING)
        )
        return jsonify({"notes": [serialize_mongo_doc(d) for d in docs]})
    except PyMongoError:
        return jsonify({"error": "Failed to fetch service notes from MongoDB."}), 503


@app.route("/api/service-notes", methods=["POST"])
def create_service_note():
    """Create a new MongoDB service note linked to an existing MySQL service record."""
    data = request.get_json(silent=True) or {}
    cleaned, error = validate_service_note_payload(data, require_service_id=True)
    if error:
        return jsonify({"error": error}), 400

    try:
        sql_service = lookup_sql_service(cleaned["service_id"])
    except mysql.connector.Error as err:
        return db_error_response(err, "Failed to verify service record in MySQL")

    if not sql_service:
        return jsonify({"error": f"Service record #{cleaned['service_id']} was not found in MySQL."}), 404

    db, mongo_err, status = get_mongo_db()
    if mongo_err:
        return jsonify({"error": mongo_err}), status

    now_iso = datetime.now(timezone.utc).isoformat()
    doc = {
        "service_id": cleaned["service_id"],
        "vehicle_registration_number": sql_service["registration_number"],
        "complaint": cleaned["complaint"],
        "diagnosis": cleaned["diagnosis"],
        "work_performed": cleaned["work_performed"],
        "parts_replaced": cleaned["parts_replaced"],
        "additional_observations": cleaned["additional_observations"],
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    try:
        result = db["service_notes"].insert_one(doc)
        doc["_id"] = str(result.inserted_id)
        log_activity(
            "Service note added",
            "service_note",
            doc["_id"],
            f"Added service note for Service #{cleaned['service_id']} ({sql_service['registration_number']}).",
            sql_service["registration_number"],
        )
        return jsonify({"message": "Note saved successfully.", "note": doc}), 201
    except PyMongoError:
        return jsonify({"error": "Failed to save service note to MongoDB."}), 503


@app.route("/api/service-notes/<note_id>", methods=["PUT"])
def update_service_note(note_id):
    """Update an existing MongoDB service note."""
    try:
        oid = ObjectId(note_id)
    except InvalidId:
        return jsonify({"error": "Invalid note ID."}), 400

    data = request.get_json(silent=True) or {}
    cleaned, error = validate_service_note_payload(data, require_service_id=False)
    if error:
        return jsonify({"error": error}), 400

    db, mongo_err, status = get_mongo_db()
    if mongo_err:
        return jsonify({"error": mongo_err}), status

    try:
        existing = db["service_notes"].find_one({"_id": oid})
        if not existing:
            return jsonify({"error": "Service note not found."}), 404

        now_iso = datetime.now(timezone.utc).isoformat()
        update_fields = {
            "complaint": cleaned["complaint"],
            "diagnosis": cleaned["diagnosis"],
            "work_performed": cleaned["work_performed"],
            "parts_replaced": cleaned["parts_replaced"],
            "additional_observations": cleaned["additional_observations"],
            "updated_at": now_iso,
        }
        db["service_notes"].update_one({"_id": oid}, {"$set": update_fields})
        updated = db["service_notes"].find_one({"_id": oid})
        log_activity(
            "Service note updated",
            "service_note",
            note_id,
            f"Updated service note for Service #{existing['service_id']} ({existing.get('vehicle_registration_number')}).",
            existing.get("vehicle_registration_number"),
        )
        return jsonify({"message": "Note updated successfully.", "note": serialize_mongo_doc(updated)})
    except PyMongoError:
        return jsonify({"error": "Failed to update service note in MongoDB."}), 503


@app.route("/api/service-notes/<note_id>", methods=["DELETE"])
def delete_service_note(note_id):
    """Delete an existing MongoDB service note."""
    try:
        oid = ObjectId(note_id)
    except InvalidId:
        return jsonify({"error": "Invalid note ID."}), 400

    db, mongo_err, status = get_mongo_db()
    if mongo_err:
        return jsonify({"error": mongo_err}), status

    try:
        existing = db["service_notes"].find_one({"_id": oid})
        if not existing:
            return jsonify({"error": "Service note not found."}), 404

        db["service_notes"].delete_one({"_id": oid})
        log_activity(
            "Service note deleted",
            "service_note",
            note_id,
            f"Deleted service note for Service #{existing['service_id']} ({existing.get('vehicle_registration_number')}).",
            existing.get("vehicle_registration_number"),
        )
        return jsonify({"message": "Note deleted successfully."})
    except PyMongoError:
        return jsonify({"error": "Failed to delete service note from MongoDB."}), 503


# ----------------------------------------------------------------------------
# Activity History (MongoDB, Append-Only)
# ----------------------------------------------------------------------------
@app.route("/api/activity-logs", methods=["GET"])
def list_activity_logs():
    """Retrieve recent append-only activity logs from MongoDB with optional filtering."""
    db, mongo_err, status = get_mongo_db()
    if mongo_err:
        return jsonify({"error": mongo_err}), status

    entity_type = (request.args.get("type") or request.args.get("entity_type") or "").strip().lower()
    allowed_types = {"vehicle", "service", "service_note"}
    query = {}
    if entity_type:
        if entity_type not in allowed_types:
            return jsonify({"error": "Invalid activity type filter."}), 400
        query["entity_type"] = entity_type

    try:
        limit = int(request.args.get("limit", "50"))
        limit = max(1, min(limit, 200))
    except ValueError:
        limit = 50

    try:
        docs = list(db["activity_logs"].find(query).sort("timestamp", DESCENDING).limit(limit))
        return jsonify({"activities": [serialize_mongo_doc(d) for d in docs]})
    except PyMongoError:
        return jsonify({"error": "Failed to fetch activity logs from MongoDB."}), 503


if __name__ == "__main__":
    is_render = bool(os.getenv("RENDER"))
    debug_mode = os.getenv("FLASK_DEBUG", "False" if is_render else "True").lower() == "true"
    host = os.getenv("FLASK_HOST", "0.0.0.0" if is_render else "127.0.0.1")
    port = int(os.getenv("PORT", os.getenv("FLASK_PORT", "5000")))
    app.run(host=host, port=port, debug=debug_mode)
