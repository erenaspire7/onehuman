// The savings model behind /savings. A model, not measured data: every number comes from the
// sliders and these prices.
export const PRICES = {
  /** The trial everyone gets, in dollars of compute. */
  small: 1,
  /** The bigger trial for verified people. */
  big: 5,
  /** OneHuman's cut of what assistants pay a platform past the trial (illustrative).
   * Verifying a person is free: there is no fee per sign-up. */
  paymentCut: 0.02,
}

export interface Assumptions {
  realUsers: number
  farmedAccounts: number
  /** Share of real users who can verify with Concordium ID, 0 to 1. */
  coverage: number
  /** Share of farmed accounts that verify with bought or rented IDs, 0 to 1. */
  boughtIds: number
}

export interface Outcome {
  key: 'none' | 'drip' | 'onehuman'
  name: string
  /** Trial compute the platform pays for, in dollars. Verification itself is free. */
  cost: number
  /** Real users who got the full $5 trial. */
  fullTrials: number
}

export function compare(a: Assumptions): Outcome[] {
  const everyone = a.realUsers + a.farmedAccounts
  const verifiedReal = a.realUsers * a.coverage
  const verifiedFarm = a.farmedAccounts * a.boughtIds
  const verified = verifiedReal + verifiedFarm
  return [
    { key: 'none', name: 'No defence', cost: everyone * PRICES.big, fullTrials: a.realUsers },
    { key: 'drip', name: 'Small trial for all', cost: everyone * PRICES.small, fullTrials: 0 },
    {
      key: 'onehuman',
      name: 'OneHuman',
      cost: everyone * PRICES.small + verified * (PRICES.big - PRICES.small),
      fullTrials: verifiedReal,
    },
  ]
}
