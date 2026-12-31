import "./env.js";
import { syncProductEmbeddings } from "./catalog-index.js";
import { pool } from "./tools.js";

try {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const indexed = await syncProductEmbeddings(db);
    await db.query(
      `DELETE FROM northwind_embeddings e
       WHERE e.source_table='products'
         AND NOT EXISTS (
           SELECT 1 FROM products p WHERE p.product_id::text = e.source_id
         )`,
    );
    await db.query("COMMIT");
    console.log(`Indexed ${indexed} product catalog records.`);
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
} finally {
  await pool.end();
}
