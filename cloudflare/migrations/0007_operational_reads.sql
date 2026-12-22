CREATE INDEX IF NOT EXISTS cf_inbounds_management_product
ON dev_inbounds(management_id, product_id);
CREATE INDEX IF NOT EXISTS cf_inbounds_product
ON dev_inbounds(product_id);
CREATE INDEX IF NOT EXISTS cf_inbounds_order_links
ON dev_inbounds(record_key, management_id, product_id, json_extract(data, '$.purchaseOrderId'))
WHERE json_extract(data, '$.purchaseOrderId') IS NOT NULL;
CREATE INDEX IF NOT EXISTS cf_inventory_records_product
ON dev_inventory_records(product_id);
CREATE INDEX IF NOT EXISTS cf_product_management_by_management
ON cf_product_management(management_id);
CREATE INDEX IF NOT EXISTS cf_inventory_parts_product
ON cf_inventory_parts(product_id, management_id, record_key, part_index);
CREATE INDEX IF NOT EXISTS cf_outbox_business_date
ON dev_sheet_outbox(business_date DESC, id ASC);

-- Invalidate historical summaries for any box write, including one from an
-- older Worker during a release. The current Worker writes changed totals back
-- in that same transaction.
CREATE TRIGGER IF NOT EXISTS cf_shipping_total_insert
AFTER INSERT ON dev_inventory_boxes
WHEN (CASE WHEN COALESCE(json_extract(NEW.data, '$.rawStatus'), '') IN ('', 0)
           THEN json_extract(NEW.data, '$.status')
           ELSE json_extract(NEW.data, '$.rawStatus') END) GLOB '*출*고*완*료*'
BEGIN
  DELETE FROM cf_metadata WHERE key = 'purchase-order-shipping:v1:' || NEW.management_id;
END;

CREATE TRIGGER IF NOT EXISTS cf_shipping_total_delete
AFTER DELETE ON dev_inventory_boxes
WHEN (CASE WHEN COALESCE(json_extract(OLD.data, '$.rawStatus'), '') IN ('', 0)
           THEN json_extract(OLD.data, '$.status')
           ELSE json_extract(OLD.data, '$.rawStatus') END) GLOB '*출*고*완*료*'
BEGIN
  DELETE FROM cf_metadata WHERE key = 'purchase-order-shipping:v1:' || OLD.management_id;
END;

CREATE TRIGGER IF NOT EXISTS cf_shipping_total_update
AFTER UPDATE ON dev_inventory_boxes
WHEN OLD.management_id IS NOT NEW.management_id
  OR OLD.product_id IS NOT NEW.product_id
  OR json_extract(OLD.data, '$.quantity') IS NOT json_extract(NEW.data, '$.quantity')
  OR json_extract(OLD.data, '$.status') IS NOT json_extract(NEW.data, '$.status')
  OR json_extract(OLD.data, '$.rawStatus') IS NOT json_extract(NEW.data, '$.rawStatus')
  OR json_extract(OLD.data, '$.shippingType') IS NOT json_extract(NEW.data, '$.shippingType')
BEGIN
  DELETE FROM cf_metadata
  WHERE key IN ('purchase-order-shipping:v1:' || OLD.management_id,
                'purchase-order-shipping:v1:' || NEW.management_id);
END;
