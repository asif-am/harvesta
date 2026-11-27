import { geminiProvider } from './gemini.js';
import { localQ4Provider } from './localQ4.js';
import { hybridProvider } from './hybrid.js';
import { groqProvider } from './groq.js';
import type { AIProvider, ModelTier, ProviderRequest, ProviderResponse } from '../types.js';

const providers: Record<ModelTier, AIProvider> = {
  local: localQ4Provider,
  hybrid: hybridProvider,
  cloud: geminiProvider,
};

export function getProvider(tier: ModelTier): AIProvider {
  return providers[tier];
}

export function getProviderStatus() {
  return [
    ...Object.entries(providers).map(([tier, provider]) => ({
      tier,
      provider: provider.name,
      available: provider.isAvailable(),
    })),
    { tier: 'cloud-fallback', provider: groqProvider.name, available: groqProvider.isAvailable() },
  ];
}

export async function executeModel(tier: ModelTier, request: ProviderRequest): Promise<ProviderResponse> {
  if (tier === 'local') return localQ4Provider.generate(request);

  const chain: AIProvider[] = [providers[tier], geminiProvider, groqProvider];
  for (const provider of chain) {
    if (!provider.isAvailable()) continue;
    try {
      return await provider.generate(request);
    } catch (error) {
      console.warn(`[AI] ${provider.name} failed:`, error);
    }
  }

  if (localQ4Provider.isAvailable()) {
    console.info('[AI] Falling back to Local Q4 model (offline mode active).');
    return localQ4Provider.generate(request);
  }

  throw new Error('No AI model provider is currently available.');
}

export async function executeModelStream(
  tier: ModelTier,
  request: ProviderRequest,
  onToken: (token: string) => void,
  signal?: AbortSignal,
): Promise<ProviderResponse> {
  if (tier === 'local') {
    if (localQ4Provider.generateStream) return localQ4Provider.generateStream(request, onToken, signal);
    const res = await localQ4Provider.generate(request);
    onToken(res.text);
    return res;
  }

  const chain: AIProvider[] = [providers[tier], geminiProvider, groqProvider];
  for (const provider of chain) {
    if (!provider.isAvailable() || !provider.generateStream) continue;
    try {
      return await provider.generateStream(request, onToken, signal);
    } catch (error) {
      console.warn(`[AI] ${provider.name} stream failed:`, error);
    }
  }

  if (localQ4Provider.isAvailable()) {
    console.info('[AI] Streaming falling back to Local Q4 model.');
    const res = await localQ4Provider.generate(request);
    onToken(res.text);
    return res;
  }

  throw new Error('No AI model provider is currently available for streaming.');
}
