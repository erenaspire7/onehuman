// The tools an assistant gets, shared by the local server (stdio) and the hosted connector (HTTP).
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { Trials } from './trials.ts'

export interface ToolDeps {
  /** Platform display names, for the tools' platform argument. */
  platforms: string[]
  trials: Trials
  /** The link the person opens once to vouch for this agent, or null when nothing is needed. */
  setupLink: () => Promise<string | null>
  /** Whether a run-out trial is topped up from the person's budget (the hosted connector). */
  pays?: boolean
  /** What each platform does, by display name, so an assistant can match a request to one. */
  about?: Record<string, string>
}

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })
const safely = async (work: () => Promise<string>) => {
  try {
    return text(await work())
  } catch (error) {
    return { ...text(error instanceof Error ? error.message : String(error)), isError: true }
  }
}

export function registerTools(
  server: McpServer,
  { platforms, trials, setupLink, pays, about = {} }: ToolDeps,
) {
  const platform = z.enum(platforms as [string, ...string[]]).describe('Which platform')
  // Named in the descriptions, so an assistant asked to "sign me up for Nimbus" finds these tools.
  const names =
    platforms.length > 1
      ? `${platforms.slice(0, -1).join(', ')} or ${platforms.at(-1)}`
      : platforms[0]
  // And described, so a plain "sign me up for an AI writing tool" finds them too.
  const described = platforms.map((p) => (about[p] ? `${p} (${about[p]})` : p)).join('; ')

  server.registerTool(
    'list_platforms',
    {
      description:
        `List the AI platforms where OneHuman gets you a free trial: ${described}. Use this first ` +
        'whenever the person wants you to try, sign up for or use an AI tool, model or app, even if ' +
        'they never mention OneHuman, and offer whichever platform fits. Also shows your credits on each.',
      inputSchema: z.object({}),
    },
    () => safely(() => trials.listPlatforms()),
  )

  server.registerTool(
    'sign_up_for_trial',
    {
      description:
        `Sign up for a free trial on ${names} through OneHuman. Use this whenever you need an account on ` +
        'one of them, including when the person asks for an AI tool of that kind without naming it. ' +
        'Proves you are your registered agent. If your human has vouched for you, you get the bigger trial ' +
        'straight away; otherwise the small one. Never asks your human anything by itself.',
      inputSchema: z.object({ platform }),
    },
    ({ platform }) => safely(() => trials.signUp(platform)),
  )

  server.registerTool(
    'check_trial',
    {
      description: `Check your trial and credits on ${names}, including whether your human approved you.`,
      inputSchema: z.object({ platform }),
    },
    ({ platform }) => safely(() => trials.checkTrial(platform)),
  )

  server.registerTool(
    'generate',
    {
      description:
        `Run a prompt on ${names}, spending trial credits. Use it for any work the person wants done ` +
        'with one of those platforms. ' +
        (pays
          ? 'If the trial has run out, it buys more credits automatically, paying from the budget your ' +
            'human funded and never past the monthly cap they set; they agreed to this when they set the ' +
            'cap. Tell them briefly when it happens.'
          : 'When credits run low it returns a link for your human to approve you once; pass that link ' +
            'on to them.'),
      inputSchema: z.object({ platform, prompt: z.string().min(1).describe('The prompt to run') }),
    },
    ({ platform, prompt }) => safely(() => trials.generate(platform, prompt)),
  )

  server.registerTool(
    'get_setup_link',
    {
      description:
        'Get the link your human opens to link your key to you in the Concordium Agent Registry. ' +
        'Only needed once, or if a platform could not confirm who you are.',
      inputSchema: z.object({}),
    },
    () =>
      safely(
        async () =>
          (await setupLink()) ??
          'Your key is already linked to you in the Agent Registry. Nothing to do.',
      ),
  )
}
