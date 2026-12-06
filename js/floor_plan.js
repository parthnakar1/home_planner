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
    const wallSegments = window.HomeGeometry
      ? HomeGeometry.generateWallSegments(layout, model)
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
      const y = oy + slot.yIn * s;
      const w = slot.widthIn * s;
      const h = slot.depthIn * s;
      const selected = this.selectedId === room.id;
      const fill = selected ? "#dcebd9" : (room.type === "Washroom" ? "#edf1f3" : "#fbfcf8");
      const label = this.escape(room.name);
      const dimensions = `${this.escape(room.length || "")} × ${this.escape(room.width || "")}`;
      const status = slot.placementStatus === "aligned-left-provisional" ? "Aligned left" : "Provisional position";
      return `
        <g class="plan-room ${selected ? "selected" : ""}" data-room-id="${room.id}" role="button" tabindex="0" aria-label="${label}, ${dimensions}">
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${fill}" stroke="${selected ? "#426c4b" : "#35463a"}" stroke-width="${selected ? 4 : 3}" />
          <text x="${x + w/2}" y="${y + h/2 - 7}" text-anchor="middle" class="plan-label">${label}</text>
          <text x="${x + w/2}" y="${y + h/2 + 13}" text-anchor="middle" class="plan-dimension">${dimensions}</text>
          <title>${label} — ${dimensions} — ${status}</title>
        </g>`;
    }).join("");
    const wallShapes = wallSegments.map(wall => {
      const x1 = ox + wall.start.xIn * s;
      const y1 = oy + (wall.coordinateSystem === "layout" ? wall.start.yIn : maxY - wall.start.yIn) * s;
      const x2 = ox + wall.end.xIn * s;
      const y2 = oy + (wall.coordinateSystem === "layout" ? wall.end.yIn : maxY - wall.end.yIn) * s;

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
    
    const livingRoom = layout.find(r => r.id === 6);

    const originMarker = livingRoom ? `
    <circle
      cx="${ox + livingRoom.xIn * s}"
      cy="${oy + (livingRoom.yIn + livingRoom.depthIn) * s}"
      r="5"
      fill="#b05c35"
      stroke="#ffffff"
      stroke-width="2"
    />
    <text
      x="${ox + livingRoom.xIn * s + 10}"
      y="${oy + (livingRoom.yIn + livingRoom.depthIn) * s - 8}"
      class="plan-direction"
      >(0, 0) ORIGIN</text>
`     : "";

    // The continuous west-side alignment is drawn once as a reference datum.
    const aligned = layout.filter(r => [1, 4, 5, 6].includes(r.id));
    const lineX = ox;
    const lineTop = Math.min(...aligned.map(r => r.yIn)) * s + oy;
    const lineBottom = Math.max(...aligned.map(r => r.yIn + r.depthIn)) * s + oy;

    host.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="group" aria-label="Dimensioned working floor plan">
        <defs>
          <marker id="axisArrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill="#2878b5" />
          </marker>
        </defs>
        <text x="${width/2}" y="16" text-anchor="middle" class="plan-direction">NORTH ↑</text>
        ${shapes}
        ${wallShapes}
        <line x1="${lineX}" y1="${lineTop}" x2="${lineX}" y2="${lineBottom}" stroke="#b05c35" stroke-width="2" stroke-dasharray="6 4" pointer-events="none" />
        <text x="${lineX + 7}" y="${lineBottom + 13}" class="plan-direction">Continuous west alignment</text>
        ${originMarker}
        <line
          x1="${ox + livingRoom.xIn * s}"
          y1="${oy + (livingRoom.yIn + livingRoom.depthIn) * s}"
          x2="${ox + livingRoom.xIn * s + 60}"
          y2="${oy + (livingRoom.yIn + livingRoom.depthIn) * s}"
          stroke="#2878b5"
          stroke-width="2"
          marker-end="url(#axisArrow)"
          pointer-events="none"
        />
        <line
          x1="${ox + livingRoom.xIn * s}"
          y1="${oy + (livingRoom.yIn + livingRoom.depthIn) * s}"
          x2="${ox + livingRoom.xIn * s}"
          y2="${oy + (livingRoom.yIn + livingRoom.depthIn) * s - 60}"
          stroke="#2878b5"
          stroke-width="2"
          marker-end="url(#axisArrow)"
          pointer-events="none"
        />
        <text
          x="${ox + livingRoom.xIn * s + 66}"
          y="${oy + (livingRoom.yIn + livingRoom.depthIn) * s + 4}"
          class="plan-direction"
        >X (EAST)</text>
        <text
          x="${ox + livingRoom.xIn * s - 5}"
          y="${oy + (livingRoom.yIn + livingRoom.depthIn) * s - 67}"
          class="plan-direction"
        >Y (NORTH)</text>
        <text x="${width - 12}" y="${height - 8}" text-anchor="end" class="plan-direction">EAST →</text>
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
        if (event.button !== 0) return;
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
            slot.yIn = completedDrag.roomY + completedDrag.deltaY / s;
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
