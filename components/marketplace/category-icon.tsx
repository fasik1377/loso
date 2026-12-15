import type { CSSProperties } from "react";
import {
  BrickWall,
  Brush,
  Briefcase,
  BriefcaseBusiness,
  CarFront,
  Cog,
  FileText,
  Flower2,
  Footprints,
  Gem,
  Hammer,
  Lightbulb,
  MonitorSmartphone,
  Package,
  PaintRoller,
  Paintbrush,
  Plug,
  PlugZap,
  Ruler,
  Scissors,
  ShowerHead,
  Shrub,
  Sparkles,
  SprayCan,
  Truck,
  WashingMachine,
  Wifi,
  Droplets,
  HardHat,
  type LucideIcon,
} from "lucide-react";
import { cx } from "@/components/ui/primitives";

/**
 * Service category artwork in the Looso brand colours: a navy tile with a gold main icon and a gold
 * accent badge (e.g. Painting = paint roller + brush). Every category uses the same colours. Keys are what ServiceCategory.icon
 * stores and what admins choose from, so they stay stable.
 */
interface CategoryTheme {
  label: string;
  icon: LucideIcon;
  accent: LucideIcon;
}

/** Brand navy (#142b4a) and gold (#ffb547); fixed so the tiles look the same in light and dark mode. */
const NAVY_LIGHT = "#24446f";
const NAVY = "#142b4a";
const NAVY_DEEP = "#0c1d34";
const GOLD = "#ffb547";

export const CATEGORY_THEMES: Record<string, CategoryTheme> = {
  zap: { label: "Electrical", icon: PlugZap, accent: Lightbulb },
  wrench: { label: "Plumbing", icon: ShowerHead, accent: Droplets },
  footprints: { label: "Shoes", icon: Footprints, accent: Brush },
  "hard-hat": { label: "Construction", icon: BrickWall, accent: HardHat },
  hammer: { label: "Carpentry", icon: Hammer, accent: Ruler },
  paintbrush: { label: "Painting", icon: PaintRoller, accent: Paintbrush },
  sparkles: { label: "Cleaning", icon: SprayCan, accent: Sparkles },
  car: { label: "Vehicles", icon: CarFront, accent: Cog },
  tv: { label: "Appliances", icon: WashingMachine, accent: Plug },
  laptop: { label: "IT", icon: MonitorSmartphone, accent: Wifi },
  scissors: { label: "Beauty", icon: Scissors, accent: Gem },
  truck: { label: "Moving", icon: Truck, accent: Package },
  sprout: { label: "Gardening", icon: Shrub, accent: Flower2 },
  briefcase: { label: "Professional", icon: BriefcaseBusiness, accent: FileText },
};

const FALLBACK: CategoryTheme = { label: "Service", icon: Briefcase, accent: Sparkles };

/** Kept for the admin icon picker: the main icon of each choice. */
export const CATEGORY_ICONS: Record<string, LucideIcon> = Object.fromEntries(Object.entries(CATEGORY_THEMES).map(([k, t]) => [k, t.icon]));

export const categoryTheme = (name: string | null | undefined): CategoryTheme => (name && CATEGORY_THEMES[name]) || FALLBACK;

/** Just the main icon (inline in text, chips). `colored` tints it with the category colour. */
export function CategoryIcon({ name, className = "h-6 w-6", colored = false }: { name: string | null; className?: string; colored?: boolean }) {
  const t = categoryTheme(name);
  const Icon = t.icon;
  return <Icon className={className} aria-hidden="true" style={colored ? { color: NAVY } : undefined} />;
}

const SIZES = {
  sm: { box: "h-8 w-8 rounded-xl", icon: "h-4 w-4", badge: "hidden" , accent: "" },
  md: { box: "h-14 w-14 rounded-2xl", icon: "h-7 w-7", badge: "-bottom-1 -right-1 h-6 w-6", accent: "h-3.5 w-3.5" },
  lg: { box: "h-20 w-20 rounded-3xl", icon: "h-10 w-10", badge: "-bottom-1.5 -right-1.5 h-8 w-8", accent: "h-4.5 w-4.5" },
} as const;

/**
 * The category's artwork tile: a coloured gradient square with a soft shine, the main icon in white
 * and an accent badge in the corner. Put it inside an element with `group` for the hover lift.
 */
export function CategoryTile({ name, size = "md", className }: { name: string | null; size?: keyof typeof SIZES; className?: string }) {
  const t = categoryTheme(name);
  const s = SIZES[size];
  const Icon = t.icon;
  const Accent = t.accent;
  const style: CSSProperties = { backgroundImage: `linear-gradient(135deg, ${NAVY_LIGHT}, ${NAVY} 55%, ${NAVY_DEEP})`, boxShadow: `0 8px 20px -8px ${NAVY}`, color: GOLD };
  return (
    <span aria-hidden="true" className={cx("relative inline-flex shrink-0", className)}>
      <span
        style={style}
        className={cx(
          "relative inline-flex items-center justify-center overflow-hidden transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110",
          s.box,
        )}
      >
        {/* shine */}
        <span className="pointer-events-none absolute -left-1/4 -top-1/2 h-full w-[150%] rotate-12 bg-white/10 blur-[1px]" />
        {/* soft rings */}
        <span className="pointer-events-none absolute -bottom-1/3 -right-1/3 h-3/4 w-3/4 rounded-full border-4 border-gold/20" />
        <Icon className={cx("relative drop-shadow-sm", s.icon)} strokeWidth={1.9} />
      </span>
      {size !== "sm" && (
        <span
          className={cx("absolute inline-flex items-center justify-center rounded-full shadow-md ring-2 ring-card transition-transform duration-300 group-hover:scale-110", s.badge)}
          style={{ backgroundColor: GOLD, color: NAVY }}
        >
          <Accent className={s.accent} strokeWidth={2.2} />
        </span>
      )}
    </span>
  );
}
