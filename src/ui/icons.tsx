import type { ComponentType } from 'react';
import { Text } from 'react-native';
// Иконки Lucide подключаются поштучно — в бандл попадают только используемые.
import Activity from 'lucide-react-native/icons/activity';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ArrowLeftRight from 'lucide-react-native/icons/arrow-left-right';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import Baby from 'lucide-react-native/icons/baby';
import BadgePercent from 'lucide-react-native/icons/badge-percent';
import Bell from 'lucide-react-native/icons/bell';
import BellRing from 'lucide-react-native/icons/bell-ring';
import Brain from 'lucide-react-native/icons/brain';
import Building2 from 'lucide-react-native/icons/building-2';
import CalendarCheck2 from 'lucide-react-native/icons/calendar-check-2';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import CalendarPlus from 'lucide-react-native/icons/calendar-plus';
import CalendarX2 from 'lucide-react-native/icons/calendar-x-2';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import CircleUserRound from 'lucide-react-native/icons/circle-user-round';
import CircleX from 'lucide-react-native/icons/circle-x';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import Clock from 'lucide-react-native/icons/clock';
import Coffee from 'lucide-react-native/icons/coffee';
import CreditCard from 'lucide-react-native/icons/credit-card';
import Delete from 'lucide-react-native/icons/delete';
import Download from 'lucide-react-native/icons/download';
import Droplet from 'lucide-react-native/icons/droplet';
import Eye from 'lucide-react-native/icons/eye';
import FileText from 'lucide-react-native/icons/file-text';
import Files from 'lucide-react-native/icons/files';
import FingerprintPattern from 'lucide-react-native/icons/fingerprint-pattern';
import FlaskConical from 'lucide-react-native/icons/flask-conical';
import Flower2 from 'lucide-react-native/icons/flower-2';
import FolderHeart from 'lucide-react-native/icons/folder-heart';
import Gift from 'lucide-react-native/icons/gift';
import HandHeart from 'lucide-react-native/icons/hand-heart';
import Headset from 'lucide-react-native/icons/headset';
import HeartPulse from 'lucide-react-native/icons/heart-pulse';
import Hospital from 'lucide-react-native/icons/hospital';
import House from 'lucide-react-native/icons/house';
import Info from 'lucide-react-native/icons/info';
import KeyRound from 'lucide-react-native/icons/key-round';
import LayoutGrid from 'lucide-react-native/icons/layout-grid';
import Leaf from 'lucide-react-native/icons/leaf';
import ListChecks from 'lucide-react-native/icons/list-checks';
import Lock from 'lucide-react-native/icons/lock';
import LogOut from 'lucide-react-native/icons/log-out';
import Mail from 'lucide-react-native/icons/mail';
import MapPin from 'lucide-react-native/icons/map-pin';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import MessageSquareText from 'lucide-react-native/icons/message-square-text';
import Microscope from 'lucide-react-native/icons/microscope';
import Moon from 'lucide-react-native/icons/moon';
import NotebookPen from 'lucide-react-native/icons/notebook-pen';
import PenLine from 'lucide-react-native/icons/pen-line';
import Phone from 'lucide-react-native/icons/phone';
import Pill from 'lucide-react-native/icons/pill';
import Plus from 'lucide-react-native/icons/plus';
import Receipt from 'lucide-react-native/icons/receipt';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import Repeat from 'lucide-react-native/icons/repeat';
import ScanFace from 'lucide-react-native/icons/scan-face';
import ScanLine from 'lucide-react-native/icons/scan-line';
import Scissors from 'lucide-react-native/icons/scissors';
import Search from 'lucide-react-native/icons/search';
import Send from 'lucide-react-native/icons/send';
import Settings from 'lucide-react-native/icons/settings';
import Share2 from 'lucide-react-native/icons/share-2';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Smile from 'lucide-react-native/icons/smile';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Stamp from 'lucide-react-native/icons/stamp';
import Star from 'lucide-react-native/icons/star';
import Stethoscope from 'lucide-react-native/icons/stethoscope';
import Sun from 'lucide-react-native/icons/sun';
import Syringe from 'lucide-react-native/icons/syringe';
import TestTubes from 'lucide-react-native/icons/test-tubes';
import Thermometer from 'lucide-react-native/icons/thermometer';
import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import Undo2 from 'lucide-react-native/icons/undo-2';
import UserPlus from 'lucide-react-native/icons/user-plus';
import UserRound from 'lucide-react-native/icons/user-round';
import Users from 'lucide-react-native/icons/users';
import Wallet from 'lucide-react-native/icons/wallet';
import WifiOff from 'lucide-react-native/icons/wifi-off';
import X from 'lucide-react-native/icons/x';

type LucideProps = { size?: number; color?: string; strokeWidth?: number; fill?: string };

const ICONS = {
  activity: Activity,
  'arrow-left': ArrowLeft,
  'arrow-left-right': ArrowLeftRight,
  'arrow-right': ArrowRight,
  baby: Baby,
  'badge-percent': BadgePercent,
  bell: Bell,
  'bell-ring': BellRing,
  brain: Brain,
  building: Building2,
  'calendar-check': CalendarCheck2,
  'calendar-clock': CalendarClock,
  calendar: CalendarDays,
  'calendar-plus': CalendarPlus,
  'calendar-x': CalendarX2,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'circle-check': CircleCheck,
  'circle-user': CircleUserRound,
  'circle-x': CircleX,
  clipboard: ClipboardList,
  clock: Clock,
  coffee: Coffee,
  card: CreditCard,
  backspace: Delete,
  download: Download,
  droplet: Droplet,
  eye: Eye,
  file: FileText,
  files: Files,
  fingerprint: FingerprintPattern,
  flask: FlaskConical,
  flower: Flower2,
  'folder-heart': FolderHeart,
  gift: Gift,
  'hand-heart': HandHeart,
  headset: Headset,
  'heart-pulse': HeartPulse,
  hospital: Hospital,
  home: House,
  info: Info,
  key: KeyRound,
  grid: LayoutGrid,
  leaf: Leaf,
  'list-checks': ListChecks,
  lock: Lock,
  logout: LogOut,
  mail: Mail,
  pin: MapPin,
  chat: MessageCircle,
  'chat-text': MessageSquareText,
  microscope: Microscope,
  moon: Moon,
  notebook: NotebookPen,
  pen: PenLine,
  phone: Phone,
  pill: Pill,
  plus: Plus,
  receipt: Receipt,
  refresh: RefreshCw,
  repeat: Repeat,
  'face-id': ScanFace,
  scan: ScanLine,
  scissors: Scissors,
  search: Search,
  send: Send,
  settings: Settings,
  share: Share2,
  shield: ShieldCheck,
  smile: Smile,
  sparkles: Sparkles,
  stamp: Stamp,
  star: Star,
  stethoscope: Stethoscope,
  sun: Sun,
  syringe: Syringe,
  'test-tubes': TestTubes,
  thermometer: Thermometer,
  alert: TriangleAlert,
  undo: Undo2,
  'user-plus': UserPlus,
  user: UserRound,
  users: Users,
  wallet: Wallet,
  offline: WifiOff,
  x: X,
} satisfies Record<string, ComponentType<LucideProps>>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color = '#13265A', stroke = 1.8, fill }: { name: IconName; size?: number; color?: string; stroke?: number; fill?: string }) {
  const C = ICONS[name] as ComponentType<LucideProps> | undefined;
  if (!C) return <Text>•</Text>;
  // fill передаём только явно: иначе undefined перекрывает fill="none" и иконка заливается.
  return fill ? <C size={size} color={color} strokeWidth={stroke} fill={fill} /> : <C size={size} color={color} strokeWidth={stroke} />;
}

/** Иконка-иллюстрация для категорий услуг по названию. */
export function categoryIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (/узи|ультразв/.test(n)) return 'scan';
  if (/анализ|лаборат|кров|мазок/.test(n)) return 'test-tubes';
  if (/гинек|репрод|беремен/.test(n)) return 'flower';
  if (/педиатр|детск|ребен/.test(n)) return 'baby';
  if (/кардио|сердц|экг/.test(n)) return 'heart-pulse';
  if (/хирург/.test(n)) return 'scissors';
  if (/невро|психо/.test(n)) return 'brain';
  if (/офтальм|глаз/.test(n)) return 'eye';
  if (/вакцин|привив|процедур|инъек/.test(n)) return 'syringe';
  if (/терапевт|консульт|приём|прием/.test(n)) return 'stethoscope';
  return 'hospital';
}
