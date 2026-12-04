// Resets the deployed demo for a clean take, then optionally seeds the farming the video shows.
// Usage: pnpm --filter @onehuman/cloud run reset-demo -- [--seed] [--clear-connections]
//   --seed               50 bots on Nimbus's $1 trial, then 5 impostors claiming agent #1417 on Atlas
//   --clear-connections  also remove every connector link (assistants must be re-added)
// Reads the admin key from .cloud-secrets.json, which the deploy script writes.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const here = new URL('..', import.meta.url).pathname
const args = process.argv.slice(2)
const { ADMIN_KEY } = JSON.parse(readFileSync(`${here}.cloud-secrets.json`, 'utf8')) as {
  ADMIN_KEY: string
}
const SUB = 'erenaspire7-xyz.workers.dev'
const WEB = `https://onehuman.${SUB}`

const response = await fetch(
  `${WEB}/v1/admin/reset${args.includes('--clear-connections') ? '?connections=clear' : ''}`,
  { method: 'POST', headers: { Authorization: `Bearer ${ADMIN_KEY}` } },
)
console.log('reset:', response.status, await response.text())

if (args.includes('--seed')) {
  const farm = (...extra: string[]) =>
    execFileSync('npx', ['tsx', '../examples/scripts/farm.ts', ...extra], {
      cwd: here,
      stdio: 'inherit',
    })
  farm('--bots', '50', '--spread', '10', '--platform', `https://onehuman-nimbus.${SUB}`)
  farm('--bots', '5', '--impersonate', '1417', '--platform', `https://onehuman-atlas.${SUB}`)
  console.log(`Seeded. Dashboard: https://onehuman-demo.${SUB}`)
}
