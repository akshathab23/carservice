# VehicleCare — Vehicle Service Record Management System

A full-stack DBMS Activity-Based Learning (ABL) web application built with **HTML, CSS, JavaScript**, **Python Flask**, and **MySQL** (`mysql-connector-python`).

## Features

- **Dashboard**: Live counts of registered vehicles, service records, mechanics, total revenue, recent service activities, service breakdown by type, and mechanic workload directly from MySQL.
- **Vehicle Management**: Add, view, search, filter by type, edit, and delete vehicles with duplicate registration number prevention.
- **Service Management**: Log, view, search, filter, edit, and delete service records with non-negative cost validation.
- **Mechanic Management**: Add, view, search, edit, and delete workshop mechanics.
- **Vehicle Service History**: Search by registration number to view vehicle/owner details, complete service history with mechanic names, and total expenditure calculated via SQL `SUM()` and `COUNT()`.

## Project Structure

```text
carservice/
├── app.py                  # Flask backend & REST API routes
├── db.py                   # MySQL connection helper using environment variables
├── init_db.py              # Python helper to initialize database.sql
├── database.sql            # MySQL schema & optional sample data
├── requirements.txt        # Python dependencies
├── .env.example            # Sample environment configuration
├── docs/
│   ├── er_diagram.md       # Mermaid ER diagram & relationships
│   ├── sql_queries.md      # Documented parameterized SQL queries
│   └── normalization.md    # 1NF, 2NF, and 3NF explanation
├── templates/
│   └── index.html          # Main responsive UI
└── static/
    ├── css/style.css       # Blue & white theme styles
    └── js/app.js           # Frontend logic & API integration
```

## Windows Setup Instructions

### 1. Prerequisites
- Python 3.10+ installed and added to `PATH`
- MySQL Server 8.0+ running locally (default port `3306`)

### 2. Create a Virtual Environment & Install Dependencies
Open PowerShell in the project folder:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and update `DB_PASSWORD` with your MySQL root/user password:

```powershell
Copy-Item .env.example .env
notepad .env
```

Or set environment variables directly in PowerShell:

```powershell
$env:DB_HOST="localhost"
$env:DB_PORT="3306"
$env:DB_USER="root"
$env:DB_PASSWORD="your_mysql_password"
$env:DB_NAME="vehiclecare_db"
```

### 4. Create the MySQL Database & Tables
Run the provided SQL script using either MySQL CLI or the Python initializer:

**Option A (Python helper — works even if `mysql.exe` is not in PATH):**
```powershell
python init_db.py
```

**Option B (MySQL CLI):**
```powershell
mysql -u root -p < database.sql
```

### 5. Run the Application
```powershell
python app.py
```

Then open your browser and visit:
`http://127.0.0.1:5000`

## Documentation
- [ER Diagram (Mermaid)](docs/er_diagram.md)
- [SQL Queries Documentation](docs/sql_queries.md)
- [Database Normalization (1NF, 2NF, 3NF)](docs/normalization.md)
