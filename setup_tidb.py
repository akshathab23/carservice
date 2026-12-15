"""Securely verify TiDB Cloud connection and import VehicleCare schema if needed."""

import getpass
import os
from pathlib import Path
import mysql.connector

# Configure TiDB connection via environment variables before importing db
os.environ["DB_HOST"] = "gateway01.ap-northeast-1.prod.aws.tidbcloud.com"
os.environ["DB_PORT"] = "4000"
os.environ["DB_USER"] = "3YSgXHXRdvy7LHF.root"
os.environ["DB_NAME"] = "vehiclecare_db"
os.environ["DB_SSL"] = "true"

from db import get_db_config  # noqa: E402

REQUIRED_TABLES = {"vehicles", "mechanics", "services"}


def extract_schema_statements(sql_path: Path):
    """Extract only DDL statements (CREATE DATABASE, USE, CREATE TABLE) from database.sql."""
    sql_text = sql_path.read_text(encoding="utf-8")
    statements = []
    current = []
    for line in sql_text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        current.append(line)
        if stripped.endswith(";"):
            stmt = "\n".join(current).strip()
            upper_stmt = stmt.upper()
            if upper_stmt.startswith(("CREATE DATABASE", "USE ", "CREATE TABLE")):
                statements.append(stmt)
            current = []
    return statements


def main():
    password = getpass.getpass("Enter TiDB Cloud password (input hidden): ")
    if not password:
        print("Aborted: password cannot be empty.")
        raise SystemExit(1)

    os.environ["DB_PASSWORD"] = password
    del password

    conn = None
    try:
        config = get_db_config(include_db=False)
        conn = mysql.connector.connect(**config)
        cursor = conn.cursor()

        cursor.execute("CREATE DATABASE IF NOT EXISTS vehiclecare_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
        cursor.execute("USE vehiclecare_db;")
        cursor.execute("SELECT DATABASE();")
        selected_db = cursor.fetchone()[0]
        print(f"Connected to TiDB Cloud. Selected database: {selected_db}")

        cursor.execute("SHOW TABLES;")
        existing_tables = {row[0] for row in cursor.fetchall()}
        print(f"Existing tables: {sorted(existing_tables) if existing_tables else 'none'}")

        missing = REQUIRED_TABLES - existing_tables
        if not missing:
            print("All required tables already exist. No schema import needed.")
        else:
            print(f"Missing tables detected: {sorted(missing)}. Importing schema from database.sql...")
            ddl_statements = extract_schema_statements(Path(__file__).resolve().parent / "database.sql")
            for stmt in ddl_statements:
                cursor.execute(stmt)
            conn.commit()

            cursor.execute("SHOW TABLES;")
            updated_tables = sorted(row[0] for row in cursor.fetchall())
            print(f"Schema import complete. Tables now present: {updated_tables}")

        cursor.close()
    except mysql.connector.Error as err:
        print(f"TiDB connection/setup failed: {err.msg}")
        raise SystemExit(1)
    finally:
        os.environ.pop("DB_PASSWORD", None)
        if conn and conn.is_connected():
            conn.close()


if __name__ == "__main__":
    main()
