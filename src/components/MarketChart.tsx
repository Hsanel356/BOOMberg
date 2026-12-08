import { useEffect, useRef } from 'react'
import { AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, createChart } from 'lightweight-charts'
import type { UTCTimestamp } from 'lightweight-charts'
import type { Bar } from '../types'

export function MarketChart({ bars, variant, precision, intraday, showVolume }: {
  bars: Bar[]
  variant: 'candles' | 'line'
  precision: number
  intraday: boolean
  showVolume: boolean
}) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!container.current || !bars.length) return
    const chart = createChart(container.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: '#121b29' }, textColor: '#9aa9bd',
        fontFamily: '"IBM Plex Mono", Consolas, monospace', fontSize: 11, attributionLogo: true },
      grid: { horzLines: { color: '#233042' }, vertLines: { color: '#202b3b' } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: '#6f8eab', labelBackgroundColor: '#32455e' },
        horzLine: { color: '#6f8eab', labelBackgroundColor: '#32455e' } },
      timeScale: { timeVisible: intraday, secondsVisible: false, borderColor: '#273547', rightOffset: 3 },
      rightPriceScale: { borderColor: '#273547', scaleMargins: { top: 0.10, bottom: showVolume ? 0.25 : 0.10 } },
    })

    const data = [...new Map(bars.map((bar) => [Math.floor(Date.parse(bar.time) / 1000), bar])).entries()]
      .filter(([timestamp]) => Number.isFinite(timestamp)).sort(([first], [second]) => first - second)
      .map(([time, bar]) => ({ ...bar, time: time as UTCTimestamp }))
    const priceFormat = { type: 'price' as const, precision, minMove: 10 ** -precision }

    if (variant === 'candles') {
      chart.addSeries(CandlestickSeries, {
        priceFormat, upColor: '#50d6ae', downColor: '#fa7e87', borderVisible: false,
        wickUpColor: '#50d6ae', wickDownColor: '#fa7e87',
      }).setData(data)
    } else {
      chart.addSeries(AreaSeries, {
        priceFormat, lineColor: '#6ee6be', topColor: '#6ee6be55', bottomColor: '#6ee6be04', lineWidth: 2,
      }).setData(data.map((bar) => ({ time: bar.time, value: bar.close })))
    }

    if (showVolume) {
      const histogram = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' }, priceScaleId: '', lastValueVisible: false, priceLineVisible: false,
      })
      histogram.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
      histogram.setData(data.filter((bar) => bar.volume !== undefined).map((bar) => ({
        time: bar.time, value: bar.volume ?? 0, color: bar.close >= bar.open ? '#50d6ae40' : '#fa7e8740',
      })))
    }

    chart.timeScale().fitContent()
    return () => chart.remove()
  }, [bars, variant, precision, intraday, showVolume])

  return <div ref={container} className="market-chart" aria-label="Interactive price chart" role="img" />
}
