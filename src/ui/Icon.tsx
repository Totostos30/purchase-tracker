import type { ReactElement, SVGProps } from 'react'

/**
 * Свой набор иконок: один штрих, один вес, один скруглённый стиль.
 * Без внешней библиотеки — меньше вес и полностью наш характер.
 */

export type IconName =
  | 'history'
  | 'money'
  | 'stats'
  | 'settings'
  | 'plus'
  | 'close'
  | 'check'
  | 'chevron-right'
  | 'trash'
  | 'pencil'
  | 'undo'
  | 'camera'

type Props = SVGProps<SVGSVGElement> & { size?: number; name: IconName }

const shapes: Record<IconName, ReactElement> = {
  // Стопка строк — «лента покупок»
  history: <path d="M4 6.5h16M4 12h10M4 17.5h7" />,
  // Кошелёк с клапаном
  money: (
    <>
      <path d="M3.5 8.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v1" />
      <path d="M3.5 8.5v8a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3" />
      <path d="M20.5 9.5v4h-3.2a2 2 0 0 1 0-4h3.2Z" />
    </>
  ),
  // Столбики
  stats: <path d="M5 19v-5M12 19V7M19 19v-8" />,
  // Ползунки
  settings: (
    <>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
      <circle cx="15" cy="8" r="2" />
      <circle cx="9" cy="16" r="2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  'chevron-right': <path d="M9.5 5.5 16 12l-6.5 6.5" />,
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" />
      <path d="M6.5 7l.8 11.2a1.5 1.5 0 0 0 1.5 1.3h6.4a1.5 1.5 0 0 0 1.5-1.3L17.5 7" />
    </>
  ),
  camera: (
    <>
      <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.2l1-1.6A1 1 0 0 1 8.5 4h7a1 1 0 0 1 .8.4l1 1.6h1.2A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-9Z" />
      <circle cx="12" cy="13" r="3.6" />
    </>
  ),
  undo: (
    <>
      <path d="M9 5 4.5 9.5 9 14" />
      <path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" />
      <path d="M14.5 6.5l3 3" />
    </>
  ),
}

export function Icon({ name, size = 24, ...rest }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {shapes[name]}
    </svg>
  )
}
