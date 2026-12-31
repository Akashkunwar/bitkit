/** One person or one organisation, in the shape CSL-JSON uses. An organisation has only `literal`. */
export type CslName = {
  family?: string
  given?: string
  suffix?: string
  literal?: string
}

export type CslDate = {
  /** [[year, month, day]], with a second entry for a range. Month and day can be left off. */
  'date-parts'?: number[][]
  /** 1 spring, 2 summer, 3 autumn, 4 winter. */
  season?: number
  circa?: boolean
  /** Printed as it is, for "forthcoming" and the like. */
  literal?: string
}

/** A source in CSL-JSON: https://docs.citationstyles.org/en/stable/specification.html#appendix-iv-variables */
export type CslItem = {
  type: string
  [variable: string]: string | number | CslName[] | CslDate | undefined
}
