export function number(value: number, precision = 2) {
  return value.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
}

export function money(value: number, currency = 'USD', precision = 2) {
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  })
}

export function signed(value: number, precision = 2) {
  return `${value > 0 ? '+' : ''}${number(value, precision)}`
}

export function percent(value: number, precision = 2) {
  return `${signed(value, precision)}%`
}

export function direction(value: number) {
  return value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral'
}

export function date(value: string) {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

export function clock(value: string) {
  return new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })
}
