window.FloorPlan = {
  selectedId: null,
  scale: 1.12,
  padding: 42,

  render() {
    const host = document.getElementById("floorplanCanvas");
    if (!host || !window.RoomManager) return;

    const rooms = RoomManager.rooms;
    const model = window.HomeModel || {};
    const layout = model.layout || [];
    const wallLayout = layout.map(slot => ({
      ...slot,
      wallEdits: rooms.find(room => room.id === slot.id)?.wallEdits || {}
    }));
    const wallSegments = window.HomeGeometry
      ? HomeGeometry.generateWallSegments(wallLayout, model)
      : (model.wallSegments || []);
    if (!layout.length) {
      host.innerHTML = '<p class="plan-empty">Plan layout is not available.</p>';
      return;
    }

    const s = this.scale;
    const p = this.padding;
    const minX = Math.min(...layout.map(r => r.xIn));
    const minY = Math.min(...layout.map(r => r.yIn));
    const maxX = Math.max(...layout.map(r => r.xIn + r.widthIn));
    const maxY = Math.max(...layout.map(r => r.yIn + r.depthIn));
    const width = (maxX - minX) * s + p * 2;
    const height = (maxY - minY) * s + p * 2 + 30;
    const ox = p - minX * s;
    const oy = p + 24 - minY * s;

    const shapes = layout.map(slot => {
      const room = rooms.find(r => r.id === slot.id);
      if (!room) return "";
      const x = ox + slot.xIn * s;
      const y = oy + (maxY - slot.yIn - slot.depthIn) * s;
      const w = slot.widthIn * s;
      const h = slot.depthIn * s;
      const selected = this.selectedId === room.id;
      const fill = selected ? "#dcebd9" : (room.type === "Washroom" ? "#edf1f3" : "#fbfcf8");
      const label = this.escape(room.name);
      const dimensions = `${this.escape(room.length || "")} × ${this.escape(room.width || "")}`;
      const status = slot.placementStatus === "aligned-left-provisional" ? "Aligned left" : "Provisional position";
      return `
        <g class="plan-room ${selected ? "selected" : ""}" data-room-id="${room.id}" role="button" tabindex="0" aria-label="${label}, ${dimensions}">
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${fill}" stroke="${selected ? "#426c4b" : "#8b978d"}" stroke-width="${selected ? 2 : 1.5}" stroke-dasharray="5 4" />
          <text x="${x + w/2}" y="${y + h/2 - 7}" text-anchor="middle" class="plan-label">${label}</text>
          <text x="${x + w/2}" y="${y + h/2 + 13}" text-anchor="middle" class="plan-dimension">${dimensions}</text>
          <title>${label} — ${dimensions} — ${status}</title>
        </g>`;
    }).join("");
    // Miniature room-specific furniture, loaded from the same local storage
    // used by the dedicated room editor.
    let furnitureByRoom = {};
    try {
      const savedFurniture = localStorage.getItem("homePlannerFurnitureV1");
      if (savedFurniture) furnitureByRoom = JSON.parse(savedFurniture) || {};
    } catch (error) {
      console.warn("Unable to read saved furniture for the home plan:", error);
    }
    const furnitureShapes = layout.map(slot => {
      const items = Array.isArray(furnitureByRoom[String(slot.id)])
        ? furnitureByRoom[String(slot.id)] : [];
      return items.map(item => {
        const rotated = (Number(item.rotation) || 0) % 180 !== 0;
        const itemWidth = (rotated ? Number(item.depthIn) : Number(item.lengthIn)) || 0;
        const itemDepth = (rotated ? Number(item.lengthIn) : Number(item.depthIn)) || 0;
        if (itemWidth <= 0 || itemDepth <= 0) return "";
        const x = ox + (slot.xIn + Number(item.xIn || 0)) * s;
        const y = oy + (maxY - slot.yIn - Number(item.yIn || 0) - itemDepth) * s;
        const w = itemWidth * s;
        const h = itemDepth * s;
        const name = this.escape(item.name || "Furniture");
        const centerX = x + w / 2, centerY = y + h / 2;
        // A small inset detail makes common furniture silhouettes easier to distinguish.
        const detail = /sofa|loveseat|armchair|chair/i.test(item.name || "")
          ? `<line x1="${x + w * .18}" y1="${centerY}" x2="${x + w * .82}" y2="${centerY}" />`
          : /bed/i.test(item.name || "")
            ? `<line x1="${x + w * .12}" y1="${y + h * .24}" x2="${x + w * .88}" y2="${y + h * .24}" />`
            : /table/i.test(item.name || "")
              ? `<rect class="plan-furniture-detail" x="${x + w * .18}" y="${y + h * .18}" width="${w * .64}" height="${h * .64}" rx="1" />`
              : "";
        return `<g class="plan-furniture" pointer-events="none">
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" />
          ${detail}
          <title>${name} — ${itemWidth} × ${itemDepth} in</title>
        </g>`;
      }).join("");
    }).join("");

    const wallShapes = wallSegments.map(wall => {
      const x1 = ox + wall.start.xIn * s;
      const y1 = oy + (maxY - wall.start.yIn) * s;
      const x2 = ox + wall.end.xIn * s;
      const y2 = oy + (maxY - wall.end.yIn) * s;

      return `
      <line
      x1="${x1}"
      y1="${y1}"
      x2="${x2}"
      y2="${y2}"
      stroke="#35463a"
      stroke-width="${wall.thicknessIn * s}"
      stroke-linecap="butt"
      pointer-events="none"
      />
  `  ;
    }).join("");
    
    const openings = model.openings || {};
    const openingShapes = [
      ...(openings.doors || []).map(item => ({ ...item, kind: "door" })),
      ...(openings.windows || []).map(item => ({ ...item, kind: "window" }))
    ].map(item => {
      const slot = layout.find(room => room.id === item.roomId);
      if (!slot) return "";
      const offset = Number(item.offsetIn) || 0;
      const openingWidth = Number(item.widthIn) || 0;
      if (openingWidth <= 0) return "";
      let start, end, inward;
      if (item.wall === "north") {
        const yy = oy + (maxY - slot.yIn - slot.depthIn) * s;
        start = { x: ox + (slot.xIn + offset) * s, y: yy };
        end = { x: start.x + openingWidth * s, y: yy };
        inward = { x: 0, y: 1 };
      } else if (item.wall === "south") {
        const yy = oy + (maxY - slot.yIn) * s;
        start = { x: ox + (slot.xIn + offset) * s, y: yy };
        end = { x: start.x + openingWidth * s, y: yy };
        inward = { x: 0, y: -1 };
      } else if (item.wall === "east") {
        const xx = ox + (slot.xIn + slot.widthIn) * s;
        start = { x: xx, y: oy + (maxY - slot.yIn - offset) * s };
        end = { x: xx, y: start.y - openingWidth * s };
        inward = { x: -1, y: 0 };
      } else if (item.wall === "west") {
        const xx = ox + slot.xIn * s;
        start = { x: xx, y: oy + (maxY - slot.yIn - offset) * s };
        end = { x: xx, y: start.y - openingWidth * s };
        inward = { x: 1, y: 0 };
      } else return "";
      if (item.kind === "window") {
        const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
        const half = { x: inward.x * 3, y: inward.y * 3 };
        return `<g class="plan-window" aria-label="Window">
          <line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" />
          <line x1="${start.x + half.x}" y1="${start.y + half.y}" x2="${end.x + half.x}" y2="${end.y + half.y}" />
          <line x1="${mid.x - inward.y * 4}" y1="${mid.y + inward.x * 4}" x2="${mid.x + inward.y * 4}" y2="${mid.y - inward.x * 4}" />
          <title>Window — ${openingWidth}" wide</title></g>`;
      }
      const hingeAtStart = item.hinge !== "right";
      const hinge = hingeAtStart ? start : end;
      const closedVector = hingeAtStart
        ? { x: end.x - start.x, y: end.y - start.y }
        : { x: start.x - end.x, y: start.y - end.y };
      const swingDirection = item.swing === "outward" ? -1 : 1;
      const openVector = { x: inward.x * openingWidth * s * swingDirection, y: inward.y * openingWidth * s * swingDirection };
      const freeClosed = { x: hinge.x + closedVector.x, y: hinge.y + closedVector.y };
      const freeOpen = { x: hinge.x + openVector.x, y: hinge.y + openVector.y };
      const sweep = (closedVector.x * openVector.y - closedVector.y * openVector.x) > 0 ? 1 : 0;
      return `<g class="plan-door" aria-label="Door">
        <line x1="${hinge.x}" y1="${hinge.y}" x2="${freeOpen.x}" y2="${freeOpen.y}" />
        <path d="M ${freeClosed.x} ${freeClosed.y} A ${openingWidth * s} ${openingWidth * s} 0 0 ${sweep} ${freeOpen.x} ${freeOpen.y}" />
        <title>Door — ${openingWidth}" wide, ${item.swing || "inward"} swing</title></g>`;
    }).join("");

    // Cardinal directions only, grouped in the upper-right corner.
    const compass = `
      <g class="plan-compass" aria-label="Cardinal directions">
        <text x="${width - 24}" y="30" text-anchor="middle">N</text>
        <text x="${width - 24}" y="70" text-anchor="middle">S</text>
        <text x="${width - 48}" y="50" text-anchor="middle">W</text>
        <text x="${width - 2}" y="50" text-anchor="end">E</text>
      </g>`;

    host.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="group" aria-label="Dimensioned working floor plan">

        ${shapes}
        ${furnitureShapes}
        ${wallShapes}
        ${openingShapes}
        ${compass}
      </svg>
    `;

    const svg = host.querySelector("svg");

    host.querySelectorAll(".plan-room").forEach(element => {
      const roomId = Number(element.dataset.roomId);
      const select = () => this.select(roomId);

      element.addEventListener("click", select);
      element.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      });

      // Drag a room in the plan. Coordinates are stored in inches.
      let drag = null;

      const getSvgPoint = event => {
        const point = svg.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        return point.matrixTransform(svg.getScreenCTM().inverse());
      };

      element.addEventListener("pointerdown", event => {
        if (event.button !== 0 || roomId === 6) return;
        event.preventDefault();

        const slot = window.HomeModel.layout.find(item => item.id === roomId);
        if (!slot) return;

        const point = getSvgPoint(event);
        this.selectedId = roomId;
        element.classList.add("selected");

        drag = {
          pointerId: event.pointerId,
          startX: point.x,
          startY: point.y,
          roomX: slot.xIn,
          roomY: slot.yIn,
          deltaX: 0,
          deltaY: 0,
          moved: false
        };

        element.setPointerCapture(event.pointerId);
      });

      element.addEventListener("pointermove", event => {
        if (!drag || drag.pointerId !== event.pointerId) return;

        const point = getSvgPoint(event);
        drag.deltaX = point.x - drag.startX;
        drag.deltaY = point.y - drag.startY;

        if (Math.abs(drag.deltaX) + Math.abs(drag.deltaY) > 3) {
          drag.moved = true;
        }

        if (drag.moved) {
          element.setAttribute(
            "transform",
            `translate(${drag.deltaX} ${drag.deltaY})`
          );
        }
      });

      const finishDrag = event => {
        if (!drag || drag.pointerId !== event.pointerId) return;

        const completedDrag = drag;
        drag = null;
        element.removeAttribute("transform");

        if (completedDrag.moved) {
          const slot = window.HomeModel.layout.find(item => item.id === roomId);
          const room = RoomManager.rooms.find(item => item.id === roomId);

          if (slot && room) {
            slot.xIn = completedDrag.roomX + completedDrag.deltaX / s;
            slot.yIn = completedDrag.roomY - completedDrag.deltaY / s;
            room.layoutXIn = slot.xIn;
            room.layoutYIn = slot.yIn;
            RoomManager.persist();
          }
        } else {
          this.select(roomId);
        }
      };

      element.addEventListener("pointerup", finishDrag);
      element.addEventListener("pointercancel", event => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        drag = null;
        element.removeAttribute("transform");
      });
    });
    this.renderDetails();
    if (window.Home3D) Home3D.render();
  },

  select(id) {
    this.selectedId = id;
    this.render();
  },

  renderDetails() {
    const panel = document.getElementById("selectedRoomInfo");
    if (!panel) return;
    const room = RoomManager.rooms.find(r => r.id === this.selectedId);
    if (!room) {
      panel.innerHTML = "Select a room on the blueprint to see its details.";
      return;
    }
    panel.innerHTML = `
      <div class="selected-room-heading"><div><span class="muted-label">SELECTED SPACE</span><h3>${this.escape(room.name)}</h3></div><button class="button secondary" id="editSelectedRoom">Edit room</button></div>
      <p><strong>Usable dimensions:</strong> ${this.escape(room.length || "Not set")} × ${this.escape(room.width || "Not set")}</p>
      <p><strong>Ceiling:</strong> ${this.escape(room.height || "10 ft default")}</p>
      ${room.notes ? `<p>${this.escape(room.notes)}</p>` : ""}
    `;
    document.getElementById("editSelectedRoom").addEventListener("click", () => {
      document.querySelector(`[data-edit="${room.id}"]`)?.click();
    });
  },

  escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
  }
};

 
// Refresh the overall blueprint when furniture is changed in another tab.
window.addEventListener("storage", event => {
  if (event.key === "homePlannerFurnitureV1" && window.FloorPlan) {
    FloorPlan.render();
  }
});
