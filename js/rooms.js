
window.RoomManager = {
  rooms: [],
  editingId: null,

  parseDimensionInches(value) {
    const text = String(value ?? "").trim();

    // Accept formats such as 13'3", 13 ft 3 in, or 13'.
    const feetMatch = text.match(
      /^(\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?)?$/i
    );

    if (feetMatch) {
      const inches = Number(feetMatch[1]) * 12 +
        Number(feetMatch[2] || 0);
      return inches > 0 ? inches : null;
    }

    // A plain number is treated as inches.
    const inchesMatch = text.match(
      /^(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?$/i
    );

    if (inchesMatch) {
      const inches = Number(inchesMatch[1]);
      return inches > 0 ? inches : null;
    }

    return null;
  },

  syncLayout() {
    if (!window.HomeModel) return;

    const layout = window.HomeModel.layout || [];

    // Remove footprints for deleted rooms.
    window.HomeModel.layout = layout.filter(slot =>
      this.rooms.some(room => room.id === slot.id)
    );

    this.rooms.forEach(room => {
      const existing = window.HomeModel.layout.find(
        slot => slot.id === room.id
      );

      const lengthIn =
        this.parseDimensionInches(room.length) ??
        existing?.widthIn ??
        room.widthIn;

      const widthIn =
        this.parseDimensionInches(room.width) ??
        existing?.depthIn ??
        room.depthIn;

      if (!lengthIn || !widthIn) return;

      if (existing) {
        // Restore a user-positioned room when saved coordinates exist.
        if (Number.isFinite(room.layoutXIn)) existing.xIn = room.layoutXIn;
        if (Number.isFinite(room.layoutYIn)) existing.yIn = room.layoutYIn;

        // Length runs east-west; width runs north-south.
        existing.widthIn = lengthIn;
        existing.depthIn = widthIn;
      } else {
        // New rooms start outside the current footprint, ready to be dragged.
        const currentLayout = window.HomeModel.layout;
        const maxX = currentLayout.length
          ? Math.max(...currentLayout.map(slot => slot.xIn + slot.widthIn))
          : 0;
        const minY = currentLayout.length
          ? Math.min(...currentLayout.map(slot => slot.yIn))
          : 0;
        // Prefer saved coordinates on reload; use the default only for a
        // genuinely new room that has never been positioned.
        const xIn = Number.isFinite(room.layoutXIn)
          ? room.layoutXIn
          : maxX + 24;
        const yIn = Number.isFinite(room.layoutYIn)
          ? room.layoutYIn
          : minY;

        currentLayout.push({
          id: room.id,
          xIn,
          yIn,
          widthIn: lengthIn,
          depthIn: widthIn,
          placementStatus: Number.isFinite(room.layoutXIn) &&
            Number.isFinite(room.layoutYIn)
            ? "user-positioned"
            : "new-room-provisional"
        });

        room.layoutXIn = xIn;
        room.layoutYIn = yIn;
      }
    });
  },

  async initialize() {
    this.rooms = await loadRooms();
    this.syncLayout();
    this.render();
  },

  add(data) {
    if (
      !this.parseDimensionInches(data.length) ||
      !this.parseDimensionInches(data.width)
    ) {
      alert("Please enter valid room dimensions, e.g. 13'3\" and 9'6\".");
      return;
    }

    const id = Math.max(0, ...this.rooms.map(r => r.id)) + 1;
    this.rooms.push({ id, ...data });
    this.persist();
  },

  update(id, data) {
    if (
      !this.parseDimensionInches(data.length) ||
      !this.parseDimensionInches(data.width)
    ) {
      alert("Please enter valid room dimensions, e.g. 13'3\" and 9'6\".");
      return;
    }

    this.rooms = this.rooms.map(room =>
      room.id === id ? { ...room, ...data } : room
    );
    const updated = this.rooms.find(room => room.id === id);
    const slot = window.HomeModel?.layout?.find(item => item.id === id);
    if (slot) {
      if (Number.isFinite(updated.layoutXIn)) slot.xIn = updated.layoutXIn;
      if (Number.isFinite(updated.layoutYIn)) slot.yIn = updated.layoutYIn;
    }
    this.persist();
  },

  remove(id) {
    this.rooms = this.rooms.filter(room => room.id !== id);
    this.persist();
  },

  persist() {
    this.syncLayout();

    if (saveRooms(this.rooms)) {
      this.render();
      if (window.FloorPlan) FloorPlan.render();
    }
  },

  render() {
    const list = document.getElementById("roomList");
    const count = document.getElementById("roomCount");

    if (!list || !count) return;

    count.textContent = this.rooms.length;

    const icons = {
      "Bedroom": "🛏️",
      "Living Room": "🛋️",
      "Kitchen": "🍳",
      "Dining Room": "🍽️",
      "Washroom": "🚿",
      "Balcony": "🌿",
      "Passage": "🚶",
      "Other": "📐"
    };

    if (!this.rooms.length) {
      list.innerHTML = "<p>No rooms added yet.</p>";
      return;
    }

    list.innerHTML = this.rooms.map(room => `
      <article class="room-card">
        <div class="room-top">
          <span class="room-icon">${icons[room.type] || "📐"}</span>
          <span class="muted-label">#${room.id}</span>
        </div>
        <div class="room-type">${this.escape(room.type)}</div>
        <h3>${this.escape(room.name)}</h3>
        <div class="dimension">
          ${this.escape(room.length || "Not set")} ×
          ${this.escape(room.width || "Not set")}
        </div>
        ${room.height ? `<p class="room-note">Ceiling: ${this.escape(room.height)}</p>` : ""}
        ${room.notes ? `<p class="room-note">${this.escape(room.notes)}</p>` : ""}
        <div class="room-actions">
          <a class="button primary" href="furniture.html?roomId=${room.id}">Furniture layout</a>
          <button class="button secondary" data-edit="${room.id}">Edit</button>
          <button class="button danger" data-delete="${room.id}">Delete</button>
        </div>
      </article>
    `).join("");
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
