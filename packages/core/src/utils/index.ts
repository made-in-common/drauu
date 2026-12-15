export function numSort(a: number, b: number): number {
  return a - b
}

function getSymbol(a: number): number {
  if (a < 0)
    return -1
  return 1
}

export function splitNum(a: number): [number, number] {
  return [
    Math.abs(a),
    getSymbol(a),
  ]
}

/**
 * @see https://stackoverflow.com/questions/6860853/generate-random-string-for-div-id/6860916
 */
export function guid(): string {
  const S4 = (): string => (((1 + Math.random()) * 0x10000) | 0).toString(16).substring(1)
  return (`${S4() + S4()}-${S4()}-${S4()}-${S4()}-${S4()}${S4()}${S4()}`)
}

export const D = 2
