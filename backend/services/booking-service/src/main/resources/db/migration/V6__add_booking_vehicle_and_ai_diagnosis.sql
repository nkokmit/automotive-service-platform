ALTER TABLE bookings
    ADD COLUMN vehicle_brand_snapshot VARCHAR(100) NULL AFTER license_plate_snapshot,
    ADD COLUMN vehicle_model_snapshot VARCHAR(100) NULL AFTER vehicle_brand_snapshot,
    ADD COLUMN symptom_summary TEXT NULL AFTER customer_note,
    ADD COLUMN damage_image_url VARCHAR(500) NULL AFTER symptom_summary;
