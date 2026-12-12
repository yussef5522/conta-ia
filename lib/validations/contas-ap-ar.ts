// Sprint 4.0.1.a — Validações de Contas a Pagar/Receber + Customer.

import { MEIOS } from '@/lib/contas-pagar/meio'
import { vencimentoDoModo } from '@/lib/contas-pagar/porta-rapida-puro'
import { z } from 'zod'

// Customer (cliente) — espelha fornecedor schema.
export const customerSchema = z.object({
  razaoSocial: z.string().min(1, 'Razão social obrigatória').max(200),
  nomeFantasia: z.string().max(200).optional().nullable(),
  cnpj: z
    .string()
    .regex(/^\d{14}$/, 'CNPJ deve ter 14 dígitos numéricos')
    .optional()
    .nullable(),
  cpf: z
    .string()
    .regex(/^\d{11}$/, 'CPF deve ter 11 dígitos numéricos')
    .optional()
    .nullable(),
  email: z.string().email('Email inválido').optional().nullable(),
  phone: z.string().max(40).optional().nullable(),
  categoryId: z.string().cuid().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
})

export type CustomerInput = z.infer<typeof customerSchema>

// Conta a pagar (PAYABLE).
//   - bankAccountId opcional (user pode não saber ainda qual conta usará)
//   - dueDate obrigatório (data esperada de pagamento)
//   - amount positivo
//   - supplier opcional, customer NÃO se aplica (use contaAReceber)
export const contaAPagarCreateSchema = z.object({
  companyId: z.string().cuid('companyId inválido'),
  description: z.string().min(1, 'Descrição obrigatória').max(255),
  amount: z.coerce.number().positive('Valor deve ser positivo'),
  // ⭐ R182 — vazio/nulo chega como AUSENTE (⛔ `z.coerce.date(null)` viraria 01/01/1970); quem decide é o `.transform` abaixo
  dueDate: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.date().optional()),
  bankAccountId: z.string().cuid().optional().nullable(),
  categoryId: z.string().cuid().optional().nullable(),
  supplierId: z.string().cuid().optional().nullable(),
  competenceDate: z.coerce.date().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  // Sprint Fix-Caixa-Vinculo (08/06/2026): se informado + bankAccountId,
  // "lança já paga" — cria EFFECTED em vez de PAYABLE + atualiza saldo.
  paymentDate: z.coerce.date().optional().nullable(),
  // ⭐ R159① (10/12) — "como vamos pagar": boleto · pix · dinheiro · cartao; vazio = a regra decide (ou sem meio)
  meioPlanejado: z.enum(MEIOS).optional().nullable(),
  // ⭐ R161 (11/12) — A PORTA RÁPIDA (lei docs/criar-referencia-v1-2.html)
  contaPrevistaId: z.string().cuid().optional().nullable(),
  numeroNota: z.string().max(60).optional().nullable(),
  jaPaguei: z.object({ paymentDate: z.coerce.date(), bankAccountId: z.string().cuid('Conta de saída obrigatória') }).optional().nullable(),
  modo: z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('unica') }),
    z.object({ tipo: z.literal('rateio'), linhas: z.array(z.object({
      categoryId: z.string().cuid('Categoria da linha obrigatória'),
      descricao: z.string().max(120).optional().nullable(),
      valor: z.coerce.number().positive('Valor da linha deve ser positivo'),
    })).min(2).max(20) }),
    z.object({ tipo: z.literal('parcelada'), n: z.coerce.number().int().min(2).max(48) }),
    z.object({ tipo: z.literal('repete') }),
  ]).optional(),
}).transform((d, ctx) => {
  // ⭐ R182 — conta JÁ PAGA não pede vencimento: vazio vira a data em que foi paga (o "já paguei" novo OU o legado
  // `paymentDate` + `bankAccountId` no topo, que a rota trata como o mesmo gesto). Sem "já paguei": obrigatório como sempre.
  const pagaEm = d.jaPaguei?.paymentDate ?? (d.paymentDate && d.bankAccountId ? d.paymentDate : null)
  const dueDate = vencimentoDoModo(d.dueDate, pagaEm, !!pagaEm)
  if (!dueDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dueDate'], message: 'Vencimento obrigatório' })
    return z.NEVER
  }
  return { ...d, dueDate }
})

export type ContaAPagarCreateInput = z.infer<typeof contaAPagarCreateSchema>

// Sprint 5.0.3.0a-fix — PATCH conta a pagar pendente (ou já paga).
// Todos os campos são opcionais (partial update). paymentDate=null limpa pagamento.
export const contaAPagarUpdateSchema = z.object({
  description: z.string().min(1, 'Descrição obrigatória').max(255).optional(),
  amount: z.coerce.number().positive('Valor deve ser positivo').optional(),
  dueDate: z.coerce.date().optional(),
  paymentDate: z.coerce.date().nullable().optional(),
  categoryId: z.string().cuid().nullable().optional(),
  supplierId: z.string().cuid().nullable().optional(),
  employeeId: z.string().cuid().nullable().optional(),
  bankAccountId: z.string().cuid().nullable().optional(),
  competenceDate: z.coerce.date().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
})

export type ContaAPagarUpdateInput = z.infer<typeof contaAPagarUpdateSchema>

// Conta a receber (RECEIVABLE). Mesmo shape, mas com customerId em vez de supplierId.
export const contaAReceberCreateSchema = z.object({
  companyId: z.string().cuid('companyId inválido'),
  description: z.string().min(1, 'Descrição obrigatória').max(255),
  amount: z.coerce.number().positive('Valor deve ser positivo'),
  dueDate: z.coerce.date(),
  bankAccountId: z.string().cuid().optional().nullable(),
  categoryId: z.string().cuid().optional().nullable(),
  customerId: z.string().cuid().optional().nullable(),
  competenceDate: z.coerce.date().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  // Sprint Fix-Caixa-Vinculo (08/06/2026): se informado + bankAccountId,
  // "recebe já" — cria EFFECTED + atualiza saldo.
  paymentDate: z.coerce.date().optional().nullable(),
})

export type ContaAReceberCreateInput = z.infer<typeof contaAReceberCreateSchema>

// Efetivação manual (PATCH /api/transacoes/[id]/efetivar).
// Marca PAYABLE/RECEIVABLE como EFFECTED (sem conciliar com OFX).
export const efetivarSchema = z.object({
  paymentDate: z.coerce.date(),
  bankAccountId: z.string().cuid('bankAccountId obrigatório na efetivação'),
})

export type EfetivarInput = z.infer<typeof efetivarSchema>
