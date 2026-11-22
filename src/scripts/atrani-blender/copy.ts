import { panoramaCopy } from '../atrani-live/copy';

const base = panoramaCopy.ru;

export const blenderCopy = {
  city: base.city,
  loading: base.loading,
  description: base.description,
  panorama: 'Трёхмерный Атрани. Для поворота и наклона используйте стрелки клавиатуры.',
  help: 'Потяните город или нажимайте стрелки, чтобы повернуть вид. Кнопка с компасом возвращает исходный ракурс. Кнопка с луной переключает день и ночь.',
  moments: 'Город и время суток',
  turnLeft: 'Повернуть влево',
  turnRight: 'Повернуть вправо',
  turnUp: 'Посмотреть сверху',
  turnDown: 'Опустить ракурс',
  reset: 'Вернуться к исходному виду',
  fireworks: 'Запустить салют над городом',
  statusNight: base.fireworks,
  statusDay: 'Над бухтой раскрываются белые дымные разрывы, вниз сыплется зелёное, белое и красное конфетти.',
  darkTheme: base.darkTheme,
  lightTheme: base.lightTheme,
  camera: base.camera,
};
