import fs from 'node:fs';
import path from 'node:path';
import { chunkDocument } from './chunker.js';
import { addChunks, getStoreStats, hasDocument, saveStoreToDisk } from './store.js';
import { seedDocuments } from './seed.js';
import type { KnowledgeDocument, KnowledgeChunk } from './types.js';

function detectScriptLanguage(text: string): string {
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0x0900 && code <= 0x097F) return 'hi';
    if (code >= 0x0a80 && code <= 0x0aff) return 'gu';
    if (code >= 0x0980 && code <= 0x09ff) return 'bn';
    if (code >= 0x0b80 && code <= 0x0bff) return 'ta';
    if (code >= 0x0c00 && code <= 0x0c7f) return 'te';
    if (code >= 0x0a00 && code <= 0x0a7f) return 'pa';
  }
  return 'en';
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

export function ingestCsvAdvice(csvFilePath: string, maxRows = 1000): number {
  if (!fs.existsSync(csvFilePath)) {
    console.warn(`[RAG/Ingest] CSV dataset not found at ${csvFilePath}`);
    return 0;
  }

  const content = fs.readFileSync(csvFilePath, 'utf-8');
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  if (lines.length < 2) return 0;

  // Find column header mapping
  const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const colIndex = (name: string) => headers.indexOf(name);

  const idxId = colIndex('id');
  const idxCrop = colIndex('crop_primary');
  const idxCategory = colIndex('category');
  const idxQuestion = colIndex('question');
  const idxAnswer = colIndex('answer');
  const idxCompletion = colIndex('enhanced_completion');
  const idxRegion = colIndex('region');
  const idxSeason = colIndex('season');
  const idxSoil = colIndex('soil_type');
  const idxStage = colIndex('growth_stage');
  const idxPractice = colIndex('farming_practice');
  const idxSeverity = colIndex('severity');

  let ingestedCount = 0;
  const chunksToSave: KnowledgeChunk[] = [];

  // Parse remaining lines (handling multi-line CSV quotes)
  let rowIndex = 0;
  let lineIdx = 1;

  while (lineIdx < lines.length && rowIndex < maxRows) {
    let rawRow = lines[lineIdx];
    // If quotes are unmatched, accumulate subsequent lines
    while ((rawRow.match(/"/g) || []).length % 2 !== 0 && lineIdx + 1 < lines.length) {
      lineIdx++;
      rawRow += '\n' + lines[lineIdx];
    }
    lineIdx++;

    const cols = parseCsvLine(rawRow);
    if (cols.length < 5) continue;

    const id = cols[idxId] || `in-agri-csv-${rowIndex + 1}`;
    if (hasDocument(id)) {
      rowIndex++;
      continue;
    }

    const crop = cols[idxCrop] || 'general';
    const category = cols[idxCategory] || 'agronomy';
    const question = cols[idxQuestion]?.trim() || '';
    const answer = cols[idxAnswer]?.trim() || cols[idxCompletion]?.trim() || '';
    const region = cols[idxRegion] || '';
    const season = cols[idxSeason] || '';
    const soil = cols[idxSoil] || '';
    const stage = cols[idxStage] || '';
    const practice = cols[idxPractice] || '';
    const severity = cols[idxSeverity] || '';

    if (!answer || answer.length < 30) continue;

    const lang = detectScriptLanguage(question + ' ' + answer);
    const shortTitle = question.split('\n')[0].replace(/^\[[^\]]+\]\s*/, '').slice(0, 90) || `${crop} agronomic advice`;

    const docContent = [
      `TOPIC: ${shortTitle}`,
      crop ? `CROP: ${crop}` : '',
      region ? `AGRO-CLIMATIC REGION: ${region}` : '',
      season ? `SEASON: ${season}` : '',
      soil ? `SOIL TYPE: ${soil}` : '',
      stage ? `GROWTH STAGE: ${stage}` : '',
      `RECOMMENDED AGRONOMIC ACTION:`,
      answer,
    ].filter(Boolean).join('\n');

    const doc: KnowledgeDocument = {
      id,
      title: `${crop ? crop.toUpperCase() + ' · ' : ''}${shortTitle}`,
      source: 'ICAR-KVK National Agricultural Advisory Extension',
      content: docContent,
      crop,
      category,
      region,
      state: region.replace(/_/g, ' '),
      season,
      soilType: soil,
      growthStage: stage,
      severity,
      language: lang,
      publishedAt: '2024-2025',
      tags: [crop, category, season, soil, stage, practice, region].filter(Boolean),
    };

    const chunks = chunkDocument(doc);
    chunksToSave.push(...chunks);
    ingestedCount++;
    rowIndex++;
  }

  if (chunksToSave.length > 0) {
    addChunks(chunksToSave, false);
    saveStoreToDisk();
    console.log(`[RAG/Ingest] Successfully ingested ${ingestedCount} documents (${chunksToSave.length} chunks) from CSV.`);
  }

  return ingestedCount;
}

export function ingestKisanvaaniQa(jsonlPath: string, maxItems = 500): number {
  if (!fs.existsSync(jsonlPath)) return 0;

  const content = fs.readFileSync(jsonlPath, 'utf-8');
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let ingested = 0;
  const chunksToSave: KnowledgeChunk[] = [];

  for (let i = 0; i < lines.length && ingested < maxItems; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      const item = JSON.parse(line);
      const q = (item.question || '').trim();
      const a = (item.answers || item.answer || '').trim();

      if (q.length < 15 || a.length < 35) continue;

      const id = `kv-qa-${i + 1}`;
      if (hasDocument(id)) continue;

      const doc: KnowledgeDocument = {
        id,
        title: q.slice(0, 100),
        source: 'Kisanvaani Verified Agricultural Q&A',
        content: `QUESTION: ${q}\n\nRECOMMENDED PRACTICE: ${a}`,
        category: 'general_agronomy',
        language: detectScriptLanguage(q + ' ' + a),
        tags: ['agronomy', 'practices', 'farming'],
      };

      const chunks = chunkDocument(doc);
      chunksToSave.push(...chunks);
      ingested++;
    } catch {
      // ignore malformed lines
    }
  }

  if (chunksToSave.length > 0) {
    addChunks(chunksToSave, false);
    saveStoreToDisk();
    console.log(`[RAG/Ingest] Successfully ingested ${ingested} Q&A items from Kisanvaani.`);
  }

  return ingested;
}

export function seedKnowledgeBase(forceReindex = false): void {
  // If chunks already exist and not forcing, keep persistent store
  const stats = getStoreStats();
  if (!forceReindex && stats.totalChunks > 20) {
    console.log(`[RAG/Seed] Knowledge base already contains ${stats.totalChunks} chunks across ${stats.uniqueDocuments} documents.`);
    return;
  }

  console.log('[RAG/Seed] Initializing knowledge base indexing...');

  // 1. Seed ICAR core standard documents
  const seedChunks: KnowledgeChunk[] = [];
  for (const doc of seedDocuments) {
    if (!hasDocument(doc.id)) {
      seedChunks.push(...chunkDocument(doc));
    }
  }
  if (seedChunks.length > 0) {
    addChunks(seedChunks, false);
    console.log(`[RAG/Seed] Indexed ${seedChunks.length} baseline ICAR standard chunks.`);
  }

  // 2. Ingest Multilingual Indian Agri Advice CSV
  const csvPath = path.resolve(process.cwd(), 'data/datasets/qa/indian_agri_advice_multilingual.csv');
  ingestCsvAdvice(csvPath, 800);

  // 3. Ingest Kisanvaani core agronomy QA
  const jsonlPath = path.resolve(process.cwd(), 'data/datasets/qa/kisanvaani_qa.jsonl');
  ingestKisanvaaniQa(jsonlPath, 300);

  saveStoreToDisk();
  const finalStats = getStoreStats();
  console.log(`[RAG/Seed] Indexing complete! Total knowledge base: ${finalStats.totalChunks} chunks in ${finalStats.uniqueDocuments} documents.`);
}
