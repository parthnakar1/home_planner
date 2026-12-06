
window.HomeGeometry = {
  tolerance: 0.01,

  findAdjacencies(layout) {
    const adjacencies = [];
    const tolerance = this.tolerance;

    for (let i = 0; i < layout.length; i++) {
      for (let j = i + 1; j < layout.length; j++) {
        const a = layout[i];
        const b = layout[j];

        const aRight = a.xIn + a.widthIn;
        const bRight = b.xIn + b.widthIn;
        const aBottom = a.yIn + a.depthIn;
        const bBottom = b.yIn + b.depthIn;

        // Check whether the rooms overlap along the vertical axis.
        const verticalStart = Math.max(a.yIn, b.yIn);
        const verticalEnd = Math.min(aBottom, bBottom);
        const verticalOverlap = verticalEnd - verticalStart;

        // Check whether the rooms overlap along the horizontal axis.
        const horizontalStart = Math.max(a.xIn, b.xIn);
        const horizontalEnd = Math.min(aRight, bRight);
        const horizontalOverlap = horizontalEnd - horizontalStart;

        // A's east edge touches B's west edge.
        if (
          Math.abs(aRight - b.xIn) <= tolerance &&
          verticalOverlap > tolerance
        ) {
          adjacencies.push({
            roomA: a.id,
            roomB: b.id,
            orientation: "vertical",
            coordinateIn: (aRight + b.xIn) / 2,
            startIn: verticalStart,
            endIn: verticalEnd,
            lengthIn: verticalOverlap
          });
        }

        // B's east edge touches A's west edge.
        else if (
          Math.abs(bRight - a.xIn) <= tolerance &&
          verticalOverlap > tolerance
        ) {
          adjacencies.push({
            roomA: b.id,
            roomB: a.id,
            orientation: "vertical",
            coordinateIn: (bRight + a.xIn) / 2,
            startIn: verticalStart,
            endIn: verticalEnd,
            lengthIn: verticalOverlap
          });
        }

        // A's bottom edge touches B's top edge.
        if (
          Math.abs(aBottom - b.yIn) <= tolerance &&
          horizontalOverlap > tolerance
        ) {
          adjacencies.push({
            roomA: a.id,
            roomB: b.id,
            orientation: "horizontal",
            coordinateIn: (aBottom + b.yIn) / 2,
            startIn: horizontalStart,
            endIn: horizontalEnd,
            lengthIn: horizontalOverlap
          });
        }

        // B's bottom edge touches A's top edge.
        else if (
          Math.abs(bBottom - a.yIn) <= tolerance &&
          horizontalOverlap > tolerance
        ) {
          adjacencies.push({
            roomA: b.id,
            roomB: a.id,
            orientation: "horizontal",
            coordinateIn: (bBottom + a.yIn) / 2,
            startIn: horizontalStart,
            endIn: horizontalEnd,
            lengthIn: horizontalOverlap
          });
        }
      }
    }

        return adjacencies;
  },

  getLowerWashroomPassageSections(adjacencies) {
    const boundary = adjacencies.find(a =>
      (a.roomA === 3 && a.roomB === 4) ||
      (a.roomA === 4 && a.roomB === 3)
    );

    if (!boundary || boundary.orientation !== "vertical") {
      return null;
    }

    const edgeStart = boundary.startIn;
    const edgeEnd = boundary.endIn;
    const edgeLength = edgeEnd - edgeStart;

    const cornerGap = { min: 1, max: 2 };
    const doorWidth = 24;

    if (edgeLength < cornerGap.max + doorWidth) {
      return null;
    }

    return {
      roomA: 3,
      roomB: 4,
      orientation: "vertical",
      edge: "west",
      direction: "south-to-north",
      coordinateIn: boundary.coordinateIn,
      sections: [
        {
          type: "clearance",
          startIn: edgeStart,
          endInRange: {
            min: edgeStart + cornerGap.min,
            max: edgeStart + cornerGap.max
          },
          lengthInRange: cornerGap
        },
        {
          type: "door-opening",
          startInRange: {
            min: edgeStart + cornerGap.min,
            max: edgeStart + cornerGap.max
          },
          endInRange: {
            min: edgeStart + cornerGap.min + doorWidth,
            max: edgeStart + cornerGap.max + doorWidth
          },
          lengthIn: doorWidth,
          doorId: "lower-washroom-door",
          swing: "east-inward",
          hinge: "right"
        },
        {
          type: "wall",
          startInRange: {
            min: edgeStart + cornerGap.min + doorWidth,
            max: edgeStart + cornerGap.max + doorWidth
          },
          endIn: edgeEnd,
          lengthInRange: {
            min: edgeLength - cornerGap.max - doorWidth,
            max: edgeLength - cornerGap.min - doorWidth
          },
          thicknessIn: 4.5
        }
      ]
    };
  }
};
