
document.addEventListener("DOMContentLoaded", async () => {
  const modal = document.getElementById("roomModal");
  const form = document.getElementById("roomForm");

  // Load rooms before rendering the blueprint.
  await RoomManager.initialize();

  if (window.FloorPlan) {
    FloorPlan.render();
  }

  function closeModal() {
    modal.classList.remove("open");
    form.reset();
    RoomManager.editingId = null;
  }

  function openModal(room = null) {
    form.reset();

    if (room) {
      RoomManager.editingId = room.id;

      document.getElementById("modalTitle").textContent = "Edit room";
      document.getElementById("roomId").value = room.id;
      document.getElementById("roomName").value = room.name;
      document.getElementById("roomType").value = room.type;
      document.getElementById("roomLength").value = room.length || "";
      document.getElementById("roomWidth").value = room.width || "";
      document.getElementById("roomHeight").value = room.height || "";
      document.getElementById("roomNotes").value = room.notes || "";
    } else {
      RoomManager.editingId = null;
      document.getElementById("modalTitle").textContent = "Add a room";
    }

    modal.classList.add("open");
  }

  document.getElementById("addRoomBtn")
    .addEventListener("click", () => openModal());

  document.getElementById("closeModal")
    .addEventListener("click", closeModal);

  document.getElementById("cancelBtn")
    .addEventListener("click", closeModal);

  modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
  });

  document.getElementById("roomList")
    .addEventListener("click", event => {

      const editId = event.target.dataset.edit;
      const deleteId = event.target.dataset.delete;

      if (editId) {
        const room = RoomManager.rooms.find(
          r => r.id === Number(editId)
        );

        if (room) openModal(room);
      }

      if (deleteId) {
        const id = Number(deleteId);
        const room = RoomManager.rooms.find(r => r.id === id);

        if (room && confirm(`Delete ${room.name}?`)) {
          RoomManager.remove(id);
        }
      }
    });

  form.addEventListener("submit", event => {
    event.preventDefault();

    const data = {
      name: document.getElementById("roomName").value.trim(),
      type: document.getElementById("roomType").value,
      length: document.getElementById("roomLength").value.trim(),
      width: document.getElementById("roomWidth").value.trim(),
      height: document.getElementById("roomHeight").value.trim(),
      notes: document.getElementById("roomNotes").value.trim()
    };

    if (!data.name) return;

    if (RoomManager.editingId !== null) {
      RoomManager.update(RoomManager.editingId, data);
    } else {
      RoomManager.add(data);
    }

    closeModal();
  });
});
