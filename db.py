"""Database connection helper for VehicleCare using mysql-connector-python."""

import os
from pathlib import Path
import certifi
import mysql.connector
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_PATH, override=False)


def get_db_config(include_db=True):
    """Return MySQL/TiDB connection configuration loaded from environment variables."""
    host = os.getenv("DB_HOST", "localhost")
    config = {
        "host": host,
        "port": int(os.getenv("DB_PORT", "3306")),
        "user": os.getenv("DB_USER", "root"),
        "password": os.getenv("DB_PASSWORD", ""),
    }
    if include_db:
        config["database"] = os.getenv("DB_NAME", "vehiclecare_db")

    ssl_ca = os.getenv("DB_SSL_CA")
    use_ssl = os.getenv("DB_SSL", "").lower() in {"1", "true", "yes", "required"} or host.endswith(".tidbcloud.com")
    if ssl_ca:
        config["ssl_ca"] = ssl_ca
        config["ssl_verify_cert"] = True
    elif use_ssl:
        config["ssl_ca"] = certifi.where()
        config["ssl_verify_cert"] = True

    return config


def get_connection(include_db=True):
    """Create and return a new MySQL/TiDB database connection."""
    config = get_db_config(include_db=include_db)
    return mysql.connector.connect(**config)
