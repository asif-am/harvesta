import fs from 'node:fs';
import path from 'node:path';
import type { KnowledgeChunk } from './types.js';

const STORE_PATH = path.resolve(
  process.cwd(),
  process.env.RAG_STORE_PATH || 'data/knowledge/knowledge_store.json',
);

let chunks: KnowledgeChunk[] = [];
const docIdToChunkIndices = new Map<string, number[]>();

function ensureDir(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function loadStoreFromDisk(): boolean {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const loaded = JSON.parse(raw);
      if (Array.isArray(loaded) && loaded.length > 0) {
        chunks = loaded;
        rebuildIndex();
        console.log(`[RAG/Store] Loaded ${chunks.length} chunks from persistent store at ${STORE_PATH}`);
        return true;
      }
    }
  } catch (err) {
    console.warn('[RAG/Store] Failed to load store from disk:', err);
  }
  return false;
}

export function saveStoreToDisk(): void {
  try {
    ensureDir(STORE_PATH);
    fs.writeFileSync(STORE_PATH, JSON.stringify(chunks, null, 2), 'utf-8');
  } catch (err) {
    console.error('[RAG/Store] Failed to save store to disk:', err);
  }
}

function rebuildIndex() {
  docIdToChunkIndices.clear();
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const indices = docIdToChunkIndices.get(chunk.id) || [];
    indices.push(i);
    docIdToChunkIndices.set(chunk.id, indices);
  }
}

export function hasDocument(docId: string): boolean {
  return docIdToChunkIndices.has(docId);
}

export function addChunk(chunk: KnowledgeChunk, autoSave = true): void {
  const index = chunks.length;
  chunks.push(chunk);
  const indices = docIdToChunkIndices.get(chunk.id) || [];
  indices.push(index);
  docIdToChunkIndices.set(chunk.id, indices);
  if (autoSave) {
    saveStoreToDisk();
  }
}

export function addChunks(newChunks: KnowledgeChunk[], autoSave = true): void {
  if (!newChunks.length) return;
  for (const chunk of newChunks) {
    // If document already exists, avoid duplicate chunk addition
    const existing = chunks.some((c) => c.chunkId === chunk.chunkId);
    if (!existing) {
      const index = chunks.length;
      chunks.push(chunk);
      const indices = docIdToChunkIndices.get(chunk.id) || [];
      indices.push(index);
      docIdToChunkIndices.set(chunk.id, indices);
    }
  }
  if (autoSave) {
    saveStoreToDisk();
  }
}

export function deleteDocument(docId: string): boolean {
  if (!docIdToChunkIndices.has(docId)) return false;
  chunks = chunks.filter((c) => c.id !== docId);
  rebuildIndex();
  saveStoreToDisk();
  return true;
}

export function getChunks(): KnowledgeChunk[] {
  return [...chunks];
}

export function clearStore(): void {
  chunks = [];
  docIdToChunkIndices.clear();
  saveStoreToDisk();
}

export function getStoreStats() {
  const uniqueDocIds = new Set(chunks.map((item) => item.id));
  const sources = new Set(chunks.map((item) => item.source).filter(Boolean));
  const languages = new Set(chunks.map((item) => item.language).filter(Boolean));
  const crops = new Set(chunks.map((item) => item.crop).filter(Boolean));
  const states = new Set(chunks.map((item) => item.state || item.region).filter(Boolean));
  const categories = new Set(chunks.map((item) => item.category).filter(Boolean));

  return {
    totalChunks: chunks.length,
    uniqueDocuments: uniqueDocIds.size,
    sourcesCount: sources.size,
    sources: Array.from(sources).slice(0, 15),
    languages: Array.from(languages),
    crops: Array.from(crops).slice(0, 20),
    states: Array.from(states).slice(0, 15),
    categories: Array.from(categories),
    storagePath: STORE_PATH,
  };
}
