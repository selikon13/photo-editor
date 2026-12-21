import { ed } from './editor'

/** Opens the file picker; `separate` opens each file as its own photo instead of a layer on top */
export function chooseFiles(separate: boolean) {
  const i = document.createElement('input')
  i.type = 'file'; i.accept = 'image/*,.heic,.heif'; i.multiple = true
  i.onchange = () => ed.openFiles([...i.files!], separate)
  i.click()
}
