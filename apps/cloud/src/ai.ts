// Real answers for the demo platforms, from Workers AI. Each platform has its own role, so an
// assistant using them gets something worth the credits. Daily caps keep it inside the free
// allowance: proven agents have their own, so a farming run (anonymous sign-ups that spend every
// credit, as the demo shows) can't use it up. Past their cap, anonymous sign-ups get a short canned
// answer, still charged in credits; agents past theirs get a refund and "busy".
const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct'
const MAX_TOKENS = 300
export const DAILY_CALLS = { agent: 300, anonymous: 100 }

const ROLES: Record<string, string> = {
  nimbus: 'You are Nimbus, a friendly general-purpose AI chat model.',
  quill: 'You are Quill, an AI writing assistant. You write clear, vivid prose and poetry.',
  atlas: 'You are Atlas, an AI research assistant. You answer with facts, briefly and carefully.',
}

export interface Usage {
  day: string
  /** Calls from accounts that proved an agent at sign-up. */
  calls: number
  /** Calls from anonymous sign-ups, such as the farming script's bots. */
  anonymous?: number
}

export function createAnswerer(ai: Ai, usage: Usage) {
  return (platformId: string) => async (prompt: string, agent: boolean) => {
    const today = new Date().toISOString().slice(0, 10)
    if (usage.day !== today) Object.assign(usage, { day: today, calls: 0, anonymous: 0 })
    if (agent) {
      if (usage.calls >= DAILY_CALLS.agent) throw new Error('daily limit reached')
      usage.calls++
    } else {
      if ((usage.anonymous ?? 0) >= DAILY_CALLS.anonymous)
        return 'A short answer: this platform is busy today, so free trials without a proven agent get a brief reply.'
      usage.anonymous = (usage.anonymous ?? 0) + 1
    }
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
