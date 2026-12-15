"""MongoDB Atlas connection and helper module for VehicleCare."""

from datetime import datetime, timezone
import os
from pathlib import Path

import certifi
from dotenv import load_dotenv
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.errors import ConfigurationError, PyMongoError

ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=False)

_mongo_client = None
_cached_uri = None
_indexes_created_for_db = None


def is_mongo_configured():
    """Return True if MONGODB_URI is set in the environment."""
    return bool(os.getenv("MONGODB_URI", "").strip())


def get_mongo_db_name():
    """Return the configured MongoDB database name."""
    return (os.getenv("MONGODB_DB_NAME") or "vehiclecare_nosql").strip() or "vehiclecare_nosql"


def _get_client():
    """Return a reused MongoClient instance, or None if not configured."""
    global _mongo_client, _cached_uri, _indexes_created_for_db

    uri = os.getenv("MONGODB_URI", "").strip()
    if not uri:
        return None

    if _mongo_client is not None and _cached_uri == uri:
        return _mongo_client

    if _mongo_client is not None:
        try:
            _mongo_client.close()
        except Exception:
            pass
        _mongo_client = None
        _indexes_created_for_db = None

    _mongo_client = MongoClient(
        uri,
        serverSelectionTimeoutMS=4000,
        connectTimeoutMS=4000,
        socketTimeoutMS=5000,
        tlsCAFile=certifi.where(),
    )
    _cached_uri = uri
    return _mongo_client


def _ensure_indexes(db):
    """Create required indexes for service_notes and activity_logs once per DB."""
    global _indexes_created_for_db
    db_name = db.name
    if _indexes_created_for_db == db_name:
        return

    service_notes = db["service_notes"]
    service_notes.create_index([("service_id", ASCENDING)])
    service_notes.create_index([("vehicle_registration_number", ASCENDING)])
    service_notes.create_index([("created_at", DESCENDING)])

    activity_logs = db["activity_logs"]
    activity_logs.create_index([("timestamp", DESCENDING)])
    activity_logs.create_index([("action", ASCENDING)])
    activity_logs.create_index([("entity_type", ASCENDING)])

    _indexes_created_for_db = db_name


def get_mongo_db():
    """
    Return (db, error_message, http_status) for MongoDB operations.
    Never exposes connection URIs or credentials.
    """
    if not is_mongo_configured():
        return (
            None,
            "MongoDB features are not configured. Set MONGODB_URI to enable Service Notes and Activity History.",
            503,
        )

    try:
        client = _get_client()
        if client is None:
            return None, "MongoDB features are not configured.", 503
        db = client[get_mongo_db_name()]
        client.admin.command("ping")
        _ensure_indexes(db)
        return db, None, 200
    except ConfigurationError:
        return None, "MongoDB connection configuration is invalid.", 503
    except PyMongoError:
        return None, "MongoDB connection is temporarily unavailable.", 503
    except Exception:
        return None, "MongoDB service is temporarily unavailable.", 503


def check_mongo_health():
    """Return a safe health-check status dictionary for MongoDB."""
    if not is_mongo_configured():
        return {
            "status": "not_configured",
            "configured": False,
            "database": get_mongo_db_name(),
            "message": "MongoDB features are not configured.",
        }

    db, error, _ = get_mongo_db()
    if error or db is None:
        return {
            "status": "unavailable",
            "configured": True,
            "database": get_mongo_db_name(),
            "message": error or "MongoDB connection is unavailable.",
        }

    return {
        "status": "connected",
        "configured": True,
        "database": db.name,
    }


def log_activity(action, entity_type, entity_id, description, vehicle_registration_number=None):
    """
    Append an activity document to MongoDB `activity_logs`.
    Returns (logged: bool, warning_message: str | None).
    Never raises so SQL operations are not interrupted if MongoDB is down.
    """
    if not is_mongo_configured():
        return False, "Activity logging is unavailable because MongoDB is not configured."

    db, error, _ = get_mongo_db()
    if error or db is None:
        return False, "Activity logging is temporarily unavailable (MongoDB connection failed)."

    doc = {
        "action": str(action),
        "entity_type": str(entity_type),
        "entity_id": str(entity_id),
        "description": str(description),
        "vehicle_registration_number": (vehicle_registration_number or "").strip().upper() or None,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

    try:
        db["activity_logs"].insert_one(doc)
        return True, None
    except PyMongoError:
        return False, "Activity logging is temporarily unavailable."
