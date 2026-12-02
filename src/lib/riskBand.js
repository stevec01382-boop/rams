// Pure S x L risk-scoring helper, shared by the hazard editor, the RA/COSHH
// step views and the PDF generator. No data lives here -- see
// src/data/seedLibrary.js for the seed content and src/state/LibraryContext
// for the live, admin-editable copy.
// Bands follow the 2026 Hutchi risk matrix (5 x 5):
//   1-4 Low, 5-10 Medium, 11-16 High, 17-25 Very High
// (on a 5 x 5 grid the only scores in those ranges are 1,2,3,4 / 5,6,8,9,10 /
// 12,15,16 / 20,25).
export function riskBand(score) {
  if (score <= 4) return 'low'
  if (score <= 10) return 'medium'
  if (score <= 16) return 'high'
  return 'veryhigh'
}

export const BAND_LABELS = { low: 'LOW', medium: 'MEDIUM', high: 'HIGH', veryhigh: 'VERY HIGH' }

export const REVIEW_MONTHS_DEFAULT = 12
