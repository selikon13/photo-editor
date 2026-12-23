# Photo Editor

A layer-based photo editor that runs entirely in the browser. Your photos are never uploaded anywhere.

**[Open the editor](https://photo-editor-brown.vercel.app/)**. It works on computers, phones and tablets.

> The interface is currently in Russian.

## Features

- **Several photos at once.** Each photo opens in its own tab with its own name, layers and undo history.
- **Layers.** Put photos on top of each other, then move, resize, rotate, lock or merge them and change their opacity.
- **Drawing.** Brush, eraser, fill with adjustable tolerance, and an eyedropper that switches straight to the brush.
- **Shapes and text.** Lines, arrows, rectangles, ellipses and text. All of them stay editable.
- **Selection.** Select with a rectangle, an ellipse or a freehand lasso, then copy, cut or delete the area, or paste it into another photo.
- **Cut out objects.** Outline an object roughly and the background around it is removed. Put the result on its own layer, open it as a new photo or copy it.
- **Magic eraser.** Click a background to make it transparent.
- **Blur and pixelate.** Hide faces, license plates or documents.
- **Crop and resize.** Crop the whole picture or a single layer with a frame or a freehand outline.
- **Autosave.** Open photos and their layers come back after a page reload.
- **Phones and tablets.** On a small screen the tools move to the bottom. Draw with one finger, pan and zoom with two.
- **Export.** Save any open photo as PNG, JPG or WebP.

## Screenshots

**Cut out an object with the lasso and paste it into another photo**

![Selecting a balloon with the lasso tool](screenshots/select.png)

**Choose which photo to save, and in which format**

![The save dialog with a list of open photos and formats](screenshots/save.png)

**Edit on a phone: cut out, combine, arrange layers**

<p>
  <img src="screenshots/mobile-select.png" width="32%" alt="Selecting a balloon with the lasso on a phone">
  <img src="screenshots/mobile-editor.png" width="32%" alt="The balloon pasted onto a mountain landscape on a phone">
  <img src="screenshots/mobile-layers.png" width="32%" alt="The layers panel open below the photo on a phone">
</p>

## Getting started

You need [Node.js](https://nodejs.org/) with npm.

```sh
git clone https://github.com/selikon13/photo-editor.git
cd photo-editor
npm install
npm run dev
```

Then open the address shown in the terminal. To make a production build in `dist`, run `npm run build`.

## Keyboard shortcuts

On Windows and Linux, use Ctrl instead of ⌘.

| Keys | Action |
| --- | --- |
| `V` `M` `B` `E` | Move, select area, brush, eraser |
| `K` | Cut out an object |
| `W` `G` `I` | Magic eraser, fill, eyedropper |
| `L` `A` `R` `O` `T` `C` | Line, arrow, rectangle, ellipse, text, crop |
| `1`–`9` | Switch between open photos |
| `[` `]` | Change the brush size |
| `⌘Z` / `⇧⌘Z` | Undo / redo |
| `⌘C` `⌘X` `⌘V` | Copy, cut, paste the selection |
| `⌘S` | Save |
| `⌘0` | Fit the photo to the window |

## Good to know

- Autosave keeps your work in this browser only, and clearing site data deletes it. Save finished photos to a file.
- Undo history is not restored after a reload.
- Only the first browser tab with the editor open is autosaved.
- HEIC photos open only in browsers that support the format.

## Built with

React, TypeScript, Vite and the Canvas API.

## Project structure

```
photo-editor/
├── public/               # favicon
├── screenshots/          # images for this README
├── src/
│   ├── components/       # React components: canvas, panels, tabs, dialogs
│   ├── lib/              # editor logic, without React
│   │   ├── model.ts      # layers, rendering and all pixel operations
│   │   ├── editor.ts     # editor state, open photos and undo history
│   │   ├── session.ts    # autosave to IndexedDB
│   │   ├── encoder.ts    # background PNG compression (web worker)
│   │   ├── tools.ts      # tool list, shortcuts and hints
│   │   ├── touch.ts      # touch screen detection
│   │   └── files.ts      # opening files
│   ├── styles/
│   │   └── global.css
│   ├── App.tsx           # layout and keyboard shortcuts
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Roadmap

- Several sessions side by side
- Photo enhancement: brightness, contrast, sharpness
- HEIC support in every browser
- Alignment grid
- Desktop app (Electron or Tauri)
