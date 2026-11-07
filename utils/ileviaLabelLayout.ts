/**
 * Moteur de dégagement horizontal des noms de station de l'aperçu Ilévia.
 *
 * Chaque étiquette fournit sa boîte axis-alignée après rotation (en em),
 * relativement au centre de la station. Les ordonnées sont absolues, ce qui
 * permet de n'espacer que les étiquettes qui se croisent réellement dans le
 * plan, et non tous les noms longs sans distinction.
 *
 * Cette fonction reste indépendante du DOM et de Vue, pour conserver le
 * résultat dans les exports et permettre des tests de régression.
 */
export interface IleviaLabelBox {
  left: number
  right: number
  top: number
  bottom: number
}

export interface IleviaRowPlacementInput {
  rowIndex: number
  width: number
  boxes: IleviaLabelBox[]
}

export interface IleviaRowPlacement {
  rowIndex: number
  start: number
  center: number
  end: number
}

/**
 * Chaque rangée grandit symétriquement lorsque sa station doit être poussée.
 * Ainsi les segments SVG de la voie restent parfaitement continus : on
 * n'insère jamais de vide entre deux rangées de la topologie.
 */
export function layoutIleviaRows(
  rows: IleviaRowPlacementInput[],
  startX: number,
  minClearance = 1.5,
): IleviaRowPlacement[] {
  const placements: IleviaRowPlacement[] = []
  const placedLabels: IleviaLabelBox[] = []
  let x = startX

  for (const row of rows) {
    const baseWidth = Math.max(1, row.width)
    const proposedCenter = x + baseWidth / 2
    let shift = 0

    // Contraintes sur toutes les étiquettes déjà placées. Le nom très long
    // peut encore dépasser deux ou trois stations plus loin : ne pas se
    // limiter à la rangée précédente.
    for (const relative of row.boxes) {
      for (const previous of placedLabels) {
        if (
          relative.bottom <= previous.top - minClearance
          || relative.top >= previous.bottom + minClearance
        ) continue
        const leftAtProposedCenter = proposedCenter + relative.left
        shift = Math.max(shift, previous.right + minClearance - leftAtProposedCenter)
      }
    }

    // Accepter uniquement les déplacements vers la droite : cela garantit
    // l'ordre des stations sur le schéma et la stabilité à chaque rendu.
    shift = Math.max(0, shift)
    const width = baseWidth + shift * 2
    const center = x + width / 2
    const end = x + width
    placements.push({ rowIndex: row.rowIndex, start: x, center, end })

    for (const relative of row.boxes) {
      placedLabels.push({
        left: center + relative.left,
        right: center + relative.right,
        top: relative.top,
        bottom: relative.bottom,
      })
    }
    x = end
  }

  return placements
}

/**
 * Boîte conservative d'un libellé à -45°, origine CSS « 0 100% ».
 * Le sous-titre et les lignes supplémentaires sont comptés dans la hauteur.
 */
export function angledIleviaLabelBox(
  width: number,
  height: number,
  anchorX: number,
  anchorY: number,
  laneY: number,
  safety = 1.1,
): IleviaLabelBox {
  const diagonal = Math.SQRT1_2
  return {
    left: anchorX - height * diagonal - safety,
    right: anchorX + width * diagonal + safety,
    top: laneY + anchorY - (width + height) * diagonal - safety,
    bottom: laneY + anchorY + safety,
  }
}

/** Rectangle du nom horizontal d'un terminus, accolé à sa pastille. */
export function terminusIleviaLabelBox(
  width: number,
  height: number,
  laneY: number,
  direction: 'START' | 'END',
  badgeWidth: number,
  termFont: number,
  safety = 1.1,
): IleviaLabelBox {
  const offset = badgeWidth / 2 + 0.9
  return {
    left: direction === 'START' ? -offset - width - safety : offset - safety,
    right: direction === 'START' ? -offset + safety : offset + width + safety,
    top: laneY - termFont * 0.62 - safety,
    bottom: laneY - termFont * 0.62 + height + safety,
  }
}
