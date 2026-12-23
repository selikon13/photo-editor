const P: Record<string, string> = {
  select: 'M5 3l14 8-6 1.8L10 19z',
  brush: 'M20 4L10 14M10 14c-2-1-4 0-4.500 2.500C5.200 18 4.500 19 3 19.500c3 1.500 8 .5 8.500-3 .1-1-.5-2-1.500-2.500z',
  eraser: 'M9 19l-5-5L14 4l6 6-9 9zM8.500 9.500l6 6M9 19h11',
  fill: 'M4 12l8-8 7 7-8 8zM4 12h14.500M9 7L6 4M20.500 15c1 1.600 1.500 2.400 1.500 3.300a1.500 1.500 0 01-3 0c0-.9.5-1.700 1.500-3.300z',
  pick: 'M11 6l7 7M12.500 7.500L5 15v2.500L3.500 20.500 6.500 19H9l7.500-7.500M13.500 8.500l3.300-3.800a2.400 2.400 0 013.500 3.500l-3.800 3.300',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  line: 'M5 19L19 5', arrow: 'M5 19L19 5M10 5h9v9',
  rect: 'M4 6h16v12H4z', ellipse: 'M12 4a8 8 0 100 16 8 8 0 000-16z',
  region: 'M4 8V4h4M11 4h2M16 4h4v4M20 11v2M20 16v4h-4M13 20h-2M8 20H4v-4M4 13v-2',
  cutout: 'M6 15.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM18 15.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM7.500 16L16.500 3M16.500 16L7.500 3',
  magic: 'M4 20L14 10M12.500 8.500l3 3M17 3v4M15 5h4M20 11v3M18.500 12.500h3M8 4v3M6.500 5.500h3',
  crop: 'M7 2v15h15M2 7h15v15',
  undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3',
  eye: 'M2 12s4-6.500 10-6.500S22 12 22 12s-4 6.500-10 6.500S2 12 2 12zM12 9.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z',
  eyeOff: 'M2 12s4-6.500 10-6.500S22 12 22 12s-4 6.500-10 6.500S2 12 2 12zM4 4l16 16',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3', unlock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 016.800-1.200',
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', close: 'M6 6l12 12M18 6L6 18',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  sliders: 'M4 8h8M18 8h2M4 16h2M12 16h8M15 5.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM9 13.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z',
  layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  addPhoto: 'M20 11V5H4v14h8M4 16l5-5 4 4M18 15v6M15 18h6',
  resize: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  merge: 'M12 3v10M8 9.500l4 4 4-4M4 17h16M4 21h16', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
}
export const Icon = ({ n }: { n: string }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={P[n]} />
  </svg>
)
