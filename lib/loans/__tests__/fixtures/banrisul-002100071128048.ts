// R103 — o contrato REAL que travou (renovação Banrisul, CEB Empréstimo · PRICE pós · TR).
// Cronograma copiado do contrato (24 parcelas, todo dia 17). Soma provada: 776.456,13.
export const CONTRATO_BANRISUL_71128048 = {
  bank: 'Banrisul',
  contractNumber: '002100071128048',
  dataContratacao: '2026-11-19',
  dataLiberacao: '2026-11-19',
  principal: 608600.0,
  iofFinanciado: 15594.11,
  iofAdicional: 2380.68,
  iof: 17974.79,
  valorFinanciado: 626574.79,
  taxaPreMensal: 0.015,
  cetMensal: 0.0173,
  valorLiquidacao: 630311.96,
  descontoQuitacao: 146144.17,
  somaParcelas: 776456.13,
  parcelas: [
    ['2027-01-17', 33771.47], ['2027-02-17', 32757.51], ['2027-03-17', 32719.39],
    ['2027-04-17', 32680.69], ['2027-05-17', 32641.42], ['2027-06-17', 32601.55],
    ['2027-07-17', 32561.09], ['2027-08-17', 32520.03], ['2027-09-17', 32478.34],
    ['2027-10-17', 32436.03], ['2027-11-17', 32393.09], ['2027-12-17', 32349.5],
    ['2028-01-17', 32305.26], ['2028-02-17', 32260.35], ['2028-03-17', 32214.77],
    ['2028-04-17', 32168.51], ['2028-05-17', 32121.55], ['2028-06-17', 32073.89],
    ['2028-07-17', 32025.52], ['2028-08-17', 31976.42], ['2028-09-17', 31926.58],
    ['2028-10-17', 31875.99], ['2028-11-17', 31824.65], ['2028-12-17', 31772.53],
  ].map(([dueDate, payment], i) => ({ number: i + 1, dueDate: dueDate as string, payment: payment as number })),
}
