-- ============================================================================
-- VehicleCare - Vehicle Service Record Management System
-- MySQL Database Schema & Optional Sample Data
-- ============================================================================

CREATE DATABASE IF NOT EXISTS vehiclecare_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE vehiclecare_db;

-- ----------------------------------------------------------------------------
-- Table 1: vehicles
-- Stores registered vehicles and owner contact details.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vehicles (
    vehicle_id INT AUTO_INCREMENT PRIMARY KEY,
    owner_name VARCHAR(100) NOT NULL,
    registration_number VARCHAR(30) NOT NULL,
    vehicle_type VARCHAR(50) NOT NULL,
    model VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_vehicles_registration_number UNIQUE (registration_number)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Table 2: mechanics
-- Stores workshop mechanics and their areas of specialization.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mechanics (
    mechanic_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    specialization VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Table 3: services
-- Stores service records linked to vehicles and mechanics (One-to-Many).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS services (
    service_id INT AUTO_INCREMENT PRIMARY KEY,
    vehicle_id INT NOT NULL,
    mechanic_id INT NOT NULL,
    service_date DATE NOT NULL,
    service_type VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    service_cost DECIMAL(10, 2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_services_vehicle
        FOREIGN KEY (vehicle_id) REFERENCES vehicles(vehicle_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_services_mechanic
        FOREIGN KEY (mechanic_id) REFERENCES mechanics(mechanic_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT chk_services_cost_non_negative
        CHECK (service_cost >= 0),
    INDEX idx_services_date (service_date),
    INDEX idx_services_type (service_type)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Optional Sample Data for Demonstration
-- Uses INSERT IGNORE / conditional inserts so re-running is safe.
-- ----------------------------------------------------------------------------
INSERT IGNORE INTO vehicles (vehicle_id, owner_name, registration_number, vehicle_type, model, phone) VALUES
(1, 'Aarav Sharma', 'KA01AB1234', 'Car', 'Honda City', '9876543210'),
(2, 'Priya Nair', 'KA05MN5678', 'SUV', 'Hyundai Creta', '9845012345'),
(3, 'Rohan Verma', 'MH12CD9012', 'Bike', 'Royal Enfield Classic 350', '9765432109'),
(4, 'Sneha Reddy', 'KA03EF3456', 'Car', 'Maruti Suzuki Swift', '9900112233'),
(5, 'Vikram Patel', 'GJ01GH7890', 'Truck', 'Tata Ace Gold', '9825098250');

INSERT IGNORE INTO mechanics (mechanic_id, name, specialization, phone) VALUES
(1, 'Rajesh Kumar', 'Engine & Transmission', '9123456780'),
(2, 'Suresh Babu', 'Brakes & Suspension', '9234567891'),
(3, 'Anil Deshmukh', 'Electrical & Diagnostics', '9345678902'),
(4, 'Manoj Yadav', 'General Maintenance & AC', '9456789013');

INSERT IGNORE INTO services (service_id, vehicle_id, mechanic_id, service_date, service_type, description, service_cost) VALUES
(1, 1, 1, '2026-10-15', 'Periodic Maintenance', 'Engine oil replacement, oil filter change, and 20-point inspection.', 3200.00),
(2, 1, 2, '2026-11-20', 'Brake Service', 'Front brake pad replacement and brake fluid top-up.', 2450.00),
(3, 2, 4, '2026-11-05', 'AC Repair', 'AC compressor gas refill and cabin air filter cleaning.', 2800.00),
(4, 3, 1, '2026-11-12', 'Engine Tune-up', 'Spark plug cleaning, chain lubrication, and carburetor tuning.', 1250.00),
(5, 4, 3, '2026-11-28', 'Electrical Diagnostics', 'Battery health check, alternator belt replacement, and ECU scan.', 1900.00),
(6, 2, 2, '2026-12-01', 'Wheel Alignment', '4-wheel alignment, balancing, and suspension bush check.', 1600.00),
(7, 5, 1, '2026-12-04', 'Full Overhaul', 'Clutch plate replacement, gear oil change, and coolant flush.', 6500.00);
