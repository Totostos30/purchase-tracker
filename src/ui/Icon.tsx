import type { LucideIcon, LucideProps } from 'lucide-react'
import {
  ArrowLeft,
  BarChart3,
  Bike,
  BookOpen,
  Briefcase,
  Brush,
  Bus,
  Calendar,
  Camera,
  Cat,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Coffee,
  CookingPot,
  Download,
  Eye,
  EyeOff,
  Folder,
  Gamepad2,
  Gift,
  GraduationCap,
  Headphones,
  HeartPulse,
  History,
  House,
  Laptop,
  Palette,
  Palmtree,
  PartyPopper,
  Pencil,
  Pizza,
  Plane,
  Plus,
  Receipt,
  ScanLine,
  Settings,
  Shirt,
  ShoppingCart,
  Smartphone,
  Sparkles,
  SprayCan,
  Tag,
  Target,
  Trash2,
  Undo2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react'

/**
 * Иконки приложения — набор Lucide (ISC), локально из npm, без CDN.
 * Один штрих 1.75 px и скруглённые концы: тот же характер, что у остального интерфейса.
 */
const ICONS = {
  // навигация и действия
  history: History,
  money: Wallet,
  stats: BarChart3,
  settings: Settings,
  plus: Plus,
  close: X,
  check: Check,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  'chevron-left': ChevronLeft,
  'arrow-left': ArrowLeft,
  trash: Trash2,
  pencil: Pencil,
  undo: Undo2,
  camera: Camera,
  calendar: Calendar,
  scan: ScanLine,
  receipt: Receipt,
  download: Download,
  upload: Upload,
  tag: Tag,
  eye: Eye,
  'eye-off': EyeOff,
  folder: Folder,

  // категории расходов
  'shopping-cart': ShoppingCart,
  coffee: Coffee,
  bus: Bus,
  house: House,
  'heart-pulse': HeartPulse,
  'book-open': BookOpen,
  shirt: Shirt,
  smartphone: Smartphone,
  clapperboard: Clapperboard,
  'gamepad-2': Gamepad2,
  gift: Gift,
  sparkles: Sparkles,
  brush: Brush,
  'spray-can': SprayCan,

  // категории доходов
  'graduation-cap': GraduationCap,
  users: Users,
  briefcase: Briefcase,

  // копилки и группы
  target: Target,
  plane: Plane,
  laptop: Laptop,
  bike: Bike,
  headphones: Headphones,
  palette: Palette,
  cat: Cat,
  palmtree: Palmtree,
  'cooking-pot': CookingPot,
  'party-popper': PartyPopper,
  pizza: Pizza,
} as const

export type IconName = keyof typeof ICONS

export interface IconProps extends Omit<LucideProps, 'name'> {
  name: IconName
}

/** Единая точка: размер 24 по умолчанию, штрих 1.75, цвет — из `currentColor` */
export function Icon({ name, size = 24, strokeWidth = 1.75, ...rest }: IconProps) {
  const Component: LucideIcon = ICONS[name] ?? Sparkles
  return <Component size={size} strokeWidth={strokeWidth} aria-hidden focusable="false" {...rest} />
}

/** Список имён для пикеров (категории, копилки, группы) */
export function iconNames(): IconName[] {
  return Object.keys(ICONS) as IconName[]
}

export const CATEGORY_ICON_CHOICES: IconName[] = [
  'shopping-cart',
  'coffee',
  'bus',
  'house',
  'heart-pulse',
  'book-open',
  'shirt',
  'smartphone',
  'clapperboard',
  'gamepad-2',
  'gift',
  'sparkles',
  'brush',
  'spray-can',
  'graduation-cap',
  'users',
  'briefcase',
  'target',
  'plane',
  'laptop',
  'bike',
  'headphones',
  'palette',
  'cat',
  'palmtree',
  'cooking-pot',
  'party-popper',
  'pizza',
  'receipt',
  'tag',
]
