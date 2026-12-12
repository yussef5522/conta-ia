'use client'

/**
 * ⭐⭐⭐ R176 (lei `docs/mesa-emenda-referencia-v4.html`) — o `CategoryCombobox` de sempre É o ESCOLHEDOR.
 *
 * O núcleo já era um desde a v2 (R174); agora a CARA e o comportamento também: toda tela que importava daqui abre o
 * MESMO componente (`components/categoria/escolhedor.tsx`) — ancorado no gatilho, gaveta no celular, ✨ sugestão com
 * fonte, frequentes · recentes, grupos da DRE com cor, rodapé "N de M". ⛔ Nada de reimplementar aqui (o apelido é a
 * porta; o anti-recriação mede).
 */
export { Escolhedor as CategoryCombobox, type EscolhedorProps as CategoryComboboxProps } from '@/components/categoria/escolhedor'
