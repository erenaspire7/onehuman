// An assistant's spending budget. The person deposits CCD into OneHuman's budget account from
// their own wallet and sets a monthly cap; their assistant then buys credits over x402 from that
// balance, never past the cap. Every deposit and payment is a transaction on Concordium.
// Amounts are microCCD (1 CCD = 1,000,000).

export interface Budget {
  /** Monthly spending cap. 0 = the assistant can't spend. */
  capMicro: number
  depositedMicro: number
  spentMicro: number
  /** The month spentThisMonthMicro counts, as YYYY-MM. */
  month: string
  spentThisMonthMicro: number
  deposits: { at: number; micro: number; transaction: string }[]
  payments: { at: number; platform: string; micro: number; credits: number; transaction: string }[]
}

export const newBudget = (): Budget => ({
  capMicro: 0,
  depositedMicro: 0,
  spentMicro: 0,
  month: '',
  spentThisMonthMicro: 0,
  deposits: [],
  payments: [],
})

const monthOf = (at: number) => new Date(at).toISOString().slice(0, 7)

/** The budget as of now, with the monthly spend reset when the month has turned. */
export function current(budget: Budget, now: number): Budget {
  if (budget.month !== monthOf(now)) {
    budget.month = monthOf(now)
    budget.spentThisMonthMicro = 0
  }
  return budget
}

export const balanceMicro = (b: Budget) => b.depositedMicro - b.spentMicro

/** Why a payment of this size isn't allowed, or null when it is. */
export function refusal(budget: Budget, micro: number, now: number): string | null {
  const b = current(budget, now)
  if (b.capMicro <= 0) return 'no_cap'
  if (b.spentThisMonthMicro + micro > b.capMicro) return 'over_cap'
  if (balanceMicro(b) < micro) return 'no_funds'
  return null
}

export function recordPayment(budget: Budget, payment: Budget['payments'][number]): void {
  const b = current(budget, payment.at)
  b.spentMicro += payment.micro
  b.spentThisMonthMicro += payment.micro
  b.payments.push(payment)
}

export const ccd = (micro: number) =>
  `${(micro / 1_000_000).toLocaleString('en', { maximumFractionDigits: 6 })} CCD`
