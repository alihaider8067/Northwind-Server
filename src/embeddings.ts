import { env, pipeline } from "@huggingface/transformers";
import type { FeatureExtractionPipeline } from "@huggingface/transformers";
import { tmpdir } from "node:os";
import { join } from "node:path";

const model = "onnx-community/all-MiniLM-L6-v2-ONNX";
export const EMBEDDING_DIMENSIONS = 384;

env.cacheDir = process.env.TRANSFORMERS_CACHE ?? join(tmpdir(), "northwind-transformers");

let extractorPromise: Promise<FeatureExtractionPipeline> | undefined;

const isVector = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length === EMBEDDING_DIMENSIONS &&
  value.every(item => typeof item === "number" && Number.isFinite(item));

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const extractor = await (extractorPromise ??= pipeline("feature-extraction", model));
  const output = await extractor(texts, { pooling: "mean", normalize: true });
  const vectors: unknown = output.tolist();
  if (!Array.isArray(vectors) || vectors.length !== texts.length || !vectors.every(isVector)) {
    throw new Error("Local embedding model returned invalid vectors");
  }

  return vectors;
}

export const toVectorLiteral = (vector: number[]) => `[${vector.join(",")}]`;
