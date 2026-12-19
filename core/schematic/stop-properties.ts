/** Legacy stop migrations and property rules. Mutate only the supplied stop. */
export function ensureStopNameStyle(stop: Stop['$stop'], createId: () => string): StopNameStyle {
  if (!stop.nameStyle) {
    stop.nameStyle = {
      bold: true,
      italic: false,
      underline: false,
      color: null,
      image: null,
      imageSize: 1,
      images: [],
    }
  }

  const style = stop.nameStyle

  if (style.image === undefined) {
    style.image = null
  }

  if (style.imageSize === undefined) {
    style.imageSize = 1
  }

  /*
   * Migration transparente des anciens projets.
   *
   * Un ancien arrêt peut encore contenir :
   *   image + imageSize
   *
   * Lors de sa première ouverture, on transforme cette image
   * en premier élément du nouveau tableau multi-images.
   *
   * On conserve malgré tout les anciens champs afin de ne pas
   * casser les autres parties du projet qui pourraient encore
   * les lire.
   */
  if (style.images === undefined) {
    style.images =
      style.image
        ? [
            {
              id: createId(),
              image: style.image,
              imageSize: style.imageSize ?? 1,
            },
          ]
        : []
  }
  return style
}

export function syncStopLegacyImageFields(style: StopNameStyle): void {
  const firstImage = style.images?.[0]
  style.image = firstImage?.image ?? null
  style.imageSize = firstImage?.imageSize ?? 1
}

export function normalizeStopSpacing(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? Math.max(-100, Math.min(100, parsed)) : 0
}

export function nextBranchStop(branch: Branch, id: string): Stop | null {
  const elements = branch.$branch.elements ?? []
  const index = elements.findIndex(element => element.id === id)
  if (index < 0) return null
  for (let i = index + 1; i < elements.length; i++) {
    const element = elements[i]
    if ('$stop' in element) return element
  }
  return null
}
