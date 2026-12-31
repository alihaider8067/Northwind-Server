import type { PoolClient } from "pg";
import { embedTexts, toVectorLiteral } from "./embeddings.js";

type Product = {
  product_id: number;
  product_name: string;
  quantity_per_unit: string | null;
  category_name: string | null;
  category_description: string | null;
};

type ProductFilter = {
  productIds?: number[];
  categoryIds?: number[];
};

export async function syncProductEmbeddings(
  db: PoolClient,
  filter: ProductFilter = {},
): Promise<number> {
  const conditions: string[] = [];
  const params: number[][] = [];

  if (filter.productIds !== undefined) {
    if (filter.productIds.length === 0) return 0;
    params.push(filter.productIds);
    conditions.push(`p.product_id = ANY($${params.length}::int[])`);
  }
  if (filter.categoryIds !== undefined) {
    if (filter.categoryIds.length === 0) return 0;
    params.push(filter.categoryIds);
    conditions.push(`p.category_id = ANY($${params.length}::int[])`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const { rows: products } = await db.query<Product>(
    `SELECT p.product_id, p.product_name, p.quantity_per_unit,
            c.category_name, c.description AS category_description
     FROM products p
     LEFT JOIN categories c ON c.category_id = p.category_id
     ${where}
     ORDER BY p.product_id`,
    params,
  );
  const content = products.map(product => [
    `Product: ${product.product_name}`,
    product.category_name ? `Category: ${product.category_name}` : "",
    product.category_description ? `Category details: ${product.category_description}` : "",
    product.quantity_per_unit ? `Packaging: ${product.quantity_per_unit}` : "",
  ].filter(Boolean).join("\n"));

  const vectors: number[][] = [];
  for (let start = 0; start < content.length; start += 64) {
    vectors.push(...await embedTexts(content.slice(start, start + 64)));
  }

  for (let i = 0; i < products.length; i++) {
    await db.query(
      `INSERT INTO northwind_embeddings
         (source_table, source_id, chunk_index, content, embedding, metadata)
       VALUES ('products', $1, 0, $2, $3::vector, $4::jsonb)
       ON CONFLICT (source_table, source_id, chunk_index)
       DO UPDATE SET content=EXCLUDED.content, embedding=EXCLUDED.embedding,
                     metadata=EXCLUDED.metadata, updated_at=NOW()`,
      [
        String(products[i].product_id),
        content[i],
        toVectorLiteral(vectors[i]),
        JSON.stringify({ product_name: products[i].product_name }),
      ],
    );
  }

  return products.length;
}
