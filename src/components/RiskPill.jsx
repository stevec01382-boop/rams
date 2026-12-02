import React from 'react'
import { riskBand, BAND_LABELS } from '../lib/riskBand.js'

export function scoreOf(s, l) { return Number(s || 0) * Number(l || 0) }

export default function RiskPill({ s, l }) {
  const score = scoreOf(s, l)
  const band = riskBand(score)
  const cls = { low: 'risk-low', medium: 'risk-med', high: 'risk-high', veryhigh: 'risk-vhigh' }[band]
  return <span className={`pill ${cls}`}>{score} · {BAND_LABELS[band]}</span>
}
