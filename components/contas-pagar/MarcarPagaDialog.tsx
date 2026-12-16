'use client'

// Sprint 5.0.3.0a-fix — Modal mini "Marcar como paga".
//
// Só pede data do pagamento (default = hoje). Diferente do "Efetivar pagamento"
// que pede conta bancária + atualiza saldo. Aqui só registra que está paga
// (paymentDate set + status=RECONCILED) — útil pra pagamentos extra-conta.

import { PELE_DO_DIALOGO, BOTAO_DO_DIALOGO } from '@/components/contas-pagar/v2/pele-do-dialogo'
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { formatBRL } from '@/lib/format/money'
import type { PayableRow } from './PayableTable'
import type { BankAccountOption } from './EfetivarDialog'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'

interface Props {
  open: boolean
  conta: PayableRow | null
  onClose: () => void
  /** Sprint contas-pagar/no-scroll-jump: callback recebe a data ISO escolhida
   *  pra que a página faça update otimista da row sem refetch. */
  onDone: (paymentDateISO: string, bankAccountId?: string) => void
  /**
   * ⭐⭐ R90 (30/11) — de qual conta o dinheiro saiu (banco ou caixa/cofre). Pagar tem UM efeito:
   * sem conta de saída a despesa não entra no DRE realizado, e o servidor recusa ensinando.
   */
  bankAccounts?: BankAccountOption[]
}

function todayISO(): string {
  return diaEmBrasilia()
}

export function MarcarPagaDialog({ open, conta, onClose, onDone, bankAccounts = [] }: Props) {
  const { toast } = useToast()
  const [date, setDate] = useState(todayISO())
  const [loading, setLoading] = useState(false)
  const [contaDeSaida, setContaDeSaida] = useState('')

  // Reset data ao abrir
  useEffect(() => {
    if (open) { setDate(todayISO()); setContaDeSaida(conta?.bankAccount?.id ?? '') }
  }, [open, conta?.bankAccount?.id])

  async function executar() {
    if (!conta) return
    setLoading(true)
    try {
      const res = await fetch(`/api/contas-a-pagar/${conta.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentDate: date, ...(contaDeSaida ? { bankAccountId: contaDeSaida } : {}) }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast({
          variant: 'destructive',
          title: 'Falha ao marcar como paga',
          description: data.erro ?? `HTTP ${res.status}`,
        })
        return
      }
      toast({
        title: 'Marcada como paga',
        description: conta.description,
      })
      onDone(date, contaDeSaida || undefined)
      onClose()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro de rede',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !loading && onClose()}>
      <DialogContent className="max-w-md" {...PELE_DO_DIALOGO}>
        {conta && (
          <>
            <DialogHeader>
              <DialogTitle>Marcar como paga</DialogTitle>
              <DialogDescription>
                Entra no DRE e sai do saldo da conta escolhida.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2">
              <div className="rounded-md bg-muted/40 px-3 py-2 text-sm">
                <p className="font-medium">{conta.description}</p>
                <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                  {formatBRL(conta.amount)}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mark-paid-date">Data do pagamento</Label>
                <Input
                  id="mark-paid-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  data-testid="mark-paid-date"
                />
              </div>
              {bankAccounts.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="mark-paid-account">Saiu de qual conta?</Label>
                  <select id="mark-paid-account" value={contaDeSaida} onChange={(e) => setContaDeSaida(e.target.value)}
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm" data-testid="mark-paid-account">
                    <option value="">escolha — banco ou caixa/cofre</option>
                    {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}{b.bankName ? ` · ${b.bankName}` : ''}</option>)}
                  </select>
                </div>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button
                variant="outline" className={BOTAO_DO_DIALOGO.cancelar}
                onClick={onClose}
                disabled={loading}
                type="button"
              >
                Cancelar
              </Button>
              <Button
                onClick={executar}
                disabled={loading || !date || (bankAccounts.length > 0 && !contaDeSaida)}
                type="button"
                data-testid="mark-paid-confirm" className={BOTAO_DO_DIALOGO.pagar}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    Marcando...
                  </>
                ) : (
                  'Marcar como paga'
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
