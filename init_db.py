"""Initialize the vehiclecare_db MySQL database from database.sql."""

from pathlib import Path
import mysql.connector
from db import get_connection


def main():
    sql_path = Path(__file__).parent / "database.sql"
    sql_text = sql_path.read_text(encoding="utf-8")

    # Split statements cleanly while ignoring comment-only blocks
    statements = []
    current = []
    for line in sql_text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        current.append(line)
        if stripped.endswith(";"):
            statements.append("\n".join(current))
            current = []

    conn = None
    try:
        conn = get_connection(include_db=False)
        cursor = conn.cursor()
        for stmt in statements:
            cursor.execute(stmt)
        conn.commit()
        cursor.close()
        print("Database 'vehiclecare_db' initialized successfully from database.sql.")
    except mysql.connector.Error as err:
        print(f"MySQL Error during initialization: {err}")
        if err.errno == 1045:
            print(
                "Authentication failed: verify DB_USER and DB_PASSWORD in .env "
                "(or configure a dedicated MySQL user for vehiclecare_db)."
            )
        raise SystemExit(1)
    finally:
        if conn and conn.is_connected():
            conn.close()


if __name__ == "__main__":
    main()
