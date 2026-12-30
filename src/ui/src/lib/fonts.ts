import { fontFaceUrl, getFontFaces, getLocalFonts } from '$lib/api'

const requested = new Set<string>()

/**
 * Make a family available to the page from the server's font files, so text is
 * drawn in it on a device that does not have it installed. A family with no
 * loadable file keeps resolving by name. Faces are only registered here: the
 * browser downloads just the weight and style the text actually uses.
 */
export async function loadFont(family: string | null | undefined): Promise<void> {
  if (!family || requested.has(family)) return
  requested.add(family)
  try {
    const faces = await getFontFaces(family)
    faces.forEach((face, i) => {
      const descriptors = { weight: face.weight, style: face.style }
      document.fonts.add(new FontFace(family, `url("${fontFaceUrl(family, i)}")`, descriptors))
    })
  } catch {
    // The next editor to ask tries again; until then the text uses its fallback.
    requested.delete(family)
  }
}

let localRequested = false

/** Register the fonts in fonts/, so a font picker can show each name in its own font. */
export async function loadLocalFonts(): Promise<void> {
  if (localRequested) return
  localRequested = true
  try {
    for (const family of await getLocalFonts()) loadFont(family)
  } catch {
    localRequested = false
  }
}
