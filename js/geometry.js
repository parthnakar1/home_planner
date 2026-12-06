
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


  generateWallSegments(layout, model = {}) {
    const defaults = model.wallDefaults || {};
    const externalThicknessIn = defaults.externalThicknessIn || 9;
    const internalThicknessIn = defaults.internalThicknessIn || 4.5;
    const specialWalls = model.specialWalls || [];
    const openings = model.openings || {};
    const eps = this.tolerance;

    // Represent each usable footprint edge in the same plan-coordinate space.
    const edges = [];
    layout.forEach(room => {
      const x1 = room.xIn, x2 = room.xIn + room.widthIn;
      const y1 = room.yIn, y2 = room.yIn + room.depthIn;
      const addEdge = (orientation, coordinateIn, startIn, endIn, side) => {
        const edit = room.wallEdits?.[side] || {};
        const edgeLength = endIn - startIn;
        const offsetIn = Number.isFinite(Number(edit.offsetIn)) ? Number(edit.offsetIn) : 0;
        const lengthIn = edit.lengthIn === undefined || edit.lengthIn === null || edit.lengthIn === ""
          ? edgeLength
          : Number(edit.lengthIn);
        if (!Number.isFinite(lengthIn) || !Number.isFinite(offsetIn) ||
            offsetIn < 0 || lengthIn < 0 || offsetIn + lengthIn > edgeLength + eps) return;
        edges.push({
          roomId: room.id, orientation, coordinateIn,
          startIn: startIn + offsetIn, endIn: startIn + offsetIn + lengthIn,
          originalStartIn: startIn, originalEndIn: endIn, side,
          thicknessOverrideIn: Number.isFinite(Number(edit.thicknessIn)) && edit.thicknessIn !== ""
            ? Number(edit.thicknessIn) : null
        });
      };
      // Coordinates are north-positive: north is the high-Y edge.
      addEdge("horizontal", y2, x1, x2, "north");
      addEdge("horizontal", y1, x1, x2, "south");
      addEdge("vertical", x1, y1, y2, "west");
      addEdge("vertical", x2, y1, y2, "east");
    });

    const groups = new Map();
    edges.forEach(edge => {
      const key = edge.orientation + ":" + edge.coordinateIn.toFixed(3);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(edge);
    });

    // Openings are measured along their host wall; they leave a real gap.
    const gaps = [];
    (openings.openConnections || []).forEach(opening => {
      if (opening.id !== "kitchen-living-opening") return;
      const [a, b] = opening.between || [];
      const pair = layout.filter(r => r.id === a || r.id === b);
      if (pair.length !== 2) return;
      const kitchen = pair.find(r => r.id === 5);
      const living = pair.find(r => r.id === 6);
      if (!kitchen || !living) return;
      const y = Math.abs(kitchen.yIn + kitchen.depthIn - living.yIn) <= eps
        ? (kitchen.yIn + kitchen.depthIn + living.yIn) / 2
        : (living.yIn + living.depthIn + kitchen.yIn) / 2;
      gaps.push({ orientation: "horizontal", coordinateIn: y,
        startIn: Math.min(kitchen.xIn, living.xIn),
        endIn: Math.min(kitchen.xIn, living.xIn) + opening.widthIn,
        roomIds: [a, b] });
    });

    // Lower washroom door is on the west shared edge, near its south end.
    const washroom = layout.find(r => r.id === 3);
    const passage = layout.find(r => r.id === 4);
    if (washroom && passage) {
      const sharedStart = Math.max(washroom.yIn, passage.yIn);
      const sharedEnd = Math.min(washroom.yIn + washroom.depthIn, passage.yIn + passage.depthIn);
      if (sharedEnd > sharedStart) {
        const gap = 1.5, doorWidth = 24;
        gaps.push({ orientation: "vertical", coordinateIn: washroom.xIn,
          startIn: sharedEnd - gap - doorWidth,
          endIn: sharedEnd - gap,
          roomIds: [3, 4] });
      }
    }

    const segments = [];
    groups.forEach(group => {
      const breaks = [...new Set(group.flatMap(e => [e.startIn, e.endIn, e.originalStartIn, e.originalEndIn]))].sort((a, b) => a - b);
      for (let i = 0; i < breaks.length - 1; i++) {
        const startIn = breaks[i], endIn = breaks[i + 1];
        if (endIn - startIn <= eps) continue;
        const mid = (startIn + endIn) / 2;
        const originalCovering = group.filter(e => mid > e.originalStartIn - eps && mid < e.originalEndIn + eps);
        const covering = group.filter(e => mid > e.startIn - eps && mid < e.endIn + eps);
        if (!covering.length) continue;
        // On a shared boundary, retain a segment only when both room-side
        // wall definitions include it; shortening either side creates a gap.
        const expectedRoomIds = [...new Set(originalCovering.map(e => e.roomId))];
        const activeRoomIds = [...new Set(covering.map(e => e.roomId))];
        if (expectedRoomIds.length > 1 &&
            expectedRoomIds.some(id => !activeRoomIds.includes(id))) continue;

        const roomIds = [...new Set(covering.map(e => e.roomId))];
        const isInternal = roomIds.length > 1;
        const thicknessOverride = covering.find(e => e.thicknessOverrideIn !== null)?.thicknessOverrideIn;
        let thicknessIn = thicknessOverride ?? (isInternal ? internalThicknessIn : externalThicknessIn);
        if (isInternal && thicknessOverride === undefined) {
          const special = specialWalls.find(w =>
            w.between && w.between.length === 2 &&
            w.between.every(id => roomIds.includes(id))
          );
          if (special && special.thicknessIn) thicknessIn = special.thicknessIn;
        }

        const matchingGaps = gaps.filter(g =>
          g.orientation === covering[0].orientation &&
          Math.abs(g.coordinateIn - covering[0].coordinateIn) <= eps &&
          (!g.roomIds || g.roomIds.every(id => roomIds.includes(id))) &&
          g.endIn > startIn && g.startIn < endIn
        );
        const cuts = matchingGaps.flatMap(g => [Math.max(startIn, g.startIn), Math.min(endIn, g.endIn)]);
        const points = [...new Set([startIn, endIn, ...cuts])].sort((a, b) => a - b);
        for (let j = 0; j < points.length - 1; j++) {
          const a = points[j], b = points[j + 1];
          const cutMid = (a + b) / 2;
          if (matchingGaps.some(g => cutMid > g.startIn - eps && cutMid < g.endIn + eps)) continue;
          segments.push({
            id: `wall-${covering[0].orientation}-${covering[0].coordinateIn}-${a}-${b}`,
            orientation: covering[0].orientation,
            start: covering[0].orientation === "horizontal"
              ? { xIn: a, yIn: covering[0].coordinateIn }
              : { xIn: covering[0].coordinateIn, yIn: a },
            end: covering[0].orientation === "horizontal"
              ? { xIn: b, yIn: covering[0].coordinateIn }
              : { xIn: covering[0].coordinateIn, yIn: b },
            thicknessIn,
            wallType: isInternal ? "internal" : "external",
            between: roomIds,
            coordinateSystem: "layout"
          });
        }
      }
    });
    // Some confirmed shared walls occupy a measured gap between usable
    // footprints (the room dimensions remain internal usable dimensions).
    // Generate those walls explicitly at the midpoint of that gap.
    specialWalls.forEach(special => {
      if (!special.between || special.between.length !== 2 ||
          special.extent !== "full-shared-boundary" || !special.thicknessIn) return;
      const [idA, idB] = special.between;
      const a = layout.find(room => room.id === idA);
      const b = layout.find(room => room.id === idB);
      if (!a || !b) return;

      const aRight = a.xIn + a.widthIn;
      const bRight = b.xIn + b.widthIn;
      const aBottom = a.yIn + a.depthIn;
      const bBottom = b.yIn + b.depthIn;
      const verticalOverlap = Math.min(aBottom, bBottom) - Math.max(a.yIn, b.yIn);
      const horizontalOverlap = Math.min(aRight, bRight) - Math.max(a.xIn, b.xIn);

      const candidates = [
        { orientation: "vertical", gap: b.xIn - aRight,
          coordinateIn: (aRight + b.xIn) / 2,
          startIn: Math.max(a.yIn, b.yIn), endIn: Math.min(aBottom, bBottom),
          overlap: verticalOverlap },
        { orientation: "vertical", gap: a.xIn - bRight,
          coordinateIn: (a.xIn + bRight) / 2,
          startIn: Math.max(a.yIn, b.yIn), endIn: Math.min(aBottom, bBottom),
          overlap: verticalOverlap },
        { orientation: "horizontal", gap: b.yIn - aBottom,
          coordinateIn: (aBottom + b.yIn) / 2,
          startIn: Math.max(a.xIn, b.xIn), endIn: Math.min(aRight, bRight),
          overlap: horizontalOverlap },
        { orientation: "horizontal", gap: a.yIn - bBottom,
          coordinateIn: (a.yIn + bBottom) / 2,
          startIn: Math.max(a.xIn, b.xIn), endIn: Math.min(aRight, bRight),
          overlap: horizontalOverlap }
      ];
      const candidate = candidates.find(item =>
        item.gap >= -eps &&
        item.gap <= special.thicknessIn + eps &&
        item.overlap > eps
      );
      if (!candidate) return;

      const alreadyCovered = segments.some(segment =>
        segment.between.length === 2 &&
        segment.between.every(id => special.between.includes(id)) &&
        segment.orientation === candidate.orientation &&
        Math.abs(segment.start[candidate.orientation === "horizontal" ? "yIn" : "xIn"] -
          candidate.coordinateIn) <= eps
      );
      if (alreadyCovered) return;

      segments.push({
        id: special.id,
        orientation: candidate.orientation,
        start: candidate.orientation === "horizontal"
          ? { xIn: candidate.startIn, yIn: candidate.coordinateIn }
          : { xIn: candidate.coordinateIn, yIn: candidate.startIn },
        end: candidate.orientation === "horizontal"
          ? { xIn: candidate.endIn, yIn: candidate.coordinateIn }
          : { xIn: candidate.coordinateIn, yIn: candidate.endIn },
        thicknessIn: special.thicknessIn,
        wallType: "internal",
        between: [idA, idB],
        coordinateSystem: "layout"
      });
    });

    return segments;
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
