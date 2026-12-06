window.HomeGeometry = {
  tolerance: 0.01,

  findAdjacencies(layout, model = {}) {
    const adjacencies = [];
    const tolerance = this.tolerance;
    const defaultThickness = Number(model.wallDefaults?.internalThicknessIn) || 4.5;
    const thicknessFor = (a, b) => {
      const special = (model.specialWalls || []).find(w =>
        w.between && w.between.includes(a.id) && w.between.includes(b.id)
      );
      return Number(special?.thicknessIn) || defaultThickness;
    };

    for (let i = 0; i < layout.length; i++) {
      for (let j = i + 1; j < layout.length; j++) {
        const a = layout[i], b = layout[j];
        const aRight = a.xIn + a.widthIn, bRight = b.xIn + b.widthIn;
        const aTop = a.yIn + a.depthIn, bTop = b.yIn + b.depthIn;
        const verticalStart = Math.max(a.yIn, b.yIn);
        const verticalEnd = Math.min(aTop, bTop);
        const horizontalStart = Math.max(a.xIn, b.xIn);
        const horizontalEnd = Math.min(aRight, bRight);
        const thickness = thicknessFor(a, b);

        const eastGap = b.xIn - aRight;
        if (eastGap >= -tolerance && eastGap <= thickness + tolerance &&
            verticalEnd - verticalStart > tolerance) {
          adjacencies.push({ roomA: a.id, roomB: b.id, orientation: "vertical",
            coordinateIn: (aRight + b.xIn) / 2, startIn: verticalStart,
            endIn: verticalEnd, lengthIn: verticalEnd - verticalStart });
        } else {
          const westGap = a.xIn - bRight;
          if (westGap >= -tolerance && westGap <= thickness + tolerance &&
              verticalEnd - verticalStart > tolerance) {
            adjacencies.push({ roomA: b.id, roomB: a.id, orientation: "vertical",
              coordinateIn: (bRight + a.xIn) / 2, startIn: verticalStart,
              endIn: verticalEnd, lengthIn: verticalEnd - verticalStart });
          }
        }

        const northGap = b.yIn - aTop;
        if (northGap >= -tolerance && northGap <= thickness + tolerance &&
            horizontalEnd - horizontalStart > tolerance) {
          adjacencies.push({ roomA: a.id, roomB: b.id, orientation: "horizontal",
            coordinateIn: (aTop + b.yIn) / 2, startIn: horizontalStart,
            endIn: horizontalEnd, lengthIn: horizontalEnd - horizontalStart });
        } else {
          const southGap = a.yIn - bTop;
          if (southGap >= -tolerance && southGap <= thickness + tolerance &&
              horizontalEnd - horizontalStart > tolerance) {
            adjacencies.push({ roomA: b.id, roomB: a.id, orientation: "horizontal",
              coordinateIn: (bTop + a.yIn) / 2, startIn: horizontalStart,
              endIn: horizontalEnd, lengthIn: horizontalEnd - horizontalStart });
          }
        }
      }
    }
    return adjacencies;
  },

  generateWallSegments(layout, model = {}) {
    const defaults = model.wallDefaults || {};
    const externalThickness = Number(defaults.externalThicknessIn) || 9;
    const internalThickness = Number(defaults.internalThicknessIn) || 4.5;
    const specialWalls = model.specialWalls || [];
    const openings = model.openings || {};
    const eps = this.tolerance;
    const edges = [];

    layout.forEach(room => {
      const x1 = room.xIn, x2 = room.xIn + room.widthIn;
      const y1 = room.yIn, y2 = room.yIn + room.depthIn;
      const add = (orientation, coordinateIn, startIn, endIn, side) => {
        const edit = room.wallEdits && room.wallEdits[side] || {};
        const sideLength = endIn - startIn;
        const offset = edit.offsetIn === undefined || edit.offsetIn === "" ? 0 : Number(edit.offsetIn);
        const length = edit.lengthIn === undefined || edit.lengthIn === "" ? sideLength : Number(edit.lengthIn);
        if (!Number.isFinite(offset) || !Number.isFinite(length) ||
            offset < 0 || length < 0 || offset + length > sideLength + eps) return;
        edges.push({
          roomId: room.id, orientation, coordinateIn, startIn, endIn, side,
          activeStart: startIn + offset, activeEnd: startIn + offset + length,
          thicknessOverride: edit.thicknessIn === undefined || edit.thicknessIn === ""
            ? null : Number(edit.thicknessIn)
        });
      };
      add("horizontal", y2, x1, x2, "north");
      add("horizontal", y1, x1, x2, "south");
      add("vertical", x1, y1, y2, "west");
      add("vertical", x2, y1, y2, "east");
    });

    const pairedRanges = new Map();
    const segments = [];
    const edgeKey = edge => edge.roomId + ":" + edge.side;
    const pairSpecial = (a, b) => specialWalls.find(w =>
      w.between && w.between.length === 2 &&
      w.between.includes(a.roomId) && w.between.includes(b.roomId)
    );
    const openPair = (a, b) => (openings.openConnections || []).find(o =>
      o.between && o.between.length === 2 &&
      o.between.includes(a.roomId) && o.between.includes(b.roomId) &&
      (o.fullyOpen === true || o.kind === "open-boundary")
    );

    const addSegment = (orientation, coordinateIn, startIn, endIn, thicknessIn, roomIds) => {
      if (endIn - startIn <= eps) return;
      segments.push({
        id: "wall-" + orientation + "-" + roomIds.join("-") + "-" + startIn + "-" + endIn,
        orientation,
        start: orientation === "horizontal"
          ? { xIn: startIn, yIn: coordinateIn }
          : { xIn: coordinateIn, yIn: startIn },
        end: orientation === "horizontal"
          ? { xIn: endIn, yIn: coordinateIn }
          : { xIn: coordinateIn, yIn: endIn },
        thicknessIn, wallType: "internal", between: roomIds,
        coordinateSystem: "layout"
      });
    };

    // Pair opposite room edges across their common wall space.
    for (let i = 0; i < edges.length; i++) {
      const a = edges[i];
      for (let j = i + 1; j < edges.length; j++) {
        const b = edges[j];
        if (a.roomId === b.roomId || a.orientation !== b.orientation) continue;
        const opposite = a.orientation === "horizontal"
          ? ((a.side === "north" && b.side === "south") || (a.side === "south" && b.side === "north"))
          : ((a.side === "east" && b.side === "west") || (a.side === "west" && b.side === "east"));
        if (!opposite) continue;

        const special = pairSpecial(a, b);
        const override = a.thicknessOverride ?? b.thicknessOverride;
        const thickness = override ?? (special && special.thicknessIn) ?? internalThickness;
        const gap = Math.abs(a.coordinateIn - b.coordinateIn);
        if (gap > thickness + eps) continue;

        const start = Math.max(a.startIn, b.startIn);
        const end = Math.min(a.endIn, b.endIn);
        if (end - start <= eps) continue;

        [a, b].forEach(edge => {
          const key = edgeKey(edge);
          if (!pairedRanges.has(key)) pairedRanges.set(key, []);
          pairedRanges.get(key).push([start, end]);
        });
        if (openPair(a, b)) continue;

        const activeStart = Math.max(start, a.activeStart, b.activeStart);
        const activeEnd = Math.min(end, a.activeEnd, b.activeEnd);
        if (activeEnd - activeStart <= eps) continue;

        const coordinate = (a.coordinateIn + b.coordinateIn) / 2;
        const roomIds = [a.roomId, b.roomId].sort((x, y) => x - y);
        const cuts = [];

        (openings.openConnections || []).forEach(opening => {
          if (!opening.between || !opening.between.every(id => roomIds.includes(id))) return;
          if (!opening.widthIn) return;
          const atWest = opening.position === "west-end" || opening.openingAt === "west";
          const atEast = opening.position === "east-end" || opening.openingAt === "east";
          if (atWest) cuts.push([activeStart, Math.min(activeEnd, activeStart + opening.widthIn)]);
          else if (atEast) cuts.push([Math.max(activeStart, activeEnd - opening.widthIn), activeEnd]);
          else if (Number.isFinite(opening.startIn)) cuts.push([opening.startIn, opening.startIn + opening.widthIn]);
        });

        [ ...(openings.doors || []), ...(openings.windows || []) ].forEach(opening => {
          const edge = opening.roomId === a.roomId && opening.wall === a.side ? a :
            opening.roomId === b.roomId && opening.wall === b.side ? b : null;
          if (!edge) return;
          const from = edge.startIn + Number(opening.offsetIn);
          const to = from + Number(opening.widthIn);
          cuts.push([Math.max(activeStart, from), Math.min(activeEnd, to)]);
        });

        const points = [...new Set([activeStart, activeEnd,
          ...cuts.flatMap(c => [Math.max(activeStart, c[0]), Math.min(activeEnd, c[1])])
        ])].sort((x, y) => x - y);
        for (let k = 0; k < points.length - 1; k++) {
          const from = points[k], to = points[k + 1];
          const mid = (from + to) / 2;
          if (cuts.some(c => mid > c[0] - eps && mid < c[1] + eps)) continue;
          addSegment(a.orientation, coordinate, from, to, thickness, roomIds);
        }
      }
    }

    // Any part of a room edge not facing another room is an exterior wall.
    // Offset its centreline by half the thickness so the full wall stays outside.
    edges.forEach(edge => {
      const thickness = edge.thicknessOverride ?? externalThickness;
      const outward = edge.side === "north" || edge.side === "east" ? 1 : -1;
      const coordinate = edge.coordinateIn + outward * thickness / 2;
      const paired = (pairedRanges.get(edgeKey(edge)) || [])
        .map(range => [Math.max(edge.activeStart, range[0]), Math.min(edge.activeEnd, range[1])])
        .filter(range => range[1] - range[0] > eps)
        .sort((a, b) => a[0] - b[0]);
      const remaining = [];
      let cursor = edge.activeStart;
      paired.forEach(range => {
        if (range[0] > cursor + eps) remaining.push([cursor, range[0]]);
        cursor = Math.max(cursor, range[1]);
      });
      if (cursor < edge.activeEnd - eps) remaining.push([cursor, edge.activeEnd]);

      const openingCuts = [ ...(openings.doors || []), ...(openings.windows || []) ]
        .filter(opening => opening.roomId === edge.roomId && opening.wall === edge.side)
        .map(opening => [edge.startIn + Number(opening.offsetIn),
          edge.startIn + Number(opening.offsetIn) + Number(opening.widthIn)]);
      const visibleRanges = [];
      remaining.forEach(range => {
        let pieces = [range];
        openingCuts.forEach(cut => {
          pieces = pieces.flatMap(piece => {
            const left = Math.max(piece[0], cut[0]), right = Math.min(piece[1], cut[1]);
            if (right <= left + eps) return [piece];
            const result = [];
            if (left > piece[0] + eps) result.push([piece[0], left]);
            if (right < piece[1] - eps) result.push([right, piece[1]]);
            return result;
          });
        });
        visibleRanges.push(...pieces);
      });
      visibleRanges.forEach(range => {
        if (edge.orientation === "horizontal") {
          segments.push({
            id: "external-" + edge.roomId + "-" + edge.side + "-" + range[0],
            orientation: edge.orientation,
            start: { xIn: range[0], yIn: coordinate },
            end: { xIn: range[1], yIn: coordinate },
            thicknessIn: thickness, wallType: "external",
            between: [edge.roomId], coordinateSystem: "layout"
          });
        } else {
          segments.push({
            id: "external-" + edge.roomId + "-" + edge.side + "-" + range[0],
            orientation: edge.orientation,
            start: { xIn: coordinate, yIn: range[0] },
            end: { xIn: coordinate, yIn: range[1] },
            thicknessIn: thickness, wallType: "external",
            between: [edge.roomId], coordinateSystem: "layout"
          });
        }
      });
    });

    return segments;
  },

  getLowerWashroomPassageSections(adjacencies) {
    const boundary = adjacencies.find(a =>
      (a.roomA === 3 && a.roomB === 4) || (a.roomA === 4 && a.roomB === 3)
    );
    if (!boundary || boundary.orientation !== "vertical") return null;
    const edgeStart = boundary.startIn;
    const edgeEnd = boundary.endIn;
    const edgeLength = edgeEnd - edgeStart;
    const cornerGap = { min: 1, max: 2 };
    const doorWidth = 24;
    if (edgeLength < cornerGap.max + doorWidth) return null;
    return {
      roomA: 3, roomB: 4, orientation: "vertical", edge: "west",
      direction: "south-to-north",
      coordinateIn: boundary.coordinateIn,
      sections: [
        { type: "clearance", startIn: edgeStart,
          endInRange: { min: edgeStart + cornerGap.min, max: edgeStart + cornerGap.max },
          lengthInRange: cornerGap },
        { type: "door-opening",
          startInRange: { min: edgeStart + cornerGap.min, max: edgeStart + cornerGap.max },
          endInRange: { min: edgeStart + cornerGap.min + doorWidth, max: edgeStart + cornerGap.max + doorWidth },
          lengthIn: doorWidth, doorId: "lower-washroom-door",
          swing: "east-inward", hinge: "right" },
        { type: "wall",
          startInRange: { min: edgeStart + cornerGap.min + doorWidth, max: edgeStart + cornerGap.max + doorWidth },
          endIn: edgeEnd,
          lengthInRange: { min: edgeLength - cornerGap.max - doorWidth, max: edgeLength - cornerGap.min - doorWidth },
          thicknessIn: 4.5 }
      ]
    };
  }
};
