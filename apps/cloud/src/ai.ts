// Real answers for the demo platforms, from Workers AI. Each platform has its own role, so an
// assistant using them gets something worth the credits. A daily cap keeps farming runs (which
// spend every credit they get, as the demo shows) inside the free allowance.
const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct'
const MAX_TOKENS = 300
export const DAILY_CALLS = 400

const ROLES: Record<string, string> = {
  nimbus: 'You are Nimbus, a friendly general-purpose AI chat model.',
  quill: 'You are Quill, an AI writing assistant. You write clear, vivid prose and poetry.',
  atlas: 'You are Atlas, an AI research assistant. You answer with facts, briefly and carefully.',
}

export interface Usage {
  day: string
  calls: number
}

export function createAnswerer(ai: Ai, usage: Usage) {
  return (platformId: string) => async (prompt: string) => {
    const today = new Date().toISOString().slice(0, 10)
    if (usage.day !== today) Object.assign(usage, { day: today, calls: 0 })
    if (usage.calls >= DAILY_CALLS) throw new Error('daily limit reached')
    usage.calls++
    const result = (await ai.run(MODEL, {
      messages: [
        {
          role: 'system',
          content: `${ROLES[platformId] ?? 'You are a helpful AI assistant.'} Keep answers under 200 words.`,
        },
        { role: 'user', content: prompt.slice(0, 4000) },
      ],
      max_tokens: MAX_TOKENS,
    })) as { response?: string }
    const text = result.response?.trim()
    if (!text) throw new Error('empty answer')
    return text
  }
}
