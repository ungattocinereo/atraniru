// Phosphor Regular line icons for the home page and its panorama, the same weight as Icon.astro,
// the header panels and the footer. They are returned as markup strings for set:html.
import arrowDown from '@phosphor-icons/core/assets/bold/arrow-down-bold.svg?raw';
import arrowLeft from '@phosphor-icons/core/assets/bold/arrow-left-bold.svg?raw';
import arrowRight from '@phosphor-icons/core/assets/bold/arrow-right-bold.svg?raw';
import arrowUp from '@phosphor-icons/core/assets/bold/arrow-up-bold.svg?raw';
import arrowUpRight from '@phosphor-icons/core/assets/bold/arrow-up-right-bold.svg?raw';
import bed from '@phosphor-icons/core/assets/fill/bed-fill.svg?raw';
import camera from '@phosphor-icons/core/assets/fill/camera-fill.svg?raw';
import car from '@phosphor-icons/core/assets/fill/car-fill.svg?raw';
import chatCircle from '@phosphor-icons/core/assets/fill/chat-circle-fill.svg?raw';
import checkCircle from '@phosphor-icons/core/assets/fill/check-circle-fill.svg?raw';
import clock from '@phosphor-icons/core/assets/fill/clock-fill.svg?raw';
import compass from '@phosphor-icons/core/assets/fill/compass-fill.svg?raw';
import confetti from '@phosphor-icons/core/assets/fill/confetti-fill.svg?raw';
import forkKnife from '@phosphor-icons/core/assets/fill/fork-knife-fill.svg?raw';
import magnifyingGlassPlus from '@phosphor-icons/core/assets/bold/magnifying-glass-plus-bold.svg?raw';
import mapPin from '@phosphor-icons/core/assets/fill/map-pin-fill.svg?raw';
import minus from '@phosphor-icons/core/assets/bold/minus-bold.svg?raw';
import moon from '@phosphor-icons/core/assets/fill/moon-fill.svg?raw';
import motorcycle from '@phosphor-icons/core/assets/fill/motorcycle-fill.svg?raw';
import pause from '@phosphor-icons/core/assets/fill/pause-fill.svg?raw';
import play from '@phosphor-icons/core/assets/fill/play-fill.svg?raw';
import plus from '@phosphor-icons/core/assets/bold/plus-bold.svg?raw';
import sailboat from '@phosphor-icons/core/assets/fill/sailboat-fill.svg?raw';
import slidersHorizontal from '@phosphor-icons/core/assets/fill/sliders-horizontal-fill.svg?raw';
import sun from '@phosphor-icons/core/assets/fill/sun-fill.svg?raw';
import telegramLogo from '@phosphor-icons/core/assets/fill/telegram-logo-fill.svg?raw';
import users from '@phosphor-icons/core/assets/fill/users-fill.svg?raw';
import x from '@phosphor-icons/core/assets/bold/x-bold.svg?raw';
import boat from '@phosphor-icons/core/assets/fill/boat-fill.svg?raw';
import bookOpenText from '@phosphor-icons/core/assets/fill/book-open-text-fill.svg?raw';
import bus from '@phosphor-icons/core/assets/fill/bus-fill.svg?raw';
import calendarCheck from '@phosphor-icons/core/assets/fill/calendar-check-fill.svg?raw';
import carProfile from '@phosphor-icons/core/assets/fill/car-profile-fill.svg?raw';
import envelopeSimple from '@phosphor-icons/core/assets/fill/envelope-simple-fill.svg?raw';
import newspaper from '@phosphor-icons/core/assets/fill/newspaper-fill.svg?raw';
import sunHorizon from '@phosphor-icons/core/assets/fill/sun-horizon-fill.svg?raw';
import trainSimple from '@phosphor-icons/core/assets/fill/train-simple-fill.svg?raw';
import shuffle from '@phosphor-icons/core/assets/bold/shuffle-bold.svg?raw';

const icons = {
  'arrow-down': arrowDown,
  'arrow-left': arrowLeft,
  'arrow-right': arrowRight,
  'arrow-up': arrowUp,
  'arrow-up-right': arrowUpRight,
  bed,
  camera,
  car,
  'chat-circle': chatCircle,
  'check-circle': checkCircle,
  clock,
  compass,
  confetti,
  'fork-knife': forkKnife,
  'magnifying-glass-plus': magnifyingGlassPlus,
  'map-pin': mapPin,
  minus,
  moon,
  motorcycle,
  pause,
  play,
  plus,
  sailboat,
  'sliders-horizontal': slidersHorizontal,
  sun,
  'telegram-logo': telegramLogo,
  users,
  x,
  'boat': boat,
  'book-open-text': bookOpenText,
  'bus': bus,
  'calendar-check': calendarCheck,
  'car-profile': carProfile,
  'envelope-simple': envelopeSimple,
  'newspaper': newspaper,
  'sun-horizon': sunHorizon,
  'train-simple': trainSimple,
  shuffle,
};

export type HomeIconName = keyof typeof icons;

/** Inline SVG markup for `<Fragment set:html>`; decorative, so hidden from assistive technology. */
export function homeIcon(name: HomeIconName, size = 20, extra = ''): string {
  return icons[name].replace('<svg', `<svg class="phosphor-icon" data-phosphor="${name}" width="${size}" height="${size}" aria-hidden="true" focusable="false"${extra ? ' ' + extra : ''}`);
}
