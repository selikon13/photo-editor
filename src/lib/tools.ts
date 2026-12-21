import type { Tool } from './editor'

export const TOOLS: { id: Tool; name: string; code: string; key: string }[] = [
  { id: 'select', name: 'Выбор и перемещение', code: 'KeyV', key: 'V' },
  { id: 'region', name: 'Выделение области', code: 'KeyM', key: 'M' },
  { id: 'brush', name: 'Кисть', code: 'KeyB', key: 'B' },
  { id: 'eraser', name: 'Ластик', code: 'KeyE', key: 'E' },
  { id: 'magic', name: 'Волшебный ластик', code: 'KeyW', key: 'W' },
  { id: 'fill', name: 'Заливка', code: 'KeyG', key: 'G' },
  { id: 'pick', name: 'Пипетка', code: 'KeyI', key: 'I' },
  { id: 'line', name: 'Линия', code: 'KeyL', key: 'L' },
  { id: 'arrow', name: 'Стрелка', code: 'KeyA', key: 'A' },
  { id: 'rect', name: 'Прямоугольник', code: 'KeyR', key: 'R' },
  { id: 'ellipse', name: 'Круг', code: 'KeyO', key: 'O' },
  { id: 'text', name: 'Текст', code: 'KeyT', key: 'T' },
  { id: 'crop', name: 'Обрезка', code: 'KeyC', key: 'C' },
]
export const HINTS: Partial<Record<Tool, string>> = {
  select: 'Нажмите на элемент, чтобы двигать его. Углы меняют размер, круглая ручка поворачивает.',
  region: 'Обведите нужный участок, скопируйте или вырежьте его. Потом откройте другое фото вверху и нажмите «Вставить». С Shift выйдет ровный круг или квадрат. Текст и фигуры при вырезании остаются на месте.',
  magic: 'Нажмите на фон, и он станет прозрачным. Стёрлось лишнее — отмените и уменьшите чувствительность.',
  brush: 'Alt + клик берёт цвет с фото.',
  eraser: 'Стирает только нарисованное кистью и заливкой. Само фото не трогает.',
  fill: 'Закрасилось мало — увеличьте чувствительность, слишком много — уменьшите.',
  pick: 'Нажмите на фото, чтобы взять цвет. Сразу включится кисть с этим цветом.',
  line: 'Потяните по фото. Shift держит угол ровным.',
  arrow: 'Потяните от начала к острию.',
  rect: 'Потяните по фото. С Shift получится квадрат.',
  ellipse: 'Потяните по фото. С Shift получится ровный круг.',
  text: 'Нажмите туда, где должен быть текст.',
  crop: 'Потяните рамку, затем нажмите «Обрезать».',
}
