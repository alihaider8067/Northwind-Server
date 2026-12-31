CREATE ROLE mcp_app LOGIN PASSWORD 'CHANGE_ME';
GRANT USAGE ON SCHEMA public TO mcp_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO mcp_app;
REVOKE ALL ON app_users FROM PUBLIC, mcp_app;
GRANT INSERT ON customers, orders, order_details TO mcp_app;
GRANT INSERT (product_id, product_name, supplier_id, category_id, quantity_per_unit,
  unit_price, units_in_stock, units_on_order, reorder_level, discontinued)
  ON TABLE products TO mcp_app;
GRANT UPDATE (product_name, supplier_id, category_id, quantity_per_unit, unit_price,
  units_in_stock, units_on_order, reorder_level, discontinued)
  ON TABLE products TO mcp_app;
GRANT INSERT (category_id, category_name, description) ON TABLE categories TO mcp_app;
GRANT UPDATE (category_name, description) ON TABLE categories TO mcp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE northwind_embeddings TO mcp_app;
GRANT USAGE, SELECT ON SEQUENCE northwind_embeddings_id_seq TO mcp_app;
DO $$
DECLARE
  category_sequence text;
BEGIN
  category_sequence := pg_get_serial_sequence('public.categories', 'category_id');
  IF category_sequence IS NOT NULL THEN
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO mcp_app', category_sequence);
  END IF;
END
$$;
GRANT INSERT ON TABLE suppliers TO mcp_app;
GRANT INSERT (territory_id, territory_description, region_id) ON TABLE territories TO mcp_app;
<<<<<<< HEAD
GRANT UPDATE (address, phone) ON customers TO mcp_app;
GRANT UPDATE (company_name, contact_name, contact_title, address, city, region,
  postal_code, country, phone, fax, homepage) ON TABLE suppliers TO mcp_app;
GRANT UPDATE (territory_description, region_id) ON TABLE territories TO mcp_app;
GRANT INSERT (state_id, state_name, state_abbr, state_region) ON TABLE us_states TO mcp_app;
GRANT UPDATE (state_name, state_abbr, state_region) ON TABLE us_states TO mcp_app;
=======
GRANT UPDATE (phone) ON customers TO mcp_app;
>>>>>>> ddd5c7faeb4e8929c75cb86ef2884e703dbf4c60
GRANT UPDATE (discount) ON TABLE order_details TO mcp_app;
GRANT INSERT (employee_id, last_name, first_name, title, title_of_courtesy, birth_date,
  hire_date, address, city, region, postal_code, country, home_phone, extension, notes,
  reports_to, photo_path) ON TABLE employees TO mcp_app;
GRANT UPDATE (last_name, first_name, title, title_of_courtesy, birth_date, hire_date,
  address, city, region, postal_code, country, home_phone, extension, notes, reports_to, photo_path)
  ON TABLE employees TO mcp_app;
ALTER FUNCTION check_login(text, text) SECURITY DEFINER SET search_path = public, pg_temp;
GRANT EXECUTE ON FUNCTION check_login(text, text) TO mcp_app;
