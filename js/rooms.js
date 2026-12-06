
const RoomManager = {
  rooms: [],
  editingId: null,

  async initialize() {
    this.rooms = await loadRooms();
    this.render();
  },

  add(data) {
    const id = Math.max(0, ...this.rooms.map(r => r.id)) + 1;
    this.rooms.push({ id, ...data });
    this.persist();
  },

  update(id, data) {
    this.rooms = this.rooms.map(room =>
      room.id === id ? { ...room, ...data } : room
    );
    this.persist();
  },

  remove(id) {
    this.rooms = this.rooms.filter(room => room.id !== id);
    this.persist();
  },

  persist() {
    if (saveRooms(this.rooms)) {
      this.render();

      if (window.FloorPlan) {
        FloorPlan.render();
      }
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
          <span class="room-icon">
            ${icons[room.type] || "📐"}
          </span>
          <span class="muted-label">#${room.id}</span>
        </div>

        <div class="room-type">
          ${this.escape(room.type)}
        </div>

        <h3>${this.escape(room.name)}</h3>

        <div class="dimension">
          ${this.escape(room.length || "Not set")} ×
          ${this.escape(room.width || "Not set")}
        </div>

        ${room.height
          ? `<p class="room-note">Ceiling: ${this.escape(room.height)}</p>`
          : ""}

        ${room.notes
          ? `<p class="room-note">${this.escape(room.notes)}</p>`
          : ""}

        <div class="room-actions">
          <button class="button secondary"
                  data-edit="${room.id}">Edit</button>

          <button class="button danger"
                  data-delete="${room.id}">Delete</button>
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
