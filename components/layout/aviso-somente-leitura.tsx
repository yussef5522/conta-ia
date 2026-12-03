// ⭐ R110 — o AVISO na tela do cliente quando a empresa está suspensa (Sprint Admin 2, 02/12/2026).
// "Inadimplente/vencido vira SÓ-LEITURA com aviso na tela do cliente — dado intocado". O motivo interno
// do admin NÃO aparece aqui (é anotação de suporte, não mensagem ao cliente).
import s from './socorro.module.css'

export function AvisoSomenteLeitura() {
  return (
    <div className={s.aviso} data-testid="aviso-somente-leitura" role="alert">
      Esta empresa está em <b>modo só-leitura</b>: você vê tudo, mas nada novo é gravado. Seus dados estão intactos. Fale com o suporte pra reativar.
    </div>
  )
}
