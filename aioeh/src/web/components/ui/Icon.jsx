'use client';
import {
  Award, ShieldCheck, Users, Clock, Sparkles, CheckCircle2, Tent, Truck, CalendarDays, Phone, Star, Leaf, Wine, Armchair, Lightbulb, MapPin,
  Heart, ClipboardList, Wrench, Euro, Mail, Search, Menu, X, ChevronDown, ChevronRight, ChevronLeft, ArrowRight, ShoppingBag, CreditCard,
  Plus, Minus, Trash2, Quote, Expand, Pause, Play, ExternalLink, Check, AlertCircle, Loader2, Info, Download,
} from 'lucide-react';

const Facebook = ({ size = 20, className, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} {...p}><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5H16.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3Z" /></svg>
);
const Instagram = ({ size = 20, className, strokeWidth = 1.6, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} className={className} {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" /></svg>
);

const ICONS = {
  award: Award, shield: ShieldCheck, users: Users, clock: Clock, sparkle: Sparkles, check: CheckCircle2, tick: Check, tent: Tent, truck: Truck,
  calendar: CalendarDays, phone: Phone, star: Star, leaf: Leaf, glass: Wine, chair: Armchair, light: Lightbulb, map: MapPin, pin: MapPin, heart: Heart,
  clipboard: ClipboardList, wrench: Wrench, euro: Euro, mail: Mail, search: Search, menu: Menu, close: X, 'chevron-down': ChevronDown,
  'chevron-right': ChevronRight, 'chevron-left': ChevronLeft, arrow: ArrowRight, basket: ShoppingBag, card: CreditCard, plus: Plus, minus: Minus,
  trash: Trash2, quote: Quote, expand: Expand, pause: Pause, play: Play, external: ExternalLink, alert: AlertCircle, spinner: Loader2, info: Info,
  facebook: Facebook, instagram: Instagram, download: Download,
};

/** Decorative by default (aria-hidden); pass `label` for meaningful icons. */
export function Icon({ name, size = 20, className, label, strokeWidth = 1.6 }) {
  const C = ICONS[name] || Sparkles;
  return <C size={size} className={className} strokeWidth={strokeWidth} aria-hidden={label ? undefined : true} aria-label={label} role={label ? 'img' : undefined} focusable="false" />;
}
