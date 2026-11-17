import type {
  KnowledgeDocument,
  KnowledgeChunk,
} from './types.js';

const DEFAULT_CHUNK_SIZE = 900;
const DEFAULT_OVERLAP = 150;

export function chunkDocument(
  document: KnowledgeDocument,
  chunkSize = DEFAULT_CHUNK_SIZE,
  overlap = DEFAULT_OVERLAP,
): KnowledgeChunk[] {
  const text =
    document.content
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .trim();

  if (!text) {
    return [];
  }

  if (
    overlap >= chunkSize
  ) {
    throw new Error(
      'Chunk overlap must be smaller than chunk size.',
    );
  }

  const chunks: KnowledgeChunk[] = [];

  let start = 0;
  let chunkIndex = 0;

  while (start < text.length) {
    let end =
      Math.min(
        start + chunkSize,
        text.length,
      );

    /*
     * Prefer ending at a sentence or word boundary.
     */
    if (end < text.length) {
      const sentenceEnd =
        Math.max(
          text.lastIndexOf(
            '. ',
            end,
          ),

          text.lastIndexOf(
            '। ',
            end,
          ),

          text.lastIndexOf(
            '\n',
            end,
          ),
        );

      if (
        sentenceEnd >
        start + chunkSize * 0.55
      ) {
        end =
          sentenceEnd + 1;
      } else {
        const wordEnd =
          text.lastIndexOf(
            ' ',
            end,
          );

        if (
          wordEnd >
          start + chunkSize * 0.55
        ) {
          end = wordEnd;
        }
      }
    }

    const content =
      text
        .slice(start, end)
        .trim();

    if (content) {
      chunks.push({
        ...document,

        chunkId:
          `${document.id}-${chunkIndex}`,

        chunkIndex,

        content,
      });
    }

    if (end >= text.length) {
      break;
    }

    start =
      Math.max(
        end - overlap,
        start + 1,
      );

    chunkIndex++;
  }

  return chunks;
}