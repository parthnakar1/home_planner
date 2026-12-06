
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

  const wallSides = ["north", "south", "east", "west"];
  function populateWallEditor(room = null) {
    wallSides.forEach(side => {
      const edit = room?.wallEdits?.[side] || {};
      const lengthField = document.getElementById(`wall${side[0].toUpperCase() + side.slice(1)}Length`);
      const offsetField = document.getElementById(`wall${side[0].toUpperCase() + side.slice(1)}Offset`);
      const thicknessField = document.getElementById(`wall${side[0].toUpperCase() + side.slice(1)}Thickness`);
      lengthField.value = edit.lengthIn ?? "";
      offsetField.value = edit.offsetIn ?? 0;
      thicknessField.value = edit.thicknessIn ?? "";
    });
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
      document.getElementById("roomX").disabled = room.id === 6;
      document.getElementById("roomY").disabled = room.id === 6;
      populateWallEditor(room);
    } else {
      RoomManager.editingId = null;
      document.getElementById("modalTitle").textContent = "Add a room";
      document.getElementById("roomX").value = "";
      document.getElementById("roomY").value = "";
      document.getElementById("roomX").disabled = false;
      document.getElementById("roomY").disabled = false;
      populateWallEditor();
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
      layoutXIn: RoomManager.editingId === 6 ? 0 :
        (document.getElementById("roomX").value === "" ? undefined : Number(document.getElementById("roomX").value)),
      layoutYIn: RoomManager.editingId === 6 ? 0 :
        (document.getElementById("roomY").value === "" ? undefined : Number(document.getElementById("roomY").value)),
      wallEdits: {}
    };

    const lengthIn = RoomManager.parseDimensionInches(data.length);
    const widthIn = RoomManager.parseDimensionInches(data.width);
    const sideLengths = { north: lengthIn, south: lengthIn, east: widthIn, west: widthIn };
    for (const side of wallSides) {
      const cap = side[0].toUpperCase() + side.slice(1);
      const lengthValue = document.getElementById(`wall${cap}Length`).value;
      const offsetValue = document.getElementById(`wall${cap}Offset`).value;
      const thicknessValue = document.getElementById(`wall${cap}Thickness`).value;
      const solidLength = lengthValue === "" ? sideLengths[side] : Number(lengthValue);
      const offset = offsetValue === "" ? 0 : Number(offsetValue);
      const thickness = thicknessValue === "" ? undefined : Number(thicknessValue);
      if (!Number.isFinite(solidLength) || solidLength < 0 ||
          !Number.isFinite(offset) || offset < 0 ||
          !Number.isFinite(sideLengths[side]) || offset + solidLength > sideLengths[side] + 0.001 ||
          (thickness !== undefined && (!Number.isFinite(thickness) || thickness < 1 || thickness > 36))) {
        alert(`Check the ${side} wall: its offset and solid length must fit within the room side, and thickness must be 1–36 inches.`);
        return;
      }
      data.wallEdits[side] = { lengthIn: solidLength, offsetIn: offset };
      if (thickness !== undefined) data.wallEdits[side].thicknessIn = thickness;
    }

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
