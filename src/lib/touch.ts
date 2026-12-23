/** The main pointer is a finger: no hover, no Shift or Alt */
export const isTouch = () => window.matchMedia('(pointer: coarse)').matches
