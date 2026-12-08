"""Database connection helper for VehicleCare using mysql-connector-python."""

import os
from pathlib import Path
import mysql.connector
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=True)


def get_db_config(include_db=True):
    """Return MySQL connection configuration loaded from environment variables."""
    config = {
        "host": os.getenv("DB_HOST", "localhost"),
        "port": int(os.getenv("DB_PORT", "3306")),
        "user": os.getenv("DB_USER", "root"),
        "password": os.getenv("DB_PASSWORD", ""),
    }
    if include_db:
        config["database"] = os.getenv("DB_NAME", "vehiclecare_db")
    ssl_ca = os.getenv("DB_SSL_CA")
    if ssl_ca:
        config["ssl_ca"] = ssl_ca
    return config


def get_connection(include_db=True):
    """Create and return a new MySQL database connection."""
    config = get_db_config(include_db=include_db)
    return mysql.connector.connect(**config)
