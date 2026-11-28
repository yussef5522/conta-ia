/**
 * Os limites de texto da tarefa — FOLHA sem import (28/11/2026). Moravam em `tarefa.ts`, que importa
 * `rotinas-do-banco.ts`, que lia `MAX_INSTRUCAO` de volta na CARGA do módulo (`MAX_TEXTO_ITEM`): ciclo
 * tarefa ↔ rotinas. Quando o bundler avaliava `rotinas` primeiro, o build parava em "Cannot access
 * before initialization" ao coletar a rota `minhas-tarefas/devolver`. Folha sem import não tem ciclo.
 */
export const MAX_NOME_TAREFA = 80
export const MAX_INSTRUCAO = 60
