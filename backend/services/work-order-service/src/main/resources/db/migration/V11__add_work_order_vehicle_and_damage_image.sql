ALTER TABLE work_orders
    ADD COLUMN vehicle_brand_snapshot VARCHAR(100) NULL AFTER vehicle_id,
    ADD COLUMN vehicle_model_snapshot VARCHAR(100) NULL AFTER vehicle_brand_snapshot,
    ADD COLUMN damage_image_url VARCHAR(500) NULL AFTER customer_note;
