import type {
  Intent,
  RagSource,
  SupportedLanguage,
} from '../types.js';

const RAG_SERVICE_URL =
  (
    process.env.RAG_SERVICE_URL ||
    'http://localhost:4102'
  ).replace(/\/$/, '');

interface RagRequest {
  query: string;

  intent: Intent;

  language: SupportedLanguage;

  state?: string;

  crop?: string;

  limit?: number;
}

interface RagResponse {
  sources?: RagSource[];
}

export async function retrieveKnowledge(
  input: RagRequest,
): Promise<RagSource[]> {
  // 1. If explicit external RAG_SERVICE_URL is set, use HTTP
  if (process.env.RAG_SERVICE_URL) {
    try {
      const response = await fetch(
        `${RAG_SERVICE_URL}/retrieve`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(3500),
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...input,
            limit: input.limit ?? 5,
          }),
        },
      );

      if (response.ok) {
        const data = (await response.json()) as RagResponse;
        if (data.sources && data.sources.length > 0) {
          return data.sources;
        }
      }
    } catch (httpError) {
      console.warn('[RAG] External service call failed, falling back to in-process:', httpError);
    }
  }

  // 2. Default: In-Process RAG Retrieval (Zero-latency)
  try {
    const isCompiled = import.meta.url.includes('/dist/') || import.meta.url.includes('\\dist\\');
    const ragModulePath = isCompiled ? '../../../../rag/dist/retriever.js' : '../../../../rag/src/retriever.js';
    const ragModule = (await import(ragModulePath)) as any;
    const result = await ragModule.retrieve({
      query: input.query,
      crop: input.crop,
      state: input.state,
      language: input.language,
      limit: input.limit ?? 5,
    });

    // retrieve() returns a flat ChunkResult[] array, not { sources: [] }
    const sources: any[] = Array.isArray(result) ? result : (result?.sources ?? []);
    if (sources.length > 0) {
      return sources.map((chunk: any, index: number) => ({
        id: String(chunk.id ?? chunk.chunkId ?? `rag-${index}`),
        title: chunk.title,
        content: chunk.content,
        source: chunk.source || 'ICAR Research Institute',
        url: chunk.url,
        score: chunk.score,
        publishedAt: chunk.publishedAt,
      }));
    }
  } catch (inProcessError) {
    console.warn('[RAG] In-process retrieval notice:', inProcessError);
  }

  return [];
}

export function formatRagContext(
  sources: RagSource[],
  isLocalCompact = false,
): string {
  if (!sources.length) {
    return '';
  }

  if (isLocalCompact) {
    return `[ICAR RESEARCH GROUND TRUTH]\n${sources
      .map(
        (source, index) =>
          `Fact ${index + 1} (${source.title}): ${source.content.replace(/\s+/g, ' ').trim()}`,
      )
      .join('\n')}`.trim();
  }

  return `
TRUSTED AGRICULTURAL KNOWLEDGE
==============================

${sources
  .map(
    (source, index) => `
SOURCE ${index + 1}

Title: ${source.title}
Publisher: ${source.source}
${source.url ? `URL: ${source.url}` : ''}
${source.publishedAt ? `Date: ${source.publishedAt}` : ''}

${source.content}
`.trim(),
  )
  .join('\n\n')}

RULES:

Use these sources when relevant.

Do not invent citations.

If retrieved evidence conflicts with your general knowledge,
prefer the retrieved agricultural evidence unless it is clearly
invalid or unsafe.
`.trim();
}


export interface SyncKnowledgeRequest {
  crops?: string[];
  state?: string;
  soil?: string;
  language?: string;
  limit?: number;
}

export interface SyncKnowledgeResult {
  ok: boolean;
  count: number;
  cropsSynced: string[];
  stateSynced?: string;
  chunks: RagSource[];
  timestamp: string;
}

export async function syncKnowledge(
  input: SyncKnowledgeRequest,
): Promise<SyncKnowledgeResult> {
  try {
    const response = await fetch(`${RAG_SERVICE_URL}/sync`, {
      method: 'POST',
      signal: AbortSignal.timeout(3000),
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        crops: input.crops ?? [],
        state: input.state,
        soil: input.soil,
        language: input.language,
        limit: input.limit ?? 25,
      }),
    });

    if (!response.ok) {
      console.warn(`[RAG/Sync] Service returned HTTP ${response.status}`);
      return {
        ok: false,
        count: 0,
        cropsSynced: input.crops ?? [],
        stateSynced: input.state,
        chunks: [],
        timestamp: new Date().toISOString(),
      };
    }

    const data = (await response.json()) as any;
    return {
      ok: true,
      count: data.count ?? data.chunks?.length ?? 0,
      cropsSynced: data.cropsSynced ?? input.crops ?? [],
      stateSynced: data.stateSynced ?? input.state,
      chunks: (data.chunks ?? []) as RagSource[],
      timestamp: data.timestamp ?? new Date().toISOString(),
    };
  } catch (error) {
    console.warn('[RAG/Sync] Knowledge sync failed, falling back to local fallback cache:', error);
    return {
      ok: false,
      count: 0,
      cropsSynced: input.crops ?? [],
      stateSynced: input.state,
      chunks: [],
      timestamp: new Date().toISOString(),
    };
  }
}
