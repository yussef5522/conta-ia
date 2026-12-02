// ⭐ CORTESIA MANUAL (GRANTED) COM RASTRO — até a ficha da SALA 3 existir (Sprint Admin 1, 02/12/2026).
//
// Simular (não grava):  npx tsx scripts/dar-cortesia.ts --empresa <companyId> --motivo "<por quê>"
// Gravar:               npx tsx scripts/dar-cortesia.ts --empresa <companyId> --motivo "<por quê>" --confirmar
//
// Motor: lib/subscription/cortesia.ts. Empresa por ID (nunca por nome); aborta se ela não existe neste
// banco. A troca + o rastro (gerenciador_audit_log, CORTESIA_GRANTED, com o motivo) vão juntos.
// O bloqueio solta sozinho em até 30s (o proxy lê o estado ao vivo — R111), sem o cliente re-logar.

import { PrismaClient } from '@prisma/client'
import { darCortesiaGranted } from '../lib/subscription/cortesia'

function arg(nome: string): string | null {
  const i = process.argv.indexOf(nome)
  return i >= 0 ? process.argv[i + 1] ?? null : null
}

async function main() {
  const companyId = arg('--empresa')
  const motivo = arg('--motivo') ?? ''
  const confirmar = process.argv.includes('--confirmar')
  if (!companyId) {
    console.error('uso: npx tsx scripts/dar-cortesia.ts --empresa <companyId> --motivo "<por quê>" [--confirmar]')
    process.exitCode = 2
    return
  }
  const db = new PrismaClient()
  try {
    const r = await darCortesiaGranted({ companyId, motivo, quem: process.env.USER ?? 'dono' }, { confirmar }, db)
    switch (r.tipo) {
      case 'EMPRESA_NAO_EXISTE': console.error(`✗ empresa ${companyId} NÃO existe neste banco — abortado`); process.exitCode = 1; break
      case 'MOTIVO_OBRIGATORIO': console.error('✗ --motivo obrigatório (mín. 5 caracteres)'); process.exitCode = 1; break
      case 'SEM_ASSINATURA': console.error(`✗ empresa ${companyId} sem assinatura (nem dela, nem do dono) — nada a liberar`); process.exitCode = 1; break
      case 'JA_GRANTED': console.log(`= já é GRANTED (sub ${r.subscriptionId}) — nada feito`); break
      case 'SIMULADO': console.log(`SIMULAÇÃO: sub ${r.subscriptionId} ${r.de} → GRANTED${r.ganhaEmpresa ? ' · ganha a empresa como dona' : ''}. Rode com --confirmar pra gravar.`); break
      case 'FEITO': console.log(`✓ sub ${r.subscriptionId} ${r.de} → GRANTED${r.ganhaEmpresa ? ' · ganhou a empresa como dona' : ''} · rastro CORTESIA_GRANTED gravado`); break
    }
  } catch {
    console.error('✗ FALHOU (detalhe omitido: a exceção pode carregar a URI do banco) — nada gravado')
    process.exitCode = 1
  } finally {
    await db.$disconnect()
  }
}

void main()
