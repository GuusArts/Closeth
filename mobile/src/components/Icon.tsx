import type { IconProps, IconWeight } from "phosphor-react-native";
import type { ComponentType } from "react";
import type { StyleProp, ViewStyle } from "react-native";

// Diepe imports: alleen de gebruikte iconen komen in de bundle.
import { ArrowSquareOutIcon } from "phosphor-react-native/src/icons/ArrowSquareOut";
import { BookmarkSimpleIcon } from "phosphor-react-native/src/icons/BookmarkSimple";
import { CalendarCheckIcon } from "phosphor-react-native/src/icons/CalendarCheck";
import { CloudRainIcon } from "phosphor-react-native/src/icons/CloudRain";
import { ShuffleIcon } from "phosphor-react-native/src/icons/Shuffle";
import { StackIcon } from "phosphor-react-native/src/icons/Stack";
import { ArrowClockwiseIcon } from "phosphor-react-native/src/icons/ArrowClockwise";
import { ArrowCounterClockwiseIcon } from "phosphor-react-native/src/icons/ArrowCounterClockwise";
import { EraserIcon } from "phosphor-react-native/src/icons/Eraser";
import { ArrowsClockwiseIcon } from "phosphor-react-native/src/icons/ArrowsClockwise";
import { BarbellIcon } from "phosphor-react-native/src/icons/Barbell";
import { BriefcaseIcon } from "phosphor-react-native/src/icons/Briefcase";
import { CameraIcon } from "phosphor-react-native/src/icons/Camera";
import { CaretDownIcon } from "phosphor-react-native/src/icons/CaretDown";
import { ClipboardTextIcon } from "phosphor-react-native/src/icons/ClipboardText";
import { LightbulbIcon } from "phosphor-react-native/src/icons/Lightbulb";
import { CaretLeftIcon } from "phosphor-react-native/src/icons/CaretLeft";
import { CaretRightIcon } from "phosphor-react-native/src/icons/CaretRight";
import { ChampagneIcon } from "phosphor-react-native/src/icons/Champagne";
import { CheckIcon } from "phosphor-react-native/src/icons/Check";
import { CloudSunIcon } from "phosphor-react-native/src/icons/CloudSun";
import { CoatHangerIcon } from "phosphor-react-native/src/icons/CoatHanger";
import { CoffeeIcon } from "phosphor-react-native/src/icons/Coffee";
import { CubeIcon } from "phosphor-react-native/src/icons/Cube";
import { ConfettiIcon } from "phosphor-react-native/src/icons/Confetti";
import { DressIcon } from "phosphor-react-native/src/icons/Dress";
import { ExportIcon } from "phosphor-react-native/src/icons/Export";
import { FlowerTulipIcon } from "phosphor-react-native/src/icons/FlowerTulip";
import { FrameCornersIcon } from "phosphor-react-native/src/icons/FrameCorners";
import { FunnelIcon } from "phosphor-react-native/src/icons/Funnel";
import { HandbagIcon } from "phosphor-react-native/src/icons/Handbag";
import { HeartIcon } from "phosphor-react-native/src/icons/Heart";
import { HoodieIcon } from "phosphor-react-native/src/icons/Hoodie";
import { ImageIcon } from "phosphor-react-native/src/icons/Image";
import { ImagesIcon } from "phosphor-react-native/src/icons/Images";
import { LeafIcon } from "phosphor-react-native/src/icons/Leaf";
import { LockersIcon } from "phosphor-react-native/src/icons/Lockers";
import { KeyIcon } from "phosphor-react-native/src/icons/Key";
import { MagicWandIcon } from "phosphor-react-native/src/icons/MagicWand";
import { MagnifyingGlassIcon } from "phosphor-react-native/src/icons/MagnifyingGlass";
import { MinusIcon } from "phosphor-react-native/src/icons/Minus";
import { PantsIcon } from "phosphor-react-native/src/icons/Pants";
import { PencilSimpleIcon } from "phosphor-react-native/src/icons/PencilSimple";
import { PushPinIcon } from "phosphor-react-native/src/icons/PushPin";
import { PlusIcon } from "phosphor-react-native/src/icons/Plus";
import { ShoppingBagIcon } from "phosphor-react-native/src/icons/ShoppingBag";
import { SignOutIcon } from "phosphor-react-native/src/icons/SignOut";
import { SlidersHorizontalIcon } from "phosphor-react-native/src/icons/SlidersHorizontal";
import { SneakerIcon } from "phosphor-react-native/src/icons/Sneaker";
import { SnowflakeIcon } from "phosphor-react-native/src/icons/Snowflake";
import { SparkleIcon } from "phosphor-react-native/src/icons/Sparkle";
import { SquareIcon } from "phosphor-react-native/src/icons/Square";
import { SquaresFourIcon } from "phosphor-react-native/src/icons/SquaresFour";
import { StorefrontIcon } from "phosphor-react-native/src/icons/Storefront";
import { TagIcon } from "phosphor-react-native/src/icons/Tag";
import { SunIcon } from "phosphor-react-native/src/icons/Sun";
import { ThermometerSimpleIcon } from "phosphor-react-native/src/icons/ThermometerSimple";
import { TrashIcon } from "phosphor-react-native/src/icons/Trash";
import { TShirtIcon } from "phosphor-react-native/src/icons/TShirt";
import { UserCircleIcon } from "phosphor-react-native/src/icons/UserCircle";
import { UserFocusIcon } from "phosphor-react-native/src/icons/UserFocus";
import { WashingMachineIcon } from "phosphor-react-native/src/icons/WashingMachine";
import { WarningCircleIcon } from "phosphor-react-native/src/icons/WarningCircle";
import { WineIcon } from "phosphor-react-native/src/icons/Wine";
import { BarcodeIcon } from "phosphor-react-native/src/icons/Barcode";
import { HouseIcon } from "phosphor-react-native/src/icons/House";
import { LightningIcon } from "phosphor-react-native/src/icons/Lightning";
import { MoonStarsIcon } from "phosphor-react-native/src/icons/MoonStars";
import { XIcon } from "phosphor-react-native/src/icons/X";

import { colors } from "@/lib/theme";

/** Semantische icoonnamen: schermen kiezen een betekenis, niet een tekening. */
const ICONS = {
  // Navigatie
  home: HouseIcon,
  wardrobe: CoatHangerIcon,
  closet: LockersIcon,
  password: KeyIcon,
  outfits: TShirtIcon,
  tryon: UserFocusIcon,
  profile: UserCircleIcon,
  back: CaretLeftIcon,
  forward: CaretRightIcon,
  down: CaretDownIcon,
  close: XIcon,

  // Kledingcategorieën
  top: TShirtIcon,
  bottom: PantsIcon,
  dress: DressIcon,
  outerwear: HoodieIcon,
  shoes: SneakerIcon,
  accessory: HandbagIcon,

  // Seizoenen
  spring: FlowerTulipIcon,
  summer: SunIcon,
  autumn: LeafIcon,
  winter: SnowflakeIcon,

  // Gelegenheden
  work: BriefcaseIcon,
  casual: CoffeeIcon,
  date: WineIcon,
  party: ConfettiIcon,
  sport: BarbellIcon,
  wedding: ChampagneIcon,

  // AI
  ai: SparkleIcon,
  generate: MagicWandIcon,

  // Acties
  add: PlusIcon,
  remove: MinusIcon,
  camera: CameraIcon,
  scan: BarcodeIcon,
  torch: LightningIcon,
  library: ImagesIcon,
  image: ImageIcon,
  search: MagnifyingGlassIcon,
  filter: SlidersHorizontalIcon,
  noResults: FunnelIcon,
  favorite: HeartIcon,
  keep: BookmarkSimpleIcon,
  wash: WashingMachineIcon,
  delete: TrashIcon,
  edit: PencilSimpleIcon,
  reanalyse: ArrowsClockwiseIcon,
  turn: ArrowClockwiseIcon,
  undo: ArrowCounterClockwiseIcon,
  wipe: EraserIcon,
  cube: CubeIcon,
  shuffle: ShuffleIcon,
  stack: StackIcon,
  pin: PushPinIcon,
  share: ExportIcon,
  signOut: SignOutIcon,
  check: CheckIcon,
  warning: WarningCircleIcon,
  warmth: ThermometerSimpleIcon,
  weather: CloudSunIcon,
  rain: CloudRainIcon,
  log: CalendarCheckIcon,
  tomorrow: MoonStarsIcon,
  compose: SquaresFourIcon,
  fullBody: FrameCornersIcon,
  background: SquareIcon,
  light: SunIcon,

  // Winkel
  bag: ShoppingBagIcon,
  shop: StorefrontIcon,
  external: ArrowSquareOutIcon,
  paste: ClipboardTextIcon,
  idea: LightbulbIcon,
  price: TagIcon,
} satisfies Record<string, ComponentType<IconProps>>;

export type IconName = keyof typeof ICONS;

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  weight?: IconWeight;
  style?: StyleProp<ViewStyle>;
};

export function Icon({ name, size = 22, color = colors.ink, weight = "light", style }: Props) {
  const Component = ICONS[name];
  return <Component size={size} color={color} weight={weight} style={style} />;
}
