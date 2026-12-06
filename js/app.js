
document.addEventListener("DOMContentLoaded", async () => {
  const modal = document.getElementById("roomModal");
  const form = document.getElementById("roomForm");

  // Load room data first.
  await RoomManager.initialize();

  // Render blueprint after room data is ready.
  FloorPlan.render();

  const wallSettingsForm = document.getElementById("wallSettingsForm");
  const externalWallThickness = document.getElementById("externalWallThickness");
  const internalWallThickness = document.getElementById("internalWallThickness");
  const wallSettingsStatus = document.getElementById("wallSettingsStatus");

  function showWallSettings() {
    const defaults = HomeModel.wallDefaults || {};
    externalWallThickness.value = defaults.externalThicknessIn ?? 9;
    internalWallThickness.value = defaults.internalThicknessIn ?? 4.5;
  }

  showWallSettings();

  wallSettingsForm.addEventListener("submit", event => {
    event.preventDefault();
    const external = Number(externalWallThickness.value);
    const internal = Number(internalWallThickness.value);
    if (!Number.isFinite(external) || !Number.isFinite(internal) ||
        external < 1 || external > 36 || internal < 1 || internal > 24) {
      wallSettingsStatus.textContent = "Enter valid thicknesses within the stated ranges.";
      return;
    }

    HomeModel.wallDefaults = {
      ...(HomeModel.wallDefaults || {}),
      externalThicknessIn: external,
      internalThicknessIn: internal
    };

    try {
      localStorage.setItem("homePlannerWallDefaultsV1", JSON.stringify(HomeModel.wallDefaults));
      FloorPlan.render();
      wallSettingsStatus.textContent = "Wall settings saved.";
    } catch (error) {
      wallSettingsStatus.textContent = "Could not save settings in this browser.";
    }
  });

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
      const slot = HomeModel.layout.find(item => item.id === room.id);
      document.getElementById("roomX").value = slot?.xIn ?? 0;
      document.getElementById("roomY").value = slot?.yIn ?? 0;
    } else {
      RoomManager.editingId = null;
      document.getElementById("modalTitle").textContent = "Add a room";
      document.getElementById("roomX").value = "";
      document.getElementById("roomY").value = "";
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
      notes: document.getElementById("roomNotes").value.trim(),
      layoutXIn: document.getElementById("roomX").value === "" ? undefined : Number(document.getElementById("roomX").value),
      layoutYIn: document.getElementById("roomY").value === "" ? undefined : Number(document.getElementById("roomY").value)
    };

    if ((data.layoutXIn !== undefined && (!Number.isFinite(data.layoutXIn) || data.layoutXIn < 0)) ||
        (data.layoutYIn !== undefined && (!Number.isFinite(data.layoutYIn) || data.layoutYIn < 0))) {
      alert("Room X and Y must be zero or greater, in inches.");
      return;
    }

    if (!data.name) return;

    if (RoomManager.editingId !== null) {
      RoomManager.update(RoomManager.editingId, data);
    } else {
      RoomManager.add(data);
    }

    closeModal();
  });
});
