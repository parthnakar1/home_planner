
window.FloorPlan = {
  selectedId: null,

  // Schematic positions, not architectural scale.
  layout: [
    { id: 2, x: 130, y: 25, w: 310, h: 85 },
    { id: 1, x: 130, y: 120, w: 310, h: 175 },
    { id: 3, x: 290, y: 305, w: 150, h: 85 },
    { id: 4, x: 130, y: 305, w: 150, h: 85 },
    { id: 5, x: 130, y: 400, w: 310, h: 145 },
    { id: 6, x: 130, y: 555, w: 310, h: 165 }
  ],

  render() {
    const host = document.getElementById("floorplanCanvas");
    if (!host || !window.RoomManager) return;

    const rooms = RoomManager.rooms;

    const shapes = this.layout.map(slot => {
      const room = rooms.find(r => r.id === slot.id);
      if (!room) return "";

      const selected = this.selectedId === room.id;
      const fill = selected ? "#dcebd9" : "#f8faf6";
      const stroke = selected ? "#426c4b" : "#8c9a8c";

      const label = this.escape(room.name);
      const dimensions = this.escape(
        room.length && room.width
          ? `${room.length} × ${room.width}`
          : "Dimensions not set"
      );

      const eastWindow = [1, 5, 6].includes(room.id)
        ? `<line x1="${slot.w}" y1="${slot.h * 0.35}"
             x2="${slot.w}" y2="${slot.h * 0.65}"
             stroke="#3189c8" stroke-width="8"
             stroke-linecap="square"/>`
        : "";

      const entrance = room.id === 6
        ? `<path d="M 0 ${slot.h - 22} L 0 ${slot.h - 2}
                 L 24 ${slot.h - 2}"
                 fill="none" stroke="#a66a3e"
                 stroke-width="4"/>`
        : "";

      return `
        <g class="plan-room ${selected ? "selected" : ""}"
           data-room-id="${room.id}"
           role="button"
           tabindex="0"
           aria-label="${label}, ${dimensions}"
           transform="translate(${slot.x},${slot.y})">

          <rect x="0" y="0" width="${slot.w}" height="${slot.h}"
                rx="2" fill="${fill}" stroke="${stroke}"
                stroke-width="${selected ? 3 : 2}"/>

          ${eastWindow}
          ${entrance}

          <text x="${slot.w / 2}" y="${slot.h / 2 - 8}"
                text-anchor="middle" class="plan-label">
            ${label}
          </text>

          <text x="${slot.w / 2}" y="${slot.h / 2 + 17}"
                text-anchor="middle" class="plan-dimension">
            ${dimensions}
          </text>
        </g>`;
    }).join("");

    host.innerHTML = `
      <svg viewBox="0 0 600 770"
           role="group"
           aria-label="Approximate home floor plan">

        <text x="285" y="15" text-anchor="middle"
              class="plan-direction">NORTH ↑</text>

        <text x="465" y="380" class="plan-direction">EAST →</text>

        ${shapes}

        <text x="285" y="750" text-anchor="middle"
              class="plan-direction">SOUTH ↓</text>

        <text x="85" y="380" text-anchor="middle"
              class="plan-direction">WEST</text>
      </svg>
    `;

    host.querySelectorAll(".plan-room").forEach(element => {
      const select = () => this.select(Number(element.dataset.roomId));

      element.addEventListener("click", select);
      element.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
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

    const room = RoomManager.rooms.find(
      r => r.id === this.selectedId
    );

    if (!room) {
      panel.innerHTML = "Select a room on the blueprint to see its details.";
      return;
    }

    panel.innerHTML = `
      <div class="selected-room-heading">
        <div>
          <span class="muted-label">SELECTED SPACE</span>
          <h3>${this.escape(room.name)}</h3>
        </div>
        <button class="button secondary"
                id="editSelectedRoom">Edit room</button>
      </div>
      <p><strong>Type:</strong> ${this.escape(room.type)}</p>
      <p><strong>Length:</strong> ${this.escape(room.length || "Not set")}</p>
      <p><strong>Width:</strong> ${this.escape(room.width || "Not set")}</p>
      ${room.height ? `<p><strong>Ceiling:</strong> ${this.escape(room.height)}</p>` : ""}
      ${room.notes ? `<p>${this.escape(room.notes)}</p>` : ""}
    `;

    document.getElementById("editSelectedRoom")
      .addEventListener("click", () => {
        document.querySelector(`[data-edit="${room.id}"]`)?.click();
      });
  },

  escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }
};
