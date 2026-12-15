// ⭐ O AVISO DO MODO DA CONFERÊNCIA DE NOTA — diz a VERDADE sobre o botão (27/11/2026).
//
// ⛔ O CASO (auditoria 26/11): toda nota real mostrava "o CONFIRMAR liga em breve. Nada é gravado
// ainda" — e o Confirmar GRAVA (POST /recebimentos/:nfeId/confirmar). Rótulo que promete o contrário
// do que o botão faz é a pior mentira da tela. Só o modo teste (a prévia de XML) não grava.
// ⛔ R193 (v3.1, 14/12): a faixa azul da NOTA REAL morreu — o selo "nota real" no header é o único lugar e a frase
// ("Confirmar grava a entrada no estoque.") mora no ⓘ dele (`cabeca-da-nota.tsx`). Aqui só sobra o modo teste.
import { FlaskConical } from 'lucide-react'

export function AvisoDoModo({ modoTeste }: { modoTeste: boolean }) {
  if (!modoTeste) return null
  return (
    <div data-testid="aviso-do-modo" className="flex items-center gap-2 rounded-lg bg-amber-100 px-3 py-2 text-xs font-medium text-amber-800">
      <FlaskConical className="h-4 w-4 shrink-0" /> Modo teste — nada é gravado. Experimente à vontade.
    </div>
  )
}
