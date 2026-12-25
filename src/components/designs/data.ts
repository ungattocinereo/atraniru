// Content of the home page for the three design proposals: the same words, links and photos as PaperHomeContent.
import { apartments } from '../../data/apartments.mjs';
import { formatDate, getAllPosts } from '../../lib/ghostApi';
import { rewriteGhostUrl } from '../../lib/ghost';
import { blogSnapshot } from '../../lib/blogSnapshot';
import { TELEGRAM_CHANNEL_URL, INSTAGRAM_URL, FACEBOOK_URL, EMAIL, EMAIL_URL } from '../../data/site.mjs';
import { telegramChat } from '../preview/PaperNavigationData';

export { telegramChat, TELEGRAM_CHANNEL_URL, EMAIL, EMAIL_URL };

export const trips = [
  { name: 'Фотопрогулки', href: '/photos', detail: 'Улочки Атрани, сады Равелло или террасы Позитано в вашем фотоальбоме.', image: '/images/index/photoshootings.webp', video: '/index/photoshootings.mp4', price: 'от €200', focus: '65% center' },
  { name: 'Лодочные туры', href: '/tours-boat', detail: 'Вдоль берега к гротам и бухтам, где можно бросить якорь и искупаться.', image: '/images/atlante/boat.webp', video: '/index/boat.mp4', price: 'По запросу', focus: 'center' },
  { name: 'Гастротуры', href: '/tours-gastronomy', detail: 'На машине в горные деревни Трамонти за местным вином и моцареллой.', image: '/images/atlante/wine.webp', video: '/index/gastronomy.mp4', price: 'от €450', focus: 'center' },
];
export const kinds = [
  { label: 'По морю', href: '/tours-boat', image: '/images/atlante/boat.webp', focus: '50% 40%' },
  { label: 'На машине', href: '/tours-car', image: '/images/index/excursion-by-car.webp', focus: 'center' },
  { label: 'Мото', href: '/tours-moto', image: '/images/photosessions/camelia/007-camelia-photoshooting-moto.webp', focus: 'center' },
  { label: 'Гастрономия', href: '/tours-gastronomy', image: '/images/atlante/wine.webp', focus: '60% center' },
  { label: 'Фотопрогулки', href: '/photos', image: '/images/index/photoshootings.webp', focus: '65% center' },
];

const guests = (n: number) => (n === 1 ? '1\u00a0гость' : n < 4 ? `${n}\u00a0гостя` : `до\u00a0${n}\u00a0гостей`);
const beds = (n: number) => `${n}\u00a0${n === 1 ? 'кровать' : 'кровати'}`;
export const stays = apartments.map(a => ({
  id: a.id,
  title: a.title,
  description: a.description,
  image: a.image,
  guests: a.guests,
  beds: a.beds,
  kitchen: a.kitchen as boolean | 'floor',
  place: a.id === 'villa-ravello' ? 'Равелло' : 'Атрани',
  facts: `${guests(a.guests)}, ${beds(a.beds)}`,
  href: '/apartments#apt-' + a.id,
}));

const guides = [
  { href: '/orel-i-reshka-amalfi', title: 'Как снимали «Орёл и решка» в Амальфи', image: '/images/Orel-and-reshka-Amalfi-2018-2.webp', date: 'Съёмки' },
  { href: '/transport', title: 'Как добраться до Атрани', image: '/images/transport/bus-amalfi-atrani-salerno.webp', date: 'Транспорт' },
  { href: '/parking', title: 'Где оставить машину на побережье', image: '/images/index/excursion-by-car.webp', date: 'Парковки' },
];
export interface Article { href: string; title: string; image: string; date: string; alt?: string; minutes?: number; excerpt?: string }
export async function getArticles(limit = 7): Promise<Article[]> {
  const posts = blogSnapshot
    ? blogSnapshot.toSorted((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)).slice(0, limit)
    : import.meta.env.GHOST_URL && import.meta.env.CONTENT_API_KEY
      ? await getAllPosts({ limit, include: 'tags' })
      : [];
  if (!posts.length) return guides;
  return posts.map(post => ({
    href: `/blog/${post.slug}`,
    title: post.title,
    image: rewriteGhostUrl(post.feature_image) || '/images/index/atrani-4-index.webp',
    alt: post.feature_image_alt || '',
    date: formatDate(post.published_at),
    minutes: post.reading_time > 0 ? post.reading_time : undefined,
    excerpt: post.custom_excerpt || post.excerpt || undefined,
  }));
}

export const footerGroups: { title: string; links: [string, string][] }[] = [
  { title: 'Открыть побережье', links: [['Впечатления', '/experience'], ['По морю', '/tours-boat'], ['На машине', '/tours-car'], ['Мото', '/tours-moto'], ['Гастрономия', '/tours-gastronomy'], ['Фотопрогулки', '/photos']] },
  { title: 'Планировать поездку', links: [['Апартаменты', '/apartments'], ['Как добраться', '/transport'], ['Парковки', '/parking'], ['Шаттл в аэропорт', 'https://cnr.pw/shuttle'], ['Гришин гид', 'https://guide.amalfi.day/ru']] },
  { title: 'Быть ближе', links: [['Бложенька', '/blog'], ['«Орёл и решка»', '/orel-i-reshka-amalfi'], ['Меж двух лимонов', TELEGRAM_CHANNEL_URL], ['О нас', '/about'], ['Контакты', '/contacts'], [EMAIL, EMAIL_URL]] },
];
export const socials = [['Telegram', telegramChat.href], ['Instagram', INSTAGRAM_URL], ['Facebook', FACEBOOK_URL]];
