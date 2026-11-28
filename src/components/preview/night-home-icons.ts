// Phosphor Regular line icons for the home page and its panorama, the same weight as Icon.astro,
// the header panels and the footer. They are returned as markup strings for set:html.
import arrowDown from '@phosphor-icons/core/assets/regular/arrow-down.svg?raw';
import arrowLeft from '@phosphor-icons/core/assets/regular/arrow-left.svg?raw';
import arrowRight from '@phosphor-icons/core/assets/regular/arrow-right.svg?raw';
import arrowUp from '@phosphor-icons/core/assets/regular/arrow-up.svg?raw';
import arrowUpRight from '@phosphor-icons/core/assets/regular/arrow-up-right.svg?raw';
import bed from '@phosphor-icons/core/assets/regular/bed.svg?raw';
import camera from '@phosphor-icons/core/assets/regular/camera.svg?raw';
import car from '@phosphor-icons/core/assets/regular/car.svg?raw';
import chatCircle from '@phosphor-icons/core/assets/regular/chat-circle.svg?raw';
import checkCircle from '@phosphor-icons/core/assets/regular/check-circle.svg?raw';
import clock from '@phosphor-icons/core/assets/regular/clock.svg?raw';
import compass from '@phosphor-icons/core/assets/regular/compass.svg?raw';
import confetti from '@phosphor-icons/core/assets/regular/confetti.svg?raw';
import forkKnife from '@phosphor-icons/core/assets/regular/fork-knife.svg?raw';
import magnifyingGlassPlus from '@phosphor-icons/core/assets/regular/magnifying-glass-plus.svg?raw';
import mapPin from '@phosphor-icons/core/assets/regular/map-pin.svg?raw';
import minus from '@phosphor-icons/core/assets/regular/minus.svg?raw';
import moon from '@phosphor-icons/core/assets/regular/moon.svg?raw';
import motorcycle from '@phosphor-icons/core/assets/regular/motorcycle.svg?raw';
import pause from '@phosphor-icons/core/assets/regular/pause.svg?raw';
import play from '@phosphor-icons/core/assets/regular/play.svg?raw';
import plus from '@phosphor-icons/core/assets/regular/plus.svg?raw';
import sailboat from '@phosphor-icons/core/assets/regular/sailboat.svg?raw';
import slidersHorizontal from '@phosphor-icons/core/assets/regular/sliders-horizontal.svg?raw';
import sun from '@phosphor-icons/core/assets/regular/sun.svg?raw';
import telegramLogo from '@phosphor-icons/core/assets/regular/telegram-logo.svg?raw';
import users from '@phosphor-icons/core/assets/regular/users.svg?raw';
import x from '@phosphor-icons/core/assets/regular/x.svg?raw';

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
};

export type HomeIconName = keyof typeof icons;

/** Inline SVG markup for `<Fragment set:html>`; decorative, so hidden from assistive technology. */
export function homeIcon(name: HomeIconName, size = 20, extra = ''): string {
  return icons[name].replace('<svg', `<svg class="phosphor-icon" data-phosphor="${name}" width="${size}" height="${size}" aria-hidden="true" focusable="false"${extra ? ' ' + extra : ''}`);
}
