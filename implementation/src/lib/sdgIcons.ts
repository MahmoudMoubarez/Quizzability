import type React from 'react';
import {
  BookOpen,
  Building2,
  Droplet,
  Factory,
  Fish,
  Globe,
  Handshake,
  HeartPulse,
  Infinity as InfinityIcon,
  Scale,
  Shield,
  Sun,
  Trees,
  TrendingUp,
  Users,
  Utensils,
  Venus,
} from 'lucide-react';

export type SdgIconComponent = React.ComponentType<{
  size?: number;
  strokeWidth?: number;
  color?: string;
}>;

export const SDG_ICONS: Record<number, SdgIconComponent> = {
  1: Users,
  2: Utensils,
  3: HeartPulse,
  4: BookOpen,
  5: Venus,
  6: Droplet,
  7: Sun,
  8: TrendingUp,
  9: Factory,
  10: Scale,
  11: Building2,
  12: InfinityIcon,
  13: Globe,
  14: Fish,
  15: Trees,
  16: Shield,
  17: Handshake,
};
