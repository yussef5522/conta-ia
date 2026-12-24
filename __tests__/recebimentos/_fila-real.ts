// A fila REAL da Caçula medida no PASSO 0-B (13/12/2026): 23 notas, valores, tpNF, CFOP, refNFe, mapeados, autorização.
// CNPJ/chave sintéticos; pessoa física só por iniciais. A natureza e o prazo saem das MESMAS funções puras da tela.
import { naturezaDaNota, gestoDoPar, type NotaParaNatureza } from '@/lib/stock/recebimentos/natureza'
import { situacaoDoPrazo } from '@/lib/stock/recebimentos/prazo-sefaz'
import type { DadosDaFila, NotaDaFila } from '@/components/recebimentos/tipos'

type L = [forn: string, emi: string, aut: string, itens: number, vNF: number, tpNF: string, cfop: string, map: number, ref?: string]
const LINHAS: Array<[string, ...L]> = [
  ['PLAST', 'PLAST MAIS SOCIEDADE UNIPESSOAL FILIAL LTDA', '2026-10-02', '2026-10-02', 2, 589, '1', '6108', 0],
  ['ODERICH', 'CONSERVAS ODERICH SA', '2026-10-23', '2026-10-23', 5, 6296.01, '0', '1202', 5, 'ORIG-ODERICH'],
  ['OESA1', 'OESA COMERCIO E REPRESENTACOES SA', '2026-10-24', '2026-10-24', 1, 40.16, '1', '5949', 1],
  ['REFRIMATE', 'REFRIMATE ENGENHARIA DO FRIO', '2026-11-09', '2026-11-09', 1, 3201.68, '1', '5101', 0],
  ['OESA2', 'OESA COMERCIO E REPRESENTACOES SA', '2026-11-10', '2026-11-10', 2, 94.65, '1', '5949', 2],
  ['FRIGV', 'FRIGORIFICO SILVA INDUSTRIA', '2026-11-19', '2026-11-19', 3, 1228.69, '1', '5401', 0],
  ['WS', 'WS DA SILVA PLASTICOS LTDA', '2026-11-23', '2026-11-23', 2, 5604.75, '1', '6101', 0],
  ['SALVADOR', 'SALVADOR COMERCIAL DE MAQ E EQUIP', '2026-11-24', '2026-11-24', 2, 1879.24, '1', '5102', 0],
  ['FRIGD', 'FRIGORIFICO SILVA INDUSTRIA', '2026-11-30', '2026-11-30', 3, 1228.69, '0', '1410', 0],
  ['JPDO', 'J.P.D.O.', '2026-11-30', '2026-11-30', 1, 1000, '1', '5102', 0],
  ['EMBAZEC', 'EMBAZEC EMBALAGENS FLEXIVEIS', '2026-12-01', '2026-11-30', 1, 3400, '1', '6102', 0],
  ['SPALV', 'SPAL INDUSTRIA BRASILEIRA DE BEBIDAS', '2026-12-04', '2026-12-04', 1, 23.79, '1', '5949', 1],
  ['OESA3', 'OESA COMERCIO E REPRESENTACOES SA', '2026-12-05', '2026-12-05', 2, 89.12, '1', '5949', 2],
  ['OESA4', 'OESA COMERCIO E REPRESENTACOES SA', '2026-12-05', '2026-12-05', 2, 52.57, '1', '5949', 2],
  ['SPALD', 'SPAL INDUSTRIA BRASILEIRA DE BEBIDAS', '2026-12-08', '2026-12-07', 1, 23.79, '0', '1949', 1, 'SPALV'],
  ['BRAVO', 'BRAVO BAGS COMERCIO DE MOCHILAS', '2026-12-08', '2026-12-08', 4, 4348.49, '1', '6102', 0],
  ['OESA5', 'OESA COMERCIO E REPRESENTACOES SA', '2026-12-08', '2026-12-08', 3, 35.46, '1', '5949', 3],
  ['FOCATTO', 'FOCATTO DISTRIBUIDORA DE ALIMENTOS', '2026-12-11', '2026-12-11', 2, 1213.44, '1', '5102', 2],
  ['BBBAG', 'BBBAG DIGITAL LTDA', '2026-12-11', '2026-12-11', 1, 1029, '1', '5102', 1],
  ['LATSC', 'LATICINIOS SANTO CRISTO LTDA', '2026-12-11', '2026-12-11', 3, 21551.55, '1', '5101', 3],
  ['OCS', 'O.C.D.S.', '2026-12-11', '2026-12-11', 2, 37.71, '1', '5102', 2],
  ['CIA1', 'CIA DA FRUTA COMERCIO DE FRUTAS', '2026-12-12', '2026-12-12', 0, 14.99, '1', '', 0],
  ['CIA2', 'CIA DA FRUTA COMERCIO DE FRUTAS', '2026-12-13', '2026-12-13', 3, 207, '1', '5102', 3],
]
const cnpjDe = (nome: string) => String(Math.abs([...nome].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))).padStart(14, '1').slice(0, 14)
const chaveDe = (id: string) => `4326${[...id].map((c) => c.charCodeAt(0)).join('')}`.padEnd(44, '0').slice(0, 44)

export function filaReal(hoje = '2026-12-13', naoEPar: ReadonlySet<string> = new Set()): DadosDaFila {
  const orig: NotaParaNatureza = { id: 'ORIG-ODERICH', chave: chaveDe('ORIG-ODERICH'), emitCnpj: cnpjDe('CONSERVAS ODERICH SA'), vNF: 6296.01, tpNF: '1', cfops: ['5102'], refs: [], status: 'CONFIRMADA', dataEmissao: new Date('2026-10-05T12:00:00Z') }
  const notas: NotaParaNatureza[] = LINHAS.map(([id, nome, emi, , , vNF, tpNF, cfop, , ref]) => ({
    id, chave: chaveDe(id), emitCnpj: cnpjDe(nome), vNF, tpNF, cfops: cfop ? [cfop] : [], refs: ref ? [chaveDe(ref)] : [], status: 'AGUARDANDO_MERCADORIA',
    dataEmissao: new Date(`${emi}T12:00:00Z`),
  }))
  const universo = [...notas, orig]
  const fila: NotaDaFila[] = LINHAS.map(([id, nome, emi, aut, itens, vNF, , , map], i) => {
    const nat = naturezaDaNota(notas[i], universo, naoEPar)
    const gesto = nat.par ? gestoDoPar(nat.par) : null
    return {
      id, chave: notas[i].chave, emitNome: nome, emitCnpj: cnpjDe(nome), vNF, dataEmissao: `${emi}T12:00:00.000Z`, nItens: itens,
      naSefaz: null, esperandoDias: Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${emi}T12:00:00Z`)) / 86_400_000),
      adiada: false, motivoAdiada: null, natureza: { ...nat, gesto, compraConferenciaId: gesto === 'PROPOR_ESTORNO' ? 'c-orig-oderich' : null },
      prazo: situacaoDoPrazo(aut, hoje, false), mapeados: map,
      // ⭐ v4 · parte 2 — a CIA1 (só resumo, 0 item) com Ciência aceita está A CAMINHO; as parcelas: 1 por nota de compra
      // com vencimento 30 dias depois da emissão (a WS DA SILVA vence amanhã, a SALVADOR já venceu)
      aCaminho: id === 'CIA1',
      parcelas: id === 'WS' ? [{ dVenc: '2026-12-14', valor: vNF }] : id === 'SALVADOR' ? [{ dVenc: '2026-11-24', valor: vNF }]
        : id === 'BRAVO' ? [0, 1, 2, 3].map((k) => { const q = Math.round((vNF / 4) * 100) / 100; return { dVenc: `2027-01-${String(5 + 7 * k).padStart(2, '0')}`, valor: k < 3 ? q : Math.round((vNF - 3 * q) * 100) / 100 } })
        : [],
      chegouEm: `${emi}T13:00:00.000Z`,
    }
  })
  return {
    dataCorte: '2026-08-19', ultimoDownload: '2026-12-14T02:00:00.000Z', fila,
    arquivadas: [
      { nfeId: 'A1', chave: chaveDe('A1'), emitNome: 'TVG COMERCIO DE PECAS DE REFRIGERACAO', vNF: 15000, dataEmissao: '2026-08-31T12:00:00.000Z', nItens: 3, motivo: 'NAO_E_MINHA', origem: 'MIGRACAO_R178', arquivadaEm: '2026-12-14T03:00:00.000Z', parNfeId: null, parProva: null, prazo: situacaoDoPrazo('2026-08-31', hoje, false), podeDesarquivar: true, manifestacao: null },
      { nfeId: 'A2', chave: chaveDe('A2'), emitNome: 'OESA COMERCIO E REPRESENTACOES SA', vNF: 79.17, dataEmissao: '2026-09-16T12:00:00.000Z', nItens: 3, motivo: 'NAO_E_MINHA', origem: 'MIGRACAO_R178', arquivadaEm: '2026-12-14T03:00:00.000Z', parNfeId: null, parProva: null, prazo: situacaoDoPrazo('2026-09-16', hoje, false), podeDesarquivar: true, manifestacao: null },
      { nfeId: 'A3', chave: chaveDe('A3'), emitNome: 'COOPERATIVA REGIONAL AURIVERDE', vNF: 3004.72, dataEmissao: '2026-10-14T12:00:00.000Z', nItens: 2, motivo: 'RECUSADA_NA_ENTREGA', origem: 'GESTO', arquivadaEm: '2026-12-14T03:05:00.000Z', parNfeId: null, parProva: null, prazo: situacaoDoPrazo('2026-10-14', hoje, false), podeDesarquivar: true, manifestacao: { estado: 'AGENDADA', tpEvento: '210240', saiEm: '2026-12-14T03:15:00.000Z' } },
    ],
    recebidas: [
      { tipo: 'NFE', nfeId: 'R1', conferenceId: 'c1', chave: chaveDe('R1'), nNF: '190771', emitNome: 'POMPEIA SA INDUSTRIA E COMERCIO', vNF: 2525.23, dataEmissao: '2026-12-11T12:00:00.000Z', nItens: 6, confirmadoEm: '2026-12-13T20:01:00.000Z', divergente: false, naoSeRecebe: null },
      { tipo: 'NFE', nfeId: 'R2', conferenceId: 'c2', chave: chaveDe('R2'), nNF: '289763', emitNome: 'A.S.D.S.', vNF: 83.78, dataEmissao: '2026-12-12T12:00:00.000Z', nItens: 2, confirmadoEm: '2026-12-13T19:56:00.000Z', divergente: false, naoSeRecebe: null },
      // ⭐ R194 ① — a entrada manual do mês mora NA MESMA lista (o cartão conta o que a aba lista)
      { tipo: 'MANUAL', nfeId: 'M1', conferenceId: null, chave: '', nNF: null, emitNome: 'BIG GELO', vNF: 70, dataEmissao: '2026-12-06T15:00:00.000Z', nItens: 1, confirmadoEm: '2026-12-06T15:00:00.000Z', divergente: false, naoSeRecebe: null },
    ],
    historicasCount: 294,
    saudeSefaz: { ultimaConsulta: { em: '2026-12-14T02:00:00.000Z', cStat: '137' }, ultimoDownloadBom: { em: '2026-12-14T02:00:00.000Z', ehHoje: true }, bloqueadaAte: null, consultas24h: 21, consumoIndevido24h: 11, lacunas24h: 0, manifestacoes: { agendadas: 1, rejeitadas: 2, noTeto: 0 }, cienciasComErro24h: 1,
      rejeitadasComMotivo: [
        { chave: chaveDe('S1'), tpEvento: '210200', cStat: '596', motivo: 'Rejeicao: Evento apresentado apos o prazo permitido para o evento: [3 meses]', em: '2026-12-14T03:35:00.000Z' },
        { chave: chaveDe('S2'), tpEvento: '210200', cStat: '999', motivo: '2254 - Falha na validação de esquema Xml', em: '2026-11-19T21:17:00.000Z' },
      ] },
    ritmo: { medianaDias: 1, p95Dias: 6, amostra: 412 },
    porDia: Array.from({ length: Number(hoje.slice(8, 10)) }, (_, k) => {
      const dia = `${hoje.slice(0, 8)}${String(k + 1).padStart(2, '0')}`
      const chegam = fila.filter((n) => n.chegouEm.slice(0, 10) === dia)
      // as recebidas NF-e do dia (as 2 de 13/12 — a mesma lista da aba; a entrada manual fica no cartão, não no gráfico)
      const rec = [{ v: 2525.23, d: '2026-12-13' }, { v: 83.78, d: '2026-12-13' }].filter((r) => r.d === dia)
      return { dia, chegaram: chegam.length, chegou: Math.round(chegam.reduce((t, n) => t + (n.vNF ?? 0), 0) * 100) / 100, recebidas: rec.length, recebida: Math.round(rec.reduce((t, r) => t + r.v, 0) * 100) / 100, semDownload: k + 1 >= 7 && k + 1 <= 9 }
    }),
    alarmeDoRobo: [],
    hoje,
  }
}
